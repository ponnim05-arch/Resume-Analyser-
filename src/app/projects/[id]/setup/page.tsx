import { notFound } from "next/navigation";
import { AppHeader, SiteFooter } from "@/components/layout/app-header";
import { NewAnalysisWizard } from "@/components/projects/new-analysis-wizard";
import { MAX_UPLOAD_BYTES } from "@/lib/parsing/extract";
import { requireUserPage } from "@/lib/server/auth/page";
import { listProjects } from "@/lib/server/db/repository";

export const dynamic = "force-dynamic";

export const metadata = { title: "Add resume and job description" };

export default async function ProjectSetupPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUserPage(`/projects/${id}/setup`);
  const project = (await listProjects(user.id)).find((item) => item.id === id);
  if (!project) notFound();
  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader user={user} />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">
        <h1 className="mb-1 text-2xl font-bold text-slate-900">Set up “{project.name}”</h1>
        <p className="mb-6 text-sm text-slate-600">Uploading a new resume creates a new version. The previous version stays in history.</p>
        <NewAnalysisWizard maxUploadBytes={MAX_UPLOAD_BYTES} existingProject={project} />
      </main>
      <SiteFooter />
    </div>
  );
}
