import { eq, inArray, sql } from "drizzle-orm";
import { uid } from "../utils";
import { getDb } from "./db/client";
import { storedObjects } from "./db/schema";

/**
 * Object storage for original uploads and generated exports.
 *
 * The MVP keeps objects in PostgreSQL (private, never publicly addressable) so
 * the deployment needs no second service. Files are only served through
 * authenticated, ownership-checked download endpoints. To move to S3-compatible
 * object storage, replace these three functions.
 */

export function buildObjectKey(scope: string, filename: string): string {
  const safe = filename.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(-80);
  return `${scope}/${uid()}-${safe}`;
}

export async function putObject(key: string, bytes: Uint8Array, contentType: string): Promise<void> {
  const db = await getDb();
  await db
    .insert(storedObjects)
    .values({ key, contentType, size: bytes.byteLength, data: bytes })
    .onConflictDoUpdate({
      target: storedObjects.key,
      set: { contentType, size: bytes.byteLength, data: bytes, createdAt: new Date() },
    });
}

export async function getObject(key: string): Promise<{ bytes: Uint8Array; contentType: string } | null> {
  const db = await getDb();
  const [row] = await db.select().from(storedObjects).where(eq(storedObjects.key, key)).limit(1);
  if (!row) return null;
  return { bytes: row.data, contentType: row.contentType };
}

export async function deleteObjects(keys: string[]): Promise<void> {
  if (!keys.length) return;
  const db = await getDb();
  await db.delete(storedObjects).where(inArray(storedObjects.key, keys));
}

export async function deleteObjectsByScope(scope: string): Promise<void> {
  const db = await getDb();
  await db.execute(sql`DELETE FROM stored_objects WHERE key LIKE ${`${scope}/%`}`);
}
