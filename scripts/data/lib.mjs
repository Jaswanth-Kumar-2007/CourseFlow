// Shared helpers for the course-data pipeline.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const p = (...a) => join(ROOT, ...a);
export const NA = "NA";

export const PATHS = {
  raw: p("src", "raw"),
  sourcesConfig: p("src", "raw", "sources.json"),
  lock: p("data", "sources.lock.json"),
  courses: p("src", "data", "courses.json"),
  slots: p("src", "data", "timetableSlots.json"),
  meta: p("src", "data", "meta.json"),
  report: p("data", "UPDATE_REPORT.md"),
  log: p("data", "UPDATE_LOG.md"),
  work: p(".data-work"),
};

export const readJson = (f) => JSON.parse(readFileSync(f, "utf8"));
export const sha256 = (f) => createHash("sha256").update(readFileSync(f)).digest("hex");

/** Prettier-like layout: a value stays on one line when it fits in `width` columns, otherwise it is expanded. */
export function prettyJson(v, width = 200, indent = 0) {
  const pad = (n) => "  ".repeat(n);
  const inline = (x) => (Array.isArray(x) ? "[" + x.map(inline).join(", ") + "]" : x && typeof x === "object" ? (Object.keys(x).length ? "{ " + Object.entries(x).map(([k, y]) => JSON.stringify(k) + ": " + inline(y)).join(", ") + " }" : "{}") : JSON.stringify(x));
  const one = inline(v);
  if (one.length + indent * 2 <= width || v === null || typeof v !== "object") return one;
  if (Array.isArray(v)) return "[\n" + v.map((x) => pad(indent + 1) + prettyJson(x, width, indent + 1)).join(",\n") + "\n" + pad(indent) + "]";
  return "{\n" + Object.entries(v).map(([k, x]) => pad(indent + 1) + JSON.stringify(k) + ": " + prettyJson(x, width, indent + 1)).join(",\n") + "\n" + pad(indent) + "}";
}

/**
 * Writes JSON in the style of the file being replaced: same line endings, and either plain 2-space JSON
 * (ascii: non-ASCII escaped as \\uXXXX, as courses.json is stored) or the compact "pretty" layout.
 */
export function writeJson(f, value, { ascii = false, compact = false } = {}) {
  mkdirSync(dirname(f), { recursive: true });
  const old = existsSync(f) ? readFileSync(f, "utf8") : "";
  const eol = old.includes("\r\n") ? "\r\n" : "\n";
  const finalNewline = old === "" || /\n$/.test(old) ? "\n" : "";
  let text = compact ? prettyJson(value) : JSON.stringify(value, null, 2);
  if (ascii) text = text.replace(/[\u0080-\uffff]/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
  const tmp = f + ".tmp";
  writeFileSync(tmp, (text + finalNewline).replace(/\n/g, eol));
  renameSync(tmp, f);
}
export const exists = existsSync;

export const norm = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
export const isNA = (v) => v === NA;
export const uniq = (a) => [...new Set(a)];

/** The college has exactly two semesters. Any capitalisation is accepted ("winter", "WINTER", "Monsoon"); data always stores "Monsoon" / "Winter". */
export const SEMESTERS = ["Monsoon", "Winter"];
export function normSemester(v) {
  const s = String(v ?? "").trim().toLowerCase();
  return s === "monsoon" ? "Monsoon" : s === "winter" ? "Winter" : null;
}
/** "2026-27", "2026-2027", "2026/27", "2026_27" -> "2026-27"; "", "NA" -> "NA"; anything else (including a lone "2026", which is ambiguous) -> null. */
export function normYear(v) {
  const s = String(v ?? "").trim();
  if (s === "" || /^na$/i.test(s)) return NA;
  const m = /^(\d{4})\s*[-_/. ]\s*(\d{2}|\d{4})$/.exec(s);
  if (!m) return null;
  const start = Number(m[1]), end = Number(m[2].slice(-2));
  return end === (start + 1) % 100 ? `${start}-${String(end).padStart(2, "0")}` : null;
}
/** { semester_type, academic_year } in any spelling -> canonical term, or { error }. A "NA" semester is allowed (legacy lists). */
export function normTerm(t) {
  const raw = String(t?.semester_type ?? "NA");
  const semester_type = /^na$/i.test(raw.trim()) ? NA : normSemester(raw);
  if (!semester_type) return { error: `semester "${raw}" is not valid - use Monsoon or Winter (any capitalisation)` };
  const academic_year = normYear(t?.academic_year);
  if (!academic_year) return { error: `academic year "${t?.academic_year}" is not valid - use the form 2026-27` };
  return { term: { academic_year, semester_type } };
}
const SEM_ORDER = { Monsoon: 1, Winter: 2 };
export function termRank(term) {
  const y = /^(\d{4})/.exec(term?.academic_year ?? "")?.[1];
  return (y ? Number(y) : 0) * 10 + (SEM_ORDER[term?.semester_type] ?? 0);
}
export const termKey = (t) => `${t?.semester_type ?? NA}|${t?.academic_year ?? NA}`;
export const termLabel = (t) => (t && t.semester_type !== NA ? `${t.semester_type}${t.academic_year !== NA ? " " + t.academic_year : ""}` : "unknown term");

/** Placeholder codes ("LALxxx", "ECL5XX", "LAL3XX") are shared by several different courses, so they are identified by code + name. */
export const isPlaceholderCode = (code) => /^[A-Za-z]{2,4}\d?[Xx]{2,3}$/.test(String(code ?? "").replace(/\s+/g, ""));
export const plainKey = (code) => String(code ?? "").replace(/\s+/g, "").toUpperCase();
export function identity(code, name) {
  return isPlaceholderCode(code) ? `${plainKey(code)}|${String(name ?? "").toLowerCase().replace(/[^a-z0-9]/g, "")}` : plainKey(code);
}
