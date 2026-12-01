CREATE TABLE "device_tokens" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"player_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "player_profiles" (
	"player_id" uuid PRIMARY KEY NOT NULL,
	"data" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "analyses" (
	"game_id" uuid NOT NULL,
	"ply" integer NOT NULL,
	"fen" text NOT NULL,
	"move_uci" text NOT NULL,
	"eval_cp" integer,
	"mate" integer,
	"best_move" text,
	"pv" text[] DEFAULT '{}' NOT NULL,
	"multipv" jsonb NOT NULL,
	"classification" text NOT NULL,
	"win_before" real NOT NULL,
	"win_after" real NOT NULL,
	"depth" integer NOT NULL,
	"clock_ms" integer,
	CONSTRAINT "analyses_game_id_ply_pk" PRIMARY KEY("game_id","ply")
);
--> statement-breakpoint
CREATE TABLE "coach_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"player_id" uuid NOT NULL,
	"game_id" uuid,
	"ply" integer,
	"role" text NOT NULL,
	"text" text NOT NULL,
	"lang" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "engine_cache" (
	"key" text PRIMARY KEY NOT NULL,
	"result" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "games" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"player_id" uuid NOT NULL,
	"source" text NOT NULL,
	"external_id" text NOT NULL,
	"pgn" text NOT NULL,
	"white" text NOT NULL,
	"black" text NOT NULL,
	"white_rating" integer,
	"black_rating" integer,
	"result" text NOT NULL,
	"time_control" text,
	"time_class" text,
	"played_at" timestamp with time zone NOT NULL,
	"opening_eco" text,
	"opening_name" text,
	"my_color" text NOT NULL,
	"analysis_status" text DEFAULT 'pending' NOT NULL,
	"white_accuracy" real,
	"black_accuracy" real,
	"analysed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "imports" (
	"player_id" uuid NOT NULL,
	"source" text NOT NULL,
	"username" text NOT NULL,
	"done_archives" text[] DEFAULT '{}' NOT NULL,
	"etags" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"last_game_at" timestamp with time zone,
	"status" text DEFAULT 'idle' NOT NULL,
	"error" text,
	"last_sync_at" timestamp with time zone,
	CONSTRAINT "imports_player_id_source_pk" PRIMARY KEY("player_id","source")
);
--> statement-breakpoint
CREATE TABLE "mistake_contexts" (
	"mistake_id" uuid PRIMARY KEY NOT NULL,
	"opening_moves" text[] NOT NULL,
	"white_pawns" text NOT NULL,
	"black_pawns" text NOT NULL,
	"material_sig" text NOT NULL,
	"phase" text NOT NULL,
	"motif_tags" text[] DEFAULT '{}' NOT NULL,
	"family_id" text NOT NULL,
	"status" text DEFAULT 'new' NOT NULL,
	"times_seen" integer DEFAULT 1 NOT NULL,
	"times_fixed" integer DEFAULT 0 NOT NULL,
	"next_due_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "mistakes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"player_id" uuid NOT NULL,
	"game_id" uuid NOT NULL,
	"ply" integer NOT NULL,
	"fen" text NOT NULL,
	"played" text NOT NULL,
	"best" text NOT NULL,
	"best_line" text[] NOT NULL,
	"classification" text NOT NULL,
	"drop" real NOT NULL,
	"missed_motifs" text[] DEFAULT '{}' NOT NULL,
	"allowed_motifs" text[] DEFAULT '{}' NOT NULL,
	"phase" text NOT NULL,
	"time_trouble" boolean DEFAULT false NOT NULL,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "puzzle_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"player_id" uuid NOT NULL,
	"source" text NOT NULL,
	"puzzle_id" text NOT NULL,
	"success" boolean NOT NULL,
	"time_ms" integer NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN "lichess_username" text;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN "last_sync_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "device_tokens" ADD CONSTRAINT "device_tokens_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "player_profiles" ADD CONSTRAINT "player_profiles_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "analyses" ADD CONSTRAINT "analyses_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coach_messages" ADD CONSTRAINT "coach_messages_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coach_messages" ADD CONSTRAINT "coach_messages_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "games" ADD CONSTRAINT "games_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "imports" ADD CONSTRAINT "imports_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mistake_contexts" ADD CONSTRAINT "mistake_contexts_mistake_id_mistakes_id_fk" FOREIGN KEY ("mistake_id") REFERENCES "public"."mistakes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mistakes" ADD CONSTRAINT "mistakes_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mistakes" ADD CONSTRAINT "mistakes_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "puzzle_attempts" ADD CONSTRAINT "puzzle_attempts_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "device_tokens_player_id_idx" ON "device_tokens" USING btree ("player_id");--> statement-breakpoint
CREATE INDEX "coach_messages_game_idx" ON "coach_messages" USING btree ("game_id","role");--> statement-breakpoint
CREATE UNIQUE INDEX "games_player_source_external_key" ON "games" USING btree ("player_id","source","external_id");--> statement-breakpoint
CREATE INDEX "games_player_played_at_idx" ON "games" USING btree ("player_id","played_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "games_player_status_idx" ON "games" USING btree ("player_id","analysis_status");--> statement-breakpoint
CREATE INDEX "mistake_contexts_family_id_idx" ON "mistake_contexts" USING btree ("family_id");--> statement-breakpoint
CREATE UNIQUE INDEX "mistakes_game_ply_key" ON "mistakes" USING btree ("game_id","ply");--> statement-breakpoint
CREATE INDEX "mistakes_player_id_idx" ON "mistakes" USING btree ("player_id");--> statement-breakpoint
CREATE INDEX "puzzle_attempts_player_puzzle_idx" ON "puzzle_attempts" USING btree ("player_id","puzzle_id");