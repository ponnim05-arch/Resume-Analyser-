import { notFound } from "@/lib/errors";
import { requireUser } from "@/lib/server/auth/guards";
import { createVersion, getVersion } from "@/lib/server/db/repository";
import { json, route } from "@/lib/server/http";

type Context = { params: Promise<{ id: string; versionId: string }> };

/** Restore an earlier version by creating a new version from its content. */
export const POST = route(async (_request: Request, context: Context) => {
  const user = await requireUser();
  const { id, versionId } = await context.params;
  const source = await getVersion(user.id, id, versionId);
  if (!source) throw notFound("That version does not exist.");
  const { version } = await createVersion(user.id, id, {
    content: source.content,
    createdBy: "user",
    label: `Restored from version ${source.versionNumber}`,
  });
  return json({ version }, 201);
});
