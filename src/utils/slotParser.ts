import type { Course } from "../types/course";

export type SlotField = "lecture_slot" | "tutorial_slot" | "lab_slot";

export type ParsedSlotEntry = {
  raw: string;
  slotId: string;
  occurrence?: number; // 1..3 for short, 1 for long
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
  // Try to extract venue tokens after "/" segments; fallback to whole string
  const venues: string[] = [];
  const segRe = /([A-Z](?:\d+)?(?:\s*,\s*[A-Z](?:\d+)?)*)\s*\/\s*([^\n]+?)(?=(?:\s+[A-Z](?:\d+)?(?:\s*,\s*[A-Z](?:\d+)?)*)\/|$)/g;
  let m: RegExpExecArray | null;
  while ((m = segRe.exec(raw)) !== null) {
    const v = normalizeText(m[2]).replace(/,$/, "");
    if (v) venues.push(v);
  }
  return venues.length ? venues : (normalizeText(raw) ? [normalizeText(raw)] : []);
}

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
      const occs = s.occurrences;
      if (Array.isArray(occs) && occs.length) {
        for (const o of occs) out.push({ raw, slotId: sid, occurrence: o, venue });
      } else {
        out.push({ raw, slotId: sid, venue });
      }
    }
    return out;
  }
  // fallback parse from raw
  const tokenRe = /\b([A-Z])(\d{1,3})?\b/g;
  let m: RegExpExecArray | null;
  const seen = new Set<string>();
  while ((m = tokenRe.exec(raw)) !== null) {
    const sid = m[1];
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
