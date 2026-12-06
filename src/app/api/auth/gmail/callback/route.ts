import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { saveEncryptedGmailRefreshToken } from "@/server/db/queries/emails";
import { requireAuthorizedUser } from "@/server/lib/auth-guard";
import { encryptSecret } from "@/server/lib/crypto";
import { createGmailOAuthClient } from "@/server/services/gmail/client";

const OAUTH_STATE_COOKIE = "gmail_oauth_state";

export async function GET(request: Request): Promise<NextResponse> {
  const authResult = await requireAuthorizedUser();
  if (!authResult.ok) {
    return authResult.response;
  }

  const url = new URL(request.url);
  const settingsBase = new URL("/settings", url.origin);
  const errorParam = url.searchParams.get("error");
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");

  if (errorParam || !code || !state) {
    settingsBase.searchParams.set("gmail", "error");
    return NextResponse.redirect(settingsBase);
  }

  const cookieStore = await cookies();
  const storedState = cookieStore.get(OAUTH_STATE_COOKIE)?.value;
  if (!storedState || storedState !== state) {
    settingsBase.searchParams.set("gmail", "invalid_state");
    return NextResponse.redirect(settingsBase);
  }

  try {
    const oauth2Client = createGmailOAuthClient();
    const { tokens } = await oauth2Client.getToken(code);

    if (!tokens.refresh_token) {
      settingsBase.searchParams.set("gmail", "missing_refresh_token");
      return NextResponse.redirect(settingsBase);
    }

    const encrypted = encryptSecret(tokens.refresh_token);
    await saveEncryptedGmailRefreshToken(authResult.email, encrypted);

    settingsBase.searchParams.set("gmail", "connected");
    const response = NextResponse.redirect(settingsBase);
    response.cookies.delete(OAUTH_STATE_COOKIE);
    return response;
  } catch {
    settingsBase.searchParams.set("gmail", "error");
    const response = NextResponse.redirect(settingsBase);
    response.cookies.delete(OAUTH_STATE_COOKIE);
    return response;
  }
}
