ALTER TABLE "vision_scores" ADD COLUMN "created_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
UPDATE "vision_scores" SET "created_at" = "updated_at";
