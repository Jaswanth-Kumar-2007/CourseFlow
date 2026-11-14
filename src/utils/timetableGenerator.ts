import type { Course } from "../types/course";
import type { Combination } from "../types/timetable";
import { resolveCourses } from "./timetableMapper";
import { analyzeMeetings } from "./conflictDetector";

export function generateTimetableForCourses(courses: Course[]) {
  const meetings = resolveCourses(courses);
  return analyzeMeetings(meetings);
}

export function signatureFor(courses: Course[]): string {
  return courses.map((c) => c.course_code).sort().join("|");
}

// Current data model has one fixed offering per course, so combinations are 1 (valid/invalid).
// This API supports navigation and future extension without duplicate generation.
export function generateCombinations(selectedCourses: Course[], limit = 20): Combination[] {
  if (selectedCourses.length === 0) return [];
  const sig = signatureFor(selectedCourses);
  const result = generateTimetableForCourses(selectedCourses);
  const combos: Combination[] = [{ courses: [...selectedCourses], result, signature: sig }];
  return combos.slice(0, Math.max(1, limit));
}

export function totalsForCourses(courses: Course[]) {
  // L-T-P is the source of truth for weekly workload. Timetable slot spans are
  // scheduling blocks and must not be used to derive weekly hours (a lab block
  // can be longer than the course's weekly practical hours).
  let lecture = 0, tutorial = 0, lab = 0, credits = 0;
  for (const c of courses) {
    const l = c.ltp?.lecture;
    const t = c.ltp?.tutorial;
    const p = c.ltp?.practical;
    if (typeof l === "number") lecture += l;
    if (typeof t === "number") tutorial += t;
    if (typeof p === "number") lab += p;
    const cr = c.credits?.min;
    if (typeof cr === "number") credits += cr;
  }
  return { lecture, tutorial, lab, credits };
}
