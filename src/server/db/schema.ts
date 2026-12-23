import {
  integer,
  jsonb,
  pgEnum,
  pgTable,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export interface TargetRolesConfig {
  roles: string[];
  locations: string[];
  remoteOnly: boolean;
}

export interface SuggestedCvEdit {
  section: string;
  current_bullet: string;
  recommended_bullet: string;
  rationale: string;
}

export const atsProviderEnum = pgEnum("ats_provider", [
  "greenhouse",
  "lever",
  "ashby",
  "web_search",
  "unknown",
]);

export const companySourceEnum = pgEnum("company_source", [
  "uploaded",
  "ai_discovered",
]);

export const jobStatusEnum = pgEnum("job_status", [
  "new",
  "shortlisted",
  "applied",
  "assessment",
  "interviewing",
  "rejected",
  "offer",
  "archived",
]);

export const emailClassifiedStatusEnum = pgEnum("email_classified_status", [
  "application_confirmation",
  "assessment_invite",
  "interview_invite",
  "rejection",
  "offer",
  "unrelated",
]);

export const userProfile = pgTable("user_profile", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: text("email").notNull().unique(),
  masterCvMarkdown: text("master_cv_markdown").notNull().default(""),
  targetRolesJson: jsonb("target_roles_json")
    .$type<TargetRolesConfig>()
    .notNull()
    .default({ roles: [], locations: [], remoteOnly: false }),
  gmailRefreshTokenEncrypted: text("gmail_refresh_token_encrypted"),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const companies = pgTable("companies", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  domain: text("domain").notNull().unique(),
  careersUrl: text("careers_url"),
  atsProvider: atsProviderEnum("ats_provider").notNull().default("unknown"),
  atsBoardToken: text("ats_board_token"),
  source: companySourceEnum("source").notNull().default("uploaded"),
  lastScrapedAt: timestamp("last_scraped_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const jobs = pgTable(
  "jobs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    externalJobId: text("external_job_id").notNull(),
    title: text("title").notNull(),
    location: text("location").notNull().default(""),
    jobUrl: text("job_url").notNull().unique(),
    rawDescription: text("raw_description").notNull().default(""),
    originalLanguage: text("original_language"),
    translatedDescription: text("translated_description"),
    status: jobStatusEnum("status").notNull().default("new"),
    appliedAt: timestamp("applied_at", { withTimezone: true }),
    lastStatusUpdate: timestamp("last_status_update", { withTimezone: true })
      .defaultNow()
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("jobs_company_external_id_idx").on(
      table.companyId,
      table.externalJobId,
    ),
  ],
);

export const cvEvaluations = pgTable(
  "cv_evaluations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    jobId: uuid("job_id")
      .notNull()
      .references(() => jobs.id, { onDelete: "cascade" }),
    cvHash: text("cv_hash").notNull(),
    fitScore: integer("fit_score").notNull(),
    missingKeywordsJson: jsonb("missing_keywords_json")
      .$type<string[]>()
      .notNull()
      .default([]),
    strengthsJson: jsonb("strengths_json")
      .$type<string[]>()
      .notNull()
      .default([]),
    suggestedEditsJson: jsonb("suggested_edits_json")
      .$type<SuggestedCvEdit[]>()
      .notNull()
      .default([]),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("cv_evaluations_job_cv_hash_idx").on(
      table.jobId,
      table.cvHash,
    ),
  ],
);

export const emailEvents = pgTable("email_events", {
  id: uuid("id").defaultRandom().primaryKey(),
  jobId: uuid("job_id")
    .notNull()
    .references(() => jobs.id, { onDelete: "cascade" }),
  gmailMessageId: text("gmail_message_id").notNull().unique(),
  sender: text("sender").notNull(),
  subject: text("subject").notNull(),
  snippet: text("snippet").notNull(),
  classifiedStatus: emailClassifiedStatusEnum("classified_status").notNull(),
  confidence: real("confidence").notNull(),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull(),
});

export type UserProfile = typeof userProfile.$inferSelect;
export type NewUserProfile = typeof userProfile.$inferInsert;

export type Company = typeof companies.$inferSelect;
export type NewCompany = typeof companies.$inferInsert;

export type Job = typeof jobs.$inferSelect;
export type NewJob = typeof jobs.$inferInsert;

export type CvEvaluation = typeof cvEvaluations.$inferSelect;
export type NewCvEvaluation = typeof cvEvaluations.$inferInsert;

export type EmailEvent = typeof emailEvents.$inferSelect;
export type NewEmailEvent = typeof emailEvents.$inferInsert;
