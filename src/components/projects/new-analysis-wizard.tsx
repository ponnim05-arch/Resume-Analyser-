"use client";

import { CheckCircle2, FileText, FileUp, Loader2, Plus, Sparkles, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import {
  ApiError,
  createProject,
  parseJob,
  runAnalysis,
  saveJob,
  updateProject,
  uploadResumeFile,
  uploadResumeText,
} from "@/lib/client/api";
import type { ProjectSummary, ResumeDocument } from "@/lib/schemas/api";
import type { JobMetadata, JobRequirements, Requirement, RequirementKind } from "@/lib/schemas/job";
import type { Resume, Section } from "@/lib/schemas/resume";
import { SECTION_LABELS } from "@/lib/schemas/resume";
import { formatBytes, uid } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Alert } from "@/components/ui/misc";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

const KIND_OPTIONS: { value: RequirementKind; label: string }[] = [
  { value: "skill", label: "Skill" },
  { value: "qualification", label: "Qualification" },
  { value: "responsibility", label: "Responsibility" },
  { value: "experience", label: "Experience" },
  { value: "education", label: "Education" },
];

const EXTRACTION_LABEL: Record<ResumeDocument["extractionStatus"], { label: string; variant: "success" | "warning" | "danger" | "secondary" }> = {
  ok: { label: "Extracted cleanly", variant: "success" },
  partial: { label: "Extracted with warnings", variant: "warning" },
  needs_ocr: { label: "No readable text found", variant: "danger" },
  manual: { label: "Pasted text", variant: "secondary" },
  failed: { label: "Extraction failed", variant: "danger" },
};

function sectionSummary(section: Section): string {
  switch (section.type) {
    case "summary":
      return `${section.content.split(/\s+/).filter(Boolean).length} words`;
    case "skills":
      return `${section.groups.reduce((sum, group) => sum + group.items.length, 0)} skills in ${section.groups.length} group${section.groups.length === 1 ? "" : "s"}`;
    case "experience":
    case "projects":
    case "education":
      return `${section.entries.length} entr${section.entries.length === 1 ? "y" : "ies"}`;
    case "certifications":
      return `${section.entries.length} certification${section.entries.length === 1 ? "" : "s"}`;
    case "custom":
      return `${section.bullets.length} bullet${section.bullets.length === 1 ? "" : "s"}`;
  }
}

export function NewAnalysisWizard({ maxUploadBytes, existingProject }: { maxUploadBytes: number; existingProject?: ProjectSummary }) {
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<1 | 2 | 3>(existingProject ? 2 : 1);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  // Step 1 – project
  const [name, setName] = useState("");
  const [targetJobTitle, setTargetJobTitle] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [project, setProject] = useState<ProjectSummary | null>(existingProject ?? null);

  // Step 2 – resume
  const [uploadMode, setUploadMode] = useState<"file" | "text">("file");
  const [file, setFile] = useState<File | null>(null);
  const [pastedText, setPastedText] = useState("");
  const [ingested, setIngested] = useState<{ document: ResumeDocument; resume: Resume } | null>(null);

  // Step 3 – job description
  const [jobText, setJobText] = useState("");
  const [jobMeta, setJobMeta] = useState<JobMetadata>({ company: "", title: "", experienceLevel: "", url: "" });
  const [parsed, setParsed] = useState<JobRequirements | null>(null);
  const [requirements, setRequirements] = useState<Requirement[]>([]);

  const fail = (caught: unknown) => {
    setError(caught instanceof ApiError ? caught.message : "Something went wrong. Please try again.");
  };

  // ---------------------------------------------------------------- step 1
  const submitProject = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError("Give the project a name, for example “Data Analyst — Acme”.");
      return;
    }
    setBusy("project");
    try {
      const result = await createProject({ name: name.trim(), targetJobTitle: targetJobTitle.trim(), companyName: companyName.trim() });
      setProject(result.project);
      setStep(2);
    } catch (caught) {
      fail(caught);
    } finally {
      setBusy(null);
    }
  };

  // ---------------------------------------------------------------- step 2
  const chooseFile = (selected: File | null) => {
    setError(null);
    if (!selected) {
      setFile(null);
      return;
    }
    const extension = selected.name.slice(selected.name.lastIndexOf(".")).toLowerCase();
    if (extension !== ".pdf" && extension !== ".docx") {
      setError("Only PDF (.pdf) and Word (.docx) files are supported.");
      setFile(null);
      return;
    }
    if (selected.size > maxUploadBytes) {
      setError(`The file is larger than ${formatBytes(maxUploadBytes)}. Please upload a smaller file.`);
      setFile(null);
      return;
    }
    setFile(selected);
  };

  const submitResume = async () => {
    if (!project) return;
    setError(null);
    setBusy("resume");
    try {
      const result =
        uploadMode === "file"
          ? file
            ? await uploadResumeFile(project.id, file)
            : (() => {
                throw new ApiError("Choose a PDF or DOCX file first.", "missing_file", 400);
              })()
          : await uploadResumeText(project.id, pastedText);
      setIngested({ document: result.document, resume: result.version.content });
    } catch (caught) {
      fail(caught);
    } finally {
      setBusy(null);
    }
  };

  // ---------------------------------------------------------------- step 3
  const extractRequirements = async () => {
    setError(null);
    if (jobText.trim().length < 20) {
      setError("Paste the full job description (at least a couple of sentences).");
      return;
    }
    setBusy("parse");
    try {
      const result = await parseJob(jobText, jobMeta);
      setParsed(result.requirements);
      setRequirements(result.requirements.requirements);
    } catch (caught) {
      fail(caught);
    } finally {
      setBusy(null);
    }
  };

  const updateRequirement = (id: string, patch: Partial<Requirement>) => {
    setRequirements((current) => current.map((item) => (item.id === id ? { ...item, ...patch, source: "user", confidence: "high" } : item)));
  };

  const saveAndAnalyze = async () => {
    if (!project) return;
    setError(null);
    if (jobText.trim().length < 20) {
      setError("Paste the full job description first.");
      return;
    }
    setBusy("analyze");
    try {
      const corrected = parsed ? { ...parsed, requirements: requirements.filter((item) => item.text.trim().length > 0) } : undefined;
      await saveJob(project.id, { rawText: jobText, metadata: jobMeta, requirements: corrected });
      const patch: { targetJobTitle?: string; companyName?: string } = {};
      if (!project.targetJobTitle && jobMeta.title.trim()) patch.targetJobTitle = jobMeta.title.trim();
      if (!project.companyName && jobMeta.company.trim()) patch.companyName = jobMeta.company.trim();
      if (Object.keys(patch).length > 0) await updateProject(project.id, patch);
      await runAnalysis(project.id);
      router.push(`/projects/${project.id}`);
      router.refresh();
    } catch (caught) {
      fail(caught);
      setBusy(null);
    }
  };

  const steps = [
    { number: 1, title: "Project" },
    { number: 2, title: "Resume" },
    { number: 3, title: "Job description" },
  ].filter((item) => !(existingProject && item.number === 1));

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <ol className="flex items-center gap-2" aria-label="Progress">
        {steps.map((item) => {
          const state = step === item.number ? "current" : step > item.number ? "done" : "upcoming";
          return (
            <li key={item.number} className="flex flex-1 items-center gap-2">
              <span
                aria-current={state === "current" ? "step" : undefined}
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                  state === "done" ? "bg-emerald-600 text-white" : state === "current" ? "bg-indigo-600 text-white" : "bg-slate-200 text-slate-600"
                }`}
              >
                {state === "done" ? <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> : item.number}
              </span>
              <span className={`text-sm ${state === "current" ? "font-semibold text-slate-900" : "text-slate-500"}`}>{item.title}</span>
              <span className="h-px flex-1 bg-slate-200" aria-hidden="true" />
            </li>
          );
        })}
      </ol>

      {error ? <Alert variant="danger">{error}</Alert> : null}

      {step === 1 ? (
        <Card>
          <CardHeader>
            <CardTitle>Name this analysis</CardTitle>
            <CardDescription>Create one project per role you are applying for. You can change these details later.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={submitProject} className="space-y-4">
              <Field label="Project name" htmlFor="project-name" hint="For example: “Junior Data Analyst — Acme”">
                <Input id="project-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={120} autoFocus required />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Target job title (optional)" htmlFor="target-title">
                  <Input id="target-title" value={targetJobTitle} onChange={(event) => setTargetJobTitle(event.target.value)} maxLength={160} />
                </Field>
                <Field label="Company (optional)" htmlFor="target-company">
                  <Input id="target-company" value={companyName} onChange={(event) => setCompanyName(event.target.value)} maxLength={160} />
                </Field>
              </div>
              <div className="flex justify-end">
                <Button type="submit" disabled={busy === "project"}>
                  {busy === "project" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
                  Continue
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {step === 2 && project ? (
        <Card>
          <CardHeader>
            <CardTitle>Add your resume</CardTitle>
            <CardDescription>
              PDF or DOCX, up to {formatBytes(maxUploadBytes)}. Your original file is stored unchanged; we only read it to extract text.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {ingested ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <FileText className="h-5 w-5 text-slate-500" aria-hidden="true" />
                  <span className="text-sm font-medium text-slate-900">{ingested.document.filename}</span>
                  <span className="text-xs text-slate-500">{formatBytes(ingested.document.fileSize)}</span>
                  {ingested.document.pageCount ? <span className="text-xs text-slate-500">{ingested.document.pageCount} pages</span> : null}
                  <Badge variant={EXTRACTION_LABEL[ingested.document.extractionStatus].variant}>{EXTRACTION_LABEL[ingested.document.extractionStatus].label}</Badge>
                </div>

                {ingested.document.warnings.length > 0 ? (
                  <Alert variant="warning" title="Please check the extraction">
                    <ul className="list-disc space-y-1 pl-5">
                      {ingested.document.warnings.map((warning) => (
                        <li key={`${warning.code}-${warning.message}`}>{warning.message}</li>
                      ))}
                    </ul>
                  </Alert>
                ) : null}

                {ingested.document.extractionStatus === "needs_ocr" ? (
                  <Alert variant="danger" title="We could not read text from this file">
                    It looks like a scanned image. Use the “Paste text” tab to paste your resume text so the analysis has something to work with.
                  </Alert>
                ) : null}

                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Sections detected</h3>
                  <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                    {ingested.resume.sections.map((section) => (
                      <li key={section.id} className="flex items-center justify-between rounded-md border border-slate-200 px-3 py-2 text-sm">
                        <span className="font-medium text-slate-800">{section.title || SECTION_LABELS[section.type]}</span>
                        <span className="text-xs text-slate-500">{sectionSummary(section)}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-xs text-slate-500">You can fix anything that was misread in the editor after the analysis.</p>
                </div>

                <details className="rounded-lg border border-slate-200">
                  <summary className="cursor-pointer px-3 py-2 text-sm font-medium text-slate-700">Preview extracted text</summary>
                  <pre className="max-h-72 overflow-auto whitespace-pre-wrap px-3 pb-3 text-xs leading-relaxed text-slate-600">{ingested.document.extractedText}</pre>
                </details>

                <div className="flex flex-wrap justify-between gap-2">
                  <Button variant="outline" onClick={() => setIngested(null)}>
                    Choose a different file
                  </Button>
                  <Button onClick={() => setStep(3)} disabled={ingested.document.extractionStatus === "needs_ocr"}>
                    Looks right — continue
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <Tabs value={uploadMode} onValueChange={(value) => setUploadMode(value as "file" | "text")}>
                  <TabsList>
                    <TabsTrigger value="file">Upload file</TabsTrigger>
                    <TabsTrigger value="text">Paste text</TabsTrigger>
                  </TabsList>
                </Tabs>

                {uploadMode === "file" ? (
                  <div
                    className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-6 py-10 text-center"
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={(event) => {
                      event.preventDefault();
                      chooseFile(event.dataTransfer.files?.[0] ?? null);
                    }}
                  >
                    <FileUp className="h-8 w-8 text-slate-400" aria-hidden="true" />
                    <p className="mt-2 text-sm text-slate-700">Drag a PDF or DOCX here, or choose a file.</p>
                    <input
                      ref={fileInput}
                      id="resume-file"
                      type="file"
                      accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                      className="sr-only"
                      onChange={(event) => chooseFile(event.target.files?.[0] ?? null)}
                    />
                    <Button variant="outline" size="sm" className="mt-3" onClick={() => fileInput.current?.click()}>
                      Choose file
                    </Button>
                    {file ? (
                      <p className="mt-3 text-sm font-medium text-slate-800">
                        {file.name} <span className="font-normal text-slate-500">({formatBytes(file.size)})</span>
                      </p>
                    ) : null}
                  </div>
                ) : (
                  <Field label="Resume text" htmlFor="resume-text" hint="Paste the full text of your resume, including headings.">
                    <Textarea id="resume-text" className="min-h-64" value={pastedText} onChange={(event) => setPastedText(event.target.value)} />
                  </Field>
                )}

                <div className="flex justify-between gap-2">
                  {existingProject ? (
                    <Button variant="ghost" asChild>
                      <a href={`/projects/${project.id}`}>Cancel</a>
                    </Button>
                  ) : (
                    <Button variant="ghost" onClick={() => setStep(1)}>
                      Back
                    </Button>
                  )}
                  <Button onClick={submitResume} disabled={busy === "resume" || (uploadMode === "file" ? !file : pastedText.trim().length < 20)}>
                    {busy === "resume" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
                    {uploadMode === "file" ? "Upload and extract" : "Use pasted text"}
                  </Button>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      ) : null}

      {step === 3 && project ? (
        <Card>
          <CardHeader>
            <CardTitle>Add the job description</CardTitle>
            <CardDescription>Paste the complete posting. We will extract the requirements and let you correct them before scoring.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Field label="Job description" htmlFor="job-text" hint="Include responsibilities, qualifications and preferred skills for the best result.">
              <Textarea id="job-text" className="min-h-56" value={jobText} onChange={(event) => setJobText(event.target.value)} maxLength={60000} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Job title (optional)" htmlFor="job-title">
                <Input id="job-title" value={jobMeta.title} onChange={(event) => setJobMeta({ ...jobMeta, title: event.target.value })} maxLength={160} />
              </Field>
              <Field label="Company (optional)" htmlFor="job-company">
                <Input id="job-company" value={jobMeta.company} onChange={(event) => setJobMeta({ ...jobMeta, company: event.target.value })} maxLength={160} />
              </Field>
              <Field label="Experience level (optional)" htmlFor="job-level" hint="For example: Entry level, 0–2 years">
                <Input id="job-level" value={jobMeta.experienceLevel} onChange={(event) => setJobMeta({ ...jobMeta, experienceLevel: event.target.value })} maxLength={80} />
              </Field>
              <Field label="Job posting URL (optional)" htmlFor="job-url">
                <Input id="job-url" type="url" value={jobMeta.url} onChange={(event) => setJobMeta({ ...jobMeta, url: event.target.value })} maxLength={400} />
              </Field>
            </div>

            {!parsed ? (
              <div className="flex justify-between gap-2">
                <Button variant="ghost" onClick={() => setStep(2)}>
                  Back
                </Button>
                <Button onClick={extractRequirements} disabled={busy === "parse"}>
                  {busy === "parse" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
                  Extract requirements
                </Button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="rounded-lg border border-slate-200 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900">Review the requirements</h3>
                    <span className="text-xs text-slate-500">
                      {requirements.length} requirement{requirements.length === 1 ? "" : "s"} · {requirements.filter((item) => item.required).length} required
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">Edit the wording, change whether something is required, or remove anything that was misread.</p>

                  {parsed.quality.warnings.length > 0 ? (
                    <Alert variant="warning" className="mt-3" title="Job description quality">
                      <ul className="list-disc space-y-1 pl-5">
                        {parsed.quality.warnings.map((warning) => (
                          <li key={warning}>{warning}</li>
                        ))}
                      </ul>
                    </Alert>
                  ) : null}

                  <ul className="mt-3 space-y-2">
                    {requirements.map((requirement) => (
                      <li key={requirement.id} className="flex flex-col gap-2 rounded-md border border-slate-200 p-2 sm:flex-row sm:items-center">
                        <Input
                          aria-label="Requirement text"
                          value={requirement.text}
                          onChange={(event) => updateRequirement(requirement.id, { text: event.target.value })}
                          className="flex-1"
                        />
                        <div className="flex items-center gap-2">
                          <select
                            aria-label="Requirement type"
                            className="h-10 rounded-lg border border-slate-300 bg-white px-2 text-sm"
                            value={requirement.kind}
                            onChange={(event) => updateRequirement(requirement.id, { kind: event.target.value as RequirementKind })}
                          >
                            {KIND_OPTIONS.map((option) => (
                              <option key={option.value} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                          <label className="flex items-center gap-1.5 text-sm text-slate-700">
                            <input
                              type="checkbox"
                              className="h-4 w-4 rounded border-slate-300"
                              checked={requirement.required}
                              onChange={(event) => updateRequirement(requirement.id, { required: event.target.checked })}
                            />
                            Required
                          </label>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label="Remove requirement"
                            onClick={() => setRequirements((current) => current.filter((item) => item.id !== requirement.id))}
                          >
                            <Trash2 className="h-4 w-4 text-slate-500" />
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-3"
                    onClick={() =>
                      setRequirements((current) => [
                        ...current,
                        { id: uid(), text: "", kind: "skill", required: true, terms: [], source: "user", confidence: "high" },
                      ])
                    }
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Add requirement
                  </Button>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border border-slate-200 p-3">
                    <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Detected experience</h4>
                    <p className="mt-1 text-sm text-slate-700">
                      {parsed.experience?.minYears ? `${parsed.experience.minYears}+ years (${parsed.experience.raw})` : "No minimum years stated"}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-3">
                    <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Detected education</h4>
                    <p className="mt-1 text-sm text-slate-700">{parsed.education?.raw || "No education requirement stated"}</p>
                  </div>
                </div>

                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Key terms ({parsed.keywords.length})</h4>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {parsed.keywords.slice(0, 30).map((keyword) => (
                      <Badge key={keyword.term} variant="outline">
                        {keyword.term}
                      </Badge>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap justify-between gap-2">
                  <Button variant="ghost" onClick={() => setStep(2)} disabled={busy === "analyze"}>
                    Back
                  </Button>
                  <Button onClick={saveAndAnalyze} disabled={busy === "analyze"}>
                    {busy === "analyze" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Sparkles className="h-4 w-4" aria-hidden="true" />}
                    {busy === "analyze" ? "Analyzing…" : "Save and run analysis"}
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
