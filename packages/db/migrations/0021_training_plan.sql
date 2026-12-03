CREATE TABLE "bot_games" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"player_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"result" text NOT NULL,
	"reason" text NOT NULL,
	"plies" integer NOT NULL,
	"revenge" boolean NOT NULL,
	"opportunity" boolean NOT NULL,
	"imitate" boolean NOT NULL,
	"ended_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "daily_plans" (
	"player_id" uuid NOT NULL,
	"day" date NOT NULL,
	"items" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "daily_plans_player_id_day_pk" PRIMARY KEY("player_id","day")
);
--> statement-breakpoint
CREATE TABLE "training_days" (
	"player_id" uuid NOT NULL,
	"day" date NOT NULL,
	"items" integer NOT NULL,
	"plan_done" boolean NOT NULL,
	CONSTRAINT "training_days_player_id_day_pk" PRIMARY KEY("player_id","day")
);
--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN "time_zone" text;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN "streak_rule" text DEFAULT 'any' NOT NULL;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "reviewed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "bot_games" ADD CONSTRAINT "bot_games_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "daily_plans" ADD CONSTRAINT "daily_plans_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_days" ADD CONSTRAINT "training_days_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "bot_games_session_key" ON "bot_games" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "bot_games_player_ended_idx" ON "bot_games" USING btree ("player_id","ended_at");--> statement-breakpoint
CREATE INDEX "puzzle_attempts_player_at_idx" ON "puzzle_attempts" USING btree ("player_id","at");