import { AppHeader, SiteFooter } from "@/components/layout/app-header";
import { ProjectList } from "@/components/projects/project-list";
import { requireUserPage } from "@/lib/server/auth/page";
import { listProjects } from "@/lib/server/db/repository";

export const dynamic = "force-dynamic";

export const metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const user = await requireUserPage("/dashboard");
  const projects = await listProjects(user.id);
  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader user={user} />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-slate-900">Your projects</h1>
          <p className="mt-1 text-sm text-slate-600">
            One project per role. Each project keeps its own job description, resume versions and analyses, so you can tailor one base resume to many applications.
          </p>
        </div>
        <ProjectList initialProjects={projects} />
      </main>
      <SiteFooter />
    </div>
  );
}
