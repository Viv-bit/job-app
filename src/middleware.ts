import { NextResponse } from "next/server";
import { auth } from "@/auth";

function isPublicPath(pathname: string): boolean {
  if (pathname === "/login") return true;
  if (pathname === "/api/health") return true;
  if (pathname.startsWith("/api/auth/")) return true;
  if (pathname.startsWith("/api/cron/")) return true;
  return false;
}

export default auth((req) => {
  const { pathname } = req.nextUrl;
  const allowedEmails = (process.env.ALLOWED_USER_EMAIL ?? "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  const sessionEmail = req.auth?.user?.email?.trim().toLowerCase();
  const isAuthorized = Boolean(
    allowedEmails.length > 0 &&
      sessionEmail &&
      allowedEmails.includes(sessionEmail),
  );

  if (pathname === "/login" && isAuthorized) {
    return NextResponse.redirect(new URL("/", req.nextUrl));
  }

  if (isPublicPath(pathname)) {
    return NextResponse.next();
  }

  if (!isAuthorized) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 },
      );
    }

    const loginUrl = new URL("/login", req.nextUrl);
    loginUrl.searchParams.set("callbackUrl", pathname);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
});

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
