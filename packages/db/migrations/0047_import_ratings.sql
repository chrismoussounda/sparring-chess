ALTER TABLE "imports" ADD COLUMN "ratings" jsonb;--> statement-breakpoint
ALTER TABLE "imports" ADD COLUMN "ratings_at" timestamp with time zone;