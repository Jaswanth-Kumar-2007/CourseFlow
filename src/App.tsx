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
import { currentTermLabel, getTimetableEligibility } from "./utils/offering";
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

function courseMatchesProgram(c: Course, program: string): boolean {
  const programs = getPrograms(c);
  if (programs.length === 0) return true; // unknown eligibility must remain visible in catalogue
  return programs.includes(program);
}

function courseMatchesDiscipline(c: Course, discipline: string): boolean {
  if (!discipline) return true;
  const raw = c.eligibility.disciplines === "NA" ? [] : c.eligibility.disciplines;
  if (raw.length === 0) return true; // unknown discipline eligibility must remain visible
  return courseMatchesCanonicalDiscipline(c, discipline);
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
    // Keep the chosen discipline valid when the programme changes (state follows another state).
    if (discipline && !disciplineOptions.some((d) => d.value === discipline)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- resets the choice when the programme changes
      setDiscipline("");
    }
  }, [discipline, disciplineOptions]);

  const { availableCourses, unassignedCourses } = useMemo(() => {
    const base = courses.filter((c) => courseMatchesProgram(c, program) && courseMatchesDiscipline(c, discipline));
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
    // eslint-disable-next-line react-hooks/set-state-in-effect -- drops selected courses that no longer fit the filters
    setSelectedCourses((prev) => {
      const next = prev.filter((c) => {
        const e = getTimetableEligibility(c);
        if (!e.eligible) return false;
        // keep selected course only if still in catalogue context
        const inContext = courseMatchesProgram(c, program) && courseMatchesDiscipline(c, discipline);
        if (!inContext) return false;
        // semester filter applies to timetable context
        if (!semester) return true;
        if (semester === "UNASSIGNED") {
          if (!courseHasAnySemesterPlacement(c)) return true;
          return courseHasUnassignedSemesterForContext(c, program, discipline) || !courseHasMatchingContextPlacement(c, program, discipline);
        }
        if (!courseHasAnySemesterPlacement(c)) return false;
        return placementMatches(c, program, discipline, semester);
      });
      if (next.length === prev.length) return prev;
      const removed = prev.filter((c) => !next.includes(c)).map((c) => c.course_code);
      if (removed.length) setMessage(`Removed ${removed.join(", ")} (not eligible for current timetable context/filters).`);
      return next;
    });
  }, [program, discipline, semester]);

  const combinations: Combination[] = useMemo(() => generateCombinations(selectedCourses, 20), [selectedCourses]);
  const current = combinations[comboIndex] ?? combinations[0] ?? null;

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- go back to the first timetable when the list gets shorter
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
            {currentTermLabel() && <span className="term-badge" title="Semester whose course list is currently loaded">Showing {currentTermLabel()} course offerings</span>}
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
            <p className="muted small-note">Some matching catalogue courses have no confirmed recommended semester for the selected context (recommended_semester is "NA" or unavailable) and are listed under "Unassigned semester" in the sidebar. Catalogue visibility is separate from timetable eligibility.</p>
          </div>
        )}
      </section>

      {activeCourse && <CourseInfo course={activeCourse} onClose={() => setActiveCourse(null)} />}
    </main>
  );
}
