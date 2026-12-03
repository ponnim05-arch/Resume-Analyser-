import {
  AlignmentType,
  BorderStyle,
  Document,
  LevelFormat,
  LineRuleType,
  Packer,
  Paragraph,
  TabStopPosition,
  TabStopType,
  TextRun,
  convertInchesToTwip,
} from "docx";
import type { Resume, Section } from "../schemas/resume";

/**
 * ATS-friendly DOCX export.
 *
 * Single column, standard headings, selectable text, no tables, text boxes,
 * images or columns. Content comes only from the structured resume.
 */

const FONT = "Calibri";
const BODY_SIZE = 21; // half-points (10.5pt)
const SMALL_SIZE = 19; // 9.5pt
const NAME_SIZE = 34; // 17pt
const HEADING_SIZE = 22; // 11pt
const RIGHT_TAB = TabStopPosition.MAX - convertInchesToTwip(0.7);

function run(text: string, options: { bold?: boolean; italics?: boolean; size?: number; color?: string } = {}): TextRun {
  return new TextRun({
    text,
    bold: options.bold,
    italics: options.italics,
    size: options.size ?? BODY_SIZE,
    font: FONT,
    color: options.color ?? "000000",
  });
}

function contactLine(resume: Resume): string {
  const { basics } = resume;
  return [basics.email, basics.phone, basics.location, basics.linkedin, basics.github, basics.website]
    .map((value) => value.trim())
    .filter(Boolean)
    .join(" | ");
}

function heading(title: string): Paragraph {
  return new Paragraph({
    spacing: { before: 200, after: 90 },
    border: { bottom: { color: "444444", space: 2, style: BorderStyle.SINGLE, size: 6 } },
    children: [run(title.toUpperCase(), { bold: true, size: HEADING_SIZE })],
  });
}

function entryLine(left: TextRun[], rightText: string): Paragraph {
  const children = [...left];
  if (rightText.trim()) {
    children.push(run("\t"), run(rightText.trim(), { size: SMALL_SIZE, italics: true }));
  }
  return new Paragraph({
    tabStops: [{ type: TabStopType.RIGHT, position: RIGHT_TAB }],
    spacing: { before: 120, after: 40 },
    children,
  });
}

function bullet(text: string): Paragraph {
  return new Paragraph({
    numbering: { reference: "resume-bullets", level: 0 },
    spacing: { after: 40, line: 250, lineRule: LineRuleType.AUTO },
    children: [run(text)],
  });
}

function sectionParagraphs(section: Section): Paragraph[] {
  const paragraphs: Paragraph[] = [heading(section.title)];
  switch (section.type) {
    case "summary":
      if (section.content.trim()) {
        paragraphs.push(new Paragraph({ spacing: { after: 80, line: 260, lineRule: LineRuleType.AUTO }, children: [run(section.content.trim())] }));
      }
      break;
    case "skills":
      for (const group of section.groups) {
        const items = group.items.map((item) => item.trim()).filter(Boolean);
        if (!items.length) continue;
        const children: TextRun[] = [];
        if (group.category.trim()) children.push(run(`${group.category.trim()}: `, { bold: true }));
        children.push(run(items.join(", ")));
        paragraphs.push(new Paragraph({ spacing: { after: 50, line: 250, lineRule: LineRuleType.AUTO }, children }));
      }
      break;
    case "experience":
      for (const entry of section.entries) {
        const title = [entry.role, entry.company].map((value) => value.trim()).filter(Boolean).join(" — ");
        const dates = [entry.startDate, entry.current ? "Present" : entry.endDate].map((value) => value.trim()).filter(Boolean).join(" – ");
        paragraphs.push(entryLine([run(title, { bold: true })], [entry.location.trim(), dates].filter(Boolean).join(" | ")));
        for (const item of entry.bullets) if (item.text.trim()) paragraphs.push(bullet(item.text.trim()));
      }
      break;
    case "projects":
      for (const entry of section.entries) {
        const title = [entry.name, entry.role].map((value) => value.trim()).filter(Boolean).join(" — ");
        const dates = [entry.startDate, entry.endDate].map((value) => value.trim()).filter(Boolean).join(" – ");
        paragraphs.push(entryLine([run(title, { bold: true })], dates));
        if (entry.link.trim()) {
          paragraphs.push(new Paragraph({ spacing: { after: 40 }, children: [run(entry.link.trim(), { size: SMALL_SIZE })] }));
        }
        for (const item of entry.bullets) if (item.text.trim()) paragraphs.push(bullet(item.text.trim()));
      }
      break;
    case "education":
      for (const entry of section.entries) {
        const degree = [entry.degree, entry.field].map((value) => value.trim()).filter(Boolean).join(" in ");
        const title = [degree, entry.institution].map((value) => value.trim()).filter(Boolean).join(" — ");
        const dates = [entry.startDate, entry.endDate].map((value) => value.trim()).filter(Boolean).join(" – ");
        paragraphs.push(entryLine([run(title, { bold: true })], [entry.location.trim(), dates].filter(Boolean).join(" | ")));
        if (entry.gpa.trim()) {
          paragraphs.push(new Paragraph({ spacing: { after: 40 }, children: [run(`GPA: ${entry.gpa.trim()}`, { size: SMALL_SIZE })] }));
        }
        for (const item of entry.bullets) if (item.text.trim()) paragraphs.push(bullet(item.text.trim()));
      }
      break;
    case "certifications":
      for (const entry of section.entries) {
        const name = [entry.name, entry.issuer].map((value) => value.trim()).filter(Boolean).join(" — ");
        paragraphs.push(entryLine([run(name, { bold: true })], entry.date.trim()));
      }
      break;
    case "custom":
      for (const item of section.bullets) if (item.text.trim()) paragraphs.push(bullet(item.text.trim()));
      break;
  }
  return paragraphs;
}

export async function generateDocx(resume: Resume): Promise<Uint8Array> {
  const children: Paragraph[] = [];
  if (resume.basics.fullName.trim()) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 40 },
        children: [run(resume.basics.fullName.trim(), { bold: true, size: NAME_SIZE })],
      }),
    );
  }
  if (resume.basics.headline.trim()) {
    children.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 40 }, children: [run(resume.basics.headline.trim())] }));
  }
  const contact = contactLine(resume);
  if (contact) {
    children.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 120 }, children: [run(contact, { size: SMALL_SIZE })] }));
  }
  for (const section of resume.sections) {
    if (!section.visible) continue;
    children.push(...sectionParagraphs(section));
  }

  const document = new Document({
    creator: "AI Resume Analyzer",
    title: resume.basics.fullName.trim() ? `${resume.basics.fullName.trim()} - Resume` : "Resume",
    description: "ATS-friendly resume export",
    numbering: {
      config: [
        {
          reference: "resume-bullets",
          levels: [
            {
              level: 0,
              format: LevelFormat.BULLET,
              text: "\u2022",
              alignment: AlignmentType.LEFT,
              style: { paragraph: { indent: { left: 300, hanging: 180 } } },
            },
          ],
        },
      ],
    },
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: convertInchesToTwip(0.6),
              bottom: convertInchesToTwip(0.6),
              left: convertInchesToTwip(0.7),
              right: convertInchesToTwip(0.7),
            },
          },
        },
        children: children.length ? children : [new Paragraph({ children: [run("")] })],
      },
    ],
  });

  const buffer = await Packer.toBuffer(document);
  return new Uint8Array(buffer);
}
