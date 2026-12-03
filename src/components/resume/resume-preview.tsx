import type { Resume, Section } from "@/lib/schemas/resume";
import { cn } from "@/lib/utils";

/**
 * Single-column, ATS-friendly preview of the structured resume.
 * No tables, columns, text boxes, icons or images — the same content that is
 * written to the exported DOCX/PDF.
 */
export function ResumePreview({ resume, className }: { resume: Resume; className?: string }) {
  const { basics } = resume;
  const contact = [basics.email, basics.phone, basics.location, basics.linkedin, basics.github, basics.website].filter((value) => value.trim().length > 0);
  const visible = resume.sections.filter((section) => section.visible);
  return (
    <article className={cn("resume-preview mx-auto max-w-[780px] rounded-lg border border-slate-200 bg-white p-8 shadow-xs", className)}>
      <header>
        <h1>{basics.fullName || "Your Name"}</h1>
        {basics.headline ? <p className="text-center font-medium">{basics.headline}</p> : null}
        {contact.length > 0 ? <p className="text-center">{contact.join(" | ")}</p> : null}
      </header>
      {visible.map((section) => (
        <SectionView key={section.id} section={section} />
      ))}
    </article>
  );
}

function SectionView({ section }: { section: Section }) {
  return (
    <section>
      <h2>{section.title}</h2>
      {section.type === "summary" ? <p>{section.content}</p> : null}
      {section.type === "skills" ? (
        <div>
          {section.groups.map((group) => (
            <p key={group.id}>
              {group.category ? <strong>{group.category}: </strong> : null}
              {group.items.join(", ")}
            </p>
          ))}
        </div>
      ) : null}
      {section.type === "experience"
        ? section.entries.map((entry) => (
            <div key={entry.id}>
              <h3>{[entry.role, entry.company].filter(Boolean).join(" — ")}</h3>
              <p className="italic">{[entry.location, dateRange(entry.startDate, entry.endDate, entry.current)].filter(Boolean).join(" | ")}</p>
              <BulletList bullets={entry.bullets} />
            </div>
          ))
        : null}
      {section.type === "projects"
        ? section.entries.map((entry) => (
            <div key={entry.id}>
              <h3>{[entry.name, entry.role].filter(Boolean).join(" — ")}</h3>
              <p className="italic">{[entry.link, dateRange(entry.startDate, entry.endDate, false)].filter(Boolean).join(" | ")}</p>
              <BulletList bullets={entry.bullets} />
            </div>
          ))
        : null}
      {section.type === "education"
        ? section.entries.map((entry) => (
            <div key={entry.id}>
              <h3>{[entry.degree, entry.field].filter(Boolean).join(" in ")}</h3>
              <p className="italic">{[entry.institution, entry.location, dateRange(entry.startDate, entry.endDate, false), entry.gpa ? `GPA: ${entry.gpa}` : ""].filter(Boolean).join(" | ")}</p>
              <BulletList bullets={entry.bullets} />
            </div>
          ))
        : null}
      {section.type === "certifications"
        ? section.entries.map((entry) => (
            <p key={entry.id}>
              <strong>{entry.name}</strong>
              {[entry.issuer, entry.date, entry.credentialId].filter(Boolean).length > 0 ? ` — ${[entry.issuer, entry.date, entry.credentialId].filter(Boolean).join(" | ")}` : ""}
            </p>
          ))
        : null}
      {section.type === "custom" ? <BulletList bullets={section.bullets} /> : null}
    </section>
  );
}

function BulletList({ bullets }: { bullets: { id: string; text: string }[] }) {
  if (bullets.length === 0) return null;
  return (
    <ul>
      {bullets.map((bullet) => (
        <li key={bullet.id}>{bullet.text}</li>
      ))}
    </ul>
  );
}

function dateRange(start: string, end: string, current: boolean): string {
  if (!start && !end) return "";
  if (current) return `${start} – Present`;
  return [start, end].filter(Boolean).join(" – ");
}
