import { eq } from "drizzle-orm";
import { getDb } from "@/server/db";
import {
  userProfile,
  type TargetRolesConfig,
  type UserProfile,
} from "@/server/db/schema";

export interface PublicUserProfile {
  id: string;
  email: string;
  masterCvMarkdown: string;
  targetRolesJson: TargetRolesConfig;
  gmailConnected: boolean;
  updatedAt: Date;
}

const DEFAULT_TARGET_ROLES: TargetRolesConfig = {
  roles: ["Senior Frontend Engineer", "Full-Stack Engineer"],
  locations: ["Remote"],
  remoteOnly: true,
};

function toPublicProfile(row: UserProfile): PublicUserProfile {
  return {
    id: row.id,
    email: row.email,
    masterCvMarkdown: row.masterCvMarkdown,
    targetRolesJson: row.targetRolesJson,
    gmailConnected: Boolean(row.gmailRefreshTokenEncrypted),
    updatedAt: row.updatedAt,
  };
}

export async function getOrCreateUserProfile(
  email: string,
): Promise<PublicUserProfile> {
  const normalizedEmail = email.trim().toLowerCase();
  const db = getDb();

  const [existing] = await db
    .select()
    .from(userProfile)
    .where(eq(userProfile.email, normalizedEmail))
    .limit(1);

  if (existing) {
    return toPublicProfile(existing);
  }

  const [created] = await db
    .insert(userProfile)
    .values({
      email: normalizedEmail,
      masterCvMarkdown: "",
      targetRolesJson: DEFAULT_TARGET_ROLES,
    })
    .onConflictDoNothing()
    .returning();

  if (created) {
    return toPublicProfile(created);
  }

  const [refetched] = await db
    .select()
    .from(userProfile)
    .where(eq(userProfile.email, normalizedEmail))
    .limit(1);

  if (!refetched) {
    throw new Error("Failed to load or initialize user profile.");
  }

  return toPublicProfile(refetched);
}

export async function upsertUserProfile(params: {
  email: string;
  masterCvMarkdown: string;
  targetRolesJson: TargetRolesConfig;
}): Promise<PublicUserProfile> {
  const normalizedEmail = params.email.trim().toLowerCase();
  const db = getDb();

  const [saved] = await db
    .insert(userProfile)
    .values({
      email: normalizedEmail,
      masterCvMarkdown: params.masterCvMarkdown,
      targetRolesJson: params.targetRolesJson,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: userProfile.email,
      set: {
        masterCvMarkdown: params.masterCvMarkdown,
        targetRolesJson: params.targetRolesJson,
        updatedAt: new Date(),
      },
    })
    .returning();

  if (!saved) {
    throw new Error("Failed to update user profile.");
  }

  return toPublicProfile(saved);
}
