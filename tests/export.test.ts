import { describe, expect, it } from "vitest";
import { generateExport, TEMPLATE_NAME } from "@/lib/export";
import { heuristicRewrite } from "@/lib/ai/heuristic";
import { parseResumeText } from "@/lib/parsing/structure";
import { RESUME_TEXT } from "./fixtures";

describe("export", () => {
  it("generates a validated DOCX whose text matches the editor", async () => {
    const { resume } = parseResumeText(RESUME_TEXT);
    const result = await generateExport(resume, "docx");
    expect(result.filename).toMatch(/_resume\.docx$/);
    expect(result.validation.ok).toBe(true);
    expect(result.validation.checks.find((check) => /matches the editor/.test(check.label))?.ok).toBe(true);
    expect(TEMPLATE_NAME).toBe("classic");
  });

  it("generates a validated PDF with selectable text", async () => {
    const { resume } = parseResumeText(RESUME_TEXT);
    const result = await generateExport(resume, "pdf");
    expect(result.mimeType).toBe("application/pdf");
    expect(result.validation.ok).toBe(true);
    expect(Buffer.from(result.bytes.subarray(0, 5)).toString("latin1")).toBe("%PDF-");
  });
});

describe("rule-based rewrite", () => {
  it("improves wording without inventing numbers or skills", () => {
    const result = heuristicRewrite("Worked on dashboards for the sales team", "bullet", { jobTitle: "Data Analyst" });
    expect(result.alternatives.length).toBeGreaterThan(0);
    for (const alternative of result.alternatives) {
      expect(alternative.text).not.toMatch(/\d/);
      expect(alternative.text.toLowerCase()).not.toMatch(/tableau/);
    }
  });

  it("asks for a real metric instead of making one up", () => {
    const result = heuristicRewrite("Cleaned customer data using SQL", "bullet", {});
    expect(result.questions.join(" ").toLowerCase()).toMatch(/result|metric|number/);
  });
});
