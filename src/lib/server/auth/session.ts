import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { AppError } from "../../errors";
import { SESSION_COOKIE, SESSION_TTL_SECONDS, getServerConfig } from "../config";

/** Stateless signed session cookies (HS256). The secret never leaves the server. */

export interface SessionPayload {
  sub: string;
  email: string;
}

let devSecret: Uint8Array | null = null;

export function getAuthSecret(): Uint8Array {
  const configured = getServerConfig().authSecret;
  if (configured && configured.length >= 32) return new TextEncoder().encode(configured);
  if (getServerConfig().isProduction) {
    throw new AppError(
      "auth_not_configured",
      "Authentication is not configured on this deployment. Set the AUTH_SECRET environment variable (at least 32 characters).",
      503,
    );
  }
  // Development fallback so `npm run dev` works without a .env file.
  if (!devSecret) {
    devSecret = new TextEncoder().encode(`dev-secret-${process.pid}-${Date.now()}-${Math.random()}`.padEnd(48, "x"));
  }
  return devSecret;
}

export async function signSession(payload: SessionPayload): Promise<string> {
  return new SignJWT({ email: payload.email })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(payload.sub)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(getAuthSecret());
}

export async function verifySession(token: string | undefined | null): Promise<SessionPayload | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getAuthSecret(), { algorithms: ["HS256"] });
    if (typeof payload.sub !== "string" || typeof payload.email !== "string") return null;
    return { sub: payload.sub, email: payload.email };
  } catch {
    return null;
  }
}

export async function readSession(): Promise<SessionPayload | null> {
  const store = await cookies();
  return verifySession(store.get(SESSION_COOKIE)?.value);
}

export function sessionCookieOptions() {
  return {
    name: SESSION_COOKIE,
    httpOnly: true,
    sameSite: "lax" as const,
    secure: getServerConfig().isProduction,
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  };
}
