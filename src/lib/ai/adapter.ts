import { z } from "zod";
import type { Recommendation } from "../schemas/analysis";
import type { RewriteRequest, RewriteResponse } from "../schemas/api";
import { heuristicRewrite } from "./heuristic";

/**
 * Provider-agnostic LLM adapter.
 *
 * - The deterministic engine never depends on an LLM.
 * - When an API key is configured, the adapter is used for wording tasks
 *   (rewrites and richer explanations). Every response is schema-validated and
 *   the heuristic result is used as a fallback on any failure.
 * - API keys are read from server environment variables only.
 */

export const AI_PROMPT_VERSION = "1.0.0";

export interface AiConfig {
  enabled: boolean;
  provider: "heuristic" | "openai";
  model: string;
  baseUrl: string;
  timeoutMs: number;
}

export interface AiUsage {
  provider: string;
  model: string;
  taskType: string;
  inputTokens: number | null;
  outputTokens: number | null;
  estimatedCost: number | null;
  status: "success" | "fallback" | "error";
}

export function getAiConfig(): AiConfig {
  const apiKey = process.env.LLM_API_KEY || process.env.OPENAI_API_KEY || "";
  const requested = (process.env.LLM_PROVIDER || "").toLowerCase();
  const enabled = Boolean(apiKey) && requested !== "heuristic" && requested !== "off";
  const timeout = Number(process.env.LLM_TIMEOUT_MS);
  return {
    enabled,
    provider: enabled ? "openai" : "heuristic",
    model: process.env.LLM_MODEL || "gpt-4o-mini",
    baseUrl: (process.env.LLM_BASE_URL || "https://api.openai.com/v1").replace(/\/+$/, ""),
    timeoutMs: Number.isFinite(timeout) && timeout > 0 ? timeout : 20_000,
  };
}

const PRICING: Record<string, [number, number]> = {
  "gpt-4o-mini": [0.15, 0.6],
  "gpt-4o": [2.5, 10],
  "gpt-4.1-mini": [0.4, 1.6],
  "gpt-4.1": [2, 8],
};

function estimateCost(model: string, inputTokens: number | null, outputTokens: number | null): number | null {
  const price = PRICING[model];
  if (!price || inputTokens === null || outputTokens === null) return null;
  return Math.round(((inputTokens * price[0] + outputTokens * price[1]) / 1_000_000) * 100_000) / 100_000;
}

const SYSTEM_PROMPT = `You are a careful resume writing assistant.
Rules you must follow:
1. Preserve the user's factual meaning. Never invent skills, tools, employers, degrees, certifications, achievements or numbers.
2. Never add a metric that is not in the original text. If a measurable result is missing, ask a question instead.
3. Do not claim the candidate has experience they did not describe.
4. Keep the tone professional, concise and action-oriented. Avoid first-person pronouns and buzzwords.
5. Return only a JSON object that matches the requested schema.`;

async function callJson(
  config: AiConfig,
  taskType: string,
  userPrompt: string,
  signal?: AbortSignal,
): Promise<{ data: unknown; usage: AiUsage } | null> {
  const apiKey = process.env.LLM_API_KEY || process.env.OPENAI_API_KEY;
  if (!apiKey) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs);
  const onAbort = () => controller.abort();
  signal?.addEventListener("abort", onAbort);
  try {
    let lastError: unknown = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      const response = await fetch(`${config.baseUrl}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model: config.model,
          temperature: 0.3,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            { role: "user", content: userPrompt },
          ],
        }),
        signal: controller.signal,
      });
      if (response.status === 429 || response.status >= 500) {
        lastError = new Error(`provider status ${response.status}`);
        if (attempt === 0) {
          await new Promise((resolve) => setTimeout(resolve, 1200));
          continue;
        }
        break;
      }
      if (!response.ok) {
        lastError = new Error(`provider status ${response.status}`);
        break;
      }
      const payload = (await response.json()) as {
        choices?: { message?: { content?: string } }[];
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };
      const content = payload.choices?.[0]?.message?.content ?? "";
      let data: unknown;
      try {
        data = JSON.parse(content);
      } catch {
        lastError = new Error("malformed JSON from provider");
        break;
      }
      const inputTokens = payload.usage?.prompt_tokens ?? null;
      const outputTokens = payload.usage?.completion_tokens ?? null;
      return {
        data,
        usage: {
          provider: "openai",
          model: config.model,
          taskType,
          inputTokens,
          outputTokens,
          estimatedCost: estimateCost(config.model, inputTokens, outputTokens),
          status: "success",
        },
      };
    }
    void lastError;
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}

const RewriteSchema = z.object({
  alternatives: z
    .array(z.object({ label: z.string().max(40), text: z.string().min(1).max(2_000), rationale: z.string().max(400) }))
    .min(1)
    .max(4),
  questions: z.array(z.string().max(400)).max(5).default([]),
  warnings: z.array(z.string().max(400)).max(5).default([]),
});

const NUMBERS = /\d+(?:[.,]\d+)?/g;

/** Reject model output that introduces numbers absent from the source text. */
function introducesNumbers(source: string, candidate: string): boolean {
  const sourceNumbers = new Set((source.match(NUMBERS) ?? []).map((value) => value.replace(/,/g, "")));
  return (candidate.match(NUMBERS) ?? []).some((value) => !sourceNumbers.has(value.replace(/,/g, "")));
}

export async function rewriteText(
  input: RewriteRequest,
  options: { useAi?: boolean; signal?: AbortSignal } = {},
): Promise<{ result: RewriteResponse; usage: AiUsage | null }> {
  const config = getAiConfig();
  const fallback = heuristicRewrite(input.text, input.kind, input.context);
  const heuristicResponse: RewriteResponse = {
    ...fallback,
    provider: "heuristic",
    model: "rule-based",
    promptVersion: AI_PROMPT_VERSION,
    aiUsed: false,
  };
  if (!config.enabled || options.useAi === false) {
    return { result: heuristicResponse, usage: null };
  }

  const contextLines = [
    input.context?.jobTitle ? `Target role: ${input.context.jobTitle}` : null,
    input.context?.requirement ? `Relevant job requirement: ${input.context.requirement}` : null,
    input.context?.sectionTitle ? `Resume section: ${input.context.sectionTitle}` : null,
    input.context?.entryTitle ? `Entry: ${input.context.entryTitle}` : null,
  ].filter(Boolean);

  const prompt = `Rewrite the following resume ${input.kind}.
${contextLines.join("\n")}

Original ${input.kind}:
"""${input.text}"""

Return JSON with this shape:
{
  "alternatives": [{ "label": "Action-oriented" | "Concise" | "Professional" | "Result-focused", "text": "...", "rationale": "why this helps" }],
  "questions": ["questions to ask the user when information is missing"],
  "warnings": ["warnings about clarity or unsupported claims"]
}
Provide 2 or 3 distinct alternatives. Do not add any number that is not in the original.`;

  const response = await callJson(config, `rewrite_${input.kind}`, prompt, options.signal);
  if (!response) {
    return {
      result: heuristicResponse,
      usage: { provider: "openai", model: config.model, taskType: `rewrite_${input.kind}`, inputTokens: null, outputTokens: null, estimatedCost: null, status: "fallback" },
    };
  }
  const parsed = RewriteSchema.safeParse(response.data);
  if (!parsed.success) {
    return {
      result: heuristicResponse,
      usage: { ...response.usage, status: "fallback" },
    };
  }
  const safeAlternatives = parsed.data.alternatives.filter((alternative) => !introducesNumbers(input.text, alternative.text));
  if (!safeAlternatives.length) {
    return { result: heuristicResponse, usage: { ...response.usage, status: "fallback" } };
  }
  return {
    result: {
      alternatives: safeAlternatives,
      questions: parsed.data.questions,
      warnings: parsed.data.warnings,
      provider: "openai",
      model: config.model,
      promptVersion: AI_PROMPT_VERSION,
      aiUsed: true,
    },
    usage: response.usage,
  };
}

const EnrichmentSchema = z.object({
  items: z.array(z.object({ id: z.string(), explanation: z.string().max(600), action: z.string().max(800) })).max(10),
});

/**
 * Optional: ask the model to make the top recommendations more specific.
 * The model may only rephrase; structural fields, rewrites and numbers are
 * controlled by the deterministic engine.
 */
export async function enrichRecommendations(
  recommendations: Recommendation[],
  context: { jobTitle: string | null; resumeSummary: string },
  options: { signal?: AbortSignal } = {},
): Promise<{ recommendations: Recommendation[]; usage: AiUsage | null }> {
  const config = getAiConfig();
  if (!config.enabled || recommendations.length === 0) return { recommendations, usage: null };
  const targets = recommendations.slice(0, 6);
  const prompt = `Improve the explanation and suggested action for each resume recommendation below.
Target role: ${context.jobTitle ?? "not specified"}
Resume overview: ${context.resumeSummary.slice(0, 600)}

Recommendations:
${targets.map((item) => `- id: ${item.id}\n  title: ${item.title}\n  job requirement: ${item.jobRequirement ?? "n/a"}\n  explanation: ${item.explanation}\n  action: ${item.action}`).join("\n")}

Return JSON: { "items": [{ "id": "...", "explanation": "...", "action": "..." }] }
Keep the same meaning, be specific and concise (max 2 sentences each), and do not introduce numbers or claims that are not in the provided text.`;

  const response = await callJson(config, "enrich_recommendations", prompt, options.signal);
  if (!response) return { recommendations, usage: null };
  const parsed = EnrichmentSchema.safeParse(response.data);
  if (!parsed.success) return { recommendations, usage: { ...response.usage, status: "fallback" } };
  const byId = new Map(parsed.data.items.map((item) => [item.id, item]));
  const enriched = recommendations.map((recommendation) => {
    const item = byId.get(recommendation.id);
    if (!item) return recommendation;
    const source = `${recommendation.explanation} ${recommendation.action} ${recommendation.jobRequirement ?? ""} ${recommendation.resumeEvidence ?? ""} ${recommendation.title}`;
    if (introducesNumbers(source, `${item.explanation} ${item.action}`)) return recommendation;
    return { ...recommendation, explanation: item.explanation, action: item.action, source: "ai" as const };
  });
  return { recommendations: enriched, usage: response.usage };
}
