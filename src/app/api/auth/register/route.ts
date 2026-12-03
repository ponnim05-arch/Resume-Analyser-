import { z } from "zod";
import { conflict } from "@/lib/errors";
import { hashPassword } from "@/lib/server/auth/password";
import { sessionCookieOptions, signSession } from "@/lib/server/auth/session";
import { createUser, findUserByEmail } from "@/lib/server/db/repository";
import { clientIp, enforceRateLimit, json, route } from "@/lib/server/http";
import { logger } from "@/lib/server/logger";

const BodySchema = z.object({
  email: z.email("Enter a valid email address.").max(254),
  password: z.string().min(8, "Use at least 8 characters.").max(128),
});

export const POST = route(async (request: Request) => {
  enforceRateLimit(`register:${clientIp(request)}`, 10, 15 * 60 * 1000);
  const body = BodySchema.parse(await request.json());
  const email = body.email.trim().toLowerCase();
  if (await findUserByEmail(email)) {
    throw conflict("email_in_use", "An account with this email already exists. Sign in instead.");
  }
  const user = await createUser(email, await hashPassword(body.password));
  const token = await signSession({ sub: user.id, email: user.email });
  const response = json({ user }, 201);
  response.cookies.set({ ...sessionCookieOptions(), value: token });
  logger.info("user_registered", { userId: user.id });
  return response;
});
