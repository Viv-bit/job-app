import { randomBytes } from "crypto";
import { NextResponse } from "next/server";
import { requireAuthorizedUser } from "@/server/lib/auth-guard";
import { buildGmailAuthUrl } from "@/server/services/gmail/client";

const OAUTH_STATE_COOKIE = "gmail_oauth_state";

export async function GET(): Promise<NextResponse> {
  const authResult = await requireAuthorizedUser();
  if (!authResult.ok) {
    return authResult.response;
  }

  try {
    const state = randomBytes(24).toString("hex");
    const authUrl = buildGmailAuthUrl(state);

    const response = NextResponse.redirect(authUrl);
    response.cookies.set(OAUTH_STATE_COOKIE, state, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 600,
    });
    return response;
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Gmail OAuth is not configured.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
