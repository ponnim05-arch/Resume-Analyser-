import type { Resume, SectionType } from "../schemas/resume";

/**
 * Evidence units: every searchable piece of the resume with its location.
 * Matching, scoring and recommendations all reference these units so that
 * findings can be traced back to the exact resume content.
 */

export type EvidenceKind = "skill_item" | "bullet" | "summary" | "entry_title" | "education" | "certification";

export interface EvidenceUnit {
  id: string;
  kind: EvidenceKind;
  sectionId: string;
  sectionType: SectionType;
  sectionTitle: string;
  entryId: string | null;
  entryTitle: string | null;
  text: string;
  isSkillsList: boolean;
  /** Bullet id when the unit is a bullet (used to attach rewrite suggestions). */
  bulletId: string | null;
}

function joinParts(parts: (string | null | undefined)[]): string {
  return parts
    .map((part) => (part ?? "").trim())
    .filter(Boolean)
    .join(" | ");
}

export function buildEvidenceUnits(resume: Resume): EvidenceUnit[] {
  const units: EvidenceUnit[] = [];
  for (const section of resume.sections) {
    if (!section.visible) continue;
    const base = { sectionId: section.id, sectionType: section.type, sectionTitle: section.title };
    switch (section.type) {
      case "summary": {
        const text = section.content.trim();
        if (text) {
          units.push({ ...base, id: `${section.id}:summary`, kind: "summary", entryId: null, entryTitle: null, text, isSkillsList: false, bulletId: null });
        }
        break;
      }
      case "skills": {
        for (const group of section.groups) {
          const items = group.items.map((item) => item.trim()).filter(Boolean);
          if (!items.length) continue;
          units.push({
            ...base,
            id: `${group.id}`,
            kind: "skill_item",
            entryId: null,
            entryTitle: group.category.trim() || null,
            text: group.category.trim() ? `${group.category.trim()}: ${items.join(", ")}` : items.join(", "),
            isSkillsList: true,
            bulletId: null,
          });
        }
        break;
      }
      case "experience": {
        for (const entry of section.entries) {
          const entryTitle = joinParts([entry.role, entry.company]);
          if (entryTitle) {
            units.push({
              ...base,
              id: `${entry.id}:title`,
              kind: "entry_title",
              entryId: entry.id,
              entryTitle,
              text: joinParts([entry.role, entry.company, entry.location]),
              isSkillsList: false,
              bulletId: null,
            });
          }
          for (const bullet of entry.bullets) {
            const text = bullet.text.trim();
            if (!text) continue;
            units.push({ ...base, id: bullet.id, kind: "bullet", entryId: entry.id, entryTitle, text, isSkillsList: false, bulletId: bullet.id });
          }
        }
        break;
      }
      case "projects": {
        for (const entry of section.entries) {
          const entryTitle = joinParts([entry.name, entry.role]);
          if (entryTitle) {
            units.push({
              ...base,
              id: `${entry.id}:title`,
              kind: "entry_title",
              entryId: entry.id,
              entryTitle,
              text: joinParts([entry.name, entry.role, entry.link]),
              isSkillsList: false,
              bulletId: null,
            });
          }
          for (const bullet of entry.bullets) {
            const text = bullet.text.trim();
            if (!text) continue;
            units.push({ ...base, id: bullet.id, kind: "bullet", entryId: entry.id, entryTitle, text, isSkillsList: false, bulletId: bullet.id });
          }
        }
        break;
      }
      case "education": {
        for (const entry of section.entries) {
          const entryTitle = joinParts([entry.degree, entry.field, entry.institution]);
          const details = joinParts([entry.degree, entry.field, entry.institution, entry.gpa ? `GPA ${entry.gpa}` : null]);
          if (details) {
            units.push({ ...base, id: `${entry.id}:edu`, kind: "education", entryId: entry.id, entryTitle, text: details, isSkillsList: false, bulletId: null });
          }
          for (const bullet of entry.bullets) {
            const text = bullet.text.trim();
            if (!text) continue;
            units.push({ ...base, id: bullet.id, kind: "bullet", entryId: entry.id, entryTitle, text, isSkillsList: false, bulletId: bullet.id });
          }
        }
        break;
      }
      case "certifications": {
        for (const entry of section.entries) {
          const text = joinParts([entry.name, entry.issuer, entry.date]);
          if (!text) continue;
          units.push({ ...base, id: `${entry.id}:cert`, kind: "certification", entryId: entry.id, entryTitle: entry.name, text, isSkillsList: false, bulletId: null });
        }
        break;
      }
      case "custom": {
        for (const bullet of section.bullets) {
          const text = bullet.text.trim();
          if (!text) continue;
          units.push({ ...base, id: bullet.id, kind: "bullet", entryId: null, entryTitle: null, text, isSkillsList: false, bulletId: bullet.id });
        }
        break;
      }
    }
  }
  return units;
}

export function evidenceToEvidence(unit: EvidenceUnit) {
  return {
    unitId: unit.id,
    sectionId: unit.sectionId,
    sectionType: unit.sectionType,
    sectionTitle: unit.sectionTitle,
    entryTitle: unit.entryTitle,
    snippet: unit.text.length > 260 ? `${unit.text.slice(0, 257).trimEnd()}…` : unit.text,
  };
}

export function fullResumeText(units: EvidenceUnit[]): string {
  return units.map((unit) => unit.text).join("\n");
}
