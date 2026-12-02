CREATE TABLE "opportunities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"player_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"ply" integer NOT NULL,
	"fen" text NOT NULL,
	"offered_move" text NOT NULL,
	"expected_reply" text NOT NULL,
	"theme" text NOT NULL,
	"gain" real NOT NULL,
	"find_probability" real,
	"naturalness" real,
	"level" text NOT NULL,
	"taken" boolean,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "opportunities" ADD CONSTRAINT "opportunities_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "opportunities_session_ply_key" ON "opportunities" USING btree ("session_id","ply");--> statement-breakpoint
CREATE INDEX "opportunities_player_created_idx" ON "opportunities" USING btree ("player_id","created_at" DESC NULLS LAST);