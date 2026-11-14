import slotConfig from "../data/timetableSlots.json";
import type { TimetableResult, DayName } from "../types/timetable";
import TimetableCell from "./TimetableCell";

const days = slotConfig.days as DayName[];
const columns = slotConfig.columns as { key: string; label: string }[];

type Props = { result: TimetableResult };

export default function TimetableGrid({ result }: Props) {
  return (
    <div className="timetable-wrap">
      <table className="timetable-grid">
        <thead>
          <tr>
            <th>Time</th>
            {days.map((d) => <th key={d}>{d}</th>)}
          </tr>
        </thead>
        <tbody>
          {columns.map((col) => (
            <tr key={col.key}>
              <th className="time-col">{col.label}</th>
              {days.map((day) => {
                const cell = result.cells[`${day}__${col.key}`];
                if (!cell) return <td key={day}>—</td>;
                if (cell.covered) return null;
                // collect unique blocks for origin cell (avoid duplicates from covered marking)
                const seen = new Set<string>();
                const blocks = cell.blocks.filter((b) => {
                  if (b.placement?.time !== col.key) return false;
                  const k = `${b.courseCode}|${b.classType}|${b.rawSlot}|${b.slotId}|${b.occurrence ?? ""}`;
                  if (seen.has(k)) return false; seen.add(k); return true;
                });
                return <TimetableCell key={day} blocks={blocks} span={cell.span} covered={cell.covered} />;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
