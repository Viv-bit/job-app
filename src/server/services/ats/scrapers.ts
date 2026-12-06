import { z } from "zod";
import { withExponentialBackoff } from "@/server/lib/retry";
import { normalizeUrl } from "./domain";
import type { Company } from "@/server/db/schema";

export interface ScrapedJob {
  externalJobId: string;
  title: string;
  location: string;
  jobUrl: string;
  rawDescription: string;
}

const FETCH_TIMEOUT_MS = 10_000;

function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<\/(p|div|li|h1|h2|h3|h4|br|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function fetchJsonWithRetry(url: string): Promise<unknown> {
  return withExponentialBackoff(async () => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    try {
      const response = await fetch(url, {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: controller.signal,
        cache: "no-store",
      });

      if (!response.ok) {
        const error = new Error(
          `ATS fetch failed with status ${response.status} for ${url}`,
        ) as Error & { status?: number };
        error.status = response.status;
        throw error;
      }

      return (await response.json()) as unknown;
    } finally {
      clearTimeout(timeout);
    }
  });
}

const greenhouseResponseSchema = z.object({
  jobs: z.array(
    z.object({
      id: z.union([z.number(), z.string()]),
      title: z.string(),
      absolute_url: z.string().url(),
      location: z
        .object({
          name: z.string().optional().nullable(),
        })
        .optional()
        .nullable(),
      content: z.string().optional().nullable(),
    }),
  ),
});

export async function scrapeGreenhouse(
  boardToken: string,
): Promise<ScrapedJob[]> {
  const raw = await fetchJsonWithRetry(
    `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(boardToken)}/jobs?content=true`,
  );
  const parsed = greenhouseResponseSchema.parse(raw);

  return parsed.jobs
    .map((job): ScrapedJob | null => {
      const jobUrl = normalizeUrl(job.absolute_url);
      if (!jobUrl) return null;

      return {
        externalJobId: String(job.id),
        title: job.title.trim(),
        location: job.location?.name?.trim() ?? "Unspecified",
        jobUrl,
        rawDescription: job.content ? stripHtml(job.content) : "",
      };
    })
    .filter((job): job is ScrapedJob => job !== null);
}

const leverResponseSchema = z.array(
  z.object({
    id: z.string(),
    text: z.string(),
    hostedUrl: z.string().url(),
    categories: z
      .object({
        location: z.string().optional().nullable(),
      })
      .optional()
      .nullable(),
    descriptionPlain: z.string().optional().nullable(),
    description: z.string().optional().nullable(),
    lists: z
      .array(
        z.object({
          text: z.string().optional(),
          content: z.string().optional(),
        }),
      )
      .optional(),
  }),
);

export async function scrapeLever(boardToken: string): Promise<ScrapedJob[]> {
  const raw = await fetchJsonWithRetry(
    `https://api.lever.co/v0/postings/${encodeURIComponent(boardToken)}?mode=json`,
  );
  const parsed = leverResponseSchema.parse(raw);

  return parsed
    .map((job): ScrapedJob | null => {
      const jobUrl = normalizeUrl(job.hostedUrl);
      if (!jobUrl) return null;

      const listSections = (job.lists ?? [])
        .map((section) => {
          const heading = section.text ? `${section.text}\n` : "";
          const body = section.content ? stripHtml(section.content) : "";
          return `${heading}${body}`.trim();
        })
        .filter(Boolean)
        .join("\n\n");

      const baseDescription =
        job.descriptionPlain?.trim() ||
        (job.description ? stripHtml(job.description) : "");

      const rawDescription = [baseDescription, listSections]
        .filter(Boolean)
        .join("\n\n");

      return {
        externalJobId: job.id,
        title: job.text.trim(),
        location: job.categories?.location?.trim() ?? "Unspecified",
        jobUrl,
        rawDescription,
      };
    })
    .filter((job): job is ScrapedJob => job !== null);
}

const ashbyResponseSchema = z.object({
  jobs: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      jobUrl: z.string().url(),
      location: z.string().optional().nullable(),
      isRemote: z.boolean().optional().nullable(),
      descriptionPlain: z.string().optional().nullable(),
      descriptionHtml: z.string().optional().nullable(),
    }),
  ),
});

export async function scrapeAshby(boardToken: string): Promise<ScrapedJob[]> {
  const raw = await fetchJsonWithRetry(
    `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(boardToken)}`,
  );
  const parsed = ashbyResponseSchema.parse(raw);

  return parsed.jobs
    .map((job): ScrapedJob | null => {
      const jobUrl = normalizeUrl(job.jobUrl);
      if (!jobUrl) return null;

      const location =
        job.location?.trim() || (job.isRemote ? "Remote" : "Unspecified");
      const rawDescription =
        job.descriptionPlain?.trim() ||
        (job.descriptionHtml ? stripHtml(job.descriptionHtml) : "");

      return {
        externalJobId: job.id,
        title: job.title.trim(),
        location,
        jobUrl,
        rawDescription,
      };
    })
    .filter((job): job is ScrapedJob => job !== null);
}

export async function scrapeCompanyJobs(company: Company): Promise<ScrapedJob[]> {
  if (!company.atsBoardToken) {
    return [];
  }

  switch (company.atsProvider) {
    case "greenhouse":
      return scrapeGreenhouse(company.atsBoardToken);
    case "lever":
      return scrapeLever(company.atsBoardToken);
    case "ashby":
      return scrapeAshby(company.atsBoardToken);
    default:
      return [];
  }
}
