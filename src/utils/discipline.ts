import type { Course, CurriculumPlacement } from "../types/course";

export type DisciplineOption = { value: string; label: string; members: string[] };

// Centralized normalization mapping (starting point, extended from actual data).
// CS and CSE treated as one discipline displayed as CS. DS groups confirmed aliases.
// Other distinct disciplines are preserved (not merged without evidence).
const BASE_GROUPS: Record<string, string[]> = {
  CS: ["CS", "CSE"],
  DS: ["DS", "DSAI", "CSE - DSAI", "CSE-DSAI"],
  ECE: ["ECE", "ECE (Old)", "ECE - CSP", "ECE - VLSI"],
  EE: ["EE", "EE - CI", "EE - EVT", "EE - PSPE"],
  ME: ["ME", "ME - DM", "ME - TF"],
  MA: ["MA"],
  CY: ["CY"],
  PH: ["PH"],
  CH: ["CH"],
  MT: ["MT"],
  MSME: ["MSME"],
  BSBM: ["BSBM", "BMD"],
  LA: ["LA"],
  TF: ["TF"],
  All: ["All"],
};

const memberToCanonical = new Map<string, string>();
for (const [canon, members] of Object.entries(BASE_GROUPS)) {
  for (const m of members) memberToCanonical.set(m, canon);
}

export function normalizeDiscipline(raw: string): string {
  if (!raw) return raw;
  return memberToCanonical.get(raw) ?? raw;
}

export function getCourseRawDisciplines(course: Course): string[] {
  return course.eligibility.disciplines === "NA" ? [] : course.eligibility.disciplines;
}

export function getCourseCanonicalDisciplines(course: Course): string[] {
  const raw = getCourseRawDisciplines(course);
  const out = new Set<string>();
  for (const d of raw) out.add(normalizeDiscipline(d));
  return Array.from(out);
}

export function courseMatchesCanonicalDiscipline(course: Course, canonical: string): boolean {
  if (!canonical) return true;
  const canonSet = getCourseCanonicalDisciplines(course);
  if (canonical === "All") return canonSet.includes("All");
  return canonSet.includes(canonical);
}

export function getSharedDisciplineBadges(course: Course): string[] {
  return getCourseCanonicalDisciplines(course).filter((d) => d !== "All");
}

export function isSharedCourse(course: Course): boolean {
  return getSharedDisciplineBadges(course).length > 1;
}

export function buildDisciplineOptions(courses: Course[], program: string): DisciplineOption[] {
  const byCanon = new Map<string, Set<string>>();
  for (const c of courses) {
    const programs = c.eligibility.programs === "NA" ? [] : c.eligibility.programs;
    if (program && !programs.includes(program)) continue;
    for (const raw of getCourseRawDisciplines(c)) {
      const canon = normalizeDiscipline(raw);
      if (!byCanon.has(canon)) byCanon.set(canon, new Set());
      byCanon.get(canon)!.add(raw);
    }
  }
  const opts: DisciplineOption[] = [];
  for (const [canon, membersSet] of byCanon.entries()) {
    const members = Array.from(membersSet).sort();
    opts.push({ value: canon, label: canon, members });
  }
  opts.sort((a, b) => a.label.localeCompare(b.label));
  return opts;
}

function placementsArray(course: Course): CurriculumPlacement[] {
  return course.curriculum_placements === "NA" ? [] : course.curriculum_placements;
}

function placementProgramMatches(p: CurriculumPlacement, program: string): boolean {
  if (!p.program || p.program === "NA") return true;
  return p.program === program;
}

function placementDisciplineMatches(p: CurriculumPlacement, canonicalDiscipline: string): boolean {
  if (!canonicalDiscipline) return true;
  const canon = normalizeDiscipline(p.discipline);
  return canon === canonicalDiscipline || p.discipline === canonicalDiscipline || canonicalDiscipline === "All";
}

export function courseHasAnySemesterPlacement(course: Course): boolean {
  return placementsArray(course).length > 0;
}

export function courseHasMatchingContextPlacement(course: Course, program: string, canonicalDiscipline: string): boolean {
  const ps = placementsArray(course);
  if (ps.length === 0) return false;
  return ps.some((p) => placementProgramMatches(p, program) && placementDisciplineMatches(p, canonicalDiscipline));
}

export function courseHasUnassignedSemesterForContext(course: Course, program: string, canonicalDiscipline: string): boolean {
  const ps = placementsArray(course);
  return ps.some(
    (p) => placementProgramMatches(p, program) && placementDisciplineMatches(p, canonicalDiscipline) && p.recommended_semester === "NA"
  );
}

export function placementMatches(course: Course, program: string, canonicalDiscipline: string, semester: string): boolean {
  const ps = placementsArray(course);
  if (ps.length === 0) return false;
  if (semester === "UNASSIGNED") {
    return courseHasUnassignedSemesterForContext(course, program, canonicalDiscipline);
  }
  return ps.some((p) => {
    if (!placementProgramMatches(p, program)) return false;
    if (!placementDisciplineMatches(p, canonicalDiscipline)) return false;
    return String(p.recommended_semester) === semester;
  });
}
