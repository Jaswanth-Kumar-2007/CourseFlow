import { useEffect, useMemo, useState } from "react";
import coursesData from "./data/courses.json";
import type { Course } from "./types/course";
import type { Combination } from "./types/timetable";
import CourseSelector from "./components/CourseSelector";
import CourseInfo from "./components/CourseInfo";
import Timetable from "./components/Timetable";
import ConflictWarning from "./components/ConflictWarning";
import TimetableControls from "./components/TimetableControls";
import { addCourse, removeCourse } from "./utils/scheduler";
import { generateCombinations, totalsForCourses } from "./utils/timetableGenerator";
import {
  buildDisciplineOptions,
  courseHasAnySemesterPlacement,
  courseHasMatchingContextPlacement,
  courseHasUnassignedSemesterForContext,
  courseMatchesCanonicalDiscipline,
  placementMatches,
} from "./utils/discipline";

const courses = coursesData as Course[];

function getPrograms(c: Course): string[] {
  return c.eligibility.programs === "NA" ? [] : c.eligibility.programs;
}

function courseEligibleForContext(course: Course, program: string, discipline: string, semester: string): boolean {
  if (!getPrograms(course).includes(program)) return false;
  if (discipline && !courseMatchesCanonicalDiscipline(course, discipline)) return false;
  if (!semester) return true;

  const hasPlacements = courseHasAnySemesterPlacement(course);
  if (!hasPlacements) {
    // No curriculum placement data in source; cannot confirm semester-specific eligibility.
    return semester === "UNASSIGNED";
  }

  if (semester === "UNASSIGNED") {
    // Show as unassigned when matching prog/discipline placement exists but semester is NA,
    // or when no placement matches selected prog/discipline context at all.
    return courseHasUnassignedSemesterForContext(course, program, discipline) || !courseHasMatchingContextPlacement(course, program, discipline);
  }

  // Specific semester: require a confirmed matching curriculum placement.
  return placementMatches(course, program, discipline, semester);
}

export default function App() {
  const [program, setProgram] = useState("BTech");
  const [discipline, setDiscipline] = useState("");
  const [semester, setSemester] = useState("");
  const [search, setSearch] = useState("");
  const [selectedCourses, setSelectedCourses] = useState<Course[]>([]);
  const [activeCourse, setActiveCourse] = useState<Course | null>(null);
  const [message, setMessage] = useState("");
  const [comboIndex, setComboIndex] = useState(0);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const availablePrograms = useMemo(() => {
    const s = new Set<string>();
    for (const c of courses) for (const p of getPrograms(c)) s.add(p);
    const priority = ["BTech", "MTech", "MSc", "PhD", "Prep"];
    return Array.from(s).sort((a, b) => {
      const ia = priority.indexOf(a), ib = priority.indexOf(b);
      if (ia !== -1 || ib !== -1) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
      return a.localeCompare(b);
    });
  }, []);

  const disciplineOptions = useMemo(() => buildDisciplineOptions(courses, program), [program]);

  useEffect(() => {
    if (discipline && !disciplineOptions.some((d) => d.value === discipline)) {
      setDiscipline("");
    }
  }, [discipline, disciplineOptions]);

  const { availableCourses, unassignedCourses } = useMemo(() => {
    const base = courses.filter((c) => {
      if (!getPrograms(c).includes(program)) return false;
      if (discipline && !courseMatchesCanonicalDiscipline(c, discipline)) return false;
      return true;
    });
    const avail: Course[] = [];
    const unassigned: Course[] = [];
    for (const c of base) {
      if (!semester) {
        avail.push(c);
        continue;
      }
      if (semester === "UNASSIGNED") {
        if (!courseHasAnySemesterPlacement(c)) {
          avail.push(c);
        } else if (courseHasUnassignedSemesterForContext(c, program, discipline) || !courseHasMatchingContextPlacement(c, program, discipline)) {
          avail.push(c);
        }
        continue;
      }

      const hasPlacements = courseHasAnySemesterPlacement(c);
      if (!hasPlacements) {
        unassigned.push(c);
      } else if (placementMatches(c, program, discipline, semester)) {
        avail.push(c);
      } else if (courseHasUnassignedSemesterForContext(c, program, discipline) || !courseHasMatchingContextPlacement(c, program, discipline)) {
        unassigned.push(c);
      }
      // else: has confirmed placements for context but different semester -> exclude
    }
    return { availableCourses: avail, unassignedCourses: unassigned };
  }, [program, discipline, semester]);

  useEffect(() => {
    setSelectedCourses((prev) => {
      const next = prev.filter((c) => courseEligibleForContext(c, program, discipline, semester));
      if (next.length === prev.length) return prev;
      const removed = prev.filter((c) => !courseEligibleForContext(c, program, discipline, semester)).map((c) => c.course_code);
      if (removed.length) setMessage(`Removed ${removed.join(", ")} (not applicable to current filters).`);
      return next;
    });
  }, [program, discipline, semester]);

  const combinations: Combination[] = useMemo(() => generateCombinations(selectedCourses, 20), [selectedCourses]);
  const current = combinations[comboIndex] ?? combinations[0] ?? null;

  useEffect(() => {
    if (comboIndex >= combinations.length) setComboIndex(0);
  }, [comboIndex, combinations.length]);

  const totals = useMemo(() => totalsForCourses(selectedCourses), [selectedCourses]);
  const selectedCodes = useMemo(() => new Set(selectedCourses.map((c) => c.course_code)), [selectedCourses]);

  function handleAdd(course: Course) {
    setSelectedCourses((prev) => {
      const res = addCourse(prev, course);
      setMessage(res.message);
      return res.courses;
    });
    setComboIndex(0);
  }

  function handleRemove(code: string) {
    setSelectedCourses((prev) => removeCourse(prev, code));
    setMessage(`${code} removed.`);
    setComboIndex(0);
  }

  function handleClear() {
    setSelectedCourses([]);
    setMessage("Selection cleared.");
    setComboIndex(0);
  }

  function printTimetable() { window.print(); }
  function downloadPdf() { window.print(); }

  return (
    <main className="app-layout">
      <div className={`sidebar-backdrop ${sidebarOpen ? "show" : ""}`} onClick={() => setSidebarOpen(false)} />
      <CourseSelector
        programs={availablePrograms}
        disciplines={disciplineOptions}
        semesters={["1", "2", "3", "4", "5", "6", "7", "8"]}
        program={program}
        discipline={discipline}
        semester={semester}
        search={search}
        onProgramChange={(v) => { setProgram(v); setDiscipline(""); setMessage(""); }}
        onDisciplineChange={(v) => { setDiscipline(v); setMessage(""); }}
        onSemesterChange={(v) => { setSemester(v); setMessage(""); }}
        onSearchChange={setSearch}
        courses={availableCourses}
        unassignedCourses={unassignedCourses}
        selectedCourses={selectedCourses}
        selectedCodes={selectedCodes}
        onAdd={handleAdd}
        onRemove={handleRemove}
        onInfo={setActiveCourse}
        onClear={handleClear}
        selectedCredits={totals.credits}
        sidebarOpen={sidebarOpen}
        onToggleSidebar={() => setSidebarOpen((s) => !s)}
      />

      <section className="main-content">
        <header className="page-header">
          <div>
            <h1>Course Timetable</h1>
            <p className="muted">Weekly timetable updates automatically as you select courses.</p>
          </div>
        </header>

        <TimetableControls
          onClear={handleClear}
          onPrev={() => setComboIndex((i) => Math.max(0, i - 1))}
          onNext={() => setComboIndex((i) => Math.min(Math.max(0, combinations.length - 1), i + 1))}
          onPrint={printTimetable}
          onDownload={downloadPdf}
          index={current ? comboIndex : 0}
          total={combinations.length}
          selectedCount={selectedCourses.length}
          credits={totals.credits}
          lectureHours={totals.lecture}
          tutorialHours={totals.tutorial}
          labHours={totals.lab}
          onOpenSidebar={() => setSidebarOpen(true)}
        />

        {message && <div className="panel status-panel"><p className="status-msg">{message}</p></div>}

        <ConflictWarning
          conflicts={current?.result.conflicts ?? []}
          unresolved={current?.result.unresolved ?? []}
          isValid={current ? current.result.isValid : selectedCourses.length === 0}
          hasCourses={selectedCourses.length > 0}
        />

        <Timetable
          selectedCourses={selectedCourses}
          result={current?.result ?? null}
        />

        {semester && semester !== "UNASSIGNED" && unassignedCourses.length > 0 && (
          <div className="panel">
            <p className="muted small-note">Some matching courses have no confirmed recommended semester for the selected context (recommended_semester is "NA" or unavailable) and are listed under "Unassigned semester" in the sidebar.</p>
          </div>
        )}
      </section>

      {activeCourse && <CourseInfo course={activeCourse} onClose={() => setActiveCourse(null)} />}
    </main>
  );
}
