import { NextResponse } from "next/server";
import { requireAuthorizedUser } from "@/server/lib/auth-guard";
import { runFullJobScrape } from "@/server/services/ats/sync-runner";

export async function POST(): Promise<NextResponse> {
  const authResult = await requireAuthorizedUser();
  if (!authResult.ok) {
    return authResult.response;
  }

  try {
    const summary = await runFullJobScrape();
    return NextResponse.json(summary);
  } catch {
    return NextResponse.json(
      { error: "Job scrape failed." },
      { status: 500 },
    );
  }
}
