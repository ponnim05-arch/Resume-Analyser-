import { uid } from "../utils";
import type { Bullet, Resume, Section, SectionType } from "../schemas/resume";
import { createBullet, createEmptyResume, createSection } from "../resume/operations";
import type { ExtractionWarning, SourceLine } from "./extract";

/**
 * Converts extracted lines into the structured resume representation.
 *
 * Design rules:
 *  - never discard content: every line ends up in a typed field or a bullet,
 *  - keep the original wording (bullets store `originalText`),
 *  - flag uncertain results (`needsReview`, section `reviewNote`).
 */

export interface StructureResult {
  resume: Resume;
  warnings: ExtractionWarning[];
}

const SECTION_ORDER: SectionType[] = ["summary", "skills", "experience", "projects", "education", "certifications", "custom"];

const HEADING_PATTERNS: [SectionType, RegExp][] = [
  [
    "summary",
    /^(?:professional |personal |executive |career )?(?:summary|profile|about me|about|objective|career objective|personal statement|overview|introduction|who i am|bio|biography)$/,
  ],
  [
    "skills",
    /^(?:technical |key |core |it |computer |programming |software |professional )?(?:skills|technologies|tech stack|competencies|areas of expertise|technical proficiencies|technical skills|skills summary|skill set|skillset)$/,
  ],
  [
    "skills",
    /^(?:technical )?(?:skills?|tools|technologies|competencies)\s*(?:&|and)\s*(?:tools|technologies|skills?|interests|frameworks|libraries)$/,
  ],
  [
    "experience",
    /^(?:(?:work|professional|relevant|employment|career|industry|job|research|international|teaching|volunteer)\s+)?(?:experience|experiences|employment history|work history|internships?|professional background|employment)$/,
  ],
  [
    "education",
    /^(?:education|educations|academics|academic background|academic qualifications|academic details|educational background|educational qualifications|education details|education\s*(?:&|and)\s*(?:certifications|training|courses|honors))$/,
  ],
  [
    "projects",
    /^(?:(?:personal|academic|key|technical|selected|notable|side|open source|individual|class|college|research|software|web|engineering|ml|ai)\s+)?projects?(?:\s*(?:&|and)\s*(?:publications|research|portfolio|experience))?$/,
  ],
  ["projects", /^project experience$/],
  [
    "certifications",
    /^(?:certifications?|certificates?|licenses?|licences?|professional certifications?|online courses|courses|training|certifications?\s*(?:&|and)\s*(?:courses|awards|licenses?)|courses\s*(?:&|and)\s*certifications?|licenses?\s*(?:&|and)\s*certifications?)$/,
  ],
];

const CUSTOM_HEADINGS = new Set(
  [
    "achievements", "awards", "honors", "honours", "accomplishments", "activities", "extra curricular activities",
    "extracurricular activities", "extra curriculars", "co curricular activities", "co-curricular activities",
    "volunteering", "volunteer work", "volunteer experience", "community service", "community involvement",
    "leadership", "leadership experience", "publications", "research", "research experience", "languages",
    "interests", "hobbies", "references", "additional information", "additional details", "other", "miscellaneous",
    "personal details", "declaration", "coursework", "relevant coursework", "technical training", "workshops",
    "seminars", "memberships", "affiliations", "qualifications", "key achievements", "awards and achievements",
    "achievements and awards", "honors and awards", "awards & achievements", "activities and leadership",
    "leadership and activities", "social impact", "sports", "open source", "patents", "teaching experience",
    "professional development", "professional experience summary", "core strengths", "strengths",
  ].map((value) => value.toLowerCase()),
);

const DEGREE_REGEX =
  /\b(b\.?\s?tech|bachelor(?:'s|s)?(?:\s+of\s+[a-z]+)?|b\.?s\.?|b\.?a\.?|b\.?com|b\.?sc\.?|b\.?e\.?|b\.?arch|m\.?tech|master(?:'s|s)?(?:\s+of\s+[a-z]+)?|m\.?s\.?|m\.?a\.?|m\.?sc\.?|m\.?e\.?|mba|ph\.?d\.?|doctorate|d\.?phil|diploma|associate(?:'s)?(?:\s+degree)?|high\s+school|secondary\s+school|senior\s+secondary|intermediate|class\s*(?:x|xii|xi|10|11|12)|10th|12th|b\.?ed|m\.?ed|ll\.?b|ll\.?m|b\.?pharm|m\.?pharm)\b/i;

const INSTITUTION_REGEX =
  /\b(university|college|institute|institution|school|academy|polytechnic|faculty|campus|universit\w*|hochschule|universidad|universite|universität)\b/i;

const ROLE_REGEX =
  /\b(intern|engineer|developer|analyst|manager|consultant|assistant|associate|lead|director|designer|scientist|researcher|coordinator|specialist|executive|officer|representative|technician|architect|administrator|teacher|mentor|volunteer|founder|freelancer|programmer|trainee|apprentice|fellow|editor|writer|producer|marketer|recruiter|accountant|auditor|nurse|technologist|strategist|planner|advisor|supervisor|clerk|cashier|server|barista|tutor|instructor|professor|lecturer|postdoc|undergraduate|graduate|student|scholar|ambassador|organizer|facilitator|coach|operator|controller|treasurer|secretary|chair|president|vice president|vp|head of)\b/i;

const COMPANY_REGEX =
  /\b(inc\.?|llc|ltd\.?|pvt\.?|private limited|corp\.?|corporation|company|co\.?|technologies|technology|labs?|solutions|systems|software|group|bank|hospital|clinic|foundation|agency|studio|studios|media|consulting|services|enterprises|industries|global|international|holdings|plc|gmbh|llp|startup|ventures|partners|associates|logistics|retail|finance|capital|digital|analytics|robotics|pharma|pharmaceuticals|biotech|motors|energy|foods|apparel|fashion|edu|edtech|fintech|health|healthcare)\b/i;

const MONTHS = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
const YEAR = "(?:19|20)\\d{2}";
const MONTH_YEAR = `(?:(?:${MONTHS})\\.?\\s*${YEAR})`;
const NUMERIC_MONTH_YEAR = `\\d{1,2}[\\/.-]${YEAR}`;
const DATE_TOKEN = `(?:${MONTH_YEAR}|${NUMERIC_MONTH_YEAR}|${YEAR})`;
const PRESENT_TOKEN = "(?:present|current|now|till\\s+date|to\\s+date|ongoing|today)";
const DATE_RANGE_REGEX = new RegExp(
  `(${DATE_TOKEN})\\s*(?:-|–|—|to|until|through)\\s*(${DATE_TOKEN}|${PRESENT_TOKEN})`,
  "i",
);
const SINGLE_DATE_REGEX = new RegExp(`(${DATE_TOKEN})`, "i");

const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/;
const PHONE_REGEX = /(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)[\s.-]?)?\d{3,5}[\s.-]?\d{3,5}(?:[\s.-]?\d{2,5})?/;
const LINKEDIN_REGEX = /(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/[a-zA-Z0-9_%.-]+/i;
const GITHUB_REGEX = /(?:https?:\/\/)?(?:www\.)?github\.com\/[a-zA-Z0-9_.-]+/i;
const URL_REGEX = /(?:https?:\/\/)?(?:www\.)?[a-zA-Z0-9-]+\.[a-zA-Z]{2,}(?:\/[^\s|,)]*)?/i;
const LOCATION_REGEX = /^[A-Za-z .'-]{2,40},\s*[A-Za-z .'-]{2,40}(?:\s+\d{5,6})?$/;

function normalizeHeading(text: string): string {
  return text
    .toLowerCase()
    .replace(/[“”"']/g, "")
    .replace(/[\s:–—\-|•·.]+$/g, "")
    .replace(/^[\s:–—\-|•·.]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function isAllCaps(text: string): boolean {
  const letters = text.replace(/[^A-Za-z]/g, "");
  return letters.length >= 3 && letters === letters.toUpperCase();
}

function looksLikeName(text: string): boolean {
  const words = text.trim().split(/\s+/);
  if (words.length === 0 || words.length > 5) return false;
  if (EMAIL_REGEX.test(text) || /\d{2,}/.test(text) || /[|@/]/.test(text)) return false;
  if (DEGREE_REGEX.test(text) || ROLE_REGEX.test(text) || INSTITUTION_REGEX.test(text)) return false;
  return /^[A-Za-z][A-Za-z .'-]*$/.test(text.trim());
}

interface HeadingInfo {
  type: SectionType;
  title: string;
  known: boolean;
}

function detectHeading(line: SourceLine, isFirstLine: boolean): HeadingInfo | null {
  const raw = line.text.trim();
  if (!raw || line.isBullet) return null;
  const normalized = normalizeHeading(raw);
  if (!normalized) return null;
  const short = raw.length <= 48;
  const styled = line.headingLevel !== null;

  if (styled) {
    if (isFirstLine && looksLikeName(raw)) return null;
    for (const [type, pattern] of HEADING_PATTERNS) {
      if (pattern.test(normalized)) return { type, title: raw.replace(/[:\s]+$/, ""), known: true };
    }
    return { type: "custom", title: raw.replace(/[:\s]+$/, ""), known: false };
  }

  if (!short) return null;
  if (DATE_RANGE_REGEX.test(raw) || SINGLE_DATE_REGEX.test(raw)) return null;

  for (const [type, pattern] of HEADING_PATTERNS) {
    if (pattern.test(normalized)) return { type, title: raw.replace(/[:\s]+$/, ""), known: true };
  }
  if (CUSTOM_HEADINGS.has(normalized)) {
    return { type: "custom", title: raw.replace(/[:\s]+$/, ""), known: true };
  }
  const words = normalized.split(" ");
  if (isAllCaps(raw) && words.length <= 3 && !DEGREE_REGEX.test(raw) && !ROLE_REGEX.test(raw) && !looksLikeName(raw)) {
    if (line.bold || words.length <= 2) {
      return { type: "custom", title: raw.replace(/[:\s]+$/, ""), known: false };
    }
  }
  if (line.bold && words.length <= 3 && !DEGREE_REGEX.test(raw) && !ROLE_REGEX.test(raw) && !looksLikeName(raw)) {
    return { type: "custom", title: raw.replace(/[:\s]+$/, ""), known: false };
  }
  return null;
}

interface DateInfo {
  start: string;
  end: string;
  current: boolean;
  matched: string;
}

function extractDates(text: string): DateInfo | null {
  const range = text.match(DATE_RANGE_REGEX);
  if (range) {
    const endRaw = range[2];
    const current = new RegExp(`^${PRESENT_TOKEN}$`, "i").test(endRaw.trim());
    return {
      start: range[1].trim(),
      end: current ? "" : endRaw.trim(),
      current,
      matched: range[0],
    };
  }
  const single = text.match(SINGLE_DATE_REGEX);
  if (single) {
    return { start: "", end: single[1].trim(), current: false, matched: single[0] };
  }
  return null;
}

function splitParts(text: string): string[] {
  const parts = text
    .split(/\s*(?:\||–|—|·|•)\s*|\s+-\s+|\s+@\s+|\s+at\s+/i)
    .map((part) => part.replace(/^[,;\s]+|[,;\s]+$/g, "").trim())
    .filter(Boolean);
  if (parts.length === 1 && parts[0].includes(",")) {
    const commaParts = parts[0]
      .split(/\s*,\s*/)
      .map((part) => part.trim())
      .filter(Boolean);
    if (commaParts.length >= 2 && commaParts.length <= 4) return commaParts;
  }
  return parts;
}

function isContinuation(prev: SourceLine | undefined, line: SourceLine): boolean {
  if (!prev || !prev.isBullet || line.isBullet || line.bold) return false;
  if (DATE_RANGE_REGEX.test(line.text)) return false;
  if (line.text.length > 160) return false;
  const prevEndsSentence = /[.!?]$/.test(prev.text);
  const startsLower = /^[a-z0-9(]/.test(line.text);
  return !prevEndsSentence || startsLower;
}

interface LineGroup {
  header: SourceLine[];
  bullets: SourceLine[];
}

function groupEntryLines(block: SourceLine[]): LineGroup[] {
  const groups: LineGroup[] = [];
  let current: LineGroup = { header: [], bullets: [] };
  const push = () => {
    if (current.header.length || current.bullets.length) groups.push(current);
    current = { header: [], bullets: [] };
  };
  for (let i = 0; i < block.length; i++) {
    const line = block[i];
    const prev = i > 0 ? block[i - 1] : undefined;
    if (isContinuation(prev, line)) {
      const last = current.bullets[current.bullets.length - 1];
      if (last) {
        last.text = `${last.text} ${line.text}`.replace(/\s+/g, " ").trim();
        continue;
      }
    }
    if (line.isBullet) {
      current.bullets.push({ ...line });
      continue;
    }
    const hasDate = DATE_RANGE_REGEX.test(line.text);
    const short = line.text.length <= 110;
    const sentenceEnd = /[.!?]$/.test(line.text);
    const headerCandidate =
      hasDate ||
      line.bold ||
      line.headingLevel !== null ||
      (short && !sentenceEnd && (current.bullets.length > 0 || current.header.length === 0));
    if (headerCandidate) {
      if (current.bullets.length > 0) push();
      current.header.push(line);
      continue;
    }
    current.bullets.push({ ...line });
  }
  push();
  return groups;
}

function bulletsFrom(lines: SourceLine[]): Bullet[] {
  return lines.map((line) => createBullet(line.text)).filter((bullet) => bullet.text.trim().length > 0);
}

function parseExperience(block: SourceLine[], section: Section) {
  if (section.type !== "experience") return;
  for (const group of groupEntryLines(block)) {
    const combined = group.header.map((line) => line.text).join(" | ");
    const dates = extractDates(combined);
    const withoutDates = dates ? combined.replace(dates.matched, " ") : combined;
    const parts = splitParts(withoutDates.replace(/\s*\|\s*\|\s*/g, " | ").replace(/^\s*\|\s*|\s*\|\s*$/g, ""));
    let role = "";
    let company = "";
    let location = "";
    const leftovers: string[] = [];
    for (const part of parts) {
      if (!role && ROLE_REGEX.test(part) && !COMPANY_REGEX.test(part)) role = part;
      else if (!company && COMPANY_REGEX.test(part) && !ROLE_REGEX.test(part)) company = part;
      else leftovers.push(part);
    }
    if (!role && leftovers.length) role = leftovers.shift() ?? "";
    if (!company && leftovers.length) company = leftovers.shift() ?? "";
    if (!location && leftovers.length) location = leftovers.shift() ?? "";
    if (!role && company && ROLE_REGEX.test(company)) {
      [role, company] = [company, role];
    }
    const bullets = bulletsFrom(group.bullets);
    section.entries.push({
      id: uid(),
      role,
      company,
      location,
      startDate: dates?.start ?? "",
      endDate: dates?.end ?? "",
      current: dates?.current ?? false,
      bullets,
      needsReview: !role || !company || bullets.length === 0,
    });
  }
}

function parseProjects(block: SourceLine[], section: Section) {
  if (section.type !== "projects") return;
  for (const group of groupEntryLines(block)) {
    const combined = group.header.map((line) => line.text).join(" | ");
    const dates = extractDates(combined);
    const linkMatch = combined.match(URL_REGEX);
    const withoutDates = dates ? combined.replace(dates.matched, " ") : combined;
    const parts = splitParts(
      withoutDates
        .replace(linkMatch ? linkMatch[0] : "", " ")
        .replace(/\s*\|\s*\|\s*/g, " | ")
        .replace(/^\s*\|\s*|\s*\|\s*$/g, ""),
    );
    const bullets = bulletsFrom(group.bullets);
    section.entries.push({
      id: uid(),
      name: parts[0] ?? "",
      role: parts[1] ?? "",
      link: linkMatch ? linkMatch[0] : "",
      startDate: dates?.start ?? "",
      endDate: dates?.end ?? "",
      bullets,
      needsReview: !parts[0] || bullets.length === 0,
    });
  }
}

function parseEducation(block: SourceLine[], section: Section) {
  if (section.type !== "education") return;
  for (const group of groupEntryLines(block)) {
    const combined = group.header.map((line) => line.text).join(" | ");
    const dates = extractDates(combined);
    const gpaMatch =
      combined.match(/\b(?:cgpa|gpa|grade point average)\s*[:\-]?\s*(\d{1,2}(?:\.\d{1,2})?)(?:\s*\/\s*(\d{1,2}(?:\.\d{1,2})?))?/i) ??
      combined.match(/\b(\d{1,2}\.\d{1,2})\s*\/\s*(10|4)\b/);
    const withoutExtras = combined
      .replace(dates ? dates.matched : "", " ")
      .replace(gpaMatch ? gpaMatch[0] : "", " ")
      .replace(/\s*\|\s*\|\s*/g, " | ")
      .replace(/^\s*\|\s*|\s*\|\s*$/g, "");
    const parts = splitParts(withoutExtras);
    let degree = "";
    let institution = "";
    let field = "";
    const leftovers: string[] = [];
    for (const part of parts) {
      if (!degree && DEGREE_REGEX.test(part)) degree = part;
      else if (!institution && INSTITUTION_REGEX.test(part)) institution = part;
      else leftovers.push(part);
    }
    if (degree) {
      const fieldMatch = degree.match(/\b(?:in|of)\s+([A-Za-z&,\s]{3,60})$/i);
      if (fieldMatch) {
        field = fieldMatch[1].trim();
        degree = degree.slice(0, fieldMatch.index).trim().replace(/[,\s]+$/, "");
      }
    }
    if (!institution && leftovers.length) institution = leftovers.shift() ?? "";
    if (!field && leftovers.length) field = leftovers.shift() ?? "";
    const bullets = bulletsFrom(group.bullets);
    section.entries.push({
      id: uid(),
      institution,
      degree,
      field,
      location: leftovers[0] ?? "",
      startDate: dates?.start ?? "",
      endDate: dates?.end ?? "",
      gpa: gpaMatch ? gpaMatch[0].replace(/^(?:cgpa|gpa|grade point average)\s*[:\-]?\s*/i, "").trim() : "",
      bullets,
      needsReview: !institution || !degree,
    });
  }
}

function splitSkillItems(value: string): string[] {
  return value
    .split(/\s*[,;•·]\s*/)
    .map((item) => item.replace(/^[-–—*]\s*/, "").trim())
    .filter((item) => item.length > 0 && item.length <= 80);
}

const INLINE_SKILL_LINE = /^(?:technical\s+skills|skills|technologies|tech\s+stack|tools|languages\s*&\s*tools|programming\s+languages)\s*:\s*(.+)$/i;

function parseSkillsBlock(block: SourceLine[], section: Section) {
  if (section.type !== "skills") return;
  const byCategory = new Map<string, Set<string>>();
  const add = (category: string, items: string[]) => {
    const key = category.trim() || "Skills";
    const set = byCategory.get(key) ?? new Set<string>();
    for (const item of items) set.add(item);
    byCategory.set(key, set);
  };
  for (const line of block) {
    const text = line.text.trim();
    const segments = /[•|]/.test(text) ? text.split(/\s*[•|]\s*/).filter(Boolean) : [text];
    for (const segment of segments) {
      const match = segment.match(/^([^:]{2,40}):\s*(.+)$/);
      if (match && !/^https?$/i.test(match[1])) {
        add(match[1], splitSkillItems(match[2]));
      } else {
        const items = splitSkillItems(segment);
        if (items.length > 1 || items.length === 1) add("Skills", items);
      }
    }
  }
  for (const [category, items] of byCategory) {
    section.groups.push({ id: uid(), category, items: [...items] });
  }
}

function parseCertifications(block: SourceLine[], section: Section) {
  if (section.type !== "certifications") return;
  for (const line of block) {
    const text = line.text.trim();
    if (!text) continue;
    const dates = extractDates(text);
    const withoutDate = dates ? text.replace(dates.matched, " ") : text;
    const parts = splitParts(withoutDate.replace(/\(\s*\)/g, "").replace(/^\s*\|\s*|\s*\|\s*$/g, ""));
    section.entries.push({
      id: uid(),
      name: parts[0] ?? text,
      issuer: parts[1] ?? "",
      date: dates ? dates.end || dates.start : "",
      credentialId: "",
      url: text.match(URL_REGEX)?.[0] ?? "",
    });
  }
}

function parseCustom(block: SourceLine[], section: Section) {
  if (section.type !== "custom") return;
  let current: Bullet | null = null;
  for (const line of block) {
    if (!line.isBullet && current && !line.bold && /^[a-z0-9(]/.test(line.text)) {
      current.text = `${current.text} ${line.text}`.replace(/\s+/g, " ").trim();
      current.originalText = current.text;
      continue;
    }
    current = createBullet(line.text);
    section.bullets.push(current);
  }
}

function parseHeader(block: SourceLine[], resume: Resume, warnings: ExtractionWarning[]): SourceLine[] {
  const remaining: SourceLine[] = [];
  const contactParts: string[] = [];
  let name = "";
  let headline = "";

  for (let i = 0; i < block.length; i++) {
    const line = block[i];
    const text = line.text;
    const email = text.match(EMAIL_REGEX);
    if (email) resume.basics.email = email[0];
    const linkedin = text.match(LINKEDIN_REGEX);
    if (linkedin) resume.basics.linkedin = linkedin[0].replace(/^https?:\/\//i, "").replace(/^www\./i, "");
    const github = text.match(GITHUB_REGEX);
    if (github) resume.basics.github = github[0].replace(/^https?:\/\//i, "").replace(/^www\./i, "");
    const phoneCandidate = text.match(PHONE_REGEX);
    if (phoneCandidate && phoneCandidate[0].replace(/\D/g, "").length >= 8 && !resume.basics.phone) {
      resume.basics.phone = phoneCandidate[0].trim();
    }
    const url = text.match(URL_REGEX);
    if (url && !linkedin && !github && !email && !resume.basics.website && !/^(?:linkedin|github)\.com/i.test(url[0])) {
      resume.basics.website = url[0];
    }

    const parts = text.split(/\s*[|•·]\s*/).map((part) => part.trim()).filter(Boolean);
    for (const part of parts) {
      if (!resume.basics.location && LOCATION_REGEX.test(part) && !EMAIL_REGEX.test(part) && !/https?:/i.test(part)) {
        resume.basics.location = part;
      }
    }
    const isContactLine = Boolean(email || linkedin || github || phoneCandidate || url);
    if (!name && looksLikeName(text) && !isContactLine) {
      name = text;
      continue;
    }
    if (name && !headline && !isContactLine && text.length <= 140 && !/^(?:resume|curriculum vitae|cv)$/i.test(text)) {
      headline = text;
      continue;
    }
    if (isContactLine) {
      contactParts.push(text);
      continue;
    }
    remaining.push(line);
  }

  resume.basics.fullName = name;
  resume.basics.headline = headline;

  if (!resume.basics.email && !resume.basics.phone) {
    warnings.push({
      code: "missing_contact",
      message: "No email address or phone number was detected in the header. Add them so recruiters can reach you.",
      severity: "warning",
    });
  }
  return remaining;
}

function findOrCreateSection(resume: Resume, type: SectionType, title?: string): Section {
  const existing = resume.sections.find((section) => section.type === type);
  if (existing) return existing;
  const section = createSection(type, title);
  // Keep the canonical relative order for readability.
  const order = SECTION_ORDER.indexOf(type);
  let insertAt = resume.sections.length;
  for (let i = 0; i < resume.sections.length; i++) {
    const other = SECTION_ORDER.indexOf(resume.sections[i].type);
    if (other > order) {
      insertAt = i;
      break;
    }
  }
  resume.sections.splice(insertAt, 0, section);
  return section;
}

function collectInlineSkills(lines: SourceLine[]): { category: string; items: string[] }[] {
  const found: { category: string; items: string[] }[] = [];
  for (const line of lines) {
    const match = line.text.match(INLINE_SKILL_LINE);
    if (match) {
      const category = line.text.slice(0, line.text.indexOf(":")).trim();
      found.push({ category, items: splitSkillItems(match[1]) });
    }
  }
  return found;
}

/** Parse extracted lines into a structured resume. */
export function parseResumeLines(lines: SourceLine[]): StructureResult {
  const warnings: ExtractionWarning[] = [];
  const resume = createEmptyResume();
  if (lines.length === 0) {
    return { resume, warnings };
  }

  // 1. Split into header + section blocks.
  const blocks: { heading: HeadingInfo; lines: SourceLine[] }[] = [];
  const header: SourceLine[] = [];
  let current: { heading: HeadingInfo; lines: SourceLine[] } | null = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const heading = detectHeading(line, i === 0);
    if (heading) {
      current = { heading, lines: [] };
      blocks.push(current);
      continue;
    }
    if (current) current.lines.push(line);
    else header.push(line);
  }

  // 2. Header → contact details.
  let leftoverHeader = parseHeader(header, resume, warnings);

  // 3. Inline skill lines found in the header block ("Skills: Python, SQL").
  const inlineSkills = collectInlineSkills(leftoverHeader);
  if (inlineSkills.length) {
    leftoverHeader = leftoverHeader.filter((line) => !INLINE_SKILL_LINE.test(line.text));
    const section = findOrCreateSection(resume, "skills");
    if (section.type === "skills") {
      for (const group of inlineSkills) {
        const existing = section.groups.find((candidate) => candidate.category.toLowerCase() === group.category.toLowerCase());
        if (existing) {
          for (const item of group.items) if (!existing.items.includes(item)) existing.items.push(item);
        } else {
          section.groups.push({ id: uid(), category: group.category, items: group.items });
        }
      }
    }
  }

  // 4. Unlabelled summary paragraph in the header.
  const paragraph = leftoverHeader.map((line) => line.text).join(" ").trim();
  if (paragraph.length >= 100) {
    const section = findOrCreateSection(resume, "summary");
    if (section.type === "summary") {
      section.content = paragraph;
      section.reviewNote = "This paragraph had no heading. Confirm it is your summary.";
    }
  } else if (leftoverHeader.length) {
    // Keep any other short header lines instead of dropping them.
    const section = findOrCreateSection(resume, "custom", "Additional Information");
    if (section.type === "custom") {
      section.reviewNote = "These lines appeared above the first section heading. Review and move them if needed.";
      for (const line of leftoverHeader) section.bullets.push(createBullet(line.text));
    }
  }

  // 5. Section blocks.
  for (const block of blocks) {
    const { heading } = block;
    const section =
      heading.type === "custom"
        ? createSection("custom", heading.title)
        : findOrCreateSection(resume, heading.type, heading.title);
    if (heading.type === "custom") {
      if (!heading.known) section.reviewNote = "This heading was not recognized. Confirm the section type and content.";
      const existingCustom = resume.sections.find((candidate) => candidate.type === "custom" && candidate.title === heading.title);
      if (existingCustom) {
        parseCustom(block.lines, existingCustom);
        continue;
      }
      resume.sections.push(section);
      parseCustom(block.lines, section);
      continue;
    }
    switch (section.type) {
      case "summary": {
        const content = block.lines.map((line) => line.text).join(" ").replace(/\s+/g, " ").trim();
        section.content = section.content ? `${section.content} ${content}`.trim() : content;
        break;
      }
      case "skills":
        parseSkillsBlock(block.lines, section);
        break;
      case "experience":
        parseExperience(block.lines, section);
        break;
      case "education":
        parseEducation(block.lines, section);
        break;
      case "projects":
        parseProjects(block.lines, section);
        break;
      case "certifications":
        parseCertifications(block.lines, section);
        break;
      case "custom":
        parseCustom(block.lines, section);
        break;
    }
  }

  // 6. Nothing recognized: keep everything in one custom section.
  if (resume.sections.length === 0) {
    const section = createSection("custom", "Resume Content") as Extract<Section, { type: "custom" }>;
    section.reviewNote = "No standard section headings were detected. Review and split the content into sections.";
    for (const line of lines) section.bullets.push(createBullet(line.text));
    resume.sections.push(section);
    warnings.push({
      code: "no_sections",
      message:
        "We could not detect standard section headings (Summary, Skills, Experience, Education, Projects). Everything was kept in one section for you to organize.",
      severity: "warning",
    });
  }

  // 7. Drop sections that ended up empty (they carry no content to lose).
  resume.sections = resume.sections.filter((section) => {
    switch (section.type) {
      case "summary":
        return section.content.trim().length > 0;
      case "skills":
        return section.groups.some((group) => group.items.length > 0);
      case "custom":
        return section.bullets.length > 0;
      default:
        return section.entries.length > 0;
    }
  });

  const uncertain = resume.sections.filter((section) => section.reviewNote).length;
  if (uncertain > 0) {
    warnings.push({
      code: "needs_review",
      message: `${uncertain} section${uncertain > 1 ? "s" : ""} could not be classified with confidence. Please review the extracted content.`,
      severity: "info",
    });
  }

  return { resume, warnings };
}

/** Convenience wrapper for manual text input. */
export function parseResumeText(text: string): StructureResult {
  const lines: SourceLine[] = text
    .split(/\r?\n/)
    .map((raw) => raw.replace(/\t/g, " ").trim())
    .filter(Boolean)
    .map((raw) => {
      const isBullet = /^\s*(?:[•●◦▪▫‣⁃–—\-*·>»✓✔+]\s+|\d{1,2}[.)]\s+)/.test(raw);
      return {
        text: isBullet ? raw.replace(/^\s*(?:[•●◦▪▫‣⁃–—\-*·>»✓✔+]\s+|\d{1,2}[.)]\s+)/, "").trim() : raw,
        isBullet,
        headingLevel: null,
        bold: false,
        page: null,
      };
    });
  return parseResumeLines(lines);
}
