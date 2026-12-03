import { redirect } from "next/navigation";
import type { User } from "../../schemas/api";
import { getOptionalUser } from "./guards";

/** Server-component guard: redirect anonymous visitors to the login page. */
export async function requireUserPage(nextPath = "/dashboard"): Promise<User> {
  const user = await getOptionalUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  return user;
}
