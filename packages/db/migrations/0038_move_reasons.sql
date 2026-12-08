CREATE TABLE "move_reasons" (
	"game_id" uuid NOT NULL,
	"ply" integer NOT NULL,
	"text" text NOT NULL,
	"comment" text NOT NULL,
	"verdict" jsonb NOT NULL,
	CONSTRAINT "move_reasons_game_id_ply_pk" PRIMARY KEY("game_id","ply")
);
--> statement-breakpoint
ALTER TABLE "move_reasons" ADD CONSTRAINT "move_reasons_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE cascade ON UPDATE no action;