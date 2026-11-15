import type { Course } from "../types/course";
import { getOfferingStatusInfo, getTimetableEligibility } from "../utils/offering";

interface Props {
  course: Course;
  onClose: () => void;
}

export default function CourseInfo({
  course,
  onClose
}: Props) {
  const status = getOfferingStatusInfo(course);
  const elig = getTimetableEligibility(course);
  return (
    <div className="course-info">
      <button onClick={onClose}>Close ✕</button>

      <h2>{course.course_name}</h2>

      <p>
        <strong>Course Code:</strong>{" "}
        {course.course_code}
      </p>

      <p>
        <strong>Credits:</strong>{" "}
        {course.credits.min === "NA"
          ? "NA"
          : course.credits.min}
      </p>

      <p>
        <strong>L-T-P:</strong> {course.ltp.raw}
      </p>

      <p>
        <strong>Offering status:</strong> {status.label}
      </p>
      <p>
        <strong>Timetable eligibility:</strong> {elig.eligible ? "Can be scheduled (if confirmed for selected term)" : `Cannot be scheduled — ${elig.reason}`}
      </p>

      <p>
        <strong>Prerequisites:</strong>{" "}
        {course.prerequisites.raw}
      </p>

      <h3>Syllabus</h3>

      <p>{course.syllabus.raw}</p>

      {course.syllabus.modules !== "NA" &&
        course.syllabus.modules.map((module, index) => (
          <div key={index}>
            <h4>{module.title}</h4>
            <ul>
              {module.topics.map((topic, i) => (
                <li key={i}>{topic}</li>
              ))}
            </ul>
          </div>
        ))}
    </div>
  );
}