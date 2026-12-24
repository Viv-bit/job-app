"use client";

import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  FileEdit,
  Languages,
  Loader2,
  MapPin,
  RefreshCw,
  Search,
  Sparkles,
} from "lucide-react";
import { TailorCvModal } from "@/components/jobs/tailor-cv-modal";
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
import { cn } from "@/lib/utils";
import type { SuggestedCvEdit } from "@/server/db/schema";

type FeedFilter = "cv_match" | "all" | "high_fit" | "new" | "shortlisted";

interface JobEvaluationClient {
  id: string;
  cvHash: string;
  fitScore: number;
  missingKeywords: string[];
  strengths: string[];
  suggestedEdits: SuggestedCvEdit[];
  createdAt: string;
}

interface JobListItem {
  id: string;
  companyId: string;
  companyName: string;
  companyDomain: string;
  companyAtsProvider: string;
  externalJobId: string;
  title: string;
  location: string;
  jobUrl: string;
  rawDescription: string;
  originalLanguage: string | null;
  translatedDescription: string | null;
  status: string;
  appliedAt: string | null;
  lastStatusUpdate: string;
  createdAt: string;
  cvMatchScore: number | null;
  matchedKeywords: string[];
  evaluation: JobEvaluationClient | null;
}

interface JobsApiResponse {
  jobs: JobListItem[];
  total: number;
  totalBeforeCvFilter: number;
  hasMasterCv: boolean;
}

interface EvaluateApiResponse {
  cached: boolean;
  evaluation: JobEvaluationClient;
}

interface TranslateApiResponse {
  cached: boolean;
  originalLanguage: string;
  translatedDescription: string | null;
}

const FILTER_TABS: Array<{ value: FeedFilter; label: string }> = [
  { value: "cv_match", label: "CV Matches" },
  { value: "all", label: "All" },
  { value: "high_fit", label: "High Fit (80+)" },
  { value: "new", label: "New" },
  { value: "shortlisted", label: "Shortlisted" },
];

function fitBadgeVariant(score: number): "success" | "warning" | "secondary" {
  if (score >= 80) return "success";
  if (score >= 60) return "warning";
  return "secondary";
}

export function JobsWorkspace(): React.ReactElement {
  const queryClient = useQueryClient();
  const [filter, setFilter] = React.useState<FeedFilter>("cv_match");
  const [search, setSearch] = React.useState("");
  const [selectedJobId, setSelectedJobId] = React.useState<string | null>(null);
  const [mobileShowDetail, setMobileShowDetail] = React.useState(false);
  const [tailorModalOpen, setTailorModalOpen] = React.useState(false);
  const [tailoredDrafts, setTailoredDrafts] = React.useState<
    Record<string, { latex: string; summary: string[] }>
  >({});
  const [evalNotice, setEvalNotice] = React.useState<string | null>(null);
  const [showOriginalDescription, setShowOriginalDescription] =
    React.useState(false);
  const translationAttemptedRef = React.useRef<Set<string>>(new Set());

  const { data, isLoading, isError } = useQuery<JobsApiResponse>({
    queryKey: ["jobs", filter, search],
    queryFn: async () => {
      const params = new URLSearchParams({ filter });
      if (search.trim()) {
        params.set("search", search.trim());
      }
      const response = await fetch(`/api/jobs?${params.toString()}`);
      if (!response.ok) {
        throw new Error("Failed to load jobs.");
      }
      return (await response.json()) as JobsApiResponse;
    },
  });

  const jobs = React.useMemo(() => data?.jobs ?? [], [data?.jobs]);

  React.useEffect(() => {
    if (jobs.length === 0) {
      setSelectedJobId(null);
      return;
    }
    if (!selectedJobId || !jobs.some((job) => job.id === selectedJobId)) {
      setSelectedJobId(jobs[0]?.id ?? null);
    }
  }, [jobs, selectedJobId]);

  const selectedJob =
    jobs.find((job) => job.id === selectedJobId) ?? jobs[0] ?? null;

  const translateMutation = useMutation({
    mutationFn: async (jobId: string): Promise<{ jobId: string } & TranslateApiResponse> => {
      const response = await fetch(`/api/jobs/${jobId}/translate`, {
        method: "POST",
      });
      const payload = (await response.json()) as TranslateApiResponse & {
        error?: string;
      };
      if (!response.ok) {
        throw new Error(payload.error ?? "Failed to translate job description.");
      }
      return { jobId, ...payload };
    },
    onSuccess: (result) => {
      queryClient.setQueriesData<JobsApiResponse>(
        { queryKey: ["jobs"] },
        (previous) => {
          if (!previous) return previous;
          return {
            ...previous,
            jobs: previous.jobs.map((job) =>
              job.id === result.jobId
                ? {
                    ...job,
                    originalLanguage: result.originalLanguage,
                    translatedDescription: result.translatedDescription,
                  }
                : job,
            ),
          };
        },
      );
    },
  });

  React.useEffect(() => {
    setShowOriginalDescription(false);
  }, [selectedJob?.id]);

  React.useEffect(() => {
    if (!selectedJob) return;
    if (!selectedJob.rawDescription.trim()) return;
    if (selectedJob.originalLanguage !== null) return;
    if (translationAttemptedRef.current.has(selectedJob.id)) return;

    translationAttemptedRef.current.add(selectedJob.id);
    translateMutation.mutate(selectedJob.id);
  }, [selectedJob, translateMutation]);

  const evaluateMutation = useMutation({
    mutationFn: async (params: {
      jobId: string;
      forceRefresh: boolean;
    }): Promise<EvaluateApiResponse> => {
      const response = await fetch(`/api/jobs/${params.jobId}/evaluate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ forceRefresh: params.forceRefresh }),
      });

      const payload = (await response.json()) as EvaluateApiResponse & {
        error?: string;
      };
      if (!response.ok) {
        throw new Error(payload.error ?? "Evaluation failed.");
      }
      return payload;
    },
    onSuccess: (result) => {
      setEvalNotice(
        result.cached
          ? "Loaded cached CV evaluation for your current Master CV."
          : "Generated fresh Gemini CV gap analysis.",
      );
      void queryClient.invalidateQueries({ queryKey: ["jobs"] });
    },
    onError: (error) => {
      setEvalNotice(
        error instanceof Error ? error.message : "Failed to evaluate CV fit.",
      );
    },
  });

  const markAppliedMutation = useMutation({
    mutationFn: async (params: { jobId: string; status: string }) => {
      const response = await fetch(`/api/jobs/${params.jobId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: params.status }),
      });
      if (!response.ok) {
        throw new Error("Failed to update job status.");
      }
      return response.json();
    },
    onMutate: async (variables) => {
      const queryKey = ["jobs", filter, search];
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<JobsApiResponse>(queryKey);

      if (previous) {
        queryClient.setQueryData<JobsApiResponse>(queryKey, {
          ...previous,
          jobs: previous.jobs.map((job) =>
            job.id === variables.jobId
              ? {
                  ...job,
                  status: variables.status,
                  appliedAt:
                    variables.status === "applied"
                      ? (job.appliedAt ?? new Date().toISOString())
                      : job.appliedAt,
                }
              : job,
          ),
        });
      }

      return { previous, queryKey };
    },
    onSuccess: (_data, variables) => {
      if (variables.status === "applied") {
        setEvalNotice(
          "Marked as Applied — now tracked in your Application Tracker and queued for Gmail monitoring.",
        );
      }
    },
    onError: (error, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(context.queryKey, context.previous);
      }
      setEvalNotice(
        error instanceof Error ? error.message : "Unable to update status.",
      );
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["jobs"] });
      void queryClient.invalidateQueries({ queryKey: ["tracker"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {FILTER_TABS.map((tab) => (
            <Button
              key={tab.value}
              type="button"
              size="sm"
              variant={filter === tab.value ? "default" : "outline"}
              onClick={() => setFilter(tab.value)}
            >
              {tab.label}
            </Button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search role, company, location..."
            className="pl-8"
          />
        </div>
      </div>

      {!isLoading && !isError && filter === "cv_match" && data ? (
        data.hasMasterCv ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-zinc-50/80 px-3.5 py-2 text-xs text-muted-foreground">
            <span>
              Filtered using your Master CV &amp; target profile:{" "}
              <strong className="text-foreground">
                {data.total.toLocaleString()}
              </strong>{" "}
              matched{" "}
              {data.total === 1 ? "role" : "roles"} out of{" "}
              <strong className="text-foreground">
                {data.totalBeforeCvFilter.toLocaleString()}
              </strong>
              .
            </span>
            <Link
              href="/settings"
              className="font-medium text-primary underline underline-offset-2 hover:opacity-80"
            >
              Update Master CV
            </Link>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/80 px-3.5 py-2 text-xs text-amber-900">
            <span>
              Add or upload your Master CV in Settings to automatically filter
              this feed to relevant roles.
            </span>
            <Link
              href="/settings"
              className="font-medium text-amber-900 underline underline-offset-2 hover:opacity-80"
            >
              Go to Settings
            </Link>
          </div>
        )
      ) : null}

      {isError ? (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          Unable to load jobs. Ensure <code>DATABASE_URL</code> is configured
          and run a company sync from the Companies tab.
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left Pane: Discovery Feed */}
          <div
            className={cn(
              "space-y-2.5 lg:col-span-5",
              mobileShowDetail ? "hidden lg:block" : "block",
            )}
          >
            {isLoading ? (
              <div className="space-y-2.5">
                <Skeleton className="h-24 w-full" />
                <Skeleton className="h-24 w-full" />
                <Skeleton className="h-24 w-full" />
              </div>
            ) : jobs.length === 0 ? (
              <Card>
                <CardContent className="space-y-3 py-10 text-center text-sm text-muted-foreground">
                  {filter === "cv_match" &&
                  (data?.totalBeforeCvFilter ?? 0) > 0 ? (
                    <>
                      <p>
                        None of the {data?.totalBeforeCvFilter} roles matched
                        your current Master CV keywords.
                      </p>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setFilter("all")}
                      >
                        Show all {data?.totalBeforeCvFilter} jobs
                      </Button>
                    </>
                  ) : (
                    <p>
                      No jobs match this filter yet. Add companies and click{" "}
                      <strong>Sync Jobs Now</strong> on the Companies page.
                    </p>
                  )}
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-2 lg:max-h-[75vh] lg:overflow-y-auto lg:pr-1">
                {jobs.map((job) => {
                  const isSelected = job.id === selectedJob?.id;
                  return (
                    <button
                      key={job.id}
                      type="button"
                      onClick={() => {
                        setSelectedJobId(job.id);
                        setMobileShowDetail(true);
                        setEvalNotice(null);
                      }}
                      className={cn(
                        "w-full rounded-xl border bg-card p-4 text-left transition-colors hover:border-zinc-400 cursor-pointer",
                        isSelected &&
                          "border-primary ring-1 ring-primary bg-zinc-50/80",
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-foreground">
                            {job.title}
                          </p>
                          <p className="truncate text-xs font-medium text-muted-foreground">
                            {job.companyName}
                          </p>
                        </div>
                        {job.evaluation ? (
                          <Badge
                            variant={fitBadgeVariant(job.evaluation.fitScore)}
                          >
                            {job.evaluation.fitScore}% fit
                          </Badge>
                        ) : job.cvMatchScore !== null ? (
                          <Badge variant={fitBadgeVariant(job.cvMatchScore)}>
                            {job.cvMatchScore}% CV match
                          </Badge>
                        ) : (
                          <Badge variant="outline">Unscored</Badge>
                        )}
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3 w-3" />
                          {job.location || "Unspecified"}
                        </span>
                        <Badge variant="secondary" className="text-[10px]">
                          {job.companyAtsProvider}
                        </Badge>
                        <Badge variant="outline" className="text-[10px]">
                          {job.status}
                        </Badge>
                      </div>

                      {job.matchedKeywords.length > 0 ? (
                        <div className="mt-2 flex flex-wrap items-center gap-1">
                          {job.matchedKeywords.slice(0, 4).map((keyword) => (
                            <span
                              key={keyword}
                              className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] text-zinc-600"
                            >
                              {keyword}
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Pane: JD + Split CV Gap Analysis */}
          <div
            className={cn(
              "lg:col-span-7",
              mobileShowDetail ? "block" : "hidden lg:block",
            )}
          >
            {mobileShowDetail ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setMobileShowDetail(false)}
                className="mb-3 -ml-2 lg:hidden"
              >
                <ArrowLeft className="h-4 w-4" />
                Back to jobs
              </Button>
            ) : null}

            {!selectedJob ? (
              <Card>
                <CardContent className="py-16 text-center text-sm text-muted-foreground">
                  Select a role from the feed to inspect the job description and
                  run Gemini CV gap analysis.
                </CardContent>
              </Card>
            ) : (
              <Card className="flex flex-col overflow-hidden lg:max-h-[75vh]">
                <CardHeader className="border-b bg-background">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <CardTitle className="text-lg">
                        {selectedJob.title}
                      </CardTitle>
                      <CardDescription className="mt-1 flex flex-wrap items-center gap-2">
                        <span className="font-medium text-foreground">
                          {selectedJob.companyName}
                        </span>
                        <span>•</span>
                        <span>{selectedJob.location || "Unspecified"}</span>
                        <span>•</span>
                        <a
                          href={selectedJob.jobUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-primary hover:underline"
                        >
                          Original Posting
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </CardDescription>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={evaluateMutation.isPending}
                        onClick={() => {
                          setEvalNotice(null);
                          evaluateMutation.mutate({
                            jobId: selectedJob.id,
                            forceRefresh: Boolean(selectedJob.evaluation),
                          });
                        }}
                      >
                        {evaluateMutation.isPending ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" />
                            Evaluating...
                          </>
                        ) : selectedJob.evaluation ? (
                          <>
                            <RefreshCw className="h-4 w-4" />
                            Re-evaluate
                          </>
                        ) : (
                          <>
                            <Sparkles className="h-4 w-4" />
                            Evaluate CV Fit
                          </>
                        )}
                      </Button>

                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setTailorModalOpen(true)}
                      >
                        <FileEdit className="h-4 w-4" />
                        Tailor CV (LaTeX)
                      </Button>

                      <Button
                        type="button"
                        size="sm"
                        disabled={
                          selectedJob.status === "applied" ||
                          markAppliedMutation.isPending
                        }
                        onClick={() =>
                          markAppliedMutation.mutate({
                            jobId: selectedJob.id,
                            status: "applied",
                          })
                        }
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        {selectedJob.status === "applied"
                          ? "Applied"
                          : "Mark Applied"}
                      </Button>
                    </div>
                  </div>

                  {evalNotice ? (
                    <div className="mt-3 rounded-md border bg-secondary/50 px-3 py-1.5 text-xs text-foreground">
                      {evalNotice}
                    </div>
                  ) : null}
                </CardHeader>

                <CardContent className="flex-1 space-y-6 overflow-y-auto pt-6">
                  {selectedJob.evaluation ? (
                    <div className="space-y-4 rounded-xl border bg-zinc-50/70 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold">
                          AI CV Gap Analysis
                        </h3>
                        <div className="flex items-center gap-2">
                          <Badge
                            variant={fitBadgeVariant(
                              selectedJob.evaluation.fitScore,
                            )}
                          >
                            Fit Score: {selectedJob.evaluation.fitScore} / 100
                          </Badge>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setTailorModalOpen(true)}
                          >
                            <FileEdit className="h-3.5 w-3.5" />
                            Edit &amp; Export CV
                          </Button>
                        </div>
                      </div>

                      {selectedJob.evaluation.missingKeywords.length > 0 ? (
                        <div className="space-y-1.5">
                          <p className="text-xs font-medium text-muted-foreground">
                            Missing Keywords
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {selectedJob.evaluation.missingKeywords.map(
                              (keyword) => (
                                <Badge key={keyword} variant="warning">
                                  {keyword}
                                </Badge>
                              ),
                            )}
                          </div>
                        </div>
                      ) : null}

                      {selectedJob.evaluation.strengths.length > 0 ? (
                        <div className="space-y-1.5">
                          <p className="text-xs font-medium text-muted-foreground">
                            Strengths
                          </p>
                          <ul className="list-disc space-y-1 pl-4 text-xs text-foreground">
                            {selectedJob.evaluation.strengths.map(
                              (strength) => (
                                <li key={strength}>{strength}</li>
                              ),
                            )}
                          </ul>
                        </div>
                      ) : null}

                      {selectedJob.evaluation.suggestedEdits.length > 0 ? (
                        <div className="space-y-2">
                          <p className="text-xs font-medium text-muted-foreground">
                            Suggested CV Bullet Rewrites
                          </p>
                          <div className="space-y-2.5">
                            {selectedJob.evaluation.suggestedEdits.map(
                              (edit, index) => (
                                <div
                                  key={`${edit.section}-${index}`}
                                  className="rounded-lg border bg-background p-3 text-xs"
                                >
                                  <Badge variant="outline" className="mb-2">
                                    {edit.section}
                                  </Badge>
                                  <p className="text-muted-foreground line-through">
                                    {edit.current_bullet}
                                  </p>
                                  <p className="mt-1 font-medium text-emerald-800">
                                    {edit.recommended_bullet}
                                  </p>
                                  <p className="mt-1.5 text-[11px] text-muted-foreground">
                                    Why: {edit.rationale}
                                  </p>
                                </div>
                              ),
                            )}
                          </div>
                        </div>
                      ) : null}
                    </div>
                  ) : (
                    <div className="rounded-xl border border-dashed bg-zinc-50/40 p-4 text-xs text-muted-foreground">
                      Click <strong>Evaluate CV Fit</strong> above to compare
                      your Master CV against this job description using Gemini
                      structured outputs.
                    </div>
                  )}

                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold">Job Description</h3>
                      {translateMutation.isPending &&
                      translateMutation.variables === selectedJob.id ? (
                        <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Checking language &amp; translating...
                        </span>
                      ) : null}
                    </div>

                    {selectedJob.translatedDescription &&
                    selectedJob.originalLanguage &&
                    selectedJob.originalLanguage.toLowerCase() !== "english" ? (
                      <div className="flex flex-col gap-2 rounded-lg border border-blue-200 bg-blue-50/80 px-3.5 py-2.5 text-xs text-blue-900 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-center gap-2">
                          <Languages className="h-4 w-4 shrink-0 text-blue-600" />
                          <span>
                            {showOriginalDescription ? (
                              <>
                                Showing original{" "}
                                <strong>{selectedJob.originalLanguage}</strong>{" "}
                                job description.
                              </>
                            ) : (
                              <>
                                Automatically translated to English from{" "}
                                <strong>{selectedJob.originalLanguage}</strong>.
                              </>
                            )}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setShowOriginalDescription((prev) => !prev)
                          }
                          className="shrink-0 font-medium text-blue-700 underline underline-offset-2 hover:text-blue-900 cursor-pointer"
                        >
                          {showOriginalDescription
                            ? "Show English translation"
                            : "Show original"}
                        </button>
                      </div>
                    ) : null}

                    <div className="whitespace-pre-wrap text-sm leading-relaxed text-zinc-700">
                      {(!showOriginalDescription &&
                        selectedJob.translatedDescription) ||
                        selectedJob.rawDescription ||
                        "No full job description text was provided by the ATS feed. Open the original posting link above."}
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      )}
      {tailorModalOpen && selectedJob ? (
        <TailorCvModal
          job={selectedJob}
          initialLatex={tailoredDrafts[selectedJob.id]?.latex}
          initialSummary={tailoredDrafts[selectedJob.id]?.summary}
          onSaveDraft={(jobId, latex, summary) =>
            setTailoredDrafts((prev) => ({
              ...prev,
              [jobId]: { latex, summary },
            }))
          }
          onClose={() => setTailorModalOpen(false)}
        />
      ) : null}
    </div>
  );
}
