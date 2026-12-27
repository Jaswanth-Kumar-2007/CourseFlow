// Merges parsed PDF data into courses.json. Rules (see README): never delete a course or change an id; replace the
// offering of the same term, keep other terms; hand-curated text (names, syllabus, prerequisites, placements) is kept
// unless it is missing ("NA"); "NA" is used for anything the sources do not state.
import { NA, identity, isNA, isPlaceholderCode, norm, plainKey, termKey, uniq } from "./lib.mjs";
import { parseOverlaps, parsePrerequisiteExpression } from "./cos-parse.mjs";

export const codeKey = plainKey;

export function indexCourses(courses) {
  const byKey = new Map();
  for (const c of courses) {
    byKey.set(identity(c.course_code, c.course_name), c);
    if (isPlaceholderCode(c.course_code)) continue;
    if (Array.isArray(c.cross_listed_codes)) for (const x of c.cross_listed_codes) if (!byKey.has(codeKey(x.code))) byKey.set(codeKey(x.code), c);
  }
  return byKey;
}

const levelOf = (code) => { const m = /^[A-Za-z]{2,4}([1-6])\d/.exec(codeKey(code)); return m ? Number(m[1]) : NA; };
const natureOf = (code) => { const m = /^[A-Z]{2,3}([LPT])\d/.exec(codeKey(code)); return m ? m[1] : NA; };
const sourcesOf = (c, file) => ({ sources: uniq([...(c.provenance?.sources ?? []), file]) });
const dashParts = (x) => String(x).split(/\s+[-–]\s+/);
/** "CSE - DSAI" already covers "DSAI" (and the reverse), so neither is added next to the other. */
const covers = (a, b) => a === b || dashParts(a).includes(b) || dashParts(b).includes(a);
const unionDisciplines = (a, b) => {
  if (isNA(b)) return a;
  const out = isNA(a) ? [] : [...a];
  for (const x of b) if (!out.some((y) => covers(y, x))) out.push(x);
  return out.length ? out : NA;
};
const unionList = (a, b) => (isNA(a) && isNA(b) ? NA : uniq([...(isNA(a) ? [] : a), ...(isNA(b) ? [] : b)]));

export function buildOffering(rec, term) {
  return { term: { academic_year: term.academic_year, semester_type: term.semester_type }, status: "offered", lecture_slot: rec.lecture_slot, tutorial_slot: rec.tutorial_slot, lab_slot: rec.lab_slot, instructors: rec.instructors };
}

export function newCourse(rec, id, term, file) {
  const hint = rec.hint ?? {};
  const placements = hint.semester !== NA && rec.programs !== NA && rec.disciplines !== NA
    ? rec.programs.flatMap((program) => rec.disciplines.map((discipline) => ({ program, discipline, category: hint.category ?? NA, recommended_semester: hint.semester, mandatory: NA })))
    : NA;
  return {
    id, course_code: rec.course_code.replace(/\s+/g, ""),
    cross_listed_codes: rec.cross_codes.map((code) => ({ code, credits: { ...rec.credits }, for_program: NA })),
    course_name: rec.course_name, level: levelOf(rec.course_code), nature: natureOf(rec.course_code), delivery_mode: NA,
    ltp: rec.ltp, credits: rec.credits,
    eligibility: { programs: rec.programs, disciplines: rec.disciplines },
    curriculum_placements: placements, offerings: [buildOffering(rec, term)],
    prerequisites: { raw: NA, expression: NA }, overlaps: NA, syllabus: { raw: NA, modules: NA },
    provenance: { sources: [file] },
  };
}

/** Applies one course list to the dataset. Returns a summary used by the report. */
export function mergeList(courses, records, term, file) {
  const idx = indexCourses(courses);
  let nextId = Math.max(0, ...courses.map((c) => c.id)) + 1;
  const sum = { added: [], updated: [], replacedOffering: [], addedOffering: [] };
  for (const rec of records) {
    const key = identity(rec.course_code, rec.course_name);
    let c = idx.get(key) ?? rec.cross_codes.map((x) => idx.get(codeKey(x))).find(Boolean);
    if (!c) {
      c = newCourse(rec, nextId++, term, file);
      courses.push(c); idx.set(key, c); sum.added.push(c.course_code);
      continue;
    }
    const offering = buildOffering(rec, term);
    const offs = Array.isArray(c.offerings) ? c.offerings : [];
    const at = offs.findIndex((o) => termKey(o.term) === termKey(term));
    if (at >= 0) { offs[at] = offering; sum.replacedOffering.push(c.course_code); } else { offs.push(offering); sum.addedOffering.push(c.course_code); }
    c.offerings = offs;
    if (isNA(c.ltp?.raw) && rec.ltp.raw !== NA) c.ltp = rec.ltp;
    if (isNA(c.credits?.min) && rec.credits.min !== NA) c.credits = rec.credits;
    if (isNA(c.course_name) || !c.course_name) c.course_name = rec.course_name;
    c.eligibility = { programs: unionList(c.eligibility?.programs ?? NA, rec.programs), disciplines: unionDisciplines(c.eligibility?.disciplines ?? NA, rec.disciplines) };
    for (const code of rec.cross_codes) if (codeKey(code) !== codeKey(c.course_code) && !c.cross_listed_codes.some((x) => codeKey(x.code) === codeKey(code))) c.cross_listed_codes.push({ code, credits: { ...rec.credits }, for_program: NA });
    c.provenance = sourcesOf(c, file);
    sum.updated.push(c.course_code);
  }
  return sum;
}

/** Fills descriptive fields from the Course of Study. Only missing values are filled; curated values stay. */
export function mergeDescriptions(courses, descriptions, file) {
  const idx = indexCourses(courses);
  const sum = { filled: 0, courses: [], unknownCodes: [], overlapText: [] };
  for (const [code, d] of descriptions) {
    const c = idx.get(codeKey(code));
    if (!c) { sum.unknownCodes.push(code); continue; }
    let touched = false;
    if (isNA(c.prerequisites?.raw) && d.prerequisites_raw !== NA) { c.prerequisites = { raw: d.prerequisites_raw, expression: parsePrerequisiteExpression(d.prerequisites_raw) }; touched = true; }
    if (isNA(c.overlaps)) { const ov = parseOverlaps(d.overlap_raw); if (!isNA(ov)) { c.overlaps = ov; touched = true; } else if (!/^(NA|None|Nil+|N\/A)\.?$/i.test(d.overlap_raw)) sum.overlapText.push(`${code}: ${d.overlap_raw.slice(0, 80)}`); }
    if (isNA(c.syllabus?.raw) && d.syllabus_raw !== NA) { c.syllabus = { raw: d.syllabus_raw, modules: c.syllabus?.modules ?? NA }; touched = true; }
    if (isNA(c.ltp?.raw) && d.ltp.raw) { c.ltp = d.ltp; touched = true; }
    if (isNA(c.credits?.min)) { c.credits = { min: d.credits, max: d.credits }; touched = true; }
    if ((isNA(c.course_name) || !norm(c.course_name)) && d.course_name) { c.course_name = d.course_name; touched = true; }
    if (touched) { c.provenance = sourcesOf(c, file); sum.filled++; sum.courses.push(code); }
  }
  return sum;
}

/** Adds placements only where the course has none for that program+discipline (curated placements are never replaced). */
export function mergePlacements(courses, placements) {
  const idx = indexCourses(courses);
  let added = 0;
  for (const p of placements) {
    const c = idx.get(codeKey(p.course_code));
    if (!c) continue;
    const list = Array.isArray(c.curriculum_placements) ? c.curriculum_placements : [];
    if (list.some((x) => x.program === p.program && x.discipline === p.discipline)) continue;
    list.push({ program: p.program, discipline: p.discipline, category: p.category, recommended_semester: p.recommended_semester, mandatory: p.mandatory ?? NA });
    c.curriculum_placements = list; added++;
  }
  return added;
}
