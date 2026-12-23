import { NextResponse } from "next/server";
import { z } from "zod";
import { getJobWithCompanyById } from "@/server/db/queries/jobs";
import { getOrCreateUserProfile } from "@/server/db/queries/profile";
import { requireAuthorizedUser } from "@/server/lib/auth-guard";
import { evaluateCvAgainstJob } from "@/server/services/ai/cv-evaluator";

const paramsSchema = z.object({
  id: z.string().uuid("Invalid job ID"),
});

const evaluateBodySchema = z
  .object({
    forceRefresh: z.boolean().optional().default(false),
  })
  .optional()
  .default({ forceRefresh: false });

export async function POST(
  request: Request,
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

  let rawBody: unknown = undefined;
  try {
    const text = await request.text();
    if (text.trim()) {
      rawBody = JSON.parse(text);
    }
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload." },
      { status: 400 },
    );
  }

  const parsedBody = evaluateBodySchema.safeParse(rawBody);
  if (!parsedBody.success) {
    return NextResponse.json(
      { error: "Invalid request options." },
      { status: 400 },
    );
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
            "Master CV is empty. Add your Master CV in Settings before running an evaluation.",
        },
        { status: 400 },
      );
    }

    const result = await evaluateCvAgainstJob({
      jobId: jobRecord.job.id,
      companyName: jobRecord.companyName,
      jobTitle: jobRecord.job.title,
      jobDescription:
        jobRecord.job.translatedDescription ?? jobRecord.job.rawDescription,
      masterCvMarkdown: profile.masterCvMarkdown,
      forceRefresh: parsedBody.data.forceRefresh,
    });

    return NextResponse.json(result);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to evaluate CV fit.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
