import { and, desc, eq, sql } from "drizzle-orm";
import { notFound } from "../../errors";
import type { Analysis } from "../../schemas/analysis";
import type {
  AnalysisSnapshot,
  ExtractionStatus,
  ExtractionWarning,
  JobDescription,
  ProjectDetail,
  ProjectStatus,
  ProjectSummary,
  ResumeDocument,
  ResumeVersion,
  User,
} from "../../schemas/api";
import type { JobMetadata, JobRequirements } from "../../schemas/job";
import type { Resume } from "../../schemas/resume";
import { hashString, stableStringify } from "../../utils";
import { getDb } from "./client";
import {
  aiUsageRecords,
  analysisSnapshots,
  exportFiles,
  jobDescriptions,
  passwordResetTokens,
  resumeDocuments,
  resumeProjects,
  resumeVersions,
  users,
} from "./schema";

/**
 * Data-access layer.
 *
 * Every project-scoped read or write is filtered by `resume_projects.user_id`,
 * so a user can never reach another user's project, document, version,
 * analysis or export (TRD section 10).
 */

const iso = (value: Date | string | null | undefined): string =>
  value instanceof Date ? value.toISOString() : value ? new Date(value).toISOString() : new Date().toISOString();

const isoOrNull = (value: Date | string | null | undefined): string | null =>
  value === null || value === undefined ? null : iso(value);

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------

export async function createUser(email: string, passwordHash: string): Promise<User> {
  const db = await getDb();
  const [row] = await db.insert(users).values({ email, passwordHash }).returning();
  return { id: row.id, email: row.email, createdAt: iso(row.createdAt) };
}

export async function findUserByEmail(email: string): Promise<(User & { passwordHash: string }) | null> {
  const db = await getDb();
  const [row] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (!row) return null;
  return { id: row.id, email: row.email, createdAt: iso(row.createdAt), passwordHash: row.passwordHash };
}

export async function findUserById(id: string): Promise<User | null> {
  const db = await getDb();
  const [row] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  if (!row) return null;
  return { id: row.id, email: row.email, createdAt: iso(row.createdAt) };
}

export async function updateUserPassword(id: string, passwordHash: string): Promise<void> {
  const db = await getDb();
  await db.update(users).set({ passwordHash, updatedAt: new Date() }).where(eq(users.id, id));
}

export async function deleteUser(id: string): Promise<string[]> {
  const db = await getDb();
  const projects = await db.select({ id: resumeProjects.id }).from(resumeProjects).where(eq(resumeProjects.userId, id));
  await db.delete(users).where(eq(users.id, id));
  return projects.map((project) => project.id);
}

export async function createPasswordResetToken(userId: string, tokenHash: string, expiresAt: Date): Promise<void> {
  const db = await getDb();
  await db.insert(passwordResetTokens).values({ userId, tokenHash, expiresAt });
}

export async function consumePasswordResetToken(tokenHash: string): Promise<string | null> {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(passwordResetTokens)
    .where(and(eq(passwordResetTokens.tokenHash, tokenHash), sql`${passwordResetTokens.usedAt} IS NULL`))
    .limit(1);
  if (!row) return null;
  if (row.expiresAt.getTime() < Date.now()) return null;
  await db.update(passwordResetTokens).set({ usedAt: new Date() }).where(eq(passwordResetTokens.id, row.id));
  await db
    .update(passwordResetTokens)
    .set({ usedAt: new Date() })
    .where(and(eq(passwordResetTokens.userId, row.userId), sql`${passwordResetTokens.usedAt} IS NULL`));
  return row.userId;
}

// ---------------------------------------------------------------------------
// Projects
// ---------------------------------------------------------------------------

type ProjectRow = typeof resumeProjects.$inferSelect;

function projectStatus(row: ProjectRow, analysisCount: number): ProjectStatus {
  if (row.archivedAt) return "archived";
  return analysisCount > 0 ? "analyzed" : "draft";
}

async function ownedProject(userId: string, projectId: string): Promise<ProjectRow> {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(resumeProjects)
    .where(and(eq(resumeProjects.id, projectId), eq(resumeProjects.userId, userId)))
    .limit(1);
  if (!row) throw notFound("Project not found.");
  return row;
}

export async function listProjects(userId: string): Promise<ProjectSummary[]> {
  const db = await getDb();
  const result = await db.execute<{
    id: string;
    name: string;
    target_job_title: string;
    company_name: string;
    archived_at: Date | null;
    created_at: Date;
    updated_at: Date;
    latest_score: number | null;
    analysis_count: number;
  }>(sql`
    SELECT p.id, p.name, p.target_job_title, p.company_name, p.archived_at, p.created_at, p.updated_at,
           a.total_score AS latest_score,
           (SELECT count(*)::int FROM analysis_snapshots s WHERE s.project_id = p.id) AS analysis_count
    FROM resume_projects p
    LEFT JOIN LATERAL (
      SELECT total_score FROM analysis_snapshots s WHERE s.project_id = p.id ORDER BY s.created_at DESC LIMIT 1
    ) a ON true
    WHERE p.user_id = ${userId}
    ORDER BY p.updated_at DESC
  `);
  return result.rows.map((row) => ({
    id: row.id,
    name: row.name,
    targetJobTitle: row.target_job_title,
    companyName: row.company_name,
    status: projectStatus({ archivedAt: row.archived_at } as ProjectRow, Number(row.analysis_count)),
    latestScore: row.latest_score === null ? null : Number(row.latest_score),
    analysisCount: Number(row.analysis_count),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    archivedAt: isoOrNull(row.archived_at),
  }));
}

export async function createProject(
  userId: string,
  input: { name: string; targetJobTitle?: string; companyName?: string },
): Promise<ProjectSummary> {
  const db = await getDb();
  const [row] = await db
    .insert(resumeProjects)
    .values({ userId, name: input.name, targetJobTitle: input.targetJobTitle ?? "", companyName: input.companyName ?? "" })
    .returning();
  return {
    id: row.id,
    name: row.name,
    targetJobTitle: row.targetJobTitle,
    companyName: row.companyName,
    status: "draft",
    latestScore: null,
    analysisCount: 0,
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
    archivedAt: null,
  };
}

async function touchProject(projectId: string): Promise<void> {
  const db = await getDb();
  await db.update(resumeProjects).set({ updatedAt: new Date() }).where(eq(resumeProjects.id, projectId));
}

export async function updateProject(
  userId: string,
  projectId: string,
  patch: { name?: string; targetJobTitle?: string; companyName?: string; archived?: boolean },
): Promise<ProjectSummary> {
  const db = await getDb();
  const existing = await ownedProject(userId, projectId);
  const [row] = await db
    .update(resumeProjects)
    .set({
      name: patch.name ?? existing.name,
      targetJobTitle: patch.targetJobTitle ?? existing.targetJobTitle,
      companyName: patch.companyName ?? existing.companyName,
      archivedAt: patch.archived === undefined ? existing.archivedAt : patch.archived ? new Date() : null,
      updatedAt: new Date(),
    })
    .where(and(eq(resumeProjects.id, projectId), eq(resumeProjects.userId, userId)))
    .returning();
  const summaries = await listProjects(userId);
  return summaries.find((summary) => summary.id === row.id) ?? summaries[0];
}

export async function deleteProject(userId: string, projectId: string): Promise<string[]> {
  const db = await getDb();
  await ownedProject(userId, projectId);
  const documents = await db
    .select({ key: resumeDocuments.originalFileKey })
    .from(resumeDocuments)
    .where(eq(resumeDocuments.projectId, projectId));
  const exports = await db.select({ key: exportFiles.storageKey }).from(exportFiles).where(eq(exportFiles.projectId, projectId));
  await db.delete(resumeProjects).where(and(eq(resumeProjects.id, projectId), eq(resumeProjects.userId, userId)));
  return [...documents.map((row) => row.key), ...exports.map((row) => row.key)].filter((key): key is string => Boolean(key));
}

// ---------------------------------------------------------------------------
// Documents, job descriptions, versions
// ---------------------------------------------------------------------------

function mapDocument(row: typeof resumeDocuments.$inferSelect): ResumeDocument {
  return {
    id: row.id,
    filename: row.originalFilename,
    mimeType: row.mimeType,
    fileSize: row.fileSize,
    extractionStatus: row.extractionStatus as ExtractionStatus,
    warnings: (row.extractionWarnings ?? []) as ExtractionWarning[],
    pageCount: row.pageCount ?? null,
    extractedText: row.extractedText,
    createdAt: iso(row.createdAt),
  };
}

function mapVersion(row: typeof resumeVersions.$inferSelect): ResumeVersion {
  return {
    id: row.id,
    projectId: row.projectId,
    versionNumber: row.versionNumber,
    content: row.structuredContentJson,
    contentHash: row.contentHash,
    createdBy: (row.createdBy as ResumeVersion["createdBy"]) ?? "user",
    label: row.label ?? null,
    createdAt: iso(row.createdAt),
  };
}

function mapJob(row: typeof jobDescriptions.$inferSelect): JobDescription {
  return {
    id: row.id,
    rawText: row.rawText,
    requirements: row.parsedRequirementsJson,
    metadata: row.metadata,
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
  };
}

export async function saveResumeDocument(
  userId: string,
  projectId: string,
  input: {
    originalFileKey: string | null;
    filename: string;
    mimeType: string;
    fileSize: number;
    extractedText: string;
    resume: Resume;
    extractionStatus: ExtractionStatus;
    warnings: ExtractionWarning[];
    pageCount: number | null;
  },
): Promise<ResumeDocument> {
  const db = await getDb();
  await ownedProject(userId, projectId);
  await db.delete(resumeDocuments).where(eq(resumeDocuments.projectId, projectId));
  const [row] = await db
    .insert(resumeDocuments)
    .values({
      projectId,
      originalFileKey: input.originalFileKey,
      originalFilename: input.filename,
      mimeType: input.mimeType,
      fileSize: input.fileSize,
      extractedText: input.extractedText,
      parsedResumeJson: input.resume,
      extractionStatus: input.extractionStatus,
      extractionWarnings: input.warnings,
      pageCount: input.pageCount,
    })
    .returning();
  await touchProject(projectId);
  return mapDocument(row);
}

export async function getResumeDocument(userId: string, projectId: string): Promise<(ResumeDocument & { originalFileKey: string | null }) | null> {
  const db = await getDb();
  await ownedProject(userId, projectId);
  const [row] = await db.select().from(resumeDocuments).where(eq(resumeDocuments.projectId, projectId)).limit(1);
  if (!row) return null;
  return { ...mapDocument(row), originalFileKey: row.originalFileKey ?? null };
}

export async function saveJobDescription(
  userId: string,
  projectId: string,
  input: { rawText: string; requirements: JobRequirements; metadata: JobMetadata },
): Promise<JobDescription> {
  const db = await getDb();
  await ownedProject(userId, projectId);
  const [existing] = await db.select({ id: jobDescriptions.id }).from(jobDescriptions).where(eq(jobDescriptions.projectId, projectId)).limit(1);
  let row: typeof jobDescriptions.$inferSelect;
  if (existing) {
    [row] = await db
      .update(jobDescriptions)
      .set({ rawText: input.rawText, parsedRequirementsJson: input.requirements, metadata: input.metadata, updatedAt: new Date() })
      .where(eq(jobDescriptions.id, existing.id))
      .returning();
  } else {
    [row] = await db
      .insert(jobDescriptions)
      .values({ projectId, rawText: input.rawText, parsedRequirementsJson: input.requirements, metadata: input.metadata })
      .returning();
  }
  await touchProject(projectId);
  return mapJob(row);
}

export async function getJobDescription(userId: string, projectId: string): Promise<JobDescription | null> {
  const db = await getDb();
  await ownedProject(userId, projectId);
  const [row] = await db.select().from(jobDescriptions).where(eq(jobDescriptions.projectId, projectId)).limit(1);
  return row ? mapJob(row) : null;
}

export function resumeContentHash(resume: Resume): string {
  return hashString(stableStringify(resume));
}

/** Create a new version unless the latest version already has identical content. */
export async function createVersion(
  userId: string,
  projectId: string,
  input: { content: Resume; createdBy: ResumeVersion["createdBy"]; label?: string | null },
): Promise<{ version: ResumeVersion; created: boolean }> {
  const db = await getDb();
  await ownedProject(userId, projectId);
  const contentHash = resumeContentHash(input.content);
  const [latest] = await db
    .select()
    .from(resumeVersions)
    .where(eq(resumeVersions.projectId, projectId))
    .orderBy(desc(resumeVersions.versionNumber))
    .limit(1);
  if (latest && latest.contentHash === contentHash) {
    return { version: mapVersion(latest), created: false };
  }
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const result = await db.execute<{
        id: string;
        project_id: string;
        version_number: number;
        structured_content_json: Resume;
        content_hash: string;
        created_by: string;
        label: string | null;
        created_at: Date;
      }>(sql`
        INSERT INTO resume_versions (project_id, version_number, structured_content_json, content_hash, created_by, label)
        SELECT ${projectId}, COALESCE(MAX(version_number), 0) + 1, ${JSON.stringify(input.content)}::jsonb, ${contentHash}, ${input.createdBy}, ${input.label ?? null}
        FROM resume_versions WHERE project_id = ${projectId}
        RETURNING id, project_id, version_number, structured_content_json, content_hash, created_by, label, created_at
      `);
      const row = result.rows[0];
      if (!row) throw notFound("Project not found.");
      await touchProject(projectId);
      return {
        version: {
          id: row.id,
          projectId: row.project_id,
          versionNumber: Number(row.version_number),
          content: row.structured_content_json,
          contentHash: row.content_hash,
          createdBy: row.created_by as ResumeVersion["createdBy"],
          label: row.label,
          createdAt: iso(row.created_at),
        },
        created: true,
      };
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code === "23505" && attempt < 2) continue;
      throw error;
    }
  }
  throw new Error("Could not create a resume version.");
}

export async function listVersions(userId: string, projectId: string): Promise<ResumeVersion[]> {
  const db = await getDb();
  await ownedProject(userId, projectId);
  const rows = await db
    .select()
    .from(resumeVersions)
    .where(eq(resumeVersions.projectId, projectId))
    .orderBy(desc(resumeVersions.versionNumber))
    .limit(100);
  return rows.map(mapVersion);
}

export async function getVersion(userId: string, projectId: string, versionId: string): Promise<ResumeVersion | null> {
  const db = await getDb();
  await ownedProject(userId, projectId);
  const [row] = await db
    .select()
    .from(resumeVersions)
    .where(and(eq(resumeVersions.id, versionId), eq(resumeVersions.projectId, projectId)))
    .limit(1);
  return row ? mapVersion(row) : null;
}

export async function getLatestVersion(userId: string, projectId: string): Promise<ResumeVersion | null> {
  const db = await getDb();
  await ownedProject(userId, projectId);
  const [row] = await db
    .select()
    .from(resumeVersions)
    .where(eq(resumeVersions.projectId, projectId))
    .orderBy(desc(resumeVersions.versionNumber))
    .limit(1);
  return row ? mapVersion(row) : null;
}

// ---------------------------------------------------------------------------
// Analyses
// ---------------------------------------------------------------------------

type AnalysisRow = typeof analysisSnapshots.$inferSelect;

function mapAnalysis(row: AnalysisRow): AnalysisSnapshot {
  const confidence = row.confidenceAndWarningsJson;
  const details = row.detailsJson;
  return {
    id: row.id,
    createdAt: iso(row.createdAt),
    rubricVersion: row.rubricVersion,
    contentHash: row.contentHash,
    totalScore: row.totalScore,
    confidence: confidence.confidence,
    confidenceReasons: confidence.confidenceReasons ?? [],
    categories: row.categoryScoresJson,
    requirementMatches: row.requirementMatchesJson,
    keywordMatches: details.keywordMatches ?? [],
    structureChecks: details.structureChecks ?? [],
    readability: details.readability ?? { score: 0, issues: [] },
    strongSections: details.strongSections ?? [],
    weakSections: details.weakSections ?? [],
    recommendations: row.recommendationsJson,
    warnings: confidence.warnings ?? [],
    limitations: confidence.limitations ?? [],
    modelMetadata: row.modelMetadataJson,
    projectId: row.projectId,
    resumeVersionId: row.resumeVersionId,
    jobDescriptionId: row.jobDescriptionId,
  };
}

export async function saveAnalysis(
  userId: string,
  projectId: string,
  input: { resumeVersionId: string; jobDescriptionId: string; analysis: Analysis },
): Promise<AnalysisSnapshot> {
  const db = await getDb();
  await ownedProject(userId, projectId);
  const { analysis } = input;
  const [row] = await db
    .insert(analysisSnapshots)
    .values({
      projectId,
      resumeVersionId: input.resumeVersionId,
      jobDescriptionId: input.jobDescriptionId,
      totalScore: analysis.totalScore,
      categoryScoresJson: analysis.categories,
      requirementMatchesJson: analysis.requirementMatches,
      recommendationsJson: analysis.recommendations,
      confidenceAndWarningsJson: {
        confidence: analysis.confidence,
        confidenceReasons: analysis.confidenceReasons,
        warnings: analysis.warnings,
        limitations: analysis.limitations,
      },
      detailsJson: {
        keywordMatches: analysis.keywordMatches,
        structureChecks: analysis.structureChecks,
        readability: analysis.readability,
        strongSections: analysis.strongSections,
        weakSections: analysis.weakSections,
      },
      rubricVersion: analysis.rubricVersion,
      modelMetadataJson: analysis.modelMetadata,
      contentHash: analysis.contentHash,
    })
    .returning();
  await touchProject(projectId);
  return mapAnalysis(row);
}

export async function listAnalyses(userId: string, projectId: string): Promise<AnalysisSnapshot[]> {
  const db = await getDb();
  await ownedProject(userId, projectId);
  const rows = await db
    .select()
    .from(analysisSnapshots)
    .where(eq(analysisSnapshots.projectId, projectId))
    .orderBy(desc(analysisSnapshots.createdAt))
    .limit(50);
  return rows.map(mapAnalysis);
}

export async function findAnalysisByHash(userId: string, projectId: string, contentHash: string): Promise<AnalysisSnapshot | null> {
  const db = await getDb();
  await ownedProject(userId, projectId);
  const [row] = await db
    .select()
    .from(analysisSnapshots)
    .where(and(eq(analysisSnapshots.projectId, projectId), eq(analysisSnapshots.contentHash, contentHash)))
    .orderBy(desc(analysisSnapshots.createdAt))
    .limit(1);
  return row ? mapAnalysis(row) : null;
}

export async function getProjectDetail(userId: string, projectId: string): Promise<ProjectDetail> {
  const [project] = await listProjects(userId).then((projects) => projects.filter((item) => item.id === projectId));
  if (!project) throw notFound("Project not found.");
  const [document, jobDescription, latestVersion, analyses] = await Promise.all([
    getResumeDocument(userId, projectId),
    getJobDescription(userId, projectId),
    getLatestVersion(userId, projectId),
    listAnalyses(userId, projectId),
  ]);
  return {
    ...project,
    document: document ? { ...document } : null,
    jobDescription,
    latestVersion,
    latestAnalysis: analyses[0] ?? null,
  };
}

export async function duplicateProject(userId: string, projectId: string): Promise<ProjectSummary> {
  const [version, job] = await Promise.all([getLatestVersion(userId, projectId), getJobDescription(userId, projectId)]);
  const source = await ownedProject(userId, projectId);
  const created = await createProject(userId, {
    name: `${source.name} (copy)`,
    targetJobTitle: source.targetJobTitle,
    companyName: source.companyName,
  });
  if (version) {
    await createVersion(userId, created.id, { content: version.content, createdBy: "system", label: `Copied from "${source.name}"` });
  }
  if (job) {
    await saveJobDescription(userId, created.id, { rawText: job.rawText, requirements: job.requirements, metadata: job.metadata });
  }
  return created;
}

// ---------------------------------------------------------------------------
// Exports & usage
// ---------------------------------------------------------------------------

export async function saveExportFile(
  userId: string,
  projectId: string,
  input: { resumeVersionId: string; format: "pdf" | "docx"; storageKey: string; expiresAt: Date },
): Promise<{ id: string }> {
  const db = await getDb();
  await ownedProject(userId, projectId);
  const [row] = await db
    .insert(exportFiles)
    .values({ projectId, resumeVersionId: input.resumeVersionId, format: input.format, storageKey: input.storageKey, expiresAt: input.expiresAt })
    .returning({ id: exportFiles.id });
  return row;
}

export async function getExportFile(
  userId: string,
  exportId: string,
): Promise<{ id: string; format: string; storageKey: string; expiresAt: Date | null } | null> {
  const db = await getDb();
  const [row] = await db
    .select({
      id: exportFiles.id,
      format: exportFiles.format,
      storageKey: exportFiles.storageKey,
      expiresAt: exportFiles.expiresAt,
      userId: resumeProjects.userId,
    })
    .from(exportFiles)
    .innerJoin(resumeProjects, eq(exportFiles.projectId, resumeProjects.id))
    .where(and(eq(exportFiles.id, exportId), eq(resumeProjects.userId, userId)))
    .limit(1);
  if (!row) return null;
  return { id: row.id, format: row.format, storageKey: row.storageKey, expiresAt: row.expiresAt };
}

export async function recordAiUsage(
  userId: string,
  input: {
    projectId?: string | null;
    provider: string;
    model: string;
    taskType: string;
    inputTokens: number | null;
    outputTokens: number | null;
    estimatedCost: number | null;
    status: string;
  },
): Promise<void> {
  const db = await getDb();
  await db.insert(aiUsageRecords).values({
    userId,
    projectId: input.projectId ?? null,
    provider: input.provider,
    model: input.model,
    taskType: input.taskType,
    inputTokens: input.inputTokens,
    outputTokens: input.outputTokens,
    estimatedCost: input.estimatedCost === null ? null : String(input.estimatedCost),
    status: input.status,
  });
}
