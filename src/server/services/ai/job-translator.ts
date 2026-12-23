import { GoogleGenAI, Type, type Schema } from "@google/genai";
import { z } from "zod";
import { updateJobTranslation } from "@/server/db/queries/jobs";
import { withExponentialBackoff } from "@/server/lib/retry";

const translationOutputSchema = z.object({
  original_language: z.string().trim().min(1),
  is_english: z.boolean(),
  translated_description: z.string(),
});

export interface TranslateJobResult {
  cached: boolean;
  originalLanguage: string;
  translatedDescription: string | null;
}

const GEMINI_TRANSLATION_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    original_language: {
      type: Type.STRING,
      description:
        "Human-readable English name of the primary language of the job description (e.g., 'Dutch', 'German', 'French', 'English').",
    },
    is_english: {
      type: Type.BOOLEAN,
      description:
        "True if the job description is already predominantly written in English and does not need translation.",
    },
    translated_description: {
      type: Type.STRING,
      description:
        "Complete, accurate, natural English translation of the job description preserving paragraph breaks, headings, and bullet points. Return an empty string if is_english is true.",
    },
  },
  required: ["original_language", "is_english", "translated_description"],
};

const ENGLISH_STOPWORDS = new Set([
  "the",
  "and",
  "with",
  "you",
  "will",
  "our",
  "for",
  "are",
  "that",
  "this",
  "from",
  "your",
  "have",
  "work",
  "team",
  "experience",
  "role",
  "about",
  "what",
  "who",
  "we",
  "their",
  "skills",
  "responsibilities",
  "requirements",
]);

const NON_ENGLISH_MARKERS = new Set([
  // Dutch
  "wij",
  "voor",
  "met",
  "een",
  "zijn",
  "het",
  "bij",
  "naar",
  "jij",
  "jouw",
  "functie",
  "werkzaamheden",
  "zoeken",
  "binnen",
  "onze",
  "waar",
  "waarom",
  "hoe",
  "beschikbaar",
  "solliciteren",
  "vacature",
  // German
  "und",
  "für",
  "wir",
  "sie",
  "oder",
  "auch",
  "ein",
  "eine",
  "einen",
  "unser",
  "unsere",
  "ihre",
  "deine",
  "aufgaben",
  "bieten",
  "suchen",
  "stellenbeschreibung",
  "bewerben",
  // French
  "nous",
  "vous",
  "pour",
  "avec",
  "dans",
  "les",
  "des",
  "notre",
  "votre",
  "chez",
  "poste",
  "missions",
  "recherchons",
  "candidature",
  // Spanish
  "para",
  "con",
  "los",
  "las",
  "nuestro",
  "nuestra",
  "sobre",
  "puesto",
  "requisitos",
  "buscamos",
]);

const NON_LATIN_SCRIPT_REGEX =
  /[\u0400-\u04FF\u0600-\u06FF\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/;

export function isClearlyEnglish(text: string): boolean {
  if (NON_LATIN_SCRIPT_REGEX.test(text)) {
    return false;
  }

  const words = text.toLowerCase().match(/\p{L}+/gu);
  if (!words || words.length < 40) {
    return false;
  }

  let englishHits = 0;
  let nonEnglishHits = 0;

  for (const word of words) {
    if (ENGLISH_STOPWORDS.has(word)) {
      englishHits += 1;
    }
    if (NON_ENGLISH_MARKERS.has(word)) {
      nonEnglishHits += 1;
    }
  }

  const englishRatio = englishHits / words.length;
  return englishHits >= 12 && englishRatio >= 0.12 && nonEnglishHits === 0;
}

export async function translateJobDescriptionIfNeeded(params: {
  jobId: string;
  title: string;
  rawDescription: string;
  existingOriginalLanguage: string | null;
  existingTranslatedDescription: string | null;
}): Promise<TranslateJobResult> {
  if (params.existingOriginalLanguage) {
    return {
      cached: true,
      originalLanguage: params.existingOriginalLanguage,
      translatedDescription: params.existingTranslatedDescription,
    };
  }

  const trimmed = params.rawDescription.trim();
  if (!trimmed) {
    return {
      cached: true,
      originalLanguage: "English",
      translatedDescription: null,
    };
  }

  // Deterministic fast-path: skip LLM call if clearly English
  if (isClearlyEnglish(trimmed)) {
    await updateJobTranslation({
      jobId: params.jobId,
      originalLanguage: "English",
      translatedDescription: null,
    });

    return {
      cached: false,
      originalLanguage: "English",
      translatedDescription: null,
    };
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }

  const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
  const ai = new GoogleGenAI({ apiKey });

  const prompt = [
    "Detect the primary language of the following job description.",
    "If it is NOT predominantly in English, translate the full job description into clear, natural English while preserving headings, paragraph breaks, and bullet points.",
    "Do not summarize or omit details. Keep company names, product names, and technical terms accurate.",
    "If it is already predominantly in English, set is_english to true, original_language to 'English', and translated_description to an empty string.",
    "",
    `Job Title: ${params.title}`,
    "",
    "=== JOB DESCRIPTION ===",
    trimmed.slice(0, 24_000),
  ].join("\n");

  const responseText = await withExponentialBackoff(async () => {
    const response = await ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        temperature: 0.1,
        responseMimeType: "application/json",
        responseSchema: GEMINI_TRANSLATION_SCHEMA,
      },
    });

    const text = response.text;
    if (!text) {
      throw new Error("Gemini returned an empty translation response.");
    }
    return text;
  });

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(responseText);
  } catch {
    throw new Error("Gemini returned malformed JSON for translation.");
  }

  const validated = translationOutputSchema.parse(parsedJson);
  const isEnglish =
    validated.is_english ||
    validated.original_language.toLowerCase() === "english";

  const originalLanguage = isEnglish ? "English" : validated.original_language;
  const translatedDescription =
    isEnglish || !validated.translated_description.trim()
      ? null
      : validated.translated_description.trim();

  await updateJobTranslation({
    jobId: params.jobId,
    originalLanguage,
    translatedDescription,
  });

  return {
    cached: false,
    originalLanguage,
    translatedDescription,
  };
}
