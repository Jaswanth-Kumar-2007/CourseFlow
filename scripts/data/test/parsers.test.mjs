import test from "node:test";
import assert from "node:assert/strict";
import { parseSlotCell } from "../slots.mjs";
import { parseListRow, parseCredits, parseLtp, parseInstructors } from "../list-parse.mjs";
import { parseDescriptions, parseOverlaps, parsePrerequisiteExpression } from "../cos-parse.mjs";
import { classify, termFromName } from "../sources.mjs";
import { identity, normSemester, normTerm, normYear } from "../lib.mjs";

test("slot cells", () => {
  assert.deepEqual(parseSlotCell("D/L-102"), { raw: "D/L-102", slots: [{ id: "D", occurrences: [1, 2, 3] }], venues: ["L-102"], ok: true });
  assert.deepEqual(parseSlotCell("H3/ED-1 201/202").slots, [{ id: "H", occurrences: [3] }]);
  assert.deepEqual(parseSlotCell("U12, S12/DEPT").slots, [{ id: "U", occurrences: [1, 2] }, { id: "S", occurrences: [1, 2] }]);
  assert.deepEqual(parseSlotCell("T23 & R23").slots.map((s) => s.id + s.occurrences.join("")), ["T23", "R23"]);
  assert.deepEqual(parseSlotCell("OWQSU").slots.map((s) => s.id), ["O", "W", "Q", "S", "U"]);
  assert.deepEqual(parseSlotCell("N").slots, [{ id: "N", occurrences: [1] }]);      // long slot: once a week
  assert.deepEqual(parseSlotCell("X").slots, [{ id: "X", occurrences: [1] }]);
  assert.equal(parseSlotCell("TBA").slots, "NA");
  assert.equal(parseSlotCell("").raw, "NA");
  assert.equal(parseSlotCell("Z9 nonsense").ok, false);          // unreadable -> flagged, never guessed
});

test("list row parsing", () => {
  const r = parseListRow({ page: 1, cells: { code: "MAL403/IC105", name: "Linear Algebra *", ltp: "3-1-0", credits: "4", discipline: "CSE/M\nT", program: "BTech/MSc", lecture: "A/L-1", tutorial: "", lab: "", instructor: "Dr. A,\nDr. B" } });
  assert.equal(r.course_code, "MAL403"); assert.deepEqual(r.cross_codes, ["IC105"]);
  assert.deepEqual(r.disciplines, ["CSE", "MT"]); assert.deepEqual(r.instructors, ["Dr. A", "Dr. B"]);
  assert.deepEqual(r.flags, []);
  assert.deepEqual(parseCredits("1 to 4"), { min: 1, max: 4 });
  assert.equal(parseLtp("X-X-X").raw, "NA");
  assert.equal(parseInstructors("TBD"), "NA");
  assert.ok(parseListRow({ page: 1, cells: { code: "???", name: "x", lecture: "Q9Q" } }).flags.length >= 1);
  assert.deepEqual(parseListRow({ page: 1, cells: { code: "LALxxx", name: "x" } }).flags, []);   // placeholder codes are legitimate
});

test("course of study descriptions", () => {
  const text = ["BML512 Molecular Biology", "3 Credits (3-0-0)", "Prerequisite(s): BML101 or equivalent", "Overlap with: BML101 (10%)", "Cell basics and", "more syllabus text.", "CYL601 Organometallic Chemistry", "3 Credits (3-0-0)", "Prerequisite(s): None", "Overlap with: NA", "Definition of complexes."].join("\n");
  const d = parseDescriptions({ pages: [{ page: 1, text, tables: [] }] });
  assert.equal(d.size, 2);
  assert.equal(d.get("BML512").prerequisites_raw, "BML101 or equivalent");
  assert.equal(d.get("BML512").syllabus_raw, "Cell basics and more syllabus text.");
  assert.equal(d.get("CYL601").overlap_raw, "NA");
  assert.deepEqual(parseOverlaps("CSL253 (10%), CSL201 (1%)"), [{ course_code: "CSL253", percentage: 10 }, { course_code: "CSL201", percentage: 1 }]);
  assert.deepEqual(parseOverlaps("35% ECL 504"), [{ course_code: "ECL504", percentage: 35 }]);
  assert.equal(parseOverlaps("Nill"), "NA");
});

test("prerequisite expressions follow the existing data conventions", () => {
  assert.deepEqual(parsePrerequisiteExpression("None"), { text: "None" });
  assert.deepEqual(parsePrerequisiteExpression("IC100"), { course_code: "IC100" });
  assert.deepEqual(parsePrerequisiteExpression("CSL202 and CSL251"), { all_of: [{ course_code: "CSL202" }, { course_code: "CSL251" }] });
  assert.deepEqual(parsePrerequisiteExpression("ECL203, ECL214"), { text: "ECL203, ECL214", course_codes: ["ECL203", "ECL214"] });
  assert.deepEqual(parsePrerequisiteExpression("MAL100 or equivalent"), { any_of: [{ course_code: "MAL100" }, { text: "equivalent" }] });
  assert.deepEqual(parsePrerequisiteExpression("Basics of probability"), { text: "Basics of probability" });
});

test("file names", () => {
  assert.equal(classify("List of courses Winter 2026-27.pdf"), "list");
  assert.equal(classify("Common Time Table.pdf"), "timetable");
  assert.equal(classify("Course_of_Study.pdf"), "cos");
  assert.equal(classify("notes.pdf"), "unknown");
  assert.deepEqual(termFromName("List of courses Monsoon 2026-27.pdf"), { semester_type: "Monsoon", academic_year: "2026-27" });
  assert.deepEqual(termFromName("list_of_courses_WINTER_2026_27.pdf"), { semester_type: "Winter", academic_year: "2026-27" });
  assert.deepEqual(termFromName("List of courses monsoon 2026-2027.pdf"), { semester_type: "Monsoon", academic_year: "2026-27" });
  assert.match(termFromName("List of courses Winter 2027.pdf").termError, /ambiguous/);   // a lone year is never guessed
  assert.equal(termFromName("List of courses Summer 2026-27.pdf"), null);                  // only Monsoon and Winter exist
  assert.equal(termFromName("List_of_courses_V4.pdf"), null);
});

test("placeholder codes are told apart by name", () => {
  assert.notEqual(identity("LALxxx", "Urbanisms in Colonial South Asia"), identity("LALXXX", "Financial Econometrics"));
  assert.equal(identity("CSL 100", "Intro"), identity("csl100", "Other"));
});

test("semesters: only Monsoon and Winter, any capitalisation", () => {
  for (const v of ["winter", "WINTER", "Winter", " wInTeR "]) assert.equal(normSemester(v), "Winter");
  for (const v of ["monsoon", "MONSOON", "Monsoon"]) assert.equal(normSemester(v), "Monsoon");
  for (const v of ["summer", "spring", "autumn", "", null]) assert.equal(normSemester(v), null);
  assert.equal(normYear("2026/27"), "2026-27"); assert.equal(normYear("2026-2027"), "2026-27"); assert.equal(normYear("NA"), "NA");
  assert.equal(normYear("2026"), null); assert.equal(normYear("2026-29"), null);
  assert.deepEqual(normTerm({ semester_type: "MONSOON", academic_year: "2027_28" }).term, { academic_year: "2027-28", semester_type: "Monsoon" });
  assert.match(normTerm({ semester_type: "Summer", academic_year: "2026-27" }).error, /Monsoon or Winter/);
  assert.equal(normTerm({ semester_type: "NA", academic_year: "NA" }).term.semester_type, "NA");   // legacy lists
});
