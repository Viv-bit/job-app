import { NextResponse } from "next/server";
import { z } from "zod";
import {
  listJobsWithEvaluation,
  type JobFeedFilter,
} from "@/server/db/queries/jobs";
import { getOrCreateUserProfile } from "@/server/db/queries/profile";
import { requireAuthorizedUser } from "@/server/lib/auth-guard";
import { hashMasterCv } from "@/server/services/ai/cv-evaluator";
import { buildCvMatchProfile } from "@/server/services/jobs/cv-matcher";

const jobsQuerySchema = z.object({
  filter: z
    .enum(["cv_match", "all", "high_fit", "new", "shortlisted"])
    .default("cv_match"),
  search: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export async function GET(request: Request): Promise<NextResponse> {
  const authResult = await requireAuthorizedUser();
  if (!authResult.ok) {
    return authResult.response;
  }

  const { searchParams } = new URL(request.url);
  const parsed = jobsQuerySchema.safeParse({
    filter: searchParams.get("filter") ?? undefined,
    search: searchParams.get("search") ?? undefined,
    limit: searchParams.get("limit") ?? undefined,
    offset: searchParams.get("offset") ?? undefined,
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid query parameters.", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  try {
    const profile = await getOrCreateUserProfile(authResult.email);
    const cvProfile = buildCvMatchProfile(
      profile.masterCvMarkdown,
      profile.targetRolesJson,
    );
    const cvHash = profile.masterCvMarkdown.trim()
      ? hashMasterCv(profile.masterCvMarkdown)
      : null;

    const result = await listJobsWithEvaluation({
      filter: parsed.data.filter as JobFeedFilter,
      search: parsed.data.search,
      limit: parsed.data.limit,
      offset: parsed.data.offset,
      cvProfile,
      cvHash,
    });

    return NextResponse.json(result);
  } catch {
    return NextResponse.json(
      { error: "Failed to load jobs." },
      { status: 500 },
    );
  }
}
