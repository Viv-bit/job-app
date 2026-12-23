import { and, desc, eq, gte, ilike, inArray, or, sql, type SQL } from "drizzle-orm";
import { getDb } from "@/server/db";
import {
  companies,
  cvEvaluations,
  emailEvents,
  jobs,
  type CvEvaluation,
  type EmailEvent,
  type Job,
  type NewJob,
  type SuggestedCvEdit,
} from "@/server/db/schema";
import {
  passesCvFilter,
  scoreJobAgainstCv,
  type CvMatchProfile,
} from "@/server/services/jobs/cv-matcher";

export type JobFeedFilter =
  | "cv_match"
  | "all"
  | "high_fit"
  | "new"
  | "shortlisted";

export interface JobWithCompanyAndEvaluation {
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
  status: Job["status"];
  appliedAt: Date | null;
  lastStatusUpdate: Date;
  createdAt: Date;
  cvMatchScore: number | null;
  matchedKeywords: string[];
  evaluation: {
    id: string;
    cvHash: string;
    fitScore: number;
    missingKeywords: string[];
    strengths: string[];
    suggestedEdits: SuggestedCvEdit[];
    createdAt: Date;
  } | null;
}

export async function insertJobsIdempotent(
  records: NewJob[],
): Promise<number> {
  if (records.length === 0) {
    return 0;
  }

  const db = getDb();
  const inserted = await db
    .insert(jobs)
    .values(records)
    .onConflictDoNothing()
    .returning({ id: jobs.id });

  return inserted.length;
}

export async function listJobsWithEvaluation(params: {
  filter: JobFeedFilter;
  search?: string;
  limit: number;
  offset: number;
  cvProfile?: CvMatchProfile;
  cvHash?: string | null;
}): Promise<{
  jobs: JobWithCompanyAndEvaluation[];
  total: number;
  totalBeforeCvFilter: number;
  hasMasterCv: boolean;
}> {
  const db = getDb();
  const hasMasterCv = Boolean(params.cvProfile?.hasContent);
  const applyCvFilter = params.filter === "cv_match" && hasMasterCv;
  const evalScopeCondition = params.cvHash
    ? eq(cvEvaluations.cvHash, params.cvHash)
    : sql`false`;

  const latestEvalSubquery = db
    .selectDistinctOn([cvEvaluations.jobId], {
      id: cvEvaluations.id,
      jobId: cvEvaluations.jobId,
      cvHash: cvEvaluations.cvHash,
      fitScore: cvEvaluations.fitScore,
      missingKeywordsJson: cvEvaluations.missingKeywordsJson,
      strengthsJson: cvEvaluations.strengthsJson,
      suggestedEditsJson: cvEvaluations.suggestedEditsJson,
      createdAt: cvEvaluations.createdAt,
    })
    .from(cvEvaluations)
    .where(evalScopeCondition)
    .orderBy(cvEvaluations.jobId, desc(cvEvaluations.createdAt))
    .as("latest_eval");

  const conditions: SQL[] = [];

  if (params.filter === "new") {
    conditions.push(eq(jobs.status, "new"));
  } else if (params.filter === "shortlisted") {
    conditions.push(eq(jobs.status, "shortlisted"));
  } else if (params.filter === "high_fit") {
    conditions.push(gte(latestEvalSubquery.fitScore, 80));
  }

  const trimmedSearch = params.search?.trim();
  if (trimmedSearch) {
    const pattern = `%${trimmedSearch}%`;
    const searchCond = or(
      ilike(jobs.title, pattern),
      ilike(jobs.location, pattern),
      ilike(companies.name, pattern),
    );
    if (searchCond) {
      conditions.push(searchCond);
    }
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const baseRowsQuery = db
    .select({
      job: jobs,
      companyName: companies.name,
      companyDomain: companies.domain,
      companyAtsProvider: companies.atsProvider,
      evalId: latestEvalSubquery.id,
      evalCvHash: latestEvalSubquery.cvHash,
      evalFitScore: latestEvalSubquery.fitScore,
      evalMissingKeywords: latestEvalSubquery.missingKeywordsJson,
      evalStrengths: latestEvalSubquery.strengthsJson,
      evalSuggestedEdits: latestEvalSubquery.suggestedEditsJson,
      evalCreatedAt: latestEvalSubquery.createdAt,
    })
    .from(jobs)
    .innerJoin(companies, eq(jobs.companyId, companies.id))
    .leftJoin(latestEvalSubquery, eq(latestEvalSubquery.jobId, jobs.id))
    .where(whereClause)
    .orderBy(
      desc(sql`coalesce(${latestEvalSubquery.fitScore}, -1)`),
      desc(jobs.createdAt),
    );

  const [rows, countRows] = await Promise.all([
    applyCvFilter
      ? baseRowsQuery
      : baseRowsQuery.limit(params.limit).offset(params.offset),
    db
      .select({
        total: sql<number>`count(*)::int`,
      })
      .from(jobs)
      .innerJoin(companies, eq(jobs.companyId, companies.id))
      .leftJoin(latestEvalSubquery, eq(latestEvalSubquery.jobId, jobs.id))
      .where(whereClause),
  ]);

  const totalBeforeCvFilter = countRows[0]?.total ?? 0;

  const mapped: JobWithCompanyAndEvaluation[] = rows.map((row) => {
    const cvMatch =
      params.cvProfile && hasMasterCv
        ? scoreJobAgainstCv(
            {
              title: row.job.title,
              location: row.job.location,
              rawDescription: row.job.rawDescription,
              translatedDescription: row.job.translatedDescription,
            },
            params.cvProfile,
          )
        : null;

    return {
      id: row.job.id,
      companyId: row.job.companyId,
      companyName: row.companyName,
      companyDomain: row.companyDomain,
      companyAtsProvider: row.companyAtsProvider,
      externalJobId: row.job.externalJobId,
      title: row.job.title,
      location: row.job.location,
      jobUrl: row.job.jobUrl,
      rawDescription: row.job.rawDescription,
      originalLanguage: row.job.originalLanguage,
      translatedDescription: row.job.translatedDescription,
      status: row.job.status,
      appliedAt: row.job.appliedAt,
      lastStatusUpdate: row.job.lastStatusUpdate,
      createdAt: row.job.createdAt,
      cvMatchScore: cvMatch ? cvMatch.score : null,
      matchedKeywords: cvMatch ? cvMatch.matchedKeywords : [],
      evaluation:
        row.evalId !== null &&
        row.evalCvHash !== null &&
        row.evalFitScore !== null &&
        row.evalCreatedAt !== null
          ? {
              id: row.evalId,
              cvHash: row.evalCvHash,
              fitScore: row.evalFitScore,
              missingKeywords: row.evalMissingKeywords ?? [],
              strengths: row.evalStrengths ?? [],
              suggestedEdits: row.evalSuggestedEdits ?? [],
              createdAt: row.evalCreatedAt,
            }
          : null,
    };
  });

  if (applyCvFilter) {
    const filtered = mapped
      .filter((job) =>
        passesCvFilter({
          cvMatchScore: job.cvMatchScore ?? 0,
          hasDescription: Boolean(
            (job.translatedDescription ?? job.rawDescription).trim(),
          ),
          geminiFitScore: job.evaluation?.fitScore ?? null,
        }),
      )
      .sort((a, b) => {
        const evalDiff =
          (b.evaluation?.fitScore ?? -1) - (a.evaluation?.fitScore ?? -1);
        if (evalDiff !== 0) return evalDiff;

        const cvDiff = (b.cvMatchScore ?? 0) - (a.cvMatchScore ?? 0);
        if (cvDiff !== 0) return cvDiff;

        return b.createdAt.getTime() - a.createdAt.getTime();
      });

    return {
      jobs: filtered.slice(params.offset, params.offset + params.limit),
      total: filtered.length,
      totalBeforeCvFilter,
      hasMasterCv,
    };
  }

  return {
    jobs: mapped,
    total: totalBeforeCvFilter,
    totalBeforeCvFilter,
    hasMasterCv,
  };
}

export async function getJobWithCompanyById(jobId: string): Promise<{
  job: Job;
  companyName: string;
  companyDomain: string;
} | null> {
  const db = getDb();
  const [row] = await db
    .select({
      job: jobs,
      companyName: companies.name,
      companyDomain: companies.domain,
    })
    .from(jobs)
    .innerJoin(companies, eq(jobs.companyId, companies.id))
    .where(eq(jobs.id, jobId))
    .limit(1);

  return row ?? null;
}

export async function getCachedCvEvaluation(
  jobId: string,
  cvHash: string,
): Promise<CvEvaluation | null> {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(cvEvaluations)
    .where(
      and(eq(cvEvaluations.jobId, jobId), eq(cvEvaluations.cvHash, cvHash)),
    )
    .limit(1);

  return existing ?? null;
}

export async function upsertCvEvaluation(params: {
  jobId: string;
  cvHash: string;
  fitScore: number;
  missingKeywords: string[];
  strengths: string[];
  suggestedEdits: SuggestedCvEdit[];
}): Promise<CvEvaluation> {
  const db = getDb();
  const [saved] = await db
    .insert(cvEvaluations)
    .values({
      jobId: params.jobId,
      cvHash: params.cvHash,
      fitScore: params.fitScore,
      missingKeywordsJson: params.missingKeywords,
      strengthsJson: params.strengths,
      suggestedEditsJson: params.suggestedEdits,
    })
    .onConflictDoUpdate({
      target: [cvEvaluations.jobId, cvEvaluations.cvHash],
      set: {
        fitScore: params.fitScore,
        missingKeywordsJson: params.missingKeywords,
        strengthsJson: params.strengths,
        suggestedEditsJson: params.suggestedEdits,
        createdAt: new Date(),
      },
    })
    .returning();

  if (!saved) {
    throw new Error("Failed to store CV evaluation.");
  }

  return saved;
}

export const TRACKED_STATUSES = [
  "applied",
  "assessment",
  "interviewing",
  "offer",
  "rejected",
] as const;

export type TrackedStatus = (typeof TRACKED_STATUSES)[number];

export interface TrackedApplication extends JobWithCompanyAndEvaluation {
  emailEvents: EmailEvent[];
}

export interface DashboardMetrics {
  totalDiscoveredJobs: number;
  highFitMatches: number;
  appliedCount: number;
  activeInterviews: number;
  trackedCompanies: number;
}

export async function updateJobStatus(
  jobId: string,
  status: Job["status"],
): Promise<Job | null> {
  const db = getDb();
  const now = new Date();

  const [updated] = await db
    .update(jobs)
    .set({
      status,
      lastStatusUpdate: now,
      ...(status === "applied"
        ? { appliedAt: sql`coalesce(${jobs.appliedAt}, ${now})` }
        : {}),
    })
    .where(eq(jobs.id, jobId))
    .returning();

  return updated ?? null;
}

export async function listTrackedApplications(
  cvHash?: string | null,
): Promise<TrackedApplication[]> {
  const db = getDb();
  const evalScopeCondition = cvHash
    ? eq(cvEvaluations.cvHash, cvHash)
    : sql`false`;

  const latestEvalSubquery = db
    .selectDistinctOn([cvEvaluations.jobId], {
      id: cvEvaluations.id,
      jobId: cvEvaluations.jobId,
      cvHash: cvEvaluations.cvHash,
      fitScore: cvEvaluations.fitScore,
      missingKeywordsJson: cvEvaluations.missingKeywordsJson,
      strengthsJson: cvEvaluations.strengthsJson,
      suggestedEditsJson: cvEvaluations.suggestedEditsJson,
      createdAt: cvEvaluations.createdAt,
    })
    .from(cvEvaluations)
    .where(evalScopeCondition)
    .orderBy(cvEvaluations.jobId, desc(cvEvaluations.createdAt))
    .as("latest_eval");

  const rows = await db
    .select({
      job: jobs,
      companyName: companies.name,
      companyDomain: companies.domain,
      companyAtsProvider: companies.atsProvider,
      evalId: latestEvalSubquery.id,
      evalCvHash: latestEvalSubquery.cvHash,
      evalFitScore: latestEvalSubquery.fitScore,
      evalMissingKeywords: latestEvalSubquery.missingKeywordsJson,
      evalStrengths: latestEvalSubquery.strengthsJson,
      evalSuggestedEdits: latestEvalSubquery.suggestedEditsJson,
      evalCreatedAt: latestEvalSubquery.createdAt,
    })
    .from(jobs)
    .innerJoin(companies, eq(jobs.companyId, companies.id))
    .leftJoin(latestEvalSubquery, eq(latestEvalSubquery.jobId, jobs.id))
    .where(inArray(jobs.status, [...TRACKED_STATUSES]))
    .orderBy(desc(jobs.lastStatusUpdate));

  const jobIds = rows.map((row) => row.job.id);
  const eventsByJobId = new Map<string, EmailEvent[]>();

  if (jobIds.length > 0) {
    const events = await db
      .select()
      .from(emailEvents)
      .where(inArray(emailEvents.jobId, jobIds))
      .orderBy(desc(emailEvents.receivedAt));

    for (const event of events) {
      const existing = eventsByJobId.get(event.jobId) ?? [];
      existing.push(event);
      eventsByJobId.set(event.jobId, existing);
    }
  }

  return rows.map((row) => ({
    id: row.job.id,
    companyId: row.job.companyId,
    companyName: row.companyName,
    companyDomain: row.companyDomain,
    companyAtsProvider: row.companyAtsProvider,
    externalJobId: row.job.externalJobId,
    title: row.job.title,
    location: row.job.location,
    jobUrl: row.job.jobUrl,
    rawDescription: row.job.rawDescription,
    originalLanguage: row.job.originalLanguage,
    translatedDescription: row.job.translatedDescription,
    status: row.job.status,
    appliedAt: row.job.appliedAt,
    lastStatusUpdate: row.job.lastStatusUpdate,
    createdAt: row.job.createdAt,
    cvMatchScore: null,
    matchedKeywords: [],
    evaluation:
      row.evalId !== null &&
      row.evalCvHash !== null &&
      row.evalFitScore !== null &&
      row.evalCreatedAt !== null
        ? {
            id: row.evalId,
            cvHash: row.evalCvHash,
            fitScore: row.evalFitScore,
            missingKeywords: row.evalMissingKeywords ?? [],
            strengths: row.evalStrengths ?? [],
            suggestedEdits: row.evalSuggestedEdits ?? [],
            createdAt: row.evalCreatedAt,
          }
        : null,
    emailEvents: eventsByJobId.get(row.job.id) ?? [],
  }));
}

export async function updateJobTranslation(params: {
  jobId: string;
  originalLanguage: string;
  translatedDescription: string | null;
}): Promise<Job | null> {
  const db = getDb();
  const [updated] = await db
    .update(jobs)
    .set({
      originalLanguage: params.originalLanguage,
      translatedDescription: params.translatedDescription,
    })
    .where(eq(jobs.id, params.jobId))
    .returning();

  return updated ?? null;
}

export async function getDashboardMetrics(
  cvHash?: string | null,
): Promise<DashboardMetrics> {
  const db = getDb();
  const evalScopeCondition = cvHash
    ? eq(cvEvaluations.cvHash, cvHash)
    : sql`false`;

  const latestEvalSubquery = db
    .selectDistinctOn([cvEvaluations.jobId], {
      jobId: cvEvaluations.jobId,
      fitScore: cvEvaluations.fitScore,
    })
    .from(cvEvaluations)
    .where(evalScopeCondition)
    .orderBy(cvEvaluations.jobId, desc(cvEvaluations.createdAt))
    .as("latest_eval");

  const [jobCounts, highFitCounts, companyCounts] = await Promise.all([
    db
      .select({
        total: sql<number>`count(*)::int`,
        applied: sql<number>`count(*) filter (where ${jobs.status} in ('applied', 'assessment', 'interviewing', 'offer', 'rejected'))::int`,
        activeInterviews: sql<number>`count(*) filter (where ${jobs.status} in ('assessment', 'interviewing'))::int`,
      })
      .from(jobs),
    db
      .select({
        highFit: sql<number>`count(*)::int`,
      })
      .from(latestEvalSubquery)
      .where(gte(latestEvalSubquery.fitScore, 80)),
    db
      .select({
        total: sql<number>`count(*)::int`,
      })
      .from(companies),
  ]);

  return {
    totalDiscoveredJobs: jobCounts[0]?.total ?? 0,
    highFitMatches: highFitCounts[0]?.highFit ?? 0,
    appliedCount: jobCounts[0]?.applied ?? 0,
    activeInterviews: jobCounts[0]?.activeInterviews ?? 0,
    trackedCompanies: companyCounts[0]?.total ?? 0,
  };
}
