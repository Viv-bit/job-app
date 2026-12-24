"use client";

import * as React from "react";
import { Calendar, ExternalLink, Mail, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { SuggestedCvEdit } from "@/server/db/schema";

export type TrackerStage =
  | "applied"
  | "assessment"
  | "interviewing"
  | "offer"
  | "rejected";

export interface TrackerEmailEventClient {
  id: string;
  gmailMessageId: string;
  sender: string;
  subject: string;
  snippet: string;
  classifiedStatus: string;
  confidence: number;
  receivedAt: string;
}

export interface TrackedApplicationClient {
  id: string;
  companyName: string;
  companyDomain: string;
  companyAtsProvider: string;
  title: string;
  location: string;
  jobUrl: string;
  status: TrackerStage;
  appliedAt: string | null;
  lastStatusUpdate: string;
  evaluation: {
    fitScore: number;
    missingKeywords: string[];
    strengths: string[];
    suggestedEdits: SuggestedCvEdit[];
  } | null;
  emailEvents: TrackerEmailEventClient[];
}

const STAGE_OPTIONS: Array<{ value: TrackerStage; label: string }> = [
  { value: "applied", label: "Applied" },
  { value: "assessment", label: "Assessment" },
  { value: "interviewing", label: "Interviewing" },
  { value: "offer", label: "Offer" },
  { value: "rejected", label: "Rejected" },
];

function formatDateTime(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function ApplicationDrawer({
  application,
  onClose,
  onChangeStatus,
}: {
  application: TrackedApplicationClient | null;
  onClose: () => void;
  onChangeStatus: (jobId: string, status: TrackerStage) => void;
}): React.ReactElement | null {
  if (!application) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/30"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-xl flex-col bg-background shadow-xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between border-b p-4 sm:p-5">
          <div className="min-w-0 pr-3 sm:pr-4">
            <h2 className="break-words text-base font-semibold sm:text-lg">
              {application.title}
            </h2>
            <p className="mt-0.5 text-sm text-muted-foreground">
              {application.companyName} • {application.location || "Unspecified"}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <Calendar className="h-3.5 w-3.5" />
                Applied: {formatDateTime(application.appliedAt)}
              </span>
              <a
                href={application.jobUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-primary hover:underline"
              >
                Job Posting
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onClose}
            aria-label="Close drawer"
            className="shrink-0"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto p-4 sm:p-5">
          <div className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground">
              Pipeline Stage
            </p>
            <div className="flex flex-wrap gap-1.5">
              {STAGE_OPTIONS.map((stage) => (
                <Button
                  key={stage.value}
                  type="button"
                  size="sm"
                  variant={
                    application.status === stage.value ? "default" : "outline"
                  }
                  onClick={() => onChangeStatus(application.id, stage.value)}
                >
                  {stage.label}
                </Button>
              ))}
            </div>
          </div>

          <div className="space-y-3 rounded-xl border bg-zinc-50/70 p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">CV Evaluation Snapshot</h3>
              {application.evaluation ? (
                <Badge
                  variant={
                    application.evaluation.fitScore >= 80
                      ? "success"
                      : application.evaluation.fitScore >= 60
                        ? "warning"
                        : "secondary"
                  }
                >
                  {application.evaluation.fitScore}% fit
                </Badge>
              ) : (
                <Badge variant="outline">Not evaluated</Badge>
              )}
            </div>

            {application.evaluation ? (
              <div className="space-y-3 text-xs">
                {application.evaluation.missingKeywords.length > 0 ? (
                  <div>
                    <p className="mb-1.5 font-medium text-muted-foreground">
                      Missing Keywords
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {application.evaluation.missingKeywords.map((kw) => (
                        <Badge key={kw} variant="warning">
                          {kw}
                        </Badge>
                      ))}
                    </div>
                  </div>
                ) : null}

                {application.evaluation.strengths.length > 0 ? (
                  <div>
                    <p className="mb-1 font-medium text-muted-foreground">
                      Strengths
                    </p>
                    <ul className="list-disc space-y-1 pl-4">
                      {application.evaluation.strengths.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                No CV evaluation saved for this role yet.
              </p>
            )}
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold">
                <Mail className="h-4 w-4" />
                Synced Email Timeline ({application.emailEvents.length})
              </h3>
              <span className="font-mono text-[11px] text-muted-foreground">
                @{application.companyDomain}
              </span>
            </div>

            {application.emailEvents.length === 0 ? (
              <div className="rounded-lg border border-dashed p-4 text-xs text-muted-foreground">
                No recruiter emails matched yet. Emails from{" "}
                <code>@{application.companyDomain}</code> or ATS mailers will
                appear here once Gmail sync runs.
              </div>
            ) : (
              <div className="space-y-2.5">
                {application.emailEvents.map((event) => (
                  <div
                    key={event.id}
                    className="rounded-lg border bg-card p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="outline">
                        {event.classifiedStatus.replace(/_/g, " ")}
                      </Badge>
                      <span className="text-[11px] text-muted-foreground">
                        {Math.round(event.confidence * 100)}% conf •{" "}
                        {formatDateTime(event.receivedAt)}
                      </span>
                    </div>
                    <p className="mt-1.5 font-medium text-foreground">
                      {event.subject}
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      From: {event.sender}
                    </p>
                    <p className="mt-1.5 text-muted-foreground">
                      {event.snippet}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
