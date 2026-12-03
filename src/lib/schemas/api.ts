import { z } from "zod";
import { AnalysisSchema } from "./analysis";
import { JobMetadataSchema, JobRequirementsSchema } from "./job";
import { ResumeSchema } from "./resume";

/** Shared request/response contracts between the client data layer and the API. */

export const UserSchema = z.object({
  id: z.string(),
  email: z.email(),
  createdAt: z.string(),
});
export type User = z.infer<typeof UserSchema>;

export const ProjectStatusSchema = z.enum(["draft", "analyzed", "archived"]);
export type ProjectStatus = z.infer<typeof ProjectStatusSchema>;

export const ExtractionStatusSchema = z.enum([
  "ok",
  "partial",
  "needs_ocr",
  "manual",
  "failed",
]);
export type ExtractionStatus = z.infer<typeof ExtractionStatusSchema>;

export const ExtractionWarningSchema = z.object({
  code: z.string(),
  message: z.string(),
  severity: z.enum(["info", "warning", "error"]).default("warning"),
});
export type ExtractionWarning = z.infer<typeof ExtractionWarningSchema>;

export const ResumeDocumentSchema = z.object({
  id: z.string(),
  filename: z.string(),
  mimeType: z.string(),
  fileSize: z.number().int(),
  extractionStatus: ExtractionStatusSchema,
  warnings: z.array(ExtractionWarningSchema).default([]),
  pageCount: z.number().int().nullable().default(null),
  extractedText: z.string().default(""),
  createdAt: z.string(),
});
export type ResumeDocument = z.infer<typeof ResumeDocumentSchema>;

export const JobDescriptionSchema = z.object({
  id: z.string(),
  rawText: z.string(),
  requirements: JobRequirementsSchema,
  metadata: JobMetadataSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type JobDescription = z.infer<typeof JobDescriptionSchema>;

export const ResumeVersionSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  versionNumber: z.number().int(),
  content: ResumeSchema,
  contentHash: z.string(),
  createdBy: z.enum(["user", "ai", "system"]),
  label: z.string().nullable().default(null),
  createdAt: z.string(),
});
export type ResumeVersion = z.infer<typeof ResumeVersionSchema>;

export const AnalysisSnapshotSchema = AnalysisSchema.extend({
  projectId: z.string(),
  resumeVersionId: z.string(),
  jobDescriptionId: z.string(),
});
export type AnalysisSnapshot = z.infer<typeof AnalysisSnapshotSchema>;

export const ProjectSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  targetJobTitle: z.string().default(""),
  companyName: z.string().default(""),
  status: ProjectStatusSchema,
  latestScore: z.number().nullable().default(null),
  analysisCount: z.number().int().default(0),
  createdAt: z.string(),
  updatedAt: z.string(),
  archivedAt: z.string().nullable().default(null),
});
export type ProjectSummary = z.infer<typeof ProjectSummarySchema>;

export const ProjectDetailSchema = ProjectSummarySchema.extend({
  document: ResumeDocumentSchema.nullable().default(null),
  jobDescription: JobDescriptionSchema.nullable().default(null),
  latestVersion: ResumeVersionSchema.nullable().default(null),
  latestAnalysis: AnalysisSnapshotSchema.nullable().default(null),
});
export type ProjectDetail = z.infer<typeof ProjectDetailSchema>;

export const CreateProjectInputSchema = z.object({
  name: z.string().trim().min(1, "Project name is required").max(120),
  targetJobTitle: z.string().trim().max(160).optional().default(""),
  companyName: z.string().trim().max(160).optional().default(""),
});
export type CreateProjectInput = z.infer<typeof CreateProjectInputSchema>;

export const UpdateProjectInputSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  targetJobTitle: z.string().trim().max(160).optional(),
  companyName: z.string().trim().max(160).optional(),
  archived: z.boolean().optional(),
});
export type UpdateProjectInput = z.infer<typeof UpdateProjectInputSchema>;

export const SaveJobInputSchema = z.object({
  rawText: z.string().trim().min(20, "Paste the full job description (at least 20 characters).").max(60_000),
  metadata: JobMetadataSchema.optional(),
  /** User-corrected requirements. When omitted the server re-parses rawText. */
  requirements: JobRequirementsSchema.optional(),
});
export type SaveJobInput = z.infer<typeof SaveJobInputSchema>;

export const SaveVersionInputSchema = z.object({
  content: ResumeSchema,
  createdBy: z.enum(["user", "ai"]).default("user"),
  label: z.string().max(120).nullable().optional(),
});
export type SaveVersionInput = z.infer<typeof SaveVersionInputSchema>;

export const ParseResumeResponseSchema = z.object({
  document: ResumeDocumentSchema,
  resume: ResumeSchema,
});
export type ParseResumeResponse = z.infer<typeof ParseResumeResponseSchema>;

export const ParseJobResponseSchema = z.object({
  requirements: JobRequirementsSchema,
});
export type ParseJobResponse = z.infer<typeof ParseJobResponseSchema>;

export const AnalyzeRequestSchema = z.object({
  resume: ResumeSchema,
  requirements: JobRequirementsSchema,
  jobText: z.string().max(60_000).optional(),
  /** Set false to skip optional LLM enrichment even when a provider is configured. */
  useAi: z.boolean().optional().default(true),
});
export type AnalyzeRequest = z.infer<typeof AnalyzeRequestSchema>;

export const RewriteRequestSchema = z.object({
  text: z.string().min(1).max(4_000),
  kind: z.enum(["bullet", "summary", "skills"]).default("bullet"),
  context: z
    .object({
      jobTitle: z.string().max(200).optional(),
      requirement: z.string().max(1_000).optional(),
      sectionTitle: z.string().max(120).optional(),
      entryTitle: z.string().max(200).optional(),
      skills: z.array(z.string().max(80)).max(60).optional(),
      experienceSummary: z.string().max(2_000).optional(),
    })
    .optional(),
  useAi: z.boolean().optional().default(true),
});
export type RewriteRequest = z.infer<typeof RewriteRequestSchema>;

export const RewriteAlternativeSchema = z.object({
  label: z.string(),
  text: z.string(),
  rationale: z.string(),
});
export type RewriteAlternative = z.infer<typeof RewriteAlternativeSchema>;

export const RewriteResponseSchema = z.object({
  alternatives: z.array(RewriteAlternativeSchema).min(1),
  questions: z.array(z.string()).default([]),
  warnings: z.array(z.string()).default([]),
  provider: z.string(),
  model: z.string(),
  promptVersion: z.string(),
  aiUsed: z.boolean(),
});
export type RewriteResponse = z.infer<typeof RewriteResponseSchema>;

export const ExportFormatSchema = z.enum(["pdf", "docx"]);
export type ExportFormat = z.infer<typeof ExportFormatSchema>;

export const ExportRequestSchema = z.object({
  resume: ResumeSchema,
  format: ExportFormatSchema,
  template: z.enum(["classic"]).default("classic"),
  fileName: z.string().max(120).optional(),
});
export type ExportRequest = z.infer<typeof ExportRequestSchema>;

export const ExportValidationSchema = z.object({
  ok: z.boolean(),
  checks: z.array(z.object({ label: z.string(), ok: z.boolean(), detail: z.string() })),
});
export type ExportValidation = z.infer<typeof ExportValidationSchema>;

export const AppConfigSchema = z.object({
  mode: z.enum(["setup", "saas"]),
  ai: z.object({
    enabled: z.boolean(),
    provider: z.string(),
    model: z.string(),
  }),
  storage: z.enum(["local", "database", "s3"]),
  email: z.object({ enabled: z.boolean() }),
  rubricVersion: z.string(),
  maxUploadBytes: z.number().int(),
  retentionDays: z.number().int(),
});
export type AppConfig = z.infer<typeof AppConfigSchema>;

export const ApiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
  }),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;
