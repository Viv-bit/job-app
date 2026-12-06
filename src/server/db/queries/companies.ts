import { desc, eq, sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import {
  companies,
  jobs,
  type Company,
  type NewCompany,
} from "@/server/db/schema";

export interface CompanyWithRoleCount extends Company {
  activeRoleCount: number;
}

export async function listCompaniesWithCounts(): Promise<
  CompanyWithRoleCount[]
> {
  const db = getDb();

  const rows = await db
    .select({
      company: companies,
      activeRoleCount: sql<number>`coalesce(count(${jobs.id}) filter (where ${jobs.status} != 'archived'), 0)::int`,
    })
    .from(companies)
    .leftJoin(jobs, eq(jobs.companyId, companies.id))
    .groupBy(companies.id)
    .orderBy(desc(companies.createdAt));

  return rows.map((row) => ({
    ...row.company,
    activeRoleCount: row.activeRoleCount,
  }));
}

export async function listScrapeableCompanies(): Promise<Company[]> {
  const db = getDb();
  return db
    .select()
    .from(companies)
    .orderBy(desc(companies.createdAt));
}

export async function upsertCompany(input: NewCompany): Promise<Company> {
  const db = getDb();

  const [record] = await db
    .insert(companies)
    .values(input)
    .onConflictDoUpdate({
      target: companies.domain,
      set: {
        name: sql`coalesce(excluded.name, ${companies.name})`,
        careersUrl: sql`coalesce(excluded.careers_url, ${companies.careersUrl})`,
        atsProvider: sql`case when ${companies.atsProvider} = 'unknown' then excluded.ats_provider else ${companies.atsProvider} end`,
        atsBoardToken: sql`coalesce(${companies.atsBoardToken}, excluded.ats_board_token)`,
      },
    })
    .returning();

  if (!record) {
    throw new Error(`Failed to upsert company for domain ${input.domain}`);
  }

  return record;
}

export async function markCompanyScraped(companyId: string): Promise<void> {
  const db = getDb();
  await db
    .update(companies)
    .set({ lastScrapedAt: new Date() })
    .where(eq(companies.id, companyId));
}
