CREATE TABLE "endgame_lessons" (
	"player_id" uuid NOT NULL,
	"lesson_id" text NOT NULL,
	"status" text DEFAULT 'new' NOT NULL,
	"times_seen" integer DEFAULT 0 NOT NULL,
	"times_fixed" integer DEFAULT 0 NOT NULL,
	"card" jsonb,
	"next_due_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "endgame_lessons_player_id_lesson_id_pk" PRIMARY KEY("player_id","lesson_id")
);
--> statement-breakpoint
CREATE TABLE "endgame_mistakes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"player_id" uuid NOT NULL,
	"game_id" uuid NOT NULL,
	"ply" integer NOT NULL,
	"fen" text NOT NULL,
	"played" text NOT NULL,
	"best" text NOT NULL,
	"before" text NOT NULL,
	"after" text NOT NULL,
	"pieces" integer NOT NULL,
	"status" text DEFAULT 'new' NOT NULL,
	"times_seen" integer DEFAULT 0 NOT NULL,
	"times_fixed" integer DEFAULT 0 NOT NULL,
	"card" jsonb,
	"next_due_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "endgames_scanned" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "endgame_lessons" ADD CONSTRAINT "endgame_lessons_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "endgame_mistakes" ADD CONSTRAINT "endgame_mistakes_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "endgame_mistakes" ADD CONSTRAINT "endgame_mistakes_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "endgame_lessons_player_due_idx" ON "endgame_lessons" USING btree ("player_id","next_due_at");--> statement-breakpoint
CREATE UNIQUE INDEX "endgame_mistakes_game_ply_key" ON "endgame_mistakes" USING btree ("game_id","ply");--> statement-breakpoint
CREATE INDEX "endgame_mistakes_player_due_idx" ON "endgame_mistakes" USING btree ("player_id","next_due_at");