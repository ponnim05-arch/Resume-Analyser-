import { notFound } from "next/navigation";
import { ResultsView } from "@/components/analysis/results-view";
import { AppHeader, SiteFooter } from "@/components/layout/app-header";
import { ProjectHeader } from "@/components/projects/project-header";
import { getActiveRubric } from "@/lib/analysis/rubric";
import { requireUserPage } from "@/lib/server/auth/page";
import { getProjectDetail } from "@/lib/server/db/repository";

export const dynamic = "force-dynamic";

export const metadata = { title: "Results" };

export default async function ProjectResultsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUserPage(`/projects/${id}`);
  const project = await getProjectDetail(user.id, id).catch(() => null);
  if (!project) notFound();
  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader user={user} />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">
        <ProjectHeader project={project} />
        <ResultsView project={project} rubric={getActiveRubric()} />
      </main>
      <SiteFooter />
    </div>
  );
}
