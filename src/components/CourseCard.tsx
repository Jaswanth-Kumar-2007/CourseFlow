import type { Course } from "../types/course";
import { getCourseInstructors } from "../utils/slotParser";
import { getSharedDisciplineBadges, isSharedCourse } from "../utils/discipline";
import { getOfferingStatusInfo, getTimetableEligibility } from "../utils/offering";

type Props = {
  course: Course;
  selected: boolean;
  onAdd: (course: Course) => void;
  onRemove: (code: string) => void;
  onInfo: (course: Course) => void;
};

function slotText(course: Course, key: "lecture_slot" | "tutorial_slot" | "lab_slot") {
  const off = course.offerings;
  if (off === "NA" || !off?.[0]) return "NA";
  const s = off[0][key];
  if (!s || s === "NA") return "NA";
  return s.raw || "NA";
}

export default function CourseCard({ course, selected, onAdd, onRemove, onInfo }: Props) {
  const credits = course.credits.min === "NA" ? "NA" : String(course.credits.min);
  const shared = isSharedCourse(course) ? getSharedDisciplineBadges(course) : [];
  const status = getOfferingStatusInfo(course);
  const eligibility = getTimetableEligibility(course);
  const canSchedule = eligibility.eligible;
  return (
    <div className={`course-card ${selected ? "selected" : ""}`}>
      <div className="course-card-main">
        <div className="course-card-title">
          <strong>{course.course_code}</strong>
          <span className="course-name">{course.course_name}</span>
          <span className={`status-badge status-${status.label === "Offered" ? "offered" : status.label === "Not Offered" ? "not-offered" : "unknown"}`}>{status.label}</span>
          {shared.length > 0 && <span className="shared-badge">Shared: {shared.join(", ")}</span>}
        </div>
        <div className="course-meta-grid">
          <span><b>Credits:</b> {credits}</span>
          <span><b>L-T-P:</b> {course.ltp.raw}</span>
          <span><b>Instructor:</b> {getCourseInstructors(course)}</span>
          <span><b>Lecture:</b> {slotText(course, "lecture_slot")}</span>
          <span><b>Tutorial:</b> {slotText(course, "tutorial_slot")}</span>
          <span><b>Lab:</b> {slotText(course, "lab_slot")}</span>
        </div>
        {!canSchedule && !selected && <div className="muted small-note"><b>Cannot schedule:</b> {eligibility.reason}</div>}
      </div>
      <div className="actions">
        <button className="secondary" onClick={() => onInfo(course)}>Info</button>
        {selected ? (
          <button className="danger" onClick={() => onRemove(course.course_code)}>Remove</button>
        ) : (
          <button onClick={() => onAdd(course)} disabled={!canSchedule} title={!canSchedule ? eligibility.reason : "Add to timetable"}>Add</button>
        )}
      </div>
    </div>
  );
}
