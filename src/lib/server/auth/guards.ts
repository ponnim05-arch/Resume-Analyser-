import { unauthorized } from "../../errors";
import type { User } from "../../schemas/api";
import { findUserById } from "../db/repository";
import { readSession } from "./session";

/** Resolve the signed-in user for a request, or throw 401. */
export async function requireUser(): Promise<User> {
  const session = await readSession();
  if (!session) throw unauthorized();
  const user = await findUserById(session.sub);
  if (!user) throw unauthorized("Your session is no longer valid. Please sign in again.");
  return user;
}

export async function getOptionalUser(): Promise<User | null> {
  const session = await readSession();
  if (!session) return null;
  return findUserById(session.sub);
}
