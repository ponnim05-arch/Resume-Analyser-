import { SKILLS, type SkillDef } from "./skills-taxonomy";
import { countTerm } from "./terms";

const TECH_CONTEXT = /\b(programming|language|golang|backend|software|developer|engineer|code|coding|stack|technolog\w*|framework|librar\w*|script\w*|develop\w*|statistic\w*|data|analytics)\b/i;

export interface MatchOptions {
  /** True when the text is a skills list (allows lowercase forms of strict terms). */
  isSkillsList?: boolean;
}

export interface SkillHit {
  skill: SkillDef;
  /** The exact term (canonical name or alias) that matched. */
  term: string;
  caseSensitive: boolean;
  count: number;
}

function candidateTerms(skill: SkillDef): string[] {
  return [skill.name, ...skill.aliases];
}

/** Check whether one skill is mentioned in a text. */
export function findSkill(text: string, skill: SkillDef, options?: MatchOptions): SkillHit | null {
  if (!text) return null;
  if (skill.needsContext && !TECH_CONTEXT.test(text) && !options?.isSkillsList) return null;
  for (const term of candidateTerms(skill)) {
    if (skill.strict) {
      const cs = countTerm(text, term, { caseSensitive: true });
      if (cs > 0) return { skill, term, caseSensitive: true, count: cs };
      // Case-insensitive fallback: skills lists ("tableau") and unambiguous
      // multi-word product names ("power bi") may be written in lower case.
      if (options?.isSkillsList || term.includes(" ")) {
        const ci = countTerm(text, term);
        if (ci > 0) return { skill, term, caseSensitive: false, count: ci };
      }
    } else {
      const ci = countTerm(text, term);
      if (ci > 0) return { skill, term, caseSensitive: false, count: ci };
    }
  }
  return null;
}

/** All taxonomy skills mentioned in a text, ordered by first appearance. */
export function findSkills(text: string, options?: MatchOptions): SkillHit[] {
  if (!text) return [];
  const hits: SkillHit[] = [];
  for (const skill of SKILLS) {
    const hit = findSkill(text, skill, options);
    if (hit) hits.push(hit);
  }
  return hits;
}

const relatedCache = new Map<string, SkillDef[]>();

/** Skills considered semantically related (not equivalent) to the given skill. */
export function relatedSkills(skill: SkillDef): SkillDef[] {
  const cached = relatedCache.get(skill.name);
  if (cached) return cached;
  const out: SkillDef[] = [];
  for (const name of skill.related) {
    const match = SKILLS.find((candidate) => candidate.name.toLowerCase() === name.toLowerCase());
    if (match) out.push(match);
  }
  // Related links are symmetric.
  for (const candidate of SKILLS) {
    if (candidate === skill) continue;
    if (candidate.related.some((name) => name.toLowerCase() === skill.name.toLowerCase()) && !out.includes(candidate)) {
      out.push(candidate);
    }
  }
  relatedCache.set(skill.name, out);
  return out;
}

/** Canonical skill names mentioned in a text (deduplicated, stable order). */
export function skillNamesIn(text: string, options?: MatchOptions): string[] {
  return findSkills(text, options).map((hit) => hit.skill.name);
}
