import { NextResponse } from "next/server";
import { z } from "zod";
import {
  getOrCreateUserProfile,
  upsertUserProfile,
} from "@/server/db/queries/profile";
import { requireAuthorizedUser } from "@/server/lib/auth-guard";

const updateProfileSchema = z.object({
  masterCvMarkdown: z.string().max(100_000),
  targetRolesJson: z.object({
    roles: z.array(z.string().trim().min(1)).max(20),
    locations: z.array(z.string().trim().min(1)).max(20),
    remoteOnly: z.boolean(),
  }),
});

export async function GET(): Promise<NextResponse> {
  const authResult = await requireAuthorizedUser();
  if (!authResult.ok) {
    return authResult.response;
  }

  try {
    const profile = await getOrCreateUserProfile(authResult.email);
    return NextResponse.json({ profile });
  } catch {
    return NextResponse.json(
      { error: "Failed to load user profile." },
      { status: 500 },
    );
  }
}

export async function PUT(request: Request): Promise<NextResponse> {
  const authResult = await requireAuthorizedUser();
  if (!authResult.ok) {
    return authResult.response;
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

  const parsed = updateProfileSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Validation failed.",
        details: parsed.error.flatten(),
      },
      { status: 400 },
    );
  }

  try {
    const profile = await upsertUserProfile({
      email: authResult.email,
      masterCvMarkdown: parsed.data.masterCvMarkdown,
      targetRolesJson: parsed.data.targetRolesJson,
    });
    return NextResponse.json({ profile });
  } catch {
    return NextResponse.json(
      { error: "Failed to save user profile." },
      { status: 500 },
    );
  }
}
