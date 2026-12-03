import { notFound } from "@/lib/errors";
import { requireUser } from "@/lib/server/auth/guards";
import { getResumeDocument } from "@/lib/server/db/repository";
import { route } from "@/lib/server/http";
import { getObject } from "@/lib/server/storage";
import { safeFileName } from "@/lib/utils";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

/** Download the unchanged original upload (owner only). */
export const GET = route(async (_request: Request, context: Context) => {
  const user = await requireUser();
  const { id: projectId } = await context.params;
  const document = await getResumeDocument(user.id, projectId);
  if (!document?.originalFileKey) throw notFound("No original file was uploaded for this project.");
  const object = await getObject(document.originalFileKey);
  if (!object) throw notFound("The original file is no longer available.");
  return new Response(Buffer.from(object.bytes), {
    headers: {
      "content-type": object.contentType,
      "content-disposition": `attachment; filename="${safeFileName(document.filename)}"`,
      "cache-control": "private, no-store",
    },
  });
});
