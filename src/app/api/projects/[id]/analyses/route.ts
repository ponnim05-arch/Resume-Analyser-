import { z } from "zod";
import { requireUser } from "@/lib/server/auth/guards";
import { listAnalyses } from "@/lib/server/db/repository";
import { json, route } from "@/lib/server/http";
import { runProjectAnalysis } from "@/lib/server/services";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Context = { params: Promise<{ id: string }> };

const BodySchema = z.object({ useAi: z.boolean().optional() }).optional();

export const GET = route(async (_request: Request, context: Context) => {
  const user = await requireUser();
  const { id } = await context.params;
  return json({ analyses: await listAnalyses(user.id, id) });
});

/** Run (or reuse) an analysis of the latest saved resume against the job description. */
export const POST = route(async (request: Request, context: Context) => {
  const user = await requireUser();
  const { id } = await context.params;
  const contentType = request.headers.get("content-type") ?? "";
  const body = contentType.includes("application/json") ? BodySchema.parse(await request.json()) : undefined;
  const result = await runProjectAnalysis(user.id, id, { useAi: body?.useAi });
  return json(result, result.cached ? 200 : 201);
});
