"use client";

import * as React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";

interface BulkIngestResponse {
  ingested: number;
  companies: Array<{
    id: string;
    name: string;
    domain: string;
    atsProvider: string;
  }>;
}

export function CompanyIngestion(): React.ReactElement {
  const queryClient = useQueryClient();
  const [rawText, setRawText] = React.useState("");
  const [feedback, setFeedback] = React.useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const ingestMutation = useMutation({
    mutationFn: async (text: string): Promise<BulkIngestResponse> => {
      const response = await fetch("/api/companies/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rawText: text }),
      });

      const data = (await response.json()) as BulkIngestResponse & {
        error?: string;
      };
      if (!response.ok) {
        throw new Error(data.error ?? "Failed to ingest companies.");
      }

      return data;
    },
    onSuccess: (data) => {
      const detectedCount = data.companies.filter(
        (c) => c.atsProvider !== "unknown",
      ).length;
      setFeedback({
        type: "success",
        message: `Saved ${data.ingested} ${data.ingested === 1 ? "company" : "companies"} (${detectedCount} ATS board${detectedCount === 1 ? "" : "s"} auto-detected).`,
      });
      setRawText("");
      void queryClient.invalidateQueries({ queryKey: ["companies"] });
    },
    onError: (error) => {
      setFeedback({
        type: "error",
        message:
          error instanceof Error ? error.message : "Failed to ingest companies.",
      });
    },
  });

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>): void {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setRawText(reader.result);
        setFeedback(null);
      }
    };
    reader.readAsText(file);
    event.target.value = "";
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (!rawText.trim()) return;
    setFeedback(null);
    ingestMutation.mutate(rawText);
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Bulk Company Ingestion</CardTitle>
            <CardDescription>
              Upload a CSV or paste one company per line (optional careers URL
              separated by a comma). Root domains and Greenhouse, Lever, or
              Ashby boards are probed automatically.
            </CardDescription>
          </div>
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.txt,text/csv,text/plain"
              className="hidden"
              onChange={handleFileChange}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="h-4 w-4" />
              Upload CSV
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4">
          <Textarea
            value={rawText}
            onChange={(event) => setRawText(event.target.value)}
            rows={5}
            placeholder={`Stripe, https://stripe.com/jobs\nLinear, https://jobs.ashbyhq.com/linear\nVercel\nDatadog`}
            disabled={ingestMutation.isPending}
          />

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-muted-foreground">
              Supports header rows like <code>name,careers_url</code>. Duplicate
              domains are safely merged.
            </p>
            <Button
              type="submit"
              disabled={!rawText.trim() || ingestMutation.isPending}
            >
              {ingestMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Probing ATS Endpoints...
                </>
              ) : (
                "Add & Probe Companies"
              )}
            </Button>
          </div>

          {feedback ? (
            <div
              className={
                feedback.type === "success"
                  ? "rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700"
                  : "rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
              }
            >
              {feedback.message}
            </div>
          ) : null}
        </form>
      </CardContent>
    </Card>
  );
}
