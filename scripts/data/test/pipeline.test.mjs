import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mergeList, mergeDescriptions, mergePlacements, newCourse } from "../merge.mjs";
import { validateCourses, validateTimetable, compareIntegrity } from "../validate.mjs";
import { parseTimetable } from "../timetable.mjs";
import { checkPlacements, extractPlacements, reviewFlaggedRows } from "../ai-tasks.mjs";
import { parseListRow } from "../list-parse.mjs";
import { run } from "../update.mjs";

const COLS = ["08:30-09:25", "09:30-10:25", "10:30-11:25", "11:30-12:25", "12:30-13:25", "14:30-15:25", "15:30-16:25", "16:30-17:25"].map((key) => ({ key, label: key.replace("-", "–"), kind: "short" }));
const slotsCfg = { days: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"], columns: COLS, shortSlots: {}, longSlots: {} };
const rec = (code, name, lecture = "A/L-1", extra = {}) => parseListRow({ page: 1, cells: { code, name, ltp: "3-0-0", credits: "3", discipline: "CSE", program: "BTech", lecture, tutorial: "", lab: "", instructor: "Dr. X", ...extra } });
const WINTER = { semester_type: "Winter", academic_year: "2026-27" };
const baseCourse = (id, code, name) => newCourse(rec(code, name), id, { semester_type: "Monsoon", academic_year: "2026-27" }, "old.pdf");

test("merge: same term is replaced, other terms kept, nothing removed, ids stable", () => {
  const courses = [baseCourse(1, "CSL100", "Intro"), baseCourse(2, "CSL200", "Data")];
  mergeList(courses, [rec("CSL100", "Intro", "B/L-2")], WINTER, "w.pdf");
  assert.equal(courses[0].offerings.length, 2);
  mergeList(courses, [rec("CSL100", "Intro", "C/L-3")], WINTER, "w2.pdf");              // same term again: replaced, not duplicated
  assert.equal(courses[0].offerings.length, 2);
  assert.equal(courses[0].offerings[1].lecture_slot.raw, "C/L-3");
  assert.equal(courses[0].offerings[0].lecture_slot.raw, "A/L-1");                         // older term untouched
  assert.equal(courses.length, 2);
  assert.deepEqual(courses.map((c) => c.id), [1, 2]);
  assert.deepEqual(compareIntegrity(courses.map((c) => ({ ...c })), courses), []);
});

test("merge: new courses get the next id and honest NA fields; curated fields survive", () => {
  const courses = [baseCourse(7, "CSL100", "Intro to CS (curated name)")];
  courses[0].syllabus = { raw: "curated syllabus", modules: "NA" };
  const sum = mergeList(courses, [rec("CSL100", "INTRO TO CS", "B/L-2"), rec("CSL999", "Brand New")], WINTER, "w.pdf");
  assert.deepEqual(sum.added, ["CSL999"]);
  assert.equal(courses[1].id, 8);
  assert.equal(courses[1].syllabus.raw, "NA"); assert.equal(courses[1].prerequisites.raw, "NA"); assert.equal(courses[1].delivery_mode, "NA");
  assert.equal(courses[0].course_name, "Intro to CS (curated name)");
  mergeDescriptions(courses, new Map([["CSL100", { course_code: "CSL100", course_name: "X", credits: 3, ltp: { raw: "3-0-0" }, prerequisites_raw: "None", overlap_raw: "NA", syllabus_raw: "from pdf" }]]), "cos.pdf");
  assert.equal(courses[0].syllabus.raw, "curated syllabus");                               // not overwritten
  assert.equal(courses[0].prerequisites.raw, "None");                                      // missing -> filled
});

test("merge: placeholder codes with different names stay separate courses", () => {
  const courses = [];
  mergeList(courses, [rec("LALxxx", "Urbanisms"), rec("LALXXX", "Financial Econometrics")], WINTER, "w.pdf");
  assert.equal(courses.length, 2);
  mergeList(courses, [rec("LALXXX", "FINANCIAL ECONOMETRICS", "D/L-1")], { semester_type: "Monsoon", academic_year: "2027-28" }, "m.pdf");
  assert.equal(courses.length, 2);
  assert.equal(courses[1].offerings.length, 2);
});

test("placements are only added where none exist for that program and discipline", () => {
  const courses = [baseCourse(1, "CSL100", "Intro")];
  courses[0].curriculum_placements = [{ program: "BTech", discipline: "CSE", category: "PC", recommended_semester: 1, mandatory: true }];
  const added = mergePlacements(courses, [
    { course_code: "CSL100", program: "BTech", discipline: "CSE", category: "PC", recommended_semester: 5, mandatory: true },
    { course_code: "CSL100", program: "BTech", discipline: "EE", category: "PE", recommended_semester: 6, mandatory: false },
  ]);
  assert.equal(added, 1);
  assert.equal(courses[0].curriculum_placements[0].recommended_semester, 1);
});

test("validation catches duplicate terms, unknown slots, removed courses", () => {
  const cfg = { ...slotsCfg, shortSlots: { A: { 1: { day: "Monday", time: COLS[0].key } } }, longSlots: {} };
  const c = baseCourse(1, "CSL100", "Intro");
  c.offerings.push(structuredClone(c.offerings[0]));
  c.offerings[0].lecture_slot = { raw: "Q", slots: [{ id: "Q", occurrences: [1] }], venues: "NA" };
  const { errors } = validateCourses([c], cfg);
  assert.ok(errors.some((e) => e.includes("two offerings for term")));
  assert.ok(errors.some((e) => e.includes("unknown slot Q")));
  assert.ok(compareIntegrity([c], []).some((e) => e.includes("removed")));
  assert.ok(validateTimetable(cfg).length > 0);
});

function grid() {                       // the real layout of the Common Time Table: two rows per day
  const rows = [["Day", "", "8:30-", "", "", "09:30-", "", "", "10:30-", "", "", "11:30-", "", "", "12:30-", "", "", "02:30-", "", "", "03:30", "", "", "4:30 -", ""], new Array(26).fill("")];
  const days = [["Monday", "A", "N", "O", "B C E G K L I"], ["Tuesday", "B", "V", "W", "D C X H L J M"], ["Wednesday", "E", "P", "Q", "A D F G K M I"], ["Thursday", "F", "R", "S", "B C E H L M J"], ["Friday", "G", "T", "U", "A D F H K J I"]];
  for (const [day, first, l1, l2, rest] of days) {
    const r1 = new Array(25).fill(""); r1[0] = day; r1[1] = first; r1[4] = l1; r1[16] = l2;
    const r2 = new Array(25).fill(""); rest.split(" ").forEach((s, i) => { r2[4 + 3 * i] = s; });
    rows.push(r1, r2);
  }
  return { pages: [{ page: 1, text: "", tables: [rows] }] };
}

test("time table grid parses and validates; a damaged grid is rejected", () => {
  const { config, errors } = parseTimetable(grid(), slotsCfg);
  assert.deepEqual(errors, []);
  assert.deepEqual(config.shortSlots.A, { 1: { day: "Monday", time: "08:30-09:25" }, 2: { day: "Wednesday", time: "09:30-10:25" }, 3: { day: "Friday", time: "09:30-10:25" } });
  assert.equal(config.longSlots.O.start, "14:30-15:25"); assert.equal(config.longSlots.O.label, "14:30–17:25");
  assert.equal(config.shortSlots.L[3].time, "14:30-15:25");
  assert.deepEqual(validateTimetable(config), []);
  const bad = grid(); bad.pages[0].tables[0][2][1] = "B";               // Monday starts with B twice -> B no longer on 3 distinct days
  assert.ok(parseTimetable(bad, slotsCfg).errors.length > 0);
});

test("AI placements: hallucinated or ungrounded items are rejected", () => {
  const known = new Set(["CSL100", "CSL200"]);
  const vocab = { disciplines: new Set(["CSE", "EE"]), categories: new Set(["PC", "PE"]) };
  const pageText = "BTech CSE Semester I CSL100 Intro";
  const ok = { course_code: "CSL100", program: "BTech", discipline: "CSE", category: "PC", recommended_semester: 1, mandatory: true };
  const r = checkPlacements([ok, { ...ok, course_code: "ZZL999" }, { ...ok, course_code: "CSL200" }, { ...ok, program: "BSc" }, { ...ok, discipline: "EE" }, { ...ok, category: "XX" }, { ...ok, recommended_semester: 12 }, ok], { pageText, knownCodes: known, vocab });
  assert.equal(r.accepted.length, 1);
  assert.deepEqual(r.rejected.map((x) => x.reason.split(" ")[0]), ["course", "course", "unknown", "discipline", "unknown", "semester", "duplicate"]);
});

test("AI row review: only fixes the deterministic parser can read are accepted", async () => {
  const r = parseListRow({ page: 2, cells: { code: "CSL100", name: "x", lecture: "D /\nL-1 02", tutorial: "", lab: "" } });
  const flagged = [{ record: { ...r, flags: ["could not read slot"] }, index: 0, cells: { lecture: "Q9Q", tutorial: "", lab: "" } }];
  const good = await reviewFlaggedRows({ ask: async () => ({ rows: [{ row: 0, course_code: "CSL100", lecture_slot: "D/L-102", tutorial_slot: "", lab_slot: "" }] }), flagged });
  assert.equal(good.fixes.length, 1); assert.equal(good.fixes[0].value.slots[0].id, "D");
  const bad = await reviewFlaggedRows({ ask: async () => ({ rows: [{ row: 0, course_code: "CSL100", lecture_slot: "??", tutorial_slot: "", lab_slot: "" }] }), flagged });
  assert.equal(bad.fixes.length, 0); assert.equal(bad.rejected.length, 1);
});

test("end to end: new list is detected, merged, validated, locked; unchanged files are skipped", async () => {
  const dir = mkdtempSync(join(tmpdir(), "cf-"));
  const raw = join(dir, "raw"), data = join(dir, "data");
  mkdirSync(raw); mkdirSync(data);
  const paths = { raw, sourcesConfig: join(raw, "sources.json"), lock: join(dir, "lock.json"), courses: join(data, "courses.json"), slots: join(data, "slots.json"), meta: join(data, "meta.json"), report: join(dir, "report.md"), work: join(dir, "work") };
  writeFileSync(paths.courses, JSON.stringify([baseCourse(1, "CSL100", "Intro")]));
  writeFileSync(paths.slots, JSON.stringify({ ...slotsCfg, shortSlots: { A: { 1: { day: "Monday", time: COLS[0].key }, 2: { day: "Wednesday", time: COLS[1].key }, 3: { day: "Friday", time: COLS[1].key } }, B: {}, C: {}, D: {}, E: {}, F: {}, G: {}, H: {}, I: {}, J: {}, K: {}, L: {}, M: {} }, longSlots: {} }));
  writeFileSync(paths.meta, JSON.stringify({ current_term: { semester_type: "Monsoon", academic_year: "2026-27" } }));
  writeFileSync(join(raw, "List of courses Winter 2026-27.pdf"), "fake pdf bytes");
  const table = [["Course code", "Course Name", "L-T-P", "Credits", "Discipline", "Program", "Slot Lecture \\ Venue", "Tutorial Slot \\ Venue", "Lab slot \\ Venue", "Instructor"],
    ["CSL100", "Intro", "3-0-0", "3", "CSE", "BTech", "B/L-2", "", "", "Dr. X"], ["CSL555", "Fresh Course", "3-0-0", "3", "CSE", "MTech", "C/L-3", "", "", "Dr. Y"]];
  const extract = () => ({ file: "x", pages: [{ page: 1, text: "CSL100 Intro\nCSL555 Fresh Course", tables: [table] }] });
  const logs = [];
  const first = await run({ argv: ["--no-ai"], paths, extract, log: (m) => logs.push(m) });
  assert.equal(first.code, 0);
  const out = JSON.parse(readFileSync(paths.courses, "utf8"));
  assert.equal(out.length, 2);
  assert.equal(out[0].offerings.length, 2);
  assert.deepEqual(JSON.parse(readFileSync(paths.meta, "utf8")).current_term, WINTER);
  assert.ok(existsSync(paths.lock) && /Course data update/.test(readFileSync(paths.report, "utf8")));
  const second = await run({ argv: ["--no-ai"], paths, extract, log: () => {} });   // same file again: nothing to do
  assert.equal(second.changed, false);
  // a list that loses a course must not be able to delete it, and a broken extraction must not write anything
  const before = readFileSync(paths.courses, "utf8");
  writeFileSync(join(raw, "List of courses Winter 2026-27.pdf"), "changed bytes");
  const broken = await run({ argv: ["--no-ai"], paths, extract: () => ({ file: "x", pages: [{ page: 1, text: "", tables: [] }] }), log: () => {} });
  assert.equal(broken.code, 1);
  assert.equal(readFileSync(paths.courses, "utf8"), before);
});

test("a semester list whose term cannot be determined is refused with instructions", async () => {
  const dir = mkdtempSync(join(tmpdir(), "cf-"));
  const raw = join(dir, "raw"), data = join(dir, "data");
  mkdirSync(raw); mkdirSync(data);
  const paths = { raw, sourcesConfig: join(raw, "sources.json"), lock: join(dir, "lock.json"), courses: join(data, "courses.json"), slots: join(data, "slots.json"), meta: join(data, "meta.json"), report: join(dir, "report.md"), work: join(dir, "work") };
  writeFileSync(paths.courses, JSON.stringify([baseCourse(1, "CSL100", "Intro")]));
  writeFileSync(paths.slots, JSON.stringify(slotsCfg));
  writeFileSync(paths.meta, JSON.stringify({ current_term: WINTER }));
  writeFileSync(join(raw, "List of courses V5.pdf"), "bytes");
  const r = await run({ argv: ["--no-ai"], paths, extract: () => ({ pages: [] }), log: () => {} });
  assert.equal(r.code, 1);
  assert.match(readFileSync(paths.report, "utf8"), /cannot tell which semester/);
});

function sandbox() {
  const dir = mkdtempSync(join(tmpdir(), "cf-"));
  const raw = join(dir, "raw"), data = join(dir, "data");
  mkdirSync(raw); mkdirSync(data);
  const paths = { raw, sourcesConfig: join(raw, "sources.json"), lock: join(dir, "lock.json"), courses: join(data, "courses.json"), slots: join(data, "slots.json"), meta: join(data, "meta.json"), report: join(dir, "report.md"), log: join(dir, "LOG.md"), work: join(dir, "work") };
  writeFileSync(paths.courses, JSON.stringify([baseCourse(1, "CSL100", "Intro")]));
  const shortSlots = Object.fromEntries([..."ABCDEFGHIJKLM"].map((id) => [id, { 1: { day: "Monday", time: COLS[0].key }, 2: { day: "Wednesday", time: COLS[1].key }, 3: { day: "Friday", time: COLS[1].key } }]));
  writeFileSync(paths.slots, JSON.stringify({ ...slotsCfg, shortSlots }));
  writeFileSync(paths.meta, JSON.stringify({ current_term: { semester_type: "Monsoon", academic_year: "2026-27" } }));
  return { dir, raw, paths };
}
const listTable = [["Course code", "Course Name", "L-T-P", "Credits", "Discipline", "Program", "Slot Lecture \\ Venue", "Instructor"], ["CSL100", "Intro", "3-0-0", "3", "CSE", "BTech", "B/L-2", "Dr. X"]];
const listExtract = () => ({ pages: [{ page: 1, text: "CSL100 Intro", tables: [listTable] }] });

test("any capitalisation of the semester in the file name works; the log book records the run", async () => {
  const { raw, paths } = sandbox();
  writeFileSync(join(raw, "LIST OF COURSES WINTER 2026-27.pdf"), "x");
  const r = await run({ argv: ["--no-ai"], paths, extract: listExtract, log: () => {} });
  assert.equal(r.code, 0);
  assert.deepEqual(JSON.parse(readFileSync(paths.meta, "utf8")).current_term, { academic_year: "2026-27", semester_type: "Winter" });
  const log = readFileSync(paths.log, "utf8");
  assert.match(log, /\| Date \(UTC\) \| Result/);
  assert.match(log, /Completed/); assert.match(log, /LIST OF COURSES WINTER 2026-27\.pdf/);
});

test("invalid semester or year in a file name fails, is logged, and writes no data", async () => {
  const { raw, paths } = sandbox();
  const before = readFileSync(paths.courses, "utf8");
  writeFileSync(join(raw, "List of courses Summer 2026-27.pdf"), "x");       // not Monsoon/Winter -> cannot tell
  writeFileSync(join(raw, "List of courses Winter 2027.pdf"), "y");          // lone year -> ambiguous
  const r = await run({ argv: ["--no-ai"], paths, extract: listExtract, log: () => {} });
  assert.equal(r.code, 1);
  assert.equal(readFileSync(paths.courses, "utf8"), before);
  const rep = readFileSync(paths.report, "utf8");
  assert.match(rep, /ambiguous/); assert.match(rep, /cannot tell which semester/);
  assert.match(readFileSync(paths.log, "utf8"), /❌ Failed/);
});

test("when AI is unavailable the update still lands, is logged as pending, and a later run with AI retries it", async () => {
  const { raw, paths } = sandbox();
  const descs = Array.from({ length: 25 }, (_, i) => `CSL${200 + i} Course ${i}\n3 Credits (3-0-0)\nPrerequisite(s): None\nOverlap with: NA\nSyllabus ${i}.`).join("\n");
  const extract = () => ({ pages: [{ page: 1, text: descs, tables: [] }] });
  writeFileSync(join(raw, "Course_of_Study.pdf"), "x");
  const first = await run({ argv: [], ask: null, paths, extract, log: () => {} });
  assert.equal(first.code, 0);
  assert.equal(JSON.parse(readFileSync(paths.lock, "utf8")).files["Course_of_Study.pdf"].ai, "pending");
  assert.match(readFileSync(paths.log, "utf8"), /Completed without AI/);
  const again = await run({ argv: [], ask: null, paths, extract, log: () => {} });            // still no key: nothing new to do
  assert.equal(again.changed, false);
  let asked = 0;
  const second = await run({ argv: [], ask: async () => { asked++; return { placements: [] }; }, paths, extract, log: () => {} });   // key fixed
  assert.equal(second.code, 0);
  assert.equal(JSON.parse(readFileSync(paths.lock, "utf8")).files["Course_of_Study.pdf"].ai, undefined);
  assert.match(readFileSync(paths.log, "utf8").trim().split("\n").pop(), /✅ Completed/);
});

test("an AI failure on every page keeps the data update but leaves the AI step pending", async () => {
  const { raw, paths } = sandbox();
  const text = ["CSL100 CSL200 CSL300 CSL400 CSL500", "Semester I Semester II"].join("\n");
  const cos = Array.from({ length: 25 }, (_, i) => `CSL${600 + i} Course ${i}\n3 Credits (3-0-0)\nPrerequisite(s): None\nOverlap with: NA\nBody.`).join("\n");
  writeFileSync(join(raw, "Course_of_Study.pdf"), "x");
  const courses = JSON.parse(readFileSync(paths.courses, "utf8"));
  for (const code of ["CSL200", "CSL300", "CSL400", "CSL500"]) courses.push(baseCourse(courses.length + 1, code, code));
  writeFileSync(paths.courses, JSON.stringify(courses));
  const extract = () => ({ pages: [{ page: 1, text, tables: [] }, { page: 2, text: cos, tables: [] }] });
  const r = await run({ argv: [], ask: async () => { throw new Error("all AI providers failed - quota exceeded"); }, paths, extract, log: () => {} });
  assert.equal(r.code, 0);
  assert.equal(JSON.parse(readFileSync(paths.lock, "utf8")).files["Course_of_Study.pdf"].ai, "pending");
  assert.match(readFileSync(paths.report, "utf8"), /AI part still to do/);
  assert.match(readFileSync(paths.log, "utf8"), /Completed without AI/);
});

test("AI placements: courses on the page that the model skipped are reported", async () => {
  const page = { page: 3, tables: [], text: "BTech CSE Semester I CSL100 Intro CSL200 Data" };
  const known = new Set(["CSL100", "CSL200"]);
  const vocab = { disciplines: new Set(["CSE"]), categories: new Set(["PC"]) };
  const ask = async () => ({ placements: [{ course_code: "CSL100", program: "BTech", discipline: "CSE", category: "PC", recommended_semester: 1, mandatory: true }] });
  const r = await extractPlacements({ ask, page, knownCodes: known, vocab });
  assert.equal(r.accepted.length, 1);
  assert.deepEqual(r.missing, ["CSL200"]);
});
