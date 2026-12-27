// npm run data:validate - checks the committed data files; exit code 1 on any error.
import { PATHS, readJson } from "./lib.mjs";
import { validateCourses, validateTimetable } from "./validate.mjs";

const courses = readJson(PATHS.courses), slots = readJson(PATHS.slots);
const { errors, warnings } = validateCourses(courses, slots);
errors.push(...validateTimetable(slots));
console.log(`${courses.length} courses checked: ${errors.length} error(s), ${warnings.length} warning(s)`);
for (const e of errors.slice(0, 50)) console.error(" ✗", e);
for (const w of warnings.slice(0, 10)) console.warn(" !", w);
process.exit(errors.length ? 1 : 0);
