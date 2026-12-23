import { NextResponse } from "next/server";
import { z } from "zod";
import { getJobWithCompanyById } from "@/server/db/queries/jobs";
import { requireAuthorizedUser } from "@/server/lib/auth-guard";
import { translateJobDescriptionIfNeeded } from "@/server/services/ai/job-translator";

const paramsSchema = z.object({
  id: z.string().uuid("Invalid job ID"),
});

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const authResult = await requireAuthorizedUser();
  if (!authResult.ok) {
    return authResult.response;
  }

  const rawParams = await context.params;
  const parsedParams = paramsSchema.safeParse(rawParams);
  if (!parsedParams.success) {
    return NextResponse.json({ error: "Invalid job ID." }, { status: 400 });
  }

  try {
    const jobRecord = await getJobWithCompanyById(parsedParams.data.id);
    if (!jobRecord) {
      return NextResponse.json({ error: "Job not found." }, { status: 404 });
    }

    const result = await translateJobDescriptionIfNeeded({
      jobId: jobRecord.job.id,
      title: jobRecord.job.title,
      rawDescription: jobRecord.job.rawDescription,
      existingOriginalLanguage: jobRecord.job.originalLanguage,
      existingTranslatedDescription: jobRecord.job.translatedDescription,
    });

    return NextResponse.json(result);
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to translate job description.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
