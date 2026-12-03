import { notFound } from "next/navigation";
import { ReassessmentView } from "@/components/analysis/reassessment-view";
import { AppHeader, SiteFooter } from "@/components/layout/app-header";
import { ProjectHeader } from "@/components/projects/project-header";
import { requireUserPage } from "@/lib/server/auth/page";
import { getProjectDetail, listAnalyses } from "@/lib/server/db/repository";

export const dynamic = "force-dynamic";

export const metadata = { title: "Reassessment" };

export default async function ProjectReassessmentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUserPage(`/projects/${id}/reassessment`);
  const project = await getProjectDetail(user.id, id).catch(() => null);
  if (!project) notFound();
  const analyses = await listAnalyses(user.id, id);
  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader user={user} />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">
        <ProjectHeader project={project} />
        <ReassessmentView project={project} analyses={analyses} />
      </main>
      <SiteFooter />
    </div>
  );
}
