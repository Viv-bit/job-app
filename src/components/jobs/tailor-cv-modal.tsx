"use client";

import * as React from "react";
import { useMutation } from "@tanstack/react-query";
import {
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  FileCode2,
  FileText,
  Loader2,
  RefreshCw,
  Sparkles,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { SuggestedCvEdit } from "@/server/db/schema";

interface TailorCvApiResponse {
  latex: string;
  summaryOfChanges: string[];
}

export interface TailorCvModalJob {
  id: string;
  title: string;
  companyName: string;
  evaluation: {
    fitScore: number;
    missingKeywords: string[];
    strengths: string[];
    suggestedEdits: SuggestedCvEdit[];
  } | null;
}

interface PreviewBlock {
  type: "title" | "subtitle" | "section" | "split" | "bullet" | "paragraph";
  text: string;
  rightText?: string;
}

function cleanLatexInlineForPreview(raw: string): string {
  return raw
    .replace(/\\href\{[^{}]*\}\{([^{}]*)\}/g, "$1")
    .replace(/\\url\{([^{}]*)\}/g, "$1")
    .replace(/\\(?:textbf|textit|emph|underline|textsc)\{([^{}]*)\}/g, "$1")
    .replace(/\\(?:LARGE|Large|large|Huge|huge|small|normalsize|bfseries|itshape|noindent|centering)\b/g, "")
    .replace(/\\textbar\b/g, "|")
    .replace(/\\&/g, "&")
    .replace(/\\%/g, "%")
    .replace(/\\\$/g, "$")
    .replace(/\\_/g, "_")
    .replace(/\\#/g, "#")
    .replace(/---/g, "—")
    .replace(/--/g, "–")
    .replace(/[{}]/g, "")
    .replace(/\\\\(?:\[[^\]]*\])?/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function parseLatexForPreview(latex: string): PreviewBlock[] {
  const beginIdx = latex.indexOf("\\begin{document}");
  const endIdx = latex.lastIndexOf("\\end{document}");
  const body =
    beginIdx !== -1
      ? latex.slice(
          beginIdx + "\\begin{document}".length,
          endIdx !== -1 ? endIdx : undefined,
        )
      : latex;

  const blocks: PreviewBlock[] = [];
  let inCenter = false;
  let seenTitle = false;

  for (const rawLine of body.split(/\r?\n/)) {
    const line = rawLine.replace(/(?<!\\)%.*$/, "").trim();
    if (!line) continue;

    if (/^\\begin\{center\}/.test(line)) {
      inCenter = true;
      continue;
    }
    if (/^\\end\{center\}/.test(line)) {
      inCenter = false;
      continue;
    }
    if (
      /^\\(?:begin|end)\{(?:itemize|enumerate|document|minipage|tabular\*?)\}/.test(
        line,
      ) ||
      /^\\(?:hrule|vspace|hspace|pagestyle|thispagestyle|smallskip|medskip|bigskip)/.test(
        line,
      )
    ) {
      continue;
    }

    if (inCenter) {
      for (const part of line.split(/\\\\(?:\[[^\]]*\])?/)) {
        const cleaned = cleanLatexInlineForPreview(part);
        if (!cleaned) continue;
        if (!seenTitle) {
          seenTitle = true;
          blocks.push({ type: "title", text: cleaned });
        } else {
          blocks.push({ type: "subtitle", text: cleaned });
        }
      }
      continue;
    }

    const sectionMatch = line.match(/^\\(?:sub)?section\*?\{(.+)\}$/);
    if (sectionMatch) {
      const cleaned = cleanLatexInlineForPreview(sectionMatch[1] ?? "");
      if (cleaned) blocks.push({ type: "section", text: cleaned });
      continue;
    }

    const itemMatch = line.match(/^\\item(?:\[[^\]]*\])?\s*(.*)$/);
    if (itemMatch) {
      const cleaned = cleanLatexInlineForPreview(itemMatch[1] ?? "");
      if (cleaned) blocks.push({ type: "bullet", text: cleaned });
      continue;
    }

    if (line.includes("\\hfill")) {
      const [left, ...right] = line.split("\\hfill");
      const leftText = cleanLatexInlineForPreview(left ?? "");
      const rightText = cleanLatexInlineForPreview(right.join(" "));
      if (leftText || rightText) {
        blocks.push({ type: "split", text: leftText, rightText });
      }
      continue;
    }

    const cleaned = cleanLatexInlineForPreview(line);
    if (cleaned) {
      blocks.push({ type: "paragraph", text: cleaned });
    }
  }

  return blocks;
}

export function TailorCvModal({
  job,
  initialLatex,
  initialSummary,
  onSaveDraft,
  onClose,
}: {
  job: TailorCvModalJob;
  initialLatex?: string;
  initialSummary?: string[];
  onSaveDraft: (jobId: string, latex: string, summary: string[]) => void;
  onClose: () => void;
}): React.ReactElement {
  const [latex, setLatex] = React.useState(initialLatex ?? "");
  const [summaryOfChanges, setSummaryOfChanges] = React.useState<string[]>(
    initialSummary ?? [],
  );
  const [activeTab, setActiveTab] = React.useState<"editor" | "preview">(
    "editor",
  );
  const [copied, setCopied] = React.useState(false);
  const [exportError, setExportError] = React.useState<string | null>(null);
  const [downloadingFormat, setDownloadingFormat] = React.useState<
    "pdf" | "docx" | null
  >(null);
  const autoTriggeredRef = React.useRef(false);

  const fileSlug = `${job.companyName}-${job.title}-cv`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);

  const tailorMutation = useMutation({
    mutationFn: async (): Promise<TailorCvApiResponse> => {
      const response = await fetch(`/api/jobs/${job.id}/tailor-cv`, {
        method: "POST",
      });
      const payload = (await response.json()) as TailorCvApiResponse & {
        error?: string;
      };
      if (!response.ok) {
        throw new Error(
          payload.error ?? "Failed to generate tailored LaTeX CV.",
        );
      }
      return payload;
    },
    onSuccess: (result) => {
      setLatex(result.latex);
      setSummaryOfChanges(result.summaryOfChanges);
      onSaveDraft(job.id, result.latex, result.summaryOfChanges);
    },
  });

  React.useEffect(() => {
    if (!initialLatex && !autoTriggeredRef.current) {
      autoTriggeredRef.current = true;
      tailorMutation.mutate();
    }
  }, [initialLatex, tailorMutation]);

  function handleLatexChange(value: string): void {
    setLatex(value);
    onSaveDraft(job.id, value, summaryOfChanges);
  }

  async function handleExport(format: "pdf" | "docx"): Promise<void> {
    if (!latex.trim()) return;
    setExportError(null);
    setDownloadingFormat(format);

    try {
      const response = await fetch("/api/cv/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          latex,
          format,
          fileName: fileSlug || "tailored-cv",
        }),
      });

      if (!response.ok) {
        const errPayload = (await response.json().catch(() => ({}))) as {
          error?: string;
        };
        throw new Error(
          errPayload.error ?? `Failed to export ${format.toUpperCase()}.`,
        );
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${fileSlug || "tailored-cv"}.${format}`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      setExportError(
        error instanceof Error ? error.message : "Download failed.",
      );
    } finally {
      setDownloadingFormat(null);
    }
  }

  function handleDownloadTex(): void {
    if (!latex.trim()) return;
    const blob = new Blob([latex], { type: "application/x-tex;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${fileSlug || "tailored-cv"}.tex`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  async function handleCopyLatex(): Promise<void> {
    if (!latex.trim()) return;
    try {
      await navigator.clipboard.writeText(latex);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setExportError("Could not copy to clipboard.");
    }
  }

  const previewBlocks = React.useMemo(
    () => (activeTab === "preview" ? parseLatexForPreview(latex) : []),
    [activeTab, latex],
  );

  const suggestedEdits = job.evaluation?.suggestedEdits ?? [];
  const missingKeywords = job.evaluation?.missingKeywords ?? [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border bg-background shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b px-4 py-3.5 sm:px-6">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold sm:text-lg">
                Tailored ATS CV (LaTeX)
              </h2>
              {job.evaluation ? (
                <Badge variant="outline">{job.evaluation.fitScore}% fit</Badge>
              ) : null}
            </div>
            <p className="mt-0.5 truncate text-xs text-muted-foreground sm:text-sm">
              {job.title} — {job.companyName}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={tailorMutation.isPending}
              onClick={() => tailorMutation.mutate()}
            >
              {tailorMutation.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">Regenerate</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onClose}
              aria-label="Close modal"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="grid gap-5 lg:grid-cols-12">
            {/* Left: Proposed Edits & Summary */}
            <div className="space-y-4 lg:col-span-4">
              {summaryOfChanges.length > 0 ? (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3.5">
                  <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-emerald-900">
                    <Sparkles className="h-3.5 w-3.5" />
                    Applied Tailoring Changes
                  </p>
                  <ul className="list-disc space-y-1 pl-4 text-xs text-emerald-900/90">
                    {summaryOfChanges.map((item, idx) => (
                      <li key={`${item}-${idx}`}>{item}</li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {missingKeywords.length > 0 ? (
                <div className="rounded-lg border bg-zinc-50/70 p-3.5">
                  <p className="mb-2 text-xs font-semibold text-foreground">
                    Target Keywords
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {missingKeywords.map((kw) => (
                      <Badge key={kw} variant="warning" className="text-[11px]">
                        {kw}
                      </Badge>
                    ))}
                  </div>
                </div>
              ) : null}

              <div className="rounded-lg border bg-zinc-50/70 p-3.5">
                <p className="mb-2 text-xs font-semibold text-foreground">
                  Proposed CV Edits ({suggestedEdits.length})
                </p>
                {suggestedEdits.length > 0 ? (
                  <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
                    {suggestedEdits.map((edit, idx) => (
                      <div
                        key={`${edit.section}-${idx}`}
                        className="rounded-md border bg-background p-2.5 text-xs"
                      >
                        <Badge variant="outline" className="mb-1.5 text-[10px]">
                          {edit.section}
                        </Badge>
                        <p className="text-muted-foreground line-through">
                          {edit.current_bullet}
                        </p>
                        <p className="mt-1 font-medium text-emerald-800">
                          {edit.recommended_bullet}
                        </p>
                        <p className="mt-1 text-[11px] text-muted-foreground">
                          {edit.rationale}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Tailored directly from your Master CV and this job
                    description. Run <strong>Evaluate CV Fit</strong> first if
                    you also want bullet-by-bullet diff rationales listed here.
                  </p>
                )}
              </div>
            </div>

            {/* Right: Editable LaTeX + Formatted Preview */}
            <div className="flex flex-col space-y-3 lg:col-span-8">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex rounded-md border bg-muted/40 p-0.5">
                  <Button
                    type="button"
                    size="sm"
                    variant={activeTab === "editor" ? "secondary" : "ghost"}
                    onClick={() => setActiveTab("editor")}
                  >
                    <Code2 className="h-3.5 w-3.5" />
                    Edit LaTeX
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={activeTab === "preview" ? "secondary" : "ghost"}
                    onClick={() => setActiveTab("preview")}
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Preview
                  </Button>
                </div>

                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={!latex.trim()}
                  onClick={() => void handleCopyLatex()}
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy LaTeX
                    </>
                  )}
                </Button>
              </div>

              {tailorMutation.isPending ? (
                <div className="flex min-h-[24rem] flex-col items-center justify-center gap-3 rounded-lg border border-dashed bg-zinc-50/50 p-6 text-center">
                  <Loader2 className="h-6 w-6 animate-spin text-primary" />
                  <div className="space-y-1">
                    <p className="text-sm font-medium">
                      Generating tailored ATS LaTeX CV...
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Applying proposed edits to your Master CV for{" "}
                      {job.companyName}.
                    </p>
                  </div>
                </div>
              ) : tailorMutation.isError ? (
                <div className="space-y-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                  <p>
                    {tailorMutation.error instanceof Error
                      ? tailorMutation.error.message
                      : "Failed to generate tailored CV."}
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => tailorMutation.mutate()}
                  >
                    Try Again
                  </Button>
                </div>
              ) : activeTab === "editor" ? (
                <div className="space-y-1.5">
                  <Textarea
                    value={latex}
                    onChange={(event) => handleLatexChange(event.target.value)}
                    rows={22}
                    spellCheck={false}
                    className="min-h-[24rem] font-mono text-xs leading-relaxed"
                    placeholder="\\documentclass[11pt,a4paper]{article}..."
                  />
                  <p className="text-[11px] text-muted-foreground">
                    Edit freely—your changes are reflected immediately in both
                    the Preview and exported PDF / DOCX / .tex files.
                  </p>
                </div>
              ) : (
                <div className="min-h-[24rem] max-h-[30rem] overflow-y-auto rounded-lg border bg-white p-6 font-serif text-zinc-900 shadow-inner">
                  {previewBlocks.length === 0 ? (
                    <p className="font-sans text-xs text-muted-foreground">
                      Nothing to preview yet.
                    </p>
                  ) : (
                    <div className="space-y-2 text-sm leading-snug">
                      {previewBlocks.map((block, idx) => {
                        if (block.type === "title") {
                          return (
                            <h3
                              key={idx}
                              className="text-center text-xl font-bold tracking-tight"
                            >
                              {block.text}
                            </h3>
                          );
                        }
                        if (block.type === "subtitle") {
                          return (
                            <p
                              key={idx}
                              className="text-center text-xs text-zinc-600"
                            >
                              {block.text}
                            </p>
                          );
                        }
                        if (block.type === "section") {
                          return (
                            <h4
                              key={idx}
                              className="mt-4 border-b border-zinc-400 pb-0.5 text-xs font-bold uppercase tracking-wider"
                            >
                              {block.text}
                            </h4>
                          );
                        }
                        if (block.type === "split") {
                          return (
                            <div
                              key={idx}
                              className="mt-2 flex flex-wrap items-baseline justify-between gap-2 text-xs font-semibold"
                            >
                              <span>{block.text}</span>
                              {block.rightText ? (
                                <span className="font-normal italic text-zinc-600">
                                  {block.rightText}
                                </span>
                              ) : null}
                            </div>
                          );
                        }
                        if (block.type === "bullet") {
                          return (
                            <div
                              key={idx}
                              className="flex gap-2 pl-3 text-xs leading-relaxed"
                            >
                              <span className="select-none">•</span>
                              <span>{block.text}</span>
                            </div>
                          );
                        }
                        return (
                          <p key={idx} className="text-xs leading-relaxed">
                            {block.text}
                          </p>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-col gap-2 border-t bg-zinc-50/70 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          {exportError ? (
            <p className="text-xs text-red-700">{exportError}</p>
          ) : (
            <p className="text-xs text-muted-foreground">
              ATS-friendly single-column selectable text export
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!latex.trim() || downloadingFormat !== null}
              onClick={handleDownloadTex}
            >
              <FileCode2 className="h-4 w-4" />
              .tex
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!latex.trim() || downloadingFormat !== null}
              onClick={() => void handleExport("docx")}
            >
              {downloadingFormat === "docx" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FileText className="h-4 w-4" />
              )}
              Download DOCX
            </Button>

            <Button
              type="button"
              size="sm"
              disabled={!latex.trim() || downloadingFormat !== null}
              onClick={() => void handleExport("pdf")}
            >
              {downloadingFormat === "pdf" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              Download PDF
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
