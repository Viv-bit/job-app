import { GoogleGenAI, Type, type Schema } from "@google/genai";
import { z } from "zod";
import { withExponentialBackoff } from "@/server/lib/retry";

const emailClassificationSchema = z.object({
  matched_company_name: z.string(),
  classified_status: z.enum([
    "application_confirmation",
    "assessment_invite",
    "interview_invite",
    "rejection",
    "offer",
    "unrelated",
  ]),
  confidence: z.number().min(0).max(1),
  summary: z.string(),
});

export type EmailClassificationResult = z.infer<
  typeof emailClassificationSchema
>;

const EMAIL_CLASSIFICATION_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    matched_company_name: {
      type: Type.STRING,
      description:
        "Name of the tracked company this email is about, or empty string if unrelated.",
    },
    classified_status: {
      type: Type.STRING,
      enum: [
        "application_confirmation",
        "assessment_invite",
        "interview_invite",
        "rejection",
        "offer",
        "unrelated",
      ],
      description: "The recruiting stage signaled by this email.",
    },
    confidence: {
      type: Type.NUMBER,
      description: "Confidence score between 0.0 and 1.0.",
    },
    summary: {
      type: Type.STRING,
      description: "One-sentence factual summary of the email update.",
    },
  },
  required: [
    "matched_company_name",
    "classified_status",
    "confidence",
    "summary",
  ],
};

export async function classifyRecruiterEmail(params: {
  sender: string;
  subject: string;
  bodySnippet: string;
  trackedCompanyNames: string[];
}): Promise<EmailClassificationResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }

  const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
  const ai = new GoogleGenAI({ apiKey });

  const prompt = [
    "You classify incoming emails for a job application tracker.",
    "Determine whether this email is a job application update for one of the tracked companies.",
    "Tracked companies:",
    params.trackedCompanyNames.join(", "),
    "",
    "Classification guide:",
    "- application_confirmation: automated receipt acknowledging an application was received.",
    "- assessment_invite: coding test, take-home assignment, HackerRank/CodeSignal/Codility invite.",
    "- interview_invite: recruiter screen, scheduling link, technical/onsite interview invitation.",
    "- rejection: candidate will not be moving forward.",
    "- offer: verbal or written job offer.",
    "- unrelated: marketing, newsletters, receipts, or anything not about a job application to a tracked company.",
    "",
    `From: ${params.sender}`,
    `Subject: ${params.subject}`,
    `Snippet: ${params.bodySnippet.slice(0, 2000)}`,
  ].join("\n");

  const responseText = await withExponentialBackoff(async () => {
    const response = await ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        temperature: 0.1,
        responseMimeType: "application/json",
        responseSchema: EMAIL_CLASSIFICATION_SCHEMA,
      },
    });

    const text = response.text;
    if (!text) {
      throw new Error("Gemini returned an empty email classification.");
    }
    return text;
  });

  let parsed: unknown;
  try {
    parsed = JSON.parse(responseText);
  } catch {
    throw new Error("Gemini returned malformed JSON for email classification.");
  }

  return emailClassificationSchema.parse(parsed);
}
