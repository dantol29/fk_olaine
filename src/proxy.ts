import { NextRequest, NextResponse } from "next/server";

import { SESSION_COOKIE_NAME, sessionUser } from "@/lib/auth";

export async function proxy(request: NextRequest) {
  if (request.nextUrl.pathname === "/admin/login") {
    return NextResponse.next();
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const isValid = await sessionUser(token);

  if (!isValid) {
    return NextResponse.redirect(new URL("/admin/login", request.url));
  }

  if (isValid.mustChangePassword && request.nextUrl.pathname !== "/admin/password")
    return NextResponse.redirect(new URL("/admin/password", request.url));
  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*"],
};
