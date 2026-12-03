"use client";

import { ArrowDown, ArrowUp, Eye, EyeOff, Plus, Sparkles, Trash2 } from "lucide-react";
import { useEffect, useRef } from "react";
import type { Bullet, Resume, Section } from "@/lib/schemas/resume";
import { SECTION_LABELS } from "@/lib/schemas/resume";
import { truncate } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "@/components/ui/confirm";
import { Input, Textarea } from "@/components/ui/input";
import type { RewriteTarget } from "./rewrite-dialog";
import {
  addBullet,
  addEntry,
  addSkillGroup,
  type Entry,
  type EntrySection,
  moveBullet,
  moveEntry,
  moveSection,
  removeBullet,
  removeEntry,
  removeSection,
  removeSkillGroup,
  setBulletText,
  setEntryField,
  setSectionTitle,
  setSkillGroup,
  setSummary,
  toggleSectionVisible,
} from "./editor-utils";

export type ChangeFn = (key: string, update: (resume: Resume) => Resume) => void;

interface FieldDef {
  key: string;
  label: string;
  checkbox?: boolean;
}

const ENTRY_FIELDS: Record<EntrySection["type"], FieldDef[]> = {
  experience: [
    { key: "role", label: "Role" },
    { key: "company", label: "Company" },
    { key: "location", label: "Location" },
    { key: "startDate", label: "Start" },
    { key: "endDate", label: "End" },
    { key: "current", label: "Current role", checkbox: true },
  ],
  projects: [
    { key: "name", label: "Project name" },
    { key: "role", label: "Role" },
    { key: "link", label: "Link" },
    { key: "startDate", label: "Start" },
    { key: "endDate", label: "End" },
  ],
  education: [
    { key: "institution", label: "Institution" },
    { key: "degree", label: "Degree" },
    { key: "field", label: "Field" },
    { key: "location", label: "Location" },
    { key: "startDate", label: "Start" },
    { key: "endDate", label: "End" },
    { key: "gpa", label: "GPA" },
  ],
  certifications: [
    { key: "name", label: "Certification" },
    { key: "issuer", label: "Issuer" },
    { key: "date", label: "Date" },
    { key: "credentialId", label: "Credential ID" },
    { key: "url", label: "URL" },
  ],
};

function AutoTextarea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${Math.max(element.scrollHeight, 44)}px`;
  }, [props.value]);
  return <Textarea ref={ref} rows={1} className="min-h-10 resize-none overflow-hidden" {...props} />;
}

function BulletEditor({
  bullet,
  sectionId,
  entryId,
  index,
  total,
  change,
  onRewrite,
  context,
}: {
  bullet: Bullet;
  sectionId: string;
  entryId: string | null;
  index: number;
  total: number;
  change: ChangeFn;
  onRewrite: (target: RewriteTarget) => void;
  context: RewriteTarget["context"];
}) {
  return (
    <li id={`bullet-${bullet.id}`} className="rounded-md border border-slate-200 p-2">
      <AutoTextarea
        aria-label="Bullet text"
        value={bullet.text}
        placeholder="Describe what you did and the result…"
        onChange={(event) => change(`bullet:${bullet.id}`, (resume) => setBulletText(resume, sectionId, entryId, bullet.id, event.target.value))}
      />
      <div className="mt-1 flex flex-wrap items-center gap-2">
        {bullet.source === "ai" ? <Badge variant="info">AI wording (accepted)</Badge> : null}
        {bullet.needsReview ? <Badge variant="warning">Check this line</Badge> : null}
        {bullet.originalText && bullet.originalText !== bullet.text ? (
          <span className="text-xs text-slate-500">Original: “{truncate(bullet.originalText, 90)}”</span>
        ) : null}
        <div className="ml-auto flex items-center gap-0.5">
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              onRewrite({
                kind: "bullet",
                original: bullet.text,
                context,
                apply: (text) => change(`bullet:${bullet.id}`, (resume) => setBulletText(resume, sectionId, entryId, bullet.id, text, "ai")),
              })
            }
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Rewrite
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Move bullet up"
            disabled={index === 0}
            onClick={() => change(`move:${bullet.id}`, (resume) => moveBullet(resume, sectionId, entryId, bullet.id, -1))}
          >
            <ArrowUp className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Move bullet down"
            disabled={index === total - 1}
            onClick={() => change(`move:${bullet.id}`, (resume) => moveBullet(resume, sectionId, entryId, bullet.id, 1))}
          >
            <ArrowDown className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Delete bullet"
            onClick={() => change(`delete:${bullet.id}`, (resume) => removeBullet(resume, sectionId, entryId, bullet.id))}
          >
            <Trash2 className="h-4 w-4 text-slate-500" />
          </Button>
        </div>
      </div>
    </li>
  );
}

function EntryCard({
  section,
  entry,
  index,
  total,
  change,
  onRewrite,
  jobTitle,
}: {
  section: EntrySection;
  entry: Entry;
  index: number;
  total: number;
  change: ChangeFn;
  onRewrite: (target: RewriteTarget) => void;
  jobTitle: string | null;
}) {
  const fields = ENTRY_FIELDS[section.type];
  const record = entry as unknown as Record<string, unknown>;
  const hasBullets = section.type !== "certifications";
  const bullets = hasBullets ? ((entry as { bullets?: Bullet[] }).bullets ?? []) : [];
  const entryTitle =
    section.type === "experience"
      ? [record.role, record.company].filter(Boolean).join(" — ")
      : section.type === "education"
        ? [record.degree, record.institution].filter(Boolean).join(" — ")
        : String(record.name ?? "");

  return (
    <li className="rounded-lg border border-slate-200 bg-slate-50/60 p-3">
      <div className="grid gap-3 sm:grid-cols-2">
        {fields.map((field) =>
          field.checkbox ? (
            <label key={field.key} className="flex items-center gap-2 self-end pb-2 text-sm text-slate-700">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-slate-300"
                checked={Boolean(record[field.key])}
                onChange={(event) => change(`entry:${entry.id}:${field.key}`, (resume) => setEntryField(resume, section.id, entry.id, field.key, event.target.checked))}
              />
              {field.label}
            </label>
          ) : (
            <div key={field.key}>
              <label htmlFor={`${entry.id}-${field.key}`} className="mb-1 block text-xs font-medium text-slate-600">
                {field.label}
              </label>
              <Input
                id={`${entry.id}-${field.key}`}
                value={String(record[field.key] ?? "")}
                onChange={(event) => change(`entry:${entry.id}:${field.key}`, (resume) => setEntryField(resume, section.id, entry.id, field.key, event.target.value))}
              />
            </div>
          ),
        )}
      </div>

      {hasBullets ? (
        <ul className="mt-3 space-y-2">
          {bullets.map((bullet, bulletIndex) => (
            <BulletEditor
              key={bullet.id}
              bullet={bullet}
              sectionId={section.id}
              entryId={entry.id}
              index={bulletIndex}
              total={bullets.length}
              change={change}
              onRewrite={onRewrite}
              context={{ jobTitle: jobTitle ?? undefined, sectionTitle: section.title, entryTitle: entryTitle || undefined }}
            />
          ))}
        </ul>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center gap-1">
        {hasBullets ? (
          <Button variant="outline" size="sm" onClick={() => change(`addbullet:${entry.id}`, (resume) => addBullet(resume, section.id, entry.id))}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add bullet
          </Button>
        ) : null}
        <div className="ml-auto flex items-center gap-0.5">
          <Button variant="ghost" size="icon" aria-label="Move entry up" disabled={index === 0} onClick={() => change(`moveentry:${entry.id}`, (resume) => moveEntry(resume, section.id, entry.id, -1))}>
            <ArrowUp className="h-4 w-4" />
          </Button>
          <Button variant="ghost" size="icon" aria-label="Move entry down" disabled={index === total - 1} onClick={() => change(`moveentry:${entry.id}`, (resume) => moveEntry(resume, section.id, entry.id, 1))}>
            <ArrowDown className="h-4 w-4" />
          </Button>
          <ConfirmButton
            title="Delete this entry?"
            description="The entry and its bullets will be removed from this version. You can undo this or restore an earlier version."
            onConfirm={() => change(`deleteentry:${entry.id}`, (resume) => removeEntry(resume, section.id, entry.id))}
          >
            <Button variant="ghost" size="icon" aria-label="Delete entry">
              <Trash2 className="h-4 w-4 text-slate-500" />
            </Button>
          </ConfirmButton>
        </div>
      </div>
    </li>
  );
}

export function SectionCard({
  section,
  index,
  total,
  change,
  onRewrite,
  jobTitle,
}: {
  section: Section;
  index: number;
  total: number;
  change: ChangeFn;
  onRewrite: (target: RewriteTarget) => void;
  jobTitle: string | null;
}) {
  return (
    <section id={`section-${section.id}`} className={`rounded-xl border bg-white shadow-xs ${section.visible ? "border-slate-200" : "border-dashed border-slate-300 opacity-75"}`}>
      <header className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-3">
        <Input
          aria-label="Section title"
          value={section.title}
          onChange={(event) => change(`section:${section.id}:title`, (resume) => setSectionTitle(resume, section.id, event.target.value))}
          className="h-9 max-w-xs font-semibold"
        />
        <Badge variant="outline">{SECTION_LABELS[section.type]}</Badge>
        {!section.visible ? <Badge variant="secondary">Hidden from export</Badge> : null}
        <div className="ml-auto flex items-center gap-0.5">
          <Button variant="ghost" size="icon" aria-label={section.visible ? "Hide section" : "Show section"} onClick={() => change(`section:${section.id}:visible`, (resume) => toggleSectionVisible(resume, section.id))}>
            {section.visible ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
          </Button>
          <Button variant="ghost" size="icon" aria-label="Move section up" disabled={index === 0} onClick={() => change(`movesection:${section.id}`, (resume) => moveSection(resume, section.id, -1))}>
            <ArrowUp className="h-4 w-4" />
          </Button>
          <Button variant="ghost" size="icon" aria-label="Move section down" disabled={index === total - 1} onClick={() => change(`movesection:${section.id}`, (resume) => moveSection(resume, section.id, 1))}>
            <ArrowDown className="h-4 w-4" />
          </Button>
          <ConfirmButton
            title={`Delete “${section.title}”?`}
            description="The section and everything in it will be removed from this version. You can undo this or restore an earlier version."
            onConfirm={() => change(`deletesection:${section.id}`, (resume) => removeSection(resume, section.id))}
          >
            <Button variant="ghost" size="icon" aria-label="Delete section">
              <Trash2 className="h-4 w-4 text-slate-500" />
            </Button>
          </ConfirmButton>
        </div>
      </header>

      <div className="space-y-3 p-4">
        {section.reviewNote ? <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-900">{section.reviewNote}</p> : null}

        {section.type === "summary" ? (
          <div>
            <AutoTextarea
              aria-label="Summary text"
              value={section.content}
              onChange={(event) => change(`summary:${section.id}`, (resume) => setSummary(resume, section.id, event.target.value))}
            />
            <Button
              variant="ghost"
              size="sm"
              className="mt-1"
              onClick={() =>
                onRewrite({
                  kind: "summary",
                  original: section.content,
                  context: { jobTitle: jobTitle ?? undefined, sectionTitle: section.title },
                  apply: (text) => change(`summary:${section.id}`, (resume) => setSummary(resume, section.id, text)),
                })
              }
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Rewrite summary
            </Button>
          </div>
        ) : null}

        {section.type === "skills" ? (
          <div className="space-y-3">
            {section.groups.map((group) => (
              <div key={group.id} className="grid gap-2 sm:grid-cols-[200px_1fr_auto] sm:items-start">
                <Input
                  aria-label="Skill category"
                  placeholder="Category (optional)"
                  value={group.category}
                  onChange={(event) => change(`group:${group.id}:category`, (resume) => setSkillGroup(resume, section.id, group.id, { category: event.target.value }))}
                />
                <Input
                  aria-label="Skills (comma separated)"
                  placeholder="Comma-separated skills"
                  value={group.items.join(", ")}
                  onChange={(event) => change(`group:${group.id}:items`, (resume) => setSkillGroup(resume, section.id, group.id, { itemsText: event.target.value }))}
                />
                <Button variant="ghost" size="icon" aria-label="Remove skill group" onClick={() => change(`group:${group.id}:remove`, (resume) => removeSkillGroup(resume, section.id, group.id))}>
                  <Trash2 className="h-4 w-4 text-slate-500" />
                </Button>
              </div>
            ))}
            <Button variant="outline" size="sm" onClick={() => change(`addgroup:${section.id}`, (resume) => addSkillGroup(resume, section.id))}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add skill group
            </Button>
          </div>
        ) : null}

        {section.type === "experience" || section.type === "projects" || section.type === "education" || section.type === "certifications" ? (
          <div>
            <ul className="space-y-3">
              {(section.entries as Entry[]).map((entry, entryIndex) => (
                <EntryCard
                  key={entry.id}
                  section={section}
                  entry={entry}
                  index={entryIndex}
                  total={section.entries.length}
                  change={change}
                  onRewrite={onRewrite}
                  jobTitle={jobTitle}
                />
              ))}
            </ul>
            <Button variant="outline" size="sm" className="mt-3" onClick={() => change(`addentry:${section.id}`, (resume) => addEntry(resume, section.id))}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add {section.type === "experience" ? "position" : section.type === "projects" ? "project" : section.type === "education" ? "qualification" : "certification"}
            </Button>
          </div>
        ) : null}

        {section.type === "custom" ? (
          <div>
            <ul className="space-y-2">
              {section.bullets.map((bullet, bulletIndex) => (
                <BulletEditor
                  key={bullet.id}
                  bullet={bullet}
                  sectionId={section.id}
                  entryId={null}
                  index={bulletIndex}
                  total={section.bullets.length}
                  change={change}
                  onRewrite={onRewrite}
                  context={{ jobTitle: jobTitle ?? undefined, sectionTitle: section.title }}
                />
              ))}
            </ul>
            <Button variant="outline" size="sm" className="mt-3" onClick={() => change(`addbullet:${section.id}`, (resume) => addBullet(resume, section.id, null))}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add bullet
            </Button>
          </div>
        ) : null}
      </div>
    </section>
  );
}
