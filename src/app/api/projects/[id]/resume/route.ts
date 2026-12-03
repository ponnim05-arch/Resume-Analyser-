import { requireUser } from "@/lib/server/auth/guards";
import { createVersion, getResumeDocument, saveResumeDocument } from "@/lib/server/db/repository";
import { json, route } from "@/lib/server/http";
import { ingestResume } from "@/lib/server/services";
import { buildObjectKey, deleteObjects, putObject } from "@/lib/server/storage";
import { readResumeInput } from "@/lib/server/upload";

export const maxDuration = 30;

type Context = { params: Promise<{ id: string }> };

/** Upload (or paste) a resume: stores the original, extracts text and creates version 1. */
export const POST = route(async (request: Request, context: Context) => {
  const user = await requireUser();
  const { id: projectId } = await context.params;
  const input = await readResumeInput(request);
  const previous = await getResumeDocument(user.id, projectId);
  const result = await ingestResume(input);

  let originalFileKey: string | null = null;
  if (input.kind === "file") {
    originalFileKey = buildObjectKey(`projects/${projectId}/original`, input.filename);
    await putObject(originalFileKey, input.bytes, result.document.mimeType);
  }
  const document = await saveResumeDocument(user.id, projectId, {
    originalFileKey,
    filename: result.document.filename,
    mimeType: result.document.mimeType,
    fileSize: result.document.fileSize,
    extractedText: result.document.extractedText,
    resume: result.resume,
    extractionStatus: result.document.extractionStatus,
    warnings: result.document.warnings,
    pageCount: result.document.pageCount,
  });
  if (previous?.originalFileKey && previous.originalFileKey !== originalFileKey) {
    await deleteObjects([previous.originalFileKey]).catch(() => undefined);
  }
  const { version } = await createVersion(user.id, projectId, {
    content: result.resume,
    createdBy: "system",
    label: input.kind === "file" ? `Uploaded ${result.document.filename}` : "Pasted resume text",
  });
  return json({ document, version }, 201);
});
