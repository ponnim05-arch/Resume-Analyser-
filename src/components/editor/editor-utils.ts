import type { Basics, Bullet, Resume, Section, SectionType } from "@/lib/schemas/resume";
import { cloneResume, createBullet, createSection } from "@/lib/resume/operations";
import { hashString, stableStringify, uid } from "@/lib/utils";

/** Immutable editing helpers shared by the editor. All return a new Resume. */

export type EntrySection = Extract<Section, { type: "experience" | "projects" | "education" | "certifications" }>;
export type Entry = EntrySection["entries"][number];
export type CustomSection = Extract<Section, { type: "custom" }>;
export type SkillsSection = Extract<Section, { type: "skills" }>;
export type SummarySection = Extract<Section, { type: "summary" }>;

export const ENTRY_SECTION_TYPES: EntrySection["type"][] = ["experience", "projects", "education", "certifications"];

export function contentHash(resume: Resume): string {
  return hashString(stableStringify(resume));
}

export function mutate(resume: Resume, change: (draft: Resume) => void): Resume {
  const next = cloneResume(resume);
  change(next);
  return next;
}

export function findSection(draft: Resume, sectionId: string): Section | undefined {
  return draft.sections.find((section) => section.id === sectionId);
}

export function setBasics(resume: Resume, key: keyof Basics, value: string): Resume {
  return mutate(resume, (draft) => {
    draft.basics[key] = value;
  });
}

export function setSectionTitle(resume: Resume, sectionId: string, title: string): Resume {
  return mutate(resume, (draft) => {
    const section = findSection(draft, sectionId);
    if (section) section.title = title;
  });
}

export function toggleSectionVisible(resume: Resume, sectionId: string): Resume {
  return mutate(resume, (draft) => {
    const section = findSection(draft, sectionId);
    if (section) section.visible = !section.visible;
  });
}

export function moveSection(resume: Resume, sectionId: string, direction: -1 | 1): Resume {
  return mutate(resume, (draft) => {
    const index = draft.sections.findIndex((section) => section.id === sectionId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= draft.sections.length) return;
    const [moved] = draft.sections.splice(index, 1);
    draft.sections.splice(target, 0, moved);
  });
}

export function removeSection(resume: Resume, sectionId: string): Resume {
  return mutate(resume, (draft) => {
    draft.sections = draft.sections.filter((section) => section.id !== sectionId);
  });
}

export function addSection(resume: Resume, type: SectionType): Resume {
  return mutate(resume, (draft) => {
    draft.sections.push(createSection(type));
  });
}

function newEntry(type: EntrySection["type"]): Entry {
  const base = { id: uid() };
  switch (type) {
    case "experience":
      return { ...base, role: "", company: "", location: "", startDate: "", endDate: "", current: false, bullets: [] };
    case "projects":
      return { ...base, name: "", role: "", link: "", startDate: "", endDate: "", bullets: [] };
    case "education":
      return { ...base, institution: "", degree: "", field: "", location: "", startDate: "", endDate: "", gpa: "", bullets: [] };
    case "certifications":
      return { ...base, name: "", issuer: "", date: "", credentialId: "", url: "" };
  }
}

export function addEntry(resume: Resume, sectionId: string): Resume {
  return mutate(resume, (draft) => {
    const section = findSection(draft, sectionId);
    if (section && (section.type === "experience" || section.type === "projects" || section.type === "education" || section.type === "certifications")) {
      (section.entries as Entry[]).push(newEntry(section.type));
    }
  });
}

export function removeEntry(resume: Resume, sectionId: string, entryId: string): Resume {
  return mutate(resume, (draft) => {
    const section = findSection(draft, sectionId);
    if (section && (section.type === "experience" || section.type === "projects" || section.type === "education" || section.type === "certifications")) {
      section.entries = section.entries.filter((entry) => entry.id !== entryId) as typeof section.entries;
    }
  });
}

export function moveEntry(resume: Resume, sectionId: string, entryId: string, direction: -1 | 1): Resume {
  return mutate(resume, (draft) => {
    const section = findSection(draft, sectionId);
    if (!section || !(section.type === "experience" || section.type === "projects" || section.type === "education" || section.type === "certifications")) return;
    const entries = section.entries as Entry[];
    const index = entries.findIndex((entry) => entry.id === entryId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= entries.length) return;
    const [moved] = entries.splice(index, 1);
    entries.splice(target, 0, moved);
  });
}

export function setEntryField(resume: Resume, sectionId: string, entryId: string, key: string, value: string | boolean): Resume {
  return mutate(resume, (draft) => {
    const section = findSection(draft, sectionId);
    if (!section || !(section.type === "experience" || section.type === "projects" || section.type === "education" || section.type === "certifications")) return;
    const entry = (section.entries as Entry[]).find((item) => item.id === entryId);
    if (entry) (entry as unknown as Record<string, unknown>)[key] = value;
  });
}

function bulletsOf(draft: Resume, sectionId: string, entryId: string | null): Bullet[] | null {
  const section = findSection(draft, sectionId);
  if (!section) return null;
  if (section.type === "custom") return section.bullets;
  if (section.type === "experience" || section.type === "projects" || section.type === "education") {
    const entry = (section.entries as Entry[]).find((item) => item.id === entryId);
    return entry && "bullets" in entry ? (entry.bullets as Bullet[]) : null;
  }
  return null;
}

export function addBullet(resume: Resume, sectionId: string, entryId: string | null): Resume {
  return mutate(resume, (draft) => {
    const bullets = bulletsOf(draft, sectionId, entryId);
    bullets?.push(createBullet(""));
  });
}

export function removeBullet(resume: Resume, sectionId: string, entryId: string | null, bulletId: string): Resume {
  return mutate(resume, (draft) => {
    const bullets = bulletsOf(draft, sectionId, entryId);
    if (!bullets) return;
    const index = bullets.findIndex((bullet) => bullet.id === bulletId);
    if (index >= 0) bullets.splice(index, 1);
  });
}

export function moveBullet(resume: Resume, sectionId: string, entryId: string | null, bulletId: string, direction: -1 | 1): Resume {
  return mutate(resume, (draft) => {
    const bullets = bulletsOf(draft, sectionId, entryId);
    if (!bullets) return;
    const index = bullets.findIndex((bullet) => bullet.id === bulletId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= bullets.length) return;
    const [moved] = bullets.splice(index, 1);
    bullets.splice(target, 0, moved);
  });
}

/** Replace a bullet's text. `source` records whether the wording came from the user or an accepted AI suggestion. */
export function setBulletText(resume: Resume, sectionId: string, entryId: string | null, bulletId: string, text: string, source: Bullet["source"] = "user"): Resume {
  return mutate(resume, (draft) => {
    const bullets = bulletsOf(draft, sectionId, entryId);
    const bullet = bullets?.find((item) => item.id === bulletId);
    if (!bullet) return;
    bullet.text = text;
    bullet.source = source;
    bullet.needsReview = false;
  });
}

export function setSummary(resume: Resume, sectionId: string, content: string): Resume {
  return mutate(resume, (draft) => {
    const section = findSection(draft, sectionId);
    if (section && section.type === "summary") section.content = content;
  });
}

export function addSkillGroup(resume: Resume, sectionId: string): Resume {
  return mutate(resume, (draft) => {
    const section = findSection(draft, sectionId);
    if (section && section.type === "skills") section.groups.push({ id: uid(), category: "", items: [] });
  });
}

export function removeSkillGroup(resume: Resume, sectionId: string, groupId: string): Resume {
  return mutate(resume, (draft) => {
    const section = findSection(draft, sectionId);
    if (section && section.type === "skills") section.groups = section.groups.filter((group) => group.id !== groupId);
  });
}

export function setSkillGroup(resume: Resume, sectionId: string, groupId: string, patch: { category?: string; itemsText?: string }): Resume {
  return mutate(resume, (draft) => {
    const section = findSection(draft, sectionId);
    if (!section || section.type !== "skills") return;
    const group = section.groups.find((item) => item.id === groupId);
    if (!group) return;
    if (patch.category !== undefined) group.category = patch.category;
    if (patch.itemsText !== undefined) {
      group.items = patch.itemsText
        .split(/[,\n]/)
        .map((item) => item.trim())
        .filter(Boolean);
    }
  });
}
