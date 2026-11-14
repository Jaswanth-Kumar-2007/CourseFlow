# COURSE_EXTRACTION_REPORT

## Sources processed
- `Scheduler/src/raw/List_of_courses_V4.pdf` (course list, slots, instructors, LTP/credits/discipline/program)
- `Scheduler/src/raw/Common Time Table.pdf` (slot parsing rules: A–M 50-55 min recurring slots, N–X/W 180-min lab slots and occurrence mapping)
- `Scheduler/src/raw/Course_of_Study.pdf` (course descriptions for prerequisites, overlaps, syllabus)

## Summary
- Total courses extracted: **143**
- BTech courses (eligibility includes BTech): **86**
- MTech courses (eligibility includes MTech): **45**
- MA-discipline courses (eligibility includes discipline MA): **19**
- Cross-listed courses: **13**
- Courses with syllabus information: **112**
- Courses with prerequisite information: **109**

## Extraction notes
- Relevant rows selected from List_of_courses where eligibility/program/discipline indicates BTech, MTech, or MA discipline. Unrelated PhD-only rows were excluded unless relevant to those categories.
- Cross-listed codes preserved in `cross_listed_codes` with available credit and inferred `for_program` where possible from source row context.
- Slot strings preserved in `raw`; parsed into `slots` (`id`, `occurrences`) and `venues` using Common Time Table conventions. Unparsed/ambiguous content kept in `raw` with `NA` for unavailable parsed fields.
- Prerequisites, overlaps (with percentages where present), and syllabus extracted from Course_of_Study descriptions when a matching course entry was found; otherwise set to `"NA"`.
- Curriculum placements not available in extractable structured form from provided sources -> `"NA"` (not invented).
- Academic year/semester term not specified in course list rows -> `"NA"` (not invented).
- `delivery_mode` set to `"offline"` as default; source does not explicitly enumerate alternatives per course.

## Conflicts / duplicates / ambiguous rows
- No duplicate course_code conflicts detected during merge.

## Rows not extracted / excluded by relevance filter
- List_of_courses total data rows scanned: 232
- Relevant rows included in dataset: 143 (unique by primary course code: 143)
- Excluded rows were outside requested scope (not BTech, not MTech, and not MA-discipline), including unrelated PhD-only and other-program-only entries.

## Course_of_Study matching
- Course description blocks detected in Course_of_Study: 402
- Courses enriched with a matching Course_of_Study description: 112
- Courses with prerequisite text extracted: 109
- Courses with syllabus text extracted: 112

## Validation
- Run `node scripts/validateCourses.js` (or equivalent) to parse/validate structure, IDs, duplicates, numeric fields, and NA usage.
