"use client";

import { ArrowRight, Sparkles } from "lucide-react";
import type { KeywordMatch, Recommendation } from "@/lib/schemas/analysis";
import { SECTION_LABELS, type SectionType } from "@/lib/schemas/resume";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PRIORITY_BADGE } from "./labels";

function sectionLabel(sectionType: string | null): string | null {
  if (!sectionType) return null;
  return SECTION_LABELS[sectionType as SectionType] ?? sectionType;
}

export function RecommendationCard({ recommendation, action }: { recommendation: Recommendation; action?: React.ReactNode }) {
  const priority = PRIORITY_BADGE[recommendation.priority];
  const section = sectionLabel(recommendation.sectionType);
  return (
    <li className="rounded-lg border border-slate-200 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900">{recommendation.title}</h3>
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant={priority.variant}>{priority.label}</Badge>
          {section ? <Badge variant="outline">{section}</Badge> : null}
          {recommendation.source === "ai" ? (
            <Badge variant="info" title="Wording was assisted by a language model. The underlying finding comes from the rule-based analysis.">
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              AI-assisted wording
            </Badge>
          ) : null}
        </div>
      </div>
      <p className="mt-2 text-sm text-slate-700">{recommendation.explanation}</p>
      <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
        {recommendation.jobRequirement ? (
          <div className="rounded-md bg-slate-50 p-2.5">
            <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Job requirement</dt>
            <dd className="mt-0.5 text-slate-700">{recommendation.jobRequirement}</dd>
          </div>
        ) : null}
        {recommendation.resumeEvidence ? (
          <div className="rounded-md bg-slate-50 p-2.5">
            <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Resume evidence</dt>
            <dd className="mt-0.5 text-slate-700">{recommendation.resumeEvidence}</dd>
          </div>
        ) : null}
      </dl>
      <p className="mt-3 text-sm text-slate-800">
        <span className="font-semibold">Suggested action:</span> {recommendation.action}
      </p>
      {recommendation.rewrite ? (
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <div className="rounded-md border border-slate-200 p-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Original</p>
            <p className="mt-0.5 text-sm text-slate-700">{recommendation.rewrite.original}</p>
          </div>
          <div className="rounded-md border border-indigo-200 bg-indigo-50/60 p-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-indigo-700">Proposed (AI-generated — review before using)</p>
            <p className="mt-0.5 text-sm text-slate-800">{recommendation.rewrite.proposed}</p>
            <p className="mt-1 text-xs text-slate-600">{recommendation.rewrite.rationale}</p>
          </div>
        </div>
      ) : null}
      {recommendation.verificationNote ? (
        <p className="mt-3 text-xs text-amber-800">
          <span className="font-semibold">Before you use this:</span> {recommendation.verificationNote}
        </p>
      ) : null}
      {action ? <div className="mt-3">{action}</div> : null}
    </li>
  );
}

export function RecommendationsList({
  recommendations,
  renderAction,
}: {
  recommendations: Recommendation[];
  renderAction?: (recommendation: Recommendation) => React.ReactNode;
}) {
  return (
    <ul className="space-y-3">
      {recommendations.map((recommendation) => (
        <RecommendationCard key={recommendation.id} recommendation={recommendation} action={renderAction?.(recommendation)} />
      ))}
    </ul>
  );
}

export function ImprovementPlan({
  recommendations,
  renderAction,
}: {
  recommendations: Recommendation[];
  renderAction?: (recommendation: Recommendation) => React.ReactNode;
}) {
  const high = recommendations.filter((item) => item.priority === "high").length;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          Prioritized improvement plan
          <ArrowRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
        </CardTitle>
        <CardDescription>
          {recommendations.length === 0
            ? "No changes are recommended right now."
            : `${recommendations.length} suggestion${recommendations.length === 1 ? "" : "s"}, ${high} high priority. Every change is yours to accept, edit or reject — nothing is applied automatically.`}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {recommendations.length === 0 ? (
          <p className="text-sm text-slate-600">The analysis did not find gaps worth acting on. Re-check when you target a different role.</p>
        ) : (
          <RecommendationsList recommendations={recommendations} renderAction={renderAction} />
        )}
      </CardContent>
    </Card>
  );
}

export function KeywordTable({ keywords }: { keywords: KeywordMatch[] }) {
  if (keywords.length === 0) {
    return <p className="text-sm text-slate-600">No job-specific terms could be extracted from this job description.</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
            <th scope="col" className="py-2 pr-3">
              Term
            </th>
            <th scope="col" className="px-3 py-2">
              Status
            </th>
            <th scope="col" className="px-3 py-2">
              In resume
            </th>
            <th scope="col" className="px-3 py-2">
              In job
            </th>
            <th scope="col" className="py-2 pl-3">
              Note
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {keywords.map((keyword) => (
            <tr key={keyword.term}>
              <th scope="row" className="py-2 pr-3 font-medium text-slate-800">
                {keyword.term}
                <span className="ml-2 text-xs font-normal text-slate-400">{keyword.kind.replace("_", " ")}</span>
              </th>
              <td className="px-3 py-2">
                <Badge variant={keyword.status === "matched" ? "success" : keyword.status === "partial" ? "warning" : "danger"}>
                  {keyword.status === "matched" ? "Used" : keyword.status === "partial" ? "Related term" : "Not shown"}
                </Badge>
              </td>
              <td className="px-3 py-2 tabular-nums text-slate-600">{keyword.resumeCount}</td>
              <td className="px-3 py-2 tabular-nums text-slate-600">{keyword.jobCount}</td>
              <td className="py-2 pl-3 text-xs text-slate-500">
                {keyword.stuffed ? "Repeated unusually often — discounted and flagged." : keyword.evidence ? `“${keyword.evidence}”` : "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
