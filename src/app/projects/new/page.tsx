import { AppHeader, SiteFooter } from "@/components/layout/app-header";
import { NewAnalysisWizard } from "@/components/projects/new-analysis-wizard";
import { MAX_UPLOAD_BYTES } from "@/lib/parsing/extract";
import { requireUserPage } from "@/lib/server/auth/page";

export const dynamic = "force-dynamic";

export const metadata = { title: "New analysis" };

export default async function NewProjectPage() {
  const user = await requireUserPage("/projects/new");
  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader user={user} />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">
        <h1 className="mb-6 text-2xl font-bold text-slate-900">New analysis</h1>
        <NewAnalysisWizard maxUploadBytes={MAX_UPLOAD_BYTES} />
      </main>
      <SiteFooter />
    </div>
  );
}
