import { google } from "googleapis";

export const GMAIL_READONLY_SCOPE =
  "https://www.googleapis.com/auth/gmail.readonly";

export function createGmailOAuthClient() {
  const clientId = process.env.GMAIL_CLIENT_ID ?? process.env.AUTH_GOOGLE_ID;
  const clientSecret =
    process.env.GMAIL_CLIENT_SECRET ?? process.env.AUTH_GOOGLE_SECRET;
  const redirectUri =
    process.env.GMAIL_REDIRECT_URI ??
    `${process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"}/api/auth/gmail/callback`;

  if (!clientId || !clientSecret) {
    throw new Error(
      "GMAIL_CLIENT_ID and GMAIL_CLIENT_SECRET (or AUTH_GOOGLE_ID/AUTH_GOOGLE_SECRET) must be configured.",
    );
  }

  return new google.auth.OAuth2(clientId, clientSecret, redirectUri);
}

export function buildGmailAuthUrl(state: string): string {
  const oauth2Client = createGmailOAuthClient();
  return oauth2Client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: [GMAIL_READONLY_SCOPE],
    state,
  });
}

export function createGmailApiClient(refreshToken: string) {
  const oauth2Client = createGmailOAuthClient();
  oauth2Client.setCredentials({ refresh_token: refreshToken });
  return google.gmail({ version: "v1", auth: oauth2Client });
}
