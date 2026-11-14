import type { Conflict, ResolvedMeeting } from "../types/timetable";

type Props = {
  conflicts: Conflict[];
  unresolved: ResolvedMeeting[];
  isValid: boolean;
  hasCourses: boolean;
};

export default function ConflictWarning({ conflicts, unresolved, isValid, hasCourses }: Props) {
  if (!hasCourses) return null;
  return (
    <div className="conflict-panel">
      {!isValid && (
        <div className="alert error">
          <strong>Timetable is not valid.</strong> Resolve conflicts or missing slot mappings before treating it as valid.
        </div>
      )}
      {conflicts.length > 0 && (
        <div className="alert error">
          <h4>Conflicts detected ({conflicts.length})</h4>
          <ul>
            {conflicts.map((c, i) => (
              <li key={i}>
                <b>{c.courseCodes.join(", ")}</b> — {c.day} {c.label}: {c.reason}
              </li>
            ))}
          </ul>
        </div>
      )}
      {unresolved.length > 0 && (
        <div className="alert warn">
          <h4>Unresolved or missing slot mappings ({unresolved.length})</h4>
          <ul>
            {unresolved.map((u, i) => (
              <li key={i}>
                <b>{u.courseCode}</b> ({u.classType}) — raw: "{u.rawSlot}"{u.reason ? ` — ${u.reason}` : ""}
              </li>
            ))}
          </ul>
        </div>
      )}
      {isValid && conflicts.length === 0 && unresolved.length === 0 && (
        <div className="alert ok">No clashes detected for this selection.</div>
      )}
    </div>
  );
}
