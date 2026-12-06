import { createHash } from "crypto";
import { z } from "zod";
import type { TargetRolesConfig } from "@/server/db/schema";
import { withExponentialBackoff } from "@/server/lib/retry";
import { deriveCompanyDomain, normalizeUrl } from "@/server/services/ats/domain";
import { detectAtsFromUrl } from "@/server/services/ats/probe";

const tavilyResponseSchema = z.object({
  results: z.array(
    z.object({
      title: z.string(),
      url: z.string().url(),
      content: z.string().optional().default(""),
    }),
  ),
});

export interface DiscoveredWebJob {
  companyName: string;
  companyDomain: string;
  atsProvider: "greenhouse" | "lever" | "ashby" | "web_search";
  atsBoardToken: string | null;
  externalJobId: string;
  title: string;
  location: string;
  jobUrl: string;
  rawDescription: string;
}

function titleCase(value: string): string {
  return value
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function extractCompanyName(
  title: string,
  url: string,
  atsBoardToken: string | null,
): string {
  if (atsBoardToken) {
    return titleCase(atsBoardToken);
  }

  const atMatch = /\bat\s+([A-Z][A-Za-z0-9&.\-\s]{1,40})/.exec(title);
  if (atMatch?.[1]) {
    return atMatch[1].trim();
  }

  const domain = deriveCompanyDomain(title, url);
  const base = domain.split(".")[0] ?? "Unknown";
  return titleCase(base);
}

function buildSearchQueries(config: TargetRolesConfig): string[] {
  const roles =
    config.roles.length > 0
      ? config.roles.slice(0, 3)
      : ["Full-Stack Engineer", "Senior Frontend Engineer"];

  const locationClause = config.remoteOnly
    ? "remote"
    : config.locations.length > 0
      ? config.locations.slice(0, 2).join(" OR ")
      : "remote";

  return roles.map(
    (role) =>
      `"${role}" ${locationClause} (site:boards.greenhouse.io OR site:jobs.lever.co OR site:jobs.ashbyhq.com)`,
  );
}

export async function discoverJobsViaTavily(
  config: TargetRolesConfig,
): Promise<DiscoveredWebJob[]> {
  const apiKey = process.env.TAVILY_API_KEY;
  if (!apiKey) {
    return [];
  }

  const queries = buildSearchQueries(config);
  const discoveredByUrl = new Map<string, DiscoveredWebJob>();

  for (const query of queries) {
    const raw = await withExponentialBackoff(async () => {
      const response = await fetch("https://api.tavily.com/search", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          api_key: apiKey,
          query,
          search_depth: "basic",
          max_results: 10,
          include_answer: false,
        }),
        cache: "no-store",
      });

      if (!response.ok) {
        const error = new Error(
          `Tavily search failed with status ${response.status}`,
        ) as Error & { status?: number };
        error.status = response.status;
        throw error;
      }

      return (await response.json()) as unknown;
    });

    const parsed = tavilyResponseSchema.safeParse(raw);
    if (!parsed.success) {
      continue;
    }

    for (const item of parsed.data.results) {
      const normalizedUrl = normalizeUrl(item.url);
      if (!normalizedUrl || discoveredByUrl.has(normalizedUrl)) {
        continue;
      }

      const atsMatch = detectAtsFromUrl(normalizedUrl);
      const companyName = extractCompanyName(
        item.title,
        normalizedUrl,
        atsMatch?.atsBoardToken ?? null,
      );
      const companyDomain = deriveCompanyDomain(companyName, normalizedUrl);
      const externalJobId = createHash("sha256")
        .update(normalizedUrl)
        .digest("hex")
        .slice(0, 24);

      discoveredByUrl.set(normalizedUrl, {
        companyName,
        companyDomain,
        atsProvider: atsMatch?.atsProvider ?? "web_search",
        atsBoardToken: atsMatch?.atsBoardToken ?? null,
        externalJobId,
        title: item.title.trim(),
        location: config.remoteOnly
          ? "Remote"
          : (config.locations[0] ?? "Unspecified"),
        jobUrl: normalizedUrl,
        rawDescription: item.content.trim(),
      });
    }
  }

  return Array.from(discoveredByUrl.values());
}
