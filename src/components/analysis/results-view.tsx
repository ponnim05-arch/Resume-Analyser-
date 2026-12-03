import { ArrowRight, Download, FileWarning, PencilLine } from "lucide-react";
import Link from "next/link";
import type { ActiveRubric } from "@/lib/analysis/rubric";
import { scoreBand } from "@/lib/analysis/scoring";
import type { ProjectDetail } from "@/lib/schemas/api";
import { formatDateTime } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { MissingSetup } from "@/components/projects/project-header";
import { CategoryBars, ConfidencePanel, Methodology, ScoreHeading, ScoreRing, StructureChecks } from "./panels";
import { RequirementsPanel } from "./requirements-panel";
import { ImprovementPlan, KeywordTable } from "./recommendations";
import { RerunButton } from "./rerun-button";

export function ResultsView({ project, rubric }: { project: ProjectDetail; rubric: ActiveRubric }) {
  const analysis = project.latestAnalysis;
  if (!project.latestVersion || !project.jobDescription) {
    return <MissingSetup projectId={project.id} needs={!project.latestVersion && !project.jobDescription ? "both" : !project.latestVersion ? "resume" : "job"} />;
  }
  if (!analysis) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Ready to analyze</CardTitle>
          <CardDescription>Your resume and job description are saved. Run the analysis to see the estimated match.</CardDescription>
        </CardHeader>
        <CardContent>
          <RerunButton projectId={project.id} label="Run analysis" />
        </CardContent>
      </Card>
    );
  }

  const band = scoreBand(analysis.totalScore);
  const matches = analysis.requirementMatches;
  const count = (status: string) => matches.filter((match) => match.status === status).length;
  const missingRequired = matches.filter((match) => match.status === "missing" && match.required);

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="grid gap-6 p-6 lg:grid-cols-[auto_1fr_auto] lg:items-center">
          <div className="flex flex-col items-center gap-2">
            <ScoreRing score={analysis.totalScore} />
          </div>
          <div>
            <ScoreHeading />
            <p className="mt-2 text-lg font-semibold text-slate-900">{band.label}</p>
            <p className="mt-1 text-sm text-slate-600">{band.description}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Badge variant="success">{count("matched")} matched</Badge>
              <Badge variant="warning">{count("partial")} partially matched</Badge>
              <Badge variant="danger">{count("missing")} not shown in resume</Badge>
              {count("unclear") > 0 ? <Badge variant="secondary">{count("unclear")} unclear (not scored)</Badge> : null}
              <Badge variant="outline">Confidence: {analysis.confidence}</Badge>
            </div>
            <p className="mt-3 text-xs text-slate-500">
              Analyzed {formatDateTime(analysis.createdAt)} · rubric {analysis.rubricVersion} · {analysis.modelMetadata.aiUsed ? `AI-assisted explanations (${analysis.modelMetadata.model})` : "rule-based explanations"}
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <Button asChild>
              <Link href={`/projects/${project.id}/editor`}>
                <PencilLine className="h-4 w-4" aria-hidden="true" />
                Edit &amp; improve
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href={`/projects/${project.id}/export`}>
                <Download className="h-4 w-4" aria-hidden="true" />
                Export
              </Link>
            </Button>
            <RerunButton projectId={project.id} />
          </div>
        </CardContent>
      </Card>

      <ConfidencePanel analysis={analysis} />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Category breakdown</CardTitle>
            <CardDescription>Each category is scored 0–100 and combined using the weights shown.</CardDescription>
          </CardHeader>
          <CardContent>
            <CategoryBars categories={analysis.categories} />
          </CardContent>
        </Card>
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Structure, readability &amp; parsing</CardTitle>
              <CardDescription>Transparent checks on contact details, sections, entries, bullets and measurable results.</CardDescription>
            </CardHeader>
            <CardContent>
              <StructureChecks checks={analysis.structureChecks} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Readability &amp; clarity</CardTitle>
              <CardDescription>Readability score {Math.round(analysis.readability.score)}/100.</CardDescription>
            </CardHeader>
            <CardContent>
              {analysis.readability.issues.length === 0 ? (
                <p className="text-sm text-slate-600">No readability issues were detected.</p>
              ) : (
                <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
                  {analysis.readability.issues.map((issue) => (
                    <li key={issue}>{issue}</li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Requirement match</CardTitle>
          <CardDescription>
            How each requirement from the job description is supported by your resume. “Not shown in resume” means the evidence is missing from the document — not that you lack the skill.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <RequirementsPanel matches={matches} />
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Keyword &amp; context alignment</CardTitle>
            <CardDescription>The job description&apos;s own terminology, and whether it appears in your resume. Repetition is discounted.</CardDescription>
          </CardHeader>
          <CardContent>
            <KeywordTable keywords={analysis.keywordMatches} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileWarning className="h-4 w-4 text-amber-600" aria-hidden="true" />
              Missing or weak evidence
            </CardTitle>
            <CardDescription>What a reviewer would look for and not find.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-800">Required items not shown in your resume ({missingRequired.length})</h3>
              {missingRequired.length === 0 ? (
                <p className="mt-1 text-sm text-slate-600">Every required item has at least some supporting evidence.</p>
              ) : (
                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
                  {missingRequired.slice(0, 12).map((match) => (
                    <li key={match.requirementId}>{match.requirementText}</li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-800">Sections with little matching evidence</h3>
              {analysis.weakSections.length === 0 ? (
                <p className="mt-1 text-sm text-slate-600">No sections stood out as weak.</p>
              ) : (
                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
                  {analysis.weakSections.map((section) => (
                    <li key={section}>{section}</li>
                  ))}
                </ul>
              )}
            </div>
            {analysis.strongSections.length > 0 ? (
              <div>
                <h3 className="text-sm font-semibold text-slate-800">Sections carrying the most evidence</h3>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {analysis.strongSections.map((section) => (
                    <Badge key={section} variant="success">
                      {section}
                    </Badge>
                  ))}
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <ImprovementPlan
        recommendations={analysis.recommendations}
        renderAction={(recommendation) => (
          <Button size="sm" variant="outline" asChild>
            <Link href={`/projects/${project.id}/editor${recommendation.targetId ? `?focus=${encodeURIComponent(recommendation.targetId)}` : ""}`}>
              Open in editor
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </Button>
        )}
      />

      <Methodology
        rubricVersion={analysis.rubricVersion}
        categories={rubric.categories}
        modelMetadata={analysis.modelMetadata}
        custom={rubric.custom}
      />
    </div>
  );
}
