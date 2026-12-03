import { z } from "zod";
import { getServerConfig } from "@/lib/server/config";
import { generateToken, hashToken } from "@/lib/server/auth/password";
import { createPasswordResetToken, findUserByEmail } from "@/lib/server/db/repository";
import { clientIp, enforceRateLimit, json, route } from "@/lib/server/http";
import { logger } from "@/lib/server/logger";
import { sendEmail } from "@/lib/server/services";

const BodySchema = z.object({ email: z.email().max(254) });

export const POST = route(async (request: Request) => {
  enforceRateLimit(`forgot:${clientIp(request)}`, 8, 15 * 60 * 1000);
  const { email } = BodySchema.parse(await request.json());
  const config = getServerConfig();
  const user = await findUserByEmail(email.trim().toLowerCase());
  let emailSent = false;
  let debugResetUrl: string | undefined;

  if (user) {
    const token = generateToken();
    await createPasswordResetToken(user.id, hashToken(token), new Date(Date.now() + 60 * 60 * 1000));
    const origin = config.appUrl ?? new URL(request.url).origin;
    const resetUrl = `${origin}/reset-password?token=${encodeURIComponent(token)}`;
    if (config.email.enabled) {
      emailSent = await sendEmail({
        to: user.email,
        subject: "Reset your AI Resume Analyzer password",
        html: `<p>You asked to reset your password.</p><p><a href="${resetUrl}">Reset your password</a> (this link expires in 1 hour).</p><p>If you did not request this, you can ignore this email.</p>`,
      });
    } else if (!config.isProduction) {
      debugResetUrl = resetUrl;
    }
    logger.info("password_reset_requested", { userId: user.id, emailSent });
  }

  return json({
    ok: true,
    emailSent,
    emailConfigured: config.email.enabled,
    debugResetUrl,
    message: config.email.enabled
      ? "If an account exists for that email, a reset link is on its way."
      : "Password-reset emails are not configured on this deployment. Set RESEND_API_KEY to enable them.",
  });
});
