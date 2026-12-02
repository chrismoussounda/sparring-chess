CREATE TABLE "revenge_encounters" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"player_id" uuid NOT NULL,
	"mistake_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"ply" integer NOT NULL,
	"fen" text NOT NULL,
	"outcome" text NOT NULL,
	"played" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "revenge_encounters" ADD CONSTRAINT "revenge_encounters_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "revenge_encounters" ADD CONSTRAINT "revenge_encounters_mistake_id_mistakes_id_fk" FOREIGN KEY ("mistake_id") REFERENCES "public"."mistakes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "revenge_encounters_session_mistake_key" ON "revenge_encounters" USING btree ("session_id","mistake_id");--> statement-breakpoint
CREATE INDEX "revenge_encounters_player_at_idx" ON "revenge_encounters" USING btree ("player_id","at" DESC NULLS LAST);