CREATE TABLE IF NOT EXISTS "app_error" (
	"id" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"source" text NOT NULL,
	"kind" text NOT NULL,
	"code" text,
	"status" integer,
	"message" text NOT NULL,
	"path" text,
	"fingerprint" text NOT NULL,
	"user_id" text,
	"device_id" text,
	"release" text,
	"meta" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "error_issue" (
	"fingerprint" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"source" text NOT NULL,
	"kind" text NOT NULL,
	"path" text,
	"status" text DEFAULT 'NEW' NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	"first_seen" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen" timestamp with time zone DEFAULT now() NOT NULL,
	"fixed_at" timestamp with time zone,
	"last_alert_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "app_error_created" ON "app_error" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "app_error_fp_created" ON "app_error" USING btree ("fingerprint","created_at");