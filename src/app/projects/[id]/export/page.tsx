import { notFound } from "next/navigation";
import { AppHeader, SiteFooter } from "@/components/layout/app-header";
import { ExportView } from "@/components/projects/export-view";
import { ProjectHeader } from "@/components/projects/project-header";
import { requireUserPage } from "@/lib/server/auth/page";
import { getProjectDetail } from "@/lib/server/db/repository";

export const dynamic = "force-dynamic";

export const metadata = { title: "Export" };

export default async function ProjectExportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUserPage(`/projects/${id}/export`);
  const project = await getProjectDetail(user.id, id).catch(() => null);
  if (!project) notFound();
  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader user={user} />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">
        <ProjectHeader project={project} />
        <ExportView project={project} />
      </main>
      <SiteFooter />
    </div>
  );
}
