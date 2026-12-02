ALTER TABLE "opportunities" ADD COLUMN "played" text;--> statement-breakpoint
ALTER TABLE "opportunities" ADD COLUMN "puzzle" jsonb;--> statement-breakpoint
ALTER TABLE "opportunities" ADD COLUMN "status" text DEFAULT 'new' NOT NULL;--> statement-breakpoint
ALTER TABLE "opportunities" ADD COLUMN "times_seen" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "opportunities" ADD COLUMN "times_fixed" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "opportunities" ADD COLUMN "next_due_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "opportunities" ADD COLUMN "card" jsonb;