import { uid } from "../utils";
import type {
  DegreeLevel,
  EducationRequirement,
  ExperienceRequirement,
  JobKeyword,
  JobMetadata,
  JobRequirements,
  Requirement,
  RequirementKind,
} from "../schemas/job";
import { findSkills } from "../parsing/skill-matcher";
import { normalizeText } from "../parsing/terms";

/**
 * Job-description parser: turns pasted text into a structured, reviewable list
 * of requirements. Everything is heuristic and transparent – the UI lets the
 * user correct the result before analysis.
 */

type Bucket = "intro" | "responsibilities" | "required" | "preferred" | "ignore";

const HEADINGS: [Bucket, RegExp][] = [
  [
    "responsibilities",
    /^(?:key |main |primary |job |role |core )?(?:responsibilities|duties|accountabilities|what you'll do|what you will do|what you'll be doing|what you will be doing|in this role|your impact|what you'll accomplish|key deliverables|deliverables|day-to-day|day to day|the work|what you'll work on)$/,
  ],
  [
    "required",
    /^(?:minimum |basic |required |mandatory |essential |key |core |job |technical )?(?:qualifications|requirements|required qualifications|minimum qualifications|basic qualifications|required skills|technical skills|skills|skills and experience|skills & experience|what you'll need|what you will need|what we're looking for|what we are looking for|who you are|you have|must have|must-haves|must haves|competencies|eligibility|eligibility criteria|required competencies|job requirements|qualification requirements|requirements and skills|skills and qualifications|technical requirements|what you bring|what you'll bring|your qualifications|who we're looking for|desired profile|candidate profile|profile|education|academic background|academic qualifications|degree|education requirements|educational requirements|education and experience|experience|years of experience|work experience|experience requirements|relevant experience)$/,
  ],
  [
    "preferred",
    /^(?:preferred |desired |additional |nice to have |nice-to-have |bonus |plus |good to have |optional )?(?:qualifications|skills|requirements|experience|competencies|bonus points|pluses|extra credit|additional skills|preferred qualifications|nice to have|nice-to-have|bonus|pluses|good to have|desired qualifications|additional qualifications|what sets you apart|standout|it would be great if|even better if)$/,
  ],
  [
    "intro",
    /^(?:job description|job summary|overview|about the role|about this role|role overview|the role|position overview|about the job|summary|description|opportunity|background|context)$/,
  ],
  [
    "ignore",
    /^(?:benefits|perks|compensation|salary|what we offer|why join us|why us|about us|about the company|about our company|company overview|who we are|our mission|our values|equal opportunity|eeo|diversity|inclusion|diversity and inclusion|how to apply|application process|interview process|location|work authorization|notice|disclaimer|additional information|equal employment opportunity|our story|our culture|culture|values|growth|perks and benefits|wellness|flexibility|remote work|company|organization)$/,
  ],
];

const BULLET_PREFIX = /^\s*(?:[•●◦▪▫‣⁃–—\-*·>»✓✔+]\s+|\d{1,2}[.)]\s+)/;

const PREFERRED_HINT = /\b(nice[- ]to[- ]have|bonus|preferred|ideally|desirable|a plus|good to have|advantageous|optional|not required)\b/i;
const EOE_HINT =
  /\b(equal opportunity|equal employment|race,? color|sexual orientation|veteran status|disability|reasonable accommodation|competitive salary|health insurance|401\(?k\)?|paid time off|dental|vision insurance|life insurance|parental leave|commuter|wellness stipend|background check)\b/i;
const REQUIREMENT_HINT =
  /^(?:we are looking for|we're looking for|we seek|seeking|the ideal candidate|ideal candidate|candidate will|you will|you'll|you should|you must|must have|should have|minimum|at least|proficiency|proficient|experience with|experience in|knowledge of|familiarity with|strong|excellent|ability to|comfortable with|understanding of|skilled in|expertise in|passion for|degree in|bachelor|master|phd|ph\.d|1\+|2\+|3\+|4\+|5\+|\d+\+?\s*years?)\b/i;

const JD_VERBS = new Set(
  [
    "develop", "design", "build", "create", "implement", "maintain", "manage", "lead", "collaborate", "work", "analyze",
    "drive", "support", "own", "partner", "deliver", "ensure", "coordinate", "plan", "execute", "monitor", "improve",
    "optimize", "write", "review", "test", "deploy", "troubleshoot", "communicate", "present", "research", "train",
    "mentor", "handle", "assist", "contribute", "participate", "prepare", "conduct", "perform", "scale", "automate",
    "integrate", "gather", "translate", "define", "prioritize", "identify", "establish", "oversee", "guide", "help",
    "assist", "evaluate", "assess", "investigate", "resolve", "respond", "organize", "schedule", "facilitate", "champion",
    "spearhead", "architect", "engineer", "program", "configure", "install", "upgrade", "migrate", "refactor", "debug",
    "document", "report", "track", "measure", "forecast", "budget", "negotiate", "sell", "pitch", "recruit", "onboard",
    "advise", "consult", "educate", "advocate", "shape", "craft", "prototype", "wireframe", "conduct", "run", "own",
  ].map((word) => word.toLowerCase()),
);

const DEGREE_HINT = /\b(bachelor|master|b\.?tech|b\.?s\.?|b\.?a\.?|m\.?s\.?|m\.?tech|mba|ph\.?d|doctorate|degree|diploma|high school|secondary school|graduat(?:e|ing|ion)|undergraduate|pursuing)\b/i;
const YEARS_REGEX = /\b(\d{1,2})\s*\+?\s*(?:-|–|to)?\s*(\d{1,2})?\s*\+?\s*(?:years?|yrs?)\b/i;

const DEGREE_LEVELS: [DegreeLevel, RegExp][] = [
  ["doctorate", /\b(ph\.?d|doctorate|d\.?phil|doctoral)\b/i],
  ["master", /\b(master'?s?|m\.?s\.?|m\.?tech|mba|m\.?a\.?|m\.?sc|m\.?e\.?|postgraduate)\b/i],
  ["bachelor", /\b(bachelor'?s?|b\.?s\.?|b\.?a\.?|b\.?tech|b\.?e\.?|b\.?sc|b\.?com|undergraduate|graduating|pursuing)\b/i],
  ["associate", /\b(associate'?s? degree|diploma)\b/i],
  ["high_school", /\b(high school|secondary school|12th|class xii)\b/i],
];

const FIELD_KEYWORDS = [
  "computer science", "computer engineering", "software engineering", "information technology", "information systems",
  "data science", "data analytics", "artificial intelligence", "machine learning", "mathematics", "statistics",
  "engineering", "electrical engineering", "mechanical engineering", "civil engineering", "chemical engineering",
  "electronics", "business administration", "business", "management", "finance", "accounting", "economics",
  "marketing", "communications", "psychology", "design", "graphic design", "interaction design", "physics", "chemistry",
  "biology", "biotechnology", "pharmacy", "nursing", "law", "education", "hospitality", "operations", "supply chain",
  "human resources", "public policy", "journalism", "media", "architecture", "liberal arts", "english",
];

const STOP_CAPITALIZED = new Set(
  [
    "we", "you", "our", "your", "the", "this", "that", "these", "those", "about", "who", "what", "why", "how", "when",
    "where", "job", "role", "team", "company", "experience", "requirements", "responsibilities", "qualifications",
    "skills", "benefits", "position", "candidate", "candidates", "opportunity", "overview", "summary", "description",
    "location", "remote", "hybrid", "onsite", "full", "time", "part", "contract", "intern", "internship", "senior",
    "junior", "lead", "staff", "principal", "manager", "engineer", "developer", "analyst", "designer", "scientist",
    "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday", "january", "february", "march", "april",
    "may", "june", "july", "august", "september", "october", "november", "december", "usa", "india", "uk", "eu", "us",
    "equal", "employment", "opportunity", "employer", "all", "any", "other", "such", "including", "must", "should",
    "will", "can", "may", "plus", "bonus", "preferred", "required", "minimum", "basic", "key", "core", "strong",
    "excellent", "good", "great", "new", "work", "working", "build", "develop", "design", "create", "implement",
    "maintain", "manage", "lead", "collaborate", "analyze", "drive", "support", "partner", "deliver", "ensure",
  ].map((word) => word.toLowerCase()),
);

function normalizeHeading(text: string): string {
  return text
    .toLowerCase()
    .replace(/[“”"']/g, "")
    .replace(/[\s:–—\-|•·.]+$/g, "")
    .replace(/^[\s:–—\-|•·.]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function detectBucket(line: string): Bucket | null {
  if (line.length > 72) return null;
  if (/[.!?]$/.test(line) && !/[:]$/.test(line)) return null;
  const normalized = normalizeHeading(line);
  if (!normalized) return null;
  for (const [bucket, pattern] of HEADINGS) {
    if (pattern.test(normalized)) return bucket;
  }
  return null;
}

function startsWithVerb(text: string): boolean {
  const first = text
    .toLowerCase()
    .replace(/^[^a-z]+/, "")
    .split(/[^a-z]+/)[0];
  return Boolean(first) && JD_VERBS.has(first);
}

function classifyKind(text: string, bucket: Bucket): RequirementKind {
  if (DEGREE_HINT.test(text) && !YEARS_REGEX.test(text)) return "education";
  if (YEARS_REGEX.test(text)) return "experience";
  const skills = findSkills(text);
  const hardSkill = skills.some((hit) => hit.skill.category !== "soft");
  if (bucket === "responsibilities") return "responsibility";
  if (startsWithVerb(text) && !hardSkill) return "responsibility";
  if (startsWithVerb(text) && hardSkill) return "responsibility";
  if (hardSkill) return "skill";
  if (skills.length > 0) return "qualification";
  return "qualification";
}

function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+(?=[A-Z0-9])/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
}

function cleanRequirementText(text: string): string {
  return normalizeText(text)
    .replace(BULLET_PREFIX, "")
    .replace(/^\s*(?:[-–—*•·])\s*/, "")
    .replace(/\s+/g, " ")
    .replace(/[.;,\s]+$/, "")
    .trim();
}

function extractExperience(lines: { text: string; bucket: Bucket }[]): ExperienceRequirement | null {
  let best: ExperienceRequirement | null = null;
  for (const line of lines) {
    if (line.bucket === "ignore" || line.bucket === "intro") continue;
    const match = line.text.match(YEARS_REGEX);
    if (!match) continue;
    const min = Number(match[1]);
    const max = match[2] ? Number(match[2]) : null;
    if (!Number.isFinite(min) || min > 30) continue;
    if (!best || min > (best.minYears ?? 0)) {
      best = { minYears: min, maxYears: max && max >= min ? max : null, raw: match[0].trim() };
    }
  }
  return best;
}

function extractEducation(lines: { text: string; bucket: Bucket; kind: RequirementKind }[]): EducationRequirement | null {
  const order: DegreeLevel[] = ["high_school", "associate", "bachelor", "master", "doctorate"];
  let level: DegreeLevel | null = null;
  let raw = "";
  let required = true;
  const fields = new Set<string>();
  for (const line of lines) {
    if (line.bucket === "ignore") continue;
    if (line.kind !== "education" && !DEGREE_HINT.test(line.text)) continue;
    let lineLevel: DegreeLevel | null = null;
    for (const [candidate, pattern] of DEGREE_LEVELS) {
      if (pattern.test(line.text)) {
        lineLevel = candidate;
        break;
      }
    }
    if (!lineLevel) continue;
    const isPreferred = line.bucket === "preferred" || PREFERRED_HINT.test(line.text);
    if (!isPreferred && (!level || order.indexOf(lineLevel) > order.indexOf(level))) {
      level = lineLevel;
      raw = line.text;
      required = true;
    } else if (!level) {
      level = lineLevel;
      raw = line.text;
      required = !isPreferred;
    }
    const fieldMatch = line.text.match(/\b(?:degree|background|studies|education)\s+(?:in|of)\s+([A-Za-z&,/\s]{3,60}?)(?:[.;,]|$| or | and )/i);
    if (fieldMatch) fields.add(fieldMatch[1].trim().toLowerCase());
    for (const keyword of FIELD_KEYWORDS) {
      if (line.text.toLowerCase().includes(keyword)) fields.add(keyword);
    }
  }
  if (!level && fields.size === 0) return null;
  return { level, fields: [...fields].slice(0, 6), raw, required };
}

function extractKeywords(
  rawText: string,
  lines: { text: string; bucket: Bucket }[],
): JobKeyword[] {
  const bucketWeight: Record<Bucket, number> = {
    required: 1,
    responsibilities: 0.85,
    preferred: 0.6,
    intro: 0.7,
    ignore: 0,
  };
  const bySkill = new Map<string, JobKeyword>();
  for (const line of lines) {
    if (line.bucket === "ignore") continue;
    for (const hit of findSkills(line.text)) {
      const base = hit.skill.category === "soft" ? 0.55 : 1;
      const weight = base * bucketWeight[line.bucket];
      const existing = bySkill.get(hit.skill.name);
      if (existing) {
        existing.count += 1;
        existing.weight = Math.max(existing.weight, weight) + 0.12;
      } else {
        bySkill.set(hit.skill.name, {
          term: hit.skill.name,
          kind:
            hit.skill.category === "soft"
              ? "soft_skill"
              : hit.skill.category === "tool" || hit.skill.category === "language" || hit.skill.category === "framework"
                ? "tool"
                : hit.skill.category === "domain" || hit.skill.category === "business"
                  ? "domain"
                  : "skill",
          weight,
          count: 1,
        });
      }
    }
  }

  // Repeated capitalized terms / acronyms that are not in the taxonomy.
  const counts = new Map<string, number>();
  for (const match of rawText.matchAll(/\b([A-Z][A-Za-z0-9+#]{1,}(?:\s[A-Z][A-Za-z0-9+#]{1,})?)\b/g)) {
    const term = match[1].trim();
    const lower = term.toLowerCase();
    if (STOP_CAPITALIZED.has(lower)) continue;
    if (term.length < 3 || /^\d+$/.test(term)) continue;
    if ([...bySkill.keys()].some((name) => name.toLowerCase() === lower)) continue;
    counts.set(term, (counts.get(term) ?? 0) + 1);
  }
  for (const [term, count] of counts) {
    if (count < 2) continue;
    const lower = term.toLowerCase();
    if (findSkills(term).length > 0) continue;
    bySkill.set(term, { term, kind: "phrase", weight: 0.5 + Math.min(count, 5) * 0.1, count });
    void lower;
  }

  return [...bySkill.values()]
    .sort((a, b) => b.weight - a.weight || b.count - a.count || a.term.localeCompare(b.term))
    .slice(0, 30);
}

function detectTitle(rawText: string, meta?: Partial<JobMetadata>): string | null {
  if (meta?.title?.trim()) return meta.title.trim();
  const labelled = rawText.match(/^\s*(?:job title|position|role|title)\s*:\s*(.+)$/im);
  if (labelled) return labelled[1].trim().slice(0, 160);
  for (const rawLine of rawText.split(/\r?\n/).slice(0, 6)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.length > 90 || /[.!?]$/.test(line)) break;
    if (detectBucket(line)) continue;
    if (/^(?:about|company|we are|we're|our|job description|overview|summary)\b/i.test(line)) break;
    return line.slice(0, 160);
  }
  return null;
}

function detectSeniority(title: string | null, meta?: Partial<JobMetadata>): string | null {
  if (meta?.experienceLevel?.trim()) return meta.experienceLevel.trim();
  if (!title) return null;
  const match = title.match(
    /\b(intern|internship|fresher|entry[- ]level|junior|jr\.?|associate|mid[- ]level|senior|sr\.?|staff|principal|lead|manager|director|head of|vp|chief)\b/i,
  );
  return match ? match[1].replace(/\b\w/g, (c) => c.toUpperCase()) : null;
}

/** Canonical skill terms mentioned in a requirement (used after a user edits the text). */
export function deriveRequirementTerms(text: string): string[] {
  return findSkills(text).map((hit) => hit.skill.name);
}

/** Parse a pasted job description into structured requirements. */
export function parseJobDescription(rawText: string, meta?: Partial<JobMetadata>): JobRequirements {
  const normalized = normalizeText(rawText ?? "");
  const lines: { text: string; bucket: Bucket; isBullet: boolean }[] = [];
  let bucket: Bucket = "intro";

  for (const rawLine of normalized.split("\n")) {
    const line = rawLine.replace(/\t/g, " ").replace(/\s+/g, " ").trim();
    if (!line) continue;
    const headingBucket = detectBucket(line);
    if (headingBucket) {
      bucket = headingBucket;
      continue;
    }
    const isBullet = BULLET_PREFIX.test(line);
    const text = isBullet ? line.replace(BULLET_PREFIX, "").trim() : line;
    if (!text) continue;
    if (bucket === "ignore") continue;
    if (text.length > 260 && !isBullet) {
      for (const sentence of splitSentences(text)) lines.push({ text: sentence, bucket, isBullet: false });
      continue;
    }
    lines.push({ text, bucket, isBullet });
  }

  const requirements: Requirement[] = [];
  const seen = new Set<string>();
  const pushRequirement = (text: string, lineBucket: Bucket, confidence: Requirement["confidence"]) => {
    const cleaned = cleanRequirementText(text);
    if (cleaned.length < 8 || cleaned.length > 360) return;
    if (EOE_HINT.test(cleaned)) return;
    if (/^(?:https?:\/\/|www\.)\S+$/i.test(cleaned)) return;
    if (/\?$/.test(cleaned)) return;
    const key = cleaned.toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ");
    if (seen.has(key)) return;
    seen.add(key);
    const kind = classifyKind(cleaned, lineBucket);
    const skills = findSkills(cleaned);
    requirements.push({
      id: uid(),
      text: cleaned,
      kind,
      required: lineBucket !== "preferred" && !PREFERRED_HINT.test(cleaned),
      terms: skills.map((hit) => hit.skill.name),
      source: "auto",
      confidence,
    });
  };

  for (const line of lines) {
    if (line.bucket === "intro") {
      const sentences = line.isBullet ? [line.text] : splitSentences(line.text);
      for (const sentence of sentences) {
        if (REQUIREMENT_HINT.test(sentence)) pushRequirement(sentence, "intro", "low");
        else if (startsWithVerb(sentence) && sentence.length < 260) pushRequirement(sentence, "intro", "low");
      }
      continue;
    }
    pushRequirement(line.text, line.bucket, line.isBullet ? "high" : "medium");
  }

  const capped = requirements.slice(0, 70);
  const withKinds = lines.map((line) => ({ text: line.text, bucket: line.bucket, kind: classifyKind(line.text, line.bucket) }));
  const experience = extractExperience(withKinds);
  const education = extractEducation(withKinds);
  const keywords = extractKeywords(normalized, lines);
  const title = detectTitle(normalized, meta);

  const qualityWarnings: string[] = [];
  if (normalized.length < 400) {
    qualityWarnings.push("This job description is short. The estimate will be less reliable without the full requirements.");
  }
  if (capped.length < 4) {
    qualityWarnings.push("Few requirements were detected. Paste the complete job description, including responsibilities and qualifications.");
  }
  if (!capped.some((requirement) => requirement.kind === "responsibility")) {
    qualityWarnings.push("No responsibilities were detected. Add the duties section for a fuller experience alignment check.");
  }
  if (keywords.length < 3) {
    qualityWarnings.push("Few recognizable skills were found. The job description may use unusual terminology.");
  }

  return {
    schemaVersion: 1,
    title,
    company: meta?.company?.trim() || null,
    seniority: detectSeniority(title, meta),
    requirements: capped,
    experience,
    education,
    keywords,
    quality: { charCount: normalized.length, requirementCount: capped.length, warnings: qualityWarnings },
  };
}
