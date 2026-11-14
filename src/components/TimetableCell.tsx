import type { CellBlock } from "../types/timetable";

type Props = {
  blocks: CellBlock[];
  span?: number;
  covered?: boolean;
};

export default function TimetableCell({ blocks, span = 1, covered }: Props) {
  if (covered) return null;
  const hasConflict = blocks.some((b) => b.conflict);
  return (
    <td rowSpan={span > 1 ? span : undefined} className={`tt-cell ${hasConflict ? "conflict" : ""} ${blocks.length ? "filled" : ""}`}>
      {blocks.length === 0 ? <span className="empty">—</span> : (
        <div className="cell-blocks">
          {blocks.map((b, i) => (
            <div key={i} className={`class-block type-${b.classType.toLowerCase()} ${b.conflict ? "block-conflict" : ""}`}>
              <div className="block-head"><strong>{b.courseCode}</strong> <span className="pill">{b.classType}</span></div>
              <div className="block-name">{b.courseName}</div>
              <div className="block-meta">{b.instructor !== "NA" ? b.instructor : "Instructor: NA"}</div>
              <div className="block-meta">{b.venue !== "NA" ? b.venue : "Venue: NA"}{b.rawSlot ? ` · ${b.rawSlot}` : ""}</div>
            </div>
          ))}
        </div>
      )}
    </td>
  );
}
