import { GoogleGenAI, Type, type Schema } from "@google/genai";
import { z } from "zod";
import type { SuggestedCvEdit } from "@/server/db/schema";
import { withExponentialBackoff } from "@/server/lib/retry";

const tailorCvOutputSchema = z.object({
  latex: z.string().min(50),
  summary_of_changes: z.array(z.string()).default([]),
});

export interface TailorCvResult {
  latex: string;
  summaryOfChanges: string[];
}

const GEMINI_TAILOR_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    latex: {
      type: Type.STRING,
      description:
        "Complete, compilable, single-column ATS-friendly LaTeX (.tex) resume document starting with \\documentclass and ending with \\end{document}.",
    },
    summary_of_changes: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description:
        "3 to 6 short bullet points summarizing the key tailoring improvements applied.",
    },
  },
  required: ["latex", "summary_of_changes"],
};

export async function generateTailoredLatexCv(params: {
  companyName: string;
  jobTitle: string;
  jobDescription: string;
  masterCvMarkdown: string;
  missingKeywords: string[];
  suggestedEdits: SuggestedCvEdit[];
}): Promise<TailorCvResult> {
  const trimmedCv = params.masterCvMarkdown.trim();
  if (!trimmedCv) {
    throw new Error(
      "Master CV is empty. Add your Master CV in Settings before tailoring.",
    );
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }

  const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
  const ai = new GoogleGenAI({ apiKey });

  const formattedEdits =
    params.suggestedEdits.length > 0
      ? params.suggestedEdits
          .map(
            (edit, idx) =>
              `${idx + 1}. [${edit.section}] Replace "${edit.current_bullet}" with "${edit.recommended_bullet}" (Reason: ${edit.rationale})`,
          )
          .join("\n")
      : "No pre-computed edits; tailor phrasing directly to align with the job description.";

  const formattedKeywords =
    params.missingKeywords.length > 0
      ? params.missingKeywords.join(", ")
      : "None specified";

  const prompt = [
    "You are an expert technical recruiter and ATS resume writer.",
    "Rewrite and tailor the candidate's Master CV into a clean, single-column, ATS-optimized LaTeX (.tex) resume for the target role.",
    "",
    "STRICT RULES:",
    "1. NEVER fabricate employers, job titles, degrees, dates, metrics, or skills not grounded in the Master CV.",
    "2. Apply the proposed bullet rewrites and weave in relevant keywords naturally where truthful.",
    "3. Output clean, standard LaTeX using \\documentclass[11pt,a4paper]{article} with standard packages (geometry, enumitem, hyperref, titlesec).",
    "4. Structure the document cleanly for both pdflatex/Overleaf AND deterministic PDF export:",
    "   - Header inside \\begin{center} ... \\end{center} with {\\LARGE \\textbf{Full Name}} \\\\ and contact line separated by |.",
    "   - Major sections using \\section*{Summary}, \\section*{Experience}, \\section*{Skills}, \\section*{Education}, etc.",
    "   - Each role/education header on one line using: \\textbf{Role or Degree} --- \\textit{Organization} \\hfill Date Range",
    "   - Bullet points inside \\begin{itemize} ... \\item ... \\end{itemize}.",
    "   - Avoid complex custom macros, tables, multi-column layouts, or graphics so ATS parsers read 100% of the text cleanly.",
    "   - Properly escape special LaTeX characters (\\&, \\%, \\$, \\_, \\#).",
    "",
    `Target Company: ${params.companyName}`,
    `Target Role: ${params.jobTitle}`,
    `Priority Keywords to Incorporate (where truthful): ${formattedKeywords}`,
    "",
    "=== PROPOSED EDITS TO APPLY ===",
    formattedEdits,
    "",
    "=== TARGET JOB DESCRIPTION ===",
    params.jobDescription.slice(0, 12_000),
    "",
    "=== MASTER CV ===",
    trimmedCv.slice(0, 16_000),
  ].join("\n");

  const responseText = await withExponentialBackoff(async () => {
    const response = await ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        temperature: 0.2,
        responseMimeType: "application/json",
        responseSchema: GEMINI_TAILOR_SCHEMA,
      },
    });

    const text = response.text;
    if (!text) {
      throw new Error("Gemini returned an empty response.");
    }
    return text;
  });

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(responseText);
  } catch {
    throw new Error("Gemini returned malformed JSON.");
  }

  const validated = tailorCvOutputSchema.parse(parsedJson);

  return {
    latex: validated.latex.trim(),
    summaryOfChanges: validated.summary_of_changes,
  };
}
