CREATE TYPE "public"."ats_provider" AS ENUM('greenhouse', 'lever', 'ashby', 'web_search', 'unknown');--> statement-breakpoint
CREATE TYPE "public"."company_source" AS ENUM('uploaded', 'ai_discovered');--> statement-breakpoint
CREATE TYPE "public"."email_classified_status" AS ENUM('application_confirmation', 'assessment_invite', 'interview_invite', 'rejection', 'offer', 'unrelated');--> statement-breakpoint
CREATE TYPE "public"."job_status" AS ENUM('new', 'shortlisted', 'applied', 'assessment', 'interviewing', 'rejected', 'offer', 'archived');--> statement-breakpoint
CREATE TABLE "companies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"domain" text NOT NULL,
	"careers_url" text,
	"ats_provider" "ats_provider" DEFAULT 'unknown' NOT NULL,
	"ats_board_token" text,
	"source" "company_source" DEFAULT 'uploaded' NOT NULL,
	"last_scraped_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "companies_domain_unique" UNIQUE("domain")
);
--> statement-breakpoint
CREATE TABLE "cv_evaluations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_id" uuid NOT NULL,
	"cv_hash" text NOT NULL,
	"fit_score" integer NOT NULL,
	"missing_keywords_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"strengths_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"suggested_edits_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "email_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_id" uuid NOT NULL,
	"gmail_message_id" text NOT NULL,
	"sender" text NOT NULL,
	"subject" text NOT NULL,
	"snippet" text NOT NULL,
	"classified_status" "email_classified_status" NOT NULL,
	"confidence" real NOT NULL,
	"received_at" timestamp with time zone NOT NULL,
	CONSTRAINT "email_events_gmail_message_id_unique" UNIQUE("gmail_message_id")
);
--> statement-breakpoint
CREATE TABLE "jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"external_job_id" text NOT NULL,
	"title" text NOT NULL,
	"location" text DEFAULT '' NOT NULL,
	"job_url" text NOT NULL,
	"raw_description" text DEFAULT '' NOT NULL,
	"status" "job_status" DEFAULT 'new' NOT NULL,
	"applied_at" timestamp with time zone,
	"last_status_update" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "jobs_job_url_unique" UNIQUE("job_url")
);
--> statement-breakpoint
CREATE TABLE "user_profile" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"master_cv_markdown" text DEFAULT '' NOT NULL,
	"target_roles_json" jsonb DEFAULT '{"roles":[],"locations":[],"remoteOnly":false}'::jsonb NOT NULL,
	"gmail_refresh_token_encrypted" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_profile_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "cv_evaluations" ADD CONSTRAINT "cv_evaluations_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_events" ADD CONSTRAINT "email_events_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "cv_evaluations_job_cv_hash_idx" ON "cv_evaluations" USING btree ("job_id","cv_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "jobs_company_external_id_idx" ON "jobs" USING btree ("company_id","external_job_id");