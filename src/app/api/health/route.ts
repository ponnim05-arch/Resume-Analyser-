import { sql } from "drizzle-orm";
import { getDb } from "@/lib/server/db/client";
import { json, route } from "@/lib/server/http";
import { logger } from "@/lib/server/logger";

export const dynamic = "force-dynamic";

/** Liveness + database readiness. Never exposes connection details. */
export const GET = route(async () => {
  try {
    const db = await getDb();
    await db.execute(sql`select 1`);
    const schema = await db.execute(sql`select to_regclass('public.users') as users`);
    const ready = Boolean((schema.rows[0] as { users?: string | null } | undefined)?.users);
    return json({ status: ready ? "ok" : "degraded", database: { connected: true, schema: ready } });
  } catch (error) {
    logger.error("health_check_failed", { message: error instanceof Error ? error.message : String(error) });
    return json({ status: "degraded", database: { connected: false, schema: false } }, 503);
  }
});
