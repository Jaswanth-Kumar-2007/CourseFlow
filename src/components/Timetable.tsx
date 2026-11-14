import type { Course } from "../types/course";
import type { TimetableResult } from "../types/timetable";
import TimetableGrid from "./TimetableGrid";
import { getCourseSlotIssues } from "../utils/timetableMapper";
import { buildEmptyGrid } from "../utils/conflictDetector";

type Props = {
  selectedCourses: Course[];
  result: TimetableResult | null;
};

function emptyResult(): TimetableResult {
  return { meetings: [], conflicts: [], cells: buildEmptyGrid(), unresolved: [], isValid: true };
}

export default function Timetable({ selectedCourses, result }: Props) {
  const res = result ?? emptyResult();
  const missingInfo: { code: string; issues: string[] }[] = [];
  for (const c of selectedCourses) {
    const issues = getCourseSlotIssues(c);
    if (issues.length) missingInfo.push({ code: c.course_code, issues });
  }
  const hasAnyPlaced = res.meetings.some((m) => m.placement && !m.unresolved);

  return (
    <section className="panel" id="timetable-print-area">
      <h2>Weekly Timetable</h2>
      {selectedCourses.length === 0 && (
        <p className="muted">No courses selected. Use the sidebar to add courses; the timetable updates automatically.</p>
      )}
      {missingInfo.length > 0 && (
        <div className="alert warn compact">
          <strong>Some slot information is missing/unresolved:</strong>
          <ul>
            {missingInfo.map((m) => <li key={m.code}><b>{m.code}</b>: {m.issues.join("; ")}</li>)}
          </ul>
        </div>
      )}
      <TimetableGrid result={res} />
      {selectedCourses.length > 0 && !hasAnyPlaced && (
        <div className="alert warn">
          <strong>Cannot place selected courses on the weekly grid.</strong>
          <p>Timetable/slot information is missing or unresolved for the selection.</p>
        </div>
      )}
    </section>
  );
}
