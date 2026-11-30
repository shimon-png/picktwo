ALTER TABLE "user" ADD COLUMN "guest_device_id" text;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "user_guest_device" ON "user" ("guest_device_id") WHERE "guest_device_id" IS NOT NULL;
