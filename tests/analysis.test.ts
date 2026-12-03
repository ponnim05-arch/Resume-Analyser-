import { describe, expect, it } from "vitest";
import { analyzeResume, computeAnalysisHash } from "@/lib/analysis/engine";
import { compareAnalyses } from "@/lib/analysis/diff";
import { getActiveRubric } from "@/lib/analysis/rubric";
import { parseJobDescription } from "@/lib/jd/parse";
import { parseResumeText } from "@/lib/parsing/structure";
import { SCORE_LABEL, SCORE_SUBTITLE } from "@/lib/schemas/analysis";
import { cloneResume, updateBulletText } from "@/lib/resume/operations";
import { JOB_TEXT, RESUME_TEXT } from "./fixtures";

function setup() {
  const { resume } = parseResumeText(RESUME_TEXT);
  const job = parseJobDescription(JOB_TEXT, { title: "Data Analyst" });
  return { resume, job, analysis: analyzeResume(resume, job) };
}

describe("analysis engine", () => {
  it("names the score honestly", () => {
    expect(SCORE_LABEL).toBe("Estimated ATS Compatibility");
    expect(SCORE_SUBTITLE).toBe("Job Match Score");
  });

  it("keeps the initial rubric weights from the PRD", () => {
    const weights = Object.fromEntries(getActiveRubric().categories.map((category) => [category.key, category.weight]));
    expect(weights).toEqual({ skills: 30, experience: 25, evidence: 15, education: 10, keywords: 10, structure: 10 });
  });

  it("produces a bounded score with a transparent category breakdown", () => {
    const { analysis } = setup();
    expect(analysis.totalScore).toBeGreaterThanOrEqual(0);
    expect(analysis.totalScore).toBeLessThanOrEqual(100);
    expect(analysis.categories).toHaveLength(6);
    expect(analysis.categories.reduce((sum, category) => sum + category.weight, 0)).toBe(100);
    expect(analysis.limitations.join(" ")).toMatch(/does not guarantee an interview/i);
    expect(analysis.modelMetadata.aiUsed).toBe(false);
  });

  it("separates matched requirements from those not shown in the resume", () => {
    const { resume, job, analysis } = setup();
    const find = (term: string) => analysis.requirementMatches.find((match) => match.requirementText.toLowerCase().includes(term));
    expect(find("strong sql and python")?.status).toBe("matched");

    // A related tool (Power BI) is inferred relevance only, never the same skill.
    const tableau = find("tableau");
    expect(tableau?.kind).toBe("skill");
    expect(tableau?.status).toBe("partial");
    expect(tableau?.matchType).toBe("related");
    expect(tableau?.explanation).toMatch(/not the same skill/i);

    // An unrelated required skill has no evidence at all.
    const withUnrelated = {
      ...job,
      requirements: [
        ...job.requirements,
        { id: "k8s", text: "Experience with Kubernetes", kind: "skill" as const, required: true, terms: ["Kubernetes"], source: "auto" as const, confidence: "high" as const },
      ],
    };
    const next = analyzeResume(resume, withUnrelated);
    const kubernetes = next.requirementMatches.find((match) => match.requirementId === "k8s");
    expect(kubernetes?.status).toBe("missing");
    expect(kubernetes?.evidence).toBeNull();
    expect(next.requirementMatches.filter((match) => match.status === "missing").every((match) => match.evidence === null)).toBe(true);
  });

  it("marks lines that cannot be evaluated as unclear instead of counting them against the candidate", () => {
    const { analysis } = setup();
    const heading = analysis.requirementMatches.find((match) => match.requirementText.startsWith("Preferred"));
    expect(heading?.status).toBe("unclear");
  });

  it("does not count unclear requirements against the candidate", () => {
    const { resume, job } = setup();
    const withUnclear = { ...job, requirements: [...job.requirements, { id: "u1", text: "TBD", kind: "skill" as const, required: true, terms: [], source: "auto" as const, confidence: "low" as const }] };
    const base = analyzeResume(resume, job);
    const changed = analyzeResume(resume, withUnclear);
    expect(changed.totalScore).toBeGreaterThanOrEqual(base.totalScore - 1);
  });

  it("recommends adding evidence for a missing required skill without inventing it", () => {
    const { analysis } = setup();
    const recommendation = analysis.recommendations.find((item) => /tableau/i.test(`${item.title} ${item.jobRequirement ?? ""}`));
    expect(recommendation).toBeDefined();
    expect(recommendation?.priority).toBe("medium");
    expect(recommendation?.verificationNote).toMatch(/only add it if it is true/i);
    for (const item of analysis.recommendations) {
      if (item.rewrite) expect(item.rewrite.original).not.toBe("");
      expect(item.action).not.toMatch(/\d+%?/);
    }

    const { resume, job } = setup();
    const withUnrelated = {
      ...job,
      requirements: [
        ...job.requirements,
        { id: "k8s", text: "Experience with Kubernetes", kind: "skill" as const, required: true, terms: ["Kubernetes"], source: "auto" as const, confidence: "high" as const },
      ],
    };
    const high = analyzeResume(resume, withUnrelated).recommendations.find((item) => /kubernetes/i.test(item.title));
    expect(high?.priority).toBe("high");
    expect(high?.verificationNote).toMatch(/only add it if it is true/i);
  });

  it("is deterministic and content-addressed", () => {
    const { resume, job } = setup();
    const first = analyzeResume(resume, job);
    const second = analyzeResume(resume, job);
    expect(first.totalScore).toBe(second.totalScore);
    expect(first.contentHash).toBe(second.contentHash);
    expect(computeAnalysisHash(resume, job, getActiveRubric().version)).toBe(first.contentHash);
  });

  it("does not reward keyword stuffing", () => {
    const { resume, job } = setup();
    const stuffed = cloneResume(resume);
    for (let i = 0; i < 12; i++) {
      const section = stuffed.sections.find((item) => item.type === "experience");
      if (section && section.type === "experience") {
        section.entries[0].bullets.push({ id: `s${i}`, text: "SQL SQL SQL SQL", source: "original" });
      }
    }
    const base = analyzeResume(resume, job);
    const inflated = analyzeResume(stuffed, job);
    expect(inflated.totalScore).toBeLessThanOrEqual(base.totalScore + 2);
    expect(inflated.keywordMatches.some((keyword) => keyword.stuffed)).toBe(true);
  });

  it("compares snapshots for reassessment", () => {
    const { resume, job } = setup();
    const before = analyzeResume(resume, job);
    const bullet = resume.sections.find((section) => section.type === "experience");
    const bulletId = bullet && bullet.type === "experience" ? bullet.entries[0].bullets[0].id : "";
    const improved = updateBulletText(resume, bulletId, "Built 12 Power BI dashboards using SQL for the sales team, cutting reporting time by 30%");
    const after = analyzeResume(improved, job);
    const diff = compareAnalyses(before, after);
    expect(diff.previousScore).toBe(before.totalScore);
    expect(diff.currentScore).toBe(after.totalScore);
    expect(diff.totalDelta).toBe(after.totalScore - before.totalScore);
    expect(compareAnalyses(before, before).totalDelta).toBe(0);
    expect(compareAnalyses(null, after).totalDelta).toBeNull();
  });
});
