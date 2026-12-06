import { NextResponse } from "next/server";
import { verifyCronSecret } from "@/server/lib/auth-guard";
import { runFullJobScrape } from "@/server/services/ats/sync-runner";

async function handleScrape(request: Request): Promise<NextResponse> {
  const unauthorized = verifyCronSecret(request);
  if (unauthorized) {
    return unauthorized;
  }

  try {
    const summary = await runFullJobScrape();
    return NextResponse.json({
      ok: true,
      ...summary,
    });
  } catch {
    return NextResponse.json(
      { error: "Scheduled job scrape failed." },
      { status: 500 },
    );
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  return handleScrape(request);
}

export async function GET(request: Request): Promise<NextResponse> {
  return handleScrape(request);
}
