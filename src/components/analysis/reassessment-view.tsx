import { AlertTriangle, ArrowDownRight, ArrowUpRight, CheckCircle2, Minus } from "lucide-react";
import Link from "next/link";
import { compareAnalyses } from "@/lib/analysis/diff";
import { scoreBand } from "@/lib/analysis/scoring";
import type { AnalysisSnapshot, ProjectDetail } from "@/lib/schemas/api";
import type { MatchStatus } from "@/lib/schemas/analysis";
import { allBullets } from "@/lib/resume/operations";
import { formatDateTime } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/misc";
import { MissingSetup } from "@/components/projects/project-header";
import { STATUS_BADGE, deltaLabel } from "./labels";
import { ScoreRing } from "./panels";
import { RerunButton } from "./rerun-button";

function StatusChange({ from, to }: { from: MatchStatus | "new"; to: MatchStatus | "removed" }) {
  const label = (status: MatchStatus | "new" | "removed") =>
    status === "new" ? "New requirement" : status === "removed" ? "Removed from job" : STATUS_BADGE[status].label;
  return (
    <span className="flex flex-wrap items-center gap-1.5 text-xs">
      <Badge variant="outline">{label(from)}</Badge>
      <span aria-hidden="true">→</span>
      <Badge variant={to === "removed" ? "outline" : STATUS_BADGE[to].variant}>{label(to)}</Badge>
    </span>
  );
}

export function ReassessmentView({ project, analyses }: { project: ProjectDetail; analyses: AnalysisSnapshot[] }) {
  if (!project.latestVersion || !project.jobDescription) {
    return <MissingSetup projectId={project.id} needs={!project.latestVersion && !project.jobDescription ? "both" : !project.latestVersion ? "resume" : "job"} />;
  }
  const current = analyses[0] ?? null;
  const previous = analyses[1] ?? null;
  if (!current) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>No analysis yet</CardTitle>
          <CardDescription>Run the first analysis to create a baseline. Each later run is compared with the one before it.</CardDescription>
        </CardHeader>
        <CardContent>
          <RerunButton projectId={project.id} label="Run analysis" />
        </CardContent>
      </Card>
    );
  }

  const diff = compareAnalyses(previous, current);
  const band = scoreBand(current.totalScore);
  const aiBullets = allBullets(project.latestVersion.content).filter((ref) => ref.bullet.source === "ai").length;
  const clarityReduced =
    previous !== null && (current.readability.score < previous.readability.score || (diff.categoryDeltas.find((item) => item.key === "structure")?.delta ?? 0) < 0);
  const lostEvidence = diff.requirementChanges.filter((change) => change.to !== "removed" && change.to !== "matched" && change.from === "matched");

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="grid gap-6 p-6 lg:grid-cols-[auto_1fr_auto] lg:items-center">
          <ScoreRing score={current.totalScore} />
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Reassessment</p>
            <p className="mt-1 text-lg font-semibold text-slate-900">{diff.summary}</p>
            <p className="mt-1 text-sm text-slate-600">{band.description}</p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {previous ? (
                <Badge variant={diff.totalDelta && diff.totalDelta > 0 ? "success" : diff.totalDelta && diff.totalDelta < 0 ? "danger" : "secondary"}>
                  {diff.totalDelta && diff.totalDelta > 0 ? <ArrowUpRight className="h-3 w-3" /> : diff.totalDelta && diff.totalDelta < 0 ? <ArrowDownRight className="h-3 w-3" /> : <Minus className="h-3 w-3" />}
                  {deltaLabel(diff.totalDelta)} from {previous.totalScore}
                </Badge>
              ) : (
                <Badge variant="secondary">Baseline analysis</Badge>
              )}
              <Badge variant="outline">Rubric {current.rubricVersion}</Badge>
              <Badge variant="outline">{current.modelMetadata.aiUsed ? `AI-assisted (${current.modelMetadata.model})` : "Rule-based"}</Badge>
            </div>
            <p className="mt-3 text-xs text-slate-500">
              Snapshot {formatDateTime(current.createdAt)}
              {previous ? ` · compared with ${formatDateTime(previous.createdAt)} (rubric ${previous.rubricVersion})` : ""}
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <Button asChild>
              <Link href={`/projects/${project.id}/editor`}>Back to editor</Link>
            </Button>
            <RerunButton projectId={project.id} />
          </div>
        </CardContent>
      </Card>

      {clarityReduced ? (
        <Alert variant="warning" title="Clarity or structure went down">
          This version scored lower on readability or structure than the previous one. Check for bullets that became too long, lost their action verb, or removed a
          measurable result.
        </Alert>
      ) : null}
      {lostEvidence.length > 0 ? (
        <Alert variant="warning" title="Some evidence disappeared">
          {lostEvidence.length} requirement{lostEvidence.length === 1 ? " no longer has" : "s no longer have"} the supporting evidence they had before. Confirm the change was intentional and that every remaining claim is accurate.
        </Alert>
      ) : null}
      {aiBullets > 0 ? (
        <Alert variant="info" title="Accepted AI wording">
          This version contains {aiBullets} bullet{aiBullets === 1 ? "" : "s"} with accepted AI wording. Make sure each one describes something you actually did.
        </Alert>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>What changed by category</CardTitle>
            <CardDescription>Category scores are 0–100. Unchanged categories are shown for reference.</CardDescription>
          </CardHeader>
          <CardContent>
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                  <th scope="col" className="py-2 pr-3">
                    Category
                  </th>
                  <th scope="col" className="px-3 py-2">
                    Before
                  </th>
                  <th scope="col" className="px-3 py-2">
                    Now
                  </th>
                  <th scope="col" className="py-2 pl-3">
                    Change
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {diff.categoryDeltas.map((delta) => (
                  <tr key={delta.key}>
                    <th scope="row" className="py-2 pr-3 font-medium text-slate-800">
                      {delta.label}
                    </th>
                    <td className="px-3 py-2 tabular-nums text-slate-600">{delta.previous === null ? "—" : Math.round(delta.previous)}</td>
                    <td className="px-3 py-2 tabular-nums text-slate-600">{delta.current === null ? "—" : Math.round(delta.current)}</td>
                    <td className="py-2 pl-3">
                      <span
                        className={`font-semibold tabular-nums ${delta.delta === null || delta.delta === 0 ? "text-slate-400" : delta.delta > 0 ? "text-emerald-600" : "text-rose-600"}`}
                      >
                        {deltaLabel(delta.delta)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Newly matched requirements</CardTitle>
            <CardDescription>Requirements that gained supporting evidence in this version.</CardDescription>
          </CardHeader>
          <CardContent>
            {diff.newlyMatched.length === 0 ? (
              <p className="flex items-center gap-2 text-sm text-slate-600">
                <CheckCircle2 className="h-4 w-4 text-slate-400" aria-hidden="true" />
                No requirements changed to matched in this run.
              </p>
            ) : (
              <ul className="space-y-2">
                {diff.newlyMatched.map((change) => (
                  <li key={change.requirementId} className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3">
                    <p className="text-sm font-medium text-slate-900">{change.requirementText}</p>
                    <div className="mt-1">
                      <StatusChange from={change.from} to={change.to} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {diff.requirementChanges.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>All requirement changes</CardTitle>
            <CardDescription>Every requirement whose status differs from the previous analysis.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-slate-100">
              {diff.requirementChanges.map((change) => (
                <li key={`${change.requirementId}-${change.to}`} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <span className="text-sm text-slate-800">{change.requirementText}</span>
                  <StatusChange from={change.from} to={change.to} />
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-600" aria-hidden="true" />
            Remaining gaps
          </CardTitle>
          <CardDescription>Requirements that are still only partially matched or not shown in your resume. “Not shown” does not mean you lack the skill.</CardDescription>
        </CardHeader>
        <CardContent>
          {diff.remainingGaps.length === 0 ? (
            <p className="text-sm text-slate-600">No remaining gaps were detected.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {diff.remainingGaps.map((gap, index) => (
                <li key={`${gap.requirementText}-${index}`} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <span className="text-sm text-slate-800">{gap.requirementText}</span>
                  <Badge variant={STATUS_BADGE[gap.status].variant}>{STATUS_BADGE[gap.status].label}</Badge>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
