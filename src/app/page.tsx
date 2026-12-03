import { ArrowRight, CheckCircle2, FileText, Lock, PencilLine, Scale, ShieldCheck, Target, Upload } from "lucide-react";
import Link from "next/link";
import { getOptionalUser } from "@/lib/server/auth/guards";
import { getActiveRubric } from "@/lib/analysis/rubric";
import { SCORE_LABEL } from "@/lib/schemas/analysis";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { SiteFooter } from "@/components/layout/app-header";

export const dynamic = "force-dynamic";

const STEPS = [
  {
    icon: Upload,
    title: "1. Upload your resume",
    description: "PDF or DOCX, up to 4 MB. We extract the text, show you exactly what was read, and keep your original file unchanged.",
  },
  {
    icon: Target,
    title: "2. Paste the job description",
    description: "We pull out the requirements and let you correct them before anything is scored.",
  },
  {
    icon: Scale,
    title: "3. See an explainable match",
    description: `Every point in the ${SCORE_LABEL} is tied to a requirement, a snippet of your resume and a transparent weight.`,
  },
  {
    icon: PencilLine,
    title: "4. Edit, reassess, export",
    description: "Fix gaps in a structured editor, re-run the analysis to see what changed, and export a clean single-column DOCX or PDF.",
  },
];

const FEATURES = [
  {
    title: "Requirement-by-requirement evidence",
    description: "Each requirement is marked matched, partially matched, not shown in your resume, or unclear — with the exact snippet that supports it.",
  },
  {
    title: "Suggestions you control",
    description: "Every AI suggestion shows the original and the proposed wording. Accept, edit or reject it. Nothing is applied without you.",
  },
  {
    title: "No invented achievements",
    description: "We never fabricate skills, tools, metrics, degrees or employers. When a result is missing a number, we ask you for the real one.",
  },
  {
    title: "Version history and reassessment",
    description: "Each save creates a version. Reassess to see the score delta, what changed, and which gaps remain.",
  },
  {
    title: "ATS-friendly export",
    description: "One clean template: standard headings, selectable text, no tables, columns, text boxes, icons or images.",
  },
  {
    title: "Private by default",
    description: "Your resume is only reachable from your account. Delete a project and its files are removed with it.",
  },
];

export default async function LandingPage() {
  const user = await getOptionalUser();
  const rubric = getActiveRubric();
  const primaryHref = user ? "/dashboard" : "/register";
  const primaryLabel = user ? "Go to dashboard" : "Get started free";

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:px-6">
          <span className="flex items-center gap-2 font-semibold text-slate-900">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
              <FileText className="h-4 w-4" aria-hidden="true" />
            </span>
            AI Resume Analyzer
          </span>
          <nav aria-label="Main" className="hidden items-center gap-6 text-sm text-slate-600 md:flex">
            <a href="#how-it-works" className="hover:text-slate-900">
              How it works
            </a>
            <a href="#features" className="hover:text-slate-900">
              Features
            </a>
            <a href="#methodology" className="hover:text-slate-900">
              Scoring
            </a>
            <a href="#privacy" className="hover:text-slate-900">
              Privacy
            </a>
            <a href="#pricing" className="hover:text-slate-900">
              Pricing
            </a>
          </nav>
          <div className="flex items-center gap-2">
            {user ? null : (
              <Button variant="ghost" size="sm" asChild>
                <Link href="/login">Sign in</Link>
              </Button>
            )}
            <Button size="sm" asChild>
              <Link href={primaryHref}>{primaryLabel}</Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:py-24">
          <div className="grid items-center gap-12 lg:grid-cols-2">
            <div>
              <Badge variant="default">For students, fresh graduates and early-career applicants</Badge>
              <h1 className="mt-4 text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">
                Know why your resume matches a job — and fix it honestly.
              </h1>
              <p className="mt-4 text-lg text-slate-600">
                Upload your resume, paste a job description and get an explainable match with the evidence behind every requirement. Then edit it in place, reassess, and
                export a clean DOCX or PDF.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Button size="lg" asChild>
                  <Link href={primaryHref}>
                    {primaryLabel}
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </Button>
                <Button size="lg" variant="outline" asChild>
                  <a href="#how-it-works">See how it works</a>
                </Button>
              </div>
              <p className="mt-4 text-xs text-slate-500">
                No guarantee of an interview. No claim to replicate any employer&apos;s ATS. Just a transparent estimate and a better resume.
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{SCORE_LABEL}</p>
                  <p className="text-sm text-slate-600">Job Match Score</p>
                </div>
                <span className="text-4xl font-bold text-indigo-600">72</span>
              </div>
              <div className="mt-5 space-y-3">
                {rubric.categories.map((category) => (
                  <div key={category.key}>
                    <div className="flex justify-between text-xs text-slate-600">
                      <span>{category.label}</span>
                      <span className="tabular-nums">weight {category.weight}%</span>
                    </div>
                    <div className="mt-1 h-2 rounded-full bg-slate-100">
                      <div className="h-2 rounded-full bg-indigo-500" style={{ width: `${category.key === "skills" ? 80 : category.key === "structure" ? 90 : 65}%` }} />
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-5 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
                <span className="font-semibold text-slate-800">Example finding:</span> “SQL is required. It appears in your Skills list but not in any experience or project
                bullet.” <span className="text-indigo-700">Suggested action: describe where you used it.</span>
              </div>
            </div>
          </div>
        </section>

        <section id="how-it-works" className="border-t border-slate-200 bg-white py-16">
          <div className="mx-auto max-w-7xl px-4 sm:px-6">
            <h2 className="text-2xl font-bold text-slate-900">How it works</h2>
            <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {STEPS.map((step) => {
                const Icon = step.icon;
                return (
                  <Card key={step.title}>
                    <CardHeader>
                      <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <CardTitle className="mt-2">{step.title}</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <p className="text-sm text-slate-600">{step.description}</p>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </div>
        </section>

        <section id="features" className="py-16">
          <div className="mx-auto max-w-7xl px-4 sm:px-6">
            <h2 className="text-2xl font-bold text-slate-900">What you get</h2>
            <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map((feature) => (
                <Card key={feature.title}>
                  <CardHeader>
                    <CardTitle className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                      {feature.title}
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-sm text-slate-600">{feature.description}</p>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        </section>

        <section id="methodology" className="border-t border-slate-200 bg-white py-16">
          <div className="mx-auto max-w-7xl px-4 sm:px-6">
            <div className="max-w-3xl">
              <h2 className="text-2xl font-bold text-slate-900">A score you can audit</h2>
              <p className="mt-3 text-slate-600">
                The {SCORE_LABEL} is a weighted average of six categories. The weights are a product heuristic — configurable and versioned on the server — not an
                industry-standard formula, and not the algorithm of any employer&apos;s ATS.
              </p>
            </div>
            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {rubric.categories.map((category) => (
                <div key={category.key} className="rounded-xl border border-slate-200 p-4">
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900">{category.label}</h3>
                    <Badge variant="outline">{category.weight}%</Badge>
                  </div>
                  <p className="mt-2 text-sm text-slate-600">{category.description}</p>
                </div>
              ))}
            </div>
            <p className="mt-6 text-sm text-slate-600">
              Requirements that cannot be evaluated are marked “unclear” and excluded from the score. Keyword repetition is discounted, not rewarded. A missing skill means
              it is not shown in your resume — not that you lack it.
            </p>
          </div>
        </section>

        <section id="privacy" className="py-16">
          <div className="mx-auto max-w-7xl px-4 sm:px-6">
            <div className="grid gap-8 lg:grid-cols-3">
              <div>
                <h2 className="text-2xl font-bold text-slate-900">Your resume stays yours</h2>
                <p className="mt-3 text-slate-600">We explain what we store and why. Read the full <Link href="/privacy" className="text-indigo-600 underline">privacy &amp; data use</Link> page.</p>
              </div>
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Lock className="h-4 w-4 text-indigo-600" aria-hidden="true" />
                    Private storage
                  </CardTitle>
                  <CardDescription>Files are never publicly addressable. Downloads are owner-only and expire.</CardDescription>
                </CardHeader>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-indigo-600" aria-hidden="true" />
                    No training on your resume
                  </CardTitle>
                  <CardDescription>Your resume is not used to train models. AI providers are only called when you use an AI writing action.</CardDescription>
                </CardHeader>
              </Card>
            </div>
          </div>
        </section>

        <section id="pricing" className="border-t border-slate-200 bg-white py-16">
          <div className="mx-auto max-w-3xl px-4 text-center sm:px-6">
            <h2 className="text-2xl font-bold text-slate-900">Pricing</h2>
            <p className="mt-3 text-slate-600">
              Free during the early-access period: unlimited analyses, edits and exports. Paid plans are not yet available — this section will be updated before any charge
              is introduced.
            </p>
            <Button size="lg" className="mt-6" asChild>
              <Link href={primaryHref}>{primaryLabel}</Link>
            </Button>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
