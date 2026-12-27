# Update log book

One row is added every time the course-data pipeline runs (automatically by GitHub Actions, or by hand with `npm run data:update`).
**✅ Completed** = data updated. **⚠️ Completed without AI** = data updated, but the AI part (curriculum placements / unreadable rows) did not run or failed: fix the key, then *Actions → Update course data → Run workflow* retries it. **❌ Failed** = nothing was changed; the details say why.

| Date (UTC) | Result | Run by | Files | Details |
|---|---|---|---|---|
