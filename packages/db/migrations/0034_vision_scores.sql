CREATE TABLE "vision_scores" (
	"player_id" uuid NOT NULL,
	"game" text NOT NULL,
	"best" integer NOT NULL,
	"last" integer NOT NULL,
	"plays" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vision_scores_player_id_game_pk" PRIMARY KEY("player_id","game")
);
--> statement-breakpoint
ALTER TABLE "vision_scores" ADD CONSTRAINT "vision_scores_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;