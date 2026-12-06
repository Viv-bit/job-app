import { NextResponse } from "next/server";
import { z } from "zod";
import { updateJobStatus } from "@/server/db/queries/jobs";
import { requireAuthorizedUser } from "@/server/lib/auth-guard";

const paramsSchema = z.object({
  id: z.string().uuid("Invalid job ID"),
});

const statusBodySchema = z.object({
  status: z.enum([
    "new",
    "shortlisted",
    "applied",
    "assessment",
    "interviewing",
    "rejected",
    "offer",
    "archived",
  ]),
});

export async function PATCH(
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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload." },
      { status: 400 },
    );
  }

  const parsedBody = statusBodySchema.safeParse(body);
  if (!parsedBody.success) {
    return NextResponse.json(
      {
        error: "Invalid status value.",
        details: parsedBody.error.flatten(),
      },
      { status: 400 },
    );
  }

  try {
    const updated = await updateJobStatus(
      parsedParams.data.id,
      parsedBody.data.status,
    );

    if (!updated) {
      return NextResponse.json({ error: "Job not found." }, { status: 404 });
    }

    return NextResponse.json({ job: updated });
  } catch {
    return NextResponse.json(
      { error: "Failed to update job status." },
      { status: 500 },
    );
  }
}
