import { NextResponse, type NextRequest } from "next/server";

// Next.js 16 renamed `middleware` → `proxy`. This runs before protected routes.
// Per the docs, proxy must not depend on shared modules / DB — it only does a
// cheap presence check on the session cookie and redirects unauthenticated
// visitors to /login. Real session validation happens server-side in routes
// (see getCurrentUser in src/lib/auth.ts).
const SESSION_COOKIE = "banyan_session"; // kept literal; proxy may bundle separately

export function proxy(request: NextRequest) {
  if (request.cookies.has(SESSION_COOKIE)) return NextResponse.next();

  const url = new URL("/login", request.url);
  url.searchParams.set("next", request.nextUrl.pathname);
  return NextResponse.redirect(url);
}

export const config = {
  // Only guard the in-app surfaces. Landing (/), /login and /api stay open.
  matcher: [
    "/app",
    "/app/:path*",
    "/notebook/:path*",
    "/ask",
    "/ask/:path*",
    "/settings",
    "/settings/:path*",
  ],
};
