import { CreateProjectInputSchema } from "@/lib/schemas/api";
import { requireUser } from "@/lib/server/auth/guards";
import { createProject, listProjects } from "@/lib/server/db/repository";
import { json, route } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export const GET = route(async () => {
  const user = await requireUser();
  return json({ projects: await listProjects(user.id) });
});

export const POST = route(async (request: Request) => {
  const user = await requireUser();
  const body = CreateProjectInputSchema.parse(await request.json());
  const project = await createProject(user.id, body);
  return json({ project }, 201);
});
