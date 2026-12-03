import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import type { Resume, Section } from "../schemas/resume";

/**
 * ATS-friendly PDF export.
 *
 * Uses embedded standard fonts so text stays selectable and machine-readable.
 * The layout mirrors the DOCX template: single column, standard headings.
 */

const PAGE_WIDTH = 612; // US Letter, points
const PAGE_HEIGHT = 792;
const MARGIN_X = 50;
const MARGIN_TOP = 48;
const MARGIN_BOTTOM = 48;
const BODY_SIZE = 10;
const SMALL_SIZE = 9;
const NAME_SIZE = 17;
const HEADING_SIZE = 11;
const LINE_GAP = 3;

const REPLACEMENTS: Record<string, string> = {
  "\u2192": "->",
  "\u2190": "<-",
  "\u2713": "",
  "\u2714": "",
  "\u25cf": "\u2022",
  "\u25aa": "\u2022",
  "\u25e6": "\u2022",
  "\u2043": "\u2022",
  "\u2023": "\u2022",
  "\u00a0": " ",
  "\u200b": "",
  "\ufeff": "",
  "\u2265": ">=",
  "\u2264": "<=",
  "\u00d7": "x",
};

/** Standard fonts use WinAnsi encoding; replace or drop unsupported characters. */
function sanitize(text: string): string {
  let out = "";
  for (const ch of text) {
    if (REPLACEMENTS[ch] !== undefined) {
      out += REPLACEMENTS[ch];
      continue;
    }
    const code = ch.codePointAt(0) ?? 32;
    out += code >= 32 && code <= 255 ? ch : " ";
  }
  return out.replace(/[ \t]+/g, " ").trim();
}

interface Context {
  pdf: PDFDocument;
  page: PDFPage;
  font: PDFFont;
  bold: PDFFont;
  italic: PDFFont;
  y: number;
}

function newPage(ctx: Context): void {
  ctx.page = ctx.pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  ctx.y = PAGE_HEIGHT - MARGIN_TOP;
}

function ensureSpace(ctx: Context, needed: number): void {
  if (ctx.y - needed < MARGIN_BOTTOM) newPage(ctx);
}

function wrap(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const words = sanitize(text).split(/\s+/).filter(Boolean);
  if (!words.length) return [""];
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawLine(ctx: Context, text: string, font: PDFFont, size: number, x = MARGIN_X, align: "left" | "center" | "right" = "left"): void {
  const clean = sanitize(text);
  if (!clean) return;
  const width = font.widthOfTextAtSize(clean, size);
  let drawX = x;
  if (align === "center") drawX = (PAGE_WIDTH - width) / 2;
  if (align === "right") drawX = PAGE_WIDTH - MARGIN_X - width;
  ctx.page.drawText(clean, { x: drawX, y: ctx.y, size, font, color: rgb(0, 0, 0) });
}

function textBlock(ctx: Context, text: string, font: PDFFont, size: number, options: { x?: number; width?: number; align?: "left" | "center" } = {}): void {
  const x = options.x ?? MARGIN_X;
  const width = options.width ?? PAGE_WIDTH - MARGIN_X - x;
  const lines = wrap(text, font, size, width);
  for (const line of lines) {
    ensureSpace(ctx, size + LINE_GAP);
    drawLine(ctx, line, font, size, x, options.align ?? "left");
    ctx.y -= size + LINE_GAP;
  }
}

function heading(ctx: Context, title: string): void {
  ensureSpace(ctx, 30);
  ctx.y -= 8;
  drawLine(ctx, title.toUpperCase(), ctx.bold, HEADING_SIZE);
  ctx.y -= 4;
  ctx.page.drawLine({
    start: { x: MARGIN_X, y: ctx.y },
    end: { x: PAGE_WIDTH - MARGIN_X, y: ctx.y },
    thickness: 0.6,
    color: rgb(0.25, 0.25, 0.25),
  });
  ctx.y -= HEADING_SIZE + 3;
}

function entryLine(ctx: Context, title: string, right: string): void {
  const rightText = sanitize(right);
  const rightWidth = rightText ? ctx.italic.widthOfTextAtSize(rightText, SMALL_SIZE) : 0;
  const titleWidth = PAGE_WIDTH - MARGIN_X * 2 - (rightText ? rightWidth + 12 : 0);
  const lines = wrap(title, ctx.bold, BODY_SIZE, titleWidth);
  ensureSpace(ctx, lines.length * (BODY_SIZE + LINE_GAP));
  lines.forEach((line, index) => {
    drawLine(ctx, line, ctx.bold, BODY_SIZE);
    if (index === 0 && rightText) drawLine(ctx, rightText, ctx.italic, SMALL_SIZE, MARGIN_X, "right");
    ctx.y -= BODY_SIZE + LINE_GAP;
  });
}

function bullet(ctx: Context, text: string): void {
  const indent = 12;
  const lines = wrap(text, ctx.font, BODY_SIZE, PAGE_WIDTH - MARGIN_X * 2 - indent);
  ensureSpace(ctx, lines.length * (BODY_SIZE + LINE_GAP));
  lines.forEach((line, index) => {
    if (index === 0) drawLine(ctx, "\u2022", ctx.font, BODY_SIZE, MARGIN_X);
    drawLine(ctx, line, ctx.font, BODY_SIZE, MARGIN_X + indent);
    ctx.y -= BODY_SIZE + LINE_GAP;
  });
}

function drawSection(ctx: Context, section: Section): void {
  heading(ctx, section.title);
  switch (section.type) {
    case "summary":
      if (section.content.trim()) textBlock(ctx, section.content, ctx.font, BODY_SIZE);
      break;
    case "skills":
      for (const group of section.groups) {
        const items = group.items.map((item) => item.trim()).filter(Boolean);
        if (!items.length) continue;
        const prefix = group.category.trim() ? `${group.category.trim()}: ` : "";
        const lines = wrap(`${prefix}${items.join(", ")}`, ctx.font, BODY_SIZE, PAGE_WIDTH - MARGIN_X * 2);
        ensureSpace(ctx, lines.length * (BODY_SIZE + LINE_GAP));
        lines.forEach((line, index) => {
          drawLine(ctx, line, ctx.font, BODY_SIZE);
          if (index === 0 && prefix) {
            // Redraw the category prefix in bold over the start of the line.
            const prefixWidth = ctx.bold.widthOfTextAtSize(prefix, BODY_SIZE);
            ctx.page.drawRectangle({ x: MARGIN_X, y: ctx.y - 1, width: prefixWidth, height: BODY_SIZE + 1, color: rgb(1, 1, 1) });
            drawLine(ctx, prefix, ctx.bold, BODY_SIZE);
          }
          ctx.y -= BODY_SIZE + LINE_GAP;
        });
      }
      break;
    case "experience":
      for (const entry of section.entries) {
        const title = [entry.role, entry.company].map((value) => value.trim()).filter(Boolean).join(" \u2014 ");
        const dates = [entry.startDate, entry.current ? "Present" : entry.endDate].map((value) => value.trim()).filter(Boolean).join(" \u2013 ");
        entryLine(ctx, title, [entry.location.trim(), dates].filter(Boolean).join(" | "));
        for (const item of entry.bullets) if (item.text.trim()) bullet(ctx, item.text);
        ctx.y -= 2;
      }
      break;
    case "projects":
      for (const entry of section.entries) {
        const title = [entry.name, entry.role].map((value) => value.trim()).filter(Boolean).join(" \u2014 ");
        const dates = [entry.startDate, entry.endDate].map((value) => value.trim()).filter(Boolean).join(" \u2013 ");
        entryLine(ctx, title, dates);
        if (entry.link.trim()) textBlock(ctx, entry.link, ctx.font, SMALL_SIZE);
        for (const item of entry.bullets) if (item.text.trim()) bullet(ctx, item.text);
        ctx.y -= 2;
      }
      break;
    case "education":
      for (const entry of section.entries) {
        const degree = [entry.degree, entry.field].map((value) => value.trim()).filter(Boolean).join(" in ");
        const title = [degree, entry.institution].map((value) => value.trim()).filter(Boolean).join(" \u2014 ");
        const dates = [entry.startDate, entry.endDate].map((value) => value.trim()).filter(Boolean).join(" \u2013 ");
        entryLine(ctx, title, [entry.location.trim(), dates].filter(Boolean).join(" | "));
        if (entry.gpa.trim()) textBlock(ctx, `GPA: ${entry.gpa}`, ctx.font, SMALL_SIZE);
        for (const item of entry.bullets) if (item.text.trim()) bullet(ctx, item.text);
        ctx.y -= 2;
      }
      break;
    case "certifications":
      for (const entry of section.entries) {
        entryLine(ctx, [entry.name, entry.issuer].map((value) => value.trim()).filter(Boolean).join(" \u2014 "), entry.date);
      }
      break;
    case "custom":
      for (const item of section.bullets) if (item.text.trim()) bullet(ctx, item.text);
      break;
  }
}

export async function generatePdf(resume: Resume): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(resume.basics.fullName.trim() ? `${resume.basics.fullName.trim()} - Resume` : "Resume");
  pdf.setCreator("AI Resume Analyzer");
  pdf.setProducer("AI Resume Analyzer");
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const italic = await pdf.embedFont(StandardFonts.HelveticaOblique);
  const ctx: Context = { pdf, page: pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]), font, bold, italic, y: PAGE_HEIGHT - MARGIN_TOP };

  if (resume.basics.fullName.trim()) {
    textBlock(ctx, resume.basics.fullName, bold, NAME_SIZE, { align: "center" });
  }
  if (resume.basics.headline.trim()) {
    textBlock(ctx, resume.basics.headline, font, BODY_SIZE, { align: "center" });
  }
  const contact = [resume.basics.email, resume.basics.phone, resume.basics.location, resume.basics.linkedin, resume.basics.github, resume.basics.website]
    .map((value) => value.trim())
    .filter(Boolean)
    .join(" | ");
  if (contact) {
    textBlock(ctx, contact, font, SMALL_SIZE, { align: "center" });
    ctx.y -= 4;
  }
  for (const section of resume.sections) {
    if (!section.visible) continue;
    drawSection(ctx, section);
  }
  return pdf.save();
}
