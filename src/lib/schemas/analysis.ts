import { z } from "zod";
import { RequirementKindSchema } from "./job";

/**
 * Analysis snapshot: the complete, explainable output of one scoring run.
 * Snapshots are immutable; reanalysis creates a new snapshot so that versions
 * can be compared over time.
 */

export const MatchStatusSchema = z.enum(["matched", "partial", "missing", "unclear"]);
export type MatchStatus = z.infer<typeof MatchStatusSchema>;

export const MatchTypeSchema = z.enum([
  "exact", // the requirement's term appears verbatim
  "alias", // a known alias / abbreviation appears (e.g. "K8s" for Kubernetes)
  "related", // a semantically related term appears (inferred relevance)
  "contextual", // wording/responsibility overlap without an explicit term
  "title", // role or entry title alignment
  "none",
]);
export type MatchType = z.infer<typeof MatchTypeSchema>;

export const EvidenceSchema = z.object({
  unitId: z.string(),
  sectionId: z.string(),
  sectionType: z.string(),
  sectionTitle: z.string(),
  entryTitle: z.string().nullable().default(null),
  snippet: z.string(),
});
export type Evidence = z.infer<typeof EvidenceSchema>;

export const RequirementMatchSchema = z.object({
  requirementId: z.string(),
  requirementText: z.string(),
  kind: RequirementKindSchema,
  required: z.boolean(),
  status: MatchStatusSchema,
  matchType: MatchTypeSchema,
  confidence: z.enum(["high", "medium", "low"]).default("medium"),
  evidence: EvidenceSchema.nullable().default(null),
  /** The job-description line the requirement came from. */
  jobSnippet: z.string().nullable().default(null),
  /** Terms (canonical names) that produced the match. */
  matchedTerms: z.array(z.string()).default([]),
  explanation: z.string().default(""),
});
export type RequirementMatch = z.infer<typeof RequirementMatchSchema>;

export const CategoryKeySchema = z.enum([
  "skills",
  "experience",
  "evidence",
  "education",
  "keywords",
  "structure",
]);
export type CategoryKey = z.infer<typeof CategoryKeySchema>;

export const CategoryScoreSchema = z.object({
  key: CategoryKeySchema,
  label: z.string(),
  /** Weight in the active rubric (percentage points). */
  weight: z.number(),
  /** 0-100, or null when the category could not be scored for this job. */
  score: z.number().nullable(),
  applicable: z.boolean(),
  summary: z.string(),
  metrics: z.array(z.object({ label: z.string(), value: z.string() })).default([]),
});
export type CategoryScore = z.infer<typeof CategoryScoreSchema>;

export const KeywordMatchSchema = z.object({
  term: z.string(),
  kind: z.string(),
  weight: z.number(),
  status: z.enum(["matched", "partial", "missing"]),
  resumeCount: z.number().int().default(0),
  jobCount: z.number().int().default(1),
  evidence: z.string().nullable().default(null),
  /** True when the term is repeated unusually often in the resume. */
  stuffed: z.boolean().default(false),
});
export type KeywordMatch = z.infer<typeof KeywordMatchSchema>;

export const StructureCheckSchema = z.object({
  id: z.string(),
  label: z.string(),
  category: z.enum(["contact", "sections", "entries", "readability", "impact"]),
  status: z.enum(["pass", "warn", "fail"]),
  detail: z.string(),
  /** Points contributed (0-100 scale within the structure category). */
  points: z.number(),
  maxPoints: z.number(),
});
export type StructureCheck = z.infer<typeof StructureCheckSchema>;

export const RecommendationSchema = z.object({
  id: z.string(),
  title: z.string(),
  priority: z.enum(["high", "medium", "low"]),
  effort: z.enum(["low", "medium", "high"]).default("low"),
  /** Resume section the action applies to. */
  sectionType: z.string().nullable().default(null),
  sectionId: z.string().nullable().default(null),
  /** Bullet id when the recommendation targets a specific bullet. */
  targetId: z.string().nullable().default(null),
  explanation: z.string(),
  jobRequirement: z.string().nullable().default(null),
  resumeEvidence: z.string().nullable().default(null),
  action: z.string(),
  rewrite: z
    .object({
      original: z.string(),
      proposed: z.string(),
      rationale: z.string(),
    })
    .nullable()
    .default(null),
  verificationNote: z.string().nullable().default(null),
  source: z.enum(["rule", "ai"]).default("rule"),
});
export type Recommendation = z.infer<typeof RecommendationSchema>;

export const ModelMetadataSchema = z.object({
  scoringEngine: z.string(),
  provider: z.string(),
  model: z.string(),
  promptVersion: z.string(),
  aiUsed: z.boolean().default(false),
});
export type ModelMetadata = z.infer<typeof ModelMetadataSchema>;

export const AnalysisSchema = z.object({
  id: z.string(),
  createdAt: z.string(),
  rubricVersion: z.string(),
  /** Fingerprint of (resume, job requirements, rubric) used to skip redundant runs. */
  contentHash: z.string(),
  totalScore: z.number(),
  confidence: z.enum(["high", "medium", "low"]),
  confidenceReasons: z.array(z.string()).default([]),
  categories: z.array(CategoryScoreSchema),
  requirementMatches: z.array(RequirementMatchSchema),
  keywordMatches: z.array(KeywordMatchSchema).default([]),
  structureChecks: z.array(StructureCheckSchema).default([]),
  readability: z.object({
    score: z.number(),
    issues: z.array(z.string()).default([]),
  }),
  strongSections: z.array(z.string()).default([]),
  weakSections: z.array(z.string()).default([]),
  recommendations: z.array(RecommendationSchema).default([]),
  warnings: z.array(z.string()).default([]),
  limitations: z.array(z.string()).default([]),
  modelMetadata: ModelMetadataSchema,
});
export type Analysis = z.infer<typeof AnalysisSchema>;

export const SCORE_LABEL = "Estimated Job Match";
export const SCORE_SUBTITLE = "ATS compatibility estimate";

export const CATEGORY_LABELS: Record<CategoryKey, string> = {
  skills: "Required skills & qualifications",
  experience: "Relevant experience & responsibilities",
  evidence: "Projects & demonstrated evidence",
  education: "Education & certifications",
  keywords: "Keyword & context alignment",
  structure: "Structure, readability & parsing quality",
};

export const STATUS_LABELS: Record<MatchStatus, string> = {
  matched: "Matched",
  partial: "Partially matched",
  missing: "Not shown in resume",
  unclear: "Unclear",
};
