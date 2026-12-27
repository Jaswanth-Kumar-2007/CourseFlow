# Deployment and what to do

CourseFlow has two separate parts. Keep them apart in your head and everything is simple:

| Part | Where it runs | Needs secrets? |
|---|---|---|
| **Website** (React/Vite, static files) | **Vercel** (already deployed) | **No.** It has no backend and reads `src/data/*.json` at build time. |
| **Data pipeline** (PDF → JSON) | **GitHub Actions** (or your computer) | Only for AI: one or more API keys |

So: **Vercel needs no environment variables.** The AI keys live in **GitHub**, because that is where the PDFs are converted. Vercel just rebuilds the site when the converted data is merged into `main`.

## 1. Vercel (already deployed — just check these once)

In the Vercel project → *Settings*:

- **Git**: connected to this GitHub repository, *Production Branch* = `main`. Every merge to `main` then redeploys automatically; pull requests get a preview link.
- **Build & Development Settings**: Framework *Vite*, Build Command `npm run build`, Output Directory `dist`, Install Command `npm install` (these are the defaults).
- **Environment Variables**: none required. Do **not** add the AI keys here — they would be useless on Vercel and only add a place for them to leak.

To see a new semester on the site: merge the data pull request → Vercel builds → done (usually under two minutes).

## 2. GitHub (one-time setup)

1. **AI keys** — *Settings → Secrets and variables → Actions → Secrets → New repository secret*. Add at least one (free tiers work):

   | Secret name | Get it from |
   |---|---|
   | `NVIDIA_API_KEY` | build.nvidia.com (key starts with `nvapi-`) |
   | `GEMINI_API_KEY` | Google AI Studio (free) |
   | `OPENROUTER_API_KEY` | openrouter.ai (free `:free` models, e.g. NVIDIA Nemotron) |
   | `XAI_API_KEY` | xAI console (Grok) |
   | `ANTHROPIC_API_KEY` | optional, paid |

   Several keys are fine: they are tried in the order above and the next one is used if one fails or is rate-limited.

   **Using an NVIDIA key (Nemotron Ultra)**: secret `NVIDIA_API_KEY` = your `nvapi-…` key; variables `AI_PROVIDER` = `nvidia` and (optional) `NVIDIA_MODEL` (default `nvidia/nemotron-3.5-super-vl-120b-a12b`). Then run **Actions → Test AI connection** to confirm (section 2b).

   **Using Nemotron Ultra (free) via OpenRouter instead**: secret `OPENROUTER_API_KEY` = your key; variables `AI_PROVIDER` = `openrouter` and `OPENROUTER_MODEL` = `nvidia/nemotron-3-ultra-550b-a55b:free`. The same values are already in your local `.env` (only the key is empty).
2. **Provider settings** — *…Actions → Variables → New repository variable*:

   | Variable | How to write it |
   |---|---|
   | `AI_PROVIDER` | lower case: `nvidia`, `gemini`, `openrouter`, `xai` or `anthropic`; several in order: `openrouter,gemini` |
   | `NVIDIA_MODEL` | default `nvidia/nemotron-3-ultra-550b-a55b` |
   | `GEMINI_MODEL` | default `gemini-flash-latest,gemini-3.5-flash-lite` - comma list = tried in order (for Gemini: `AI_PROVIDER=gemini` + secret `GEMINI_API_KEY`) |
   | `OPENROUTER_MODEL` | e.g. `nvidia/nemotron-3-ultra-550b-a55b:free` |
   | `XAI_MODEL` | your Grok model id |
   | `AI_MODEL` | model for the first provider (shortcut) |

   Leave unset for the built-in defaults. If a run's report says a model was not found, set the matching `*_MODEL` to a current one.
3. **Workflow permissions** — *Settings → Actions → General → Workflow permissions*: choose **Read and write permissions** and tick **Allow GitHub Actions to create and approve pull requests**. Without this the workflow cannot open the pull request.
4. **Commit the new files** (once): `.github/`, `scripts/data/`, `docs/`, `data/sources.lock.json`, `src/raw/sources.json`, `src/data/meta.json`, `.gitattributes`, `.env.example`, `DEPLOYMENT.md`, `README.md`, and the changed app files. **Never commit `.env`** — it is git-ignored.

## 2b. Test the AI connection

**Actions → Test AI connection → Run workflow.** It makes one tiny request to every provider that has a secret (or just the one you choose) and shows **✅ SUCCESS** or **❌ FAILED** plus the error and a hint on the run's summary; the job is green on success and red on failure. Locally: `npm run ai:test`. Common results:

| Message | Meaning |
|---|---|
| HTTP 401 | key wrong, incomplete or expired |
| HTTP 404 / *Function not found for account* | the model is not enabled for your NVIDIA key (the test lists the models your key can see); set `NVIDIA_MODEL` to one of those |
| HTTP 502 / 503 / 504 | the provider's servers had a temporary problem (not your key); the test already retries 3 times, and the pipeline falls back to the second NVIDIA model automatically. Just run it again in a few minutes |
| HTTP 429 | free quota or rate limit reached; wait or add another provider |
| reply was not JSON | the model ignores instructions; choose another model |
| no API key found | the secret name is wrong or empty |

## 3. Every semester (the routine)

1. Rename the college's list: `List of courses Monsoon 2026-27.pdf` or `List of courses Winter 2026-27.pdf`. Only **Monsoon** and **Winter** exist; capital or small letters both work (`winter`, `WINTER`); the year is written `2026-27`. Both **must** be in the name.
2. Upload it into **`src/raw/`** and commit to `main` (GitHub web: *Add file → Upload files*).
3. GitHub → *Actions → Update course data*: wait for the green tick (a few minutes).
4. GitHub → *Pull requests*: open **"Update course data from new PDFs"**. Read the report at the top, especially **Needs a human look**. Fix anything wrong by editing `src/data/courses.json` in that branch.
5. **Merge.** Vercel redeploys; the site header now shows the new semester.

Only when they change: upload `Common Time Table.pdf` (slot grid) or `Course_of_Study.pdf` (curriculum) the same way.

## 3b. If the AI step fails — manual run

The data update still goes through without AI (the pull request says **"AI part still to do"** and the log book says **⚠️ Completed without AI**). To finish it: fix the secret/variables, then **Actions → Update course data → Run workflow**. The files whose AI step failed are retried automatically and a new pull request follows. Same locally: key in `.env`, `npm run data:update`.

## 3c. Log book

`data/UPDATE_LOG.md` records every run — ✅ completed, ⚠️ completed without AI, ❌ failed — with date, files, details and a link to the run. Open it on GitHub to see the history. Successful rows are part of each pull request; a failed run writes its row straight to `main`.

## 4. Running the pipeline on your own computer (optional)

```bash
cp .env.example .env        # Windows PowerShell: Copy-Item .env.example .env
# open .env and paste your key(s)
pip install pdfplumber
npm install
npm run data:update -- --dry-run     # try it without writing anything
npm run data:update                  # real run
npm run data:validate && npm run build
```

`npm run data:update` reads `.env` automatically. `.env` holds secrets: keep it on your machine only.

## 5. Files that hold configuration

| File | Purpose | Commit it? |
|---|---|---|
| `.env.example` | list of every variable, no secrets | **yes** |
| `.env` | your real keys for local runs | **no** (git-ignored) |
| `src/raw/sources.json` | tell the pipeline a PDF's kind/semester when the file name cannot | yes |
| `src/data/meta.json` | the semester the website shows (set by the pipeline) | yes |
| `data/sources.lock.json` | hashes of PDFs already processed (+ "AI pending" marks) | yes (the workflow updates it) |
| `data/UPDATE_LOG.md` | log book of every run | yes (the workflow updates it) |
| `.github/workflows/update-course-data.yml` | the automation | yes |

## 6. Problems

| Symptom | Fix |
|---|---|
| Workflow: *cannot tell which semester* / *academic year* | rename the PDF: Monsoon or Winter (any capitalisation) + year like `2026-27`, push again |
| Workflow cannot create a pull request | step 2.3 above (workflow permissions) |
| Report says *AI: not used* or *AI part still to do* | no/invalid key, or *use_ai* unticked; fix the secret and press **Run workflow** (retry is automatic) |
| Report: AI model not found / all providers failed | set `*_MODEL` / `AI_PROVIDER` variable; the rest of the update still applied, only curriculum placements were skipped |
| Validation failed | nothing was written; the run log lists what is wrong in the new PDF's data |
| No pull request after a push | that PDF was already processed, or the data did not change; run the workflow manually with **force** |
| Site did not change after merging | check the Vercel deployment for `main`; it must be connected to the repo |
| Wrong data went live | revert the merge on GitHub (*Revert* button on the pull request) — Vercel redeploys the previous data, and the PDF can be fixed and re-uploaded |

If a key was ever pasted into a commit, an issue or a chat: revoke it at the provider and create a new one.
