import type { Course } from "../types/course";
import { getTimetableEligibility } from "./offering";

export function addCourse(
  selectedCourses: Course[],
  newCourse: Course
): {
  courses: Course[];
  message: string;
} {
  const alreadyAdded = selectedCourses.some(
    (course) => course.course_code === newCourse.course_code
  );

  if (alreadyAdded) {
    return {
      courses: selectedCourses,
      message: `${newCourse.course_code} is already selected.`,
    };
  }

  const eligibility = getTimetableEligibility(newCourse);
  if (!eligibility.eligible) {
    return {
      courses: selectedCourses,
      message: `${newCourse.course_code} cannot be scheduled: ${eligibility.reason ?? "Not eligible for timetable generation."}`,
    };
  }

  return {
    courses: [...selectedCourses, newCourse],
    message: `${newCourse.course_code} added.`,
  };
}

export function removeCourse(
  selectedCourses: Course[],
  courseCode: string
): Course[] {
  return selectedCourses.filter(
    (course) => course.course_code !== courseCode
  );
}
