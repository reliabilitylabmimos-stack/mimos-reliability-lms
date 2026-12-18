import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { auth } from "@/lib/auth";

// Every page and API route requires a session, except the login page,
// Auth.js endpoints, the cron route (which checks CRON_SECRET itself) and the
// MIMOS logo shown on the login page.
const PUBLIC_PATHS = ["/login", "/logout", "/mimos-logo.png"];
const PUBLIC_PREFIXES = ["/api/auth/", "/api/cron/"];

const checkSession = auth((req) => {
  const { pathname } = req.nextUrl;
  if (PUBLIC_PATHS.includes(pathname) || PUBLIC_PREFIXES.some((p) => pathname.startsWith(p))) return NextResponse.next();

  if (!req.auth?.user) {
    if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const url = new URL("/login", req.nextUrl.origin);
    if (pathname !== "/") url.searchParams.set("callbackUrl", pathname + req.nextUrl.search);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
});

/**
 * Auth.js re-sends the session cookie on every request. Sessions here are a
 * fixed 8 hours from sign-in (no sliding renewal), so that refresh is not
 * needed, and it is harmful: a page request still in flight when the user
 * signs out would put the session cookie back. Only cookie deletions (empty
 * value, e.g. for an expired or broken session) are passed through.
 */
export default async function proxy(req: NextRequest, ev: NextFetchEvent) {
  const res = await checkSession(req, ev as never);
  if (!(res instanceof Response)) return res;
  const cookies = res.headers.getSetCookie();
  const isSessionRefresh = (c: string) => /^(__Secure-)?authjs\.session-token(\.\d+)?=[^;]+/.test(c);
  if (!cookies.some(isSessionRefresh)) return res;
  const headers = new Headers(res.headers);
  headers.delete("set-cookie");
  for (const c of cookies) if (!isSessionRefresh(c)) headers.append("set-cookie", c);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|robots.txt).*)"],
};
