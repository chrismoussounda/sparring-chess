CREATE TABLE "learn_syncs" (
	"player_id" uuid NOT NULL,
	"sync_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "learn_syncs_player_id_sync_id_pk" PRIMARY KEY("player_id","sync_id")
);
--> statement-breakpoint
ALTER TABLE "learn_syncs" ADD CONSTRAINT "learn_syncs_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;