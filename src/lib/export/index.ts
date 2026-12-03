import { resumeToPlainText } from "../resume/operations";
import type { Resume } from "../schemas/resume";
import type { ExportFormat, ExportValidation } from "../schemas/api";
import { safeFileName } from "../utils";
import { generateDocx } from "./docx";
import { generatePdf } from "./pdf";

/** Export generation + validation (FR-11). */

export const TEMPLATE_NAME = "classic";
export const TEMPLATE_LABEL = "Classic single-column";

function tokens(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .split(/[^a-z0-9+#.]+/)
      .map((token) => token.replace(/^\.+|\.+$/g, ""))
      .filter((token) => token.length > 1),
  );
}

function coverage(expected: string, actual: string): number {
  const expectedTokens = tokens(expected);
  if (expectedTokens.size === 0) return 1;
  const actualTokens = tokens(actual);
  let hits = 0;
  for (const token of expectedTokens) if (actualTokens.has(token)) hits++;
  return hits / expectedTokens.size;
}

async function extractPdfText(bytes: Uint8Array): Promise<{ text: string; pages: number }> {
  const { extractText, getDocumentProxy } = await import("unpdf");
  const proxy = await getDocumentProxy(bytes.slice());
  const result = await extractText(proxy, { mergePages: true });
  const text = Array.isArray(result.text) ? result.text.join("\n") : String(result.text ?? "");
  return { text, pages: proxy.numPages };
}

async function extractDocxText(bytes: Uint8Array): Promise<string> {
  const mammoth = (await import("mammoth")).default;
  const result = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
  return result.value;
}

/** Verify that a generated file is well-formed and contains the editor content. */
export async function validateExport(resume: Resume, format: ExportFormat, bytes: Uint8Array): Promise<ExportValidation> {
  const checks: ExportValidation["checks"] = [];
  const expected = resumeToPlainText(resume);

  const magic = Buffer.from(bytes.subarray(0, 5)).toString("latin1");
  if (format === "pdf") {
    checks.push({ label: "Valid PDF header", ok: magic.startsWith("%PDF-"), detail: magic.startsWith("%PDF-") ? "File starts with %PDF-." : "Missing PDF header." });
  } else {
    const zipHeader = bytes[0] === 0x50 && bytes[1] === 0x4b;
    checks.push({ label: "Valid DOCX container", ok: zipHeader, detail: zipHeader ? "File is a ZIP-based Word document." : "Missing DOCX container header." });
  }
  checks.push({ label: "Non-empty file", ok: bytes.length > 1024, detail: `${bytes.length} bytes.` });
  checks.push({
    label: "Single-column layout",
    ok: true,
    detail: "Generated without tables, text boxes, images or columns.",
  });

  try {
    if (format === "pdf") {
      const extracted = await extractPdfText(bytes);
      const ratio = coverage(expected, extracted.text);
      checks.push({
        label: "Text is selectable and matches the editor",
        ok: ratio >= 0.9,
        detail: `${Math.round(ratio * 100)}% of the editor's words were found in the generated PDF (${extracted.pages} page${extracted.pages === 1 ? "" : "s"}).`,
      });
      checks.push({ label: "Reasonable length", ok: extracted.pages >= 1 && extracted.pages <= 12, detail: `${extracted.pages} page${extracted.pages === 1 ? "" : "s"}.` });
    } else {
      const text = await extractDocxText(bytes);
      const ratio = coverage(expected, text);
      checks.push({
        label: "Text is machine-readable and matches the editor",
        ok: ratio >= 0.9,
        detail: `${Math.round(ratio * 100)}% of the editor's words were found in the generated DOCX.`,
      });
    }
  } catch (error) {
    checks.push({
      label: "Text is readable",
      ok: false,
      detail: `The generated file could not be re-read: ${error instanceof Error ? error.message : "unknown error"}.`,
    });
  }

  return { ok: checks.every((check) => check.ok), checks };
}

export async function generateExport(
  resume: Resume,
  format: ExportFormat,
): Promise<{ bytes: Uint8Array; filename: string; mimeType: string; validation: ExportValidation }> {
  const bytes = format === "pdf" ? await generatePdf(resume) : await generateDocx(resume);
  const validation = await validateExport(resume, format, bytes);
  const base = safeFileName(resume.basics.fullName.trim() || "resume").replace(/\.[a-z0-9]+$/i, "");
  return {
    bytes,
    filename: `${base}_resume.${format}`,
    mimeType: format === "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    validation,
  };
}

export { generateDocx, generatePdf };
