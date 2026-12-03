import { notFound } from "@/lib/errors";
import { requireUser } from "@/lib/server/auth/guards";
import { getExportFile } from "@/lib/server/db/repository";
import { route } from "@/lib/server/http";
import { getObject } from "@/lib/server/storage";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

/** Owner-only download of a generated export. `?inline=1` renders it in the browser. */
export const GET = route(async (request: Request, context: Context) => {
  const user = await requireUser();
  const { id } = await context.params;
  const record = await getExportFile(user.id, id);
  if (!record) throw notFound("Export not found.");
  if (record.expiresAt && record.expiresAt.getTime() < Date.now()) throw notFound("This export has expired. Generate a new one.");
  const object = await getObject(record.storageKey);
  if (!object) throw notFound("The exported file is no longer available.");
  const inline = new URL(request.url).searchParams.get("inline") === "1";
  const filename = record.storageKey.split("/").pop() ?? `resume.${record.format}`;
  const name = filename.replace(/^[0-9a-f-]{36}-/i, "");
  return new Response(Buffer.from(object.bytes), {
    headers: {
      "content-type": object.contentType,
      "content-disposition": `${inline ? "inline" : "attachment"}; filename="${name}"`,
      "cache-control": "private, no-store",
    },
  });
});
