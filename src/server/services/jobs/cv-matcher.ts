import type { TargetRolesConfig } from "@/server/db/schema";

export const MIN_CV_MATCH_SCORE = 25;
export const MIN_TITLE_ONLY_CV_MATCH_SCORE = 16;

const SHORT_TECHNICAL_TERMS = new Set([
  "ai",
  "ml",
  "bi",
  "qa",
  "ui",
  "ux",
  "pm",
  "hr",
  "pr",
  "go",
  "js",
  "ts",
  "c#",
  "c++",
  "r",
]);

const STOPWORDS = new Set([
  "the",
  "and",
  "with",
  "for",
  "from",
  "that",
  "this",
  "have",
  "has",
  "had",
  "was",
  "were",
  "been",
  "being",
  "will",
  "would",
  "could",
  "should",
  "can",
  "may",
  "might",
  "must",
  "are",
  "not",
  "but",
  "you",
  "your",
  "our",
  "their",
  "they",
  "them",
  "she",
  "her",
  "his",
  "him",
  "its",
  "who",
  "whom",
  "whose",
  "what",
  "which",
  "when",
  "where",
  "while",
  "how",
  "why",
  "all",
  "any",
  "both",
  "each",
  "few",
  "more",
  "most",
  "other",
  "some",
  "such",
  "only",
  "own",
  "same",
  "than",
  "too",
  "very",
  "just",
  "also",
  "into",
  "onto",
  "over",
  "under",
  "about",
  "above",
  "below",
  "after",
  "before",
  "between",
  "during",
  "through",
  "within",
  "without",
  "across",
  "around",
  "per",
  "via",
  "etc",
  // Generic CV / JD filler words
  "work",
  "worked",
  "working",
  "experience",
  "experienced",
  "role",
  "roles",
  "position",
  "team",
  "teams",
  "company",
  "companies",
  "organization",
  "business",
  "project",
  "projects",
  "skill",
  "skills",
  "education",
  "summary",
  "profile",
  "objective",
  "responsibilities",
  "responsibility",
  "requirements",
  "requirement",
  "qualifications",
  "years",
  "year",
  "month",
  "months",
  "present",
  "current",
  "currently",
  "strong",
  "excellent",
  "proven",
  "ability",
  "using",
  "used",
  "use",
  "including",
  "include",
  "included",
  "based",
  "high",
  "new",
  "well",
  "good",
  "great",
  "key",
  "various",
  "multiple",
  "several",
  "help",
  "helped",
  "helping",
  "support",
  "supported",
  "supporting",
  "ensure",
  "ensuring",
  "manage",
  "managed",
  "managing",
  "lead",
  "led",
  "leading",
  "develop",
  "developed",
  "developing",
  "build",
  "built",
  "building",
  "create",
  "created",
  "creating",
  "drive",
  "driven",
  "driving",
  "improve",
  "improved",
  "improving",
  "deliver",
  "delivered",
  "delivering",
  "collaborate",
  "collaborated",
  "collaborating",
  "collaboration",
  "partner",
  "partnered",
  "cross",
  "functional",
  "email",
  "phone",
  "address",
  "linkedin",
  "github",
  "website",
  "portfolio",
  "references",
  "available",
  "upon",
  "request",
  "january",
  "february",
  "march",
  "april",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
  "jan",
  "feb",
  "mar",
  "apr",
  "jun",
  "jul",
  "aug",
  "sep",
  "sept",
  "oct",
  "nov",
  "dec",
  "degree",
  "bachelor",
  "master",
  "university",
  "college",
  "school",
  "language",
  "languages",
  "english",
  "fluent",
  "native",
]);

export interface CvMatchProfile {
  hasContent: boolean;
  targetRolePhrases: string[];
  targetRoleTokens: Set<string>;
  cvBigrams: Set<string>;
  cvKeywords: Set<string>;
  preferredLocations: string[];
  remoteOnly: boolean;
}

export interface JobCvMatchResult {
  score: number;
  matchedKeywords: string[];
}

function stripMarkdownAndUrls(text: string): string {
  return text
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b/gi, " ")
    .replace(/[#*_`~>|[\]()]/g, " ");
}

function tokenizeText(text: string): string[] {
  const cleaned = stripMarkdownAndUrls(text).toLowerCase();
  const rawTokens = cleaned.match(/(?:c\+\+|c#|[\p{L}][\p{L}0-9+#.-]*)/gu);
  if (!rawTokens) {
    return [];
  }

  const tokens: string[] = [];
  for (const raw of rawTokens) {
    const token = raw.replace(/^[.-]+|[.-]+$/g, "");
    if (!token) continue;
    if (/^\d+$/.test(token)) continue;
    if (token.length < 3 && !SHORT_TECHNICAL_TERMS.has(token)) continue;
    if (STOPWORDS.has(token)) continue;
    tokens.push(token);
  }
  return tokens;
}

function extractBigrams(tokens: string[]): string[] {
  const bigrams: string[] = [];
  for (let i = 0; i < tokens.length - 1; i += 1) {
    const a = tokens[i];
    const b = tokens[i + 1];
    if (!a || !b || a === b) continue;
    bigrams.push(`${a} ${b}`);
  }
  return bigrams;
}

export function buildCvMatchProfile(
  masterCvMarkdown: string,
  targetRolesJson: TargetRolesConfig,
): CvMatchProfile {
  const trimmedCv = masterCvMarkdown.trim();
  const targetRolePhrases = targetRolesJson.roles
    .map((role) => role.trim().toLowerCase())
    .filter((role) => role.length >= 2);

  const targetRoleTokens = new Set<string>();
  for (const phrase of targetRolePhrases) {
    for (const token of tokenizeText(phrase)) {
      targetRoleTokens.add(token);
    }
  }

  const cvTokens = tokenizeText(trimmedCv);
  const tokenFreq = new Map<string, number>();
  for (const token of cvTokens) {
    tokenFreq.set(token, (tokenFreq.get(token) ?? 0) + 1);
  }

  // Keep the top 140 most frequent distinct CV terms so huge CVs stay focused
  const topCvKeywords = Array.from(tokenFreq.entries())
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
    .slice(0, 140)
    .map(([token]) => token);

  const bigramFreq = new Map<string, number>();
  for (const bigram of extractBigrams(cvTokens)) {
    bigramFreq.set(bigram, (bigramFreq.get(bigram) ?? 0) + 1);
  }

  const topCvBigrams = Array.from(bigramFreq.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 80)
    .map(([bigram]) => bigram);

  const preferredLocations = targetRolesJson.locations
    .map((loc) => loc.trim().toLowerCase())
    .filter((loc) => loc.length >= 2);

  const hasContent =
    topCvKeywords.length > 0 || targetRolePhrases.length > 0;

  return {
    hasContent,
    targetRolePhrases,
    targetRoleTokens,
    cvBigrams: new Set(topCvBigrams),
    cvKeywords: new Set(topCvKeywords),
    preferredLocations,
    remoteOnly: targetRolesJson.remoteOnly,
  };
}

export function scoreJobAgainstCv(
  job: {
    title: string;
    location: string;
    rawDescription: string;
    translatedDescription: string | null;
  },
  profile: CvMatchProfile,
): JobCvMatchResult {
  if (!profile.hasContent) {
    return { score: 0, matchedKeywords: [] };
  }

  const titleLower = job.title.toLowerCase();
  const descriptionText = (
    job.translatedDescription ?? job.rawDescription
  ).trim();
  const descriptionLower = descriptionText.toLowerCase();
  const locationLower = job.location.toLowerCase();

  const titleTokens = new Set(tokenizeText(job.title));
  const titleBigrams = new Set(extractBigrams(tokenizeText(job.title)));
  const descTokens = new Set(tokenizeText(descriptionText));
  const descBigrams = new Set(extractBigrams(tokenizeText(descriptionText)));

  let score = 0;
  const matchedKeywords: string[] = [];
  const seenMatches = new Set<string>();

  const recordMatch = (term: string): void => {
    const key = term.toLowerCase();
    if (!seenMatches.has(key)) {
      seenMatches.add(key);
      matchedKeywords.push(term);
    }
  };

  // 1. Target role phrase & token matches in job title
  let targetTitlePoints = 0;
  for (const phrase of profile.targetRolePhrases) {
    if (titleLower.includes(phrase)) {
      targetTitlePoints += 35;
      recordMatch(phrase);
    }
  }
  for (const token of profile.targetRoleTokens) {
    if (titleTokens.has(token)) {
      targetTitlePoints += 14;
      recordMatch(token);
    }
  }
  score += Math.min(targetTitlePoints, 42);

  // 2. CV bigram & keyword matches in job title
  let cvTitlePoints = 0;
  for (const bigram of titleBigrams) {
    if (profile.cvBigrams.has(bigram)) {
      cvTitlePoints += 18;
      recordMatch(bigram);
    }
  }
  for (const token of titleTokens) {
    if (profile.cvKeywords.has(token)) {
      cvTitlePoints += 11;
      recordMatch(token);
    }
  }
  score += Math.min(cvTitlePoints, 34);

  // 3. Target role phrases & CV bigrams in description
  let descPhrasePoints = 0;
  for (const phrase of profile.targetRolePhrases) {
    if (descriptionLower.includes(phrase)) {
      descPhrasePoints += 12;
      recordMatch(phrase);
    }
  }
  for (const bigram of descBigrams) {
    if (profile.cvBigrams.has(bigram)) {
      descPhrasePoints += 6;
      recordMatch(bigram);
    }
  }
  score += Math.min(descPhrasePoints, 28);

  // 4. Distinct CV keyword overlap in description
  let descKeywordPoints = 0;
  for (const token of descTokens) {
    if (profile.cvKeywords.has(token)) {
      descKeywordPoints += 3.5;
      recordMatch(token);
    }
  }
  score += Math.min(descKeywordPoints, 42);

  // 5. Soft location / remote boost (only adds to already-matching roles)
  if (score > 0) {
    if (
      profile.preferredLocations.some(
        (loc) => locationLower.includes(loc) || titleLower.includes(loc),
      )
    ) {
      score += 8;
    }
    if (
      profile.remoteOnly &&
      (locationLower.includes("remote") || titleLower.includes("remote"))
    ) {
      score += 6;
    }
  }

  return {
    score: Math.min(100, Math.round(score)),
    matchedKeywords: matchedKeywords.slice(0, 6),
  };
}

export function passesCvFilter(params: {
  cvMatchScore: number;
  hasDescription: boolean;
  geminiFitScore: number | null;
}): boolean {
  if (params.geminiFitScore !== null && params.geminiFitScore >= 60) {
    return true;
  }

  const threshold = params.hasDescription
    ? MIN_CV_MATCH_SCORE
    : MIN_TITLE_ONLY_CV_MATCH_SCORE;

  return params.cvMatchScore >= threshold;
}
