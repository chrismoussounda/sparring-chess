CREATE TABLE "repertoire_removed" (
	"player_id" uuid NOT NULL,
	"color" text NOT NULL,
	"position" text NOT NULL,
	"uci" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "repertoire_removed_player_id_color_position_uci_pk" PRIMARY KEY("player_id","color","position","uci")
);
--> statement-breakpoint
ALTER TABLE "repertoire_removed" ADD CONSTRAINT "repertoire_removed_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;