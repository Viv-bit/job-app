import { slugifyCompanyName, slugifyHyphenated } from "./domain";

export type DetectedAtsProvider =
  | "greenhouse"
  | "lever"
  | "ashby"
  | "web_search"
  | "unknown";

export interface AtsProbeResult {
  atsProvider: DetectedAtsProvider;
  atsBoardToken: string | null;
  careersUrl: string | null;
}

const PROBE_TIMEOUT_MS = 4500;

export function detectAtsFromUrl(
  rawUrl: string | null,
): { atsProvider: "greenhouse" | "lever" | "ashby"; atsBoardToken: string } | null {
  if (!rawUrl) {
    return null;
  }

  try {
    const url = new URL(rawUrl);
    const host = url.hostname.toLowerCase();
    const segments = url.pathname.split("/").filter(Boolean);

    if (
      host === "boards.greenhouse.io" ||
      host === "job-boards.greenhouse.io"
    ) {
      const token = segments[0];
      if (token && token !== "embed") {
        return { atsProvider: "greenhouse", atsBoardToken: token.toLowerCase() };
      }
      const forParam = url.searchParams.get("for");
      if (forParam) {
        return { atsProvider: "greenhouse", atsBoardToken: forParam.toLowerCase() };
      }
    }

    if (host === "boards-api.greenhouse.io" && segments[1] === "boards") {
      const token = segments[2];
      if (token) {
        return { atsProvider: "greenhouse", atsBoardToken: token.toLowerCase() };
      }
    }

    if (host === "jobs.lever.co") {
      const token = segments[0];
      if (token) {
        return { atsProvider: "lever", atsBoardToken: token.toLowerCase() };
      }
    }

    if (host === "api.lever.co" && segments[1] === "postings") {
      const token = segments[2];
      if (token) {
        return { atsProvider: "lever", atsBoardToken: token.toLowerCase() };
      }
    }

    if (host === "jobs.ashbyhq.com") {
      const token = segments[0];
      if (token) {
        return { atsProvider: "ashby", atsBoardToken: token };
      }
    }

    if (host === "api.ashbyhq.com" && segments[1] === "job-board") {
      const token = segments[2];
      if (token) {
        return { atsProvider: "ashby", atsBoardToken: token };
      }
    }

    return null;
  } catch {
    return null;
  }
}

async function fetchJsonWithTimeout(url: string): Promise<unknown | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal,
      cache: "no-store",
    });

    if (!response.ok) {
      return null;
    }

    return (await response.json()) as unknown;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

async function probeGreenhouse(slug: string): Promise<boolean> {
  const data = await fetchJsonWithTimeout(
    `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/jobs`,
  );
  return (
    typeof data === "object" &&
    data !== null &&
    "jobs" in data &&
    Array.isArray((data as { jobs: unknown }).jobs)
  );
}

async function probeLever(slug: string): Promise<boolean> {
  const data = await fetchJsonWithTimeout(
    `https://api.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json`,
  );
  return Array.isArray(data);
}

async function probeAshby(slug: string): Promise<boolean> {
  const data = await fetchJsonWithTimeout(
    `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}`,
  );
  return (
    typeof data === "object" &&
    data !== null &&
    "jobs" in data &&
    Array.isArray((data as { jobs: unknown }).jobs)
  );
}

function buildSlugCandidates(name: string, domain: string): string[] {
  const domainRoot = domain.split(".")[0]?.toLowerCase() ?? "";
  const compact = slugifyCompanyName(name);
  const hyphenated = slugifyHyphenated(name);

  const unique = new Set<string>();
  for (const candidate of [domainRoot, compact, hyphenated]) {
    if (candidate && candidate.length >= 2) {
      unique.add(candidate);
    }
  }
  return Array.from(unique);
}

export async function probeCompanyAts(params: {
  name: string;
  domain: string;
  careersUrl: string | null;
}): Promise<AtsProbeResult> {
  const directMatch = detectAtsFromUrl(params.careersUrl);
  if (directMatch) {
    return {
      atsProvider: directMatch.atsProvider,
      atsBoardToken: directMatch.atsBoardToken,
      careersUrl: params.careersUrl,
    };
  }

  const candidates = buildSlugCandidates(params.name, params.domain);

  for (const slug of candidates) {
    const [isGreenhouse, isLever, isAshby] = await Promise.all([
      probeGreenhouse(slug),
      probeLever(slug),
      probeAshby(slug),
    ]);

    if (isGreenhouse) {
      return {
        atsProvider: "greenhouse",
        atsBoardToken: slug,
        careersUrl: params.careersUrl ?? `https://boards.greenhouse.io/${slug}`,
      };
    }

    if (isLever) {
      return {
        atsProvider: "lever",
        atsBoardToken: slug,
        careersUrl: params.careersUrl ?? `https://jobs.lever.co/${slug}`,
      };
    }

    if (isAshby) {
      return {
        atsProvider: "ashby",
        atsBoardToken: slug,
        careersUrl: params.careersUrl ?? `https://jobs.ashbyhq.com/${slug}`,
      };
    }
  }

  return {
    atsProvider: "unknown",
    atsBoardToken: null,
    careersUrl: params.careersUrl,
  };
}
