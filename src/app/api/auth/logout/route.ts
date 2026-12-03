import { sessionCookieOptions } from "@/lib/server/auth/session";
import { json, route } from "@/lib/server/http";

export const POST = route(async () => {
  const response = json({ ok: true });
  response.cookies.set({ ...sessionCookieOptions(), value: "", maxAge: 0 });
  return response;
});
