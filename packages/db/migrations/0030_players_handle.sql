ALTER TABLE "players" ALTER COLUMN "chesscom_username" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN "handle" text;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN "origin" text DEFAULT 'chesscom' NOT NULL;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN "display_name" text;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN "level" text DEFAULT 'standard' NOT NULL;--> statement-breakpoint
UPDATE "players" SET "handle" = "chesscom_username", "display_name" = "chesscom_username";--> statement-breakpoint
ALTER TABLE "players" ALTER COLUMN "handle" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "players" ALTER COLUMN "display_name" SET NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "players_handle_key" ON "players" USING btree ("handle");
