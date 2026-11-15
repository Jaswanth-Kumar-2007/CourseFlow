export type NA = "NA";

export type Maybe<T> = T | NA;

export interface CrossListedCode {
  code: string;
  credits: {
    min: number;
    max: number;
  };
  for_program: string | NA;
}

export interface LTP {
  raw: string;
  lecture: Maybe<number>;
  tutorial: Maybe<number>;
  practical: Maybe<number>;
}

export interface Credits {
  min: Maybe<number>;
  max: Maybe<number>;
}

export interface Eligibility {
  programs: Maybe<string[]>;
  disciplines: Maybe<string[]>;
}

export interface CurriculumPlacement {
  program: string;
  discipline: string;
  category: string | NA;
  recommended_semester: Maybe<number>;
  mandatory: Maybe<boolean>;
}

export type SlotKind = "short" | "long";

export interface SlotToken {
  id: string;
  occurrences: Maybe<number[]>;
  kind?: SlotKind;
}

export interface SlotInfo {
  raw: string;
  slots: Maybe<SlotToken[]>;
  venues: Maybe<string[]>;
}

export interface OfferingTerm {
  academic_year: Maybe<string>;
  semester_type: Maybe<string>;
}

export interface Offering {
  term: OfferingTerm;
  status: Maybe<string>;
  lecture_slot: Maybe<SlotInfo>;
  tutorial_slot: Maybe<SlotInfo>;
  lab_slot: Maybe<SlotInfo>;
  instructors: Maybe<string[]>;
}

export interface PrerequisiteExpression {
  course_code?: string;
  text?: string;
  course_codes?: string[];
  all_of?: PrerequisiteExpression[];
  any_of?: PrerequisiteExpression[];
}

export interface Prerequisites {
  raw: string;
  expression: Maybe<PrerequisiteExpression>;
}

export interface OverlapItem {
  course_code?: string;
  percentage?: number;
  percentage_raw?: string;
  raw?: string;
}

export interface SyllabusModule {
  title: string;
  topics: string[];
}

export interface Syllabus {
  raw: string;
  modules: Maybe<SyllabusModule[]>;
}

export interface Provenance {
  sources: string[];
}

export interface Course {
  id: number;
  course_code: string;
  cross_listed_codes: CrossListedCode[];
  course_name: string;
  level: Maybe<number>;
  nature: Maybe<string>;
  delivery_mode: Maybe<string>;
  ltp: LTP;
  credits: Credits;
  eligibility: Eligibility;
  curriculum_placements: Maybe<CurriculumPlacement[]>;
  offerings: Maybe<Offering[]>;
  prerequisites: Prerequisites;
  overlaps: Maybe<OverlapItem[]>;
  syllabus: Syllabus;
  provenance: Provenance;
}

export interface TimetableSlotConfig {
  days: string[];
  columns: { key: string; label: string; kind: string }[];
  shortSlots: Record<string, Record<string, { day: string; time: string }>>;
  longSlots: Record<string, { day: string; start: string; span: number; label: string }>;
  notes?: string;
}