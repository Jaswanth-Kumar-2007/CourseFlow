// Log book: data/UPDATE_LOG.md gets one table row per pipeline run (completed, completed without AI, or failed).
// CLI (used by the workflow when a later step fails):  node scripts/data/log.mjs failed "what went wrong"
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { PATHS } from "./lib.mjs";

export const STATUS = {
  completed: "✅ Completed",
  noai: "⚠️ Completed without AI (retry)",
  failed: "❌ Failed",
};
const HEADER = `# Update log book

One row is added every time the course-data pipeline runs (automatically by GitHub Actions, or by hand with \`npm run data:update\`).
**✅ Completed** = data updated. **⚠️ Completed without AI** = data updated, but the AI part (curriculum placements / unreadable rows) did not run or failed: fix the key, then *Actions → Update course data → Run workflow* retries it. **❌ Failed** = nothing was changed; the details say why.

| Date (UTC) | Result | Run by | Files | Details |
|---|---|---|---|---|
`;
const cell = (v) => String(v ?? "-").replace(/\s*\n\s*/g, " ").replace(/\|/g, "/").slice(0, 600) || "-";

export function runLink(env = process.env) {
  return env.GITHUB_RUN_ID && env.GITHUB_REPOSITORY ? `${env.GITHUB_SERVER_URL ?? "https://github.com"}/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}` : null;
}

/** Appends one row. `file` defaults to data/UPDATE_LOG.md; creates it (with the explanation) when missing. */
export function appendLog({ status, files = [], details = "", file = PATHS.log, now = new Date(), env = process.env }) {
  if (!file) return;
  if (!STATUS[status]) throw new Error(`unknown log status ${status}`);
  if (!existsSync(file)) { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, HEADER); }
  const by = env.GITHUB_ACTIONS ? `GitHub Actions (${env.GITHUB_EVENT_NAME ?? "run"})` : "manual (local)";
  const link = runLink(env);
  const row = `| ${now.toISOString().slice(0, 16).replace("T", " ")} | ${STATUS[status]} | ${cell(by)} | ${cell(files.join(", "))} | ${cell(details + (link ? ` [run](${link})` : ""))} |\n`;
  appendFileSync(file, row);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [status = "failed", ...rest] = process.argv.slice(2);
  appendLog({ status, details: rest.join(" ") || "workflow step failed" });
  console.log("log entry written to", PATHS.log);
}
