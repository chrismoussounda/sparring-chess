CREATE TABLE "online_sync" (
	"account_id" uuid PRIMARY KEY NOT NULL,
	"device" uuid DEFAULT gen_random_uuid() NOT NULL,
	"pull_cursor" text,
	"push_cursor" text,
	"backup_at" timestamp with time zone,
	"accepted_at" timestamp with time zone,
	"handles" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"renames" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"merged_at" timestamp with time zone,
	"synced_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN "chesscom_linked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN "lichess_linked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "online_sync" ADD CONSTRAINT "online_sync_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;