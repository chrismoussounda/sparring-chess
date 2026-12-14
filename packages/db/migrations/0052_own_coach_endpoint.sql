ALTER TABLE "accounts" ADD COLUMN "coach_base_url" text;--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "coach_model_fast" text;--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "coach_model_deep" text;--> statement-breakpoint
UPDATE "accounts" SET "coach_key" = NULL, "coach_key_hint" = NULL WHERE "coach_key" IS NOT NULL;
