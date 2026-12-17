import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";

// Every page and API route requires a session, except the login page,
// Auth.js endpoints, the cron route (which checks CRON_SECRET itself) and the
// MIMOS logo shown on the login page.
const PUBLIC_PATHS = ["/login", "/logout", "/mimos-logo.png"];
const PUBLIC_PREFIXES = ["/api/auth/", "/api/cron/"];

export default auth((req) => {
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

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|robots.txt).*)"],
};
