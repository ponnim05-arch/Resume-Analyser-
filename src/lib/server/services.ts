import { AppError, badRequest, notFound } from "../errors";
import { uid } from "../utils";
import type { ExportFormat, ExportValidation, ResumeDocument, AnalysisSnapshot } from "../schemas/api";
import type { JobMetadata, JobRequirements } from "../schemas/job";
import type { Resume } from "../schemas/resume";
import { extractDocument, extractFromText, MAX_UPLOAD_BYTES } from "../parsing/extract";
import { parseResumeLines } from "../parsing/structure";
import { deriveRequirementTerms, parseJobDescription } from "../jd/parse";
import { analyzeResume, computeAnalysisHash } from "../analysis/engine";
import { enrichRecommendations, getAiConfig } from "../ai/adapter";
import { generateExport } from "../export";
import { getActiveRubric } from "../analysis/rubric";
import { resumeToPlainText } from "../resume/operations";
import { getServerConfig } from "./config";
import {
  findAnalysisByHash,
  getJobDescription,
  getLatestVersion,
  getResumeDocument,
  recordAiUsage,
  saveAnalysis,
  saveExportFile,
  saveJobDescription,
} from "./db/repository";
import { buildObjectKey, putObject } from "./storage";
import { logger } from "./logger";

/** Application services shared by the API routes. */

export type IngestInput =
  | { kind: "file"; filename: string; mimeType: string; bytes: Uint8Array }
  | { kind: "text"; text: string };

export interface IngestResult {
  document: ResumeDocument;
  resume: Resume;
}

export async function ingestResume(input: IngestInput): Promise<IngestResult> {
  const extraction =
    input.kind === "file"
      ? await extractDocument({ filename: input.filename, mimeType: input.mimeType, size: input.bytes.byteLength }, input.bytes)
      : extractFromText(input.text);
  const structured = parseResumeLines(extraction.lines);
  const warnings = [...extraction.warnings, ...structured.warnings];
  return {
    document: {
      id: uid(),
      filename: input.kind === "file" ? input.filename : "Pasted text",
      mimeType: input.kind === "file" ? extraction.meta.mimeType : "text/plain",
      fileSize: input.kind === "file" ? input.bytes.byteLength : input.text.length,
      extractionStatus: input.kind === "text" ? "manual" : extraction.status,
      warnings,
      pageCount: extraction.pageCount,
      extractedText: extraction.text,
      createdAt: new Date().toISOString(),
    },
    resume: structured.resume,
  };
}

export function parseJob(text: string, metadata?: Partial<JobMetadata>) {
  return parseJobDescription(text, metadata);
}

/**
 * Build the stored requirements from the raw job text plus the user's
 * corrections. Edited requirements get their skill terms re-derived and any
 * newly introduced skill is added to the keyword list.
 */
export function finalizeJobRequirements(
  rawText: string,
  metadata: Partial<JobMetadata>,
  corrected?: JobRequirements,
): JobRequirements {
  const parsed = parseJobDescription(rawText, metadata);
  if (!corrected) return parsed;
  const requirements = corrected.requirements.map((requirement) => ({
    ...requirement,
    text: requirement.text.trim(),
    terms: deriveRequirementTerms(requirement.text),
  }));
  const keywords = [...parsed.keywords];
  const known = new Set(keywords.map((keyword) => keyword.term.toLowerCase()));
  for (const requirement of requirements) {
    for (const term of requirement.terms) {
      if (known.has(term.toLowerCase())) continue;
      known.add(term.toLowerCase());
      keywords.push({ term, kind: "skill" as const, weight: 0.9, count: 1 });
    }
  }
  return {
    ...parsed,
    title: corrected.title ?? parsed.title,
    company: corrected.company ?? parsed.company,
    requirements,
    keywords,
    quality: { ...parsed.quality, requirementCount: requirements.length },
  };
}

export async function saveProjectJob(
  userId: string,
  projectId: string,
  input: { rawText: string; metadata: JobMetadata; requirements?: JobRequirements },
) {
  const requirements = finalizeJobRequirements(input.rawText, input.metadata, input.requirements);
  return saveJobDescription(userId, projectId, { rawText: input.rawText, requirements, metadata: input.metadata });
}

export interface RunAnalysisResult {
  snapshot: AnalysisSnapshot;
  cached: boolean;
}

/** Analyze the latest saved resume against the project's job description. */
export async function runProjectAnalysis(
  userId: string,
  projectId: string,
  options: { useAi?: boolean } = {},
): Promise<RunAnalysisResult> {
  const [version, job, document] = await Promise.all([
    getLatestVersion(userId, projectId),
    getJobDescription(userId, projectId),
    getResumeDocument(userId, projectId),
  ]);
  if (!version) throw badRequest("no_resume", "Add a resume to this project before running an analysis.");
  if (!job) throw badRequest("no_job_description", "Add a job description to this project before running an analysis.");

  const rubric = getActiveRubric();
  const hash = computeAnalysisHash(version.content, job.requirements, rubric.version);
  const existing = await findAnalysisByHash(userId, projectId, hash);
  if (existing) {
    logger.info("analysis_cached", { projectId, versionId: version.id });
    return { snapshot: existing, cached: true };
  }

  const analysis = analyzeResume(version.content, job.requirements, {
    extractionStatus: document?.extractionStatus ?? null,
    extractionWarnings: (document?.warnings ?? []).map((warning) => warning.message),
  });

  const ai = getAiConfig();
  if (ai.enabled && options.useAi !== false) {
    const enriched = await enrichRecommendations(analysis.recommendations, {
      jobTitle: job.requirements.title,
      resumeSummary: resumeToPlainText(version.content).slice(0, 600),
    });
    if (enriched.usage) {
      analysis.recommendations = enriched.recommendations;
      analysis.modelMetadata = {
        ...analysis.modelMetadata,
        provider: "openai",
        model: ai.model,
        aiUsed: enriched.usage.status === "success",
      };
      await recordAiUsage(userId, {
        projectId,
        provider: enriched.usage.provider,
        model: enriched.usage.model,
        taskType: enriched.usage.taskType,
        inputTokens: enriched.usage.inputTokens,
        outputTokens: enriched.usage.outputTokens,
        estimatedCost: enriched.usage.estimatedCost,
        status: enriched.usage.status,
      });
    }
  }

  const snapshot = await saveAnalysis(userId, projectId, {
    resumeVersionId: version.id,
    jobDescriptionId: job.id,
    analysis,
  });
  logger.info("analysis_completed", { projectId, versionId: version.id, score: analysis.totalScore, rubric: rubric.version });
  return { snapshot, cached: false };
}

export interface ExportResult {
  id: string;
  filename: string;
  mimeType: string;
  validation: ExportValidation;
  downloadUrl: string;
  expiresAt: string;
}

export async function exportProjectResume(userId: string, projectId: string, format: ExportFormat): Promise<ExportResult> {
  const version = await getLatestVersion(userId, projectId);
  if (!version) throw notFound("This project has no resume version to export.");
  const generated = await generateExport(version.content, format);
  if (!generated.validation.ok) {
    logger.error("export_validation_failed", { projectId, format, checks: generated.validation.checks.filter((check) => !check.ok).map((check) => check.label) });
    throw new AppError("export_invalid", "The generated file did not pass validation, so it was not made available. Please review the resume content and try again.", 500, generated.validation);
  }
  const key = buildObjectKey(`exports/${projectId}`, generated.filename);
  await putObject(key, generated.bytes, generated.mimeType);
  const expiresAt = new Date(Date.now() + getServerConfig().exportTtlHours * 3600 * 1000);
  const saved = await saveExportFile(userId, projectId, { resumeVersionId: version.id, format, storageKey: key, expiresAt });
  logger.info("export_created", { projectId, format, bytes: generated.bytes.byteLength });
  return {
    id: saved.id,
    filename: generated.filename,
    mimeType: generated.mimeType,
    validation: generated.validation,
    downloadUrl: `/api/exports/${saved.id}/download`,
    expiresAt: expiresAt.toISOString(),
  };
}

export async function sendEmail(input: { to: string; subject: string; html: string }): Promise<boolean> {
  const config = getServerConfig();
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) return false;
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({ from: config.email.from, to: [input.to], subject: input.subject, html: input.html }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) {
      logger.warn("email_send_failed", { status: response.status });
      return false;
    }
    return true;
  } catch (error) {
    logger.warn("email_send_error", { message: error instanceof Error ? error.message : String(error) });
    return false;
  }
}

export { MAX_UPLOAD_BYTES };
