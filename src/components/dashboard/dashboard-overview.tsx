"use client";

import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Briefcase,
  Building2,
  CheckCircle2,
  Loader2,
  Mail,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

interface DashboardMetricsResponse {
  metrics: {
    totalDiscoveredJobs: number;
    highFitMatches: number;
    appliedCount: number;
    activeInterviews: number;
    trackedCompanies: number;
  };
}

interface ScrapeSummaryResponse {
  companiesPolled: number;
  atsJobsInserted: number;
  webJobsInserted: number;
}

export function DashboardOverview(): React.ReactElement {
  const queryClient = useQueryClient();
  const [actionMessage, setActionMessage] = React.useState<string | null>(null);

  const { data, isLoading } = useQuery<DashboardMetricsResponse>({
    queryKey: ["dashboard"],
    queryFn: async () => {
      const response = await fetch("/api/dashboard");
      if (!response.ok) {
        throw new Error("Failed to load metrics.");
      }
      return (await response.json()) as DashboardMetricsResponse;
    },
  });

  const syncJobsMutation = useMutation({
    mutationFn: async (): Promise<ScrapeSummaryResponse> => {
      const response = await fetch("/api/companies/sync", { method: "POST" });
      if (!response.ok) {
        throw new Error("Job sync failed.");
      }
      return (await response.json()) as ScrapeSummaryResponse;
    },
    onSuccess: (summary) => {
      setActionMessage(
        `Synced ${summary.companiesPolled} ATS boards: +${summary.atsJobsInserted} ATS jobs, +${summary.webJobsInserted} web-discovered jobs.`,
      );
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      void queryClient.invalidateQueries({ queryKey: ["jobs"] });
      void queryClient.invalidateQueries({ queryKey: ["companies"] });
    },
    onError: () => {
      setActionMessage("Job sync failed. Verify DATABASE_URL is configured.");
    },
  });

  const syncGmailMutation = useMutation({
    mutationFn: async () => {
      const response = await fetch("/api/gmail/sync", { method: "POST" });
      const payload = (await response.json()) as {
        messagesScanned?: number;
        newEventsRecorded?: number;
        statusUpdatesApplied?: number;
        error?: string;
      };
      if (!response.ok) {
        throw new Error(payload.error ?? "Gmail sync failed.");
      }
      return payload;
    },
    onSuccess: (summary) => {
      setActionMessage(
        `Gmail sync complete: scanned ${summary.messagesScanned ?? 0} messages, +${summary.newEventsRecorded ?? 0} events, ${summary.statusUpdatesApplied ?? 0} stage updates.`,
      );
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      void queryClient.invalidateQueries({ queryKey: ["tracker"] });
    },
    onError: (error) => {
      setActionMessage(
        error instanceof Error ? error.message : "Gmail sync failed.",
      );
    },
  });

  const metrics = data?.metrics;

  const kpis = [
    {
      label: "Discovered Jobs",
      value: metrics?.totalDiscoveredJobs ?? 0,
      helper: `Across ${metrics?.trackedCompanies ?? 0} tracked companies`,
      icon: Briefcase,
    },
    {
      label: "High-Fit Matches",
      value: metrics?.highFitMatches ?? 0,
      helper: "CV fit score >= 80",
      icon: Sparkles,
    },
    {
      label: "Applied",
      value: metrics?.appliedCount ?? 0,
      helper: "Tracked with Gmail monitoring",
      icon: CheckCircle2,
    },
    {
      label: "Active Interviews",
      value: metrics?.activeInterviews ?? 0,
      helper: "Assessment & interview stages",
      icon: Mail,
    },
  ];

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Command Center
          </h1>
          <p className="text-sm text-muted-foreground">
            Discover roles, evaluate CV fit, track applications, and monitor
            recruiter replies.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={syncJobsMutation.isPending}
            onClick={() => {
              setActionMessage(null);
              syncJobsMutation.mutate();
            }}
          >
            {syncJobsMutation.isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Syncing Jobs...
              </>
            ) : (
              <>
                <RefreshCw className="h-4 w-4" />
                Sync Jobs Now
              </>
            )}
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={syncGmailMutation.isPending}
            onClick={() => {
              setActionMessage(null);
              syncGmailMutation.mutate();
            }}
          >
            {syncGmailMutation.isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Syncing Gmail...
              </>
            ) : (
              <>
                <Mail className="h-4 w-4" />
                Sync Gmail Now
              </>
            )}
          </Button>

          <Button asChild variant="outline" size="sm">
            <Link href="/companies">
              <Building2 className="h-4 w-4" />
              Add Companies
            </Link>
          </Button>

          <Button asChild size="sm">
            <Link href="/jobs">
              <Briefcase className="h-4 w-4" />
              Browse Jobs
            </Link>
          </Button>
        </div>
      </div>

      {actionMessage ? (
        <div className="rounded-md border bg-secondary/50 px-4 py-2.5 text-sm text-foreground">
          {actionMessage}
        </div>
      ) : null}

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <Card key={kpi.label}>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  {kpi.label}
                </CardTitle>
                <Icon className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                {isLoading ? (
                  <Skeleton className="h-8 w-16" />
                ) : (
                  <div className="text-2xl font-bold">{kpi.value}</div>
                )}
                <p className="mt-1 text-xs text-muted-foreground">
                  {kpi.helper}
                </p>
              </CardContent>
            </Card>
          );
        })}
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">1. Add Target Companies</CardTitle>
            <CardDescription>
              Upload a CSV or paste company names to auto-detect Greenhouse,
              Lever, and Ashby boards.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="outline" size="sm">
              <Link href="/companies">Open Companies</Link>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">2. Evaluate CV Fit</CardTitle>
            <CardDescription>
              Save your Master CV in Settings, then compare any discovered role
              for missing keywords and bullet rewrites.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="outline" size="sm">
              <Link href="/jobs">Open Jobs &amp; CV Fit</Link>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">3. Track Pipeline</CardTitle>
            <CardDescription>
              Mark roles Applied in one click and follow every stage in Kanban
              or table view.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="outline" size="sm">
              <Link href="/tracker">Open Tracker</Link>
            </Button>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
