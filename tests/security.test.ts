import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import { generateToken, hashPassword, hashToken, verifyPassword } from "@/lib/server/auth/password";
import { signSession, verifySession } from "@/lib/server/auth/session";

describe("passwords and sessions", () => {
  it("hashes passwords with a unique salt and verifies them", async () => {
    const first = await hashPassword("correct horse battery staple");
    const second = await hashPassword("correct horse battery staple");
    expect(first).not.toBe(second);
    expect(first.startsWith("scrypt$")).toBe(true);
    expect(await verifyPassword("correct horse battery staple", first)).toBe(true);
    expect(await verifyPassword("wrong password", first)).toBe(false);
    expect(await verifyPassword("correct horse battery staple", "not-a-hash")).toBe(false);
  });

  it("signs session tokens and rejects tampered ones", async () => {
    const token = await signSession({ sub: "user-1", email: "user@example.com" });
    expect(await verifySession(token)).toEqual({ sub: "user-1", email: "user@example.com" });
    expect(await verifySession(`${token}tampered`)).toBeNull();
    expect(await verifySession(undefined)).toBeNull();
  });

  it("stores only hashes of reset tokens", () => {
    const token = generateToken();
    expect(hashToken(token)).toHaveLength(64);
    expect(hashToken(token)).not.toBe(token);
  });
});

describe("database migration", () => {
  it("applies cleanly and creates the ten required tables", async () => {
    const sql = readFileSync(new URL("../drizzle/0000_initial_schema.sql", import.meta.url), "utf8");
    const db = new PGlite();
    await db.exec(sql);
    const result = await db.query<{ n: number }>(
      "select count(*)::int as n from information_schema.tables where table_schema = 'public' and table_name in ('users','password_reset_tokens','resume_projects','resume_documents','job_descriptions','resume_versions','analysis_snapshots','export_files','ai_usage_records','stored_objects')",
    );
    expect(result.rows[0].n).toBe(10);
    const cascade = await db.query<{ n: number }>(
      "select count(*)::int as n from information_schema.referential_constraints where constraint_schema = 'public' and delete_rule = 'CASCADE'",
    );
    expect(cascade.rows[0].n).toBeGreaterThanOrEqual(7);
    await db.close();
  });
});
