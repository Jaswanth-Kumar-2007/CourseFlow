import type { Course, Maybe, Offering, OfferingTerm, SlotInfo } from "../types/course";
import meta from "../data/meta.json";

export type OfferingDisplayStatus = "Offered" | "Not Offered" | "Offering information unavailable";

export function getAllOfferings(course: Course): Offering[] {
  if (course.offerings === "NA" || !Array.isArray(course.offerings)) return [];
  return course.offerings.filter((o): o is Offering => !!o && typeof o === "object");
}

const known = (v: unknown) => typeof v === "string" && v !== "NA" && v !== "";
const currentTerm = meta.current_term as OfferingTerm;

/**
 * The offering that applies to the current term (src/data/meta.json). Order of preference:
 * the exact term; the same semester type where one side has no academic year recorded; an offering with no term
 * recorded at all; otherwise nothing, because an offering for a different, known term must not be shown as current.
 * When no current term is configured, the most recently listed offering is used.
 */
export function pickOffering(course: Course, term: OfferingTerm = currentTerm): Offering | undefined {
  const all = getAllOfferings(course);
  if (all.length === 0) return undefined;
  if (!known(term?.semester_type)) return all[all.length - 1];
  const sem = (o: Offering) => o.term?.semester_type;
  const year = (o: Offering) => o.term?.academic_year;
  const exact = all.find((o) => sem(o) === term.semester_type && year(o) === term.academic_year);
  if (exact) return exact;
  const loose = all.filter((o) => sem(o) === term.semester_type && (!known(year(o)) || !known(term.academic_year)));
  if (loose.length) return loose[loose.length - 1];
  return all.filter((o) => !known(sem(o))).pop();
}

export function getOfferings(course: Course): Offering[] {
  const picked = pickOffering(course);
  return picked ? [picked] : [];
}

export function getOfferingStatusInfo(course: Course): { label: OfferingDisplayStatus; hasExplicitUnoffered: boolean; hasOffered: boolean; hasUnknown: boolean } {
  const offerings = getOfferings(course);
  if (offerings.length === 0) return { label: "Offering information unavailable", hasExplicitUnoffered: false, hasOffered: false, hasUnknown: true };
  const statuses = offerings.map((o) => (o.status === "NA" ? "NA" : String(o.status || "NA")).toLowerCase());
  const hasOffered = statuses.some((s) => s === "offered");
  const hasExplicitUnoffered = statuses.some((s) => s === "unoffered" || s === "not offered" || s === "cancelled");
  const hasUnknown = statuses.some((s) => s === "na" || s === "unknown" || s === "");
  if (hasOffered) return { label: "Offered", hasExplicitUnoffered, hasOffered, hasUnknown };
  if (hasExplicitUnoffered && !hasOffered) return { label: "Not Offered", hasExplicitUnoffered, hasOffered, hasUnknown };
  return { label: "Offering information unavailable", hasExplicitUnoffered, hasOffered, hasUnknown: true };
}

function slotHasAnySchedule(slot: Maybe<SlotInfo> | undefined): boolean {
  if (!slot || slot === "NA") return false;
  const raw = typeof slot.raw === "string" ? slot.raw.trim() : "";
  const hasSlots = Array.isArray(slot.slots) && slot.slots.length > 0;
  if (hasSlots) return true;
  if (raw && raw !== "NA" && raw.toUpperCase() !== "TBA" && raw.toUpperCase() !== "TBD") return true;
  return false;
}

export function courseHasValidSchedule(course: Course): boolean {
  const offerings = getOfferings(course);
  if (offerings.length === 0) return false;
  return offerings.some((o) =>
    slotHasAnySchedule(o.lecture_slot) || slotHasAnySchedule(o.tutorial_slot) || slotHasAnySchedule(o.lab_slot)
  );
}

export function getTimetableEligibility(course: Course): { eligible: boolean; reason?: string } {
  const info = getOfferingStatusInfo(course);
  const hasSchedule = courseHasValidSchedule(course);
  if (!hasSchedule) {
    return { eligible: false, reason: "No valid timetable/schedule information is available for this course." };
  }
  if (info.label === "Not Offered") {
    return { eligible: false, reason: "Course is marked as not offered for the available offering record and cannot be scheduled for the selected term." };
  }
  if (info.label === "Offering information unavailable") {
    return { eligible: false, reason: "Offering status is unavailable; course cannot be scheduled without confirmed offering information." };
  }
  // Offered (or offered among records): allow scheduling if schedule exists
  if (info.hasOffered) return { eligible: true };
  return { eligible: false, reason: "Course cannot be scheduled for the selected term." };
}

/** "Winter 2026-27" - the term whose offerings the app shows (src/data/meta.json). */
export function currentTermLabel(): string {
  const t = currentTerm;
  if (!known(t?.semester_type)) return "";
  return known(t.academic_year) ? `${t.semester_type} ${t.academic_year}` : t.semester_type;
}
