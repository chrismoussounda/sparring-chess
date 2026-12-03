CREATE TABLE "lichess_puzzles" (
	"id" text PRIMARY KEY NOT NULL,
	"fen" text NOT NULL,
	"moves" text[] NOT NULL,
	"rating" integer NOT NULL,
	"rating_deviation" integer NOT NULL,
	"popularity" integer NOT NULL,
	"plays" integer NOT NULL,
	"themes" text[] NOT NULL,
	"opening_tags" text[] DEFAULT '{}' NOT NULL,
	"imported_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "lichess_puzzles_themes_idx" ON "lichess_puzzles" USING gin ("themes");--> statement-breakpoint
CREATE INDEX "lichess_puzzles_rating_idx" ON "lichess_puzzles" USING btree ("rating");