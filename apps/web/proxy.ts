import { sessionCookieName } from "@eco/contracts";
import { NextResponse, type NextRequest } from "next/server";

export function proxy(request: NextRequest) {
  if (request.cookies.has(sessionCookieName)) {
    return NextResponse.next();
  }

  const nextPath = `${request.nextUrl.pathname}${request.nextUrl.search}`;
  const loginUrl = new URL("/login", request.url);
  loginUrl.searchParams.set("next", nextPath);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: [
    "/products/:path*",
    "/jobs/:path*",
    "/history/:path*",
    "/account/:path*",
    "/admin/:path*"
  ]
};
