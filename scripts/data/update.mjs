// Entry point: npm run data:update [-- --force --dry-run --no-ai]
// PDFs in src/raw -> text (pdfplumber / OCR) -> deterministic parsing -> AI only for what rules cannot read ->
// strict validation -> courses.json / timetableSlots.json / meta.json + data/UPDATE_REPORT.md. Nothing is written if validation fails.
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { NA, PATHS, ROOT, readJson, termLabel, termRank, writeJson } from "./lib.mjs";
import { discover, loadLock, sortForProcessing, updatedLock } from "./sources.mjs";
import { parseCourseList } from "./list-parse.mjs";
import { parseDescriptions } from "./cos-parse.mjs";
import { parseTimetable, diffTimetable } from "./timetable.mjs";
import { codeKey, mergeDescriptions, mergeList, mergePlacements } from "./merge.mjs";
import { validateCourses, validateTimetable, compareIntegrity } from "./validate.mjs";
import { makeAsk, modelName } from "./ai.mjs";
import { curriculumPages, extractPlacements, reviewFlaggedRows } from "./ai-tasks.mjs";
import { parseSlotCell } from "./slots.mjs";
import { appendLog } from "./log.mjs";

export function extractPdf(pdf, out, python = process.env.PYTHON || (process.platform === "win32" ? "python" : "python3")) {
  execFileSync(python, [join(ROOT, "scripts", "data", "extract_pdf.py"), pdf, out], { stdio: ["ignore", "pipe", "inherit"] });
  return readJson(out);
}

/** Lines of page text that start with a course code: an independent count to catch rows the table parser missed. */
export function codesInText(extracted) {
  const out = new Set();
  for (const pg of extracted.pages) for (const line of pg.text.split("\n")) {
    const m = /^([A-Z]{2,4}\s?(?:\d{3}[A-Z]?|\d[Xx]{2}))(?:\s|\/|$)/.exec(line.trim());
    if (m) out.add(codeKey(m[1]));
  }
  return out;
}

export async function run(opts = {}) {
  try { return await runInner(opts); }
  catch (e) {
    if (!(opts.argv ?? process.argv.slice(2)).includes("--dry-run") && (opts.paths ?? PATHS).log) { try { appendLog({ status: "failed", details: `crashed: ${e.message}`, file: (opts.paths ?? PATHS).log }); } catch { /* logging must never hide the real error */ } }
    throw e;
  }
}

async function runInner({ argv = process.argv.slice(2), ask: injectedAsk, extract = extractPdf, paths = PATHS, log = console.log } = {}) {
  const force = argv.includes("--force"), dry = argv.includes("--dry-run"), noAi = argv.includes("--no-ai");
  const ask = noAi ? null : injectedAsk !== undefined ? injectedAsk : makeAsk();
  const lock = loadLock(paths.lock);
  if (argv.includes("--seed")) {                       // treat every PDF currently in src/raw as already ingested
    const all = discover({ rawDir: paths.raw, lock, force: true });
    writeJson(paths.lock, updatedLock(lock, all));
    log(`Recorded ${all.length} PDF(s) as already processed: ${all.map((x) => x.name).join(", ")}`);
    return { changed: true, code: 0 };
  }
  const files = sortForProcessing(discover({ rawDir: paths.raw, lock, force, aiAvailable: !!ask })).filter((f) => f.changed);
  const R = { review: [], notes: [], errors: [], aiPending: new Set() };           // review = things a person should look at
  if (!files.length) { log("No new or changed PDFs in src/raw - nothing to do."); return { changed: false, code: 0 }; }

  const courses = readJson(paths.courses), before = structuredClone(courses);
  let slots = readJson(paths.slots), meta = readJson(paths.meta);
  mkdirSync(paths.work, { recursive: true });
  const summary = [];
  let latestListTerm = null;

  for (const f of files) {
    log(`• ${f.name} (${f.kind}${f.term ? ", " + termLabel(f.term) : ""})`);
    if (f.termError) { R.errors.push(`${f.name}: ${f.termError}`); continue; }
    if (f.kind === "list" && f.term.semester_type !== NA && f.term.academic_year === NA && !f.configured) {
      R.errors.push(`${f.name}: the academic year is missing. Rename it like "List of courses ${f.term.semester_type} 2026-27.pdf".`);
      continue;
    }
    if (f.kind === "list" && f.term.semester_type === NA && !f.configured) {
      R.errors.push(`${f.name}: cannot tell which semester this list is for. Rename it like "List of courses Winter 2026-27.pdf" or "List of courses Monsoon 2026-27.pdf" (capital or small letters both work), or add it to src/raw/sources.json.`);
      continue;
    }
    if (f.kind === "unknown") { R.review.push(`\`${f.name}\`: could not tell what this file is. Name it like "List of courses …", "Common Time Table …" or "Course_of_Study …", or set its kind in src/raw/sources.json.`); continue; }
    let ex;
    try { ex = extract(f.path, join(paths.work, basename(f.name) + ".json")); }
    catch (e) { R.errors.push(`${f.name}: text extraction failed (${e.message.split("\n")[0]}). Is Python with pdfplumber installed?`); continue; }
    const scanned = ex.pages.filter((p) => p.ocr_unavailable).length;
    if (scanned) R.review.push(`\`${f.name}\`: ${scanned} page(s) have no text layer and OCR is not installed, so they were skipped.`);
    const ocrPages = ex.pages.filter((p) => p.ocr).length;
    if (ocrPages) R.review.push(`\`${f.name}\`: ${ocrPages} page(s) were read by OCR; check them more carefully.`);

    if (f.kind === "timetable") {
      const res = parseTimetable(ex, slots);
      const errs = res.config ? [...res.errors, ...validateTimetable(res.config)] : res.errors;
      if (errs.length) { R.errors.push(`${f.name}: time table not updated - ${errs.join("; ")}`); continue; }
      const diff = diffTimetable(slots, res.config);
      slots = res.config;
      summary.push(`Time table: ${diff.length ? diff.length + " slot(s) changed" : "unchanged"}`);
      for (const d of diff) R.notes.push(`time table ${d}`);
    }

    if (f.kind === "list") {
      const parsed = parseCourseList(ex);
      if (!parsed.records.length) { R.errors.push(`${f.name}: no course rows were found`); continue; }
      const expected = codesInText(ex);
      const got = new Set(parsed.records.flatMap((r) => [r.course_code, ...r.cross_codes].map(codeKey)));
      const missed = [...expected].filter((c) => !got.has(c));
      if (missed.length) R.review.push(`\`${f.name}\`: these course codes appear in the text but were not read as table rows: ${missed.join(", ")}`);
      if (parsed.duplicates.length) R.review.push(`\`${f.name}\`: duplicate rows for ${parsed.duplicates.join(", ")} (the last one was used).`);
      // AI second opinion on rows the rules could not interpret
      const rowsAll = parsed.records;
      const flagged = [];
      const cellsByCode = new Map();
      for (const r of (await import("./list-parse.mjs")).listRows(ex)) cellsByCode.set(codeKey(r.cells.code.split("/")[0]), r.cells);
      rowsAll.forEach((record, index) => { if (record.flags.length) flagged.push({ record, index, cells: cellsByCode.get(codeKey(record.course_code)) ?? {} }); });
      let remaining = flagged;
      const slotTrouble = flagged.some((x) => x.record.flags.some((m) => m.startsWith("could not read slot")));
      if (slotTrouble && !ask) R.aiPending.add(f.name);
      if (flagged.length && ask) {
        try {
          const rv = await reviewFlaggedRows({ ask, flagged: flagged.filter((x) => x.record.flags.some((m) => m.startsWith("could not read slot"))) });
          for (const fx of rv.fixes) rowsAll[fx.index][fx.field] = fx.value;
          for (const rj of rv.rejected) R.review.push(`AI suggestion rejected (${f.name}): ${rj.reason}`);
          remaining = flagged.filter((x) => { const s = ["lecture", "tutorial", "lab"].some((k) => !parseSlotCell(x.cells[k] ?? "").ok && !rv.fixes.some((fx) => fx.index === x.index && fx.field === k + "_slot")); return s || x.record.flags.some((m) => !m.startsWith("could not read slot")); });
          summary.push(`AI repaired ${rv.fixes.length} slot cell(s) in ${f.name}`);
        } catch (e) { R.aiPending.add(f.name); R.review.push(`AI review of flagged rows failed (${e.message}); rules-only result kept.`); }
      }
      for (const x of remaining) R.review.push(`\`${f.name}\` page ${x.record.page}, ${x.record.course_code || "?"}: ${x.record.flags.join("; ")}`);
      const m = mergeList(courses, rowsAll, f.term, f.name);
      summary.push(`${f.name} (${termLabel(f.term)}): ${rowsAll.length} rows - ${m.added.length} new course(s), ${m.addedOffering.length} offering(s) added, ${m.replacedOffering.length} replaced`);
      if (m.added.length) R.notes.push(`New courses from ${f.name}: ${m.added.join(", ")} (name/credits/slots only; syllabus, prerequisites and placements stay "NA" until the Course of Study covers them)`);
      if (f.term.semester_type !== NA && (!latestListTerm || termRank(f.term) >= termRank(latestListTerm))) latestListTerm = f.term;
    }

    if (f.kind === "cos") {
      const d = parseDescriptions(ex);
      if (d.size < 20) { R.errors.push(`${f.name}: only ${d.size} course descriptions were recognised; the layout may have changed`); continue; }
      const m = mergeDescriptions(courses, d, f.name);
      summary.push(`${f.name}: ${d.size} descriptions read, ${m.filled} course(s) filled in`);
      if (m.unknownCodes.length) R.notes.push(`Course of Study describes ${m.unknownCodes.length} course(s) that are in no course list yet: ${m.unknownCodes.slice(0, 40).join(", ")}${m.unknownCodes.length > 40 ? " …" : ""}`);
      for (const t of m.overlapText) R.review.push(`overlap text not understood - ${t}`);
      if (ask) {
        const known = new Set(courses.flatMap((c) => [codeKey(c.course_code), ...c.cross_listed_codes.map((x) => codeKey(x.code))]));
        const vocab = {
          disciplines: new Set(courses.flatMap((c) => (Array.isArray(c.curriculum_placements) ? c.curriculum_placements.map((p) => p.discipline) : []))),
          categories: new Set(courses.flatMap((c) => (Array.isArray(c.curriculum_placements) ? c.curriculum_placements.map((p) => p.category) : [])).filter((x) => x && x !== NA)),
        };
        let pages = 0, added = 0, rejected = 0;
        for (const page of curriculumPages(ex, known)) {
          try {
            const r = await extractPlacements({ ask, page, knownCodes: known, vocab });
            pages++; rejected += r.rejected.length;
            if (r.missing?.length) R.review.push(`placements: on page ${page.page} but not extracted by the AI (check by hand): ${r.missing.join(", ")}`);
            for (const rj of r.rejected) R.review.push(`placement rejected (page ${page.page}): ${rj.item.course_code} ${rj.item.program}/${rj.item.discipline} - ${rj.reason}`);
            for (const p of r.accepted) {                                          // disagreement with curated data is reported, never applied
              const cur = courses.find((c) => codeKey(c.course_code) === codeKey(p.course_code))?.curriculum_placements;
              const same = Array.isArray(cur) ? cur.find((x) => x.program === p.program && x.discipline === p.discipline) : null;
              if (same && same.recommended_semester !== p.recommended_semester) R.review.push(`placement differs from existing data: ${p.course_code} ${p.program}/${p.discipline} semester ${same.recommended_semester} (kept) vs ${p.recommended_semester} (Course of Study p.${page.page})`);
            }
            added += mergePlacements(courses, r.accepted);
          } catch (e) { R.aiPending.add(f.name); R.review.push(`AI placement extraction failed on page ${page.page}: ${e.message}`); }
        }
        summary.push(`AI placements (${modelName(ask)}): ${pages} page(s) read, ${added} placement(s) added, ${rejected} rejected`);
      } else { R.aiPending.add(f.name); summary.push("Curriculum placements were NOT updated (no AI key configured, or --no-ai)"); }
    }
  }

  if (latestListTerm && termRank(latestListTerm) >= termRank(meta.current_term)) meta = { ...meta, current_term: { ...latestListTerm } };
  const { errors: vErr, warnings } = validateCourses(courses, slots);
  const errors = [...R.errors, ...vErr, ...compareIntegrity(before, courses)];
  const pending = [...R.aiPending];
  const status = errors.length ? "failed" : pending.length ? "noai" : "completed";
  const report = renderReport({ files, summary, R, errors, warnings, ask, pending, before: before.length, after: courses.length, meta });
  if (!dry) { mkdirSync(join(paths.report, ".."), { recursive: true }); writeFileSync(paths.report, report); }
  if (!dry && paths.log) {
    const details = errors.length ? errors.slice(0, 3).join(" ; ") + (errors.length > 3 ? ` (+${errors.length - 3} more)` : "")
      : `${courses.length === before.length ? "no new courses" : `${courses.length - before.length} new course(s)`}; ${R.review.length} item(s) to review${pending.length ? `; AI part pending for ${pending.join(", ")} - update the key and re-run the workflow` : ""}${meta.current_term.semester_type !== NA ? `; site term ${termLabel(meta.current_term)}` : ""}`;
    appendLog({ status, files: files.map((x) => x.name), details, file: paths.log });
  }
  if (errors.length) { log(`FAILED - nothing was written to the data files:\n - ${errors.slice(0, 25).join("\n - ")}`); return { changed: false, code: 1, errors }; }
  if (!dry) {
    writeJson(paths.courses, courses, { ascii: true }); writeJson(paths.slots, slots, { compact: true }); writeJson(paths.meta, meta, { compact: true });
    writeJson(paths.lock, updatedLock(lock, files, R.aiPending));
  }
  if (pending.length) log(`AI part is pending for: ${pending.join(", ")}. Update the API key, then run the workflow again (Actions > Update course data > Run workflow) or run \`npm run data:update\` locally.`);
  log(summary.map((s) => " - " + s).join("\n")); log(`${dry ? "Dry run: no files written." : "Data files updated."} Review list: ${R.review.length} item(s). Report: ${paths.report}`);
  return { changed: !dry, code: 0, review: R.review.length };
}

function renderReport({ files, summary, R, errors, warnings, ask, pending, before, after, meta }) {
  const L = ["# Course data update", "", `Files processed: ${files.map((f) => `\`${f.name}\``).join(", ")}`, `Current term (app): ${termLabel(meta.current_term)}`, `Courses: ${before} → ${after}`, `AI: ${ask ? "used (" + modelName(ask) + ")" : "not used (no API key configured, or --no-ai)"}`, "", "## Summary", ...summary.map((s) => `- ${s}`)];
  if (pending.length) L.push("", "## ⚠️ AI part still to do", `The AI step did not run or failed for: ${pending.map((x) => `\`${x}\``).join(", ")}. The data in this update is complete apart from that (curriculum placements / unreadable rows). To finish: fix the API key or provider, then **Actions → Update course data → Run workflow**; it retries automatically and opens a new pull request.`);
  if (errors.length) L.push("", "## ❌ Errors (nothing was written)", ...errors.slice(0, 100).map((e) => `- ${e}`));
  L.push("", `## Needs a human look (${R.review.length})`, ...(R.review.length ? R.review.slice(0, 200).map((e) => `- ${e}`) : ["- nothing flagged"]));
  if (R.review.length > 200) L.push(`- … and ${R.review.length - 200} more`);
  if (R.notes.length) L.push("", "## Notes", ...R.notes.map((e) => `- ${e}`));
  if (warnings.length) L.push("", `## Data warnings (${warnings.length})`, ...warnings.slice(0, 60).map((e) => `- ${e}`));
  return L.join("\n") + "\n";
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  run().then((r) => process.exit(r.code)).catch((e) => { console.error(e); process.exit(1); });
}
