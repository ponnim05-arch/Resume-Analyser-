import { AppError, badRequest, tooLarge } from "../errors";
import { normalizeText } from "./terms";

/**
 * Document ingestion: validation, text extraction and layout-risk detection
 * for PDF and DOCX uploads. Extracted content is treated as untrusted data:
 * it is only ever read as text, never executed or interpreted as markup.
 */

export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
const MAX_UNCOMPRESSED_DOCX_BYTES = 40 * 1024 * 1024;

export const ALLOWED_MIME_TYPES = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
] as const;

export const ALLOWED_EXTENSIONS = [".pdf", ".docx"] as const;

export interface SourceLine {
  text: string;
  isBullet: boolean;
  /** Heading level from document styles (DOCX) when available. */
  headingLevel: number | null;
  /** Entire line is bold (DOCX) – a weak heading hint. */
  bold: boolean;
  page: number | null;
}

export interface ExtractionWarning {
  code: string;
  message: string;
  severity: "info" | "warning" | "error";
}

export type ExtractionStatus = "ok" | "partial" | "needs_ocr" | "failed";

export interface ExtractionResult {
  status: ExtractionStatus;
  text: string;
  lines: SourceLine[];
  pageCount: number | null;
  warnings: ExtractionWarning[];
  layout: { multiColumn: boolean; tables: boolean; images: boolean };
  meta: { extractor: "pdf" | "docx" | "text"; mimeType: string; size: number };
}

const BULLET_PREFIX = /^\s*(?:[•●◦▪▫‣⁃–—\-*·>»✓✔+]\s+|\d{1,2}[.)]\s+|[a-zA-Z][.)]\s+)/;

function stripBulletPrefix(text: string): string {
  return text.replace(BULLET_PREFIX, "").trim();
}

const PAGE_NUMBER_LINE = /^(?:page\s*)?\d{1,3}(?:\s*(?:of|\/)\s*\d{1,3})?$/i;
const DECORATIVE_LINE = /^[\s\-=_*~•.#|]+$/;

function cleanLine(raw: string): string {
  return normalizeText(raw)
    .replace(/\t/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Convert raw text (with newlines) into structured source lines. */
export function textToLines(rawText: string, page: number | null = null): SourceLine[] {
  const lines: SourceLine[] = [];
  for (const raw of normalizeText(rawText).split("\n")) {
    const text = cleanLine(raw);
    if (!text) continue;
    if (PAGE_NUMBER_LINE.test(text) || DECORATIVE_LINE.test(text)) continue;
    const isBullet = BULLET_PREFIX.test(text);
    lines.push({
      text: isBullet ? stripBulletPrefix(text) : text,
      isBullet,
      headingLevel: null,
      bold: false,
      page,
    });
  }
  return lines;
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

export interface UploadDescriptor {
  filename: string;
  mimeType: string;
  size: number;
}

function extensionOf(filename: string): string {
  const index = filename.lastIndexOf(".");
  return index === -1 ? "" : filename.slice(index).toLowerCase();
}

interface ZipInfo {
  entries: number;
  uncompressedBytes: number;
  hasWordDocument: boolean;
  encrypted: boolean;
}

function readUint16(view: DataView, offset: number): number {
  return view.getUint16(offset, true);
}

function readUint32(view: DataView, offset: number): number {
  return view.getUint32(offset, true);
}

/** Minimal ZIP central-directory inspection (DOCX is a ZIP container). */
function inspectZip(bytes: Uint8Array): ZipInfo | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const minOffset = Math.max(0, bytes.length - 65557);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= minOffset; i--) {
    if (readUint32(view, i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd === -1) return null;
  const entries = readUint16(view, eocd + 10);
  const directoryOffset = readUint32(view, eocd + 16);
  if (entries === 0xffff || directoryOffset === 0xffffffff) return null;
  let offset = directoryOffset;
  let uncompressedBytes = 0;
  let hasWordDocument = false;
  let encrypted = false;
  for (let i = 0; i < entries; i++) {
    if (offset + 46 > bytes.length || readUint32(view, offset) !== 0x02014b50) return null;
    const flags = readUint16(view, offset + 8);
    if (flags & 0x1) encrypted = true;
    uncompressedBytes += readUint32(view, offset + 24);
    const nameLength = readUint16(view, offset + 28);
    const extraLength = readUint16(view, offset + 30);
    const commentLength = readUint16(view, offset + 32);
    const name = new TextDecoder().decode(bytes.subarray(offset + 46, offset + 46 + nameLength));
    if (name === "word/document.xml") hasWordDocument = true;
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return { entries, uncompressedBytes, hasWordDocument, encrypted };
}

function looksLikePdf(bytes: Uint8Array): boolean {
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, Math.min(bytes.length, 1024)));
  return head.includes("%PDF-");
}

/**
 * Validate an upload by extension, declared MIME type, size and magic bytes.
 * Throws an AppError describing the first problem found.
 */
export function validateUpload(descriptor: UploadDescriptor, bytes: Uint8Array): void {
  const extension = extensionOf(descriptor.filename);
  if (!ALLOWED_EXTENSIONS.includes(extension as (typeof ALLOWED_EXTENSIONS)[number])) {
    throw badRequest(
      "unsupported_file_type",
      "Only PDF (.pdf) and Word (.docx) files are supported. Export your resume as PDF or DOCX and try again.",
    );
  }
  if (descriptor.size <= 0) {
    throw badRequest("empty_file", "The uploaded file is empty.");
  }
  if (descriptor.size > MAX_UPLOAD_BYTES || bytes.length > MAX_UPLOAD_BYTES) {
    throw tooLarge(`The file is larger than ${Math.round(MAX_UPLOAD_BYTES / (1024 * 1024))} MB. Please upload a smaller file.`);
  }
  if (extension === ".pdf") {
    if (descriptor.mimeType && descriptor.mimeType !== "application/pdf" && descriptor.mimeType !== "application/octet-stream") {
      throw badRequest("unsupported_file_type", "The file extension is .pdf but its content type is not PDF.");
    }
    if (!looksLikePdf(bytes)) {
      throw badRequest("invalid_file", "This file does not look like a valid PDF. It may be corrupted or renamed.");
    }
    return;
  }
  // .docx
  const allowedDocx = new Set<string>([...ALLOWED_MIME_TYPES, "application/octet-stream", "application/zip"]);
  if (descriptor.mimeType && !allowedDocx.has(descriptor.mimeType)) {
    throw badRequest(
      "unsupported_file_type",
      "The file extension is .docx but its content type is not a Word document. Legacy .doc files are not supported.",
    );
  }
  const zip = inspectZip(bytes);
  if (!zip || !zip.hasWordDocument) {
    throw badRequest("invalid_file", "This file does not look like a valid .docx document. Legacy .doc files are not supported.");
  }
  if (zip.encrypted) {
    throw badRequest("encrypted_file", "Password-protected documents are not supported. Remove the password and upload again.");
  }
  if (zip.uncompressedBytes > MAX_UNCOMPRESSED_DOCX_BYTES) {
    throw tooLarge("The document expands to an unusually large size. Please upload a simpler file.");
  }
}

// ---------------------------------------------------------------------------
// PDF
// ---------------------------------------------------------------------------

interface PdfTextItem {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
}

function analyzePdfLayout(itemsByPage: PdfTextItem[][]): { multiColumn: boolean; tables: boolean } {
  let multiColumnPages = 0;
  let tableLikeLines = 0;
  for (const items of itemsByPage) {
    const meaningful = items.filter((item) => item.str.trim().length > 0);
    if (meaningful.length < 20) continue;
    const xs = meaningful.map((item) => item.x);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs.map((x, i) => x + (meaningful[i].width || 0)));
    const width = maxX - minX;
    if (width < 200) continue;
    const mid = minX + width / 2;
    let leftChars = 0;
    let rightChars = 0;
    for (const item of meaningful) {
      const center = item.x + (item.width || 0) / 2;
      if (center < mid) leftChars += item.str.length;
      else rightChars += item.str.length;
    }
    const total = leftChars + rightChars;
    const minority = Math.min(leftChars, rightChars);
    // Both halves carry substantial text: likely two columns.
    if (minority / total > 0.3) multiColumnPages++;

    // Table heuristic: many rows with >= 3 widely separated items at the same y.
    const rows = new Map<number, PdfTextItem[]>();
    for (const item of meaningful) {
      const key = Math.round(item.y / 3);
      const row = rows.get(key);
      if (row) row.push(item);
      else rows.set(key, [item]);
    }
    for (const row of rows.values()) {
      if (row.length < 3) continue;
      const sorted = [...row].sort((a, b) => a.x - b.x);
      let gaps = 0;
      for (let i = 1; i < sorted.length; i++) {
        const gap = sorted[i].x - (sorted[i - 1].x + (sorted[i - 1].width || 0));
        if (gap > 40) gaps++;
      }
      if (gaps >= 2) tableLikeLines++;
    }
  }
  return { multiColumn: multiColumnPages > 0, tables: tableLikeLines >= 4 };
}

async function extractPdf(bytes: Uint8Array): Promise<ExtractionResult> {
  const warnings: ExtractionWarning[] = [];
  const { extractText, extractTextItems, getDocumentProxy } = await import("unpdf");
  let pageTexts: string[] = [];
  let pageCount: number | null = null;
  let layout = { multiColumn: false, tables: false };
  try {
    const proxy = await getDocumentProxy(bytes, { maxImageSize: 16_777_216 });
    pageCount = proxy.numPages;
    if (pageCount > 40) {
      throw badRequest("too_many_pages", "This document has more than 40 pages. Please upload a resume, not a full portfolio.");
    }
    const extracted = await extractText(proxy, { mergePages: false });
    pageTexts = Array.isArray(extracted.text) ? extracted.text : [extracted.text];
    try {
      const detailed = await extractTextItems(proxy);
      const itemsByPage = (detailed.items as unknown as PdfTextItem[][]).map((page) =>
        page.map((item) => ({
          str: item.str,
          x: item.x,
          y: item.y,
          width: item.width,
          height: item.height,
          fontSize: item.fontSize,
        })),
      );
      layout = analyzePdfLayout(itemsByPage);
    } catch {
      // Layout analysis is best-effort; text extraction already succeeded.
    }
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw badRequest(
      "pdf_parse_failed",
      "We could not read this PDF. It may be corrupted or password-protected. Try exporting it again or paste the text manually.",
    );
  }

  const lines: SourceLine[] = [];
  const emptyPages: number[] = [];
  pageTexts.forEach((pageText, index) => {
    const pageLines = textToLines(pageText ?? "", index + 1);
    if (pageLines.length === 0 || (pageText ?? "").trim().length < 30) emptyPages.push(index + 1);
    lines.push(...pageLines);
  });

  const totalChars = lines.reduce((sum, line) => sum + line.text.length, 0);
  const pages = pageCount ?? pageTexts.length;
  const avgChars = pages > 0 ? totalChars / pages : 0;

  let status: ExtractionStatus = "ok";
  if (lines.length === 0 || avgChars < 60) {
    status = "needs_ocr";
    warnings.push({
      code: "scanned_pdf",
      message:
        "This PDF appears to be a scan or an image with little selectable text. OCR would be needed to read it. Please paste your resume text manually or upload a text-based PDF/DOCX.",
      severity: "error",
    });
  } else if (emptyPages.length > 0) {
    status = "partial";
    warnings.push({
      code: "empty_pages",
      message: `Page${emptyPages.length > 1 ? "s" : ""} ${emptyPages.join(", ")} contain almost no selectable text. If your resume has content there (for example an image), paste it manually.`,
      severity: "warning",
    });
  }
  if (layout.multiColumn) {
    status = status === "ok" ? "partial" : status;
    warnings.push({
      code: "multi_column",
      message:
        "This PDF looks like it uses a multi-column layout. Text from the columns may be interleaved – check the extracted content carefully.",
      severity: "warning",
    });
  }
  if (layout.tables) {
    status = status === "ok" ? "partial" : status;
    warnings.push({
      code: "tables",
      message:
        "This PDF appears to use tables. Some applicant tracking systems parse tables poorly – verify the extracted sections and consider a single-column layout for export.",
      severity: "warning",
    });
  }

  return {
    status,
    text: lines.map((line) => line.text).join("\n"),
    lines,
    pageCount,
    warnings,
    layout: { ...layout, images: false },
    meta: { extractor: "pdf", mimeType: "application/pdf", size: bytes.length },
  };
}

// ---------------------------------------------------------------------------
// DOCX
// ---------------------------------------------------------------------------

const BOLD_ON = "\u0003";
const BOLD_OFF = "\u0004";
const HEADING_MARK = "\u0001";
const BULLET_MARK = "\u0002";

function decodeEntities(value: string): string {
  return value
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) => String.fromCodePoint(parseInt(code, 16)));
}

function htmlToLines(html: string): { lines: SourceLine[]; tables: number; images: number } {
  const tables = (html.match(/<table[\s>]/gi) ?? []).length;
  const images = (html.match(/<img[\s>]/gi) ?? []).length;
  let marked = html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<h([1-6])[^>]*>/gi, (_, level: string) => `\n${HEADING_MARK}${level}${BULLET_MARK}`)
    .replace(/<\/h[1-6]>/gi, "\n")
    .replace(/<li[^>]*>/gi, `\n${HEADING_MARK}${BULLET_MARK}`)
    .replace(/<\/li>/gi, "\n")
    .replace(/<\/(p|div|tr|table|ul|ol|section|article)>/gi, "\n")
    .replace(/<(td|th)[^>]*>/gi, " | ")
    .replace(/<(strong|b)[^>]*>/gi, BOLD_ON)
    .replace(/<\/(strong|b)>/gi, BOLD_OFF)
    .replace(/<img[^>]*>/gi, "")
    .replace(/<[^>]+>/g, "");

  marked = decodeEntities(marked);

  const lines: SourceLine[] = [];
  for (const raw of marked.split("\n")) {
    let text = raw;
    let headingLevel: number | null = null;
    let isBullet = false;
    const headingMatch = text.match(new RegExp(`${HEADING_MARK}(\\d)${BULLET_MARK}`));
    if (headingMatch) {
      headingLevel = Number(headingMatch[1]);
      text = text.replace(headingMatch[0], "");
    } else if (text.includes(`${HEADING_MARK}${BULLET_MARK}`)) {
      isBullet = true;
      text = text.replace(`${HEADING_MARK}${BULLET_MARK}`, "");
    }
    const boldChars = (text.match(new RegExp(`${BOLD_ON}[^${BOLD_OFF}]*${BOLD_OFF}`, "g")) ?? [])
      .join("")
      .replace(new RegExp(`[${BOLD_ON}${BOLD_OFF}]`, "g"), "").length;
    const withoutMarks = text.replace(new RegExp(`[${BOLD_ON}${BOLD_OFF}]`, "g"), "");
    const trimmed = cleanLine(withoutMarks.replace(/^\s*\|\s*/, ""));
    if (!trimmed) continue;
    if (PAGE_NUMBER_LINE.test(trimmed) || DECORATIVE_LINE.test(trimmed)) continue;
    const bulletFromText = BULLET_PREFIX.test(trimmed);
    const visibleChars = trimmed.replace(/\s+/g, "").length;
    const bold = visibleChars > 0 && boldChars / visibleChars > 0.85;
    lines.push({
      text: bulletFromText ? stripBulletPrefix(trimmed) : trimmed,
      isBullet: isBullet || bulletFromText,
      headingLevel,
      bold,
      page: null,
    });
  }
  return { lines, tables, images };
}

async function extractDocx(bytes: Uint8Array): Promise<ExtractionResult> {
  const warnings: ExtractionWarning[] = [];
  const mammoth = (await import("mammoth")).default;
  let lines: SourceLine[] = [];
  let tables = 0;
  let images = 0;
  try {
    const result = await mammoth.convertToHtml(
      { buffer: Buffer.from(bytes) },
      {
        styleMap: [
          "p[style-name='Title'] => h1:fresh",
          "p[style-name='Subtitle'] => h2:fresh",
          "p[style-name='Heading 1'] => h1:fresh",
          "p[style-name='Heading 2'] => h2:fresh",
          "p[style-name='Heading 3'] => h3:fresh",
          "p[style-name='Heading 4'] => h4:fresh",
        ],
        convertImage: mammoth.images.imgElement(async () => ({ src: "" })),
      },
    );
    const converted = htmlToLines(result.value);
    lines = converted.lines;
    tables = converted.tables;
    images = converted.images;
    for (const message of result.messages ?? []) {
      if (message.type === "warning" && /unrecognised|style/i.test(message.message)) continue;
    }
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw badRequest(
      "docx_parse_failed",
      "We could not read this .docx file. It may be corrupted or password-protected. Try saving it again or paste the text manually.",
    );
  }

  let status: ExtractionStatus = "ok";
  if (lines.length === 0) {
    status = "needs_ocr";
    warnings.push({
      code: "empty_document",
      message:
        "No text could be extracted from this document. If your resume is stored as an image, please paste the text manually.",
      severity: "error",
    });
  }
  if (tables > 0) {
    status = status === "ok" ? "partial" : status;
    warnings.push({
      code: "tables",
      message:
        "This document uses tables. Some applicant tracking systems parse tables poorly – verify the extracted sections and consider the single-column export template.",
      severity: "warning",
    });
  }
  if (images > 0) {
    warnings.push({
      code: "images",
      message: `${images} image${images > 1 ? "s were" : " was"} found. Text inside images is not read and may be missing from the analysis.`,
      severity: "info",
    });
  }

  return {
    status,
    text: lines.map((line) => line.text).join("\n"),
    lines,
    pageCount: null,
    warnings,
    layout: { multiColumn: false, tables: tables > 0, images: images > 0 },
    meta: {
      extractor: "docx",
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      size: bytes.length,
    },
  };
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/** Extract text and structure hints from an uploaded resume. */
export async function extractDocument(descriptor: UploadDescriptor, bytes: Uint8Array): Promise<ExtractionResult> {
  validateUpload(descriptor, bytes);
  const extension = extensionOf(descriptor.filename);
  const result = extension === ".pdf" ? await extractPdf(bytes) : await extractDocx(bytes);
  if (result.status === "failed") {
    throw new AppError("extraction_failed", "We could not extract text from this document.", 422);
  }
  return result;
}

/** Manual-text fallback (FR-02). */
export function extractFromText(text: string): ExtractionResult {
  const lines = textToLines(text);
  const warnings: ExtractionWarning[] = [];
  let status: ExtractionStatus = "ok";
  if (lines.length < 3) {
    status = "partial";
    warnings.push({
      code: "short_text",
      message: "The pasted text is very short. Add your full resume text for a reliable analysis.",
      severity: "warning",
    });
  }
  return {
    status,
    text: lines.map((line) => line.text).join("\n"),
    lines,
    pageCount: null,
    warnings,
    layout: { multiColumn: false, tables: false, images: false },
    meta: { extractor: "text", mimeType: "text/plain", size: text.length },
  };
}
