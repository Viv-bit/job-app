"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Loader2,
  Mail,
  RefreshCw,
  Save,
  Upload,
} from "lucide-react";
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
import { Textarea } from "@/components/ui/textarea";
import type { TargetRolesConfig } from "@/server/db/schema";

interface ProfileResponse {
  profile: {
    id: string;
    email: string;
    masterCvMarkdown: string;
    targetRolesJson: TargetRolesConfig;
    gmailConnected: boolean;
    updatedAt: string;
  };
}

interface CvUploadResponse {
  markdown: string;
  fileName: string;
  charCount: number;
  format: string;
}

function splitCommaList(value: string): string[] {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

export function ProfileSettings(): React.ReactElement {
  const queryClient = useQueryClient();
  const [masterCvMarkdown, setMasterCvMarkdown] = React.useState("");
  const [rolesInput, setRolesInput] = React.useState("");
  const [locationsInput, setLocationsInput] = React.useState("");
  const [remoteOnly, setRemoteOnly] = React.useState(true);
  const [initialized, setInitialized] = React.useState(false);
  const [statusMessage, setStatusMessage] = React.useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [gmailSyncMessage, setGmailSyncMessage] = React.useState<string | null>(
    null,
  );
  const cvFileInputRef = React.useRef<HTMLInputElement | null>(null);

  const cvUploadMutation = useMutation({
    mutationFn: async (file: File): Promise<CvUploadResponse> => {
      const formData = new FormData();
      formData.append("file", file);

      const response = await fetch("/api/profile/cv-upload", {
        method: "POST",
        body: formData,
      });

      const payload = (await response.json()) as CvUploadResponse & {
        error?: string;
      };
      if (!response.ok) {
        throw new Error(payload.error ?? "Failed to extract text from CV.");
      }
      return payload;
    },
    onSuccess: (result) => {
      setMasterCvMarkdown(result.markdown);
      setStatusMessage({
        type: "success",
        text: `Extracted ${result.charCount.toLocaleString()} characters from "${result.fileName}". Review below and click Save Settings to persist.`,
      });
    },
    onError: (error) => {
      setStatusMessage({
        type: "error",
        text:
          error instanceof Error
            ? error.message
            : "Failed to extract text from CV.",
      });
    },
  });

  function handleCvFileChange(event: React.ChangeEvent<HTMLInputElement>): void {
    const file = event.target.files?.[0];
    if (!file) return;
    setStatusMessage(null);
    cvUploadMutation.mutate(file);
    event.target.value = "";
  }

  const gmailSyncMutation = useMutation({
    mutationFn: async () => {
      const response = await fetch("/api/gmail/sync", { method: "POST" });
      const payload = (await response.json()) as {
        activeTrackedJobs?: number;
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
      setGmailSyncMessage(
        `Scanned ${summary.messagesScanned ?? 0} new messages across ${summary.activeTrackedJobs ?? 0} active applications (+${summary.newEventsRecorded ?? 0} events, ${summary.statusUpdatesApplied ?? 0} stage updates).`,
      );
      void queryClient.invalidateQueries({ queryKey: ["tracker"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (error) => {
      setGmailSyncMessage(
        error instanceof Error ? error.message : "Gmail sync failed.",
      );
    },
  });

  const { data, isLoading, isError } = useQuery<ProfileResponse>({
    queryKey: ["profile"],
    queryFn: async () => {
      const response = await fetch("/api/profile");
      if (!response.ok) {
        throw new Error("Failed to load profile.");
      }
      return (await response.json()) as ProfileResponse;
    },
  });

  React.useEffect(() => {
    if (data?.profile && !initialized) {
      setMasterCvMarkdown(data.profile.masterCvMarkdown);
      setRolesInput(data.profile.targetRolesJson.roles.join(", "));
      setLocationsInput(data.profile.targetRolesJson.locations.join(", "));
      setRemoteOnly(data.profile.targetRolesJson.remoteOnly);
      setInitialized(true);
    }
  }, [data, initialized]);

  const saveMutation = useMutation({
    mutationFn: async (): Promise<ProfileResponse> => {
      const response = await fetch("/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          masterCvMarkdown,
          targetRolesJson: {
            roles: splitCommaList(rolesInput),
            locations: splitCommaList(locationsInput),
            remoteOnly,
          },
        }),
      });

      const payload = (await response.json()) as ProfileResponse & {
        error?: string;
      };
      if (!response.ok) {
        throw new Error(payload.error ?? "Failed to save profile.");
      }
      return payload;
    },
    onSuccess: () => {
      setStatusMessage({
        type: "success",
        text: "Profile and Master CV saved. Future CV evaluations will hash and cache against this version.",
      });
      void queryClient.invalidateQueries({ queryKey: ["profile"] });
    },
    onError: (error) => {
      setStatusMessage({
        type: "error",
        text:
          error instanceof Error ? error.message : "Failed to save profile.",
      });
    },
  });

  function handleSubmit(event: React.FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setStatusMessage(null);
    saveMutation.mutate();
  }

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-44 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
        Unable to load settings. Ensure <code>DATABASE_URL</code> is configured
        and migrations are pushed.
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Target Search Profile</CardTitle>
          <CardDescription>
            Used by Tavily web discovery to find matching roles and new target
            companies.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="target-roles"
                className="text-xs font-medium text-foreground"
              >
                Target Roles (comma-separated)
              </label>
              <Input
                id="target-roles"
                value={rolesInput}
                onChange={(event) => setRolesInput(event.target.value)}
                placeholder="Senior Frontend Engineer, Full-Stack Engineer"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="target-locations"
                className="text-xs font-medium text-foreground"
              >
                Preferred Locations (comma-separated)
              </label>
              <Input
                id="target-locations"
                value={locationsInput}
                onChange={(event) => setLocationsInput(event.target.value)}
                placeholder="Remote, London, New York"
              />
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-sm text-foreground">
            <input
              type="checkbox"
              checked={remoteOnly}
              onChange={(event) => setRemoteOnly(event.target.checked)}
              className="h-4 w-4 rounded border-input"
            />
            Prioritize remote roles in web discovery
          </label>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>Master CV (Markdown)</CardTitle>
              <CardDescription>
                Upload a PDF or DOCX (or edit Markdown directly). Stored
                securely in PostgreSQL and SHA-256 hashed for cached Gemini gap
                analysis.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={cvFileInputRef}
                type="file"
                accept=".pdf,.docx,.md,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/markdown,text/plain"
                className="hidden"
                onChange={handleCvFileChange}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={cvUploadMutation.isPending}
                onClick={() => cvFileInputRef.current?.click()}
              >
                {cvUploadMutation.isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Extracting...
                  </>
                ) : (
                  <>
                    <Upload className="h-4 w-4" />
                    Upload PDF / DOCX
                  </>
                )}
              </Button>
              <Badge variant="outline">
                {masterCvMarkdown.trim().length.toLocaleString()} chars
              </Badge>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <Textarea
            value={masterCvMarkdown}
            onChange={(event) => setMasterCvMarkdown(event.target.value)}
            rows={16}
            className="font-mono text-xs leading-relaxed"
            placeholder={`# Your Name\n\n## Summary\n...\n\n## Experience\n### Senior Software Engineer — Acme Corp\n- Built ...`}
          />

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            {statusMessage ? (
              <p
                className={
                  statusMessage.type === "success"
                    ? "flex items-center gap-1.5 text-sm text-emerald-700"
                    : "text-sm text-red-700"
                }
              >
                {statusMessage.type === "success" ? (
                  <CheckCircle2 className="h-4 w-4" />
                ) : null}
                {statusMessage.text}
              </p>
            ) : (
              <span className="text-xs text-muted-foreground">
                Changes take effect immediately on your next CV evaluation.
              </span>
            )}

            <Button
              type="submit"
              className="w-full sm:w-auto"
              disabled={saveMutation.isPending}
            >
              {saveMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" />
                  Save Settings
                </>
              )}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>Gmail Read-Only Sync</CardTitle>
              <CardDescription>
                Monitor recruiter replies automatically via OAuth 2.0
                (<code>gmail.readonly</code> scope, AES-256-GCM encrypted token).
              </CardDescription>
            </div>
            <Badge
              variant={data?.profile.gmailConnected ? "success" : "secondary"}
              className="w-fit shrink-0"
            >
              {data?.profile.gmailConnected ? "Connected" : "Not Connected"}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                window.location.assign("/api/auth/gmail/connect");
              }}
            >
              <Mail className="h-4 w-4" />
              {data?.profile.gmailConnected
                ? "Reconnect Gmail"
                : "Connect Gmail (Read-Only)"}
            </Button>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={
                !data?.profile.gmailConnected || gmailSyncMutation.isPending
              }
              onClick={() => {
                setGmailSyncMessage(null);
                gmailSyncMutation.mutate();
              }}
            >
              {gmailSyncMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Syncing Gmail...
                </>
              ) : (
                <>
                  <RefreshCw className="h-4 w-4" />
                  Test Gmail Sync Now
                </>
              )}
            </Button>
          </div>

          {gmailSyncMessage ? (
            <div className="rounded-md border bg-secondary/50 px-3 py-2 text-xs text-foreground">
              {gmailSyncMessage}
            </div>
          ) : null}
        </CardContent>
      </Card>
    </form>
  );
}
