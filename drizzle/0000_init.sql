CREATE TABLE "baseline_prior" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"profile_id" uuid NOT NULL,
	"sleep_mean" real NOT NULL,
	"sleep_sd" real NOT NULL,
	"load_mean" real NOT NULL,
	"load_sd" real NOT NULL,
	"source" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "buddies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"profile_id" uuid NOT NULL,
	"name" text NOT NULL,
	"contact_label" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "checkins" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"profile_id" uuid NOT NULL,
	"week_index" integer NOT NULL,
	"answers" jsonb NOT NULL,
	"heaviness" real NOT NULL,
	"exam_week" boolean NOT NULL
);
--> statement-breakpoint
CREATE TABLE "consents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"profile_id" uuid NOT NULL,
	"items" jsonb NOT NULL,
	"recipient_label" text NOT NULL,
	"granted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "drift_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"profile_id" uuid NOT NULL,
	"week_index" integer NOT NULL,
	"drift" real NOT NULL,
	"state" text NOT NULL,
	"reason" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "imported_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"profile_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"content" jsonb NOT NULL,
	"deleted_at" timestamp with time zone,
	"label" text DEFAULT '' NOT NULL,
	"prior" jsonb
);
--> statement-breakpoint
CREATE TABLE "nudges" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"profile_id" uuid NOT NULL,
	"week_index" integer NOT NULL,
	"kind" text NOT NULL,
	"shown_at" timestamp with time zone DEFAULT now() NOT NULL,
	"response" text,
	"text" text DEFAULT '' NOT NULL,
	"helper" text,
	"day" text DEFAULT '' NOT NULL,
	"responded_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "participant_weeks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"participant_id" text NOT NULL,
	"week_index" integer NOT NULL,
	"sleep" real NOT NULL,
	"load" real NOT NULL,
	"exam_week" boolean NOT NULL,
	"raw" jsonb NOT NULL,
	"sleep_hours" real,
	"sleep_quality" integer,
	"sleep_amount" integer
);
--> statement-breakpoint
CREATE TABLE "participants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"external_id" text NOT NULL,
	"source" text NOT NULL,
	"archetype" text
);
--> statement-breakpoint
CREATE TABLE "profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"first_name" text NOT NULL,
	"mode" text NOT NULL,
	"demo_participant_id" text,
	"onboarding_step" integer DEFAULT 1 NOT NULL,
	"onboarding_completed_at" timestamp with time zone,
	"baseline_survey" jsonb,
	"prep_note" text DEFAULT '' NOT NULL,
	"prompt_dismissed_at" timestamp with time zone,
	"prompt_dismissed_drift" real,
	"prompt_dismissed_week" integer
);
--> statement-breakpoint
CREATE TABLE "replay_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"participant_id" text,
	"week_index" integer DEFAULT 1 NOT NULL,
	"playing" boolean DEFAULT false NOT NULL,
	"speed" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "participants_external_id_idx" ON "participants" USING btree ("external_id");