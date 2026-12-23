import { createHash } from "crypto";
import { GoogleGenAI, Type, type Schema } from "@google/genai";
import { z } from "zod";
import {
  getCachedCvEvaluation,
  upsertCvEvaluation,
} from "@/server/db/queries/jobs";
import type { SuggestedCvEdit } from "@/server/db/schema";
import { withExponentialBackoff } from "@/server/lib/retry";

const cvEvaluationOutputSchema = z.object({
  fit_score: z.number().int().min(0).max(100),
  missing_keywords: z.array(z.string()).default([]),
  strengths: z.array(z.string()).default([]),
  suggested_edits: z
    .array(
      z.object({
        section: z.string(),
        current_bullet: z.string(),
        recommended_bullet: z.string(),
        rationale: z.string(),
      }),
    )
    .default([]),
});

export type CvEvaluationPayload = z.infer<typeof cvEvaluationOutputSchema>;

export interface EvaluateCvResult {
  cached: boolean;
  evaluation: {
    id: string;
    jobId: string;
    cvHash: string;
    fitScore: number;
    missingKeywords: string[];
    strengths: string[];
    suggestedEdits: SuggestedCvEdit[];
    createdAt: Date;
  };
}

const GEMINI_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    fit_score: {
      type: Type.INTEGER,
      description:
        "Overall candidate fit score from 0 to 100 based strictly on evidence in the CV versus the job description.",
    },
    missing_keywords: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description:
        "Important technical skills, tools, or domain terms present in the JD but missing or under-emphasized in the CV.",
    },
    strengths: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description:
        "Concrete areas where the candidate's CV strongly matches the role requirements.",
    },
    suggested_edits: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          section: {
            type: Type.STRING,
            description: "CV section name (e.g. Experience, Summary, Skills).",
          },
          current_bullet: {
            type: Type.STRING,
            description:
              "Existing bullet or phrasing from the CV, or '(Add new bullet)' if missing.",
          },
          recommended_bullet: {
            type: Type.STRING,
            description:
              "Truthful, sharper rewrite incorporating relevant keywords without fabricating experience.",
          },
          rationale: {
            type: Type.STRING,
            description:
              "Brief explanation of how this edit closes a gap in the JD.",
          },
        },
        required: [
          "section",
          "current_bullet",
          "recommended_bullet",
          "rationale",
        ],
      },
    },
  },
  required: ["fit_score", "missing_keywords", "strengths", "suggested_edits"],
};

export function hashMasterCv(masterCvMarkdown: string): string {
  return createHash("sha256").update(masterCvMarkdown.trim()).digest("hex");
}

export async function evaluateCvAgainstJob(params: {
  jobId: string;
  companyName: string;
  jobTitle: string;
  jobDescription: string;
  masterCvMarkdown: string;
  forceRefresh?: boolean;
}): Promise<EvaluateCvResult> {
  const trimmedCv = params.masterCvMarkdown.trim();
  if (!trimmedCv) {
    throw new Error(
      "Master CV is empty. Add your Master CV in Settings before running an evaluation.",
    );
  }

  const cvHash = hashMasterCv(trimmedCv);

  if (!params.forceRefresh) {
    const cached = await getCachedCvEvaluation(params.jobId, cvHash);
    if (cached) {
      return {
        cached: true,
        evaluation: {
          id: cached.id,
          jobId: cached.jobId,
          cvHash: cached.cvHash,
          fitScore: cached.fitScore,
          missingKeywords: cached.missingKeywordsJson,
          strengths: cached.strengthsJson,
          suggestedEdits: cached.suggestedEditsJson,
          createdAt: cached.createdAt,
        },
      };
    }
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }

  const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
  const ai = new GoogleGenAI({ apiKey });

  const prompt = [
    "You are an expert technical recruiter and CV optimization coach.",
    "Compare the candidate's Master CV against the target Job Description.",
    "Rules:",
    "- Be realistic and grounded strictly in the CV; never invent experience.",
    "- Keep missing_keywords concise (up to 12 terms).",
    "- Keep strengths concise (3 to 6 points).",
    "- Provide 3 to 6 high-impact suggested_edits.",
    "",
    `Company: ${params.companyName}`,
    `Role: ${params.jobTitle}`,
    "",
    "=== JOB DESCRIPTION ===",
    params.jobDescription.slice(0, 16_000),
    "",
    "=== MASTER CV (MARKDOWN) ===",
    trimmedCv.slice(0, 16_000),
  ].join("\n");

  const responseText = await withExponentialBackoff(async () => {
    const response = await ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        temperature: 0.2,
        responseMimeType: "application/json",
        responseSchema: GEMINI_RESPONSE_SCHEMA,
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

  const validated = cvEvaluationOutputSchema.parse(parsedJson);

  const saved = await upsertCvEvaluation({
    jobId: params.jobId,
    cvHash,
    fitScore: validated.fit_score,
    missingKeywords: validated.missing_keywords,
    strengths: validated.strengths,
    suggestedEdits: validated.suggested_edits,
  });

  return {
    cached: false,
    evaluation: {
      id: saved.id,
      jobId: saved.jobId,
      cvHash: saved.cvHash,
      fitScore: saved.fitScore,
      missingKeywords: saved.missingKeywordsJson,
      strengths: saved.strengthsJson,
      suggestedEdits: saved.suggestedEditsJson,
      createdAt: saved.createdAt,
    },
  };
}
