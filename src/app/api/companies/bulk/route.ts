import { NextResponse } from "next/server";
import { z } from "zod";
import { upsertCompany } from "@/server/db/queries/companies";
import type { Company } from "@/server/db/schema";
import { requireAuthorizedUser } from "@/server/lib/auth-guard";
import {
  deriveCompanyDomain,
  normalizeUrl,
  parseCompanyListText,
  type ParsedCompanyInput,
} from "@/server/services/ats/domain";
import { probeCompanyAts } from "@/server/services/ats/probe";

const bulkCompanyRequestSchema = z.union([
  z.object({
    rawText: z.string().min(1, "Provide at least one company"),
  }),
  z.object({
    companies: z
      .array(
        z.object({
          name: z.string().min(1),
          careersUrl: z.string().optional().nullable(),
        }),
      )
      .min(1, "Provide at least one company")
      .max(200),
  }),
]);

async function processInBatches<T, R>(
  items: T[],
  batchSize: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += batchSize) {
    const batch = items.slice(i, i + batchSize);
    const batchResults = await Promise.all(batch.map(worker));
    results.push(...batchResults);
  }
  return results;
}

export async function POST(request: Request): Promise<NextResponse> {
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

  const parsedBody = bulkCompanyRequestSchema.safeParse(body);
  if (!parsedBody.success) {
    return NextResponse.json(
      {
        error: "Validation failed.",
        details: parsedBody.error.flatten(),
      },
      { status: 400 },
    );
  }

  let entries: ParsedCompanyInput[];
  if ("rawText" in parsedBody.data) {
    entries = parseCompanyListText(parsedBody.data.rawText);
  } else {
    const byDomain = new Map<string, ParsedCompanyInput>();
    for (const item of parsedBody.data.companies) {
      const careersUrl = item.careersUrl ? normalizeUrl(item.careersUrl) : null;
      const domain = deriveCompanyDomain(item.name, careersUrl);
      if (!byDomain.has(domain)) {
        byDomain.set(domain, {
          name: item.name.trim(),
          careersUrl,
          domain,
        });
      }
    }
    entries = Array.from(byDomain.values());
  }

  if (entries.length === 0) {
    return NextResponse.json(
      { error: "No valid companies found in input." },
      { status: 400 },
    );
  }

  if (entries.length > 200) {
    return NextResponse.json(
      { error: "Maximum 200 companies per bulk upload." },
      { status: 400 },
    );
  }

  try {
    const saved: Company[] = await processInBatches(entries, 5, async (entry) => {
      const probe = await probeCompanyAts({
        name: entry.name,
        domain: entry.domain,
        careersUrl: entry.careersUrl,
      });

      return upsertCompany({
        name: entry.name,
        domain: entry.domain,
        careersUrl: probe.careersUrl,
        atsProvider: probe.atsProvider,
        atsBoardToken: probe.atsBoardToken,
        source: "uploaded",
      });
    });

    return NextResponse.json(
      {
        ingested: saved.length,
        companies: saved,
      },
      { status: 201 },
    );
  } catch {
    return NextResponse.json(
      { error: "Failed to ingest companies." },
      { status: 500 },
    );
  }
}
