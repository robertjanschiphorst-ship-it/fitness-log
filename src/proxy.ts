import { NextRequest, NextResponse } from "next/server";
import { nextPage } from "@/lib/next-page";

export default function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // The Claude connector checks its own keys (see src/lib/connector.ts), not the browser cookie
  if (
    pathname === "/api/mcp" ||
    pathname === "/api/weight" ||
    pathname === "/api/oauth/token" ||
    pathname === "/api/oauth/register" ||
    pathname === "/connect/claude" ||
    pathname === "/.well-known/oauth-authorization-server" ||
    pathname === "/.well-known/oauth-protected-resource" ||
    pathname === "/.well-known/oauth-protected-resource/api/mcp"
  ) {
    return NextResponse.next();
  }

  // Always allow: auth endpoints, sign-in page, Next.js internals
  if (
    pathname.startsWith("/api/auth") ||
    pathname === "/sign-in" ||
    pathname.startsWith("/_next") ||
    pathname === "/favicon.ico" ||
    // Phones fetch the home-screen icon without the sign-in cookie
    pathname === "/manifest.json" ||
    pathname.startsWith("/icons/")
  ) {
    return NextResponse.next();
  }

  // Auth.js v5 stores the session in one of these cookies depending on HTTP/HTTPS
  const hasSession =
    request.cookies.has("__Secure-authjs.session-token") ||
    request.cookies.has("authjs.session-token");

  if (!hasSession) {
    const signIn = new URL("/sign-in", request.url);
    const next = nextPage(pathname);
    if (next !== "/") signIn.searchParams.set("next", next);
    return NextResponse.redirect(signIn);
  }

  return NextResponse.next();
}
