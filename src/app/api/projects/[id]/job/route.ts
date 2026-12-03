import { SaveJobInputSchema } from "@/lib/schemas/api";
import { JobMetadataSchema } from "@/lib/schemas/job";
import { requireUser } from "@/lib/server/auth/guards";
import { getJobDescription } from "@/lib/server/db/repository";
import { json, route } from "@/lib/server/http";
import { saveProjectJob } from "@/lib/server/services";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export const GET = route(async (_request: Request, context: Context) => {
  const user = await requireUser();
  const { id } = await context.params;
  return json({ jobDescription: await getJobDescription(user.id, id) });
});

/** Save the job description. User-corrected requirements are stored as given. */
export const PUT = route(async (request: Request, context: Context) => {
  const user = await requireUser();
  const { id } = await context.params;
  const body = SaveJobInputSchema.parse(await request.json());
  const metadata = JobMetadataSchema.parse(body.metadata ?? {});
  const jobDescription = await saveProjectJob(user.id, id, { rawText: body.rawText, metadata, requirements: body.requirements });
  return json({ jobDescription });
});
