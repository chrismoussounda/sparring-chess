CREATE TABLE "scout_games" (
	"scout_id" uuid NOT NULL,
	"external_id" text NOT NULL,
	"played_at" timestamp with time zone NOT NULL,
	"color" text NOT NULL,
	"result" text NOT NULL,
	"time_control" text,
	"time_class" text,
	"rating" integer,
	"opponent" text NOT NULL,
	"opponent_rating" integer,
	"opening_eco" text,
	"opening_name" text,
	"pgn" text NOT NULL,
	"accuracy" real,
	"evals" integer[],
	"classes" text[],
	"eval_source" text,
	"eval_depth" integer,
	CONSTRAINT "scout_games_scout_id_external_id_pk" PRIMARY KEY("scout_id","external_id")
);
--> statement-breakpoint
CREATE TABLE "scout_positions" (
	"scout_id" uuid NOT NULL,
	"color" text NOT NULL,
	"position" text NOT NULL,
	"uci" text NOT NULL,
	"san" text NOT NULL,
	"white" integer NOT NULL,
	"draws" integer NOT NULL,
	"black" integer NOT NULL,
	CONSTRAINT "scout_positions_scout_id_color_position_uci_pk" PRIMARY KEY("scout_id","color","position","uci")
);
--> statement-breakpoint
CREATE TABLE "scouted_players" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source" text NOT NULL,
	"username" text NOT NULL,
	"display_name" text,
	"depth" text NOT NULL,
	"status" text NOT NULL,
	"error" text,
	"ratings" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"games" integer DEFAULT 0 NOT NULL,
	"style" jsonb,
	"report" jsonb,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"built_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "scout_games" ADD CONSTRAINT "scout_games_scout_id_scouted_players_id_fk" FOREIGN KEY ("scout_id") REFERENCES "public"."scouted_players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scout_positions" ADD CONSTRAINT "scout_positions_scout_id_scouted_players_id_fk" FOREIGN KEY ("scout_id") REFERENCES "public"."scouted_players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "scout_games_scout_played_idx" ON "scout_games" USING btree ("scout_id","played_at");--> statement-breakpoint
CREATE UNIQUE INDEX "scouted_players_source_username_key" ON "scouted_players" USING btree ("source","username");