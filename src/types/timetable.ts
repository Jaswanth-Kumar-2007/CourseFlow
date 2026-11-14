import type { Course } from "./course";

export type DayName = "Monday" | "Tuesday" | "Wednesday" | "Thursday" | "Friday";
export type ClassType = "Lecture" | "Tutorial" | "Lab";

export type Placement = {
  day: DayName;
  time: string; // column key like 08:30-09:25 or start of long slot
  span: number;
  label: string; // display time range
  slotId: string;
  occurrence?: number;
};

export type ResolvedMeeting = {
  courseCode: string;
  courseName: string;
  classType: ClassType;
  instructor: string;
  venue: string;
  rawSlot: string;
  slotId: string;
  occurrence?: number;
  placement?: Placement;
  unresolved: boolean;
  reason?: string;
};

export type CellBlock = ResolvedMeeting & { conflict: boolean };

export type GridCell = {
  key: string;
  day: DayName;
  time: string;
  covered?: boolean; // covered by a rowspan from above
  span: number;
  blocks: CellBlock[];
};

export type TimetableResult = {
  meetings: ResolvedMeeting[];
  conflicts: Conflict[];
  cells: Record<string, GridCell>;
  unresolved: ResolvedMeeting[];
  isValid: boolean;
};

export type Conflict = {
  day: DayName;
  time: string;
  label: string;
  courseCodes: string[];
  types: ClassType[];
  reason: string;
};

export type Combination = {
  courses: Course[];
  result: TimetableResult;
  signature: string;
};
