import { eq } from "drizzle-orm";
import { getDb } from "@/server/db";
import {
  userProfile,
  type NewJob,
  type TargetRolesConfig,
} from "@/server/db/schema";
import {
  listScrapeableCompanies,
  markCompanyScraped,
  upsertCompany,
} from "@/server/db/queries/companies";
import { insertJobsIdempotent } from "@/server/db/queries/jobs";
import { getAllowedUserEmail } from "@/server/lib/env";
import { scrapeCompanyJobs } from "@/server/services/ats/scrapers";
import { discoverJobsViaTavily } from "@/server/services/search/tavily";

export interface ScrapeSummary {
  companiesPolled: number;
  atsJobsInserted: number;
  webJobsInserted: number;
  errors: Array<{ company: string; message: string }>;
}

async function getTargetRolesConfig(): Promise<TargetRolesConfig> {
  const defaultConfig: TargetRolesConfig = {
    roles: ["Senior Frontend Engineer", "Full-Stack Engineer"],
    locations: ["Remote"],
    remoteOnly: true,
  };

  try {
    const email = getAllowedUserEmail();
    const db = getDb();
    const [profile] = await db
      .select({ targetRolesJson: userProfile.targetRolesJson })
      .from(userProfile)
      .where(eq(userProfile.email, email))
      .limit(1);

    if (profile?.targetRolesJson) {
      return profile.targetRolesJson;
    }
  } catch {
    // Fall back to defaults if profile has not been created yet
  }

  return defaultConfig;
}

export async function runFullJobScrape(): Promise<ScrapeSummary> {
  const trackedCompanies = await listScrapeableCompanies();
  let companiesPolled = 0;
  let atsJobsInserted = 0;
  let webJobsInserted = 0;
  const errors: Array<{ company: string; message: string }> = [];

  for (const company of trackedCompanies) {
    if (
      company.atsProvider !== "greenhouse" &&
      company.atsProvider !== "lever" &&
      company.atsProvider !== "ashby"
    ) {
      continue;
    }

    companiesPolled += 1;
    try {
      const scraped = await scrapeCompanyJobs(company);
      const jobRows: NewJob[] = scraped.map((job) => ({
        companyId: company.id,
        externalJobId: job.externalJobId,
        title: job.title,
        location: job.location,
        jobUrl: job.jobUrl,
        rawDescription: job.rawDescription,
        status: "new",
      }));

      atsJobsInserted += await insertJobsIdempotent(jobRows);
      await markCompanyScraped(company.id);
    } catch (error) {
      errors.push({
        company: company.name,
        message: error instanceof Error ? error.message : "Unknown scrape error",
      });
    }
  }

  try {
    const targetConfig = await getTargetRolesConfig();
    const discovered = await discoverJobsViaTavily(targetConfig);

    for (const item of discovered) {
      const company = await upsertCompany({
        name: item.companyName,
        domain: item.companyDomain,
        careersUrl: null,
        atsProvider: item.atsProvider,
        atsBoardToken: item.atsBoardToken,
        source: "ai_discovered",
      });

      const inserted = await insertJobsIdempotent([
        {
          companyId: company.id,
          externalJobId: item.externalJobId,
          title: item.title,
          location: item.location,
          jobUrl: item.jobUrl,
          rawDescription: item.rawDescription,
          status: "new",
        },
      ]);
      webJobsInserted += inserted;
    }
  } catch (error) {
    errors.push({
      company: "tavily_web_search",
      message: error instanceof Error ? error.message : "Web discovery failed",
    });
  }

  return {
    companiesPolled,
    atsJobsInserted,
    webJobsInserted,
    errors,
  };
}
