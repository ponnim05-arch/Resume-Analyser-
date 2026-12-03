import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/server/config";
import { verifySession } from "@/lib/server/auth/session";

/**
 * Optimistic auth check for the app area. The session cookie is verified here
 * so unauthenticated visitors are redirected before rendering; every route
 * handler and page still verifies the user against the database.
 */
export async function proxy(request: NextRequest) {
  try {
    const session = await verifySession(request.cookies.get(SESSION_COOKIE)?.value);
    if (session) return NextResponse.next();
  } catch {
    // Misconfigured secret: fall through to the login page.
  }
  const login = new URL("/login", request.url);
  login.searchParams.set("next", request.nextUrl.pathname);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: ["/dashboard/:path*", "/projects/:path*", "/account/:path*"],
};
