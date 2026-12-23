import { NextResponse } from "next/server";
import { listTrackedApplications } from "@/server/db/queries/jobs";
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
    const applications = await listTrackedApplications(cvHash);
    return NextResponse.json({ applications });
  } catch {
    return NextResponse.json(
      { error: "Failed to load tracked applications." },
      { status: 500 },
    );
  }
}
