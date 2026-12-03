CREATE TABLE "pitfall_encounters" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"player_id" uuid NOT NULL,
	"pitfall_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"ply" integer NOT NULL,
	"fen" text NOT NULL,
	"outcome" text NOT NULL,
	"played" text NOT NULL,
	"helped" boolean DEFAULT false NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pitfalls" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"position" text NOT NULL,
	"rating" integer NOT NULL,
	"games" integer NOT NULL,
	"best" text,
	"moves" jsonb NOT NULL,
	"scanned_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pitfall_encounters" ADD CONSTRAINT "pitfall_encounters_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pitfall_encounters" ADD CONSTRAINT "pitfall_encounters_pitfall_id_pitfalls_id_fk" FOREIGN KEY ("pitfall_id") REFERENCES "public"."pitfalls"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "pitfall_encounters_session_pitfall_key" ON "pitfall_encounters" USING btree ("session_id","pitfall_id");--> statement-breakpoint
CREATE INDEX "pitfall_encounters_player_at_idx" ON "pitfall_encounters" USING btree ("player_id","at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "pitfalls_position_rating_key" ON "pitfalls" USING btree ("position","rating");