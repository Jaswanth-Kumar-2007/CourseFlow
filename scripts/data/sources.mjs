// Finds the PDFs in src/raw, decides what each one is (course list / course of study / time table), which term a list
// belongs to, and which files are new or changed since the last run (hash lock in data/sources.lock.json).
import { readdirSync } from "node:fs";
import { basename, join } from "node:path";
import { NA, PATHS, exists, normTerm, normSemester, normYear, readJson, sha256, termRank } from "./lib.mjs";

export function classify(name) {
  if (/common[\s_-]*time[\s_-]*table|time[\s_-]*table/i.test(name)) return "timetable";
  if (/course[\s_-]*of[\s_-]*stud/i.test(name)) return "cos";
  if (/list[\s_-]*of[\s_-]*courses|course[\s_-]*list/i.test(name)) return "list";
  return "unknown";
}


/** "Winter 2026-27", "monsoon_2026-27", "WINTER-2026" in a file name -> { semester_type, academic_year } (only Monsoon and Winter exist). */
export function termFromName(name) {
  const m = /(monsoon|winter)[\s_.-]*(\d{4}(?:[\s_/.-]*\d{2,4})?)?/i.exec(basename(name));
  if (!m) return null;
  const year = m[2] ? normYear(m[2].replace(/[\s_.]+/g, "-").replace(/\/+/g, "-")) : NA;
  const termError = m[2] && !year ? `could not read the academic year "${m[2]}" - write it like 2026-27 (a lone year such as 2027 is ambiguous)` : null;
  return { semester_type: normSemester(m[1]), academic_year: year ?? NA, ...(termError ? { termError } : {}) };
}

export function loadConfig(file = PATHS.sourcesConfig) {
  return exists(file) ? readJson(file) : { files: {} };
}
export function loadLock(file = PATHS.lock) {
  return exists(file) ? readJson(file) : { files: {} };
}

/** Everything in rawDir that looks like a PDF, with kind, term and whether it needs processing. */
export function discover({ rawDir = PATHS.raw, config = loadConfig(), lock = loadLock(), force = false, aiAvailable = false, hash = sha256 } = {}) {
  const found = readdirSync(rawDir).filter((f) => f.toLowerCase().endsWith(".pdf")).sort();
  return found.map((name) => {
    const path = join(rawDir, name);
    const sha = hash(path);
    const cfg = config.files?.[name] ?? {};
    const kind = cfg.kind ?? classify(name);
    let term = null, termError = null;
    if (kind === "list") {
      if (cfg.term) { const n = normTerm(cfg.term); term = n.term ?? { semester_type: NA, academic_year: NA }; termError = n.error ?? null; }
      else { const t = termFromName(name); term = t ? { semester_type: t.semester_type, academic_year: t.academic_year } : { semester_type: NA, academic_year: NA }; termError = t?.termError ?? null; }
    }
    const retryAi = aiAvailable && lock.files?.[name]?.ai === "pending";
    return { name, path, kind, term, termError, configured: !!cfg.term, sha, changed: force || retryAi || lock.files?.[name]?.sha256 !== sha };
  });
}

/** Lists oldest term first so a newer list always wins; unknown terms sort first. */
export function sortForProcessing(files) {
  return [...files].sort((a, b) => (a.kind === "list" && b.kind === "list" ? termRank(a.term) - termRank(b.term) : 0) || a.name.localeCompare(b.name));
}

export function updatedLock(lock, files, aiPending = new Set()) {
  const next = { files: { ...(lock.files ?? {}) } };
  for (const f of files) next.files[f.name] = { sha256: f.sha, kind: f.kind, ...(f.term ? { term: f.term } : {}), ...(aiPending.has(f.name) ? { ai: "pending" } : {}) };
  return next;
}
