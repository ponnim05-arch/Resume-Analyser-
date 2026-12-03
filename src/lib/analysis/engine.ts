import { hashString, stableStringify, uid } from "../utils";
import type { Analysis, ModelMetadata } from "../schemas/analysis";
import type { JobRequirements, Requirement } from "../schemas/job";
import type { Resume } from "../schemas/resume";
import { resumeWordCount } from "../resume/operations";
import { wordCount } from "../parsing/terms";
import { buildEvidenceUnits, fullResumeText } from "./evidence";
import { matchKeywords, matchRequirements, summarizeEducation, summarizeExperience } from "./matching";
import { buildRecommendations } from "./recommendations";
import { getActiveRubric } from "./rubric";
import { computeTotalScore, scoreCategories, scoreBand } from "./scoring";
import { analyzeStructure } from "./structure";

export const SCORING_ENGINE = "deterministic-v1";
export const PROMPT_VERSION = "1.0.0";

export interface AnalyzeOptions {
  /** Extraction status of the original upload (affects confidence, not the score). */
  extractionStatus?: string | null;
  extractionWarnings?: string[];
  /** Overrides the model metadata (e.g. when an LLM enriched the explanations). */
  modelMetadata?: Partial<ModelMetadata>;
}

function withSyntheticRequirements(job: JobRequirements): JobRequirements {
  const requirements: Requirement[] = [...job.requirements];
  if (job.experience?.minYears && !requirements.some((requirement) => requirement.kind === "experience")) {
    requirements.push({
      id: "auto-experience",
      text: `${job.experience.minYears}+ years of relevant experience`,
      kind: "experience",
      required: true,
      terms: [],
      source: "auto",
      confidence: "medium",
    });
  }
  if (job.education?.level && !requirements.some((requirement) => requirement.kind === "education")) {
    requirements.push({
      id: "auto-education",
      text: job.education.raw || `Education: ${job.education.level.replace("_", " ")}`,
      kind: "education",
      required: job.education.required,
      terms: [],
      source: "auto",
      confidence: "medium",
    });
  }
  return { ...job, requirements };
}

/** Fingerprint used to skip redundant analyses (FR-10). */
export function computeAnalysisHash(resume: Resume, job: JobRequirements, rubricVersion: string): string {
  return hashString(
    stableStringify({
      resume,
      job: {
        requirements: job.requirements.map((requirement) => ({
          text: requirement.text,
          kind: requirement.kind,
          required: requirement.required,
          terms: requirement.terms,
        })),
        experience: job.experience,
        education: job.education,
        keywords: job.keywords,
      },
      rubricVersion,
    }),
  );
}

function sectionInsights(resume: Resume, analysis: { matches: { evidence: { sectionId: string } | null }[]; structure: ReturnType<typeof analyzeStructure> }) {
  const strong: string[] = [];
  const weak: string[] = [];
  for (const section of resume.sections) {
    const matched = analysis.matches.filter((match) => match.evidence?.sectionId === section.id).length;
    const label = section.title;
    if (matched >= 2 || (matched >= 1 && analysis.structure.bulletStats.withActionVerb > 0 && section.type !== "skills")) {
      strong.push(label);
    } else if (matched === 0 && (section.type === "experience" || section.type === "projects")) {
      weak.push(label);
    }
  }
  const hasExperience = resume.sections.some((section) => section.type === "experience");
  const hasProjects = resume.sections.some((section) => section.type === "projects");
  if (!hasExperience && !hasProjects) weak.push("Experience or Projects (not present)");
  if (!resume.sections.some((section) => section.type === "skills")) weak.push("Skills (not present)");
  return { strong: [...new Set(strong)].slice(0, 6), weak: [...new Set(weak)].slice(0, 6) };
}

/** Run the deterministic analysis. Pure and synchronous. */
export function analyzeResume(resume: Resume, job: JobRequirements, options: AnalyzeOptions = {}): Analysis {
  const rubric = getActiveRubric();
  const jobWithSynthetic = withSyntheticRequirements(job);
  const units = buildEvidenceUnits(resume);
  const experience = summarizeExperience(resume);
  const education = summarizeEducation(resume);
  const ctx = { resume, job: jobWithSynthetic, units, experience, education };

  const matches = matchRequirements(ctx);
  const keywords = matchKeywords(ctx);
  const structure = analyzeStructure(resume);
  const categories = scoreCategories({ job: jobWithSynthetic, units, matches, keywords, structure, rubric });
  const totalScore = computeTotalScore(categories);
  const recommendations = buildRecommendations({ resume, job: jobWithSynthetic, units, matches, keywords, structure, categories });
  const insights = sectionInsights(resume, { matches, structure });

  // Confidence: how much the inputs can be trusted, never the candidate's ability.
  const confidenceReasons: string[] = [];
  let confidence: Analysis["confidence"] = "high";
  const downgrade = (level: Analysis["confidence"], reason: string) => {
    const order = { high: 2, medium: 1, low: 0 };
    if (order[level] < order[confidence]) confidence = level;
    confidenceReasons.push(reason);
  };
  if (options.extractionStatus === "needs_ocr") {
    downgrade("low", "The uploaded resume could not be read as text, so the analysis is based on limited content.");
  } else if (options.extractionStatus === "partial" || (options.extractionWarnings?.length ?? 0) > 0) {
    downgrade("medium", "Resume extraction was partial. Some content may be missing or misread.");
  }
  if (job.quality.warnings.length > 0) {
    downgrade(job.quality.charCount < 300 ? "low" : "medium", job.quality.warnings[0]);
  }
  const scorable = matches.filter((match) => match.status !== "unclear").length;
  if (scorable < 5) {
    downgrade("medium", "Few requirements could be extracted from the job description.");
  }
  const words = resumeWordCount(resume);
  if (words < 80) {
    downgrade("low", "The resume contains very little text, so most criteria cannot be evaluated.");
  } else if (words < 160) {
    downgrade("medium", "The resume is short; adding detail would make the estimate more reliable.");
  }
  if (units.length === 0) {
    downgrade("low", "No resume content was available to analyze.");
  }

  const warnings = [...(options.extractionWarnings ?? []), ...job.quality.warnings];
  for (const keyword of keywords.filter((item) => item.stuffed)) {
    warnings.push(`“${keyword.term}” is repeated ${keyword.resumeCount} times. Repetition is discounted and may reduce clarity.`);
  }
  if (structure.readability.issues.length > 0) {
    warnings.push(...structure.readability.issues);
  }

  const limitations = [
    "This score is a product estimate based on the transparent criteria shown here. It is not produced by any employer's applicant tracking system and does not guarantee an interview.",
    "A skill or keyword match shows that the term appears in your resume. It is not proof of competence.",
    `Requirements marked “unclear” are excluded from the score (${matches.filter((match) => match.status === "unclear").length} of ${matches.length}).`,
    "The weighting is a product heuristic that will be calibrated through testing; it is not an industry-standard formula.",
  ];
  if (options.extractionStatus === "partial" || options.extractionStatus === "needs_ocr") {
    limitations.push("Text extraction may be incomplete. Verify the extracted content in the editor before relying on the score.");
  }

  const band = scoreBand(totalScore);
  const modelMetadata: ModelMetadata = {
    scoringEngine: SCORING_ENGINE,
    provider: "heuristic",
    model: "rule-based",
    promptVersion: PROMPT_VERSION,
    aiUsed: false,
    ...options.modelMetadata,
  };

  return {
    id: uid(),
    createdAt: new Date().toISOString(),
    rubricVersion: rubric.version,
    contentHash: computeAnalysisHash(resume, job, rubric.version),
    totalScore,
    confidence,
    confidenceReasons,
    categories,
    requirementMatches: matches,
    keywordMatches: keywords,
    structureChecks: structure.checks,
    readability: structure.readability,
    strongSections: insights.strong,
    weakSections: insights.weak,
    recommendations,
    warnings: [...new Set(warnings)].slice(0, 12),
    limitations,
    modelMetadata,
  };
}

export function analysisWordCount(resume: Resume): number {
  return wordCount(fullResumeText(buildEvidenceUnits(resume)));
}

export { scoreBand };
