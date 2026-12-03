# AI Resume Analyzer

Upload a resume (PDF or DOCX), paste a job description, and get an **explainable** job-match estimate with the evidence behind every requirement — then fix the gaps in a structured editor, reassess, and export a clean single-column DOCX or PDF.

Built for students, fresh graduates and early-career applicants.

## What it does

- **Extraction you can verify** — PDF/DOCX upload (MIME + extension + size + magic-byte validation), a preview of the extracted text, and a manual paste fallback for scanned files. The original file is stored unchanged.
- **Job description parsing** — requirements are extracted and classified (skill, qualification, responsibility, experience, education; required vs preferred) and can be corrected before scoring.
- **Estimated ATS Compatibility** — a 0–100 score with a category breakdown, requirement-by-requirement evidence, keyword alignment, structure/readability checks, confidence and limitations.
- **Guided editing** — sections, entries and bullets can be added, edited, reordered and removed; undo/redo; version history with restore; autosave.
- **AI suggestions you control** — original vs proposed wording, labelled AI-generated, accepted/rejected/edited by you. Nothing is applied automatically.
- **Reassessment** — score delta, changed categories, newly matched requirements, remaining gaps, and warnings when clarity drops.
- **Export** — one ATS-friendly template (standard headings, selectable text, no tables/columns/text boxes/icons/images). Each file is re-opened and validated before download.

## Product rules the code enforces

- The score is named **Estimated ATS Compatibility** / **Job Match Score**. It is a product heuristic, not an employer's ATS, and it never promises an interview.
- Nothing is fabricated: no invented skills, tools, metrics, degrees, certifications, employers or achievements. Missing measurable results become questions, not numbers.
- "Not shown in resume" is never treated as proof that a candidate lacks a skill. Requirements that cannot be evaluated are marked **unclear** and excluded from the score.
- Keyword repetition is discounted and flagged; evidence is not double-counted.
- Deterministic scoring is separate from LLM-generated wording. The LLM adapter is provider-agnostic, validated with Zod, records provider/model/prompt version, and falls back to rules on timeouts, rate limits, malformed output or outages.
- Per-user ownership is enforced on every project, document, version, analysis and export query. Files are private; downloads are owner-only. Resume text and contact details are never logged.

## Scoring rubric (version 1.0.0)

| Category | Weight |
| --- | ---: |
| Required skills & qualifications | 30% |
| Relevant experience & responsibilities | 25% |
| Projects & demonstrated evidence | 15% |
| Education & certifications | 10% |
| Keyword & context alignment | 10% |
| Structure, readability & parsing quality | 10% |

Weights are configurable server-side (`RUBRIC_WEIGHTS`) and versioned per snapshot.

## Tech stack

- **Frontend / app:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, Radix UI primitives, TanStack Query
- **Backend:** Next.js route handlers (Node runtime), Zod validation, Drizzle ORM, PostgreSQL
- **Documents:** `unpdf` (PDF text), `mammoth` (DOCX), `docx` + `pdf-lib` (export generation)
- **Auth:** scrypt password hashing, signed HTTP-only session cookies (`jose`)
- **Tests:** Vitest, including an in-memory PostgreSQL (PGlite) run of the real migration

## Local development

```bash
npm ci
cp .env.example .env.local   # fill in DATABASE_URL and AUTH_SECRET
npm run dev                  # http://localhost:3000
```

Database schema:

```bash
npm run db:generate   # regenerate SQL from src/lib/server/db/schema.ts
npm run db:migrate    # apply migrations to DATABASE_URL
```

Quality gates:

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

## Deployment (Vercel)

1. Import the repository into Vercel (framework preset: Next.js).
2. Set the environment variables from `.env.example` — at minimum `DATABASE_URL` and `AUTH_SECRET`.
3. Deploy. `GET /api/health` reports database connectivity and schema readiness.

## Project structure

```
src/app/                     pages and API route handlers
src/components/              UI, editor, analysis and project components
src/lib/schemas/             Zod contracts (resume, job, analysis, API)
src/lib/parsing/             upload validation, text extraction, resume structuring, skill taxonomy
src/lib/jd/                  job-description parser
src/lib/analysis/            evidence, matching, rubric, scoring, recommendations, diff
src/lib/ai/                  provider-agnostic LLM adapter + rule-based fallback
src/lib/export/              DOCX/PDF generation and validation
src/lib/server/              config, logging, auth, data access, storage, services
drizzle/                     SQL migrations
tests/                       unit and integration tests
```

## Limitations

- English-language resumes and job descriptions are supported best.
- Scanned PDFs without a text layer are not OCR'd; paste the text instead.
- The score is an estimate from the transparent criteria shown in the app. It does not replicate any specific employer's ATS and cannot guarantee an interview.
