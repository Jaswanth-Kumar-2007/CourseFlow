import slotConfig from "../data/timetableSlots.json";
import type { DayName, Placement, ResolvedMeeting } from "../types/timetable";
import type { Course } from "../types/course";
import { getCourseInstructors, parseSlotField, slotFieldToClassType, type SlotField } from "./slotParser";

type ShortSlotMap = Record<string, Record<string, { day: DayName; time: string }>>;
type LongSlotMap = Record<string, { day: DayName; start: string; span: number; label: string }>;

const shortSlots = slotConfig.shortSlots as ShortSlotMap;
const longSlots = slotConfig.longSlots as LongSlotMap;
const validDays = new Set(slotConfig.days as DayName[]);

function isDay(d: string): d is DayName {
  return validDays.has(d as DayName);
}

export function mapSlotToPlacement(slotId: string, occurrence?: number): { placement?: Placement; reason?: string } {
  const sid = slotId.toUpperCase();
  if (longSlots[sid]) {
    const l = longSlots[sid];
    if (!isDay(l.day)) return { reason: `Invalid day mapping for slot ${sid}` };
    return {
      placement: {
        day: l.day,
        time: l.start,
        span: l.span,
        label: l.label,
        slotId: sid,
        occurrence,
      },
    };
  }
  if (shortSlots[sid]) {
    const occKey = occurrence ? String(occurrence) : undefined;
    const entry = occKey ? shortSlots[sid][occKey] : undefined;
    if (entry && isDay(entry.day)) {
      return {
        placement: {
          day: entry.day,
          time: entry.time,
          span: 1,
          label: slotConfig.columns.find((c) => c.key === entry.time)?.label?.replace("–", "-") ?? entry.time,
          slotId: sid,
          occurrence,
        },
      };
    }
    // if occurrence missing or unknown, try to be safe: unresolved (do not guess order)
    if (!occurrence) return { reason: `Missing occurrence for short slot ${sid}` };
    return { reason: `No mapping for ${sid}${occurrence} in official timetable` };
  }
  return { reason: `Unknown slot identifier ${sid}` };
}

export function resolveCourseMeetings(course: Course): ResolvedMeeting[] {
  const fields: SlotField[] = ["lecture_slot", "tutorial_slot", "lab_slot"];
  const meetings: ResolvedMeeting[] = [];
  const instructor = getCourseInstructors(course);
  const seen = new Set<string>();
  for (const field of fields) {
    const entries = parseSlotField(course, field);
    const classType = slotFieldToClassType(field);
    for (const e of entries) {
      const mapped = mapSlotToPlacement(e.slotId, e.occurrence);
      if (mapped.placement) {
        // A long slot occurs once per week regardless of how many occurrence
        // numbers are listed (e.g. "O23"). Deduplicate by the actual placed
        // day/time so the same lab slot is not processed multiple times.
        const dedupeKey = `${course.course_code}|${classType}|${mapped.placement.day}|${mapped.placement.time}|${mapped.placement.span}`;
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);
        meetings.push({
          courseCode: course.course_code,
          courseName: course.course_name,
          classType,
          instructor,
          venue: e.venue || "NA",
          rawSlot: e.raw,
          slotId: e.slotId,
          occurrence: e.occurrence,
          placement: mapped.placement,
          unresolved: false,
        });
      } else {
        meetings.push({
          courseCode: course.course_code,
          courseName: course.course_name,
          classType,
          instructor,
          venue: e.venue || "NA",
          rawSlot: e.raw,
          slotId: e.slotId,
          occurrence: e.occurrence,
          unresolved: true,
          reason: mapped.reason || "Unresolved slot mapping",
        });
      }
    }
  }
  return meetings;
}

export function resolveCourses(courses: Course[]): ResolvedMeeting[] {
  return courses.flatMap(resolveCourseMeetings);
}

export function getCourseSlotIssues(course: Course): string[] {
  const issues: string[] = [];
  const offerings = course.offerings;
  if (offerings === "NA" || !Array.isArray(offerings) || offerings.length === 0) {
    issues.push("No offering/timetable information available");
    return issues;
  }
  const o = offerings[0];
  const check = (label: string, field: SlotField) => {
    const slot = o[field];
    if (!slot || slot === "NA") return;
    const raw = slot.raw;
    if (raw === "TBA") issues.push(`${label} slot is TBA (${raw})`);
  };
  check("Lecture", "lecture_slot");
  check("Tutorial", "tutorial_slot");
  check("Lab", "lab_slot");
  const meetings = resolveCourseMeetings(course);
  for (const m of meetings) if (m.unresolved) issues.push(`${m.classType} slot unresolved: ${m.rawSlot}${m.reason ? ` (${m.reason})` : ""}`);
  if (meetings.length === 0) {
    const hasAny = [o.lecture_slot, o.tutorial_slot, o.lab_slot].some((s) => s && s !== "NA" && s.raw && s.raw !== "NA");
    if (!hasAny) issues.push("No lecture/tutorial/lab slot data provided");
  }
  return issues;
}
