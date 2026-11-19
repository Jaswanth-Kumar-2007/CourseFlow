# Course Selection and Timetable Generator

## Project Overview
This repository contains a React + TypeScript (Vite) course selection and timetable generator for IIT Bhilai course data. The application lets users filter courses by program, discipline, and curriculum semester, select courses in a sidebar, and view an automatically generated weekly timetable in the main area. Timetable generation uses actual course offerings and the institution timetable-slot mapping, detects time clashes (including unresolved slot mappings), and shows credits/hours and combination navigation. Course data is stored in `src/data/courses.json` (and mirrored to `CourseFlow/src/data/courses.json`) and is derived from the provided source PDFs.

## Project Structure
- `CourseFlow/` — Vite React + TypeScript application.
  - `CourseFlow/src/` — application source code.
    - `CourseFlow/src/components/` — UI components (sidebar selector, course cards/info, timetable grid/cells/controls, conflict warnings).
    - `CourseFlow/src/data/` — runtime JSON data (`courses.json`, `timetableSlots.json`) and source PDFs in `raw/`.
    - `CourseFlow/src/types/` — TypeScript types for course and timetable models.
    - `CourseFlow/src/utils/` — discipline normalization, slot parsing/mapping, conflict detection, timetable generation, selection helpers.
    - `CourseFlow/src/App.tsx`, `CourseFlow/src/main.tsx`, `CourseFlow/src/index.css` — app shell, entry, and styles.
  - `CourseFlow/public/` — static assets.
  - `CourseFlow/package.json`, `CourseFlow/vite.config.ts`, `tsconfig*.json` — build and tooling configuration.
- `src/` — root-level data/type artifacts for the corrected course database.
  - `src/data/courses.json` — canonical updated course dataset.
  - `src/types/course.ts` — course schema TypeScript definitions matching `courses.json`.
- `scripts/` — validation utilities (e.g. `validateCourses.js`).
- `CourseFlow/src/raw/` — source PDFs used for extraction/verification:
  - `Course_of_Study.pdf`
  - `List_of_courses_V4.pdf`
  - `Common Time Table.pdf`
  - `List of courses V.1.pdf`
- `README.md` — project documentation.
- `COURSE_DATA_UPDATE_REPORT.md` — data extraction, merge, and correction report.
- `COURSE_EXTRACTION_REPORT.md` — earlier extraction summary (historical).

## Course JSON Schema
`courses.json` is a JSON array of course objects. Every record follows the same schema. Missing or unconfirmed information uses the project convention `"NA"` (string literal) unless the field is defined as an array/object in that case.

```json
[
  {
    "id": 1,
    "course_code": "COURSE_CODE",
    "cross_listed_codes": [
      {
        "code": "CROSS_LISTED_CODE",
        "credits": {
          "min": 2,
          "max": 2
        },
        "for_program": "BTech"
      }
    ],
    "course_name": "Course Name",
    "level": 2,
    "nature": "Theory",
    "delivery_mode": "Offline",
    "ltp": {
      "raw": "2-1-2",
      "lecture": 2,
      "tutorial": 1,
      "practical": 2
    },
    "credits": {
      "min": 4,
      "max": 4
    },
    "eligibility": {
      "programs": [
        "BTech",
        "MTech"
      ],
      "disciplines": [
        "CS",
        "DS"
      ]
    },
    "curriculum_placements": [
      {
        "program": "BTech",
        "discipline": "CS",
        "category": "Core",
        "recommended_semester": 3,
        "mandatory": true
      }
    ],
    "offerings": [
      {
        "term": {
          "academic_year": "2026-27",
          "semester_type": "Winter"
        },
        "status": "Offered",
        "lecture_slot": {
          "raw": "A",
          "slots": [
            {
              "id": "A",
              "occurrences": [
                1,
                2
              ]
            }
          ],
          "venues": [
            "L-101"
          ]
        },
        "tutorial_slot": {
          "raw": "B3",
          "slots": [
            {
              "id": "B3",
              "occurrences": [
                1
              ]
            }
          ],
          "venues": [
            "L-102"
          ]
        },
        "lab_slot": {
          "raw": "O23",
          "slots": [
            {
              "id": "O23",
              "occurrences": [
                1,
                2
              ]
            }
          ],
          "venues": [
            "Computer Lab"
          ]
        },
        "instructors": [
          "Instructor Name"
        ]
      }
    ],
    "prerequisites": {
      "raw": "COURSE100",
      "expression": {
        "course_code": "COURSE100"
      }
    },
    "overlaps": [
      {
        "course_code": "OTHER101",
        "percentage": 25,
        "percentage_raw": "25%",
        "raw": "25% overlap with OTHER101"
      }
    ],
    "syllabus": {
      "raw": "Complete syllabus text",
      "modules": [
        {
          "title": "Module 1: Introduction",
          "topics": [
            "Topic 1",
            "Topic 2",
            "Topic 3"
          ]
        }
      ]
    },
    "provenance": {
      "sources": [
        "List_of_courses_V4.pdf",
        "Course_of_Study.pdf"
      ]
    }
  }
]
```

### Root course fields
- `id` (number, required): Unique integer identifier for the course record.
- `course_code` (string, required): Primary course code for the record.
- `cross_listed_codes` (array, required): Cross-listed code entries for the same course context. Empty array when none. Each item: `code` (string, required), `credits` (object `{min:number,max:number}`, required), `for_program` (string or `"NA"`, required).
- `course_name` (string or `"NA"`, required): Course title from source data.
- `level` (number or `"NA"`, required): Course level when available/derivable; `"NA"` if unavailable.
- `nature` (string or `"NA"`, required): Course nature/code category indicator when available; `"NA"` if unavailable.
- `delivery_mode` (string or `"NA"`, required): Delivery mode when known; `"NA"` if unavailable.
- `ltp` (object, required): Lecture-Tutorial-Practical structure.
  - `raw` (string or `"NA"`): Original L-T-P string.
  - `lecture` (number or `"NA"`): Parsed lecture component.
  - `tutorial` (number or `"NA"`): Parsed tutorial component.
  - `practical` (number or `"NA"`): Parsed practical/lab component.
- `credits` (object, required): Credit value/range.
  - `min` (number or `"NA"`): Minimum credits.
  - `max` (number or `"NA"`): Maximum credits.
- `eligibility` (object, required): Eligibility metadata from course lists.
  - `programs` (string[] or `"NA"`): Eligible programs (e.g. BTech, MTech, MSc, PhD, Prep).
  - `disciplines` (string[] or `"NA"`): Eligible disciplines/branches as recorded (may include multiple; normalized in UI).
- `curriculum_placements` (CurriculumPlacement[] or `"NA"`, required): Curriculum/program placement entries from authoritative curriculum tables. Array when known (possibly multiple entries); `"NA"` when no placement information is available.
- `offerings` (Offering[] or `"NA"`, required): Term offerings (timetable/instructor/slot instances). Array when known; `"NA"` when unavailable.
- `prerequisites` (object, required): Prerequisite information.
  - `raw` (string or `"NA"`): Original prerequisite text.
  - `expression` (PrerequisiteExpression object or `"NA"`): Structured representation when supported by source; `"NA"` if unavailable.
- `overlaps` (OverlapItem[] or `"NA"`, required): Overlapping/equivalent course information. Array when known; `"NA"` when unavailable.
- `syllabus` (object, required): Syllabus information from Course of Study when available.
  - `raw` (string or `"NA"`): Syllabus/description text.
  - `modules` (SyllabusModule[] or `"NA"`): Structured modules/units when available; `"NA"` otherwise.
- `provenance` (object, required): Data provenance.
  - `sources` (string[], required): Source PDF filenames contributing information to the record.

### Cross-listed codes
- `cross_listed_codes[]` preserves alternate codes for the same course context. Credits and `for_program` are recorded when available from sources; `for_program` is `"NA"` when not confirmable.

## Curriculum Placements
`curriculum_placements` represents where a course sits in the curriculum (authoritative source: `Course_of_Study.pdf` curriculum tables). It is distinct from offering term.

Each placement item:
- `program` (string, required): Program (e.g. BTech, MTech, MSc).
- `discipline` (string, required): Curriculum discipline/branch for that placement.
- `category` (string or `"NA"`, required): Course category when available (e.g. PC, IC, PL, PE, OE, NC/LA/Thesis/TC or other source notation); `"NA"` if not confirmed.
- `recommended_semester` (number or `"NA"`, required): Student curriculum semester number when confirmed by source; `"NA"` if not confirmed.
- `mandatory` (boolean or `"NA"`, required): Mandatory/compulsory status when confirmable from source/category context; `"NA"` if not confirmed.

Notes:
- A course may have multiple placements across programs/disciplines/semesters (all preserved as separate entries).
- Semester filtering uses `curriculum_placements` with selected program, normalized discipline, and semester all matching a placement.
- Courses without confirmed placement for the selected context/semester are treated as unassigned for that semester view (not shown as confirmed semester-specific matches). If placement data is entirely unavailable (`"NA"`), semester-specific applicability cannot be confirmed.

## Offerings
`offerings` represents actual course offerings (from course list PDFs/timetable data), not the curriculum semester.

Each offering item:
- `term` (object, required):
  - `academic_year` (string or `"NA"`): Academic year when confirmed by source; `"NA"` otherwise.
  - `semester_type` (string or `"NA"`): Offering term type when known (e.g. `Winter`, `Monsoon`); `"NA"` if unknown.
- `status` (string or `"NA"`): Offering status when known (e.g. offered); `"NA"` if unavailable.
- `lecture_slot` (SlotInfo or `"NA"`): Lecture slot information.
- `tutorial_slot` (SlotInfo or `"NA"`): Tutorial slot information.
- `lab_slot` (SlotInfo or `"NA"`): Laboratory slot information.
- `instructors` (string[] or `"NA"`): Instructor names when available.

SlotInfo:
- `raw` (string or `"NA"`): Original slot string from source.
- `slots` (SlotToken[] or `"NA"`): Parsed slot tokens.
  - `id` (string): Slot identifier (e.g. A–M short slots, N–W/X long slots).
  - `occurrences` (number[] or `"NA"`): Occurrence indices when applicable.
- `venues` (string[] or `"NA"`): Parsed venue/location strings.

Difference:
- **Curriculum semester** (`curriculum_placements.recommended_semester`): the student’s program semester in the curriculum plan.
- **Offering semester** (`offerings[].term.semester_type`): the term when the course is offered (e.g. Winter/Monsoon). A course can have a curriculum semester and be offered in a different term type.

## Eligibility and Discipline Normalization
- `eligibility.programs` and `eligibility.disciplines` capture eligible programs/disciplines recorded in source course lists and may contain multiple values.
- Discipline normalization is centralized in `CourseFlow/src/utils/discipline.ts`. Equivalent/alias disciplines are grouped for filtering/display without creating duplicate course records (e.g. CS and CSE grouped and displayed as CS; DS aliases grouped per mapping and actual data). Distinct disciplines are preserved unless evidenced as aliases.
- Multi-discipline eligible courses appear for each matching normalized branch and are shown once with a shared-discipline badge in the UI.

## Timetable Slot Structure
- Slot parsing: `CourseFlow/src/utils/slotParser.ts` reads lecture/tutorial/lab slot fields from offerings, preserves original `raw` strings, and extracts slot IDs, occurrences, and venues from parsed data or raw text.
- Timetable mapping: `CourseFlow/src/data/timetableSlots.json` encodes the official Common Time Table mapping (Mon–Fri, 08:30–17:25 columns, A–M short slots with occurrence-by-day order, N–W/X long slots with spans/timings). `CourseFlow/src/utils/timetableMapper.ts` resolves parsed slot entries to actual day/time placements.
- Unresolvable, missing, or ambiguous slots are flagged as unresolved and never assigned invented times.

## Prerequisites and Overlaps
- `prerequisites.raw` stores source prerequisite text; `prerequisites.expression` stores a structured form when supported (e.g. `course_code`, `text`, `course_codes`, `all_of`, `any_of`) and is `"NA"` when unavailable.
- `overlaps` is an array of overlap items or `"NA"`. Items may include `course_code`, `percentage` (or `percentage_raw` when applicable), and/or `raw` depending on source detail. Percentages are preserved when provided by source.

## Source PDFs and Data Provenance
- `Course_of_Study.pdf`: authoritative curriculum/semester placement context (program/discipline/category/semester/mandatory where available), and course descriptions used for prerequisites, overlaps, and syllabus.
- `List_of_courses_V4.pdf`: course list data (codes, names, L-T-P, credits, discipline/program eligibility, slots, instructors, remarks, cross-listings) used in prior extraction/merge.
- `Common Time Table.pdf`: official slot identifiers, occurrence/day/time and long-slot mappings used to build timetable slot mapping.
- `List of courses V.1.pdf` (`raw`): Winter semester offering list; merged into existing records as Winter offerings and related updates without deleting non-Winter records.
- `provenance.sources` on each course records the PDFs contributing to that record.

## File Responsibilities
- `CourseFlow/src/App.tsx`: Application state and orchestration; filter state (program/discipline/semester/search), derived available/unassigned courses, selected-course reconciliation, automatic timetable regeneration, conflict/totals/combinations, sidebar layout wiring.
- `CourseFlow/src/components/CourseSelector.tsx`: Sidebar UI for program/discipline/semester/search filters, available courses, unassigned-semester section, selected courses, credits, and clear-selection controls.
- `CourseFlow/src/components/CourseCard.tsx`: Renders a course summary (code, name, credits, L-T-P, instructor, slots) and add/remove/info actions; shows shared-discipline badge.
- `CourseFlow/src/components/CourseInfo.tsx`: Modal/details view for a selected course (code, credits, L-T-P, prerequisites, syllabus).
- `CourseFlow/src/components/Timetable.tsx`: Weekly timetable panel; renders grid or missing/unresolved slot messages based on selected courses and resolved results.
- `CourseFlow/src/components/TimetableGrid.tsx`: Builds the Mon–Fri/time-column grid from timetable results and slot configuration.
- `CourseFlow/src/components/TimetableCell.tsx`: Renders a timetable cell/block with course, class type, instructor, venue, and conflict styling.
- `CourseFlow/src/components/TimetableControls.tsx`: Controls and stats (clear selection, print/download, selected/credits/hours, combination navigation, mobile sidebar toggle).
- `CourseFlow/src/components/ConflictWarning.tsx`: Displays conflict and unresolved-slot warnings and validity status.
- `CourseFlow/src/types/course.ts`: TypeScript interfaces/types for the course JSON schema (`Course`, placements, offerings, slots, prerequisites, overlaps, syllabus, etc.).
- `CourseFlow/src/types/timetable.ts`: TypeScript types for timetable placements, resolved meetings, grid cells, conflicts, and combinations.
- `CourseFlow/src/data/courses.json`: Runtime course dataset consumed by the app (kept in sync with root dataset).
- `CourseFlow/src/data/timetableSlots.json`: Official timetable slot/day/time/span mapping derived from Common Time Table source.
- `CourseFlow/src/utils/discipline.ts`: Discipline normalization/group mapping, eligibility matching, shared-discipline badges, and curriculum-placement matching helpers (program/discipline/semester).
- `CourseFlow/src/utils/slotParser.ts`: Parses course offering slot fields into structured slot entries and helpers for instructors/class types.
- `CourseFlow/src/utils/timetableMapper.ts`: Maps parsed slot entries to actual timetable placements; resolves meetings and reports slot issues.
- `CourseFlow/src/utils/conflictDetector.ts`: Builds the timetable grid and detects/annotates time conflicts and validity.
- `CourseFlow/src/utils/timetableGenerator.ts`: Generates timetable results/combinations for selected courses and computes credit/hour totals.
- `CourseFlow/src/utils/scheduler.ts`: Add/remove selected-course helpers.
- `CourseFlow/src/main.tsx`: React entry point.
- `CourseFlow/src/index.css`: Application layout and styling (sidebar, timetable, responsive/print).
- `src/data/courses.json`: Canonical corrected/merged course dataset (root deliverable).
- `src/types/course.ts`: Root TypeScript course schema definitions matching the dataset.
- `scripts/validateCourses.js`: JSON/schema/uniqueness validation script for course data files.
- `COURSE_DATA_UPDATE_REPORT.md`: Report of PDF analysis, merges, corrections, counts, and changes.

## Installation and Running
From `CourseFlow/`:
1. Install dependencies: `npm install`
2. Start development server: `npm run dev`
3. Create production build: `npm run build`

Type checking/build uses the project TypeScript and Vite configuration (`tsconfig*.json`, `vite.config.ts`).

## Data Updating Procedure
When a new semester course list is available:
1. Place the source PDF in `CourseFlow/src/raw/` and inspect it directly (do not assume contents from filename).
2. Extract rows using appropriate PDF tools (PyMuPDF/pdfplumber/Camelot/Tabula/OCR as needed), verifying columns/page layout for every relevant page.
3. Compare extracted records against existing `courses.json` by course code (including cross-listed codes). Classify as new, updated offering, changed instructor/slot/credits/eligibility, unchanged, or ambiguous.
4. Merge into the existing database: add or update offerings for the confirmed term (e.g. Winter/Monsoon) without duplicating the same term offering; preserve existing offerings from other terms. Do not delete courses absent from the new list.
5. Preserve and enrich curriculum placements only from authoritative curriculum tables (`Course_of_Study.pdf` or confirmed curriculum sources); do not infer semester from codes, levels, or slots. Keep `"NA"` when unconfirmed.
6. Correct extraction errors (misplaced prerequisites/overlaps/syllabus, lost cross-lists, wrong LTP/credits/eligibility) using source PDFs; flag ambiguities instead of guessing.
7. Maintain consistent schema and missing-value conventions across all records; update `src/types/course.ts` and `CourseFlow/src/types/course.ts` if schema changes.
8. Validate (`JSON.parse`, schema/keys, unique IDs/codes, preserved cross-lists, placement values, no duplicate term offerings) and update `COURSE_DATA_UPDATE_REPORT.md` and provenance sources.


## NPTEL Course Mapping

This branch adds a mapping from IIT Bhilai courses to similar NPTEL courses, and from each syllabus module to the matching NPTEL weeks. It is meant for building reference material (what NPTEL content to study for each course and module).

### Data files
| File | What it contains |
|---|---|
| `src/data/courses.json` | Existing course data. `syllabus.modules` is now filled in (`{index, title, topics}` per module). |
| `src/data/nptel_mapping.json` | Course-level mapping: up to 3 NPTEL courses per course (NPTEL ids, professors, video/web, similarity score), a `confidence` label, an `is_lab` flag and `candidate_nptel_ids` (the wider pool used for module mapping). |
| `src/data/nptel_outlines.json` | Week-wise plans of the candidate NPTEL courses, extracted from NPTEL's syllabus PDFs (`{nptel_id: {plan: [{week, topics}], about}}`). Courses without a published week-wise plan have an empty `plan`. |
| `src/data/nptel_module_mapping.json` | Module-level mapping: for each course module, the best matching NPTEL weeks (possibly from several NPTEL courses), plus `module_coverage` (fraction of modules with a match) and `best_nptel_courses`. |

`confidence` values in `nptel_mapping.json`: `strong` (title/syllabus very similar), `partial` (related, review before use), `manual` (hand-picked closest courses), `none` (nothing similar on NPTEL), `not_applicable` (thesis, project, PhD candidacy, NSS etc.).

### Scripts
Run all of them from the repository root. The NPTEL course list comes from the NPTELPrep-API repo (`NPTELPrep-API/public/courses.json`).

| Script | Purpose | Usage |
|---|---|---|
| `scripts/mapNptel.py` | Course-level mapping. Compares each course name and syllabus with NPTEL course titles (TF-IDF cosine similarity on words and character n-grams), skips theses and projects, applies a small `OVERRIDE` table of manual corrections, and writes `nptel_mapping.json`. | `python scripts/mapNptel.py <NPTELPrep-API/public/courses.json>` |
| `scripts/splitSyllabusModules.py` | Splits `syllabus.raw` (Course of Study text) at `;` into modules and writes them to `syllabus.modules`. The title is the text before the first `:` when it is a short heading. Modifies the given files in place. | `python scripts/splitSyllabusModules.py src/data/courses.json data/src/data/courses.json` |
| `scripts/extractNptelOutlines.py` | Downloads the NPTEL syllabus PDF of every matched and candidate NPTEL id from `archive.nptel.ac.in/content/syllabus_pdf/<id>.pdf`, extracts the week-wise course plan and writes `nptel_outlines.json`. The cache directory holds the downloaded PDFs. | `python scripts/extractNptelOutlines.py <cache_dir>` |
| `scripts/mapModules.py` | For every syllabus module, finds the most similar NPTEL weeks among that course's candidate NPTEL courses (similarity of at least 0.22, at most 4 matches per module and 2 weeks per NPTEL course) and writes `nptel_module_mapping.json`. | `python scripts/mapModules.py <NPTELPrep-API/public/courses.json>` |

### Regenerating everything
Requirements: Python 3, `scikit-learn`, `numpy`, and `pdftotext` (poppler) on the PATH.

```bash
python scripts/mapNptel.py ../NPTELPrep-API/public/courses.json
python scripts/splitSyllabusModules.py src/data/courses.json data/src/data/courses.json
python scripts/extractNptelOutlines.py /tmp/nptel_pdfs
python scripts/mapModules.py ../NPTELPrep-API/public/courses.json
```

### Limitations
- NPTEL titles carry no description, so course-level matches rest mostly on titles and the Bhilai syllabus text. Matches are similarity-based and should be spot-checked, especially `partial` ones.
- Only about 60% of the NPTEL courses publish a week-wise plan, so module mapping is impossible for courses whose candidates have none.
- A module can map to weeks from different NPTEL courses; check the professor and level before using them together.
- Lab courses are mapped to the related theory course, since NPTEL has few lab courses.

## SWAYAM Course Mapping

Maps IIT Bhilai courses to similar SWAYAM courses from the non-NPTEL national coordinators (CEC, IIMB, NITTTR, INI, UGC, IGNOU). NPTEL courses are also SWAYAM courses, but they are covered by the NPTEL mapping above, so they are left out here to avoid double-counting.

### Source
The official "Approved list of SWAYAM courses" for the semester, linked from https://swayam.gov.in/explorer. It is a spreadsheet with one sheet per national coordinator; the July 2026 copy is saved as `src/raw/SWAYAM_July2026_consolidated_list.xlsx`. SWAYAM marks the list as provisional, so re-download it when a new semester list is published.

### Data files
| File | What it contains |
|---|---|
| `src/data/swayam_catalog.json` | Every course in the list (1786 for July 2026, NPTEL included and marked `is_nptel`): `swayam_id` (e.g. `cec26_lg10`), national coordinator, title, discipline, instructors, host institute, `level` (UG/PG/...), NCrF level, `weeks`, `credits`, start/end dates (ISO), aligned programs, instruction language and preview `url`. Values missing from the sheet are `"NA"`. Rows where the sheet's duration is unusable carry `data_flags` and the sheet's value in `weeks_in_sheet`. |
| `src/data/swayam_mapping.json` | Course-level mapping, same shape and `confidence` labels as `nptel_mapping.json`: up to 3 `swayam_matches` per course, each with score, credits, weeks, level, language and URL. Courses with a generic name and no syllabus (e.g. Mathematics-I) are never labelled `strong` and carry a `note`. |

### Scripts
| Script | Purpose | Usage |
|---|---|---|
| `scripts/buildSwayamCatalog.py` | Reads the xlsx (columns matched by header name, since they differ slightly between sheets) and writes `swayam_catalog.json`. Prints any row it could not read. | `python scripts/buildSwayamCatalog.py [xlsx] ["July 2026"]` |
| `scripts/mapSwayam.py` | Same method as `mapNptel.py` (TF-IDF on course name x3 + syllabus vs SWAYAM title). Leaves out NPTEL rows and teacher-training/pedagogy courses, strips IGNOU code prefixes such as `MCS-211 :` from titles, and applies `OVERRIDE` (manual picks / no match) and `BLOCK` (drop one wrong candidate) tables. | `python scripts/mapSwayam.py` |

Requirements: Python 3, `openpyxl`, `scikit-learn`, `numpy`.

```bash
python scripts/buildSwayamCatalog.py src/raw/SWAYAM_July2026_consolidated_list.xlsx "July 2026"
python scripts/mapSwayam.py
```

### Limitations
- The SWAYAM list has titles but no syllabus, so matches rest on titles and the Bhilai syllabus text. Check `partial` matches before use.
- Most non-NPTEL SWAYAM courses are arts, commerce, management and education courses, so core engineering courses rarely find a match (they are usually on NPTEL instead).
- Some matches are taught in Hindi or another language; see `instruction_language` on each match.
- Whether a SWAYAM course can be counted for credit at IIT Bhilai is decided by the institute, not by this mapping.

## Per-course files (`courses/`)
`courses/<DEPT>/<COURSE_CODE>.json` holds one course per file, grouped by department (the first two letters of the code: CS, EC, EE, ME, ...). Each file contains the full course record from `courses.json` (syllabus modules included) plus two extra keys:
- `nptel`: `confidence`, `is_lab`, `course_matches`, `module_coverage`, `best_nptel_courses` and `module_matches` (the NPTEL weeks for each module).
- `swayam`: `confidence` and `matches`.

Codes are written without spaces (`EVL 506` becomes `EVL506.json`). Placeholder codes that repeat (the two `LALXXX` courses) are saved as `LALXXX_<id>.json`.

The `src/data/*.json` files remain the source of truth and are what the app reads, so do not edit `courses/` by hand. Regenerate it with `python scripts/splitCourses.py [out_dir]` after rerunning the mapping scripts.
