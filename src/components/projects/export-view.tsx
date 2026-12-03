"use client";

import { CheckCircle2, Download, FileText, Loader2, ShieldAlert } from "lucide-react";
import { useState } from "react";
import { ApiError, exportResume, originalFileUrl, type ExportResult } from "@/lib/client/api";
import type { ExportFormat, ProjectDetail } from "@/lib/schemas/api";
import { SECTION_LABELS } from "@/lib/schemas/resume";
import { formatDateTime } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/misc";
import { ResumePreview } from "@/components/resume/resume-preview";

const STANDARD_TYPES = new Set(["summary", "skills", "experience", "education", "projects", "certifications"]);

export function ExportView({ project }: { project: ProjectDetail }) {
  const [busy, setBusy] = useState<ExportFormat | null>(null);
  const [result, setResult] = useState<ExportResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const version = project.latestVersion;
  const analysis = project.latestAnalysis;
  if (!version) {
    return (
      <Alert variant="warning">
        This project does not have a resume version yet. Add a resume first, then export.
      </Alert>
    );
  }

  const resume = version.content;
  const visible = resume.sections.filter((section) => section.visible);
  const hiddenCount = resume.sections.length - visible.length;
  const gaps = analysis ? analysis.requirementMatches.filter((match) => match.required && (match.status === "missing" || match.status === "partial")) : [];
  const checklist = [
    {
      label: "Contact email present",
      ok: resume.basics.email.trim().length > 0,
      detail: resume.basics.email.trim().length > 0 ? resume.basics.email : "Add an email address in the editor so employers can reach you.",
    },
    {
      label: "Standard section headings",
      ok: visible.every((section) => STANDARD_TYPES.has(section.type)),
      detail: visible.every((section) => STANDARD_TYPES.has(section.type))
        ? visible.map((section) => section.title).join(", ")
        : "Some custom sections may not be recognized by parsers. Standard headings are safest.",
    },
    {
      label: "Single-column, ATS-friendly template",
      ok: true,
      detail: "No tables, columns, text boxes, icons or images. Essential content is plain text.",
    },
    {
      label: "Hidden sections excluded",
      ok: true,
      detail: hiddenCount > 0 ? `${hiddenCount} hidden section${hiddenCount === 1 ? " is" : "s are"} left out of the export.` : "All sections are included.",
    },
    {
      label: "Original upload preserved",
      ok: Boolean(project.document),
      detail: project.document ? `Your original ${project.document.filename} is kept unchanged and can be downloaded.` : "No original file was uploaded for this project.",
    },
  ];

  const generate = async (format: ExportFormat) => {
    setBusy(format);
    setError(null);
    setResult(null);
    try {
      const response = await exportResume(project.id, format);
      setResult(response.export);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "The export failed. Please try again.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Export preview</h2>
            <p className="text-sm text-slate-600">
              Version {version.versionNumber} · saved {formatDateTime(version.createdAt)}. The exported file contains exactly what you see here.
            </p>
          </div>
          <Badge variant="outline">Template: Classic single-column</Badge>
        </div>
        <ResumePreview resume={resume} />
      </div>

      <aside className="space-y-4 lg:sticky lg:top-20">
        <Card>
          <CardHeader>
            <CardTitle>Download</CardTitle>
            <CardDescription>Each file is generated from the saved version, then re-opened and checked before it is offered.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <Button onClick={() => generate("pdf")} disabled={busy !== null}>
                {busy === "pdf" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Download className="h-4 w-4" aria-hidden="true" />}
                PDF
              </Button>
              <Button variant="outline" onClick={() => generate("docx")} disabled={busy !== null}>
                {busy === "docx" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <FileText className="h-4 w-4" aria-hidden="true" />}
                DOCX
              </Button>
            </div>
            {error ? <Alert variant="danger">{error}</Alert> : null}
            {result ? (
              <div className="space-y-3 rounded-lg border border-slate-200 p-3">
                <p className="text-sm font-medium text-slate-900">Validation passed</p>
                <ul className="space-y-1.5">
                  {result.validation.checks.map((check) => (
                    <li key={check.label} className="flex items-start gap-2 text-xs text-slate-700">
                      <CheckCircle2 className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${check.ok ? "text-emerald-600" : "text-rose-600"}`} aria-hidden="true" />
                      <span>
                        <span className="font-medium">{check.label}:</span> {check.detail}
                      </span>
                    </li>
                  ))}
                </ul>
                <Button className="w-full" asChild>
                  <a href={result.downloadUrl} download={result.filename}>
                    <Download className="h-4 w-4" aria-hidden="true" />
                    Download {result.filename}
                  </a>
                </Button>
                <p className="text-xs text-slate-500">This download link is private to your account and expires {formatDateTime(result.expiresAt)}.</p>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Final checklist</CardTitle>
            <CardDescription>Review these before you submit.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2.5">
              {checklist.map((item) => (
                <li key={item.label} className="flex items-start gap-2">
                  {item.ok ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                  ) : (
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                  )}
                  <div>
                    <p className="text-sm font-medium text-slate-800">{item.label}</p>
                    <p className="text-xs text-slate-600">{item.detail}</p>
                  </div>
                </li>
              ))}
            </ul>
            {project.document ? (
              <Button variant="outline" size="sm" className="mt-3 w-full" asChild>
                <a href={originalFileUrl(project.id)}>Download original upload</a>
              </Button>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Remaining gaps</CardTitle>
            <CardDescription>
              {analysis
                ? "Required items that are still only partially matched or not shown in this version. “Not shown” means the evidence is missing from the document — not that you lack the skill."
                : "Run an analysis to see which requirements are still unsupported."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!analysis ? (
              <p className="text-sm text-slate-600">No analysis is available for this project.</p>
            ) : gaps.length === 0 ? (
              <p className="text-sm text-slate-600">Every required item has at least some supporting evidence.</p>
            ) : (
              <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
                {gaps.slice(0, 15).map((gap) => (
                  <li key={gap.requirementId}>
                    {gap.requirementText} <span className="text-xs text-slate-500">({gap.status === "missing" ? "not shown" : "partially matched"})</span>
                  </li>
                ))}
              </ul>
            )}
            {visible.some((section) => !STANDARD_TYPES.has(section.type)) ? (
              <p className="mt-3 text-xs text-slate-500">Custom sections: {visible.filter((section) => !STANDARD_TYPES.has(section.type)).map((section) => section.title || SECTION_LABELS[section.type]).join(", ")}</p>
            ) : null}
          </CardContent>
        </Card>
      </aside>
    </div>
  );
}
