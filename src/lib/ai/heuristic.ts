import { getSkill } from "../parsing/skills-taxonomy";
import { FIRST_PERSON, hasMetric, normalizeText, startsWithActionVerb } from "../parsing/terms";

/**
 * Rule-based writing assistant.
 *
 * It only rearranges and tightens the user's own words and swaps weak openers
 * for stronger verbs. It never adds skills, employers, achievements or numbers.
 * When a measurable result is missing it asks a question instead of inventing one.
 */

export interface RewriteContext {
  jobTitle?: string;
  requirement?: string;
  sectionTitle?: string;
  entryTitle?: string;
  skills?: string[];
  experienceSummary?: string;
}

export interface RewriteAlternative {
  label: string;
  text: string;
  rationale: string;
}

export interface RewriteResult {
  alternatives: RewriteAlternative[];
  questions: string[];
  warnings: string[];
}

const IRREGULAR_PAST: Record<string, string> = {
  build: "built", lead: "led", run: "ran", writ: "wrote", mak: "made", tak: "took", get: "got", keep: "kept",
  hold: "held", meet: "met", send: "sent", spend: "spent", win: "won", begin: "began", find: "found", giv: "gave",
  grow: "grew", know: "knew", see: "saw", teach: "taught", think: "thought", bring: "brought", buy: "bought",
  catch: "caught", choos: "chose", driv: "drove", eat: "ate", fall: "fell", feel: "felt", forget: "forgot",
  hear: "heard", leav: "left", los: "lost", pay: "paid", read: "read", say: "said", sell: "sold", sit: "sat",
  speak: "spoke", stand: "stood", tell: "told", understand: "understood", cut: "cut", put: "put", set: "set",
  analyz: "analyzed", analyz: "analysed", creat: "created", manag: "managed", develop: "developed",
};

function gerundToPast(word: string): string {
  const lower = word.toLowerCase();
  if (!lower.endsWith("ing") || lower.length < 5) return word;
  if (lower.endsWith("ying")) return `${lower.slice(0, -3)}ied`;
  let base = lower.slice(0, -3);
  if (base.length >= 3 && base[base.length - 1] === base[base.length - 2] && !/(ll|ss|ee)$/.test(base)) {
    base = base.slice(0, -1);
  }
  const past = IRREGULAR_PAST[base];
  if (past) return past;
  if (base.endsWith("e")) return `${base}d`;
  if (base.endsWith("c")) return `${base}ked`;
  return `${base}ed`;
}

function capitalize(text: string): string {
  if (!text) return text;
  return text[0].toUpperCase() + text.slice(1);
}

const OPENERS: [RegExp, "gerund" | "contributed" | "supported" | "rest"][] = [
  [/^(?:i\s+)?(?:was\s+)?(?:responsible for|tasked with|in charge of|duties included|responsibilities included)\s+/i, "gerund"],
  [/^(?:i\s+)?(?:worked|working)\s+on\s+/i, "contributed"],
  [/^(?:i\s+)?helped\s+(?:to\s+|with\s+|in\s+)?/i, "contributed"],
  [/^(?:i\s+)?(?:assisted|assisting)\s+(?:in|with|on|to)?\s*/i, "supported"],
  [/^(?:i\s+)?(?:participated|involved|was involved|engaged)\s+in\s+/i, "contributed"],
  [/^(?:i\s+)?(?:my role was to|my job was to|i was asked to|i had to)\s+/i, "rest"],
  [/^(?:i\s+)?(?:worked|working)\s+(?:as|at|with)\s+[^,]{2,60},\s*(?:where\s+)?(?:i\s+)?/i, "rest"],
  [/^i\s+/i, "rest"],
];

const WEAK_VERBS: [RegExp, string][] = [
  [/^handled\b/i, "Managed"],
  [/^dealt with\b/i, "Resolved"],
  [/^did\b/i, "Completed"],
  [/^made\b/i, "Created"],
  [/^was\s+/i, ""],
  [/^were\s+/i, ""],
  [/^utilized\b/i, "Used"],
  [/^played a (?:key|major|important) role in\b/i, "Contributed to"],
];

const FILLER: [RegExp, string][] = [
  [/\bin order to\b/gi, "to"],
  [/\ba lot of\b/gi, "many"],
  [/\bvarious\b/gi, ""],
  [/\bmultiple different\b/gi, "multiple"],
  [/\bsuccessfully\b/gi, ""],
  [/\bas well as\b/gi, "and"],
  [/\bon a daily basis\b/gi, "daily"],
  [/\bfrom time to time\b/gi, "periodically"],
  [/\betc\.?/gi, ""],
  [/\bamong others\b/gi, ""],
  [/\band more\b/gi, ""],
  [/\butilized\b/gi, "used"],
  [/\bwas able to\b/gi, ""],
];

function tighten(text: string): string {
  let out = text;
  for (const [pattern, replacement] of FILLER) out = out.replace(pattern, replacement);
  return out
    .replace(/\s+,/g, ",")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([,.;])/g, "$1")
    .replace(/^[,;\s]+/, "")
    .replace(/[,;\s]+$/, "")
    .trim();
}

function removeFirstPerson(text: string): { text: string; changed: boolean } {
  if (!FIRST_PERSON.test(text)) return { text, changed: false };
  const out = text
    .replace(/\b(?:i|me|myself|we|us|ourselves)\b/gi, "")
    .replace(/\b(?:my|our)\b/gi, "the")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([,.;])/g, "$1")
    .trim();
  return { text: out, changed: true };
}

function strengthen(text: string): string {
  let out = text.trim();
  for (const [pattern, mode] of OPENERS) {
    const match = out.match(pattern);
    if (!match) continue;
    const rest = out.slice(match[0].length).trim();
    if (mode === "gerund") {
      const [first, ...others] = rest.split(/\s+/);
      out = [capitalize(gerundToPast(first)), ...others].join(" ");
    } else if (mode === "contributed") {
      out = `Contributed to ${rest}`;
    } else if (mode === "supported") {
      out = `Supported ${rest}`;
    } else {
      out = rest;
    }
    break;
  }
  for (const [pattern, replacement] of WEAK_VERBS) {
    if (pattern.test(out)) {
      out = out.replace(pattern, replacement).replace(/\s{2,}/g, " ").trim();
      break;
    }
  }
  return out;
}

function rewriteBullet(text: string): RewriteResult {
  const original = normalizeText(text).replace(/\s+/g, " ").trim();
  const warnings: string[] = [];
  const questions: string[] = [];
  const alternatives: RewriteAlternative[] = [];

  const withoutPronouns = removeFirstPerson(original);
  if (withoutPronouns.changed) warnings.push("First-person pronouns were removed. Resumes usually use an implied subject.");

  let improved = tighten(strengthen(withoutPronouns.text));
  improved = capitalize(improved.replace(/[.;,\s]+$/, ""));

  if (improved && improved !== original.replace(/[.;,\s]+$/, "")) {
    alternatives.push({
      label: "Action-oriented",
      text: improved,
      rationale: "Leads with a stronger verb, removes filler and keeps your original meaning.",
    });
  }

  // Concise variant: drop parentheticals and trailing clauses that add little.
  let concise = improved
    .replace(/\s*\([^)]*\)/g, "")
    .replace(/,\s*(?:which|that)\s+(?:is|was|were|are)\s+[^,.]+$/i, "")
    .trim();
  concise = tighten(concise);
  if (concise && concise.length >= 25 && concise.length <= improved.length - 15 && concise !== improved) {
    alternatives.push({
      label: "Concise",
      text: capitalize(concise),
      rationale: "Shorter version for readability. Check that it still says what you mean.",
    });
  }

  // Result-focused variant when a result clause exists.
  const resultMatch = improved.match(/,\s*((?:resulting in|leading to|which (?:reduced|improved|increased|saved|led to)|reducing|improving|increasing|saving|cutting|boosting|driving|enabling|allowing)\b.+)$/i);
  if (resultMatch) {
    const lead = improved.slice(0, resultMatch.index);
    const result = resultMatch[1].trim();
    if (lead.length >= 25) {
      alternatives.push({
        label: "Result-focused",
        text: `${capitalize(lead)}, ${result}`,
        rationale: "Keeps the outcome visible, which is what reviewers scan for.",
      });
    }
  }

  if (alternatives.length === 0) {
    alternatives.push({
      label: "Polished",
      text: improved || original,
      rationale: "This bullet is already direct. No wording changes were needed.",
    });
  }

  if (!hasMetric(original)) {
    questions.push(
      "What measurable result can you share for this bullet? For example time saved, error reduction, users served or team size. Only include numbers you can verify.",
    );
  }
  if (!startsWithActionVerb(improved)) {
    questions.push("What did you actually do here? Start the bullet with a verb such as Built, Led, Analyzed or Reduced.");
  }
  if (original.length > 220) {
    warnings.push("This bullet is long. One or two lines is easier to scan.");
  }
  if (original.length < 30) {
    warnings.push("This bullet is very short. Add what you did, how, and what resulted.");
  }

  return { alternatives: alternatives.slice(0, 3), questions, warnings };
}

const CATEGORY_LABELS: Record<string, string> = {
  language: "Languages",
  framework: "Frameworks & Libraries",
  data: "Data & Machine Learning",
  database: "Databases",
  cloud: "Cloud",
  devops: "DevOps & Infrastructure",
  tool: "Tools",
  design: "Design",
  business: "Business",
  soft: "Soft Skills",
  security: "Security",
  engineering: "Engineering",
  mobile: "Mobile",
  domain: "Domain Knowledge",
  other: "Other",
};

function rewriteSkills(text: string): RewriteResult {
  const items = normalizeText(text)
    .split(/[\n,;•|]+/)
    .map((item) => item.replace(/^[-*]\s*/, "").trim())
    .filter(Boolean);
  const groups = new Map<string, string[]>();
  const unknown: string[] = [];
  for (const item of items) {
    const skill = getSkill(item);
    if (skill) {
      const label = CATEGORY_LABELS[skill.category] ?? "Other";
      const list = groups.get(label) ?? [];
      if (!list.some((existing) => existing.toLowerCase() === skill.name.toLowerCase())) list.push(skill.name);
      groups.set(label, list);
    } else if (!unknown.some((existing) => existing.toLowerCase() === item.toLowerCase())) {
      unknown.push(item);
    }
  }
  const alternatives: RewriteAlternative[] = [];
  if (groups.size > 0) {
    const lines = [...groups.entries()].map(([label, values]) => `${label}: ${values.join(", ")}`);
    if (unknown.length) lines.push(`Other: ${unknown.join(", ")}`);
    alternatives.push({
      label: "Grouped by category",
      text: lines.join("\n"),
      rationale: "Grouped skills are faster to scan and easier to match against a job description.",
    });
  }
  const sorted = [...items].sort((a, b) => a.localeCompare(b));
  alternatives.push({
    label: "Alphabetical list",
    text: sorted.join(", "),
    rationale: "A simple, consistent order. Keep only skills you can discuss.",
  });
  return {
    alternatives,
    questions: ["Which of these have you used in a project, internship or job? Keep only those you can support with an example."],
    warnings: groups.has("Soft Skills")
      ? ["Soft skills are more convincing in bullets than in a list. Consider moving them into experience bullets."]
      : [],
  };
}

function rewriteSummary(text: string, context?: RewriteContext): RewriteResult {
  const original = normalizeText(text).replace(/\s+/g, " ").trim();
  const withoutPronouns = removeFirstPerson(original);
  const polished = capitalize(tighten(withoutPronouns.text).replace(/[.;\s]+$/, ""));
  const alternatives: RewriteAlternative[] = [
    {
      label: "Polished",
      text: polished,
      rationale: "Tightens wording and removes first-person language without changing your claims.",
    },
  ];
  const skills = (context?.skills ?? []).slice(0, 4);
  if (skills.length >= 2 && !skills.every((skill) => original.toLowerCase().includes(skill.toLowerCase()))) {
    const role = context?.jobTitle?.trim();
    const lead = role ? `${role} candidate` : "Early-career candidate";
    const firstSentence = polished.split(/(?<=[.!?])\s+/)[0] ?? polished;
    alternatives.push({
      label: "Role-focused",
      text: `${lead} with hands-on experience in ${skills.join(", ")}. ${firstSentence}`,
      rationale: "Names the target role and the skills from your own resume. Adjust the wording to match your voice.",
    });
  }
  const sentences = polished.split(/(?<=[.!?])\s+/).filter(Boolean);
  if (sentences.length > 3) {
    alternatives.push({
      label: "Concise",
      text: sentences.slice(0, 3).join(" "),
      rationale: "Two to three sentences is usually enough for a summary.",
    });
  }
  return {
    alternatives: alternatives.slice(0, 3),
    questions: ["What role are you targeting, and what is the strongest evidence you can offer for it?"],
    warnings: withoutPronouns.changed ? ["First-person pronouns were removed."] : [],
  };
}

export function heuristicRewrite(
  text: string,
  kind: "bullet" | "summary" | "skills",
  context?: RewriteContext,
): RewriteResult {
  if (kind === "skills") return rewriteSkills(text);
  if (kind === "summary") return rewriteSummary(text, context);
  return rewriteBullet(text);
}

/** Best single rewrite for recommendation cards. */
export function quickRewrite(text: string): string | null {
  const result = rewriteBullet(text);
  const preferred = result.alternatives.find((alternative) => alternative.label !== "Polished") ?? result.alternatives[0];
  if (!preferred || preferred.text === text.trim()) return null;
  return preferred.text;
}
