import type { Evidence, KeywordMatch, MatchStatus, MatchType, RequirementMatch } from "../schemas/analysis";
import type { DegreeLevel, JobRequirements, Requirement } from "../schemas/job";
import type { Resume } from "../schemas/resume";
import { findSkill, relatedSkills } from "../parsing/skill-matcher";
import { getSkill } from "../parsing/skills-taxonomy";
import { overlapRatio, snippetAround, wordCount } from "../parsing/terms";
import { evidenceToEvidence, fullResumeText, type EvidenceUnit } from "./evidence";

export interface ExperienceSummary {
  /** Total months of dated work experience (overlaps merged), or null when unknown. */
  months: number | null;
  years: number | null;
  datedEntries: number;
  totalEntries: number;
}

export interface EducationSummary {
  level: DegreeLevel | null;
  field: string;
  raw: string;
  pursuing: boolean;
  entryCount: number;
}

export interface MatchingContext {
  resume: Resume;
  job: JobRequirements;
  units: EvidenceUnit[];
  experience: ExperienceSummary;
  education: EducationSummary;
}

const DEGREE_ORDER: DegreeLevel[] = ["high_school", "associate", "bachelor", "master", "doctorate"];

const DEGREE_LEVELS: [DegreeLevel, RegExp][] = [
  ["doctorate", /\b(ph\.?d|doctorate|d\.?phil|doctoral)\b/i],
  ["master", /\b(master'?s?|m\.?s\.?|m\.?tech|mba|m\.?a\.?|m\.?sc|m\.?e\.?|postgraduate)\b/i],
  ["bachelor", /\b(bachelor'?s?|b\.?s\.?|b\.?a\.?|b\.?tech|b\.?e\.?|b\.?sc|b\.?com|undergraduate)\b/i],
  ["associate", /\b(associate'?s? degree|diploma)\b/i],
  ["high_school", /\b(high school|secondary school|12th|class xii)\b/i],
];

const LEVEL_LABELS: Record<DegreeLevel, string> = {
  high_school: "high school diploma",
  associate: "associate degree or diploma",
  bachelor: "bachelor's degree",
  master: "master's degree",
  doctorate: "doctorate",
  other: "degree",
};

const MONTH_INDEX: Record<string, number> = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11,
};

function parseMonthYear(value: string, isEnd: boolean): number | null {
  const text = value.trim().toLowerCase();
  if (!text) return null;
  if (/^(present|current|now|ongoing|today|till date|to date)$/.test(text)) {
    const now = new Date();
    return now.getUTCFullYear() * 12 + now.getUTCMonth();
  }
  const monthYear = text.match(/\b([a-z]{3,9})\.?\s+((?:19|20)\d{2})\b/);
  if (monthYear) {
    const month = MONTH_INDEX[monthYear[1].slice(0, 3)] ?? MONTH_INDEX[monthYear[1]];
    if (month !== undefined) return Number(monthYear[2]) * 12 + month;
  }
  const numeric = text.match(/\b(\d{1,2})[\\/.-]((?:19|20)\d{2})\b/);
  if (numeric) {
    const month = Math.min(11, Math.max(0, Number(numeric[1]) - 1));
    return Number(numeric[2]) * 12 + month;
  }
  const year = text.match(/\b((?:19|20)\d{2})\b/);
  if (year) return Number(year[1]) * 12 + (isEnd ? 11 : 0);
  return null;
}

export function summarizeExperience(resume: Resume): ExperienceSummary {
  const section = resume.sections.find((candidate) => candidate.type === "experience");
  if (!section || section.type !== "experience") {
    return { months: null, years: null, datedEntries: 0, totalEntries: 0 };
  }
  const intervals: [number, number][] = [];
  let datedEntries = 0;
  for (const entry of section.entries) {
    const start = parseMonthYear(entry.startDate, false);
    const end = entry.current ? parseMonthYear("present", true) : parseMonthYear(entry.endDate, true);
    if (start === null || end === null || end < start) continue;
    datedEntries++;
    intervals.push([start, end]);
  }
  if (!intervals.length) {
    return { months: null, years: null, datedEntries: 0, totalEntries: section.entries.length };
  }
  intervals.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const interval of intervals) {
    const last = merged[merged.length - 1];
    if (last && interval[0] <= last[1] + 1) last[1] = Math.max(last[1], interval[1]);
    else merged.push([...interval]);
  }
  const months = merged.reduce((sum, [start, end]) => sum + (end - start + 1), 0);
  return {
    months,
    years: Math.round((months / 12) * 10) / 10,
    datedEntries,
    totalEntries: section.entries.length,
  };
}

export function summarizeEducation(resume: Resume): EducationSummary {
  const section = resume.sections.find((candidate) => candidate.type === "education");
  if (!section || section.type !== "education") {
    return { level: null, field: "", raw: "", pursuing: false, entryCount: 0 };
  }
  let level: DegreeLevel | null = null;
  let field = "";
  let raw = "";
  let pursuing = false;
  for (const entry of section.entries) {
    const text = [entry.degree, entry.field, entry.institution, ...entry.bullets.map((bullet) => bullet.text)]
      .filter(Boolean)
      .join(" | ");
    let entryLevel: DegreeLevel | null = null;
    for (const [candidate, pattern] of DEGREE_LEVELS) {
      if (pattern.test(text)) {
        entryLevel = candidate;
        break;
      }
    }
    const entryPursuing = /\b(pursuing|expected|graduating|candidate for|final year|final-year|in progress|anticipated)\b/i.test(text);
    if (entryLevel && (!level || DEGREE_ORDER.indexOf(entryLevel) > DEGREE_ORDER.indexOf(level))) {
      level = entryLevel;
      raw = [entry.degree, entry.field, entry.institution].filter(Boolean).join(" — ");
      field = entry.field || entry.degree;
      pursuing = entryPursuing;
    } else if (!level && !entryLevel) {
      raw = raw || [entry.degree, entry.field, entry.institution].filter(Boolean).join(" — ");
      field = field || entry.field;
    }
  }
  return { level, field, raw, pursuing, entryCount: section.entries.length };
}

const KIND_PRIORITY: Record<EvidenceUnit["kind"], number> = {
  skill_item: 0,
  bullet: 1,
  summary: 2,
  entry_title: 3,
  education: 4,
  certification: 5,
};

function unitRank(unit: EvidenceUnit): number {
  const base = KIND_PRIORITY[unit.kind];
  const contextual = unit.sectionType === "experience" || unit.sectionType === "projects" ? 0 : 10;
  return base + contextual;
}

function findBestUnit(units: EvidenceUnit[], predicate: (unit: EvidenceUnit) => boolean): EvidenceUnit | null {
  let best: EvidenceUnit | null = null;
  for (const unit of units) {
    if (!predicate(unit)) continue;
    if (!best || unitRank(unit) < unitRank(best)) best = unit;
  }
  return best;
}

interface TermResult {
  status: MatchStatus;
  matchType: MatchType;
  evidence: EvidenceUnit | null;
  matchedTerms: string[];
  confidence: "high" | "medium" | "low";
  explanation: string;
}

function whereText(unit: EvidenceUnit): string {
  if (unit.kind === "skill_item") return "your skills section";
  if (unit.kind === "summary") return "your summary";
  if (unit.kind === "entry_title") return `the title "${unit.entryTitle ?? unit.text}"`;
  if (unit.kind === "education") return "your education section";
  if (unit.kind === "certification") return "your certifications";
  return unit.entryTitle ? `a bullet under "${unit.entryTitle}"` : `a bullet in "${unit.sectionTitle}"`;
}

function matchByTerms(requirement: Requirement, units: EvidenceUnit[]): TermResult {
  const skillNames = requirement.terms.length
    ? requirement.terms
    : requirement.text
        ? []
        : [];
  if (!skillNames.length) return contextualMatch(requirement, units);

  for (const name of skillNames) {
    const skill = getSkill(name);
    if (!skill) continue;
    const unit = findBestUnit(units, (candidate) => findSkill(candidate.text, skill, { isSkillsList: candidate.isSkillsList }) !== null);
    if (unit) {
      const hit = findSkill(unit.text, skill, { isSkillsList: unit.isSkillsList });
      const alias = hit && hit.term.toLowerCase() !== skill.name.toLowerCase();
      return {
        status: "matched",
        matchType: alias ? "alias" : "exact",
        evidence: unit,
        matchedTerms: [skill.name],
        confidence: "high",
        explanation: alias
          ? `Your resume mentions "${hit?.term}", a common way to write ${skill.name}, in ${whereText(unit)}.`
          : `Your resume mentions ${skill.name} in ${whereText(unit)}.`,
      };
    }
  }

  for (const name of skillNames) {
    const skill = getSkill(name);
    if (!skill) continue;
    for (const related of relatedSkills(skill)) {
      const unit = findBestUnit(units, (candidate) => findSkill(candidate.text, related, { isSkillsList: candidate.isSkillsList }) !== null);
      if (unit) {
        return {
          status: "partial",
          matchType: "related",
          evidence: unit,
          matchedTerms: [related.name],
          confidence: "medium",
          explanation: `Your resume shows ${related.name} in ${whereText(unit)}. That is related to ${skill.name} but is not the same skill, so this counts as inferred relevance only. Add ${skill.name} only if you have actually used it.`,
        };
      }
    }
  }

  return {
    status: "missing",
    matchType: "none",
    evidence: null,
    matchedTerms: [],
    confidence: "high",
    explanation:
      "Not shown in your resume. This does not mean you lack the skill – add it only if you can support it with real evidence.",
  };
}

function contextualMatch(requirement: Requirement, units: EvidenceUnit[]): TermResult {
  let best: EvidenceUnit | null = null;
  let bestScore = 0;
  for (const unit of units) {
    if (unit.kind === "skill_item") continue;
    const score = overlapRatio(requirement.text, unit.text);
    if (score > bestScore) {
      bestScore = score;
      best = unit;
    }
  }
  if (best && bestScore >= 0.6) {
    return {
      status: "matched",
      matchType: "contextual",
      evidence: best,
      matchedTerms: [],
      confidence: "medium",
      explanation: `The wording in ${whereText(best)} closely matches this requirement.`,
    };
  }
  if (best && bestScore >= 0.35) {
    return {
      status: "partial",
      matchType: "contextual",
      evidence: best,
      matchedTerms: [],
      confidence: "low",
      explanation: `${whereText(best)} touches on this, but does not demonstrate it explicitly.`,
    };
  }
  return {
    status: "missing",
    matchType: "none",
    evidence: null,
    matchedTerms: [],
    confidence: "medium",
    explanation:
      "Not shown in your resume. This does not mean you lack the experience – add it only if you can support it with real evidence.",
  };
}

function matchResponsibility(requirement: Requirement, units: EvidenceUnit[]): TermResult {
  const candidates = units.filter((unit) => unit.kind === "bullet" && (unit.sectionType === "experience" || unit.sectionType === "projects"));
  const pool = candidates.length ? candidates : units.filter((unit) => unit.kind === "bullet" || unit.kind === "summary");
  let best: EvidenceUnit | null = null;
  let bestScore = 0;
  let bestTerms: string[] = [];
  for (const unit of pool) {
    let score = overlapRatio(requirement.text, unit.text);
    const terms: string[] = [];
    for (const name of requirement.terms) {
      const skill = getSkill(name);
      if (skill && findSkill(unit.text, skill, { isSkillsList: unit.isSkillsList })) {
        terms.push(skill.name);
        score += 0.12;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      best = unit;
      bestTerms = terms;
    }
  }
  if (best && bestScore >= 0.55) {
    return {
      status: "matched",
      matchType: "contextual",
      evidence: best,
      matchedTerms: bestTerms,
      confidence: bestScore >= 0.75 ? "high" : "medium",
      explanation: `A bullet in ${best.entryTitle ? `"${best.entryTitle}"` : `your ${best.sectionTitle.toLowerCase()}`} demonstrates this responsibility${bestTerms.length ? ` using ${bestTerms.join(", ")}` : ""}.`,
    };
  }
  if (best && bestScore >= 0.3) {
    return {
      status: "partial",
      matchType: "contextual",
      evidence: best,
      matchedTerms: bestTerms,
      confidence: "low",
      explanation: `A bullet in ${best.entryTitle ? `"${best.entryTitle}"` : `your ${best.sectionTitle.toLowerCase()}`} is related to this responsibility but does not demonstrate it fully.`,
    };
  }
  return {
    status: "missing",
    matchType: "none",
    evidence: null,
    matchedTerms: [],
    confidence: "medium",
    explanation: "No bullet in your experience or projects clearly demonstrates this responsibility.",
  };
}

function matchExperienceRequirement(requirement: Requirement, ctx: MatchingContext): TermResult {
  const minYears = ctx.job.experience?.minYears ?? null;
  const termResult = requirement.terms.length ? matchByTerms(requirement, ctx.units) : null;
  const years = ctx.experience.years;

  const yearsNote = (() => {
    if (minYears === null) return null;
    if (years === null) return "Your resume does not include parseable dates, so years of experience could not be verified.";
    if (years >= minYears) return `Your resume shows about ${years} year${years === 1 ? "" : "s"} of dated experience (requirement: ${minYears}+).`;
    if (years >= minYears * 0.6) return `Your resume shows about ${years} year${years === 1 ? "" : "s"} of dated experience, below the ${minYears}+ requested. Internships and part-time work may still be relevant.`;
    return `Your resume shows about ${years} year${years === 1 ? "" : "s"} of dated experience; the role asks for ${minYears}+.`;
  })();

  if (termResult && termResult.status === "matched") {
    if (minYears === null || years === null) {
      return {
        ...termResult,
        status: minYears === null ? "matched" : "partial",
        explanation: `${termResult.explanation}${yearsNote ? ` ${yearsNote}` : ""}`,
      };
    }
    if (years >= minYears) return { ...termResult, explanation: `${termResult.explanation} ${yearsNote ?? ""}`.trim() };
    return { ...termResult, status: "partial", explanation: `${termResult.explanation} ${yearsNote ?? ""}`.trim() };
  }
  if (termResult && termResult.status === "partial") {
    return { ...termResult, explanation: `${termResult.explanation}${yearsNote ? ` ${yearsNote}` : ""}` };
  }
  if (termResult && termResult.status === "missing") {
    return { ...termResult, explanation: `${termResult.explanation}${yearsNote ? ` ${yearsNote}` : ""}` };
  }
  // No recognizable skill terms: judge by years only.
  if (minYears === null) {
    return {
      status: "unclear",
      matchType: "none",
      evidence: null,
      matchedTerms: [],
      confidence: "low",
      explanation: "This requirement is too general to verify from the resume. Review it manually.",
    };
  }
  if (years === null) {
    return {
      status: "unclear",
      matchType: "none",
      evidence: null,
      matchedTerms: [],
      confidence: "low",
      explanation: yearsNote ?? "Years of experience could not be verified.",
    };
  }
  const evidenceUnit = ctx.units.find((unit) => unit.kind === "entry_title" && unit.sectionType === "experience") ?? null;
  if (years >= minYears) {
    return {
      status: "matched",
      matchType: "title",
      evidence: evidenceUnit,
      matchedTerms: [],
      confidence: "medium",
      explanation: yearsNote ?? "",
    };
  }
  return {
    status: "partial",
    matchType: "title",
    evidence: evidenceUnit,
    matchedTerms: [],
    confidence: "medium",
    explanation: yearsNote ?? "",
  };
}

function matchEducationRequirement(requirement: Requirement, ctx: MatchingContext): TermResult {
  const educationUnit = ctx.units.find((unit) => unit.kind === "education") ?? null;
  if (ctx.education.entryCount === 0) {
    return {
      status: "missing",
      matchType: "none",
      evidence: null,
      matchedTerms: [],
      confidence: "high",
      explanation: "No education entry was found in your resume. Add your degree or school, with dates.",
    };
  }
  let requiredLevel: DegreeLevel | null = ctx.job.education?.level ?? null;
  if (!requiredLevel) {
    for (const [candidate, pattern] of DEGREE_LEVELS) {
      if (pattern.test(requirement.text)) {
        requiredLevel = candidate;
        break;
      }
    }
  }
  const requiredFields = ctx.job.education?.fields?.length
    ? ctx.job.education.fields
    : requirement.text
        .toLowerCase()
        .split(/[^a-z ]+/)
        .filter((token) => token.length > 4);
  const resumeLevel = ctx.education.level;

  if (!requiredLevel) {
    if (requiredFields.length && ctx.education.field) {
      const field = ctx.education.field.toLowerCase();
      const hit = requiredFields.some((candidate) => field.includes(candidate) || candidate.includes(field));
      if (hit) {
        return {
          status: "matched",
          matchType: "exact",
          evidence: educationUnit,
          matchedTerms: [ctx.education.field],
          confidence: "medium",
          explanation: `Your education (${ctx.education.raw}) matches the field mentioned in the job description.`,
        };
      }
    }
    return {
      status: "unclear",
      matchType: "none",
      evidence: educationUnit,
      matchedTerms: [],
      confidence: "low",
      explanation: "The job description does not state a specific degree level or field for this line, so it cannot be scored automatically.",
    };
  }

  if (!resumeLevel) {
    return {
      status: "unclear",
      matchType: "none",
      evidence: educationUnit,
      matchedTerms: [],
      confidence: "low",
      explanation: "Your resume lists education, but the degree level could not be recognized. Check the degree field.",
    };
  }

  const requiredIndex = DEGREE_ORDER.indexOf(requiredLevel);
  const resumeIndex = DEGREE_ORDER.indexOf(resumeLevel);
  const fieldText = `${ctx.education.field} ${ctx.education.raw}`.toLowerCase();
  const fieldMatch =
    requiredFields.length === 0 || requiredFields.some((candidate) => fieldText.includes(candidate.toLowerCase()) || candidate.toLowerCase().includes(fieldText.trim()));

  if (resumeIndex >= requiredIndex) {
    if (fieldMatch) {
      return {
        status: "matched",
        matchType: "exact",
        evidence: educationUnit,
        matchedTerms: [ctx.education.raw],
        confidence: "high",
        explanation: `Your resume shows ${ctx.education.raw || LEVEL_LABELS[resumeLevel]}, which meets the ${LEVEL_LABELS[requiredLevel]} requirement.`,
      };
    }
    return {
      status: "partial",
      matchType: "related",
      evidence: educationUnit,
      matchedTerms: [ctx.education.raw],
      confidence: "medium",
      explanation: `Your degree level meets the requirement, but the field (${ctx.education.field || "not specified"}) differs from what the job mentions (${requiredFields.join(", ")}). Highlight relevant coursework or projects if they apply.`,
    };
  }

  if (ctx.education.pursuing && resumeIndex === requiredIndex - 1) {
    return {
      status: "partial",
      matchType: "related",
      evidence: educationUnit,
      matchedTerms: [ctx.education.raw],
      confidence: "medium",
      explanation: `Your resume shows ${ctx.education.raw || LEVEL_LABELS[resumeLevel]} in progress; the role asks for a completed ${LEVEL_LABELS[requiredLevel]}. Add your expected graduation date.`,
    };
  }

  return {
    status: "missing",
    matchType: "none",
    evidence: educationUnit,
    matchedTerms: [ctx.education.raw],
    confidence: "medium",
    explanation: `Your resume shows ${ctx.education.raw || LEVEL_LABELS[resumeLevel]}; this role asks for a ${LEVEL_LABELS[requiredLevel]}. If you are enrolled, add that with an expected graduation date.`,
  };
}

const FILLER_LINE =
  /^(?:preferred|required|requirements|qualifications|responsibilities|skills|experience|education|benefits|perks|about (?:you|us|the role|the company)|what (?:you'?ll|we) (?:do|look for)|who you are|etc\.?|others?|miscellaneous|various|tbd|n\/?a|none|not applicable)\s*:?$/i;
const GENERIC_DUTIES = /^(?:other|miscellaneous|various|additional|general)\s+(?:duties|tasks|responsibilities|projects)\b/i;

/**
 * Requirements that cannot be evaluated are marked "unclear" and excluded from
 * the score rather than counted against the candidate.
 */
function unevaluatableReason(requirement: Requirement): string | null {
  const text = requirement.text.trim();
  const words = text.split(/\s+/).filter((word) => /[A-Za-z0-9]{2,}/.test(word));
  if (text.length < 8 || words.length < 2) {
    return "This line is too short to evaluate, so it is excluded from the score.";
  }
  if (FILLER_LINE.test(text) || /:\s*$/.test(text)) {
    return "This looks like a heading rather than a requirement, so it is excluded from the score.";
  }
  if (GENERIC_DUTIES.test(text)) {
    return "This line is too general to verify from a resume, so it is excluded from the score.";
  }
  const evaluableKind = requirement.kind === "skill" || requirement.kind === "qualification" || requirement.kind === "responsibility";
  if (requirement.source === "auto" && requirement.confidence === "low" && requirement.terms.length === 0 && evaluableKind) {
    return "This line reads like a description rather than a specific requirement, so it is excluded from the score. Review it manually.";
  }
  return null;
}

export function matchRequirements(ctx: MatchingContext): RequirementMatch[] {
  const matches: RequirementMatch[] = [];
  for (const requirement of ctx.job.requirements) {
    let result: TermResult;
    const unevaluatable = unevaluatableReason(requirement);
    if (unevaluatable) {
      matches.push({
        requirementId: requirement.id,
        requirementText: requirement.text,
        kind: requirement.kind,
        required: requirement.required,
        status: "unclear",
        matchType: "none",
        confidence: "low",
        evidence: null,
        jobSnippet: requirement.text,
        matchedTerms: [],
        explanation: unevaluatable,
      });
      continue;
    }
    switch (requirement.kind) {
      case "responsibility":
        result = matchResponsibility(requirement, ctx.units);
        break;
      case "experience":
        result = matchExperienceRequirement(requirement, ctx);
        break;
      case "education":
        result = matchEducationRequirement(requirement, ctx);
        break;
      case "skill":
      case "qualification":
      default:
        result = matchByTerms(requirement, ctx.units);
        break;
    }
    const evidence: Evidence | null = result.evidence ? evidenceToEvidence(result.evidence) : null;
    matches.push({
      requirementId: requirement.id,
      requirementText: requirement.text,
      kind: requirement.kind,
      required: requirement.required,
      status: result.status,
      matchType: result.matchType,
      confidence: result.confidence,
      evidence,
      jobSnippet: requirement.text,
      matchedTerms: result.matchedTerms,
      explanation: result.explanation,
    });
  }
  return matches;
}

/** Keyword-level alignment, with saturation and stuffing detection. */
export function matchKeywords(ctx: MatchingContext): KeywordMatch[] {
  const text = fullResumeText(ctx.units);
  const totalWords = Math.max(1, wordCount(text));
  const results: KeywordMatch[] = [];
  for (const keyword of ctx.job.keywords) {
    const skill = getSkill(keyword.term);
    let count = 0;
    let evidence: string | null = null;
    let relatedHit: string | null = null;
    if (skill) {
      for (const unit of ctx.units) {
        const hit = findSkill(unit.text, skill, { isSkillsList: unit.isSkillsList });
        if (hit) {
          count += hit.count;
          if (!evidence) evidence = snippetAround(unit.text, hit.term) ?? unit.text.slice(0, 160);
        }
      }
      if (count === 0) {
        for (const related of relatedSkills(skill)) {
          const unit = findBestUnit(ctx.units, (candidate) => findSkill(candidate.text, related, { isSkillsList: candidate.isSkillsList }) !== null);
          if (unit) {
            relatedHit = related.name;
            evidence = snippetAround(unit.text, related.name) ?? unit.text.slice(0, 160);
            break;
          }
        }
      }
    } else {
      for (const unit of ctx.units) {
        const hits = unit.text.split(new RegExp(`(?<![A-Za-z0-9])${keyword.term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![A-Za-z0-9])`, "gi")).length - 1;
        if (hits > 0) {
          count += hits;
          if (!evidence) evidence = snippetAround(unit.text, keyword.term) ?? unit.text.slice(0, 160);
        }
      }
    }
    const density = count / totalWords;
    const stuffed = count >= 6 || (count >= 4 && density > 0.012);
    results.push({
      term: keyword.term,
      kind: keyword.kind,
      weight: Math.round(keyword.weight * 100) / 100,
      status: count > 0 ? "matched" : relatedHit ? "partial" : "missing",
      resumeCount: count,
      jobCount: keyword.count,
      evidence,
      stuffed,
    });
  }
  return results;
}
