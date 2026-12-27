<p align="center"><img src="docs/course-flow.svg" alt="CourseFlow: upload the semester PDF, extract, parse with rules, AI assist, validate, review a pull request, website updates" width="100%"></p>

# CourseFlow — Course Selection and Timetable Generator

CourseFlow is a React + TypeScript (Vite) app for IIT Bhilai students. Pick your program and discipline, add courses, and it builds clash-free weekly timetables from the official slot grid. Course data comes from the college's PDFs; **an automated pipeline turns each new PDF into the app's JSON, so nobody edits JSON by hand.**

- [How a new semester gets into the website](#how-a-new-semester-gets-into-the-website) — the 5-minute guide
- [What happens inside the pipeline](#what-happens-inside-the-pipeline)
- [Free AI providers (Gemini, OpenRouter/Nemotron, Grok)](#free-ai-providers)
- [One-time setup](#one-time-setup)
- [Check, fix and troubleshoot](#check-fix-and-troubleshoot)
- [Run it on your own computer](#installation-and-running)
- [Data format and reference](#course-json-schema)

---

## How a new semester gets into the website

The college releases **one course list per semester**. Each time:

| Step | You do | Where |
|---|---|---|
| 1 | Name the PDF with the semester and academic year: `List of courses Monsoon 2026-27.pdf` or `List of courses Winter 2026-27.pdf` | on your computer |
| 2 | Upload it into **`src/raw/`** — on GitHub: *Add file → Upload files*, commit to `main` (or `git add` + `git push`) | repository, folder `src/raw/` |
| 3 | Wait a few minutes. The **Update course data** workflow runs by itself | GitHub → *Actions* tab |
| 4 | Open the pull request it creates, read the short report, fix anything it flagged, press **Merge** | GitHub → *Pull requests* |
| 5 | Your hosting (Vercel, Netlify, GitHub Pages…) rebuilds from `main` and the site shows the new semester | the website |

What students see afterwards:

- The header says **"Showing Monsoon 2026-27 course offerings"**; slots, venues and instructors are those of that semester.
- Earlier semesters stay in the data (nothing is deleted), but the app only shows the newest term's offering. A course not in the new list shows "Offering information unavailable" instead of last semester's slot.
- New courses in the list appear automatically with the name, credits, slots and instructors from the list. Prerequisites, syllabus and curriculum placements for brand-new courses appear after the next *Course of Study* upload.

**The semester must be in the file name** — the PDF itself never says which year it is.

- There are exactly two semesters: **Monsoon** and **Winter**. Capital or small letters both work: `winter`, `WINTER`, `Winter`, `monsoon`, `MONSOON` are all fine. Any other word (e.g. Summer) is refused.
- Write the academic year as `2026-27` (`2026-2027`, `2026_27`, `2026/27` also work). A lone year such as `2027` is refused because it is ambiguous.
- If the name is wrong, the workflow stops, changes nothing, and the report and [log book](#log-book) say how to rename the file. If you cannot rename a file, list it in [`src/raw/sources.json`](src/raw/sources.json).

The other two PDFs are optional and rare:

| File | Upload when | Name |
|---|---|---|
| Common Time Table | the slot grid changes | `Common Time Table.pdf` |
| Course of Study | the curriculum changes | `Course_of_Study.pdf` |

Replacing a PDF with a corrected version of the same name works too: changed files (compared by content hash) are processed again.

## What happens inside the pipeline

```
src/raw/*.pdf ──► 1 extract text ──► 2 rules parse ──► 3 AI assist ──► 4 merge ──► 5 validate ──► 6 pull request
   (push)         pdfplumber, OCR     slots, credits,    hard rows +     one term    strict       you review
                  for scanned pages   instructors,       curriculum      replaced,   checks;      and merge
                                      timetable grid     placements      none lost   nothing bad
                                                                                     is written
```

1. **Extract** — `scripts/data/extract_pdf.py` reads text and tables with pdfplumber. Scanned pages fall back to OCR (Tesseract). **PDFs are never sent to an AI** — this keeps AI input tiny and cheap.
2. **Rules** — plain code (no AI) reads the course-list table (codes, names, L-T-P, credits, discipline, program, lecture/tutorial/lab slots like `D/L-102`, `H3/…`, `OWQSU`, instructors), the Common Time Table grid, and the *Course of Study* descriptions (prerequisites, overlaps, syllabus). Rules are deterministic and covered by tests.
3. **AI assist** — only two jobs, and only on a few pages of *text*:
   - curriculum placements (program, discipline, category, semester) from the semester grids of the Course of Study;
   - a second look at list rows whose slot text the rules could not read.

   AI output is untrusted. A placement is kept only if the course exists, its code and discipline literally appear on that page, and program/category/semester are valid; a row fix is kept only if the rules can then read it. Everything else is rejected and listed in the report. AI never overwrites existing placements. If every provider fails, the run continues without AI and says so.
4. **Merge** — the offering for the same term is replaced (never duplicated); other terms are kept; courses are never removed and ids never change; your hand-corrected names, syllabus, prerequisites and placements are kept; unknown values stay `"NA"`. Placeholder codes such as `LALxxx` / `ECL5XX` (shared by several courses) are told apart by course name.
5. **Validate** — unique ids and codes, schema, no duplicate term offerings, only known slot ids, sane credits and semesters, no course lost. If anything fails, **no data file is written** and the workflow stops. Then `npm run build` must pass.
6. **Pull request** — the workflow commits the JSON, `data/sources.lock.json` (hashes of processed PDFs, so unchanged files are skipped next time) and [`data/UPDATE_REPORT.md`](data/UPDATE_REPORT.md), and opens a PR using that report as its description. Nothing is merged automatically.

The app shows the term stored in [`src/data/meta.json`](src/data/meta.json) (`current_term`); the pipeline sets it to the newest list's term.

## Free AI providers

AI is optional — without a key everything except curriculum placements still updates. Providers are called through their OpenAI-compatible APIs, so free tiers work. Add **one or more** keys as repository secrets (*Settings → Secrets and variables → Actions → New repository secret*):

| Provider | Secret | Default model | Notes |
|---|---|---|---|
| NVIDIA (official API, build.nvidia.com) | `NVIDIA_API_KEY` (starts with `nvapi-`) | `nvidia/nemotron-3.5-super-vl-120b-a12b` | endpoint `integrate.api.nvidia.com/v1`; `nemotron-3-ultra-550b-a55b` is listed but may answer *404 Function not found for account* until NVIDIA enables it for your key; `NVIDIA_MODEL` accepts a comma list tried in order; the default is `nvidia/nemotron-3.5-super-vl-120b-a12b,nvidia/nemotron-3.5-lightning-30b-a3b`, so a temporary 502 on one model falls back to the other |
| Google Gemini | `GEMINI_API_KEY` | `gemini-flash-latest`, then `gemini-3.5-flash-lite` | free key from Google AI Studio |
| OpenRouter (Nemotron and other `:free` models) | `OPENROUTER_API_KEY` | `nvidia/nemotron-3-ultra-550b-a55b:free` (Nemotron 3 Ultra) | free models change often — set `OPENROUTER_MODEL` to another `:free` model from openrouter.ai/models if needed |
| xAI Grok | `XAI_API_KEY` | `grok-4-fast` | set `XAI_MODEL` if your account uses another id |
| Anthropic Claude | `ANTHROPIC_API_KEY` | `claude-opus-5-6` | paid; optional |

- With several keys the providers are tried **in the order above**; if one is rate-limited, down or returns unusable JSON, the next is used. Calls are spaced out (`AI_DELAY_MS`, default 4000 ms) and retried with back-off to respect free-tier limits.
- **How to write the provider** (`AI_PROVIDER`, lower case): `nvidia`, `gemini`, `openrouter`, `xai`, `anthropic`. Example for an NVIDIA key (`nvapi-…`): `AI_PROVIDER=nvidia`, secret `NVIDIA_API_KEY`. Example for Gemini: `AI_PROVIDER=gemini`, secret `GEMINI_API_KEY`, optional `GEMINI_MODEL=gemini-flash-latest`. Nemotron Ultra via OpenRouter instead: `AI_PROVIDER=openrouter`, secret `OPENROUTER_API_KEY`, `OPENROUTER_MODEL=nvidia/nemotron-3-ultra-550b-a55b:free`. A key starting with `nvapi-` is always recognised as an NVIDIA key, even if it was pasted into the wrong variable. Several in order: `AI_PROVIDER=openrouter,gemini`.
- Choose explicitly with repository **variables** (*Settings → Secrets and variables → Actions → Variables*): `AI_PROVIDER` (e.g. `openrouter` or `gemini,xai`), `AI_MODEL` (model of the first provider) or `GEMINI_MODEL` / `OPENROUTER_MODEL` / `XAI_MODEL`.
- Model ids above are defaults I could not verify against each provider's live catalogue; if a run's report says a model was not found, set the matching `*_MODEL` variable.
- Smaller free models make more mistakes — which is why every answer is checked and anything doubtful lands in the report for you.

## One-time setup

1. Add at least one AI secret from the table above (optional but recommended).
2. *Settings → Actions → General → Workflow permissions* → **Read and write permissions**, and tick **Allow GitHub Actions to create and approve pull requests**.
3. Connect your hosting to the `main` branch so merging redeploys the site (`npm run build` produces `dist/`).

> Deployment steps (Vercel, GitHub secrets, `.env`) are in [DEPLOYMENT.md](DEPLOYMENT.md).

## Test that the AI key works

- **On GitHub:** *Actions → Test AI connection → Run workflow* (choose a provider or *all*). It sends one tiny request per provider that has a secret and prints **✅ SUCCESS** or **❌ FAILED** with the error and a hint (wrong key, model not enabled, rate limit…). The job turns green or red and the result is also shown on the run's summary page. Keys are never printed.
- **On your computer:** `npm run ai:test` (reads `.env`).

## If the AI fails (manual run)

An AI failure (wrong or expired key, quota used up, model removed, provider down) never blocks the update: the rules-based data is still converted, validated and delivered in the pull request, and the report gets a section **"⚠️ AI part still to do"**. The log book marks the run **⚠️ Completed without AI**, and the PDF is remembered as *AI pending* in `data/sources.lock.json`.

To finish it:

1. Fix the key (*Settings → Secrets and variables → Actions → Secrets*, e.g. `OPENROUTER_API_KEY`) or the provider/model variables.
2. **Actions → Update course data → Run workflow** (the manual button). Files whose AI step failed are retried automatically; tick *force* only if you want every PDF re-read.
3. A new pull request arrives with the curriculum placements; merge it. The log book then shows **✅ Completed**.

The same works on your computer: put the key in `.env` and run `npm run data:update`.

## Log book

[`data/UPDATE_LOG.md`](data/UPDATE_LOG.md) gets one row per run: date (UTC), result, who ran it, which files, and what happened (new courses, items to review, AI pending, or the failure reason), with a link to the GitHub run. Results: **✅ Completed**, **⚠️ Completed without AI (retry)**, **❌ Failed**. Successful rows arrive inside the pull request; a failed run writes its row straight to `main` (only that file) so failures are recorded even though no pull request exists.

## Check, fix and troubleshoot

- **Read the report** at the top of the pull request: *Summary* (what changed), *Needs a human look* (rows or placements the pipeline could not trust), *Notes* (new courses, timetable changes), *Data warnings*.
- **Fix mistakes** by editing `src/data/courses.json` in the PR branch (or after merging). Your edits survive later updates: existing names, syllabus, prerequisites and placements are never overwritten, only filled when `"NA"`. A later list can still replace that *term's* slots and instructors, because those come from the college's list.
- **Workflow says "cannot tell which semester" / "academic year"** → rename the PDF with Monsoon or Winter (any capitalisation) and the year as `2026-27`, push again.
- **Workflow failed on validation** → open the run log; the listed problems are in the new PDF's data. Nothing was written. Fix the PDF name/content or the data and push again.
- **Re-read everything** → *Actions → Update course data → Run workflow* and tick *force*.
- **Run without AI** → untick *use_ai* in the same dialog.
- **No pull request appeared** → the PDF was already processed (same content) or the data did not change.
- **Test locally** → `npm run data:update -- --dry-run`, `npm run data:test`, `npm run data:validate`.

## Project structure
- `src/` — the app.
  - `src/components/` — UI (course selector, course cards, timetable grid, conflict warnings).
  - `src/data/` — `courses.json` (canonical dataset), `timetableSlots.json` (slot grid), `meta.json` (current term).
  - `src/raw/` — **source PDFs you upload**, plus optional `sources.json`.
  - `src/types/`, `src/utils/` — types; slot parsing, term-aware `pickOffering`, conflict detection, timetable generation.
- `scripts/data/` — the pipeline (`update.mjs` entry, `extract_pdf.py`, parsers, `merge.mjs`, `validate.mjs`, `ai.mjs` providers, tests in `test/`).
- `.github/workflows/update-course-data.yml` — runs the pipeline and opens the PR.
- `data/` — `sources.lock.json` (processed-PDF hashes), `UPDATE_REPORT.md` (latest report), historic reports and the older `scripts/validateCourses.js`.
- `docs/course-flow.svg` — the banner above.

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

Which offering the app shows: one offering per term is kept (`semester_type` + `academic_year`). The app picks the offering matching `current_term` in `src/data/meta.json` (exact term first, then the same semester type with an unrecorded year, then an offering with no term recorded). An offering of a different, known term is never shown as current.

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
From the repository root:
1. Install dependencies: `npm install` (data pipeline extras: `pip install pdfplumber`)
2. Start development server: `npm run dev`
3. Create production build: `npm run build`

Type checking/build uses the project TypeScript and Vite configuration (`tsconfig*.json`, `vite.config.ts`).

## Data pipeline commands
`npm run data:update` (add `-- --force`, `-- --dry-run`, `-- --no-ai`) · `npm run data:validate` · `npm run data:test` · `npm run data:seed` (mark the PDFs currently in `src/raw` as already processed). Needs Python with `pdfplumber` (OCR additionally `pytesseract` + the Tesseract program). Set an AI key in your environment (see [Free AI providers](#free-ai-providers)) to use AI locally.

## Rules that still apply to hand edits
Do not delete courses, keep one offering per term, keep `"NA"` when unconfirmed, and flag ambiguities rather than guessing. Update `src/types/course.ts` if the schema changes.
