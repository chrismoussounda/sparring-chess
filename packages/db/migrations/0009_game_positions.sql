CREATE TABLE "game_positions" (
	"game_id" uuid NOT NULL,
	"ply" integer NOT NULL,
	"player_id" uuid NOT NULL,
	"position" text NOT NULL,
	"move_uci" text NOT NULL,
	"move_san" text NOT NULL,
	CONSTRAINT "game_positions_game_id_ply_pk" PRIMARY KEY("game_id","ply")
);
--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "positions_indexed" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "game_positions" ADD CONSTRAINT "game_positions_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_positions" ADD CONSTRAINT "game_positions_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "game_positions_player_position_idx" ON "game_positions" USING btree ("player_id","position");