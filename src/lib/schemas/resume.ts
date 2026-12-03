import { z } from "zod";

/**
 * Structured resume representation.
 *
 * This is the single source of truth for the editor, the analysis engine and
 * exports. Every piece of text extracted from an upload is preserved here
 * (either in a typed field or as a bullet) so nothing is silently discarded.
 */

export const BulletSchema = z.object({
  id: z.string(),
  text: z.string(),
  /** Text as first extracted from the upload, kept for provenance and diffing. */
  originalText: z.string().optional(),
  source: z.enum(["original", "ai", "user"]).default("original"),
  /** Set when the parser was not confident about this line. */
  needsReview: z.boolean().optional(),
});
export type Bullet = z.infer<typeof BulletSchema>;

export const BasicsSchema = z.object({
  fullName: z.string().default(""),
  headline: z.string().default(""),
  email: z.string().default(""),
  phone: z.string().default(""),
  location: z.string().default(""),
  linkedin: z.string().default(""),
  github: z.string().default(""),
  website: z.string().default(""),
});
export type Basics = z.infer<typeof BasicsSchema>;

export const ExperienceEntrySchema = z.object({
  id: z.string(),
  role: z.string().default(""),
  company: z.string().default(""),
  location: z.string().default(""),
  startDate: z.string().default(""),
  endDate: z.string().default(""),
  current: z.boolean().default(false),
  bullets: z.array(BulletSchema).default([]),
  needsReview: z.boolean().optional(),
});
export type ExperienceEntry = z.infer<typeof ExperienceEntrySchema>;

export const EducationEntrySchema = z.object({
  id: z.string(),
  institution: z.string().default(""),
  degree: z.string().default(""),
  field: z.string().default(""),
  location: z.string().default(""),
  startDate: z.string().default(""),
  endDate: z.string().default(""),
  gpa: z.string().default(""),
  bullets: z.array(BulletSchema).default([]),
  needsReview: z.boolean().optional(),
});
export type EducationEntry = z.infer<typeof EducationEntrySchema>;

export const ProjectEntrySchema = z.object({
  id: z.string(),
  name: z.string().default(""),
  role: z.string().default(""),
  link: z.string().default(""),
  startDate: z.string().default(""),
  endDate: z.string().default(""),
  bullets: z.array(BulletSchema).default([]),
  needsReview: z.boolean().optional(),
});
export type ProjectEntry = z.infer<typeof ProjectEntrySchema>;

export const CertificationEntrySchema = z.object({
  id: z.string(),
  name: z.string().default(""),
  issuer: z.string().default(""),
  date: z.string().default(""),
  credentialId: z.string().default(""),
  url: z.string().default(""),
});
export type CertificationEntry = z.infer<typeof CertificationEntrySchema>;

export const SkillGroupSchema = z.object({
  id: z.string(),
  category: z.string().default(""),
  items: z.array(z.string()).default([]),
});
export type SkillGroup = z.infer<typeof SkillGroupSchema>;

const SectionBase = {
  id: z.string(),
  title: z.string(),
  visible: z.boolean().default(true),
  /** Parser note shown to the user when extraction was uncertain. */
  reviewNote: z.string().optional(),
};

export const SummarySectionSchema = z.object({
  ...SectionBase,
  type: z.literal("summary"),
  content: z.string().default(""),
});

export const SkillsSectionSchema = z.object({
  ...SectionBase,
  type: z.literal("skills"),
  groups: z.array(SkillGroupSchema).default([]),
});

export const ExperienceSectionSchema = z.object({
  ...SectionBase,
  type: z.literal("experience"),
  entries: z.array(ExperienceEntrySchema).default([]),
});

export const EducationSectionSchema = z.object({
  ...SectionBase,
  type: z.literal("education"),
  entries: z.array(EducationEntrySchema).default([]),
});

export const ProjectsSectionSchema = z.object({
  ...SectionBase,
  type: z.literal("projects"),
  entries: z.array(ProjectEntrySchema).default([]),
});

export const CertificationsSectionSchema = z.object({
  ...SectionBase,
  type: z.literal("certifications"),
  entries: z.array(CertificationEntrySchema).default([]),
});

export const CustomSectionSchema = z.object({
  ...SectionBase,
  type: z.literal("custom"),
  bullets: z.array(BulletSchema).default([]),
});

export const SectionSchema = z.discriminatedUnion("type", [
  SummarySectionSchema,
  SkillsSectionSchema,
  ExperienceSectionSchema,
  EducationSectionSchema,
  ProjectsSectionSchema,
  CertificationsSectionSchema,
  CustomSectionSchema,
]);
export type Section = z.infer<typeof SectionSchema>;
export type SectionType = Section["type"];

export const ResumeSchema = z.object({
  schemaVersion: z.literal(1).default(1),
  basics: BasicsSchema,
  sections: z.array(SectionSchema).default([]),
});
export type Resume = z.infer<typeof ResumeSchema>;

export const SECTION_LABELS: Record<SectionType, string> = {
  summary: "Summary",
  skills: "Skills",
  experience: "Experience",
  education: "Education",
  projects: "Projects",
  certifications: "Certifications",
  custom: "Custom section",
};

export const SECTION_TYPES: SectionType[] = [
  "summary",
  "skills",
  "experience",
  "education",
  "projects",
  "certifications",
  "custom",
];

export const BULLETED_SECTION_TYPES: SectionType[] = ["experience", "projects", "custom"];

/** Parse untrusted JSON into a structured resume, returning issues on failure. */
export function safeParseResume(value: unknown) {
  return ResumeSchema.safeParse(value);
}
