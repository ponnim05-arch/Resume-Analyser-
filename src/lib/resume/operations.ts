import { uid } from "../utils";
import {
  type Bullet,
  type Resume,
  type Section,
  type SectionType,
  SECTION_LABELS,
  BulletSchema,
  ResumeSchema,
} from "../schemas/resume";

export function createBullet(text: string, options?: { originalText?: string; needsReview?: boolean }): Bullet {
  return {
    id: uid(),
    text,
    originalText: options?.originalText ?? text,
    source: "original",
    ...(options?.needsReview ? { needsReview: true } : {}),
  };
}

export function createSection(type: SectionType, title?: string): Section {
  const base = { id: uid(), title: title ?? SECTION_LABELS[type], visible: true };
  switch (type) {
    case "summary":
      return { ...base, type, content: "" };
    case "skills":
      return { ...base, type, groups: [] };
    case "experience":
    case "education":
    case "projects":
      return { ...base, type, entries: [] };
    case "certifications":
      return { ...base, type, entries: [] };
    case "custom":
      return { ...base, type, bullets: [] };
  }
}

export function createEmptyResume(): Resume {
  return {
    schemaVersion: 1,
    basics: {
      fullName: "",
      headline: "",
      email: "",
      phone: "",
      location: "",
      linkedin: "",
      github: "",
      website: "",
    },
    sections: [],
  };
}

export function cloneResume(resume: Resume): Resume {
  return structuredClone(resume);
}

export function getSection(resume: Resume, type: SectionType): Section | undefined {
  return resume.sections.find((section) => section.type === type);
}

export function findSectionById(resume: Resume, sectionId: string): Section | undefined {
  return resume.sections.find((section) => section.id === sectionId);
}

export type BulletRef = {
  bullet: Bullet;
  section: Section;
  entryId?: string;
  entryTitle?: string;
};

/** Every editable bullet in the resume with its section/entry context. */
export function allBullets(resume: Resume): BulletRef[] {
  const refs: BulletRef[] = [];
  for (const section of resume.sections) {
    switch (section.type) {
      case "experience":
        for (const entry of section.entries) {
          const entryTitle = [entry.role, entry.company].filter(Boolean).join(" — ");
          for (const bullet of entry.bullets) refs.push({ bullet, section, entryId: entry.id, entryTitle });
        }
        break;
      case "education":
        for (const entry of section.entries) {
          const entryTitle = [entry.degree, entry.institution].filter(Boolean).join(" — ");
          for (const bullet of entry.bullets) refs.push({ bullet, section, entryId: entry.id, entryTitle });
        }
        break;
      case "projects":
        for (const entry of section.entries) {
          const entryTitle = entry.name;
          for (const bullet of entry.bullets) refs.push({ bullet, section, entryId: entry.id, entryTitle });
        }
        break;
      case "custom":
        for (const bullet of section.bullets) refs.push({ bullet, section });
        break;
      default:
        break;
    }
  }
  return refs;
}

export function findBullet(resume: Resume, bulletId: string): BulletRef | null {
  return allBullets(resume).find((ref) => ref.bullet.id === bulletId) ?? null;
}

/** Immutably replace the text of one bullet. */
export function updateBulletText(resume: Resume, bulletId: string, text: string, source: Bullet["source"] = "user"): Resume {
  const next = cloneResume(resume);
  for (const section of next.sections) {
    if (section.type === "experience" || section.type === "education" || section.type === "projects") {
      for (const entry of section.entries) {
        const bullet = entry.bullets.find((b) => b.id === bulletId);
        if (bullet) {
          bullet.text = text;
          bullet.source = source;
          bullet.needsReview = false;
          return next;
        }
      }
    } else if (section.type === "custom") {
      const bullet = section.bullets.find((b) => b.id === bulletId);
      if (bullet) {
        bullet.text = text;
        bullet.source = source;
        bullet.needsReview = false;
        return next;
      }
    }
  }
  return next;
}

/** All skill items listed in the skills section (trimmed, non-empty). */
export function allSkillItems(resume: Resume): string[] {
  const section = getSection(resume, "skills");
  if (!section || section.type !== "skills") return [];
  return section.groups.flatMap((group) => group.items.map((item) => item.trim()).filter(Boolean));
}

function entryLine(parts: string[]): string {
  return parts.map((part) => part.trim()).filter(Boolean).join(" | ");
}

/**
 * Deterministic plain-text rendering of the structured resume.
 * Used for verification previews, evidence search and export validation.
 */
export function resumeToPlainText(resume: Resume): string {
  const lines: string[] = [];
  const { basics } = resume;
  if (basics.fullName.trim()) lines.push(basics.fullName.trim());
  if (basics.headline.trim()) lines.push(basics.headline.trim());
  const contact = [basics.email, basics.phone, basics.location, basics.linkedin, basics.github, basics.website]
    .map((value) => value.trim())
    .filter(Boolean);
  if (contact.length) lines.push(contact.join(" | "));

  for (const section of resume.sections) {
    if (!section.visible) continue;
    const hasContent =
      section.type === "summary"
        ? section.content.trim().length > 0
        : section.type === "skills"
          ? section.groups.some((group) => group.items.length > 0)
          : section.type === "custom"
            ? section.bullets.length > 0
            : section.entries.length > 0;
    if (!hasContent) continue;
    lines.push("", section.title.trim().toUpperCase());
    switch (section.type) {
      case "summary":
        lines.push(section.content.trim());
        break;
      case "skills":
        for (const group of section.groups) {
          const items = group.items.map((item) => item.trim()).filter(Boolean);
          if (!items.length) continue;
          lines.push(group.category.trim() ? `${group.category.trim()}: ${items.join(", ")}` : items.join(", "));
        }
        break;
      case "experience":
        for (const entry of section.entries) {
          lines.push(entryLine([entry.role, entry.company, entry.location]));
          const dates = [entry.startDate, entry.current ? "Present" : entry.endDate].filter((d) => d.trim()).join(" - ");
          if (dates) lines.push(dates);
          for (const bullet of entry.bullets) if (bullet.text.trim()) lines.push(`• ${bullet.text.trim()}`);
        }
        break;
      case "education":
        for (const entry of section.entries) {
          lines.push(entryLine([entry.degree, entry.field, entry.institution]));
          const dates = [entry.startDate, entry.endDate].filter((d) => d.trim()).join(" - ");
          const extra = [dates, entry.gpa ? `GPA: ${entry.gpa}` : "", entry.location].filter(Boolean).join(" | ");
          if (extra) lines.push(extra);
          for (const bullet of entry.bullets) if (bullet.text.trim()) lines.push(`• ${bullet.text.trim()}`);
        }
        break;
      case "projects":
        for (const entry of section.entries) {
          lines.push(entryLine([entry.name, entry.role, entry.link]));
          const dates = [entry.startDate, entry.endDate].filter((d) => d.trim()).join(" - ");
          if (dates) lines.push(dates);
          for (const bullet of entry.bullets) if (bullet.text.trim()) lines.push(`• ${bullet.text.trim()}`);
        }
        break;
      case "certifications":
        for (const entry of section.entries) {
          lines.push(entryLine([entry.name, entry.issuer, entry.date]));
        }
        break;
      case "custom":
        for (const bullet of section.bullets) if (bullet.text.trim()) lines.push(`• ${bullet.text.trim()}`);
        break;
    }
  }
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export function resumeWordCount(resume: Resume): number {
  const text = resumeToPlainText(resume);
  if (!text) return 0;
  return text.split(/\s+/).filter(Boolean).length;
}

/**
 * Validate + normalize a resume coming from the client or the database.
 * Returns `null` when the payload does not match the schema.
 */
export function normalizeResume(value: unknown): Resume | null {
  const parsed = ResumeSchema.safeParse(value);
  if (!parsed.success) return null;
  const resume = parsed.data;
  resume.basics = Object.fromEntries(
    Object.entries(resume.basics).map(([key, val]) => [key, typeof val === "string" ? val.trim() : val]),
  ) as Resume["basics"];
  for (const section of resume.sections) {
    section.title = section.title.trim() || SECTION_LABELS[section.type];
  }
  return resume;
}

export function bulletSchema() {
  return BulletSchema;
}
