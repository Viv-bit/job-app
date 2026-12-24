"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Kanban, Mail, Table as TableIcon } from "lucide-react";
import {
  ApplicationDrawer,
  type TrackedApplicationClient,
  type TrackerStage,
} from "@/components/tracker/application-drawer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

interface TrackerApiResponse {
  applications: TrackedApplicationClient[];
}

const COLUMNS: Array<{
  stage: TrackerStage;
  label: string;
  badgeVariant: "secondary" | "warning" | "default" | "success" | "destructive";
}> = [
  { stage: "applied", label: "Applied", badgeVariant: "secondary" },
  { stage: "assessment", label: "Assessment", badgeVariant: "warning" },
  { stage: "interviewing", label: "Interviewing", badgeVariant: "default" },
  { stage: "offer", label: "Offer", badgeVariant: "success" },
  { stage: "rejected", label: "Rejected", badgeVariant: "destructive" },
];

function formatShortDate(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function TrackerWorkspace(): React.ReactElement {
  const queryClient = useQueryClient();
  const [viewMode, setViewMode] = React.useState<"kanban" | "table">("kanban");
  const [selectedId, setSelectedId] = React.useState<string | null>(null);

  const { data, isLoading, isError } = useQuery<TrackerApiResponse>({
    queryKey: ["tracker"],
    queryFn: async () => {
      const response = await fetch("/api/tracker");
      if (!response.ok) {
        throw new Error("Failed to load tracker.");
      }
      return (await response.json()) as TrackerApiResponse;
    },
  });

  const statusMutation = useMutation({
    mutationFn: async (params: { jobId: string; status: TrackerStage }) => {
      const response = await fetch(`/api/jobs/${params.jobId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: params.status }),
      });
      if (!response.ok) {
        throw new Error("Failed to update status.");
      }
      return response.json();
    },
    onMutate: async (variables) => {
      await queryClient.cancelQueries({ queryKey: ["tracker"] });
      const previous = queryClient.getQueryData<TrackerApiResponse>([
        "tracker",
      ]);

      if (previous) {
        queryClient.setQueryData<TrackerApiResponse>(["tracker"], {
          applications: previous.applications.map((app) =>
            app.id === variables.jobId
              ? {
                  ...app,
                  status: variables.status,
                  lastStatusUpdate: new Date().toISOString(),
                }
              : app,
          ),
        });
      }

      return { previous };
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(["tracker"], context.previous);
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["tracker"] });
      void queryClient.invalidateQueries({ queryKey: ["jobs"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });

  const applications = data?.applications ?? [];
  const selectedApplication =
    applications.find((app) => app.id === selectedId) ?? null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {applications.length} tracked{" "}
          {applications.length === 1 ? "application" : "applications"}
        </p>

        <div className="inline-flex rounded-md border bg-background p-0.5">
          <Button
            type="button"
            size="sm"
            variant={viewMode === "kanban" ? "secondary" : "ghost"}
            onClick={() => setViewMode("kanban")}
          >
            <Kanban className="h-4 w-4" />
            Kanban
          </Button>
          <Button
            type="button"
            size="sm"
            variant={viewMode === "table" ? "secondary" : "ghost"}
            onClick={() => setViewMode("table")}
          >
            <TableIcon className="h-4 w-4" />
            Table
          </Button>
        </div>
      </div>

      {isLoading ? (
        <div className="grid gap-4 md:grid-cols-5">
          <Skeleton className="h-64 w-full" />
          <Skeleton className="h-64 w-full" />
          <Skeleton className="h-64 w-full" />
          <Skeleton className="h-64 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : isError ? (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          Unable to load application tracker. Check your database connection.
        </div>
      ) : applications.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            No applications tracked yet. Open <strong>Jobs &amp; CV Fit</strong>{" "}
            and click <strong>Mark Applied</strong> on any role to start
            tracking it here.
          </CardContent>
        </Card>
      ) : viewMode === "kanban" ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-5">
          {COLUMNS.map((col) => {
            const colItems = applications.filter(
              (app) => app.status === col.stage,
            );

            return (
              <div
                key={col.stage}
                className="flex min-h-0 flex-col rounded-xl border bg-zinc-50/70 p-3 lg:min-h-[24rem]"
              >
                <div className="mb-3 flex items-center justify-between px-1">
                  <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {col.label}
                  </span>
                  <Badge variant={col.badgeVariant}>{colItems.length}</Badge>
                </div>

                <div className="space-y-2.5">
                  {colItems.length === 0 ? (
                    <p className="px-1 py-2 text-xs text-muted-foreground">
                      No roles
                    </p>
                  ) : null}
                  {colItems.map((app) => (
                    <button
                      key={app.id}
                      type="button"
                      onClick={() => setSelectedId(app.id)}
                      className="w-full rounded-lg border bg-card p-3 text-left shadow-xs transition-colors hover:border-zinc-400 cursor-pointer"
                    >
                      <p className="line-clamp-2 text-sm font-medium text-foreground">
                        {app.title}
                      </p>
                      <p className="mt-1 truncate text-xs text-muted-foreground">
                        {app.companyName}
                      </p>

                      <div className="mt-3 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                        <span>{formatShortDate(app.appliedAt)}</span>
                        <div className="flex items-center gap-1.5">
                          {app.evaluation ? (
                            <Badge variant="outline" className="text-[10px]">
                              {app.evaluation.fitScore}%
                            </Badge>
                          ) : null}
                          {app.emailEvents.length > 0 ? (
                            <span className="inline-flex items-center gap-0.5 text-primary">
                              <Mail className="h-3 w-3" />
                              {app.emailEvents.length}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b text-xs text-muted-foreground">
                    <th className="p-3 font-medium">Role</th>
                    <th className="p-3 font-medium">Company</th>
                    <th className="p-3 font-medium">Stage</th>
                    <th className="p-3 font-medium">Fit</th>
                    <th className="p-3 font-medium">Applied</th>
                    <th className="p-3 font-medium text-right">Emails</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {applications.map((app) => (
                    <tr
                      key={app.id}
                      onClick={() => setSelectedId(app.id)}
                      className="cursor-pointer hover:bg-muted/40"
                    >
                      <td className="p-3 font-medium">{app.title}</td>
                      <td className="p-3 text-muted-foreground">
                        {app.companyName}
                      </td>
                      <td
                        className="p-3"
                        onClick={(event) => event.stopPropagation()}
                      >
                        <select
                          aria-label={`Stage for ${app.title}`}
                          value={app.status}
                          onChange={(event) =>
                            statusMutation.mutate({
                              jobId: app.id,
                              status: event.target.value as TrackerStage,
                            })
                          }
                          className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                        >
                          {COLUMNS.map((col) => (
                            <option key={col.stage} value={col.stage}>
                              {col.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-3">
                        {app.evaluation ? (
                          <Badge variant="outline">
                            {app.evaluation.fitScore}%
                          </Badge>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="p-3 text-xs text-muted-foreground">
                        {formatShortDate(app.appliedAt)}
                      </td>
                      <td className="p-3 text-right text-xs">
                        {app.emailEvents.length}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      <ApplicationDrawer
        application={selectedApplication}
        onClose={() => setSelectedId(null)}
        onChangeStatus={(jobId, status) =>
          statusMutation.mutate({ jobId, status })
        }
      />
    </div>
  );
}
