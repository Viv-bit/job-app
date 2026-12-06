import { NextResponse } from "next/server";
import { z } from "zod";
import {
  listJobsWithEvaluation,
  type JobFeedFilter,
} from "@/server/db/queries/jobs";
import { requireAuthorizedUser } from "@/server/lib/auth-guard";

const jobsQuerySchema = z.object({
  filter: z.enum(["all", "high_fit", "new", "shortlisted"]).default("all"),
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
    const result = await listJobsWithEvaluation({
      filter: parsed.data.filter as JobFeedFilter,
      search: parsed.data.search,
      limit: parsed.data.limit,
      offset: parsed.data.offset,
    });

    return NextResponse.json(result);
  } catch {
    return NextResponse.json(
      { error: "Failed to load jobs." },
      { status: 500 },
    );
  }
}
