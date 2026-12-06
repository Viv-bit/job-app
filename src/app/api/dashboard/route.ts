import { NextResponse } from "next/server";
import { getDashboardMetrics } from "@/server/db/queries/jobs";
import { requireAuthorizedUser } from "@/server/lib/auth-guard";

export async function GET(): Promise<NextResponse> {
  const authResult = await requireAuthorizedUser();
  if (!authResult.ok) {
    return authResult.response;
  }

  try {
    const metrics = await getDashboardMetrics();
    return NextResponse.json({ metrics });
  } catch {
    return NextResponse.json(
      { error: "Failed to load dashboard metrics." },
      { status: 500 },
    );
  }
}
