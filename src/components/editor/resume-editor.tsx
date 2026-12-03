"use client";

import { Check, Download, History, Loader2, Plus, Redo2, RefreshCw, Save, Undo2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useReducer, useState } from "react";
import { ApiError, listVersions, runAnalysis, saveVersion } from "@/lib/client/api";
import type { ProjectDetail, ResumeVersion } from "@/lib/schemas/api";
import type { Recommendation } from "@/lib/schemas/analysis";
import type { Resume, SectionType } from "@/lib/schemas/resume";
import { SECTION_LABELS, SECTION_TYPES } from "@/lib/schemas/resume";
import { createEmptyResume, findBullet, findSectionById } from "@/lib/resume/operations";
import { formatRelativeTime } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Alert } from "@/components/ui/misc";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScoreRing } from "@/components/analysis/panels";
import { scoreBarColor } from "@/components/analysis/labels";
import { ResumePreview } from "@/components/resume/resume-preview";
import { SectionCard, type ChangeFn } from "./editor-parts";
import { addSection, contentHash, setBasics, setBulletText, setSummary } from "./editor-utils";
import { HistoryDialog } from "./history-dialog";
import { RewriteDialog, useRewrite } from "./rewrite-dialog";

interface HistoryState {
  past: Resume[];
  present: Resume;
  future: Resume[];
  lastKey: string;
  lastTime: number;
}

type Action =
  | { type: "change"; key: string; update: (resume: Resume) => Resume }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "replace"; resume: Resume; key: string };

const HISTORY_LIMIT = 60;

function reducer(state: HistoryState, action: Action): HistoryState {
  switch (action.type) {
    case "change": {
      const next = action.update(state.present);
      if (next === state.present) return state;
      const now = Date.now();
      // Consecutive keystrokes in the same field collapse into one undo step.
      const coalesce = state.lastKey === action.key && now - state.lastTime < 900;
      return {
        past: coalesce ? state.past : [...state.past.slice(-(HISTORY_LIMIT - 1)), state.present],
        present: next,
        future: [],
        lastKey: action.key,
        lastTime: now,
      };
    }
    case "undo": {
      if (state.past.length === 0) return state;
      const previous = state.past[state.past.length - 1];
      return {
        past: state.past.slice(0, -1),
        present: previous,
        future: [state.present, ...state.future].slice(0, HISTORY_LIMIT),
        lastKey: "",
        lastTime: 0,
      };
    }
    case "redo": {
      if (state.future.length === 0) return state;
      const [next, ...rest] = state.future;
      return {
        past: [...state.past.slice(-(HISTORY_LIMIT - 1)), state.present],
        present: next,
        future: rest,
        lastKey: "",
        lastTime: 0,
      };
    }
    case "replace":
      return {
        past: [...state.past.slice(-(HISTORY_LIMIT - 1)), state.present],
        present: action.resume,
        future: [],
        lastKey: action.key,
        lastTime: Date.now(),
      };
  }
}

const BASICS_FIELDS: { key: keyof Resume["basics"]; label: string; type?: string }[] = [
  { key: "fullName", label: "Full name" },
  { key: "headline", label: "Headline" },
  { key: "email", label: "Email", type: "email" },
  { key: "phone", label: "Phone", type: "tel" },
  { key: "location", label: "Location" },
  { key: "linkedin", label: "LinkedIn" },
  { key: "github", label: "GitHub" },
  { key: "website", label: "Website" },
];

export function ResumeEditor({ project, focusId }: { project: ProjectDetail; focusId?: string }) {
  const router = useRouter();
  const initial = useMemo(() => project.latestVersion?.content ?? createEmptyResume(), [project.latestVersion]);
  const [state, dispatch] = useReducer(reducer, undefined, (): HistoryState => ({ past: [], present: initial, future: [], lastKey: "", lastTime: 0 }));
  const present = state.present;

  const [savedHash, setSavedHash] = useState(() => contentHash(initial));
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(project.latestVersion?.createdAt ?? null);
  const [view, setView] = useState<"edit" | "preview">("edit");
  const rewrite = useRewrite();
  const [historyOpen, setHistoryOpen] = useState(false);
  const [versions, setVersions] = useState<ResumeVersion[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [addType, setAddType] = useState<SectionType>("custom");

  const hash = useMemo(() => contentHash(present), [present]);
  const dirty = hash !== savedHash;

  const change = useCallback<ChangeFn>((key, update) => dispatch({ type: "change", key, update }), []);

  const save = useCallback(
    async (resume: Resume, label?: string): Promise<ResumeVersion | null> => {
      setSaving(true);
      setSaveError(null);
      try {
        const result = await saveVersion(project.id, { content: resume, createdBy: "user", label });
        setSavedHash(contentHash(resume));
        setLastSavedAt(result.version.createdAt);
        if (result.created) setVersions((current) => [result.version, ...current]);
        return result.version;
      } catch (caught) {
        setSaveError(caught instanceof ApiError ? caught.message : "Could not save your changes.");
        return null;
      } finally {
        setSaving(false);
      }
    },
    [project.id],
  );

  // Debounced autosave: every edit is persisted as a version after a short pause.
  useEffect(() => {
    if (!dirty) return;
    const timer = setTimeout(() => {
      void save(present);
    }, 2000);
    return () => clearTimeout(timer);
  }, [dirty, present, savedHash, save]);

  useEffect(() => {
    if (!focusId) return;
    const element = document.getElementById(`bullet-${focusId}`) ?? document.getElementById(`section-${focusId}`);
    if (!element) return;
    element.scrollIntoView({ behavior: "smooth", block: "center" });
    element.classList.add("ring-2", "ring-indigo-500");
    const timer = setTimeout(() => element.classList.remove("ring-2", "ring-indigo-500"), 2500);
    return () => clearTimeout(timer);
  }, [focusId]);

  const openHistory = () => {
    setHistoryOpen(true);
    setHistoryLoading(true);
    setHistoryError(null);
    listVersions(project.id)
      .then((result) => setVersions(result.versions))
      .catch((caught: unknown) => setHistoryError(caught instanceof ApiError ? caught.message : "Could not load version history."))
      .finally(() => setHistoryLoading(false));
  };

  const reassess = async () => {
    setAnalyzing(true);
    setAnalyzeError(null);
    try {
      if (dirty) {
        const version = await save(present, "Before reassessment");
        if (!version) {
          setAnalyzing(false);
          return;
        }
      }
      await runAnalysis(project.id);
      router.push(`/projects/${project.id}/reassessment`);
    } catch (caught) {
      setAnalyzeError(caught instanceof ApiError ? caught.message : "The analysis failed. Please try again.");
      setAnalyzing(false);
    }
  };

  const applyRecommendation = (recommendation: Recommendation) => {
    if (!recommendation.rewrite || !recommendation.targetId) return;
    const targetId = recommendation.targetId;
    const bullet = findBullet(present, targetId);
    if (bullet) {
      change(`bullet:${targetId}`, (resume) => setBulletText(resume, bullet.section.id, bullet.entryId ?? null, targetId, recommendation.rewrite!.proposed, "ai"));
      return;
    }
    const section = findSectionById(present, targetId);
    if (section && section.type === "summary") {
      change(`summary:${targetId}`, (resume) => setSummary(resume, targetId, recommendation.rewrite!.proposed));
    }
  };

  const jumpTo = (targetId: string | null) => {
    if (!targetId) return;
    setView("edit");
    const element = document.getElementById(`bullet-${targetId}`) ?? document.getElementById(`section-${targetId}`);
    element?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const analysis = project.latestAnalysis;
  const stale = Boolean(analysis && project.latestVersion && analysis.resumeVersionId !== project.latestVersion.id);
  const jobTitle = project.jobDescription?.requirements.title ?? project.targetJobTitle ?? null;
  const availableTypes = SECTION_TYPES.filter((type) => type === "custom" || !present.sections.some((section) => section.type === type));

  const statusLabel = saving ? "Saving…" : saveError ? "Not saved" : dirty ? "Unsaved changes" : lastSavedAt ? `Saved ${formatRelativeTime(lastSavedAt)}` : "Saved";

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
      <div className="space-y-4">
        <div className="sticky top-14 z-30 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white/95 p-3 shadow-xs backdrop-blur">
          <Tabs value={view} onValueChange={(value) => setView(value as "edit" | "preview")}>
            <TabsList>
              <TabsTrigger value="edit">Edit</TabsTrigger>
              <TabsTrigger value="preview">Preview</TabsTrigger>
            </TabsList>
          </Tabs>
          <Button variant="outline" size="icon" aria-label="Undo" disabled={state.past.length === 0} onClick={() => dispatch({ type: "undo" })}>
            <Undo2 className="h-4 w-4" />
          </Button>
          <Button variant="outline" size="icon" aria-label="Redo" disabled={state.future.length === 0} onClick={() => dispatch({ type: "redo" })}>
            <Redo2 className="h-4 w-4" />
          </Button>
          <Button variant="outline" size="sm" onClick={openHistory}>
            <History className="h-4 w-4" aria-hidden="true" />
            History
          </Button>
          <span
            role="status"
            className={`ml-auto flex items-center gap-1.5 text-xs ${saveError ? "font-medium text-rose-600" : dirty ? "text-amber-700" : "text-slate-500"}`}
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : dirty ? null : <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />}
            {statusLabel}
          </span>
          <Button variant="outline" size="sm" disabled={!dirty || saving} onClick={() => void save(present)}>
            <Save className="h-4 w-4" aria-hidden="true" />
            Save now
          </Button>
          <Button size="sm" onClick={reassess} disabled={analyzing || saving}>
            {analyzing ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <RefreshCw className="h-4 w-4" aria-hidden="true" />}
            {analyzing ? "Reassessing…" : "Save & reassess"}
          </Button>
        </div>

        {saveError ? (
          <Alert variant="danger">
            {saveError}{" "}
            <button type="button" className="underline" onClick={() => void save(present)}>
              Retry
            </button>
          </Alert>
        ) : null}
        {analyzeError ? <Alert variant="danger">{analyzeError}</Alert> : null}

        {view === "preview" ? (
          <ResumePreview resume={present} />
        ) : (
          <>
            <Card>
              <CardHeader>
                <CardTitle>Contact details</CardTitle>
                <CardDescription>Standard contact fields that parsers look for first.</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-3 sm:grid-cols-2">
                {BASICS_FIELDS.map((field) => (
                  <div key={field.key}>
                    <label htmlFor={`basics-${field.key}`} className="mb-1 block text-xs font-medium text-slate-600">
                      {field.label}
                    </label>
                    <Input
                      id={`basics-${field.key}`}
                      type={field.type ?? "text"}
                      value={present.basics[field.key]}
                      onChange={(event) => change(`basics:${field.key}`, (resume) => setBasics(resume, field.key, event.target.value))}
                    />
                  </div>
                ))}
              </CardContent>
            </Card>

            {present.sections.map((section, index) => (
              <SectionCard
                key={section.id}
                section={section}
                index={index}
                total={present.sections.length}
                change={change}
                onRewrite={rewrite.start}
                jobTitle={jobTitle}
              />
            ))}

            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-slate-300 p-4">
              <label htmlFor="add-section" className="text-sm font-medium text-slate-700">
                Add a section
              </label>
              <select
                id="add-section"
                className="h-10 rounded-lg border border-slate-300 bg-white px-2 text-sm"
                value={availableTypes.includes(addType) ? addType : availableTypes[0]}
                onChange={(event) => setAddType(event.target.value as SectionType)}
              >
                {availableTypes.map((type) => (
                  <option key={type} value={type}>
                    {SECTION_LABELS[type]}
                  </option>
                ))}
              </select>
              <Button
                variant="outline"
                onClick={() => {
                  const type = availableTypes.includes(addType) ? addType : availableTypes[0];
                  if (type) change(`addsection:${type}`, (resume) => addSection(resume, type));
                }}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add
              </Button>
            </div>
          </>
        )}
      </div>

      <aside className="space-y-4 lg:sticky lg:top-20">
        <Card>
          <CardHeader>
            <CardTitle>Score &amp; progress</CardTitle>
            <CardDescription>{analysis ? (stale ? "From an earlier version — reassess to update." : "Latest analysis of this resume.") : "No analysis yet."}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {analysis ? (
              <>
                <div className="flex items-center gap-4">
                  <ScoreRing score={analysis.totalScore} size={96} />
                  <div className="min-w-0">
                    <Badge variant="outline">Confidence: {analysis.confidence}</Badge>
                    <p className="mt-2 text-xs text-slate-600">Estimated ATS Compatibility — a product heuristic, not an employer&apos;s ATS.</p>
                  </div>
                </div>
                <ul className="space-y-2">
                  {analysis.categories.map((category) => (
                    <li key={category.key}>
                      <div className="flex justify-between text-xs text-slate-600">
                        <span className="truncate pr-2">{category.label}</span>
                        <span className="tabular-nums">{category.score === null ? "—" : Math.round(category.score)}</span>
                      </div>
                      <Progress className="mt-1 h-1.5" value={category.score ?? 0} indicatorClassName={scoreBarColor(category.score)} label={category.label} />
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="text-sm text-slate-600">Save your resume and run an analysis to see the estimated match.</p>
            )}
            <div className="flex flex-col gap-2">
              <Button onClick={reassess} disabled={analyzing || saving}>
                {analyzing ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <RefreshCw className="h-4 w-4" aria-hidden="true" />}
                Save &amp; reassess
              </Button>
              <Button variant="outline" asChild>
                <Link href={`/projects/${project.id}/export`}>
                  <Download className="h-4 w-4" aria-hidden="true" />
                  Preview &amp; export
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>

        {analysis && analysis.recommendations.length > 0 ? (
          <Card>
            <CardHeader>
              <CardTitle>Top suggestions</CardTitle>
              <CardDescription>Apply a rewrite to review it in the editor — nothing changes without you.</CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="space-y-3">
                {analysis.recommendations.slice(0, 5).map((recommendation) => (
                  <li key={recommendation.id} className="rounded-lg border border-slate-200 p-3">
                    <p className="text-sm font-medium text-slate-900">{recommendation.title}</p>
                    <p className="mt-1 text-xs text-slate-600">{recommendation.action}</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {recommendation.rewrite && recommendation.targetId ? (
                        <Button size="sm" variant="outline" onClick={() => applyRecommendation(recommendation)}>
                          Apply rewrite
                        </Button>
                      ) : null}
                      {recommendation.targetId ? (
                        <Button size="sm" variant="ghost" onClick={() => jumpTo(recommendation.targetId)}>
                          Show in editor
                        </Button>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        ) : null}
      </aside>

      <RewriteDialog state={rewrite.state} onClose={rewrite.close} onSelect={rewrite.select} onDraftChange={rewrite.setDraft} />
      <HistoryDialog
        projectId={project.id}
        open={historyOpen}
        versions={versions}
        loading={historyLoading}
        error={historyError}
        onOpenChange={setHistoryOpen}
        onRestored={(version) => {
          dispatch({ type: "replace", resume: version.content, key: `restore:${version.id}` });
          setSavedHash(contentHash(version.content));
          setLastSavedAt(version.createdAt);
        }}
      />
    </div>
  );
}
