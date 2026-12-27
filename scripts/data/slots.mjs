// Parses the "Slot \ Venue" cells of the course lists into the structure stored in courses.json.
// Conventions (taken from the existing dataset): "D/L-102" = slot D (all three weekly occurrences) in venue L-102;
// "H3/..." = only the 3rd occurrence; "U12, S12/DEPT" = slots U and S, occurrences 1 and 2; long slots (N–W, once a week) with no
// digit are occurrence 1; X occurs once a week; unparseable cells keep their raw text with slots "NA".
import { NA, norm } from "./lib.mjs";

export const SHORT = new Set("ABCDEFGHIJKLMX".split(""));
export const LONG = new Set("NOPQRSTUVW".split(""));
const EMPTY = new Set(["", "NA", "TBA", "TBD", "-", "--", "N/A", "NONE", "DEPT"]);

export function parseSlotCell(rawCell) {
  const raw = String(rawCell ?? "").replace(/\r/g, "").split("\n").map((l) => l.trim()).filter(Boolean).join("\n");
  if (EMPTY.has(raw.toUpperCase())) return { raw: raw === "" ? NA : raw, slots: NA, venues: NA, ok: true };
  const flat = norm(raw);
  const cut = flat.indexOf("/");
  const head = norm(cut >= 0 ? flat.slice(0, cut) : flat);
  const tail = norm(cut >= 0 ? flat.slice(cut + 1) : "");
  let tokens = head.split(/[\s,&]+/).filter(Boolean);
  if (tokens.length === 1 && /^[A-Z]{2,}$/.test(tokens[0])) tokens = tokens[0].split("");   // "OWQSU"
  if (!tokens.length || !tokens.every((t) => /^[A-Z]\d*$/.test(t) && (SHORT.has(t[0]) || LONG.has(t[0])))) {
    return { raw, slots: NA, venues: NA, ok: false };
  }
  const slots = tokens.map((t) => {
    const digits = t.slice(1).split("").map(Number).filter((d) => d >= 1 && d <= 3);
    return { id: t[0], occurrences: digits.length ? digits : t[0] === "X" ? [1] : SHORT.has(t[0]) ? [1, 2, 3] : [1] };
  });
  const venues = tail && !/batch/i.test(tail) ? [tail] : NA;
  return { raw, slots, venues, ok: true };
}
