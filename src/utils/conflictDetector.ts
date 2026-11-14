import slotConfig from "../data/timetableSlots.json";
import type { Conflict, GridCell, ResolvedMeeting, TimetableResult, DayName } from "../types/timetable";

const days = slotConfig.days as DayName[];
const columns = slotConfig.columns as { key: string; label: string }[];
const colKeys = columns.map((c) => c.key);
const colIndex = new Map(colKeys.map((k, i) => [k, i]));

function cellKey(day: string, time: string) {
  return `${day}__${time}`;
}

export function buildEmptyGrid(): Record<string, GridCell> {
  const grid: Record<string, GridCell> = {};
  for (const d of days) {
    for (const c of columns) {
      grid[cellKey(d, c.key)] = { key: cellKey(d, c.key), day: d, time: c.key, span: 1, blocks: [] };
    }
  }
  return grid;
}

function classifyConflict(blocks: ResolvedMeeting[]): string {
  const types = new Set(blocks.map((b) => b.classType));
  const hasL = types.has("Lecture"), hasT = types.has("Tutorial"), hasLab = types.has("Lab");
  const long = blocks.some((b) => b.placement && b.placement.span > 1);
  if (blocks.length > 1 && long) return "Long-slot/time overlap clash";
  if (hasL && hasT && hasLab) return "Lecture, tutorial and laboratory clash";
  if (hasL && hasT) return "Lecture and tutorial clash";
  if (hasL && hasLab) return "Lecture and laboratory clash";
  if (hasT && hasLab) return "Tutorial and laboratory clash";
  if (hasL) return "Two lectures at the same time";
  if (hasT) return "Two tutorials at the same time";
  if (hasLab) return "Two laboratories at the same time";
  return "Multiple courses use the same time slot";
}

export function analyzeMeetings(meetings: ResolvedMeeting[]): TimetableResult {
  const grid = buildEmptyGrid();
  const unresolved = meetings.filter((m) => m.unresolved || !m.placement);

  for (const m of meetings) {
    if (!m.placement) continue;
    const { day, time, span } = m.placement;
    const idx = colIndex.get(time);
    if (idx === undefined) continue;
    // mark covered cells for long slots
    for (let i = 0; i < span; i++) {
      const ck = colKeys[idx + i];
      if (!ck) continue;
      const gk = cellKey(day, ck);
      const cell = grid[gk];
      if (!cell) continue;
      if (i === 0) {
        cell.span = span;
        cell.blocks.push({ ...m, conflict: false });
      } else {
        cell.covered = true;
        // also attach block reference for conflict awareness on covered cells if needed
        cell.blocks.push({ ...m, conflict: false });
      }
    }
  }

  const conflicts: Conflict[] = [];
  // detect conflicts per actual atomic cell including covered ones
  for (const d of days) {
    for (const ck of colKeys) {
      const cell = grid[cellKey(d, ck)];
      if (!cell || cell.blocks.length < 2) continue;
      const unique = new Map<string, ResolvedMeeting>();
      for (const b of cell.blocks) unique.set(`${b.courseCode}|${b.classType}|${b.rawSlot}|${b.slotId}|${b.occurrence ?? ""}`, b);
      const blocks = Array.from(unique.values());
      if (blocks.length < 2) continue;
      // A course cannot conflict with itself (e.g. duplicate representations of
      // its own long lab slot). Conflicts are between different courses.
      const codes = Array.from(new Set(blocks.map((b) => b.courseCode)));
      if (codes.length < 2) continue;
      const reason = classifyConflict(blocks);
      const types = Array.from(new Set(blocks.map((b) => b.classType)));
      // Use the actual interval label so the same overlap reported from
      // multiple covered columns collapses into one message.
      const label = blocks[0].placement?.label ?? ck;
      conflicts.push({ day: d, time: ck, label, courseCodes: codes, types, reason });
      // set conflict true on corresponding placed blocks
      for (const b of blocks) {
        const originKey = cellKey(d, b.placement!.time);
        const origin = grid[originKey];
        if (origin) {
          origin.blocks = origin.blocks.map((x) =>
            x.courseCode === b.courseCode && x.classType === b.classType && x.rawSlot === b.rawSlot && x.slotId === b.slotId && x.occurrence === b.occurrence
              ? { ...x, conflict: true }
              : x
          );
        }
      }
    }
  }

  // dedupe conflicts by day+actual interval+courses+reason
  const seen = new Set<string>();
  const uniqConflicts = conflicts.filter((c) => {
    const k = `${c.day}|${c.label}|${[...c.courseCodes].sort().join(",")}|${c.reason}`;
    if (seen.has(k)) return false;
    seen.add(k); return true;
  });

  return {
    meetings,
    conflicts: uniqConflicts,
    cells: grid,
    unresolved,
    isValid: uniqConflicts.length === 0 && unresolved.length === 0,
  };
}
