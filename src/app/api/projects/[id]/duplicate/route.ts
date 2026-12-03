import { requireUser } from "@/lib/server/auth/guards";
import { duplicateProject } from "@/lib/server/db/repository";
import { json, route } from "@/lib/server/http";

type Context = { params: Promise<{ id: string }> };

export const POST = route(async (_request: Request, context: Context) => {
  const user = await requireUser();
  const { id } = await context.params;
  return json({ project: await duplicateProject(user.id, id) }, 201);
});
