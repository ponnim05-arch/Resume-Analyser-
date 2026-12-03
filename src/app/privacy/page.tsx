import Link from "next/link";
import { SiteFooter } from "@/components/layout/app-header";
import { getServerConfig } from "@/lib/server/config";

export const dynamic = "force-dynamic";

export const metadata = { title: "Privacy & data use" };

export default function PrivacyPage() {
  const config = getServerConfig();
  return (
    <div className="flex min-h-screen flex-col">
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-12 sm:px-6">
        <h1 className="text-3xl font-bold text-slate-900">Privacy &amp; data use</h1>
        <p className="mt-2 text-sm text-slate-500">Last updated: 3 December 2026</p>
        <div className="mt-8 space-y-6 text-sm leading-relaxed text-slate-700">
          <section>
            <h2 className="text-lg font-semibold text-slate-900">What we store</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li>Your account email and a securely hashed password (scrypt with a per-password salt).</li>
              <li>The resume file you upload, the text extracted from it, and the structured content you edit.</li>
              <li>The job descriptions you paste and the requirements extracted from them.</li>
              <li>Analysis snapshots (scores, evidence and recommendations), version history and generated exports.</li>
              <li>AI usage records (provider, model, task, token counts and status) when an AI writing action runs.</li>
            </ul>
          </section>
          <section>
            <h2 className="text-lg font-semibold text-slate-900">How your data is used</h2>
            <p className="mt-2">
              Your data is used only to provide the service: extracting your resume, scoring it against the job description you provide, generating suggestions and
              producing exports. We do not sell your data, and we do not use your resume to train models.
            </p>
          </section>
          <section>
            <h2 className="text-lg font-semibold text-slate-900">AI providers</h2>
            <p className="mt-2">
              The score and all requirement matching are produced by a deterministic, rule-based engine. A language model is only involved when you use an AI writing action
              (rewrite or wording suggestions). When that happens, the relevant text is sent to the configured provider under their data-processing terms. AI output is always
              labelled and requires your approval before it changes your resume.
            </p>
          </section>
          <section>
            <h2 className="text-lg font-semibold text-slate-900">Access and isolation</h2>
            <p className="mt-2">
              Every project, document, version, analysis and export is scoped to your account and checked on every request. Files are stored privately and are never
              publicly addressable; downloads are served only to the owner. Resume text and contact details are not written to application logs.
            </p>
          </section>
          <section>
            <h2 className="text-lg font-semibold text-slate-900">Retention and deletion</h2>
            <p className="mt-2">
              Deleting a project permanently removes its resume file, versions, analyses and exports. Deleting your account removes every project you own. Generated exports
              expire automatically after {config.exportTtlHours} hours. Inactive accounts and their data are removed after {config.retentionDays} days.
            </p>
          </section>
          <section>
            <h2 className="text-lg font-semibold text-slate-900">Your choices</h2>
            <p className="mt-2">
              You can export your resume at any time, delete individual projects from the dashboard, and delete your account from{" "}
              <Link href="/account" className="text-indigo-600 underline">
                account settings
              </Link>
              .
            </p>
          </section>
        </div>
        <p className="mt-10">
          <Link href="/" className="text-indigo-600 hover:underline">
            ← Back to home
          </Link>
        </p>
      </main>
      <SiteFooter />
    </div>
  );
}
