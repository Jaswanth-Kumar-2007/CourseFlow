// The two places where AI is used. Both send only extracted text, and both treat the answer as untrusted:
// every item must pass deterministic checks (known course code that literally appears in the source text, allowed
// program / discipline / category, sane semester) or it is rejected and listed in the report for a human.
import { NA, norm } from "./lib.mjs";
import { codeKey } from "./merge.mjs";
import { parseSlotCell } from "./slots.mjs";

export const PROGRAMS = ["BTech", "MTech", "MSc", "PhD"];

const PLACEMENT_SCHEMA = {
  type: "object", additionalProperties: false, required: ["placements"],
  properties: { placements: { type: "array", items: { type: "object", additionalProperties: false, required: ["course_code", "program", "discipline", "category", "recommended_semester", "mandatory"],
    properties: { course_code: { type: "string" }, program: { type: "string" }, discipline: { type: "string" }, category: { type: "string" }, recommended_semester: { type: "integer" }, mandatory: { type: "boolean" } } } } },
};

/** Pages of the Course of Study that hold the semester-wise curriculum grids (before the course descriptions). */
export function curriculumPages(extracted, knownCodes) {
  return extracted.pages.filter((pg) => {
    const codes = (pg.text.match(/\b[A-Z]{2,4}\d{3}[A-Z]?\b/g) ?? []).filter((c) => knownCodes.has(codeKey(c)));
    const grid = /semester/i.test(pg.text) || /\b(I|II|III|IV|V|VI|VII|VIII)\b/.test(pg.text);
    const description = /Credits\s*\(\d/.test(pg.text);
    return codes.length >= 4 && grid && !description;
  });
}

/**
 * Reads curriculum placements from the text of one page. `vocab` = { disciplines:Set, categories:Set }.
 * Returns { accepted, rejected:[{item, reason}] }.
 */
export async function extractPlacements({ ask, page, knownCodes, vocab }) {
  const prompt = [
    "Below is the extracted text (and table cells) of one page of a university Course of Study. The page lists the semester-wise curriculum of one or more programs.",
    "Return every course that appears in a semester grid as a placement. Copy course codes exactly as written; do not infer courses that are not on the page.",
    "program must be one of BTech, MTech, MSc, PhD. discipline is the branch abbreviation shown on the page (e.g. CSE, EE). category is the category printed for the course (e.g. PC, PE, OE, NC, Thesis);",
    "use the abbreviation only. recommended_semester is the semester number (Roman numerals converted). mandatory is true for core courses and false for electives.",
    "If the page contains no curriculum grid, return an empty list.",
    "", `PAGE ${page.page} TEXT:`, page.text, "", "TABLE CELLS (JSON):", JSON.stringify(page.tables),
  ].join("\n");
  const answer = await ask({ system: "You extract structured data from document text. You never invent values.", prompt, schema: PLACEMENT_SCHEMA });
  const res = checkPlacements(answer.placements ?? [], { pageText: page.text, knownCodes, vocab });
  // Omissions: known course codes that are on the page but that the model did not return at all.
  const returned = new Set((answer.placements ?? []).map((p) => codeKey(p.course_code)));
  const onPage = new Set((page.text.match(/\b[A-Z]{2,4}\s?\d{3}[A-Z]?\b/g) ?? []).map(codeKey).filter((c) => knownCodes.has(c)));
  res.missing = [...onPage].filter((c) => !returned.has(c));
  return res;
}

export function checkPlacements(items, { pageText, knownCodes, vocab }) {
  const accepted = [], rejected = [];
  const flat = pageText.replace(/\s+/g, "").toUpperCase();
  const seen = new Set();
  for (const it of items) {
    const reject = (reason) => rejected.push({ item: it, reason });
    const code = codeKey(it.course_code);
    if (!knownCodes.has(code)) { reject("course code not in the dataset"); continue; }
    if (!flat.includes(code)) { reject("course code does not appear on that page"); continue; }
    if (!PROGRAMS.includes(it.program)) { reject(`unknown program "${it.program}"`); continue; }
    if (!vocab.disciplines.has(it.discipline)) { reject(`unknown discipline "${it.discipline}"`); continue; }
    if (!flat.includes(it.discipline.toUpperCase())) { reject("discipline does not appear on that page"); continue; }
    if (vocab.categories.size && !vocab.categories.has(it.category)) { reject(`unknown category "${it.category}"`); continue; }
    const max = it.program === "BTech" ? 8 : 6;
    if (!Number.isInteger(it.recommended_semester) || it.recommended_semester < 1 || it.recommended_semester > max) { reject(`semester ${it.recommended_semester} out of range for ${it.program}`); continue; }
    const key = `${code}|${it.program}|${it.discipline}`;
    if (seen.has(key)) { reject("duplicate within the page"); continue; }
    seen.add(key);
    accepted.push({ ...it, course_code: it.course_code.replace(/\s+/g, "") });
  }
  return { accepted, rejected };
}

const REVIEW_SCHEMA = {
  type: "object", additionalProperties: false, required: ["rows"],
  properties: { rows: { type: "array", items: { type: "object", additionalProperties: false, required: ["row", "course_code", "lecture_slot", "tutorial_slot", "lab_slot"],
    properties: { row: { type: "integer" }, course_code: { type: "string" }, lecture_slot: { type: "string" }, tutorial_slot: { type: "string" }, lab_slot: { type: "string" } } } } },
};

/**
 * Second opinion on rows the deterministic parser flagged. The model only returns corrected *cell text*; the text is
 * accepted only if the deterministic parser can read it, and only if it differs from what is already there.
 * Returns { fixes:[{index, field, value}], rejected:[] }.
 */
export async function reviewFlaggedRows({ ask, flagged }) {
  if (!flagged.length) return { fixes: [], rejected: [] };
  const rows = flagged.map((f, n) => ({ row: n, page: f.record.page, problems: f.record.flags, cells: f.cells }));
  const prompt = [
    "Each item is a row of a university course-list table whose cells could not be interpreted automatically.",
    "Return, for every row, the corrected text of the course code and of the lecture / tutorial / lab slot cells.",
    "Slot cells look like 'D/L-102', 'H3/ED-1 201/202', 'S12, U12/DEPT', 'T23 & R23', 'X' or 'NA'. Fix only clear extraction damage (stray line breaks, merged or split letters).",
    "If a cell is fine, return it unchanged. If you cannot tell, return it unchanged. Never invent a slot.",
    "", JSON.stringify(rows),
  ].join("\n");
  const answer = await ask({ system: "You repair text extracted from tables. You never invent values.", prompt, schema: REVIEW_SCHEMA });
  const fixes = [], rejected = [];
  for (const r of answer.rows ?? []) {
    const f = flagged[r.row];
    if (!f) { rejected.push({ row: r.row, reason: "unknown row" }); continue; }
    for (const [field, cellKey] of [["lecture_slot", "lecture"], ["tutorial_slot", "tutorial"], ["lab_slot", "lab"]]) {
      const before = norm(f.cells[cellKey] ?? ""), after = norm(r[field]);
      if (after === before || !after) continue;
      const parsed = parseSlotCell(after);
      if (!parsed.ok) { rejected.push({ row: r.row, reason: `${field} "${after}" is still unreadable` }); continue; }
      fixes.push({ index: f.index, field, value: { raw: parsed.raw, slots: parsed.slots, venues: parsed.venues } });
    }
  }
  return { fixes, rejected };
}
export { NA };
