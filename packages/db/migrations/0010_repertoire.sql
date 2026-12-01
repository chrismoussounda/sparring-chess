CREATE TABLE "repertoire_moves" (
	"player_id" uuid NOT NULL,
	"color" text NOT NULL,
	"position" text NOT NULL,
	"uci" text NOT NULL,
	"san" text NOT NULL,
	"own" boolean NOT NULL,
	"card" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "repertoire_moves_player_id_color_position_uci_pk" PRIMARY KEY("player_id","color","position","uci")
);
--> statement-breakpoint
ALTER TABLE "repertoire_moves" ADD CONSTRAINT "repertoire_moves_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "repertoire_moves_one_own_key" ON "repertoire_moves" USING btree ("player_id","color","position") WHERE "repertoire_moves"."own";