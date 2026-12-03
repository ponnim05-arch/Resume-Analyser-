import { UpdateProjectInputSchema } from "@/lib/schemas/api";
import { requireUser } from "@/lib/server/auth/guards";
import { deleteProject, getProjectDetail, updateProject } from "@/lib/server/db/repository";
import { json, route } from "@/lib/server/http";
import { deleteObjects, deleteObjectsByScope } from "@/lib/server/storage";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export const GET = route(async (_request: Request, context: Context) => {
  const user = await requireUser();
  const { id } = await context.params;
  return json({ project: await getProjectDetail(user.id, id) });
});

export const PATCH = route(async (request: Request, context: Context) => {
  const user = await requireUser();
  const { id } = await context.params;
  const body = UpdateProjectInputSchema.parse(await request.json());
  return json({ project: await updateProject(user.id, id, body) });
});

export const DELETE = route(async (_request: Request, context: Context) => {
  const user = await requireUser();
  const { id } = await context.params;
  const keys = await deleteProject(user.id, id);
  await deleteObjects(keys).catch(() => undefined);
  // Also remove anything stored under this project that is no longer referenced.
  await deleteObjectsByScope(`projects/${id}`).catch(() => undefined);
  await deleteObjectsByScope(`exports/${id}`).catch(() => undefined);
  return json({ ok: true });
});
