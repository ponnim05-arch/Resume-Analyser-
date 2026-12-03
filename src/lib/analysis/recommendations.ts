import { uid, truncate } from "../utils";
import type { CategoryScore, KeywordMatch, Recommendation, RequirementMatch } from "../schemas/analysis";
import type { JobRequirements } from "../schemas/job";
import type { Resume } from "../schemas/resume";
import { allBullets, getSection } from "../resume/operations";
import { findSkills } from "../parsing/skill-matcher";
import { FIRST_PERSON, hasMetric, startsWithActionVerb } from "../parsing/terms";
import { quickRewrite } from "../ai/heuristic";
import type { EvidenceUnit } from "./evidence";
import type { StructureAnalysis } from "./structure";

export interface RecommendationInput {
  resume: Resume;
  job: JobRequirements;
  units: EvidenceUnit[];
  matches: RequirementMatch[];
  keywords: KeywordMatch[];
  structure: StructureAnalysis;
  categories: CategoryScore[];
}

const PRIORITY_ORDER: Record<Recommendation["priority"], number> = { high: 0, medium: 1, low: 2 };

const VERIFY_SKILL = "Only add it if it is true and you can discuss it in an interview. “Not shown in your resume” does not mean you lack the skill.";
const VERIFY_METRIC = "Never invent numbers. Use only figures you can verify.";

export function buildRecommendations(input: RecommendationInput): Recommendation[] {
  const { job, units, matches, keywords, structure, resume } = input;
  const out: Recommendation[] = [];
  const requirementById = new Map(job.requirements.map((requirement) => [requirement.id, requirement]));
  const unitById = new Map(units.map((unit) => [unit.id, unit]));
  const coveredTerms = new Set<string>();
  const bulletsHandled = new Set<string>();

  const push = (recommendation: Omit<Recommendation, "id" | "source">) => {
    out.push({ id: uid(), source: "rule", ...recommendation });
  };

  // --- A. Required skills / qualifications that are not shown -----------------
  const missingRequired = matches.filter(
    (match) => (match.kind === "skill" || match.kind === "qualification" || match.kind === "experience") && match.required && match.status === "missing",
  );
  missingRequired.slice(0, 8).forEach((match, index) => {
    const requirement = requirementById.get(match.requirementId);
    const terms = requirement?.terms ?? [];
    for (const term of terms) coveredTerms.add(term.toLowerCase());
    const isSkill = match.kind !== "qualification";
    const label = terms.length ? terms.join(", ") : truncate(match.requirementText, 70);
    push({
      title: terms.length ? `Add ${label} if you have it` : `Address this requirement: ${label}`,
      priority: isSkill ? "high" : "medium",
      effort: isSkill ? "low" : "medium",
      sectionType: isSkill ? "skills" : "experience",
      sectionId: null,
      targetId: null,
      explanation: `The job description lists this as required: “${match.requirementText}”. Your resume does not show evidence for it.`,
      jobRequirement: match.requirementText,
      resumeEvidence: null,
      action: isSkill
        ? `If you have used ${label}, add it to your Skills section and back it with a bullet in Experience or Projects that shows how you used it. If you do not, consider whether a short course or project could give you real evidence, or look for roles that do not require it.`
        : "If this describes you, demonstrate it in a bullet with a concrete example rather than only listing it.",
      rewrite: null,
      verificationNote: VERIFY_SKILL,
    });
    void index;
  });
  if (missingRequired.length > 8) {
    const rest = missingRequired.slice(8);
    const restTerms = rest.flatMap((match) => requirementById.get(match.requirementId)?.terms ?? []);
    for (const term of restTerms) coveredTerms.add(term.toLowerCase());
    push({
      title: `${rest.length} more required items are not shown`,
      priority: "high",
      effort: "medium",
      sectionType: "skills",
      sectionId: null,
      targetId: null,
      explanation: `These required items are not evidenced in your resume: ${rest.map((match) => truncate(match.requirementText, 60)).join("; ")}.`,
      jobRequirement: null,
      resumeEvidence: null,
      action: "Work through them after the higher-ranked recommendations. Add only what you can support with evidence.",
      rewrite: null,
      verificationNote: VERIFY_SKILL,
    });
  }

  // --- B. Related-but-not-explicit matches -----------------------------------
  for (const match of matches) {
    if (match.status !== "partial" || match.matchType !== "related") continue;
    if (match.kind !== "skill" && match.kind !== "qualification") continue;
    const requirement = requirementById.get(match.requirementId);
    const terms = requirement?.terms ?? [];
    const related = match.matchedTerms[0] ?? "a related tool";
    for (const term of terms) coveredTerms.add(term.toLowerCase());
    push({
      title: terms.length ? `Make the connection explicit: ${related} and ${terms.join(", ")}` : "Make the connection explicit",
      priority: "medium",
      effort: "low",
      sectionType: match.evidence?.sectionType ?? "skills",
      sectionId: match.evidence?.sectionId ?? null,
      targetId: match.evidence?.unitId ?? null,
      explanation: match.explanation,
      jobRequirement: match.requirementText,
      resumeEvidence: match.evidence?.snippet ?? null,
      action: `If you have actually used ${terms.join(", ") || "the required tool"}, name it directly in the bullet where you used it. If you have only used ${related}, leave it as it is and do not imply experience you do not have.`,
      rewrite: null,
      verificationNote: VERIFY_SKILL,
    });
  }

  // --- C. Preferred skills ---------------------------------------------------
  const preferredMissing = matches.filter(
    (match) => (match.kind === "skill" || match.kind === "qualification") && !match.required && match.status === "missing",
  );
  if (preferredMissing.length) {
    const terms = preferredMissing.flatMap((match) => requirementById.get(match.requirementId)?.terms ?? []);
    for (const term of terms) coveredTerms.add(term.toLowerCase());
    const names = terms.length ? [...new Set(terms)] : preferredMissing.map((match) => truncate(match.requirementText, 50));
    push({
      title: "Consider preferred skills you already have",
      priority: "low",
      effort: "low",
      sectionType: "skills",
      sectionId: null,
      targetId: null,
      explanation: `The job lists these as preferred rather than required: ${names.slice(0, 12).join(", ")}.`,
      jobRequirement: null,
      resumeEvidence: null,
      action: "If you have real experience with any of them, add it with a supporting bullet. Preferred items can help you stand out but are not required.",
      rewrite: null,
      verificationNote: VERIFY_SKILL,
    });
  }

  // --- D. Responsibilities ----------------------------------------------------
  const responsibilities = matches.filter((match) => match.kind === "responsibility" && match.status !== "matched" && match.status !== "unclear");
  responsibilities.slice(0, 6).forEach((match) => {
    const unit = match.evidence ? unitById.get(match.evidence.unitId) : undefined;
    const rewrite = unit && unit.bulletId ? quickRewrite(unit.text) : null;
    if (unit?.bulletId) bulletsHandled.add(unit.bulletId);
    const label = truncate(match.requirementText, 64);
    if (match.status === "missing") {
      push({
        title: `Show evidence for: ${label}`,
        priority: match.required ? "medium" : "low",
        effort: "medium",
        sectionType: "experience",
        sectionId: null,
        targetId: null,
        explanation: `This responsibility is part of the role: “${match.requirementText}”. No bullet in your experience or projects demonstrates it.`,
        jobRequirement: match.requirementText,
        resumeEvidence: null,
        action: "Add a bullet in Experience or Projects that demonstrates it: what you did, which tools you used, and what resulted. Use a real example from your work, coursework or projects.",
        rewrite: null,
        verificationNote: "Do not claim responsibilities you have not had. Coursework and personal projects are valid evidence when described honestly.",
      });
      return;
    }
    push({
      title: `Strengthen the bullet that covers: ${label}`,
      priority: "medium",
      effort: "low",
      sectionType: unit?.sectionType ?? "experience",
      sectionId: unit?.sectionId ?? null,
      targetId: unit?.bulletId ?? null,
      explanation: match.explanation,
      jobRequirement: match.requirementText,
      resumeEvidence: unit?.text ?? null,
      action: "Rewrite the bullet so the outcome and the tools used are explicit, using the job's wording where it is accurate.",
      rewrite: rewrite ? { original: unit?.text ?? "", proposed: rewrite, rationale: "Stronger verb and tighter wording; your facts are unchanged." } : null,
      verificationNote: VERIFY_METRIC,
    });
  });

  // --- E. Experience-length gaps ---------------------------------------------
  const yearsGap = matches.find((match) => match.kind === "experience" && match.status !== "matched" && match.status !== "unclear");
  if (yearsGap && job.experience?.minYears) {
    push({
      title: `Experience length: the role asks for ${job.experience.minYears}+ years`,
      priority: "medium",
      effort: "medium",
      sectionType: "experience",
      sectionId: null,
      targetId: null,
      explanation: yearsGap.explanation,
      jobRequirement: yearsGap.requirementText,
      resumeEvidence: null,
      action: "Include internships, part-time roles, freelance work and relevant volunteering with dates so the full picture is visible. Do not change or extend dates.",
      rewrite: null,
      verificationNote: "Dates must stay accurate.",
    });
  }

  // --- F. Education gaps ------------------------------------------------------
  for (const match of matches) {
    if (match.kind !== "education" || match.status === "matched") continue;
    push({
      title: `Education: ${truncate(match.requirementText, 64)}`,
      priority: match.status === "unclear" ? "low" : "medium",
      effort: "low",
      sectionType: "education",
      sectionId: null,
      targetId: null,
      explanation: match.explanation,
      jobRequirement: match.requirementText,
      resumeEvidence: match.evidence?.snippet ?? null,
      action: "If you are enrolled in or have completed a relevant qualification, add it with the degree name, institution and expected or completed date. If your background differs, highlight relevant coursework, projects or certifications.",
      rewrite: null,
      verificationNote: "Never change your degree, institution or dates.",
    });
  }

  // --- G. Bullet quality ------------------------------------------------------
  const jobTerms = job.keywords.map((keyword) => keyword.term);
  const candidates = allBullets(resume)
    .filter((ref) => ref.section.type === "experience" || ref.section.type === "projects")
    .filter((ref) => !bulletsHandled.has(ref.bullet.id))
    .map((ref) => {
      const text = ref.bullet.text.trim();
      const issues: string[] = [];
      if (!startsWithActionVerb(text)) issues.push("verb");
      if (!hasMetric(text)) issues.push("metric");
      if (text.length > 220) issues.push("long");
      if (text.length < 30) issues.push("short");
      if (FIRST_PERSON.test(text)) issues.push("pronoun");
      const relevance = findSkills(text).filter((hit) => jobTerms.some((term) => term.toLowerCase() === hit.skill.name.toLowerCase())).length;
      return { ref, text, issues, relevance };
    })
    .filter((candidate) => candidate.issues.length > 0)
    .sort((a, b) => b.relevance - a.relevance || b.issues.length - a.issues.length)
    .slice(0, 6);

  for (const candidate of candidates) {
    const { ref, text, issues, relevance } = candidate;
    const rewrite = quickRewrite(text);
    const entryLabel = ref.entryTitle ? ` (${truncate(ref.entryTitle, 40)})` : "";
    const base = {
      sectionType: ref.section.type,
      sectionId: ref.section.id,
      targetId: ref.bullet.id,
      jobRequirement: null,
      resumeEvidence: text,
    };
    if (issues.includes("verb")) {
      push({
        ...base,
        title: `Start this bullet with an action verb${entryLabel}`,
        priority: relevance > 0 ? "medium" : "low",
        effort: "low",
        explanation: "The bullet does not begin with a verb, so the reader has to work out what you did.",
        action: "Begin with a specific verb such as Built, Led, Analyzed, Automated or Reduced.",
        rewrite: rewrite ? { original: text, proposed: rewrite, rationale: "Stronger opening, same facts." } : null,
        verificationNote: null,
      });
      continue;
    }
    if (issues.includes("metric")) {
      push({
        ...base,
        title: `Add a measurable result${entryLabel}`,
        priority: relevance > 0 ? "medium" : "low",
        effort: "low",
        explanation: "The bullet describes what you did but not the scope or outcome, so its impact is hard to judge.",
        action: "If you can verify a number, add it (scope, time saved, quality improvement, people reached). If you cannot, keep the bullet outcome-focused without a number.",
        rewrite: rewrite ? { original: text, proposed: rewrite, rationale: "Tighter wording without a number. Add a real metric only if you have one." } : null,
        verificationNote: VERIFY_METRIC,
      });
      continue;
    }
    push({
      ...base,
      title: issues.includes("long") ? `Shorten this bullet${entryLabel}` : issues.includes("short") ? `Expand this bullet${entryLabel}` : `Remove first-person language${entryLabel}`,
      priority: "low",
      effort: "low",
      explanation: issues.includes("long")
        ? "Long bullets are hard to scan. Aim for one or two lines."
        : issues.includes("short")
          ? "The bullet is too short to show what you did and what resulted."
          : "Resumes usually avoid first-person pronouns.",
      action: issues.includes("long") ? "Cut the method detail and keep the action and the result." : issues.includes("short") ? "Add the tools you used and the outcome." : "Rewrite without I, my, we or our.",
      rewrite: rewrite ? { original: text, proposed: rewrite, rationale: "Shorter and clearer." } : null,
      verificationNote: null,
    });
  }

  // --- H. Structure ----------------------------------------------------------
  const contact = structure.checks.find((item) => item.id === "contact_details");
  if (contact && contact.status !== "pass") {
    push({
      title: "Complete your contact details",
      priority: "high",
      effort: "low",
      sectionType: null,
      sectionId: null,
      targetId: null,
      explanation: contact.detail,
      jobRequirement: null,
      resumeEvidence: null,
      action: "Add your full name, a professional email address and a phone number at the top of the resume.",
      rewrite: null,
      verificationNote: null,
    });
  }
  const sections = structure.checks.find((item) => item.id === "core_sections");
  if (sections && sections.status !== "pass") {
    const missing: string[] = [];
    if (!getSection(resume, "skills")) missing.push("Skills");
    if (!getSection(resume, "education")) missing.push("Education");
    if (!getSection(resume, "experience") && !getSection(resume, "projects")) missing.push("Experience or Projects");
    push({
      title: `Add a ${missing.join(" and ")} section${missing.length > 1 ? "s" : ""}`,
      priority: missing.includes("Skills") || missing.includes("Experience or Projects") ? "high" : "medium",
      effort: "low",
      sectionType: null,
      sectionId: null,
      targetId: null,
      explanation: sections.detail,
      jobRequirement: null,
      resumeEvidence: null,
      action: "Use standard headings (Skills, Experience, Projects, Education) so both recruiters and parsing software can find the content.",
      rewrite: null,
      verificationNote: null,
    });
  }
  const entries = structure.checks.find((item) => item.id === "entry_completeness");
  if (entries && entries.status === "fail") {
    push({
      title: "Complete missing entry details",
      priority: "medium",
      effort: "low",
      sectionType: null,
      sectionId: null,
      targetId: null,
      explanation: entries.detail,
      jobRequirement: null,
      resumeEvidence: null,
      action: "For each entry, add the role or project name, the organization and the dates.",
      rewrite: null,
      verificationNote: null,
    });
  }
  if (!getSection(resume, "summary") && job.requirements.some((requirement) => requirement.kind === "responsibility")) {
    push({
      title: "Add a short professional summary",
      priority: "low",
      effort: "low",
      sectionType: "summary",
      sectionId: null,
      targetId: null,
      explanation: "A two-to-three sentence summary helps the reader connect your background to this role.",
      jobRequirement: null,
      resumeEvidence: null,
      action: "State the role you are targeting, your strongest relevant skills and the kind of work you are looking for. Keep every claim accurate.",
      rewrite: null,
      verificationNote: null,
    });
  }

  // --- I. Keywords ------------------------------------------------------------
  const missingKeywords = keywords.filter(
    (keyword) => keyword.status === "missing" && keyword.kind !== "soft_skill" && !coveredTerms.has(keyword.term.toLowerCase()),
  );
  if (missingKeywords.length) {
    push({
      title: "Use the job's terminology where it is accurate",
      priority: "low",
      effort: "low",
      sectionType: null,
      sectionId: null,
      targetId: null,
      explanation: `These job-description terms do not appear in your resume: ${missingKeywords.slice(0, 12).map((keyword) => keyword.term).join(", ")}.`,
      jobRequirement: null,
      resumeEvidence: null,
      action: "Where these terms describe your actual work, use the same wording in the relevant bullets. Do not add keywords you cannot support.",
      rewrite: null,
      verificationNote: "Keyword matching is one signal. It never replaces real evidence.",
    });
  }
  for (const keyword of keywords.filter((item) => item.stuffed)) {
    push({
      title: `Reduce repetition of “${keyword.term}”`,
      priority: "medium",
      effort: "low",
      sectionType: null,
      sectionId: null,
      targetId: null,
      explanation: `“${keyword.term}” appears ${keyword.resumeCount} times. Repetition does not improve the score and can reduce clarity.`,
      jobRequirement: null,
      resumeEvidence: keyword.evidence,
      action: "Use the term where it is relevant and describe the specific work elsewhere.",
      rewrite: null,
      verificationNote: null,
    });
  }

  return out
    .sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority])
    .slice(0, 24);
}
