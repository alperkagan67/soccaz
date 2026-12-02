ALTER TABLE "users" ADD COLUMN "profile_guest_visible" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "profile_guest_decided_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_guest_visible_needs_public" CHECK (not "users"."profile_guest_visible" or "users"."profile_public");