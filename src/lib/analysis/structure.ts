import type { StructureCheck } from "../schemas/analysis";
import type { Resume } from "../schemas/resume";
import { allBullets } from "../resume/operations";
import { FIRST_PERSON, hasMetric, startsWithActionVerb, wordCount } from "../parsing/terms";
import { getSection } from "../resume/operations";

/**
 * Structure, readability and parsing-quality checks on the current resume
 * content. These checks are deterministic and explainable; each one reports
 * the points it contributes so the category score can be audited.
 */

export interface StructureAnalysis {
  checks: StructureCheck[];
  score: number;
  readability: { score: number; issues: string[] };
  bulletStats: {
    total: number;
    withActionVerb: number;
    withMetric: number;
    tooShort: number;
    tooLong: number;
    firstPerson: number;
  };
}

function check(
  id: string,
  label: string,
  category: StructureCheck["category"],
  status: StructureCheck["status"],
  detail: string,
  points: number,
  maxPoints: number,
): StructureCheck {
  return { id, label, category, status, detail, points: Math.round(points * 100) / 100, maxPoints };
}

export function analyzeStructure(resume: Resume): StructureAnalysis {
  const checks: StructureCheck[] = [];
  const issues: string[] = [];

  // 1. Contact details (15)
  const { basics } = resume;
  const hasName = basics.fullName.trim().length > 1;
  const hasEmail = /@/.test(basics.email);
  const hasPhone = basics.phone.replace(/\D/g, "").length >= 7;
  const contactPoints = (hasName ? 5 : 0) + (hasEmail ? 6 : 0) + (hasPhone ? 4 : 0);
  const missingContact = [!hasName && "name", !hasEmail && "email", !hasPhone && "phone number"].filter(Boolean);
  checks.push(
    check(
      "contact_details",
      "Contact details",
      "contact",
      contactPoints === 15 ? "pass" : contactPoints >= 9 ? "warn" : "fail",
      missingContact.length
        ? `Missing: ${missingContact.join(", ")}. Add them at the top of the resume.`
        : "Name, email and phone number are present.",
      contactPoints,
      15,
    ),
  );

  // 2. Core sections (20)
  const hasSkills = Boolean(getSection(resume, "skills"));
  const hasEducation = Boolean(getSection(resume, "education"));
  const hasExperience = Boolean(getSection(resume, "experience"));
  const hasProjects = Boolean(getSection(resume, "projects"));
  const sectionPoints = (hasSkills ? 6 : 0) + (hasEducation ? 6 : 0) + (hasExperience || hasProjects ? 8 : 0);
  const missingSections = [
    !hasSkills && "Skills",
    !hasEducation && "Education",
    !hasExperience && !hasProjects && "Experience or Projects",
  ].filter(Boolean);
  checks.push(
    check(
      "core_sections",
      "Standard sections",
      "sections",
      sectionPoints === 20 ? "pass" : sectionPoints >= 12 ? "warn" : "fail",
      missingSections.length
        ? `Missing section${missingSections.length > 1 ? "s" : ""}: ${missingSections.join(", ")}. Standard headings help both recruiters and parsing software.`
        : "Skills, Education and Experience/Projects sections are present.",
      sectionPoints,
      20,
    ),
  );

  // 3. Entry completeness (15)
  let entryTotal = 0;
  let entryComplete = 0;
  const incomplete: string[] = [];
  const experience = getSection(resume, "experience");
  if (experience && experience.type === "experience") {
    for (const entry of experience.entries) {
      entryTotal++;
      const ok = entry.role.trim() && entry.company.trim() && (entry.startDate.trim() || entry.current);
      if (ok) entryComplete++;
      else incomplete.push(entry.role || entry.company || "an experience entry");
    }
  }
  const projects = getSection(resume, "projects");
  if (projects && projects.type === "projects") {
    for (const entry of projects.entries) {
      entryTotal++;
      const ok = entry.name.trim() && entry.bullets.length > 0;
      if (ok) entryComplete++;
      else incomplete.push(entry.name || "a project entry");
    }
  }
  const education = getSection(resume, "education");
  if (education && education.type === "education") {
    for (const entry of education.entries) {
      entryTotal++;
      const ok = entry.institution.trim() && (entry.degree.trim() || entry.field.trim());
      if (ok) entryComplete++;
      else incomplete.push(entry.institution || "an education entry");
    }
  }
  if (entryTotal === 0) {
    checks.push(
      check("entry_completeness", "Complete entries", "entries", "fail", "No experience, project or education entries were found.", 0, 15),
    );
  } else {
    const ratio = entryComplete / entryTotal;
    checks.push(
      check(
        "entry_completeness",
        "Complete entries",
        "entries",
        ratio >= 0.95 ? "pass" : ratio >= 0.6 ? "warn" : "fail",
        incomplete.length
          ? `${incomplete.length} of ${entryTotal} entries are missing a title, organization or dates: ${incomplete.slice(0, 3).join("; ")}${incomplete.length > 3 ? "…" : ""}.`
          : `All ${entryTotal} entries include the key fields.`,
        ratio * 15,
        15,
      ),
    );
  }

  // 4-6. Bullet-level checks
  const refs = allBullets(resume).filter((ref) => ref.bullet.text.trim().length > 0);
  const impactRefs = refs.filter((ref) => ref.section.type === "experience" || ref.section.type === "projects");
  const total = refs.length;
  let withActionVerb = 0;
  let withMetric = 0;
  let tooShort = 0;
  let tooLong = 0;
  let firstPerson = 0;
  for (const ref of refs) {
    const text = ref.bullet.text.trim();
    if (startsWithActionVerb(text)) withActionVerb++;
    if (hasMetric(text)) withMetric++;
    if (text.length < 30) tooShort++;
    if (text.length > 220) tooLong++;
    if (FIRST_PERSON.test(text)) firstPerson++;
  }

  if (total === 0) {
    checks.push(
      check("bullet_readability", "Readable bullets", "readability", "fail", "No bullet points were found. Use bullets to describe what you did and what resulted.", 0, 20),
    );
    checks.push(check("action_verbs", "Action-oriented bullets", "impact", "fail", "No bullets to evaluate.", 0, 15));
    checks.push(check("quantified_impact", "Measurable results", "impact", "fail", "No bullets to evaluate.", 0, 15));
  } else {
    const problemBullets = refs.filter((ref) => {
      const text = ref.bullet.text.trim();
      return text.length < 30 || text.length > 220 || FIRST_PERSON.test(text);
    }).length;
    const readabilityRatio = 1 - problemBullets / total;
    const details: string[] = [];
    if (tooShort) details.push(`${tooShort} bullet${tooShort > 1 ? "s are" : " is"} very short (under 30 characters)`);
    if (tooLong) details.push(`${tooLong} bullet${tooLong > 1 ? "s are" : " is"} long (over 220 characters)`);
    if (firstPerson) details.push(`${firstPerson} bullet${firstPerson > 1 ? "s use" : " uses"} first-person pronouns`);
    if (tooShort) issues.push("Some bullets are too short to show what you did.");
    if (tooLong) issues.push("Some bullets are long; aim for one to two lines.");
    if (firstPerson) issues.push("Remove first-person pronouns (I, my, we) from bullets.");
    checks.push(
      check(
        "bullet_readability",
        "Readable bullets",
        "readability",
        readabilityRatio >= 0.9 ? "pass" : readabilityRatio >= 0.7 ? "warn" : "fail",
        details.length ? `${details.join("; ")}.` : "Bullet length and tone are consistent.",
        readabilityRatio * 20,
        20,
      ),
    );

    const verbRatio = withActionVerb / total;
    if (verbRatio < 0.8) issues.push("Start each bullet with a strong action verb (built, led, analyzed, reduced).");
    checks.push(
      check(
        "action_verbs",
        "Action-oriented bullets",
        "impact",
        verbRatio >= 0.8 ? "pass" : verbRatio >= 0.5 ? "warn" : "fail",
        `${withActionVerb} of ${total} bullets start with an action verb.${verbRatio < 0.8 ? " Start bullets with verbs such as Built, Led, Analyzed, Reduced." : ""}`,
        verbRatio * 15,
        15,
      ),
    );

    const impactTotal = impactRefs.length;
    const impactWithMetric = impactRefs.filter((ref) => hasMetric(ref.bullet.text)).length;
    const metricRatio = impactTotal ? impactWithMetric / impactTotal : 0;
    if (impactTotal && metricRatio < 0.4) {
      issues.push("Add measurable results to more bullets (only numbers you can verify).");
    }
    checks.push(
      check(
        "quantified_impact",
        "Measurable results",
        "impact",
        !impactTotal ? "warn" : metricRatio >= 0.4 ? "pass" : metricRatio >= 0.2 ? "warn" : "fail",
        impactTotal
          ? `${impactWithMetric} of ${impactTotal} experience/project bullets include a number or measurable outcome.${metricRatio < 0.4 ? " Where you can verify them, add scope or results (team size, time saved, users, accuracy)." : ""}`
          : "No experience or project bullets were found to evaluate.",
        impactTotal ? metricRatio * 15 : 0,
        impactTotal ? 15 : 0,
      ),
    );
  }

  // Summary length is part of readability.
  const summary = getSection(resume, "summary");
  if (summary && summary.type === "summary") {
    const words = wordCount(summary.content);
    if (words > 90) issues.push("Your summary is long; two to four sentences is usually enough.");
    else if (words < 12) issues.push("Your summary is very short; state your role, strengths and what you are looking for.");
  }

  const maxPoints = checks.reduce((sum, item) => sum + item.maxPoints, 0);
  const points = checks.reduce((sum, item) => sum + item.points, 0);
  const score = maxPoints > 0 ? Math.round((points / maxPoints) * 100) : 0;

  const readabilityPenalty = issues.length / Math.max(4, total + 2);
  const readabilityScore = Math.round(Math.max(0, Math.min(100, (1 - readabilityPenalty) * 100)));

  return {
    checks,
    score,
    readability: { score: readabilityScore, issues },
    bulletStats: { total, withActionVerb, withMetric, tooShort, tooLong, firstPerson },
  };
}
