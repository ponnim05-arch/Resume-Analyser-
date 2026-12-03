import Link from "next/link";
import type { ProjectSummary } from "@/lib/schemas/api";
import { ProjectNav } from "./project-nav";

export function ProjectHeader({ project, description }: { project: ProjectSummary; description?: string }) {
  return (
    <div className="mb-6 space-y-3">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{project.name}</h1>
        <p className="mt-1 text-sm text-slate-600">
          {[project.targetJobTitle, project.companyName].filter(Boolean).join(" · ") || "No target role set"}
          {description ? ` — ${description}` : ""}
        </p>
      </div>
      <ProjectNav projectId={project.id} />
    </div>
  );
}

export function MissingSetup({ projectId, needs }: { projectId: string; needs: "resume" | "job" | "both" }) {
  const message =
    needs === "both"
      ? "This project does not have a resume or a job description yet."
      : needs === "resume"
        ? "This project does not have a resume yet."
        : "This project does not have a job description yet.";
  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
      <h2 className="text-base font-semibold text-slate-900">Nothing to analyze yet</h2>
      <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">{message} Add them to see an explainable match.</p>
      <Link
        href={`/projects/${projectId}/setup`}
        className="mt-4 inline-flex h-10 items-center justify-center rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700"
      >
        Add resume and job description
      </Link>
    </div>
  );
}
