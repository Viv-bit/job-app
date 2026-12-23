import { NextResponse } from "next/server";
import { getDashboardMetrics } from "@/server/db/queries/jobs";
import { getOrCreateUserProfile } from "@/server/db/queries/profile";
import { requireAuthorizedUser } from "@/server/lib/auth-guard";
import { hashMasterCv } from "@/server/services/ai/cv-evaluator";

export async function GET(): Promise<NextResponse> {
  const authResult = await requireAuthorizedUser();
  if (!authResult.ok) {
    return authResult.response;
  }

  try {
    const profile = await getOrCreateUserProfile(authResult.email);
    const cvHash = profile.masterCvMarkdown.trim()
      ? hashMasterCv(profile.masterCvMarkdown)
      : null;
    const metrics = await getDashboardMetrics(cvHash);
    return NextResponse.json({ metrics });
  } catch {
    return NextResponse.json(
      { error: "Failed to load dashboard metrics." },
      { status: 500 },
    );
  }
}
