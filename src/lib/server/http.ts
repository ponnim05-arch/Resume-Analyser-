import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AppError, rateLimited } from "../errors";
import { logger } from "./logger";

/** HTTP helpers shared by all route handlers. */

export function json<T>(data: T, status = 200): NextResponse {
  return NextResponse.json(data, { status });
}

export function errorResponse(error: unknown): NextResponse {
  if (error instanceof AppError) {
    return NextResponse.json({ error: { code: error.code, message: error.message, details: error.details } }, { status: error.status });
  }
  if (error instanceof ZodError) {
    const first = error.issues[0];
    return NextResponse.json(
      {
        error: {
          code: "validation_error",
          message: first ? `${first.path.join(".") || "input"}: ${first.message}` : "Invalid request.",
          details: error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message })),
        },
      },
      { status: 400 },
    );
  }
  logger.error("unhandled_api_error", { message: error instanceof Error ? error.message : String(error) });
  return NextResponse.json({ error: { code: "internal_error", message: "Something went wrong. Please try again." } }, { status: 500 });
}

/** Wrap a handler so every thrown error becomes a consistent JSON response. */
export function route<T extends unknown[]>(handler: (...args: T) => Promise<Response>) {
  return async (...args: T): Promise<Response> => {
    try {
      return await handler(...args);
    } catch (error) {
      return errorResponse(error);
    }
  };
}

export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return request.headers.get("x-real-ip") ?? "unknown";
}

// ---------------------------------------------------------------------------
// Rate limiting (in-memory, per server instance). Adequate for an MVP; swap for
// a shared store (Redis / Upstash) when running many instances.
// ---------------------------------------------------------------------------

const buckets = new Map<string, number[]>();

export function enforceRateLimit(key: string, limit: number, windowMs: number): void {
  const now = Date.now();
  const timestamps = (buckets.get(key) ?? []).filter((time) => now - time < windowMs);
  if (timestamps.length >= limit) {
    buckets.set(key, timestamps);
    throw rateLimited();
  }
  timestamps.push(now);
  buckets.set(key, timestamps);
  if (buckets.size > 5_000) {
    for (const [bucketKey, values] of buckets) {
      if (values.every((time) => now - time >= windowMs)) buckets.delete(bucketKey);
    }
  }
}

export function resetRateLimits(): void {
  buckets.clear();
}
