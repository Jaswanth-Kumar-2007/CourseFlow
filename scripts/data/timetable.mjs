// Deterministic parser for the Common Time Table grid (one table: a header, then two rows per weekday).
// Row 1 of a day: [08:30 short slot, morning long slot, afternoon long slot]; row 2: the 7 remaining short slots.
// Occurrence numbers follow the weekday order in which a slot appears (A on Mon/Wed/Fri -> A1/A2/A3).
import { norm } from "./lib.mjs";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
const LONG_START_COLUMNS = [1, 5];    // 09:30 and 14:30 columns (index into the 8 short-slot columns)
const LONG_SPAN = 3;

const colOf = (cellIndex) => Math.round((cellIndex - 1) / 3);

function gridTable(extracted) {
  for (const pg of extracted.pages) for (const t of pg.tables) {
    if (t.length >= 11 && norm(t[0][0]).toLowerCase() === "day" && DAYS.every((d) => t.some((r) => norm(r[0]) === d))) return t;
  }
  return null;
}

/** Returns { config, errors }. `existing` supplies the column definitions (times), which only change if the institute changes its clock. */
export function parseTimetable(extracted, existing) {
  const errors = [];
  const t = gridTable(extracted);
  if (!t) return { config: null, errors: ["no timetable grid found (expected a table with a 'Day' header and Monday–Friday rows)"] };
  const columns = existing.columns;
  const shortOcc = {}, longSlots = {};
  const seen = (id) => (shortOcc[id] ??= []);
  for (const day of DAYS) {
    const i = t.findIndex((r) => norm(r[0]) === day);
    const row1 = t[i], row2 = t[i + 1];
    if (!row2) { errors.push(`${day}: second row missing`); continue; }
    const cells = (row) => row.map((c, idx) => ({ id: norm(c), col: colOf(idx), idx })).filter((c, n) => n > 0 && c.id);
    const r1 = cells(row1), r2 = cells(row2);
    const first = r1.find((c) => c.col === 0);
    if (first) seen(first.id).push({ day, col: 0 }); else errors.push(`${day}: no 08:30 slot`);
    const longs = r1.filter((c) => c.col !== 0);
    if (longs.length !== 2) errors.push(`${day}: expected 2 long slots, found ${longs.length}`);
    for (const l of longs) {
      const k = LONG_START_COLUMNS.indexOf(l.col);
      if (k < 0) { errors.push(`${day}: long slot ${l.id} in unexpected column`); continue; }
      const start = columns[l.col], end = columns[l.col + LONG_SPAN - 1];
      longSlots[l.id] = { day, start: start.key, span: LONG_SPAN, label: `${start.label.split("–")[0]}–${end.label.split("–")[1]}` };
    }
    if (r2.length !== 7) errors.push(`${day}: expected 7 short slots in the second row, found ${r2.length}`);
    for (const c of r2) seen(c.id).push({ day, col: c.col });
  }
  const shortSlots = {};
  for (const id of Object.keys(shortOcc).sort()) {
    const occ = shortOcc[id];
    if (!/^[A-M]$|^X$/.test(id)) { errors.push(`unexpected short slot id "${id}"`); continue; }
    if (id === "X") { if (occ.length !== 1) errors.push(`slot X should appear once, found ${occ.length}`); }
    else if (occ.length !== 3 || new Set(occ.map((o) => o.day)).size !== 3) errors.push(`slot ${id} should appear on exactly 3 different days, found ${occ.length}`);
    shortSlots[id] = Object.fromEntries(occ.map((o, n) => [String(n + 1), { day: o.day, time: columns[o.col].key }]));
  }
  for (const id of "ABCDEFGHIJKLM") if (!shortSlots[id]) errors.push(`short slot ${id} missing`);
  const longIds = Object.keys(longSlots);
  if (longIds.length !== 10) errors.push(`expected 10 long slots, found ${longIds.length}`);
  return { config: { ...existing, shortSlots, longSlots }, errors };
}

/** Human-readable differences between two slot configs (used in the report). */
export function diffTimetable(a, b) {
  const out = [];
  for (const kind of ["shortSlots", "longSlots"]) {
    for (const id of new Set([...Object.keys(a[kind] ?? {}), ...Object.keys(b[kind] ?? {})])) {
      if (JSON.stringify(a[kind]?.[id]) !== JSON.stringify(b[kind]?.[id])) out.push(`${kind}.${id}: ${JSON.stringify(a[kind]?.[id] ?? null)} -> ${JSON.stringify(b[kind]?.[id] ?? null)}`);
    }
  }
  return out;
}
