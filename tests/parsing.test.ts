import { describe, expect, it } from "vitest";
import { extractFromText, MAX_UPLOAD_BYTES, validateUpload } from "@/lib/parsing/extract";
import { parseResumeLines, parseResumeText } from "@/lib/parsing/structure";
import { deriveRequirementTerms, parseJobDescription } from "@/lib/jd/parse";
import { finalizeJobRequirements } from "@/lib/server/services";
import { RESUME_TEXT, JOB_TEXT } from "./fixtures";

describe("resume parsing", () => {
  it("keeps every line and finds the standard sections", () => {
    const { resume, warnings } = parseResumeText(RESUME_TEXT);
    const types = resume.sections.map((section) => section.type);
    expect(types).toEqual(expect.arrayContaining(["summary", "skills", "experience", "projects", "education"]));
    expect(resume.basics.email).toBe("jane@example.com");
    const experience = resume.sections.find((section) => section.type === "experience");
    expect(experience && experience.type === "experience" ? experience.entries[0].bullets.length : 0).toBe(2);
    expect(warnings.filter((warning) => warning.severity === "error")).toHaveLength(0);
  });

  it("never drops content when no headings are recognized", () => {
    const text = "Just some free text\nAnother line of content\nA third line";
    const { resume } = parseResumeLines(extractFromText(text).lines);
    const kept = JSON.stringify(resume);
    expect(kept).toContain("Just some free text");
    expect(kept).toContain("Another line of content");
    expect(kept).toContain("A third line");
  });
});

describe("upload validation", () => {
  const bytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);

  it("accepts a real PDF header", () => {
    expect(() => validateUpload({ filename: "resume.pdf", mimeType: "application/pdf", size: bytes.length }, bytes)).not.toThrow();
  });

  it("rejects unsupported extensions, oversized files and mismatched content", () => {
    expect(() => validateUpload({ filename: "resume.exe", mimeType: "application/octet-stream", size: bytes.length }, bytes)).toThrow(/PDF/);
    expect(() => validateUpload({ filename: "resume.pdf", mimeType: "application/pdf", size: MAX_UPLOAD_BYTES + 1 }, new Uint8Array(MAX_UPLOAD_BYTES + 1))).toThrow(/larger/);
    expect(() => validateUpload({ filename: "resume.docx", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", size: bytes.length }, bytes)).toThrow();
  });
});

describe("job description parsing", () => {
  it("classifies requirements and keeps preferred items separate", () => {
    const job = parseJobDescription(JOB_TEXT, { title: "Data Analyst" });
    expect(job.title).toBe("Data Analyst");
    expect(job.experience?.minYears).toBe(1);
    expect(job.education?.level).toBe("bachelor");
    expect(job.requirements.some((requirement) => requirement.required)).toBe(true);
    expect(job.requirements.some((requirement) => !requirement.required)).toBe(true);
    expect(job.keywords.map((keyword) => keyword.term)).toEqual(expect.arrayContaining(["SQL", "Python", "Power BI", "Tableau"]));
  });

  it("warns when the job description is too short to score reliably", () => {
    const job = parseJobDescription("We need a developer.");
    expect(job.quality.warnings.length).toBeGreaterThan(0);
    expect(job.requirements.length).toBeLessThan(4);
  });

  it("re-derives skill terms after a user correction", () => {
    const job = parseJobDescription(JOB_TEXT);
    const corrected = finalizeJobRequirements(JOB_TEXT, {}, {
      ...job,
      requirements: [
        ...job.requirements,
        { id: "new-1", text: "Experience with Apache Airflow", kind: "skill", required: true, terms: [], source: "user", confidence: "high" },
      ],
    });
    const added = corrected.requirements.find((requirement) => requirement.id === "new-1");
    expect(added?.terms).toContain("Airflow");
    expect(corrected.keywords.some((keyword) => keyword.term === "Airflow")).toBe(true);
    expect(deriveRequirementTerms("Strong Python and SQL skills")).toEqual(expect.arrayContaining(["Python", "SQL"]));
  });
});
