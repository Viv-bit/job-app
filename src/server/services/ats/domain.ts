export interface ParsedCompanyInput {
  name: string;
  careersUrl: string | null;
  domain: string;
}

const KNOWN_ATS_HOSTS = new Set([
  "boards.greenhouse.io",
  "job-boards.greenhouse.io",
  "boards-api.greenhouse.io",
  "jobs.lever.co",
  "api.lever.co",
  "jobs.ashbyhq.com",
  "api.ashbyhq.com",
  "apply.workable.com",
  "jobs.smartrecruiters.com",
  "linkedin.com",
  "www.linkedin.com",
]);

const MULTI_PART_TLDS = new Set([
  "co.uk",
  "org.uk",
  "ac.uk",
  "com.au",
  "com.br",
  "co.jp",
  "co.nz",
  "co.in",
  "com.sg",
  "com.mx",
]);

export function slugifyCompanyName(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "")
    .trim();
}

export function slugifyHyphenated(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function normalizeUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }

  const withProtocol = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  try {
    const url = new URL(withProtocol);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return null;
    }

    url.hash = "";
    const trackingParams = [
      "utm_source",
      "utm_medium",
      "utm_campaign",
      "utm_term",
      "utm_content",
      "ref",
      "gh_src",
    ];
    for (const param of trackingParams) {
      url.searchParams.delete(param);
    }

    const normalized = url.toString();
    return normalized.endsWith("/") && url.pathname !== "/"
      ? normalized.slice(0, -1)
      : normalized;
  } catch {
    return null;
  }
}

export function extractRootDomainFromUrl(rawUrl: string): string | null {
  const normalized = normalizeUrl(rawUrl);
  if (!normalized) {
    return null;
  }

  try {
    const hostname = new URL(normalized).hostname.toLowerCase();
    if (KNOWN_ATS_HOSTS.has(hostname)) {
      return null;
    }

    const parts = hostname.split(".").filter(Boolean);
    if (parts.length < 2) {
      return null;
    }

    const lastTwo = parts.slice(-2).join(".");
    if (MULTI_PART_TLDS.has(lastTwo) && parts.length >= 3) {
      return parts.slice(-3).join(".");
    }

    return lastTwo;
  } catch {
    return null;
  }
}

export function deriveCompanyDomain(
  name: string,
  careersUrl: string | null,
): string {
  if (careersUrl) {
    const extracted = extractRootDomainFromUrl(careersUrl);
    if (extracted) {
      return extracted;
    }
  }

  const cleanName = name.trim().toLowerCase();
  if (/^[a-z0-9-]+(\.[a-z]{2,})+$/.test(cleanName)) {
    return cleanName.replace(/^www\./, "");
  }

  const slug = slugifyCompanyName(name) || "unknown-company";
  return `${slug}.com`;
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }
  result.push(current.trim());
  return result;
}

export function parseCompanyListText(rawText: string): ParsedCompanyInput[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const byDomain = new Map<string, ParsedCompanyInput>();

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line) continue;

    const parts = line.includes(",")
      ? parseCsvLine(line)
      : line.includes("\t")
        ? line.split("\t").map((part) => part.trim())
        : line.includes("|")
          ? line.split("|").map((part) => part.trim())
          : [line];

    const firstCol = (parts[0] ?? "").trim();
    const secondCol = (parts[1] ?? "").trim();

    if (
      i === 0 &&
      /^(company|company[_\s]?name|name)$/i.test(firstCol) &&
      (!secondCol || /^(careers?[_\s]?url|url|website|domain)$/i.test(secondCol))
    ) {
      continue;
    }

    if (!firstCol) continue;

    let name = firstCol;
    let rawUrl: string | null = secondCol || null;

    if (!rawUrl && /^https?:\/\//i.test(firstCol)) {
      rawUrl = firstCol;
      const root = extractRootDomainFromUrl(firstCol);
      name = root ? root.split(".")[0] ?? firstCol : firstCol;
    }

    const careersUrl = rawUrl ? normalizeUrl(rawUrl) : null;
    const domain = deriveCompanyDomain(name, careersUrl);

    if (!byDomain.has(domain)) {
      byDomain.set(domain, {
        name,
        careersUrl,
        domain,
      });
    }
  }

  return Array.from(byDomain.values());
}
