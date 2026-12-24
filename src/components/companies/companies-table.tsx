"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Loader2, RefreshCw, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";

export interface CompanyRow {
  id: string;
  name: string;
  domain: string;
  careersUrl: string | null;
  atsProvider: "greenhouse" | "lever" | "ashby" | "web_search" | "unknown";
  atsBoardToken: string | null;
  source: "uploaded" | "ai_discovered";
  lastScrapedAt: string | null;
  createdAt: string;
  activeRoleCount: number;
}

interface ScrapeSummaryResponse {
  companiesPolled: number;
  atsJobsInserted: number;
  webJobsInserted: number;
  errors: Array<{ company: string; message: string }>;
}

const ATS_LABELS: Record<CompanyRow["atsProvider"], string> = {
  greenhouse: "Greenhouse",
  lever: "Lever",
  ashby: "Ashby",
  web_search: "Web Search",
  unknown: "Unknown",
};

function formatDateTime(value: string | null): string {
  if (!value) return "Never";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Never";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function CompaniesTable(): React.ReactElement {
  const queryClient = useQueryClient();
  const [search, setSearch] = React.useState("");
  const [syncMessage, setSyncMessage] = React.useState<string | null>(null);

  const { data, isLoading, isError } = useQuery<{ companies: CompanyRow[] }>({
    queryKey: ["companies"],
    queryFn: async () => {
      const response = await fetch("/api/companies");
      if (!response.ok) {
        throw new Error("Failed to fetch companies.");
      }
      return (await response.json()) as { companies: CompanyRow[] };
    },
  });

  const syncMutation = useMutation({
    mutationFn: async (): Promise<ScrapeSummaryResponse> => {
      const response = await fetch("/api/companies/sync", { method: "POST" });
      if (!response.ok) {
        throw new Error("Failed to sync jobs.");
      }
      return (await response.json()) as ScrapeSummaryResponse;
    },
    onSuccess: (summary) => {
      setSyncMessage(
        `Polled ${summary.companiesPolled} ATS boards: +${summary.atsJobsInserted} ATS jobs, +${summary.webJobsInserted} web-discovered jobs.`,
      );
      void queryClient.invalidateQueries({ queryKey: ["companies"] });
    },
    onError: () => {
      setSyncMessage("Job sync failed. Check your database and network config.");
    },
  });

  const companies = data?.companies ?? [];
  const filtered = companies.filter((company) => {
    const query = search.trim().toLowerCase();
    if (!query) return true;
    return (
      company.name.toLowerCase().includes(query) ||
      company.domain.toLowerCase().includes(query) ||
      company.atsProvider.toLowerCase().includes(query)
    );
  });

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Tracked Companies ({companies.length})</CardTitle>
            <CardDescription>
              Detected ATS providers, board tokens, and active open roles.
            </CardDescription>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <div className="relative w-full sm:w-56">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Filter companies..."
                className="pl-8"
              />
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full sm:w-auto"
              disabled={syncMutation.isPending}
              onClick={() => {
                setSyncMessage(null);
                syncMutation.mutate();
              }}
            >
              {syncMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Syncing...
                </>
              ) : (
                <>
                  <RefreshCw className="h-4 w-4" />
                  Sync Jobs Now
                </>
              )}
            </Button>
          </div>
        </div>

        {syncMessage ? (
          <div className="mt-2 rounded-md border bg-secondary/50 px-3 py-2 text-xs text-foreground">
            {syncMessage}
          </div>
        ) : null}
      </CardHeader>

      <CardContent>
        {isLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : isError ? (
          <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            Unable to load companies. Ensure <code>DATABASE_URL</code> is
            configured and migrations have been pushed.
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-md border border-dashed py-10 text-center text-sm text-muted-foreground">
            {companies.length === 0
              ? "No companies tracked yet. Add a few above to auto-detect their ATS endpoints."
              : "No companies match your filter."}
          </div>
        ) : (
          <>
            {/* Mobile card list */}
            <div className="space-y-3 md:hidden">
              {filtered.map((company) => (
                <div
                  key={company.id}
                  className="rounded-lg border bg-card p-3.5 text-sm"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{company.name}</p>
                      <p className="truncate font-mono text-xs text-muted-foreground">
                        {company.domain}
                      </p>
                    </div>
                    <Badge
                      variant={
                        company.atsProvider === "unknown"
                          ? "secondary"
                          : company.atsProvider === "web_search"
                            ? "warning"
                            : "success"
                      }
                      className="shrink-0"
                    >
                      {ATS_LABELS[company.atsProvider]}
                    </Badge>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span>
                      <strong className="text-foreground">
                        {company.activeRoleCount}
                      </strong>{" "}
                      {company.activeRoleCount === 1 ? "role" : "roles"} •{" "}
                      {formatDateTime(company.lastScrapedAt)}
                    </span>
                    {company.careersUrl ? (
                      <a
                        href={company.careersUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                      >
                        Careers
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b text-xs text-muted-foreground">
                    <th className="pb-2.5 pr-4 font-medium">Company</th>
                    <th className="pb-2.5 pr-4 font-medium">Domain</th>
                    <th className="pb-2.5 pr-4 font-medium">ATS Provider</th>
                    <th className="pb-2.5 pr-4 font-medium">Source</th>
                    <th className="pb-2.5 pr-4 font-medium text-right">
                      Active Roles
                    </th>
                    <th className="pb-2.5 pr-4 font-medium">Last Scraped</th>
                    <th className="pb-2.5 font-medium text-right">Careers</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {filtered.map((company) => (
                    <tr key={company.id} className="hover:bg-muted/40">
                      <td className="py-3 pr-4 font-medium">{company.name}</td>
                      <td className="py-3 pr-4 font-mono text-xs text-muted-foreground">
                        {company.domain}
                      </td>
                      <td className="py-3 pr-4">
                        <Badge
                          variant={
                            company.atsProvider === "unknown"
                              ? "secondary"
                              : company.atsProvider === "web_search"
                                ? "warning"
                                : "success"
                          }
                        >
                          {ATS_LABELS[company.atsProvider]}
                        </Badge>
                        {company.atsBoardToken ? (
                          <span className="ml-2 font-mono text-xs text-muted-foreground">
                            {company.atsBoardToken}
                          </span>
                        ) : null}
                      </td>
                      <td className="py-3 pr-4">
                        <Badge variant="outline">
                          {company.source === "uploaded"
                            ? "Uploaded"
                            : "AI Discovered"}
                        </Badge>
                      </td>
                      <td className="py-3 pr-4 text-right font-medium">
                        {company.activeRoleCount}
                      </td>
                      <td className="py-3 pr-4 text-xs text-muted-foreground">
                        {formatDateTime(company.lastScrapedAt)}
                      </td>
                      <td className="py-3 text-right">
                        {company.careersUrl ? (
                          <a
                            href={company.careersUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                          >
                            Open
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
