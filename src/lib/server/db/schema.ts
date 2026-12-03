import {
  bigint,
  customType,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { Analysis, Recommendation, RequirementMatch, CategoryScore, KeywordMatch, StructureCheck, ModelMetadata } from "../../schemas/analysis";
import type { JobMetadata, JobRequirements } from "../../schemas/job";
import type { Resume } from "../../schemas/resume";
import type { ExtractionWarning } from "../../schemas/api";

/**
 * Relational schema (TRD section 10). Ownership is enforced on every query:
 * project-scoped tables are always reached through `resume_projects.user_id`.
 * JSONB is used only for genuinely variable structured data.
 */

const bytea = customType<{ data: Uint8Array; driverData: Buffer }>({
  dataType: () => "bytea",
  toDriver: (value) => Buffer.from(value),
  fromDriver: (value) => new Uint8Array(value),
});

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const passwordResetTokens = pgTable(
  "password_reset_tokens",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("password_reset_tokens_user_idx").on(table.userId)],
);

export const resumeProjects = pgTable(
  "resume_projects",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    targetJobTitle: text("target_job_title").notNull().default(""),
    companyName: text("company_name").notNull().default(""),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("resume_projects_user_idx").on(table.userId, table.updatedAt)],
);

export const resumeDocuments = pgTable(
  "resume_documents",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => resumeProjects.id, { onDelete: "cascade" }),
    originalFileKey: text("original_file_key"),
    originalFilename: text("original_filename").notNull(),
    mimeType: text("mime_type").notNull(),
    fileSize: integer("file_size").notNull(),
    extractedText: text("extracted_text").notNull().default(""),
    parsedResumeJson: jsonb("parsed_resume_json").$type<Resume>().notNull(),
    extractionStatus: text("extraction_status").notNull(),
    extractionWarnings: jsonb("extraction_warnings").$type<ExtractionWarning[]>().notNull().default([]),
    pageCount: integer("page_count"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("resume_documents_project_idx").on(table.projectId, table.createdAt)],
);

export const jobDescriptions = pgTable(
  "job_descriptions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => resumeProjects.id, { onDelete: "cascade" }),
    rawText: text("raw_text").notNull(),
    parsedRequirementsJson: jsonb("parsed_requirements_json").$type<JobRequirements>().notNull(),
    metadata: jsonb("metadata").$type<JobMetadata>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex("job_descriptions_project_unique").on(table.projectId)],
);

export const resumeVersions = pgTable(
  "resume_versions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => resumeProjects.id, { onDelete: "cascade" }),
    versionNumber: integer("version_number").notNull(),
    structuredContentJson: jsonb("structured_content_json").$type<Resume>().notNull(),
    contentHash: text("content_hash").notNull(),
    createdBy: text("created_by").notNull().default("user"),
    label: text("label"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("resume_versions_project_number_unique").on(table.projectId, table.versionNumber),
    index("resume_versions_project_idx").on(table.projectId, table.createdAt),
  ],
);

export interface AnalysisConfidence {
  confidence: Analysis["confidence"];
  confidenceReasons: string[];
  warnings: string[];
  limitations: string[];
}

export interface AnalysisDetails {
  keywordMatches: KeywordMatch[];
  structureChecks: StructureCheck[];
  readability: Analysis["readability"];
  strongSections: string[];
  weakSections: string[];
}

export const analysisSnapshots = pgTable(
  "analysis_snapshots",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => resumeProjects.id, { onDelete: "cascade" }),
    resumeVersionId: uuid("resume_version_id")
      .notNull()
      .references(() => resumeVersions.id, { onDelete: "cascade" }),
    jobDescriptionId: uuid("job_description_id")
      .notNull()
      .references(() => jobDescriptions.id, { onDelete: "cascade" }),
    totalScore: integer("total_score").notNull(),
    categoryScoresJson: jsonb("category_scores_json").$type<CategoryScore[]>().notNull(),
    requirementMatchesJson: jsonb("requirement_matches_json").$type<RequirementMatch[]>().notNull(),
    recommendationsJson: jsonb("recommendations_json").$type<Recommendation[]>().notNull(),
    confidenceAndWarningsJson: jsonb("confidence_and_warnings_json").$type<AnalysisConfidence>().notNull(),
    detailsJson: jsonb("details_json").$type<AnalysisDetails>().notNull(),
    rubricVersion: text("rubric_version").notNull(),
    modelMetadataJson: jsonb("model_metadata_json").$type<ModelMetadata>().notNull(),
    contentHash: text("content_hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("analysis_snapshots_project_idx").on(table.projectId, table.createdAt)],
);

export const exportFiles = pgTable(
  "export_files",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => resumeProjects.id, { onDelete: "cascade" }),
    resumeVersionId: uuid("resume_version_id")
      .notNull()
      .references(() => resumeVersions.id, { onDelete: "cascade" }),
    format: text("format").notNull(),
    storageKey: text("storage_key").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
  },
  (table) => [index("export_files_project_idx").on(table.projectId, table.createdAt)],
);

export const aiUsageRecords = pgTable(
  "ai_usage_records",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").references(() => resumeProjects.id, { onDelete: "set null" }),
    provider: text("provider").notNull(),
    model: text("model").notNull(),
    taskType: text("task_type").notNull(),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    estimatedCost: text("estimated_cost"),
    status: text("status").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("ai_usage_records_user_idx").on(table.userId, table.createdAt)],
);

/**
 * Object storage for uploads and exports. The MVP stores small objects in
 * PostgreSQL so that no second infrastructure dependency is required; the
 * storage module can be swapped for S3-compatible object storage.
 */
export const storedObjects = pgTable("stored_objects", {
  key: text("key").primaryKey(),
  contentType: text("content_type").notNull(),
  size: bigint("size", { mode: "number" }).notNull(),
  data: bytea("data").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
