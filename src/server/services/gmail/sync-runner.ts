import {
  getEncryptedGmailRefreshToken,
  getExistingGmailMessageIds,
  insertEmailEventIdempotent,
  listActiveJobsForEmailSync,
  type ActiveTrackedJobForEmail,
} from "@/server/db/queries/emails";
import { updateJobStatus } from "@/server/db/queries/jobs";
import type { Job } from "@/server/db/schema";
import { decryptSecret } from "@/server/lib/crypto";
import { getAllowedUserEmail } from "@/server/lib/env";
import { classifyRecruiterEmail } from "@/server/services/ai/email-classifier";
import { createGmailApiClient } from "@/server/services/gmail/client";

const KNOWN_ATS_MAILERS = [
  "greenhouse-mail.io",
  "ashbyhq.com",
  "lever.co",
];

const CONFIDENCE_THRESHOLD = 0.8;

export interface GmailSyncSummary {
  activeTrackedJobs: number;
  messagesScanned: number;
  newEventsRecorded: number;
  statusUpdatesApplied: number;
}

function mapClassifiedStatusToJobStage(
  classifiedStatus: string,
): Job["status"] | null {
  switch (classifiedStatus) {
    case "assessment_invite":
      return "assessment";
    case "interview_invite":
      return "interviewing";
    case "rejection":
      return "rejected";
    case "offer":
      return "offer";
    default:
      return null;
  }
}

function buildDeterministicGmailQueries(
  activeJobs: ActiveTrackedJobForEmail[],
): string[] {
  const earliestAppliedMs = activeJobs.reduce<number>((min, item) => {
    const ts = item.appliedAt?.getTime();
    if (!ts) return min;
    return ts < min ? ts : min;
  }, Date.now() - 30 * 24 * 60 * 60 * 1000);

  const afterUnix = Math.max(0, Math.floor(earliestAppliedMs / 1000) - 3600);

  const uniqueCompanies = new Map<string, { name: string; domain: string }>();
  for (const job of activeJobs) {
    if (!uniqueCompanies.has(job.companyDomain)) {
      uniqueCompanies.set(job.companyDomain, {
        name: job.companyName,
        domain: job.companyDomain,
      });
    }
  }

  const clauses: string[] = [];
  for (const company of uniqueCompanies.values()) {
    const safeName = company.name.replace(/"/g, "");
    clauses.push(`from:@${company.domain}`);
    if (safeName.length >= 2) {
      clauses.push(`subject:"${safeName}"`);
    }
  }

  for (const mailer of KNOWN_ATS_MAILERS) {
    clauses.push(`from:@${mailer}`);
  }

  const queries: string[] = [];
  const chunkSize = 15;
  for (let i = 0; i < clauses.length; i += chunkSize) {
    const chunk = clauses.slice(i, i + chunkSize);
    queries.push(`(${chunk.join(" OR ")}) after:${afterUnix}`);
  }

  return queries;
}

function matchJobDeterministically(params: {
  sender: string;
  subject: string;
  matchedCompanyName: string;
  activeJobs: ActiveTrackedJobForEmail[];
}): ActiveTrackedJobForEmail | null {
  const senderLower = params.sender.toLowerCase();
  const subjectLower = params.subject.toLowerCase();
  const llmCompanyLower = params.matchedCompanyName.trim().toLowerCase();

  for (const job of params.activeJobs) {
    if (senderLower.includes(`@${job.companyDomain.toLowerCase()}`)) {
      return job;
    }
  }

  if (llmCompanyLower) {
    for (const job of params.activeJobs) {
      const nameLower = job.companyName.toLowerCase();
      if (
        nameLower === llmCompanyLower ||
        nameLower.includes(llmCompanyLower) ||
        llmCompanyLower.includes(nameLower)
      ) {
        return job;
      }
    }
  }

  for (const job of params.activeJobs) {
    if (subjectLower.includes(job.companyName.toLowerCase())) {
      return job;
    }
  }

  return null;
}

export async function runGmailEmailSync(): Promise<GmailSyncSummary> {
  const ownerEmail = getAllowedUserEmail();
  const encryptedToken = await getEncryptedGmailRefreshToken(ownerEmail);

  if (!encryptedToken) {
    throw new Error(
      "Gmail is not connected. Connect your Gmail account in Settings first.",
    );
  }

  const activeJobs = await listActiveJobsForEmailSync();
  if (activeJobs.length === 0) {
    return {
      activeTrackedJobs: 0,
      messagesScanned: 0,
      newEventsRecorded: 0,
      statusUpdatesApplied: 0,
    };
  }

  const refreshToken = decryptSecret(encryptedToken);
  const gmail = createGmailApiClient(refreshToken);
  const queries = buildDeterministicGmailQueries(activeJobs);

  const candidateIds = new Set<string>();
  for (const q of queries) {
    const listRes = await gmail.users.messages.list({
      userId: "me",
      q,
      maxResults: 25,
    });

    for (const msg of listRes.data.messages ?? []) {
      if (msg.id) {
        candidateIds.add(msg.id);
      }
    }
  }

  const allIds = Array.from(candidateIds);
  const existingIds = await getExistingGmailMessageIds(allIds);
  const newIds = allIds.filter((id) => !existingIds.has(id));

  const trackedCompanyNames = Array.from(
    new Set(activeJobs.map((job) => job.companyName)),
  );

  let newEventsRecorded = 0;
  let statusUpdatesApplied = 0;

  for (const messageId of newIds) {
    const detailRes = await gmail.users.messages.get({
      userId: "me",
      id: messageId,
      format: "metadata",
      metadataHeaders: ["From", "Subject", "Date"],
    });

    const headers = detailRes.data.payload?.headers ?? [];
    const sender =
      headers.find((h) => h.name?.toLowerCase() === "from")?.value ?? "";
    const subject =
      headers.find((h) => h.name?.toLowerCase() === "subject")?.value ?? "";
    const snippet = detailRes.data.snippet ?? "";
    const internalDateMs = detailRes.data.internalDate
      ? Number(detailRes.data.internalDate)
      : Date.now();
    const receivedAt = Number.isFinite(internalDateMs)
      ? new Date(internalDateMs)
      : new Date();

    const classification = await classifyRecruiterEmail({
      sender,
      subject,
      bodySnippet: snippet,
      trackedCompanyNames,
    });

    if (classification.classified_status === "unrelated") {
      continue;
    }

    const matchedJob = matchJobDeterministically({
      sender,
      subject,
      matchedCompanyName: classification.matched_company_name,
      activeJobs,
    });

    if (!matchedJob) {
      continue;
    }

    const inserted = await insertEmailEventIdempotent({
      jobId: matchedJob.jobId,
      gmailMessageId: messageId,
      sender,
      subject,
      snippet: classification.summary || snippet.slice(0, 300),
      classifiedStatus: classification.classified_status,
      confidence: classification.confidence,
      receivedAt,
    });

    if (inserted) {
      newEventsRecorded += 1;
    }

    if (classification.confidence >= CONFIDENCE_THRESHOLD) {
      const nextStage = mapClassifiedStatusToJobStage(
        classification.classified_status,
      );
      if (nextStage && nextStage !== matchedJob.status) {
        await updateJobStatus(matchedJob.jobId, nextStage);
        statusUpdatesApplied += 1;
      }
    }
  }

  return {
    activeTrackedJobs: activeJobs.length,
    messagesScanned: newIds.length,
    newEventsRecorded,
    statusUpdatesApplied,
  };
}
