import type {
  AnalysisSnapshot,
  AppConfig,
  ExportFormat,
  ExportValidation,
  JobDescription,
  ParseJobResponse,
  ParseResumeResponse,
  ProjectDetail,
  ProjectSummary,
  ResumeVersion,
  RewriteRequest,
  RewriteResponse,
  SaveJobInput,
  SaveVersionInput,
  User,
} from "../schemas/api";
import type { JobMetadata } from "../schemas/job";

/** Typed client for the JSON API. Errors are normalized to ApiError. */

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details?: unknown;

  constructor(message: string, code = "request_failed", status = 500, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !(init.body instanceof FormData) && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }
  const response = await fetch(path, { ...init, headers, credentials: "same-origin" });
  const contentType = response.headers.get("content-type") ?? "";
  const payload: unknown = contentType.includes("application/json") ? await response.json() : await response.text();
  if (!response.ok) {
    const error =
      typeof payload === "object" && payload !== null && "error" in payload
        ? (payload as { error: { code?: string; message?: string; details?: unknown } }).error
        : null;
    throw new ApiError(error?.message ?? "The request failed. Please try again.", error?.code ?? "request_failed", response.status, error?.details);
  }
  return payload as T;
}

const jsonBody = (value: unknown): RequestInit => ({ method: "POST", body: JSON.stringify(value) });

// Configuration & health ----------------------------------------------------
export const getConfig = () => request<AppConfig>("/api/config");
export const getHealth = () => request<{ status: string; database: { connected: boolean; schema: boolean } }>("/api/health");

// Auth ----------------------------------------------------------------------
export const getMe = () => request<{ user: User }>("/api/auth/me");
export const register = (input: { email: string; password: string }) => request<{ user: User }>("/api/auth/register", jsonBody(input));
export const login = (input: { email: string; password: string }) => request<{ user: User }>("/api/auth/login", jsonBody(input));
export const logout = () => request<{ ok: boolean }>("/api/auth/logout", { method: "POST" });
export const forgotPassword = (email: string) =>
  request<{ ok: boolean; emailSent: boolean; emailConfigured: boolean; debugResetUrl?: string; message: string }>(
    "/api/auth/forgot-password",
    jsonBody({ email }),
  );
export const resetPassword = (input: { token: string; password: string }) => request<{ ok: boolean }>("/api/auth/reset-password", jsonBody(input));
export const deleteAccount = (password: string) => request<{ ok: boolean }>("/api/auth/me", { method: "DELETE", body: JSON.stringify({ password }) });

// Projects ------------------------------------------------------------------
export const listProjects = () => request<{ projects: ProjectSummary[] }>("/api/projects");
export const createProject = (input: { name: string; targetJobTitle?: string; companyName?: string }) =>
  request<{ project: ProjectSummary }>("/api/projects", jsonBody(input));
export const getProject = (id: string) => request<{ project: ProjectDetail }>(`/api/projects/${id}`);
export const updateProject = (id: string, patch: { name?: string; targetJobTitle?: string; companyName?: string; archived?: boolean }) =>
  request<{ project: ProjectSummary }>(`/api/projects/${id}`, { method: "PATCH", body: JSON.stringify(patch) });
export const deleteProject = (id: string) => request<{ ok: boolean }>(`/api/projects/${id}`, { method: "DELETE" });
export const duplicateProject = (id: string) => request<{ project: ProjectSummary }>(`/api/projects/${id}/duplicate`, { method: "POST" });

// Resume --------------------------------------------------------------------
export function uploadResumeFile(projectId: string, file: File) {
  const form = new FormData();
  form.append("file", file);
  return request<{ document: ParseResumeResponse["document"]; version: ResumeVersion }>(`/api/projects/${projectId}/resume`, {
    method: "POST",
    body: form,
  });
}
export const uploadResumeText = (projectId: string, text: string) =>
  request<{ document: ParseResumeResponse["document"]; version: ResumeVersion }>(`/api/projects/${projectId}/resume`, jsonBody({ text }));
export const originalFileUrl = (projectId: string) => `/api/projects/${projectId}/resume/original`;

// Job description -----------------------------------------------------------
export const parseJob = (text: string, metadata?: Partial<JobMetadata>) =>
  request<ParseJobResponse>("/api/parse-job", jsonBody({ text, metadata }));
export const saveJob = (projectId: string, input: SaveJobInput) =>
  request<{ jobDescription: JobDescription }>(`/api/projects/${projectId}/job`, { method: "PUT", body: JSON.stringify(input) });

// Versions ------------------------------------------------------------------
export const listVersions = (projectId: string) => request<{ versions: ResumeVersion[] }>(`/api/projects/${projectId}/versions`);
export const saveVersion = (projectId: string, input: SaveVersionInput) =>
  request<{ version: ResumeVersion; created: boolean }>(`/api/projects/${projectId}/versions`, jsonBody(input));
export const restoreVersion = (projectId: string, versionId: string) =>
  request<{ version: ResumeVersion }>(`/api/projects/${projectId}/versions/${versionId}/restore`, { method: "POST" });

// Analysis ------------------------------------------------------------------
export const listAnalyses = (projectId: string) => request<{ analyses: AnalysisSnapshot[] }>(`/api/projects/${projectId}/analyses`);
export const runAnalysis = (projectId: string, options: { useAi?: boolean } = {}) =>
  request<{ snapshot: AnalysisSnapshot; cached: boolean }>(`/api/projects/${projectId}/analyses`, jsonBody(options));

// Rewrite -------------------------------------------------------------------
export const rewrite = (input: RewriteRequest) => request<RewriteResponse>("/api/rewrite", jsonBody(input));

// Exports -------------------------------------------------------------------
export interface ExportResult {
  id: string;
  filename: string;
  mimeType: string;
  validation: ExportValidation;
  downloadUrl: string;
  expiresAt: string;
}
export const exportResume = (projectId: string, format: ExportFormat) =>
  request<{ export: ExportResult }>(`/api/projects/${projectId}/exports`, jsonBody({ format }));
