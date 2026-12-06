import { NextResponse } from "next/server";
import { verifyCronSecret } from "@/server/lib/auth-guard";
import { runGmailEmailSync } from "@/server/services/gmail/sync-runner";

async function handleEmailSync(request: Request): Promise<NextResponse> {
  const unauthorized = verifyCronSecret(request);
  if (unauthorized) {
    return unauthorized;
  }

  try {
    const summary = await runGmailEmailSync();
    return NextResponse.json({
      ok: true,
      ...summary,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Scheduled Gmail sync failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  return handleEmailSync(request);
}

export async function GET(request: Request): Promise<NextResponse> {
  return handleEmailSync(request);
}
