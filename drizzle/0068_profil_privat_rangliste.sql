ALTER TABLE "users" ALTER COLUMN "profile_public" SET DEFAULT false;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "rankings_visible" boolean DEFAULT true NOT NULL;