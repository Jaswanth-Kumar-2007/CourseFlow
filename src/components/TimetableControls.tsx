type Props = {
  onClear: () => void;
  onPrev: () => void;
  onNext: () => void;
  onPrint: () => void;
  onDownload: () => void;
  index: number;
  total: number;
  selectedCount: number;
  credits: number;
  lectureHours: number;
  tutorialHours: number;
  labHours: number;
  onOpenSidebar?: () => void;
};

export default function TimetableControls(p: Props) {
  return (
    <section className="panel controls-panel compact-controls">
      <div className="controls-row">
        {p.onOpenSidebar && <button className="secondary mobile-only" onClick={p.onOpenSidebar}>☰ Courses</button>}
        <button className="secondary" onClick={p.onClear} disabled={p.selectedCount === 0}>Clear selection</button>
        <button className="secondary" onClick={p.onPrint}>Print</button>
        <button className="secondary" onClick={p.onDownload}>Download PDF</button>
      </div>
      <div className="stats-row">
        <span><b>Selected:</b> {p.selectedCount}</span>
        <span><b>Credits:</b> {p.credits}</span>
        <span><b>Lecture hrs:</b> {p.lectureHours}</span>
        <span><b>Tutorial hrs:</b> {p.tutorialHours}</span>
        <span><b>Lab hrs:</b> {p.labHours}</span>
      </div>
      {p.total > 1 && (
        <div className="nav-row">
          <button className="secondary" onClick={p.onPrev} disabled={p.index <= 0}>Previous</button>
          <span className="muted">{`Combination ${p.index + 1} of ${p.total}`}</span>
          <button className="secondary" onClick={p.onNext} disabled={p.index >= p.total - 1}>Next</button>
        </div>
      )}
    </section>
  );
}
