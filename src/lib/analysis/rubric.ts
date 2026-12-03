import type { CategoryKey } from "../schemas/analysis";
import { CATEGORY_LABELS } from "../schemas/analysis";

/**
 * Scoring rubric.
 *
 * The weights are a product heuristic, not an industry-standard ATS formula.
 * They are versioned so that historical snapshots remain interpretable and can
 * be overridden on the server (RUBRIC_WEIGHTS) for calibration experiments.
 */

export const RUBRIC_VERSION = "1.0.0";

export interface RubricCategory {
  key: CategoryKey;
  label: string;
  weight: number;
  description: string;
  scoring: string;
}

export const DEFAULT_RUBRIC: RubricCategory[] = [
  {
    key: "skills",
    label: CATEGORY_LABELS.skills,
    weight: 30,
    description: "Coverage of the skills and qualifications the job asks for.",
    scoring:
      "Each required skill counts fully and each preferred skill counts half. Matched = full credit, partially matched (related term only) = half credit, not shown = no credit. Requirements that cannot be evaluated are excluded rather than counted against you.",
  },
  {
    key: "experience",
    label: CATEGORY_LABELS.experience,
    weight: 25,
    description: "How well your experience and project bullets demonstrate the responsibilities in the job description.",
    scoring:
      "Each responsibility is compared with your experience and project bullets by wording overlap and shared skills. When the job states a minimum number of years, dated experience is checked as part of this category.",
  },
  {
    key: "evidence",
    label: CATEGORY_LABELS.evidence,
    weight: 15,
    description: "Whether matched skills are demonstrated in action, not only listed.",
    scoring:
      "A skill earns full credit when a bullet in Experience or Projects shows it in use. A skill that is only listed earns partial credit. One quarter of this category reflects bullet quality (action verbs and concrete results). A snippet already used as the primary evidence for another category is not counted twice.",
  },
  {
    key: "education",
    label: CATEGORY_LABELS.education,
    weight: 10,
    description: "Degree level, field of study and certifications when the job specifies them.",
    scoring:
      "Scored only when the job description states an education requirement. Degree level must meet the requirement; a different field earns partial credit.",
  },
  {
    key: "keywords",
    label: CATEGORY_LABELS.keywords,
    weight: 10,
    description: "Use of the job description's own terminology.",
    scoring:
      "Weighted coverage of the job's most important terms. Repeating a term has diminishing returns, and unusually repeated terms are discounted and flagged.",
  },
  {
    key: "structure",
    label: CATEGORY_LABELS.structure,
    weight: 10,
    description: "Contact details, standard sections, complete entries, readable bullets and measurable results.",
    scoring:
      "A checklist of transparent checks. Upload parsing problems are reported separately as confidence warnings and do not lower this score.",
  },
];

export interface ActiveRubric {
  version: string;
  categories: RubricCategory[];
  custom: boolean;
}

let cached: ActiveRubric | null = null;

/** Returns the rubric configured on the server (cached per process). */
export function getActiveRubric(): ActiveRubric {
  if (cached) return cached;
  const raw = process.env.RUBRIC_WEIGHTS;
  if (!raw) {
    cached = { version: RUBRIC_VERSION, categories: DEFAULT_RUBRIC, custom: false };
    return cached;
  }
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const categories = DEFAULT_RUBRIC.map((category) => {
      const value = parsed[category.key];
      const weight = typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : category.weight;
      return { ...category, weight };
    });
    const total = categories.reduce((sum, category) => sum + category.weight, 0);
    if (total <= 0) throw new Error("weights must sum to a positive number");
    cached = { version: `${RUBRIC_VERSION}+custom`, categories, custom: true };
  } catch {
    cached = { version: RUBRIC_VERSION, categories: DEFAULT_RUBRIC, custom: false };
  }
  return cached;
}

export function resetRubricCache(): void {
  cached = null;
}
