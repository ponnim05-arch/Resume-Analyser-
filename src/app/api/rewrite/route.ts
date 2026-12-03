import { rewriteText } from "@/lib/ai/adapter";
import { RewriteRequestSchema } from "@/lib/schemas/api";
import { requireUser } from "@/lib/server/auth/guards";
import { recordAiUsage } from "@/lib/server/db/repository";
import { clientIp, enforceRateLimit, json, route } from "@/lib/server/http";

export const maxDuration = 30;

/** AI writing assistant: returns labelled alternatives, questions and warnings. */
export const POST = route(async (request: Request) => {
  const user = await requireUser();
  enforceRateLimit(`rewrite:${user.id}:${clientIp(request)}`, 40, 10 * 60 * 1000);
  const body = RewriteRequestSchema.parse(await request.json());
  const { result, usage } = await rewriteText(body, { useAi: body.useAi });
  if (usage) {
    await recordAiUsage(user.id, {
      provider: usage.provider,
      model: usage.model,
      taskType: usage.taskType,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      estimatedCost: usage.estimatedCost,
      status: usage.status,
    });
  }
  return json(result);
});
