// Strict validation of courses.json and timetableSlots.json. Extends data/scripts/validateCourses.js with checks that
// matter for automated updates (duplicate terms, unknown slots, impossible values). Returns { errors, warnings }.
import { NA, identity, isNA, termKey } from "./lib.mjs";

const REQUIRED = ["id", "course_code", "cross_listed_codes", "course_name", "level", "nature", "delivery_mode", "ltp", "credits", "eligibility", "curriculum_placements", "offerings", "prerequisites", "overlaps", "syllabus", "provenance"];
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const naOr = (v, test) => isNA(v) || test(v);

export function validateTimetable(cfg) {
  const errors = [];
  for (const id of "ABCDEFGHIJKLM") {
    const occ = cfg.shortSlots?.[id];
    if (!occ) { errors.push(`timetable: short slot ${id} missing`); continue; }
    const days = Object.values(occ).map((o) => o.day);
    if (Object.keys(occ).length !== 3 || new Set(days).size !== 3) errors.push(`timetable: slot ${id} must occur on 3 different days`);
  }
  for (const id of "NOPQRSTUVW") if (!cfg.longSlots?.[id]) errors.push(`timetable: long slot ${id} missing`);
  const used = new Map();
  for (const [id, occ] of Object.entries(cfg.shortSlots ?? {})) for (const [n, o] of Object.entries(occ)) {
    if (!cfg.days.includes(o.day) || !cfg.columns.some((c) => c.key === o.time)) errors.push(`timetable: ${id}${n} has an unknown day/time`);
    const k = `${o.day} ${o.time}`; if (used.has(k)) errors.push(`timetable: ${id}${n} and ${used.get(k)} are both at ${k}`); used.set(k, `${id}${n}`);
  }
  return errors;
}

export function validateCourses(courses, slotConfig) {
  const errors = [], warnings = [];
  const ids = new Set(), codes = new Set();
  const slotIds = new Set([...Object.keys(slotConfig.shortSlots), ...Object.keys(slotConfig.longSlots)]);
  courses.forEach((c, i) => {
    const w = `#${i} ${c?.course_code}`;
    for (const k of REQUIRED) if (!(k in c)) errors.push(`${w}: missing ${k}`);
    for (const k of Object.keys(c)) if (!REQUIRED.includes(k)) errors.push(`${w}: unexpected key ${k}`);
    if (!Number.isInteger(c.id)) errors.push(`${w}: id not an integer`);
    if (ids.has(c.id)) errors.push(`${w}: duplicate id ${c.id}`); ids.add(c.id);
    if (!c.course_code || typeof c.course_code !== "string") errors.push(`${w}: bad course_code`);
    const ident = identity(c.course_code, c.course_name);
    if (codes.has(ident)) errors.push(`${w}: duplicate course (${ident})`); codes.add(ident);
    if (!c.course_name || typeof c.course_name !== "string") errors.push(`${w}: bad course_name`);
    if (!naOr(c.level, Number.isInteger)) errors.push(`${w}: bad level`);
    for (const k of ["lecture", "tutorial", "practical"]) if (!naOr(c.ltp?.[k], isNum)) errors.push(`${w}: bad ltp.${k}`);
    for (const k of ["min", "max"]) if (!naOr(c.credits?.[k], isNum)) errors.push(`${w}: bad credits.${k}`);
    if (isNum(c.credits?.min) && isNum(c.credits?.max) && c.credits.min > c.credits.max) errors.push(`${w}: credits min > max`);
    if (isNum(c.credits?.min) && (c.credits.min < 0 || c.credits.max > 40)) errors.push(`${w}: credits out of range`);
    for (const k of ["programs", "disciplines"]) if (!naOr(c.eligibility?.[k], (v) => Array.isArray(v) && v.every((x) => typeof x === "string" && x))) errors.push(`${w}: bad eligibility.${k}`);
    if (!naOr(c.curriculum_placements, Array.isArray)) errors.push(`${w}: bad curriculum_placements`);
    if (Array.isArray(c.curriculum_placements)) for (const p of c.curriculum_placements) {
      if (!p.program || !p.discipline) errors.push(`${w}: placement missing program/discipline`);
      if (!naOr(p.recommended_semester, (v) => Number.isInteger(v) && v >= 1 && v <= 10)) errors.push(`${w}: placement semester out of range`);
    }
    if (!naOr(c.overlaps, Array.isArray)) errors.push(`${w}: bad overlaps`);
    if (!c.prerequisites || !("raw" in c.prerequisites) || !("expression" in c.prerequisites)) errors.push(`${w}: bad prerequisites`);
    if (!c.syllabus || !("raw" in c.syllabus) || !("modules" in c.syllabus)) errors.push(`${w}: bad syllabus`);
    if (!Array.isArray(c.provenance?.sources)) errors.push(`${w}: bad provenance`);
    if (!naOr(c.offerings, Array.isArray)) { errors.push(`${w}: bad offerings`); return; }
    if (isNA(c.offerings)) return;
    const seen = new Set();
    for (const o of c.offerings) {
      const k = termKey(o.term); if (seen.has(k)) errors.push(`${w}: two offerings for term ${k}`); seen.add(k);
      for (const f of ["lecture_slot", "tutorial_slot", "lab_slot"]) {
        const s = o[f]; if (!s || isNA(s)) continue;
        if (isNA(s.slots)) { if (!/^(NA|TBA|TBD|DEPT)$/i.test(String(s.raw))) warnings.push(`${w} ${k}: ${f} "${s.raw}" could not be read into slots`); continue; }
        for (const t of s.slots) {
          if (!slotIds.has(t.id)) errors.push(`${w} ${k}: ${f} uses unknown slot ${t.id}`);
          else if (slotConfig.shortSlots[t.id]) for (const n of t.occurrences) if (!slotConfig.shortSlots[t.id][String(n)]) warnings.push(`${w} ${k}: ${f} ${t.id}${n} does not exist in the timetable`);
        }
      }
    }
  });
  return { errors, warnings };
}

/** Courses that vanished or changed id: a merge must never do either. */
export function compareIntegrity(before, after) {
  const errors = [];
  const now = new Map(after.map((c) => [c.id, c]));
  for (const c of before) {
    const n = now.get(c.id);
    if (!n) errors.push(`course ${c.course_code} (id ${c.id}) was removed`);
    else if (n.course_code !== c.course_code) errors.push(`id ${c.id} changed code ${c.course_code} -> ${n.course_code}`);
  }
  return errors;
}
export { NA };
