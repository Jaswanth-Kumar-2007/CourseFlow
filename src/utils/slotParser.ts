import type { Course } from "../types/course";
import slotConfig from "../data/timetableSlots.json";

export type SlotField = "lecture_slot" | "tutorial_slot" | "lab_slot";

export type ParsedSlotEntry = {
  raw: string;
  slotId: string;
  occurrence?: number;
  venue: string;
};

export function slotFieldToClassType(field: SlotField): "Lecture" | "Tutorial" | "Lab" {
  if (field === "lecture_slot") return "Lecture";
  if (field === "tutorial_slot") return "Tutorial";
  return "Lab";
}

function normalizeText(v: string | undefined | null) {
  return (v ?? "").replace(/\s+/g, " ").trim();
}

function splitVenueText(raw: string): string[] {
  const venues: string[] = [];
  const segRe = /([A-Z](?:\d+)?(?:\s*[,&]\s*[A-Z](?:\d+)?)*?)\s*\/\s*([^\n]+?)(?=(?:\s+[A-Z](?:\d+)?(?:\s*[,&]\s*[A-Z](?:\d+)?)*?)\/|$)/g;
  let m: RegExpExecArray | null;
  while ((m = segRe.exec(raw)) !== null) {
    const v = normalizeText(m[2]).replace(/,$/, "");
    if (v) venues.push(v);
  }
  if (venues.length) return venues;
  const simpleRe = /([A-Z](?:\d+)?(?:\s*[,&]\s*[A-Z](?:\d+)?)*?)\s*\/\s*([^\n]+)$/;
  const sm = simpleRe.exec(raw);
  if (sm) {
    const v = normalizeText(sm[2]).replace(/,$/, "");
    if (v) return [v];
  }
  return normalizeText(raw) ? [normalizeText(raw)] : [];
}

const KNOWN_SLOT_IDS = new Set([
  ...Object.keys(slotConfig.shortSlots),
  ...Object.keys(slotConfig.longSlots),
]);

export function getCourseSlotField(course: Course, field: SlotField) {
  const offerings = course.offerings;
  if (offerings === "NA" || !Array.isArray(offerings) || offerings.length === 0) return null;
  const slot = offerings[0]?.[field];
  if (!slot || slot === "NA") return null;
  return slot;
}

export function getCourseInstructors(course: Course): string {
  const offerings = course.offerings;
  if (offerings === "NA" || !Array.isArray(offerings) || offerings.length === 0) return "NA";
  const ins = offerings[0]?.instructors;
  if (!ins || ins === "NA" || !Array.isArray(ins) || ins.length === 0) return "NA";
  return ins.join(", ");
}

export function parseSlotField(course: Course, field: SlotField): ParsedSlotEntry[] {
  const slot = getCourseSlotField(course, field);
  if (!slot) return [];
  const raw = typeof slot.raw === "string" ? slot.raw : "NA";
  if (!raw || raw === "NA" || raw.toUpperCase() === "TBA") {
    return [];
  }
  const venueHints = Array.isArray(slot.venues) ? slot.venues.filter(Boolean) : splitVenueText(raw);
  const venue = venueHints.length ? venueHints.join("; ") : "NA";
  const slotsArr = Array.isArray(slot.slots) ? slot.slots : null;
  const out: ParsedSlotEntry[] = [];
  if (slotsArr && slotsArr.length) {
    for (const s of slotsArr) {
      const sid = s.id;
      if (!KNOWN_SLOT_IDS.has(sid)) {
        console.warn(`[slotParser] Unknown slot ID "${sid}" in course ${course.course_code} field ${field} (raw: ${raw})`);
      }
      const occs = s.occurrences;
      if (Array.isArray(occs) && occs.length) {
        for (const o of occs) out.push({ raw, slotId: sid, occurrence: o, venue });
      } else {
        out.push({ raw, slotId: sid, venue });
      }
    }
    return out;
  }
  const tokenRe = /\b([A-Z])(\d{1,3})?\b/g;
  let m: RegExpExecArray | null;
  const seen = new Set<string>();
  while ((m = tokenRe.exec(raw)) !== null) {
    const sid = m[1];
    if (!KNOWN_SLOT_IDS.has(sid)) {
      console.warn(`[slotParser] Unknown slot ID "${sid}" in course ${course.course_code} field ${field} (raw: ${raw})`);
    }
    const occStr = m[2];
    if (occStr) {
      for (const ch of occStr) {
        const key = `${sid}-${ch}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ raw, slotId: sid, occurrence: Number(ch), venue });
      }
    } else {
      const key = `${sid}-`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ raw, slotId: sid, venue });
    }
  }
  return out;
}

export function validateSlotIds(course: Course): string[] {
  const issues: string[] = [];
  const offerings = course.offerings;
  if (offerings === "NA" || !Array.isArray(offerings)) return issues;
  for (const offering of offerings) {
    if (!offering) continue;
    for (const field of ["lecture_slot", "tutorial_slot", "lab_slot"] as SlotField[]) {
      const slot = offering[field];
      if (!slot || slot === "NA") continue;
      const slotsArr = Array.isArray(slot.slots) ? slot.slots : null;
      if (slotsArr) {
        for (const s of slotsArr) {
          if (!KNOWN_SLOT_IDS.has(s.id)) {
            issues.push(`Unknown slot ID "${s.id}" in ${field} (raw: ${slot.raw})`);
          }
        }
      } else if (slot.raw && slot.raw !== "NA" && slot.raw !== "TBA") {
        const tokenRe = /\b([A-Z])(\d{1,3})?\b/g;
        let m: RegExpExecArray | null;
        while ((m = tokenRe.exec(slot.raw)) !== null) {
          if (!KNOWN_SLOT_IDS.has(m[1])) {
            issues.push(`Unknown slot ID "${m[1]}" in ${field} (raw: ${slot.raw})`);
          }
        }
      }
    }
  }
  return issues;
}