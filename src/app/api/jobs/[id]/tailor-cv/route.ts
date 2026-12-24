import { NextResponse } from "next/server";
import { z } from "zod";
import {
  getCachedCvEvaluation,
  getJobWithCompanyById,
} from "@/server/db/queries/jobs";
import { getOrCreateUserProfile } from "@/server/db/queries/profile";
import { requireAuthorizedUser } from "@/server/lib/auth-guard";
import { hashMasterCv } from "@/server/services/ai/cv-evaluator";
import { generateTailoredLatexCv } from "@/server/services/ai/cv-tailor";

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
    const [jobRecord, profile] = await Promise.all([
      getJobWithCompanyById(parsedParams.data.id),
      getOrCreateUserProfile(authResult.email),
    ]);

    if (!jobRecord) {
      return NextResponse.json({ error: "Job not found." }, { status: 404 });
    }

    if (!profile.masterCvMarkdown.trim()) {
      return NextResponse.json(
        {
          error:
            "Master CV is empty. Add your Master CV in Settings before tailoring.",
        },
        { status: 400 },
      );
    }

    const cvHash = hashMasterCv(profile.masterCvMarkdown);
    const cachedEval = await getCachedCvEvaluation(jobRecord.job.id, cvHash);

    const result = await generateTailoredLatexCv({
      companyName: jobRecord.companyName,
      jobTitle: jobRecord.job.title,
      jobDescription:
        jobRecord.job.translatedDescription ?? jobRecord.job.rawDescription,
      masterCvMarkdown: profile.masterCvMarkdown,
      missingKeywords: cachedEval?.missingKeywordsJson ?? [],
      suggestedEdits: cachedEval?.suggestedEditsJson ?? [],
    });

    return NextResponse.json(result);
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to generate tailored LaTeX CV.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
