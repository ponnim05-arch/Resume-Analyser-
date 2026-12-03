import { z } from "zod";
import { unauthorized } from "@/lib/errors";
import { hashPassword, verifyPassword } from "@/lib/server/auth/password";
import { sessionCookieOptions, signSession } from "@/lib/server/auth/session";
import { findUserByEmail } from "@/lib/server/db/repository";
import { clientIp, enforceRateLimit, json, route } from "@/lib/server/http";
import { logger } from "@/lib/server/logger";

const BodySchema = z.object({
  email: z.email("Enter a valid email address.").max(254),
  password: z.string().min(1).max(128),
});

let dummyHash: string | null = null;

export const POST = route(async (request: Request) => {
  enforceRateLimit(`login:${clientIp(request)}`, 20, 15 * 60 * 1000);
  const body = BodySchema.parse(await request.json());
  const email = body.email.trim().toLowerCase();
  const user = await findUserByEmail(email);
  if (!user) {
    // Equalize timing between existing and non-existing accounts.
    dummyHash ??= await hashPassword("dummy-password-for-timing");
    await verifyPassword(body.password, dummyHash);
    throw unauthorized("Incorrect email or password.");
  }
  if (!(await verifyPassword(body.password, user.passwordHash))) {
    logger.warn("login_failed", { userId: user.id });
    throw unauthorized("Incorrect email or password.");
  }
  const token = await signSession({ sub: user.id, email: user.email });
  const response = json({ user: { id: user.id, email: user.email, createdAt: user.createdAt } });
  response.cookies.set({ ...sessionCookieOptions(), value: token });
  logger.info("user_logged_in", { userId: user.id });
  return response;
});
