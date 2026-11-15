import type { Course, Offering } from "../types/course";

export type OfferingDisplayStatus = "Offered" | "Not Offered" | "Offering information unavailable";

export function getOfferings(course: Course): Offering[] {
  if (course.offerings === "NA" || !Array.isArray(course.offerings)) return [];
  return course.offerings.filter((o): o is Offering => !!o && typeof o === "object");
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

function slotHasAnySchedule(slot: any): boolean {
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
