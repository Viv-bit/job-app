import { NextResponse } from "next/server";
import { listTrackedApplications } from "@/server/db/queries/jobs";
import { requireAuthorizedUser } from "@/server/lib/auth-guard";

export async function GET(): Promise<NextResponse> {
  const authResult = await requireAuthorizedUser();
  if (!authResult.ok) {
    return authResult.response;
  }

  try {
    const applications = await listTrackedApplications();
    return NextResponse.json({ applications });
  } catch {
    return NextResponse.json(
      { error: "Failed to load tracked applications." },
      { status: 500 },
    );
  }
}
