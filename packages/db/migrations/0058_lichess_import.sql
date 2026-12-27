ALTER TABLE "imports" ADD COLUMN "oldest_game_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "imports" ADD COLUMN "complete" boolean DEFAULT false NOT NULL;