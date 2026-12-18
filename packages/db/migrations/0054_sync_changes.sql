CREATE SEQUENCE "public"."sync_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;--> statement-breakpoint
CREATE TABLE "sync_changes" (
	"table_name" text NOT NULL,
	"row_key" jsonb NOT NULL,
	"player_id" uuid NOT NULL,
	"account_id" uuid,
	"deleted" boolean DEFAULT false NOT NULL,
	"changed_at" timestamp with time zone NOT NULL,
	"origin_device" text,
	"xid" "xid8" DEFAULT pg_current_xact_id() NOT NULL,
	"seq" bigint DEFAULT nextval('sync_seq') NOT NULL,
	CONSTRAINT "sync_changes_table_name_row_key_pk" PRIMARY KEY("table_name","row_key")
);
--> statement-breakpoint
CREATE INDEX "sync_changes_xid_seq_idx" ON "sync_changes" USING btree ("xid","seq");
