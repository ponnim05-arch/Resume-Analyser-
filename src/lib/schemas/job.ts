import { z } from "zod";

/** Structured job description produced by the JD parser (and editable by the user). */

export const RequirementKindSchema = z.enum([
  "skill",
  "qualification",
  "responsibility",
  "experience",
  "education",
]);
export type RequirementKind = z.infer<typeof RequirementKindSchema>;

export const RequirementSchema = z.object({
  id: z.string(),
  text: z.string(),
  kind: RequirementKindSchema,
  /** true = required, false = preferred / nice-to-have. */
  required: z.boolean().default(true),
  /** Canonical skill names or key phrases detected in the requirement. */
  terms: z.array(z.string()).default([]),
  source: z.enum(["auto", "user"]).default("auto"),
  /** Parser confidence; low-confidence rows are flagged for user review. */
  confidence: z.enum(["high", "medium", "low"]).default("medium"),
});
export type Requirement = z.infer<typeof RequirementSchema>;

export const DegreeLevelSchema = z.enum([
  "high_school",
  "associate",
  "bachelor",
  "master",
  "doctorate",
  "other",
]);
export type DegreeLevel = z.infer<typeof DegreeLevelSchema>;

export const ExperienceRequirementSchema = z.object({
  minYears: z.number().nullable().default(null),
  maxYears: z.number().nullable().default(null),
  raw: z.string().default(""),
});
export type ExperienceRequirement = z.infer<typeof ExperienceRequirementSchema>;

export const EducationRequirementSchema = z.object({
  level: DegreeLevelSchema.nullable().default(null),
  fields: z.array(z.string()).default([]),
  raw: z.string().default(""),
  required: z.boolean().default(true),
});
export type EducationRequirement = z.infer<typeof EducationRequirementSchema>;

export const JobKeywordSchema = z.object({
  term: z.string(),
  kind: z.enum(["skill", "tool", "domain", "soft_skill", "qualification", "phrase"]),
  /** Relative importance (higher = more important) derived from the JD. */
  weight: z.number().default(1),
  count: z.number().int().default(1),
});
export type JobKeyword = z.infer<typeof JobKeywordSchema>;

export const JobQualitySchema = z.object({
  charCount: z.number().int().default(0),
  requirementCount: z.number().int().default(0),
  warnings: z.array(z.string()).default([]),
});
export type JobQuality = z.infer<typeof JobQualitySchema>;

export const JobRequirementsSchema = z.object({
  schemaVersion: z.literal(1).default(1),
  title: z.string().nullable().default(null),
  company: z.string().nullable().default(null),
  seniority: z.string().nullable().default(null),
  requirements: z.array(RequirementSchema).default([]),
  experience: ExperienceRequirementSchema.nullable().default(null),
  education: EducationRequirementSchema.nullable().default(null),
  keywords: z.array(JobKeywordSchema).default([]),
  quality: JobQualitySchema.default({ charCount: 0, requirementCount: 0, warnings: [] }),
});
export type JobRequirements = z.infer<typeof JobRequirementsSchema>;

export const JobMetadataSchema = z.object({
  company: z.string().default(""),
  title: z.string().default(""),
  experienceLevel: z.string().default(""),
  url: z.string().default(""),
});
export type JobMetadata = z.infer<typeof JobMetadataSchema>;

export function safeParseJobRequirements(value: unknown) {
  return JobRequirementsSchema.safeParse(value);
}
