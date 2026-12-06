import { getDb } from "@/server/db";
import { jobs, type NewJob } from "@/server/db/schema";

export async function insertJobsIdempotent(
  records: NewJob[],
): Promise<number> {
  if (records.length === 0) {
    return 0;
  }

  const db = getDb();
  const inserted = await db
    .insert(jobs)
    .values(records)
    .onConflictDoNothing()
    .returning({ id: jobs.id });

  return inserted.length;
}
