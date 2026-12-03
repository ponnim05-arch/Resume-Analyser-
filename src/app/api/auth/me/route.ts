import { z } from "zod";
import { unauthorized } from "@/lib/errors";
import { requireUser } from "@/lib/server/auth/guards";
import { verifyPassword } from "@/lib/server/auth/password";
import { sessionCookieOptions } from "@/lib/server/auth/session";
import { deleteUser, findUserByEmail } from "@/lib/server/db/repository";
import { json, route } from "@/lib/server/http";
import { logger } from "@/lib/server/logger";
import { deleteObjectsByScope } from "@/lib/server/storage";

export const dynamic = "force-dynamic";

export const GET = route(async () => {
  const user = await requireUser();
  return json({ user });
});

const DeleteSchema = z.object({ password: z.string().min(1).max(128) });

/** Permanently delete the account and every project, file and analysis it owns. */
export const DELETE = route(async (request: Request) => {
  const user = await requireUser();
  const body = DeleteSchema.parse(await request.json());
  const record = await findUserByEmail(user.email);
  if (!record || !(await verifyPassword(body.password, record.passwordHash))) {
    throw unauthorized("Incorrect password.");
  }
  const projectIds = await deleteUser(user.id);
  for (const projectId of projectIds) {
    await deleteObjectsByScope(`projects/${projectId}`).catch(() => undefined);
    await deleteObjectsByScope(`exports/${projectId}`).catch(() => undefined);
  }
  logger.info("user_deleted", { userId: user.id, projects: projectIds.length });
  const response = json({ ok: true });
  response.cookies.set({ ...sessionCookieOptions(), value: "", maxAge: 0 });
  return response;
});
