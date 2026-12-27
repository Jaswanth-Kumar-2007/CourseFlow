// Deterministic parsing of the course descriptions in Course_of_Study.pdf. Every description has the same shape:
//   CODE Course title
//   N Credits (L-T-P)
//   Prerequisite(s): ...
//   Overlap with: ...
//   syllabus text ...
import { NA, norm } from "./lib.mjs";

const HEAD = /^([A-Z]{2,4}\d{3}[A-Z]?)\s+(\S.*)$/;
const CREDITS = /^(\d+(?:\.\d+)?)\s+Credits?\s*\(\s*(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*\)/i;
const CODE_TOKEN = /^[A-Z]{2,4}\s?\d{3}[A-Z]?$/;
const SECTION_HEADING = /^Courses offered in the Discipline/i;

/** Page headers that interrupt a description are removed before parsing. */
function cleanLines(extracted) {
  const lines = [];
  for (const pg of extracted.pages) {
    const raw = pg.text.split("\n");
    for (let i = 0; i < raw.length; i++) {
      const l = raw[i].trim();
      if (!l) continue;
      if (SECTION_HEADING.test(l)) {                                   // heading may wrap onto one short line
        const next = (raw[i + 1] ?? "").trim();
        if (next && next.split(/\s+/).length <= 4 && !/[.;:]$/.test(next) && !HEAD.test(next)) i++;
        continue;
      }
      lines.push(l);
    }
  }
  return lines;
}


export function parseDescriptions(extracted) {
  const lines = cleanLines(extracted);
  const out = new Map();
  for (let i = 0; i < lines.length; i++) {
    const head = HEAD.exec(lines[i]);
    const cr = head && lines[i + 1] ? CREDITS.exec(lines[i + 1]) : null;
    if (!head || !cr) continue;
    let j = i + 2;
    const take = (stop) => { const buf = []; while (j < lines.length && !stop(lines[j], buf)) buf.push(lines[j++]); return buf; };
    let prereq = "", overlap = "";
    if (/^Prerequisite\(s\)\s*:/i.test(lines[j] ?? "")) {
      const first = lines[j++].replace(/^Prerequisite\(s\)\s*:/i, "").trim();
      prereq = norm([first, ...take((l) => /^Overlap with\s*:/i.test(l) || (HEAD.test(l) && CREDITS.test(lines[j + 1] ?? "")))].join(" "));
    }
    if (/^Overlap with\s*:/i.test(lines[j] ?? "")) {
      let acc = lines[j++].replace(/^Overlap with\s*:/i, "").trim();
      while (/[,;(]\s*$/.test(acc) && j < lines.length && !(HEAD.test(lines[j]) && CREDITS.test(lines[j + 1] ?? ""))) acc += " " + lines[j++];
      overlap = norm(acc);
    }
    const body = take((l) => HEAD.test(l) && CREDITS.test(lines[j + 1] ?? ""));
    out.set(head[1], {
      course_code: head[1], course_name: norm(head[2]),
      credits: Number(cr[1]), ltp: { raw: `${cr[2]}-${cr[3]}-${cr[4]}`, lecture: Number(cr[2]), tutorial: Number(cr[3]), practical: Number(cr[4]) },
      prerequisites_raw: prereq || NA, overlap_raw: overlap || NA, syllabus_raw: norm(body.join(" ")) || NA,
    });
    i = j - 1;
  }
  return out;
}

export function parseOverlaps(raw) {
  if (!raw || raw === NA || /^(NA|None|Nil+|N\/A)\.?$/i.test(raw.trim())) return NA;
  const C = "([A-Z]{2,4}\\s?\\d{3}[A-Z]?)", P = "(\\d+(?:\\.\\d+)?)\\s*%";
  const forms = [new RegExp(C + "\\s*\\(\\s*" + P + "\\s*\\)", "g"), new RegExp(C + "\\s*[-–:]\\s*" + P, "g"), new RegExp(P + "\\s*(?:with|overlap(?:\\s+with)?|of)?\\s*" + C, "g")];
  const swapped = [false, false, true];
  const items = [];
  forms.forEach((re, k) => { if (items.length) return; for (const m of raw.matchAll(re)) items.push({ course_code: (swapped[k] ? m[2] : m[1]).replace(/\s/g, ""), percentage: Number(swapped[k] ? m[1] : m[2]) }); });
  return items.length ? items : NA;   // free-form text is not guessed at; the pipeline reports it
}

/**
 * Prerequisite text -> expression, using the conventions already present in courses.json:
 *  "None" -> {text}; "A" -> {course_code}; "A and B" -> {all_of}; "A, B" -> {text, course_codes};
 *  "A or B or equivalent" -> {any_of} whose leaves are {course_code} or {text}; anything else stays {text}.
 */
export function parsePrerequisiteExpression(raw) {
  const text = norm(raw);
  if (!text || text === NA) return NA;
  if (/^none\.?$/i.test(text)) return { text };
  const bare = text.replace(/\.$/, "");
  const code = (s) => (CODE_TOKEN.test(norm(s)) ? norm(s).replace(/\s/g, "") : null);
  const leafOf = (s) => { const c = code(s); return c ? { course_code: c } : { text: norm(s) }; };
  const orParts = bare.split(/\s+or\s+/i).map(norm).filter(Boolean);
  if (orParts.length > 1) return { any_of: orParts.map(leafOf) };
  if (code(bare)) return { course_code: code(bare) };
  const andParts = bare.split(/\s+and\s+/i).map(norm);
  if (andParts.length > 1 && andParts.every(code)) return { all_of: andParts.map(leafOf) };
  const list = bare.split(/\s*,\s*(?:and\s+)?/i).map(norm);
  if (list.length > 1 && list.every(code)) return { text, course_codes: list.map(code) };
  return { text };
}
