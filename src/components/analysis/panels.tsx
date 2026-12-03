"use client";

import { AlertTriangle, CheckCircle2, CircleHelp, Info, ShieldAlert } from "lucide-react";
import type { Analysis, CategoryScore, RequirementMatch, StructureCheck } from "@/lib/schemas/analysis";
import { SCORE_LABEL, SCORE_SUBTITLE } from "@/lib/schemas/analysis";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Alert } from "@/components/ui/misc";
import { MATCH_TYPE_LABEL, STATUS_BADGE, scoreBarColor, scoreColor, scoreStroke } from "./labels";

/** Circular score display. The label always names the estimate honestly. */
export function ScoreRing({ score, size = 148, sublabel }: { score: number; size?: number; sublabel?: string }) {
  const stroke = 10;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - Math.max(0, Math.min(100, score)) / 100);
  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" role="img" aria-label={`${SCORE_LABEL}: ${score} out of 100`}>
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="#e2e8f0" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={scoreStroke(score)}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className={cn("text-4xl font-bold tabular-nums", scoreColor(score))}>{score}</span>
        <span className="text-xs font-medium text-slate-500">out of 100</span>
        {sublabel ? <span className="mt-0.5 max-w-28 text-[11px] leading-tight text-slate-500">{sublabel}</span> : null}
      </div>
    </div>
  );
}

export function ScoreHeading({ className }: { className?: string }) {
  return (
    <div className={className}>
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{SCORE_LABEL}</p>
      <p className="text-sm text-slate-600">{SCORE_SUBTITLE}</p>
    </div>
  );
}

export function CategoryBars({ categories }: { categories: CategoryScore[] }) {
  return (
    <ul className="space-y-4">
      {categories.map((category) => (
        <li key={category.key}>
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-sm font-medium text-slate-800">
              {category.label}
              <span className="ml-2 text-xs font-normal text-slate-500">weight {category.weight}%</span>
            </span>
            <span className={cn("text-sm font-semibold tabular-nums", scoreColor(category.score))}>
              {category.score === null ? "Not scored" : `${Math.round(category.score)}/100`}
            </span>
          </div>
          <Progress
            className="mt-1.5"
            value={category.score ?? 0}
            indicatorClassName={scoreBarColor(category.score)}
            label={`${category.label}: ${category.score === null ? "not scored" : `${Math.round(category.score)} out of 100`}`}
          />
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{category.summary}</p>
          {category.metrics.length > 0 ? (
            <dl className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
              {category.metrics.map((metric) => (
                <div key={metric.label} className="text-xs text-slate-500">
                  <dt className="inline">{metric.label}: </dt>
                  <dd className="inline font-medium text-slate-700">{metric.value}</dd>
                </div>
              ))}
            </dl>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

export function RequirementRow({ match }: { match: RequirementMatch }) {
  const status = STATUS_BADGE[match.status];
  return (
    <li className="rounded-lg border border-slate-200 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="text-sm font-medium text-slate-900">{match.requirementText}</p>
        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          <Badge variant={match.required ? "default" : "secondary"}>{match.required ? "Required" : "Preferred"}</Badge>
          <Badge variant={status.variant}>{status.label}</Badge>
        </div>
      </div>
      {match.status !== "missing" && match.status !== "unclear" ? (
        <p className="mt-2 text-xs text-slate-600">
          <span className="font-medium text-slate-700">How it matched:</span> {MATCH_TYPE_LABEL[match.matchType]} · confidence {match.confidence}
        </p>
      ) : null}
      {match.explanation ? <p className="mt-1.5 text-sm text-slate-700">{match.explanation}</p> : null}
      {match.evidence ? (
        <figure className="mt-3 rounded-md bg-emerald-50/70 px-3 py-2">
          <figcaption className="text-[11px] font-semibold uppercase tracking-wide text-emerald-800">
            Evidence in your resume · {match.evidence.sectionTitle}
            {match.evidence.entryTitle ? ` · ${match.evidence.entryTitle}` : ""}
          </figcaption>
          <blockquote className="mt-1 text-sm text-slate-800">“{match.evidence.snippet}”</blockquote>
        </figure>
      ) : null}
      {match.jobSnippet ? (
        <figure className="mt-2 rounded-md bg-slate-50 px-3 py-2">
          <figcaption className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">From the job description</figcaption>
          <blockquote className="mt-1 text-sm text-slate-700">“{match.jobSnippet}”</blockquote>
        </figure>
      ) : null}
      {match.matchedTerms.length > 0 ? (
        <div className="mt-2 flex flex-wrap gap-1">
          {match.matchedTerms.map((term) => (
            <Badge key={term} variant="outline">
              {term}
            </Badge>
          ))}
        </div>
      ) : null}
      {match.status === "missing" ? (
        <p className="mt-2 text-xs text-slate-500">
          This means the requirement is not shown in your resume. It is not a judgement about whether you have the skill.
        </p>
      ) : null}
    </li>
  );
}

export function StructureChecks({ checks }: { checks: StructureCheck[] }) {
  return (
    <ul className="divide-y divide-slate-100">
      {checks.map((check) => (
        <li key={check.id} className="flex items-start gap-3 py-3">
          {check.status === "pass" ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
          ) : check.status === "warn" ? (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
          ) : (
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
          )}
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-sm font-medium text-slate-800">{check.label}</p>
              <span className="shrink-0 text-xs tabular-nums text-slate-500">
                {Math.round(check.points)}/{check.maxPoints}
              </span>
            </div>
            <p className="text-sm text-slate-600">{check.detail}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function ConfidencePanel({ analysis }: { analysis: Analysis }) {
  const variant = analysis.confidence === "high" ? "success" : analysis.confidence === "medium" ? "warning" : "danger";
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Info className="h-4 w-4 text-slate-500" aria-hidden="true" />
          Confidence &amp; limitations
        </CardTitle>
        <CardDescription>How much the inputs can be trusted. This never changes the score itself.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <Alert variant={variant} title={`Analysis confidence: ${analysis.confidence}`}>
          {analysis.confidenceReasons.length > 0 ? (
            <ul className="list-disc space-y-1 pl-5">
              {analysis.confidenceReasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          ) : (
            <p>Both documents were read cleanly and contained enough detail to evaluate.</p>
          )}
        </Alert>
        {analysis.warnings.length > 0 ? (
          <Alert variant="warning" title="Things to check">
            <ul className="list-disc space-y-1 pl-5">
              {analysis.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          </Alert>
        ) : null}
        <div>
          <p className="text-sm font-semibold text-slate-800">What this score is not</p>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate-600">
            {analysis.limitations.map((limitation) => (
              <li key={limitation}>{limitation}</li>
            ))}
          </ul>
        </div>
      </CardContent>
    </Card>
  );
}

export interface MethodologyCategory {
  key: string;
  label: string;
  weight: number;
  description: string;
  scoring: string;
}

/** Transparent explanation of how the estimate is produced. */
export function Methodology({
  rubricVersion,
  categories,
  modelMetadata,
  custom,
}: {
  rubricVersion: string;
  categories: MethodologyCategory[];
  modelMetadata: Analysis["modelMetadata"];
  custom: boolean;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>How this estimate is calculated</CardTitle>
        <CardDescription>
          The score is a product heuristic built from the transparent criteria below. It is not produced by any employer&apos;s applicant tracking system, and it cannot
          guarantee an interview.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <dl className="grid gap-2 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-slate-500">Rubric version</dt>
            <dd className="font-medium text-slate-800">
              {rubricVersion}
              {custom ? " (custom weights)" : ""}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Scoring engine</dt>
            <dd className="font-medium text-slate-800">{modelMetadata.scoringEngine}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Explanation wording</dt>
            <dd className="font-medium text-slate-800">
              {modelMetadata.aiUsed ? `AI-assisted (${modelMetadata.provider} · ${modelMetadata.model})` : "Rule-based (no language model used)"}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Prompt version</dt>
            <dd className="font-medium text-slate-800">{modelMetadata.promptVersion}</dd>
          </div>
        </dl>
        <p className="text-sm text-slate-600">
          The score is the weighted average of the category scores below. Requirements that cannot be evaluated are excluded from the calculation rather than counted
          against you. Repeated keywords are discounted.
        </p>
        <ul className="divide-y divide-slate-100">
          {categories.map((category) => (
            <li key={category.key} className="py-3">
              <div className="flex items-baseline justify-between gap-3">
                <p className="text-sm font-semibold text-slate-800">{category.label}</p>
                <Badge variant="outline">{category.weight}%</Badge>
              </div>
              <p className="mt-1 text-sm text-slate-600">{category.description}</p>
              <p className="mt-1 text-xs text-slate-500">{category.scoring}</p>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

export function UnclearNotice({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <p className="flex items-start gap-2 text-xs text-slate-500">
      <CircleHelp className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {count} requirement{count === 1 ? " is" : "s are"} marked unclear and excluded from the score because there is not enough information to evaluate them.
    </p>
  );
}
