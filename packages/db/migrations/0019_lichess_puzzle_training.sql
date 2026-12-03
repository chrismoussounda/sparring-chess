CREATE TABLE "lichess_puzzle_reviews" (
	"player_id" uuid NOT NULL,
	"puzzle_id" text NOT NULL,
	"status" text DEFAULT 'new' NOT NULL,
	"times_seen" integer DEFAULT 0 NOT NULL,
	"times_fixed" integer DEFAULT 0 NOT NULL,
	"card" jsonb,
	"next_due_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lichess_puzzle_reviews_player_id_puzzle_id_pk" PRIMARY KEY("player_id","puzzle_id")
);
--> statement-breakpoint
CREATE TABLE "puzzle_ratings" (
	"player_id" uuid PRIMARY KEY NOT NULL,
	"rating" real NOT NULL,
	"deviation" real NOT NULL,
	"volatility" real NOT NULL,
	"games" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "lichess_puzzle_reviews" ADD CONSTRAINT "lichess_puzzle_reviews_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lichess_puzzle_reviews" ADD CONSTRAINT "lichess_puzzle_reviews_puzzle_id_lichess_puzzles_id_fk" FOREIGN KEY ("puzzle_id") REFERENCES "public"."lichess_puzzles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "puzzle_ratings" ADD CONSTRAINT "puzzle_ratings_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "lichess_puzzle_reviews_due_idx" ON "lichess_puzzle_reviews" USING btree ("player_id","next_due_at");