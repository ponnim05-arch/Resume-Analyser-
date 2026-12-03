import { notFound } from "next/navigation";
import { ResumeEditor } from "@/components/editor/resume-editor";
import { AppHeader, SiteFooter } from "@/components/layout/app-header";
import { MissingSetup, ProjectHeader } from "@/components/projects/project-header";
import { requireUserPage } from "@/lib/server/auth/page";
import { getProjectDetail } from "@/lib/server/db/repository";

export const dynamic = "force-dynamic";

export const metadata = { title: "Editor" };

export default async function ProjectEditorPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ focus?: string }>;
}) {
  const { id } = await params;
  const { focus } = await searchParams;
  const user = await requireUserPage(`/projects/${id}/editor`);
  const project = await getProjectDetail(user.id, id).catch(() => null);
  if (!project) notFound();
  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader user={user} />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">
        <ProjectHeader project={project} description="edits are saved as versions" />
        {project.latestVersion ? (
          <ResumeEditor project={project} focusId={focus} />
        ) : (
          <MissingSetup projectId={project.id} needs={project.jobDescription ? "resume" : "both"} />
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
