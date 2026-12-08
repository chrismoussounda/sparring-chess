ALTER TABLE "players" ADD COLUMN "coach_support" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN "coach_support_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "bot_games" ADD COLUMN "warnings" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
UPDATE "players" SET "coach_support" = 3 WHERE "level" = 'new';
