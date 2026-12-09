DROP INDEX "coach_messages_comment_idx";--> statement-breakpoint
ALTER TABLE "coach_messages" ADD COLUMN "style" text DEFAULT 'neutral' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "coach_messages_comment_idx" ON "coach_messages" USING btree ("game_id","ply","lang","style") WHERE "coach_messages"."role" = 'comment';