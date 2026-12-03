import { z } from "zod";
import { requireUser } from "@/lib/server/auth/guards";
import { JobMetadataSchema } from "@/lib/schemas/job";
import { clientIp, enforceRateLimit, json, route } from "@/lib/server/http";
import { parseJob } from "@/lib/server/services";

const BodySchema = z.object({
  text: z.string().trim().min(20, "Paste the full job description (at least 20 characters).").max(60_000),
  metadata: JobMetadataSchema.partial().optional(),
});

export const POST = route(async (request: Request) => {
  const user = await requireUser();
  enforceRateLimit(`parse-job:${user.id}:${clientIp(request)}`, 60, 10 * 60 * 1000);
  const body = BodySchema.parse(await request.json());
  return json({ requirements: parseJob(body.text, body.metadata) });
});
