import { eq, inArray } from "drizzle-orm";
import { getDb } from "@/server/db";
import {
  companies,
  emailEvents,
  jobs,
  userProfile,
  type NewEmailEvent,
} from "@/server/db/schema";

export interface ActiveTrackedJobForEmail {
  jobId: string;
  jobTitle: string;
  status: "applied" | "assessment" | "interviewing";
  appliedAt: Date | null;
  companyId: string;
  companyName: string;
  companyDomain: string;
}

export async function saveEncryptedGmailRefreshToken(
  email: string,
  encryptedToken: string,
): Promise<void> {
  const normalizedEmail = email.trim().toLowerCase();
  const db = getDb();

  await db
    .insert(userProfile)
    .values({
      email: normalizedEmail,
      gmailRefreshTokenEncrypted: encryptedToken,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: userProfile.email,
      set: {
        gmailRefreshTokenEncrypted: encryptedToken,
        updatedAt: new Date(),
      },
    });
}

export async function getEncryptedGmailRefreshToken(
  email: string,
): Promise<string | null> {
  const normalizedEmail = email.trim().toLowerCase();
  const db = getDb();

  const [row] = await db
    .select({
      gmailRefreshTokenEncrypted: userProfile.gmailRefreshTokenEncrypted,
    })
    .from(userProfile)
    .where(eq(userProfile.email, normalizedEmail))
    .limit(1);

  return row?.gmailRefreshTokenEncrypted ?? null;
}

export async function listActiveJobsForEmailSync(): Promise<
  ActiveTrackedJobForEmail[]
> {
  const db = getDb();
  const rows = await db
    .select({
      jobId: jobs.id,
      jobTitle: jobs.title,
      status: jobs.status,
      appliedAt: jobs.appliedAt,
      companyId: companies.id,
      companyName: companies.name,
      companyDomain: companies.domain,
    })
    .from(jobs)
    .innerJoin(companies, eq(jobs.companyId, companies.id))
    .where(inArray(jobs.status, ["applied", "assessment", "interviewing"]));

  return rows.filter(
    (row): row is ActiveTrackedJobForEmail =>
      row.status === "applied" ||
      row.status === "assessment" ||
      row.status === "interviewing",
  );
}

export async function getExistingGmailMessageIds(
  messageIds: string[],
): Promise<Set<string>> {
  if (messageIds.length === 0) {
    return new Set();
  }

  const db = getDb();
  const rows = await db
    .select({ gmailMessageId: emailEvents.gmailMessageId })
    .from(emailEvents)
    .where(inArray(emailEvents.gmailMessageId, messageIds));

  return new Set(rows.map((row) => row.gmailMessageId));
}

export async function insertEmailEventIdempotent(
  record: NewEmailEvent,
): Promise<boolean> {
  const db = getDb();
  const inserted = await db
    .insert(emailEvents)
    .values(record)
    .onConflictDoNothing({ target: emailEvents.gmailMessageId })
    .returning({ id: emailEvents.id });

  return inserted.length > 0;
}
