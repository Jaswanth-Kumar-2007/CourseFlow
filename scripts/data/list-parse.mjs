// Deterministic parsing of a "List of courses" PDF (already extracted to JSON by extract_pdf.py).
// This gives a complete, testable baseline; the AI review step (ai-tasks.mjs) only corrects what these rules cannot.
import { NA, identity, isPlaceholderCode, norm, uniq } from "./lib.mjs";
import { parseSlotCell } from "./slots.mjs";

const HEADERS = [
  ["code", /course\s*code|^code$/i], ["name", /course\s*name|^title$|^name$/i], ["ltp", /l-?t-?p/i], ["credits", /credit/i],
  ["discipline", /discipline|branch/i], ["program", /^program/i], ["semester", /^semester$/i], ["category", /category/i],
  ["lecture", /lecture/i], ["tutorial", /tutorial/i], ["lab", /^lab/i], ["instructor", /instructor|faculty/i], ["remark", /remark/i],
];
const PROGRAMS = { btech: "BTech", mtech: "MTech", msc: "MSc", phd: "PhD", prep: "Prep", preparatory: "Preparatory" };
const CODE = /^[A-Z]{2,4}\s?(?:\d{3}[A-Z]?|\d[Xx]{2})$/;

export function headerMap(cells) {
  const map = {};
  cells.forEach((c, i) => { const h = norm(c); for (const [key, re] of HEADERS) if (!(key in map) && re.test(h)) { map[key] = i; break; } });
  return map;
}

/** Yields {page, cells} for each data row of every table whose header contains a course-code column. */
export function listRows(extracted) {
  const rows = [];
  for (const pg of extracted.pages) for (const t of pg.tables) {
    if (!t.length) continue;
    const map = headerMap(t[0]);
    if (!("code" in map) || !("name" in map)) continue;
    for (const r of t.slice(1)) {
      const cells = {};
      for (const [k, i] of Object.entries(map)) cells[k] = r[i] ?? "";
      if (Object.values(cells).every((v) => !norm(v))) continue;
      rows.push({ page: pg.page, cells });
    }
  }
  return rows;
}

/** "CSE/DSAI", "M\nT" (a wrapped "MT") -> ["CSE","DSAI"] / ["MT"]. */
const splitMulti = (s) => uniq(String(s ?? "").replace(/\r/g, "").split(/\s*[\/&,]\s*/).map((part) => part.replace(/\s*[-–]\s*/g, " - ")).map((part) => { const bits = part.split(/\s+/).filter(Boolean); return bits.length > 1 && bits.every((b) => b.length <= 2 && b !== "-") ? bits.join("") : bits.join(" "); }).filter(Boolean));

export function parseLtp(raw) {
  const r = norm(raw);
  const m = /^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$/.exec(r);
  if (m) return { raw: r, lecture: Number(m[1]), tutorial: Number(m[2]), practical: Number(m[3]) };
  return { raw: NA, lecture: NA, tutorial: NA, practical: NA };   // blank, or placeholders such as X-X-X
}

export function parseCredits(raw) {
  const r = norm(raw);
  const range = /^(\d+(?:\.\d+)?)\s*(?:to|-|–)\s*(\d+(?:\.\d+)?)$/i.exec(r);
  if (range) return { min: Number(range[1]), max: Number(range[2]) };
  if (/^\d+(?:\.\d+)?$/.test(r)) return { min: Number(r), max: Number(r) };
  return { min: NA, max: NA };
}

export function parseInstructors(raw) {
  const flat = String(raw ?? "").replace(/\s*\n\s*/g, " ");
  const parts = flat.split(/\s*[,;]\s*|\s*\/\s*(?=Dr\.|Prof)/).map(norm).filter((x) => x && !/^(dr\.?|prof\.?)$/i.test(x));
  const real = parts.filter((x) => !/^(tba|tbd|na|n\/a|-+)$/i.test(x));
  return real.length ? uniq(real) : NA;
}

export function normProgram(p) { return PROGRAMS[p.toLowerCase().replace(/[^a-z]/g, "")] ?? p; }

/** One table row -> normalised record. `flags` lists anything the rules could not interpret. */
export function parseListRow({ page, cells }) {
  const flags = [];
  const codeRaw = norm(cells.code).replace(/\s+(?=\d)/g, "");
  const codes = codeRaw.split("/").map((c) => c.trim()).filter(Boolean);
  const course_code = codes[0] ?? "";
  if (!CODE.test(course_code) && !isPlaceholderCode(course_code)) flags.push(`unusual course code "${cells.code}"`);
  const slot = (cell) => { const s = parseSlotCell(cell); if (!s.ok) flags.push(`could not read slot "${norm(cell)}"`); const { ok, ...rest } = s; return rest; };
  const disc = splitMulti(cells.discipline ?? "");
  const progs = splitMulti(cells.program ?? "").map(normProgram);
  const semester = Number.parseInt(norm(cells.semester ?? ""), 10);
  return {
    page, course_code, cross_codes: codes.slice(1), course_name: norm(cells.name),
    ltp: parseLtp(cells.ltp), credits: parseCredits(cells.credits),
    disciplines: disc.length ? disc : NA, programs: progs.length ? progs : NA,
    hint: { semester: Number.isInteger(semester) ? semester : NA, category: norm(cells.category ?? "") || NA },
    lecture_slot: slot(cells.lecture ?? ""), tutorial_slot: slot(cells.tutorial ?? ""), lab_slot: slot(cells.lab ?? ""),
    instructors: parseInstructors(cells.instructor), remark: norm(cells.remark ?? "") || null, flags,
  };
}

export function parseCourseList(extracted) {
  const records = listRows(extracted).map(parseListRow);
  const byCode = new Map();
  const duplicates = [];
  for (const r of records) { const k = identity(r.course_code, r.course_name); if (byCode.has(k)) duplicates.push(r.course_code); byCode.set(k, r); }
  return { records: [...byCode.values()], duplicates, rowCount: records.length };
}
