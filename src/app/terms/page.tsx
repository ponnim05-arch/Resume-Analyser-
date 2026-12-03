import Link from "next/link";
import { SiteFooter } from "@/components/layout/app-header";

export const metadata = { title: "Terms of use" };

export default function TermsPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-12 sm:px-6">
        <h1 className="text-3xl font-bold text-slate-900">Terms of use</h1>
        <p className="mt-2 text-sm text-slate-500">Last updated: 3 December 2026</p>
        <div className="mt-8 space-y-6 text-sm leading-relaxed text-slate-700">
          <section>
            <h2 className="text-lg font-semibold text-slate-900">What the service is</h2>
            <p className="mt-2">
              AI Resume Analyzer provides an estimated job-match score, explanations and editing tools for your resume. The score is a product heuristic. It is not produced
              by any employer&apos;s applicant tracking system, does not replicate one, and does not guarantee an interview, a screening outcome or an offer.
            </p>
          </section>
          <section>
            <h2 className="text-lg font-semibold text-slate-900">Your responsibility</h2>
            <p className="mt-2">
              You are responsible for the accuracy of everything in your resume. Review every suggestion before accepting it. Do not add skills, tools, metrics, degrees,
              certifications or employers that you cannot support.
            </p>
          </section>
          <section>
            <h2 className="text-lg font-semibold text-slate-900">No warranty</h2>
            <p className="mt-2">
              The service is provided “as is”. Extraction, scoring and export features may contain errors. Verify exported files before submitting them.
            </p>
          </section>
          <section>
            <h2 className="text-lg font-semibold text-slate-900">Acceptable use</h2>
            <p className="mt-2">
              Do not upload content you do not have the right to use, attempt to access other users&apos; data, or use the service to submit applications automatically.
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
