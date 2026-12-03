import { requireUser } from "@/lib/server/auth/guards";
import { clientIp, enforceRateLimit, json, route } from "@/lib/server/http";
import { ingestResume } from "@/lib/server/services";
import { readResumeInput } from "@/lib/server/upload";

export const maxDuration = 30;

/** Stateless extraction preview: validates, extracts and structures a resume without storing it. */
export const POST = route(async (request: Request) => {
  const user = await requireUser();
  enforceRateLimit(`parse-resume:${user.id}:${clientIp(request)}`, 30, 10 * 60 * 1000);
  const input = await readResumeInput(request);
  const result = await ingestResume(input);
  return json(result);
});
