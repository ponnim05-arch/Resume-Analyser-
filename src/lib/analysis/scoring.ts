import type { CategoryScore, KeywordMatch, MatchStatus, RequirementMatch } from "../schemas/analysis";
import type { JobRequirements } from "../schemas/job";
import { findSkill } from "../parsing/skill-matcher";
import { getSkill } from "../parsing/skills-taxonomy";
import { hasMetric, startsWithActionVerb } from "../parsing/terms";
import type { EvidenceUnit } from "./evidence";
import type { ActiveRubric } from "./rubric";
import type { StructureAnalysis } from "./structure";

/**
 * Deterministic scoring engine.
 *
 * Rules (see README "Scoring methodology"):
 *  - a category is scored only when the job description provides evidence to score it;
 *  - "unclear" requirements are excluded from the denominator, never counted as failures;
 *  - the same snippet is never credited twice (see evidence category);
 *  - repeated keywords have diminishing returns and are discounted when stuffed.
 */

export interface ScoringInput {
  job: JobRequirements;
  units: EvidenceUnit[];
  matches: RequirementMatch[];
  keywords: KeywordMatch[];
  structure: StructureAnalysis;
  rubric: ActiveRubric;
}

const STATUS_CREDIT: Record<MatchStatus, number> = {
  matched: 1,
  partial: 0.5,
  missing: 0,
  unclear: 0,
};

function weightOf(match: RequirementMatch): number {
  return match.required ? 1 : 0.5;
}

function isScorable(match: RequirementMatch): boolean {
  return match.status !== "unclear";
}

function weightedCoverage(matches: RequirementMatch[]): { score: number; scorable: number; matched: number; partial: number; missing: number } {
  let total = 0;
  let earned = 0;
  let matched = 0;
  let partial = 0;
  let missing = 0;
  let scorable = 0;
  for (const match of matches) {
    if (!isScorable(match)) continue;
    scorable++;
    const weight = weightOf(match);
    total += weight;
    earned += weight * STATUS_CREDIT[match.status];
    if (match.status === "matched") matched++;
    else if (match.status === "partial") partial++;
    else missing++;
  }
  return { score: total > 0 ? (earned / total) * 100 : 0, scorable, matched, partial, missing };
}

function requiredCounts(matches: RequirementMatch[]): { matched: number; total: number } {
  const required = matches.filter((match) => match.required && isScorable(match));
  return { matched: required.filter((match) => match.status === "matched").length, total: required.length };
}

function pct(value: number): string {
  return `${Math.round(value)}%`;
}

function category(
  rubric: ActiveRubric,
  key: CategoryScore["key"],
  score: number | null,
  summary: string,
  metrics: { label: string; value: string }[],
): CategoryScore {
  const definition = rubric.categories.find((item) => item.key === key);
  return {
    key,
    label: definition?.label ?? key,
    weight: definition?.weight ?? 0,
    score: score === null ? null : Math.round(score),
    applicable: score !== null,
    summary,
    metrics,
  };
}

function scoreSkills(input: ScoringInput): CategoryScore {
  const matches = input.matches.filter((match) => match.kind === "skill" || match.kind === "qualification");
  const coverage = weightedCoverage(matches);
  if (coverage.scorable === 0) {
    return category(
      input.rubric,
      "skills",
      null,
      "The job description does not list skills or qualifications that can be scored. This category is not counted.",
      [],
    );
  }
  const required = requiredCounts(matches);
  const preferred = matches.filter((match) => !match.required && isScorable(match));
  const preferredMatched = preferred.filter((match) => match.status === "matched").length;
  return category(
    input.rubric,
    "skills",
    coverage.score,
    `${required.matched} of ${required.total} required skills and qualifications are evidenced in your resume` +
      (preferred.length ? `, plus ${preferredMatched} of ${preferred.length} preferred ones.` : ".") +
      (coverage.partial ? ` ${coverage.partial} are only partially matched (related terms, not explicit).` : "") +
      (coverage.missing ? ` ${coverage.missing} are not shown.` : ""),
    [
      { label: "Required matched", value: `${required.matched}/${required.total}` },
      { label: "Preferred matched", value: `${preferredMatched}/${preferred.length}` },
      { label: "Partially matched", value: String(coverage.partial) },
      { label: "Not shown", value: String(coverage.missing) },
    ],
  );
}

function scoreExperience(input: ScoringInput): CategoryScore {
  const matches = input.matches.filter((match) => match.kind === "responsibility" || match.kind === "experience");
  const coverage = weightedCoverage(matches);
  if (coverage.scorable === 0) {
    return category(
      input.rubric,
      "experience",
      null,
      "No responsibilities or experience requirements could be extracted from the job description. This category is not counted.",
      [],
    );
  }
  const responsibilities = matches.filter((match) => match.kind === "responsibility" && isScorable(match));
  const responsibilityCoverage = weightedCoverage(responsibilities);
  const experienceLines = matches.filter((match) => match.kind === "experience" && isScorable(match));
  const experienceCoverage = weightedCoverage(experienceLines);

  let score = coverage.score;
  if (responsibilityCoverage.scorable > 0 && experienceCoverage.scorable > 0) {
    score = responsibilityCoverage.score * 0.8 + experienceCoverage.score * 0.2;
  }

  const years = input.job.experience;
  const metrics = [
    { label: "Responsibilities demonstrated", value: `${responsibilityCoverage.matched}/${responsibilityCoverage.scorable}` },
    { label: "Partially demonstrated", value: String(responsibilityCoverage.partial) },
  ];
  if (years?.minYears) {
    metrics.push({ label: "Experience requested", value: `${years.minYears}+ years` });
  }
  return category(
    input.rubric,
    "experience",
    score,
    `${responsibilityCoverage.matched} of ${responsibilityCoverage.scorable} responsibilities are demonstrated in your experience or project bullets` +
      (responsibilityCoverage.partial ? `, ${responsibilityCoverage.partial} partially.` : ".") +
      (experienceLines.length ? " Years of experience are checked against the job's minimum." : ""),
    metrics,
  );
}

function scoreEvidence(input: ScoringInput): CategoryScore {
  const bulletUnits = input.units.filter(
    (unit) => unit.kind === "bullet" && (unit.sectionType === "experience" || unit.sectionType === "projects"),
  );
  const quality =
    bulletUnits.length > 0
      ? bulletUnits.reduce((sum, unit) => sum + (startsWithActionVerb(unit.text) ? 0.5 : 0) + (hasMetric(unit.text) ? 0.5 : 0), 0) /
        bulletUnits.length
      : 0;

  const skillMatches = input.matches.filter(
    (match) => (match.kind === "skill" || match.kind === "qualification") && isScorable(match),
  );
  const withTerms = skillMatches.filter((match) => {
    const requirement = input.job.requirements.find((candidate) => candidate.id === match.requirementId);
    return (requirement?.terms.length ?? 0) > 0;
  });

  if (withTerms.length === 0) {
    if (bulletUnits.length === 0) {
      return category(
        input.rubric,
        "evidence",
        null,
        "There are no skill requirements or experience/project bullets to evaluate. This category is not counted.",
        [],
      );
    }
    return category(
      input.rubric,
      "evidence",
      quality * 100,
      "No specific skills could be extracted from the job description, so this category reflects bullet quality only.",
      [{ label: "Bullet quality", value: pct(quality * 100) }],
    );
  }

  let demonstrated = 0;
  let listedOnly = 0;
  let credit = 0;
  for (const match of withTerms) {
    const requirement = input.job.requirements.find((candidate) => candidate.id === match.requirementId);
    const terms = requirement?.terms ?? [];
    const primaryUnitId = match.evidence?.unitId ?? null;
    let isDemonstrated = false;
    for (const term of terms) {
      const skill = getSkill(term);
      if (!skill) continue;
      for (const unit of bulletUnits) {
        if (unit.id === primaryUnitId) continue; // already credited as primary evidence
        if (findSkill(unit.text, skill, { isSkillsList: false })) {
          isDemonstrated = true;
          break;
        }
      }
      if (isDemonstrated) break;
    }
    if (isDemonstrated) {
      demonstrated++;
      credit += 1;
    } else if (match.status === "matched") {
      listedOnly++;
      credit += 0.35;
    }
  }

  const coverage = credit / withTerms.length;
  const score = (coverage * 0.75 + quality * 0.25) * 100;
  return category(
    input.rubric,
    "evidence",
    score,
    `${demonstrated} of ${withTerms.length} skills are demonstrated in an experience or project bullet` +
      (listedOnly ? `; ${listedOnly} are listed but not shown in action.` : ".") +
      " Bullets that start with an action verb and include a concrete result score higher.",
    [
      { label: "Demonstrated in a bullet", value: `${demonstrated}/${withTerms.length}` },
      { label: "Listed only", value: String(listedOnly) },
      { label: "Bullet quality", value: pct(quality * 100) },
    ],
  );
}

function scoreEducation(input: ScoringInput): CategoryScore {
  const matches = input.matches.filter((match) => match.kind === "education");
  const coverage = weightedCoverage(matches);
  if (coverage.scorable === 0) {
    return category(
      input.rubric,
      "education",
      null,
      "The job description does not state an education requirement. This category is not counted.",
      [],
    );
  }
  return category(
    input.rubric,
    "education",
    coverage.score,
    coverage.missing
      ? `Your resume does not fully meet the stated education requirement (${coverage.missing} requirement${coverage.missing > 1 ? "s" : ""} not shown).`
      : coverage.partial
        ? "Your education meets the level required, with a partial match on field of study."
        : "Your education meets the stated requirement.",
    [
      { label: "Requirements met", value: `${coverage.matched}/${coverage.scorable}` },
      { label: "Partial", value: String(coverage.partial) },
    ],
  );
}

function scoreKeywords(input: ScoringInput): CategoryScore {
  const keywords = input.keywords;
  if (keywords.length < 3) {
    return category(
      input.rubric,
      "keywords",
      null,
      "Too few recognizable keywords were found in the job description to score this category.",
      [],
    );
  }
  let total = 0;
  let earned = 0;
  let matched = 0;
  let stuffed = 0;
  for (const keyword of keywords) {
    let credit = 0;
    if (keyword.status === "matched") {
      credit = keyword.resumeCount <= 1 ? 0.85 : keyword.resumeCount === 2 ? 0.95 : 1;
      if (keyword.stuffed) {
        credit *= 0.6;
        stuffed++;
      }
      matched++;
    } else if (keyword.status === "partial") {
      credit = 0.4;
    }
    total += keyword.weight;
    earned += keyword.weight * credit;
  }
  const score = total > 0 ? (earned / total) * 100 : 0;
  return category(
    input.rubric,
    "keywords",
    score,
    `${matched} of ${keywords.length} job-description terms appear in your resume.` +
      (stuffed ? ` ${stuffed} term${stuffed > 1 ? "s are" : " is"} repeated unusually often and discounted.` : ""),
    [
      { label: "Terms present", value: `${matched}/${keywords.length}` },
      { label: "Missing", value: String(keywords.filter((keyword) => keyword.status === "missing").length) },
      { label: "Discounted for repetition", value: String(stuffed) },
    ],
  );
}

function scoreStructure(input: ScoringInput): CategoryScore {
  const { structure } = input;
  const failing = structure.checks.filter((item) => item.status === "fail");
  const warning = structure.checks.filter((item) => item.status === "warn");
  return category(
    input.rubric,
    "structure",
    structure.score,
    failing.length || warning.length
      ? `${failing.length} structure check${failing.length === 1 ? "" : "s"} failed and ${warning.length} need${warning.length === 1 ? "s" : ""} attention.`
      : "All structure and readability checks passed.",
    [
      { label: "Checks passed", value: `${structure.checks.filter((item) => item.status === "pass").length}/${structure.checks.length}` },
      { label: "Readability", value: `${structure.readability.score}/100` },
    ],
  );
}

export function scoreCategories(input: ScoringInput): CategoryScore[] {
  return [
    scoreSkills(input),
    scoreExperience(input),
    scoreEvidence(input),
    scoreEducation(input),
    scoreKeywords(input),
    scoreStructure(input),
  ];
}

/** Weighted total over applicable categories (weights are re-normalized). */
export function computeTotalScore(categories: CategoryScore[]): number {
  let totalWeight = 0;
  let earned = 0;
  for (const category of categories) {
    if (!category.applicable || category.score === null || category.weight <= 0) continue;
    totalWeight += category.weight;
    earned += category.weight * category.score;
  }
  if (totalWeight <= 0) return 0;
  return Math.round(earned / totalWeight);
}

export function scoreBand(score: number): { label: string; description: string } {
  if (score >= 80) return { label: "Strong match", description: "Your resume shows evidence for most of what this job asks for." };
  if (score >= 65) return { label: "Good foundation", description: "Your resume covers much of the role, with a few clear gaps to address." };
  if (score >= 45) return { label: "Partial match", description: "Your resume shows some relevant evidence, but several requirements are missing or unclear." };
  return { label: "Low match", description: "Your resume currently shows limited evidence for this role. Focus on the high-priority recommendations." };
}
