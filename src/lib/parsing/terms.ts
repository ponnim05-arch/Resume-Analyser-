/**
 * Text normalization, tokenization and term matching primitives shared by the
 * parsers and the analysis engine.
 */

const FANCY_MAP: Record<string, string> = {
  "\u2018": "'",
  "\u2019": "'",
  "\u201c": '"',
  "\u201d": '"',
  "\u2013": "-",
  "\u2014": "-",
  "\u2015": "-",
  "\u2212": "-",
  "\u00a0": " ",
  "\u200b": "",
  "\u200c": "",
  "\u200d": "",
  "\ufeff": "",
  "\u2022": "•",
  "\u25cf": "•",
  "\u25aa": "•",
  "\u25e6": "•",
  "\u2043": "•",
  "\u2023": "•",
  "\u2713": "•",
  "\u2714": "•",
  "\u2192": "->",
  "\u00d7": "x",
};

/** Replace typographic characters and collapse whitespace. */
export function normalizeText(input: string): string {
  let out = "";
  for (const ch of input) out += FANCY_MAP[ch] ?? ch;
  return out.replace(/[ \t]+/g, " ").replace(/\r\n?/g, "\n");
}

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const BOUNDARY_BEFORE = "(?<![A-Za-z0-9_+#.\\-])";
const BOUNDARY_AFTER = "(?![A-Za-z0-9_+#.\\-&])";

/**
 * Variants of a term that should all count as the same mention. Case-sensitive
 * matching keeps the term's original casing (e.g. "Power BI" stays "Power BI").
 */
export function termVariants(term: string, caseSensitive = false): string[] {
  const base = normalizeText(term).trim().replace(/\s+/g, " ");
  if (!base) return [];
  const canonical = caseSensitive ? base : base.toLowerCase();
  const variants = new Set<string>([canonical]);
  if (canonical.includes("-")) variants.add(canonical.replace(/-/g, " "));
  const stripped = canonical.replace(/[^a-zA-Z0-9 ]/g, "").replace(/\s+/g, "");
  if (stripped.length >= 4 && /[./\- ]/.test(canonical)) {
    variants.add(stripped);
    const spaced = canonical.replace(/[.\-/]+/g, " ").replace(/\s+/g, " ").trim();
    if (spaced) variants.add(spaced);
  }
  return [...variants];
}

const regexCache = new Map<string, RegExp>();

function compile(term: string, caseSensitive: boolean): RegExp {
  const key = `${caseSensitive ? "cs" : "ci"}:${term}`;
  let regex = regexCache.get(key);
  if (!regex) {
    const pattern = `${BOUNDARY_BEFORE}${escapeRegExp(term)}${BOUNDARY_AFTER}`;
    regex = new RegExp(pattern, caseSensitive ? "g" : "gi");
    regexCache.set(key, regex);
  }
  return regex;
}

export interface TermMatchOptions {
  caseSensitive?: boolean;
}

/** Count non-overlapping mentions of a term (with boundary checks). */
export function countTerm(text: string, term: string, options?: TermMatchOptions): number {
  if (!text || !term) return 0;
  const normalized = normalizeText(text);
  let total = 0;
  for (const variant of termVariants(term, options?.caseSensitive ?? false)) {
    const regex = compile(variant, options?.caseSensitive ?? false);
    regex.lastIndex = 0;
    const matches = normalized.match(regex);
    total += matches ? matches.length : 0;
  }
  return total;
}

export function hasTerm(text: string, term: string, options?: TermMatchOptions): boolean {
  return countTerm(text, term, options) > 0;
}

/** First index (in the normalized text) where the term appears, or -1. */
export function indexOfTerm(text: string, term: string, options?: TermMatchOptions): number {
  if (!text || !term) return -1;
  const normalized = normalizeText(text);
  let best = -1;
  for (const variant of termVariants(term, options?.caseSensitive ?? false)) {
    const regex = compile(variant, options?.caseSensitive ?? false);
    regex.lastIndex = 0;
    const match = regex.exec(normalized);
    if (match && (best === -1 || match.index < best)) best = match.index;
  }
  return best;
}

/** Build a short snippet around a term occurrence, for evidence display. */
export function snippetAround(text: string, term: string, radius = 90): string | null {
  const index = indexOfTerm(text, term);
  if (index === -1) return null;
  const start = Math.max(0, index - radius);
  const end = Math.min(text.length, index + term.length + radius);
  const prefix = start > 0 ? "…" : "";
  const suffix = end < text.length ? "…" : "";
  return `${prefix}${text.slice(start, end).trim()}${suffix}`;
}

// ---------------------------------------------------------------------------
// Tokenization + light stemming
// ---------------------------------------------------------------------------

export const STOPWORDS = new Set(
  [
    "a", "about", "above", "across", "after", "again", "against", "all", "also", "am", "an", "and", "any", "are", "as", "at",
    "be", "because", "been", "before", "being", "below", "between", "both", "but", "by", "can", "could", "did", "do", "does",
    "doing", "down", "during", "each", "few", "for", "from", "further", "had", "has", "have", "having", "he", "her", "here",
    "hers", "herself", "him", "himself", "his", "how", "i", "if", "in", "into", "is", "it", "its", "itself", "just", "me",
    "more", "most", "my", "myself", "no", "nor", "not", "now", "of", "off", "on", "once", "only", "or", "other", "our",
    "ours", "ourselves", "out", "over", "own", "same", "she", "should", "so", "some", "such", "than", "that", "the", "their",
    "theirs", "them", "themselves", "then", "there", "these", "they", "this", "those", "through", "to", "too", "under",
    "until", "up", "very", "was", "we", "were", "what", "when", "where", "which", "while", "who", "whom", "why", "will",
    "with", "would", "you", "your", "yours", "yourself", "yourselves",
    // resume / job-description filler
    "ability", "able", "across", "additional", "apply", "applying", "candidate", "candidates", "company", "demonstrated",
    "desired", "duties", "effective", "ensure", "ensuring", "environment", "equivalent", "excellent", "existing", "experience",
    "experienced", "familiar", "familiarity", "good", "great", "help", "helping", "high", "highly", "ideal", "ideally",
    "including", "individual", "individuals", "industry", "information", "internal", "join", "joining", "key", "knowledge",
    "like", "looking", "maintain", "minimum", "modern", "multiple", "must", "need", "needed", "needs", "new", "nice",
    "opportunity", "organization", "others", "paced", "passion", "plus", "position", "positive", "preferred", "prior",
    "proficiency", "proficient", "provide", "qualifications", "related", "relevant", "required", "requirements",
    "responsibilities", "responsibility", "role", "seeking", "skills", "solid", "strong", "team", "teams", "technologies",
    "technology", "tools", "understanding", "using", "value", "values", "well", "work", "working", "world", "year", "years",
    "you", "your", "fast", "dynamic", "collaborative", "environment", "closely", "within", "part", "members", "member",
    "contribute", "contributing", "drive", "driving", "deliver", "delivering", "build", "building", "create", "creating",
    "develop", "developing", "design", "designing", "implement", "implementing", "support", "supporting", "manage", "managing",
    "process", "processes", "project", "projects", "product", "products", "business", "customer", "customers", "user", "users",
    "client", "clients", "data", "system", "systems", "software", "application", "applications", "service", "services",
    "solution", "solutions", "platform", "platforms", "feature", "features", "function", "functions", "across", "level",
    "senior", "junior", "entry", "mid", "lead", "staff", "principal", "based", "global", "local", "remote", "hybrid",
    "onsite", "office", "location", "salary", "benefits", "medical", "dental", "vision", "paid", "time", "equal",
    "opportunity", "employer", "employment", "status", "gender", "race", "veteran", "disability", "sexual", "orientation",
    "national", "origin", "religion", "age", "identity", "expression", "characteristic", "protected", "law", "laws",
    "regard", "without", "compensation", "package", "perks", "culture", "mission", "vision", "values", "believe", "believes",
    "people", "person", "every", "day", "make", "makes", "making", "want", "wants", "looking", "seeking", "join", "us",
    "our", "we", "who", "what", "why", "how", "when", "where", "which", "that", "this", "these", "those", "their", "they",
  ].map((word) => word.toLowerCase()),
);

export function stem(word: string): string {
  const w = word.toLowerCase();
  if (w.length <= 3) return w;
  if (w.endsWith("ies") && w.length > 4) return `${w.slice(0, -3)}y`;
  if (w.endsWith("ing") && w.length > 5) {
    let base = w.slice(0, -3);
    if (base.length >= 3 && base[base.length - 1] === base[base.length - 2]) base = base.slice(0, -1);
    return base;
  }
  if (w.endsWith("ed") && w.length > 4) return w.slice(0, -2);
  if (w.endsWith("es") && w.length > 4) return w.slice(0, -2);
  if (w.endsWith("s") && !w.endsWith("ss") && w.length > 3) return w.slice(0, -1);
  return w;
}

/** Verb / action concepts used to align responsibilities with bullets. */
const CONCEPT_GROUPS: Record<string, string[]> = {
  build: ["build", "built", "develop", "creat", "implement", "engineer", "code", "program", "architect", "construct", "author", "writ", "cod"],
  maintain: ["maintain", "support", "operat", "sustain", "upkeep", "administr", "servic"],
  design: ["design", "architect", "plan", "blueprint", "wirefram", "prototyp", "model"],
  lead: ["lead", "led", "spearhead", "direct", "supervis", "oversaw", "oversee", "head", "chair", "guid", "mentor"],
  manage: ["manag", "coordinat", "organ", "orchestrat", "own", "ran", "run", "handl"],
  mentor: ["mentor", "coach", "train", "onboard", "teach", "guid", "tutor"],
  collaborate: ["collaborat", "partner", "coordinat", "team", "liais"],
  analyze: ["analyz", "analys", "evaluat", "assess", "investigat", "examin", "review", "research", "explor", "studi", "audit", "inspect"],
  improve: ["improv", "optim", "enhanc", "refin", "streamlin", "accelerat", "boost", "upgrad", "moderniz", "revamp"],
  reduce: ["reduc", "decreas", "cut", "lower", "minim", "shorten", "sav", "trim"],
  increase: ["increas", "grow", "boost", "rais", "expand", "scal", "doubl", "tripl"],
  automate: ["automat", "script", "streamlin"],
  test: ["test", "validat", "verif", "qa", "debug", "troubleshoot", "check"],
  deploy: ["deploy", "releas", "ship", "launch", "rollout", "publish"],
  document: ["document", "writ", "draft", "author", "publish", "record"],
  present: ["present", "communicat", "report", "pitch", "brief", "demo"],
  monitor: ["monitor", "track", "observ", "surveil", "measur", "metric"],
  deliver: ["deliv", "produc", "ship", "complet", "finish", "execut", "achiev"],
  integrate: ["integrat", "connect", "link", "interfac", "migrat", "onboard"],
  research: ["research", "explor", "investigat", "benchmark", "studi"],
  sell: ["sell", "sold", "pitch", "negotiat", "clos"],
  support: ["support", "assist", "help", "aid", "serv", "resolv", "address", "fix", "tackl"],
  gather: ["gather", "collect", "compil", "sourc", "acquir", "captur"],
  organize: ["organ", "schedul", "plan", "arrang", "priorit"],
};

const CONCEPT_BY_STEM = new Map<string, string>();
for (const [concept, words] of Object.entries(CONCEPT_GROUPS)) {
  for (const word of words) {
    if (!CONCEPT_BY_STEM.has(word)) CONCEPT_BY_STEM.set(word, concept);
    const stemmed = stem(word);
    if (!CONCEPT_BY_STEM.has(stemmed)) CONCEPT_BY_STEM.set(stemmed, concept);
  }
}

export function conceptOf(token: string): string {
  const stemmed = stem(token);
  return CONCEPT_BY_STEM.get(token) ?? CONCEPT_BY_STEM.get(stemmed) ?? stemmed;
}

/** Content tokens of a text, stemmed and stopword-filtered. */
export function contentTokens(text: string): string[] {
  const normalized = normalizeText(text).toLowerCase();
  const raw = normalized.split(/[^a-z0-9+#]+/).filter(Boolean);
  const tokens: string[] = [];
  for (const token of raw) {
    if (token.length < 2) continue;
    if (STOPWORDS.has(token)) continue;
    const stemmed = stem(token);
    if (STOPWORDS.has(stemmed)) continue;
    tokens.push(stemmed);
  }
  return tokens;
}

/** Concept tokens (verbs collapsed into concepts) used for similarity. */
export function conceptTokens(text: string): string[] {
  return contentTokens(text).map(conceptOf);
}

export function tokenSet(text: string): Set<string> {
  return new Set(conceptTokens(text));
}

/** Overlap ratio: share of `reference` tokens that also appear in `candidate`. */
export function overlapRatio(reference: string, candidate: string): number {
  const ref = tokenSet(reference);
  if (ref.size === 0) return 0;
  const cand = tokenSet(candidate);
  let hits = 0;
  for (const token of ref) if (cand.has(token)) hits++;
  return hits / ref.size;
}

export const ACTION_VERBS = new Set(
  [
    "accelerated", "achieved", "adapted", "administered", "advised", "advocated", "analyzed", "architected", "assembled",
    "assessed", "audited", "authored", "automated", "balanced", "benchmarked", "boosted", "built", "captured", "chaired",
    "championed", "collaborated", "compiled", "conducted", "configured", "consolidated", "constructed", "converted",
    "coordinated", "created", "cut", "debugged", "decreased", "defined", "delivered", "deployed", "designed", "detected",
    "developed", "devised", "diagnosed", "directed", "documented", "doubled", "drove", "earned", "edited", "eliminated",
    "engineered", "enhanced", "established", "evaluated", "examined", "executed", "expanded", "expedited", "facilitated",
    "forecasted", "formulated", "founded", "generated", "grew", "guided", "headed", "identified", "implemented",
    "improved", "increased", "initiated", "innovated", "integrated", "introduced", "investigated", "launched", "led",
    "leveraged", "maintained", "managed", "mapped", "mentored", "migrated", "minimized", "modernized", "monitored",
    "negotiated", "optimized", "orchestrated", "organized", "oversaw", "partnered", "performed", "pioneered", "planned",
    "prepared", "presented", "prioritized", "produced", "programmed", "published", "quantified", "raised", "ranked",
    "rebuilt", "reduced", "refactored", "resolved", "restructured", "revamped", "reviewed", "scaled", "secured",
    "shipped", "simplified", "solved", "spearheaded", "standardized", "streamlined", "strengthened", "supervised",
    "supported", "surpassed", "tested", "trained", "transformed", "tripled", "troubleshot", "unified", "upgraded",
    "validated", "won", "wrote",
  ].map((word) => word.toLowerCase()),
);

export function startsWithActionVerb(text: string): boolean {
  const first = normalizeText(text)
    .toLowerCase()
    .replace(/^[^a-z]+/, "")
    .split(/[^a-z]+/)[0];
  if (!first) return false;
  return ACTION_VERBS.has(first) || ACTION_VERBS.has(stem(first)) || CONCEPT_BY_STEM.has(first);
}

/** Numeric evidence such as percentages, multipliers, money, counts. */
const METRIC_PATTERNS: RegExp[] = [
  /\d+(?:\.\d+)?\s?%/,
  /\$\s?\d[\d,.]*\s?(?:k|m|b|bn|million|billion|thousand)?\b/i,
  /\b\d+(?:\.\d+)?x\b/i,
  /\b\d[\d,]{1,}\+?\s?(?:users|customers|clients|students|employees|engineers|developers|members|people|requests|queries|records|rows|events|orders|transactions|visits|views|downloads|leads|accounts|projects|products|features|services|servers|instances|models|pipelines|reports|dashboards|tickets|issues|bugs|tests|cases|samples|participants|attendees|volunteers|hours|days|weeks|months|minutes|seconds|ms)\b/i,
  /\b(?:by|to|from)\s+\d[\d,.]*\s?(?:k|m|bn|million|thousand)?\b/i,
  /\b\d+(?:\.\d+)?\s?(?:ms|seconds|minutes|hours|days|weeks|months|years)\b/i,
  /\b(?:gpa|cgpa)\s?:?\s?\d+(?:\.\d+)?/i,
];

export function hasMetric(text: string): boolean {
  return METRIC_PATTERNS.some((pattern) => pattern.test(text));
}

export const FIRST_PERSON = /\b(i|me|my|mine|myself|we|our|ours|us)\b/i;

export function wordCount(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}
