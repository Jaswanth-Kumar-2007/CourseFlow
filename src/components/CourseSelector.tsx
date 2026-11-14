import { useMemo, useState } from "react";
import type { Course } from "../types/course";
import CourseCard from "./CourseCard";

type Props = {
  programs: string[];
  disciplines: { value: string; label: string }[];
  semesters: string[];
  program: string;
  discipline: string;
  semester: string;
  search: string;
  onProgramChange: (v: string) => void;
  onDisciplineChange: (v: string) => void;
  onSemesterChange: (v: string) => void;
  onSearchChange: (v: string) => void;
  courses: Course[];
  unassignedCourses: Course[];
  selectedCourses: Course[];
  selectedCodes: Set<string>;
  onAdd: (c: Course) => void;
  onRemove: (code: string) => void;
  onInfo: (c: Course) => void;
  onClear: () => void;
  selectedCredits: number;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
};

function matchesSearch(c: Course, q: string) {
  if (!q) return true;
  const s = q.toLowerCase();
  return c.course_code.toLowerCase().includes(s) || c.course_name.toLowerCase().includes(s);
}

export default function CourseSelector(props: Props) {
  const { programs, disciplines, semesters, program, discipline, semester, search, courses, unassignedCourses, selectedCourses } = props;
  const [showUnassigned, setShowUnassigned] = useState(true);

  const filtered = useMemo(() => courses.filter((c) => matchesSearch(c, search)), [courses, search]);
  const filteredUnassigned = useMemo(() => unassignedCourses.filter((c) => matchesSearch(c, search)), [unassignedCourses, search]);

  return (
    <aside className={`sidebar ${props.sidebarOpen ? "open" : ""}`}>
      <div className="sidebar-header">
        <h2>Course Selection</h2>
        <button className="secondary small mobile-only" onClick={props.onToggleSidebar}>Close</button>
      </div>
      <div className="sidebar-scroll">
        <div className="filters sidebar-filters">
          <label>
            Academic Program
            <select value={program} onChange={(e) => props.onProgramChange(e.target.value)}>
              {programs.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </label>
          <label>
            Discipline / Branch
            <select value={discipline} onChange={(e) => props.onDisciplineChange(e.target.value)}>
              <option value="">All disciplines</option>
              {disciplines.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
            </select>
          </label>
          <label>
            Semester
            <select value={semester} onChange={(e) => props.onSemesterChange(e.target.value)}>
              <option value="">All semesters</option>
              {semesters.map((s) => <option key={s} value={s}>Semester {s}</option>)}
              <option value="UNASSIGNED">Unassigned semester</option>
            </select>
          </label>
          <label>
            Search courses
            <input type="text" value={search} placeholder="Code or name..." onChange={(e) => props.onSearchChange(e.target.value)} />
          </label>
        </div>

        <div className="sidebar-section">
          <div className="list-header">
            <h3>Available Courses</h3>
            <span className="muted">{filtered.length} shown</span>
          </div>
          {filtered.length === 0 ? (
            <p className="muted">No courses match the selected filters.</p>
          ) : (
            <div className="course-list">
              {filtered.map((course) => (
                <CourseCard key={course.id} course={course} selected={props.selectedCodes.has(course.course_code)} onAdd={props.onAdd} onRemove={props.onRemove} onInfo={props.onInfo} />
              ))}
            </div>
          )}
        </div>

        {semester !== "UNASSIGNED" && filteredUnassigned.length > 0 && (
          <div className="sidebar-section">
            <button className="secondary small" onClick={() => setShowUnassigned((s) => !s)}>
              {showUnassigned ? "Hide" : "Show"} Unassigned semester ({filteredUnassigned.length})
            </button>
            {showUnassigned && (
              <>
                <p className="muted small-note">recommended_semester is "NA" in curriculum data; semester cannot be confirmed.</p>
                <div className="course-list">
                  {filteredUnassigned.map((course) => (
                    <CourseCard key={`u-${course.id}`} course={course} selected={props.selectedCodes.has(course.course_code)} onAdd={props.onAdd} onRemove={props.onRemove} onInfo={props.onInfo} />
                  ))}
                </div>
              </>
            )}
          </div>
        )}

        <div className="sidebar-section">
          <div className="list-header">
            <h3>Selected Courses ({selectedCourses.length})</h3>
            <span className="muted">Credits: {props.selectedCredits}</span>
          </div>
          <button className="danger small" onClick={props.onClear} disabled={selectedCourses.length === 0}>Clear selection</button>
          {selectedCourses.length === 0 ? (
            <p className="muted">No courses selected.</p>
          ) : (
            <div className="selected-list compact">
              {selectedCourses.map((c) => (
                <div key={c.id} className="selected-chip">
                  <span><b>{c.course_code}</b></span>
                  <button className="danger small" onClick={() => props.onRemove(c.course_code)}>Remove</button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
