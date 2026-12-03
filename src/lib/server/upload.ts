import { badRequest, tooLarge } from "../errors";
import { MAX_UPLOAD_BYTES } from "../parsing/extract";
import type { IngestInput } from "./services";

/** Read a resume upload from either multipart form data or a JSON text fallback. */
export async function readResumeInput(request: Request): Promise<IngestInput> {
  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("multipart/form-data")) {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) {
      throw badRequest("missing_file", "Attach a PDF or DOCX file under the 'file' field.");
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      throw tooLarge(`The file is larger than ${Math.round(MAX_UPLOAD_BYTES / (1024 * 1024))} MB. Please upload a smaller file.`);
    }
    return { kind: "file", filename: file.name || "resume", mimeType: file.type || "application/octet-stream", bytes: new Uint8Array(await file.arrayBuffer()) };
  }
  if (contentType.includes("application/json")) {
    const body = (await request.json()) as { text?: unknown };
    if (typeof body.text !== "string" || body.text.trim().length < 20) {
      throw badRequest("invalid_text", "Paste at least a few lines of resume text.");
    }
    if (body.text.length > 200_000) throw tooLarge("The pasted text is too long.");
    return { kind: "text", text: body.text };
  }
  throw badRequest("unsupported_content_type", "Send the resume as multipart/form-data or JSON.");
}
