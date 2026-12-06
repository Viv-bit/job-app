import { NextResponse } from "next/server";
import { requireAuthorizedUser } from "@/server/lib/auth-guard";
import { runGmailEmailSync } from "@/server/services/gmail/sync-runner";

export async function POST(): Promise<NextResponse> {
  const authResult = await requireAuthorizedUser();
  if (!authResult.ok) {
    return authResult.response;
  }

  try {
    const summary = await runGmailEmailSync();
    return NextResponse.json(summary);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Gmail sync failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
