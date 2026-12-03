import { getAiConfig } from "@/lib/ai/adapter";
import { getActiveRubric } from "@/lib/analysis/rubric";
import { MAX_UPLOAD_BYTES } from "@/lib/parsing/extract";
import { getServerConfig } from "@/lib/server/config";
import { json, route } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/** Public, non-sensitive runtime configuration used by the client. */
export const GET = route(async () => {
  const config = getServerConfig();
  const ai = getAiConfig();
  return json({
    mode: config.databaseConfigured ? "saas" : "setup",
    ai: { enabled: ai.enabled, provider: ai.provider, model: ai.enabled ? ai.model : "rule-based" },
    storage: "database",
    email: { enabled: config.email.enabled },
    rubricVersion: getActiveRubric().version,
    maxUploadBytes: MAX_UPLOAD_BYTES,
    retentionDays: config.retentionDays,
  });
});
