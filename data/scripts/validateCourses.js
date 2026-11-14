import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const targets = [
  path.resolve(__dirname, "../src/data/courses.json"),
  path.resolve(__dirname, "../Scheduler/src/data/courses.json"),
];

const requiredKeys = [
  "id",
  "course_code",
  "cross_listed_codes",
  "course_name",
  "level",
  "nature",
  "delivery_mode",
  "ltp",
  "credits",
  "eligibility",
  "curriculum_placements",
  "offerings",
  "prerequisites",
  "overlaps",
  "syllabus",
  "provenance",
];

const isNA = (v) => v === "NA";
const isNum = (v) => typeof v === "number" && Number.isFinite(v);

function validateCourse(c, idx, errors) {
  const where = `index ${idx} (id=${c?.id}, code=${c?.course_code})`;
  for (const k of requiredKeys) {
    if (!(k in c)) errors.push(`${where}: missing key ${k}`);
  }
  const keys = Object.keys(c || {});
  const extra = keys.filter((k) => !requiredKeys.includes(k));
  if (extra.length) errors.push(`${where}: unexpected keys ${extra.join(",")}`);
  if (!Number.isInteger(c.id)) errors.push(`${where}: id not integer`);
  if (typeof c.course_code !== "string" || !c.course_code) errors.push(`${where}: invalid course_code`);
  if (typeof c.course_name !== "string" || !c.course_name) errors.push(`${where}: invalid course_name`);
  if (!(isNA(c.level) || Number.isInteger(c.level))) errors.push(`${where}: level must be integer or NA`);
  if (!(isNA(c.nature) || typeof c.nature === "string")) errors.push(`${where}: nature invalid`);
  if (!(isNA(c.delivery_mode) || typeof c.delivery_mode === "string")) errors.push(`${where}: delivery_mode invalid`);
  if (!c.ltp || typeof c.ltp !== "object") errors.push(`${where}: ltp missing`);
  else {
    for (const k of ["raw", "lecture", "tutorial", "practical"]) if (!(k in c.ltp)) errors.push(`${where}: ltp missing ${k}`);
    if (!(typeof c.ltp.raw === "string" || isNA(c.ltp.raw))) errors.push(`${where}: ltp.raw invalid`);
    for (const k of ["lecture", "tutorial", "practical"]) if (!(isNA(c.ltp[k]) || isNum(c.ltp[k]))) errors.push(`${where}: ltp.${k} invalid`);
  }
  if (!c.credits || typeof c.credits !== "object") errors.push(`${where}: credits missing`);
  else {
    for (const k of ["min", "max"]) {
      if (!(k in c.credits)) errors.push(`${where}: credits missing ${k}`);
      if (!(isNA(c.credits[k]) || isNum(c.credits[k]))) errors.push(`${where}: credits.${k} invalid`);
    }
  }
  if (!c.eligibility || typeof c.eligibility !== "object") errors.push(`${where}: eligibility missing`);
  else {
    for (const k of ["programs", "disciplines"]) {
      if (!(k in c.eligibility)) errors.push(`${where}: eligibility missing ${k}`);
      const v = c.eligibility[k];
      if (!(isNA(v) || Array.isArray(v))) errors.push(`${where}: eligibility.${k} must be array or NA`);
      if (Array.isArray(v) && v.some((x) => typeof x !== "string")) errors.push(`${where}: eligibility.${k} entries must be strings`);
    }
  }
  if (!(isNA(c.cross_listed_codes) || Array.isArray(c.cross_listed_codes))) errors.push(`${where}: cross_listed_codes must be array or NA`);
  if (!(isNA(c.curriculum_placements) || Array.isArray(c.curriculum_placements))) errors.push(`${where}: curriculum_placements must be array or NA`);
  if (!(isNA(c.offerings) || Array.isArray(c.offerings))) errors.push(`${where}: offerings must be array or NA`);
  if (!(isNA(c.overlaps) || Array.isArray(c.overlaps))) errors.push(`${where}: overlaps must be array or NA`);
  if (!c.prerequisites || typeof c.prerequisites !== "object") errors.push(`${where}: prerequisites missing`);
  else {
    if (!("raw" in c.prerequisites) || !("expression" in c.prerequisites)) errors.push(`${where}: prerequisites keys invalid`);
    if (!(typeof c.prerequisites.raw === "string" || isNA(c.prerequisites.raw))) errors.push(`${where}: prerequisites.raw invalid`);
  }
  if (!c.syllabus || typeof c.syllabus !== "object") errors.push(`${where}: syllabus missing`);
  else {
    if (!("raw" in c.syllabus) || !("modules" in c.syllabus)) errors.push(`${where}: syllabus keys invalid`);
    if (!(typeof c.syllabus.raw === "string" || isNA(c.syllabus.raw))) errors.push(`${where}: syllabus.raw invalid`);
    if (!(isNA(c.syllabus.modules) || Array.isArray(c.syllabus.modules))) errors.push(`${where}: syllabus.modules invalid`);
  }
  if (!c.provenance || !Array.isArray(c.provenance.sources)) errors.push(`${where}: provenance.sources missing/invalid`);
}

let overallOk = true;
for (const file of targets) {
  console.log(`\nValidating: ${file}`);
  const errors = [];
  let data;
  try {
    data = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (e) {
    console.error(`FAIL: JSON.parse error: ${e.message}`);
    overallOk = false;
    continue;
  }
  if (!Array.isArray(data)) {
    console.error("FAIL: root is not an array");
    overallOk = false;
    continue;
  }
  const ids = new Set();
  const codes = new Set();
  data.forEach((c, i) => {
    validateCourse(c, i, errors);
    if (ids.has(c.id)) errors.push(`duplicate id ${c.id}`);
    ids.add(c.id);
    if (codes.has(c.course_code)) errors.push(`duplicate course_code ${c.course_code}`);
    codes.add(c.course_code);
  });
  if (errors.length) {
    console.error(`FAIL: ${errors.length} issues`);
    errors.slice(0, 60).forEach((e) => console.error(" -", e));
    overallOk = false;
  } else {
    console.log(`PASS: ${data.length} courses, ${ids.size} unique ids, ${codes.size} unique course codes`);
  }
}
process.exit(overallOk ? 0 : 1);
