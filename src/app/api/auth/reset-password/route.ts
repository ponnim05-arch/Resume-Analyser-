import { z } from "zod";
import { badRequest } from "@/lib/errors";
import { hashPassword, hashToken } from "@/lib/server/auth/password";
import { consumePasswordResetToken, updateUserPassword } from "@/lib/server/db/repository";
import { clientIp, enforceRateLimit, json, route } from "@/lib/server/http";
import { logger } from "@/lib/server/logger";

const BodySchema = z.object({
  token: z.string().min(10).max(200),
  password: z.string().min(8, "Use at least 8 characters.").max(128),
});

export const POST = route(async (request: Request) => {
  enforceRateLimit(`reset:${clientIp(request)}`, 10, 15 * 60 * 1000);
  const body = BodySchema.parse(await request.json());
  const userId = await consumePasswordResetToken(hashToken(body.token));
  if (!userId) throw badRequest("invalid_token", "This reset link is invalid or has expired. Request a new one.");
  await updateUserPassword(userId, await hashPassword(body.password));
  logger.info("password_reset_completed", { userId });
  return json({ ok: true });
});
