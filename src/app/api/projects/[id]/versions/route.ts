import { SaveVersionInputSchema } from "@/lib/schemas/api";
import { requireUser } from "@/lib/server/auth/guards";
import { createVersion, listVersions } from "@/lib/server/db/repository";
import { json, route } from "@/lib/server/http";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export const GET = route(async (_request: Request, context: Context) => {
  const user = await requireUser();
  const { id } = await context.params;
  return json({ versions: await listVersions(user.id, id) });
});

/** Save the editor content as a new version (no-op when the content is unchanged). */
export const POST = route(async (request: Request, context: Context) => {
  const user = await requireUser();
  const { id } = await context.params;
  const body = SaveVersionInputSchema.parse(await request.json());
  const { version, created } = await createVersion(user.id, id, {
    content: body.content,
    createdBy: body.createdBy,
    label: body.label ?? null,
  });
  return json({ version, created }, created ? 201 : 200);
});
