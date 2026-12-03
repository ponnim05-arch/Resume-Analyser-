import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { analyzeResume } from "@/lib/analysis/engine";
import { parseJobDescription } from "@/lib/jd/parse";
import { parseResumeText } from "@/lib/parsing/structure";
import type { Db } from "@/lib/server/db/client";
import { setDbForTesting } from "@/lib/server/db/client";
import * as schema from "@/lib/server/db/schema";
import {
  createProject,
  createUser,
  createVersion,
  deleteProject,
  duplicateProject,
  findAnalysisByHash,
  findUserByEmail,
  getProjectDetail,
  getVersion,
  listAnalyses,
  listProjects,
  listVersions,
  saveAnalysis,
  saveJobDescription,
  saveResumeDocument,
  updateProject,
} from "@/lib/server/db/repository";
import { buildObjectKey, deleteObjects, deleteObjectsByScope, getObject, putObject } from "@/lib/server/storage";
import { JOB_TEXT, RESUME_TEXT } from "./fixtures";

/**
 * Data-access layer against an in-memory PostgreSQL (PGlite) using the same
 * migration that is applied to the production database.
 */
describe("repository (PostgreSQL)", () => {
  let ownerId = "";
  let otherId = "";
  let projectId = "";

  beforeAll(async () => {
    const pg = new PGlite();
    await pg.exec(readFileSync(new URL("../drizzle/0000_initial_schema.sql", import.meta.url), "utf8"));
    setDbForTesting(drizzle(pg, { schema }) as unknown as Db);
    ownerId = (await createUser("owner@example.com", "hash-owner")).id;
    otherId = (await createUser("other@example.com", "hash-other")).id;
  });

  it("creates users with unique emails", async () => {
    const found = await findUserByEmail("owner@example.com");
    expect(found?.id).toBe(ownerId);
    expect(found?.passwordHash).toBe("hash-owner");
    expect(await findUserByEmail("nobody@example.com")).toBeNull();
    await expect(createUser("owner@example.com", "x")).rejects.toThrow();
  });

  it("creates projects and lists them with the latest score", async () => {
    const project = await createProject(ownerId, { name: "Data Analyst — Acme", targetJobTitle: "Data Analyst", companyName: "Acme" });
    projectId = project.id;
    expect(project.status).toBe("draft");
    expect(project.latestScore).toBeNull();
    const other = await createProject(otherId, { name: "Someone else's project" });
    const mine = await listProjects(ownerId);
    expect(mine.map((item) => item.id)).toEqual([projectId]);
    expect((await listProjects(otherId)).map((item) => item.id)).toEqual([other.id]);
  });

  it("stores the resume, job description and versions without duplicating identical content", async () => {
    const { resume } = parseResumeText(RESUME_TEXT);
    const document = await saveResumeDocument(ownerId, projectId, {
      originalFileKey: null,
      filename: "resume.txt",
      mimeType: "text/plain",
      fileSize: RESUME_TEXT.length,
      extractedText: RESUME_TEXT,
      resume,
      extractionStatus: "manual",
      warnings: [],
      pageCount: null,
    });
    expect(document.filename).toBe("resume.txt");

    const job = parseJobDescription(JOB_TEXT, { title: "Data Analyst" });
    const savedJob = await saveJobDescription(ownerId, projectId, { rawText: JOB_TEXT, requirements: job, metadata: { company: "Acme", title: "Data Analyst", experienceLevel: "", url: "" } });
    expect(savedJob.requirements.requirements.length).toBeGreaterThan(4);
    // Saving again updates the single job description row.
    const again = await saveJobDescription(ownerId, projectId, { rawText: JOB_TEXT, requirements: job, metadata: { company: "Acme", title: "Data Analyst", experienceLevel: "", url: "" } });
    expect(again.id).toBe(savedJob.id);

    const first = await createVersion(ownerId, projectId, { content: resume, createdBy: "system", label: "Imported" });
    expect(first.created).toBe(true);
    expect(first.version.versionNumber).toBe(1);
    const duplicate = await createVersion(ownerId, projectId, { content: resume, createdBy: "user" });
    expect(duplicate.created).toBe(false);
    expect(duplicate.version.id).toBe(first.version.id);

    const edited = structuredClone(resume);
    const experience = edited.sections.find((section) => section.type === "experience");
    if (experience && experience.type === "experience") experience.entries[0].bullets[0].text = "Built 12 Power BI dashboards for the sales team";
    const second = await createVersion(ownerId, projectId, { content: edited, createdBy: "user", label: "Edited" });
    expect(second.created).toBe(true);
    expect(second.version.versionNumber).toBe(2);

    const versions = await listVersions(ownerId, projectId);
    expect(versions.map((version) => version.versionNumber)).toEqual([2, 1]);
    expect((await getVersion(ownerId, projectId, first.version.id))?.content.basics.fullName).toBe("Jane Doe");
  });

  it("persists analyses, reuses them by content hash and updates the project summary", async () => {
    const { resume } = parseResumeText(RESUME_TEXT);
    const job = parseJobDescription(JOB_TEXT, { title: "Data Analyst" });
    const latest = (await listVersions(ownerId, projectId))[0];
    const analysis = analyzeResume(latest.content, job);
    const snapshot = await saveAnalysis(ownerId, projectId, { resumeVersionId: latest.id, jobDescriptionId: (await getProjectDetail(ownerId, projectId)).jobDescription!.id, analysis });
    expect(snapshot.totalScore).toBe(analysis.totalScore);
    expect(snapshot.categories).toHaveLength(6);

    const found = await findAnalysisByHash(ownerId, projectId, analysis.contentHash);
    expect(found?.id).toBe(snapshot.id);

    const analyses = await listAnalyses(ownerId, projectId);
    expect(analyses).toHaveLength(1);

    const detail = await getProjectDetail(ownerId, projectId);
    expect(detail.status).toBe("analyzed");
    expect(detail.latestScore).toBe(analysis.totalScore);
    expect(detail.latestVersion?.id).toBe(latest.id);
    expect(detail.document?.filename).toBe("resume.txt");
    void resume;
  });

  it("enforces ownership on every project-scoped operation", async () => {
    await expect(getProjectDetail(otherId, projectId)).rejects.toThrow(/not found/i);
    await expect(listVersions(otherId, projectId)).rejects.toThrow(/not found/i);
    await expect(listAnalyses(otherId, projectId)).rejects.toThrow(/not found/i);
    await expect(updateProject(otherId, projectId, { name: "Hijacked" })).rejects.toThrow(/not found/i);
    await expect(deleteProject(otherId, projectId)).rejects.toThrow(/not found/i);
    const renamed = await updateProject(ownerId, projectId, { name: "Data Analyst — Acme (2026)" });
    expect(renamed.name).toBe("Data Analyst — Acme (2026)");
    expect(renamed.latestScore).not.toBeNull();
  });

  it("duplicates a project with its latest version and job description", async () => {
    const copy = await duplicateProject(ownerId, projectId);
    expect(copy.name).toContain("(copy)");
    const detail = await getProjectDetail(ownerId, copy.id);
    expect(detail.latestVersion?.content.basics.fullName).toBe("Jane Doe");
    expect(detail.jobDescription?.requirements.title).toBe("Data Analyst");
    expect(detail.latestAnalysis).toBeNull();
    await deleteProject(ownerId, copy.id);
  });

  it("deletes a project and its stored files", async () => {
    const key = buildObjectKey(`projects/${projectId}/original`, "resume.pdf");
    await putObject(key, new Uint8Array([1, 2, 3, 4]), "application/pdf");
    expect((await getObject(key))?.bytes).toEqual(new Uint8Array([1, 2, 3, 4]));
    const keys = await deleteProject(ownerId, projectId);
    await deleteObjects(keys);
    await deleteObjectsByScope(`projects/${projectId}`);
    expect(await getObject(key)).toBeNull();
    await expect(getProjectDetail(ownerId, projectId)).rejects.toThrow(/not found/i);
    expect(await listProjects(ownerId)).toHaveLength(0);
  });
});
