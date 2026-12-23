CREATE TABLE "camp_cards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"player_id" uuid NOT NULL,
	"color" text NOT NULL,
	"moves" jsonb NOT NULL,
	"fen" text NOT NULL,
	"opening" text,
	"elo" integer NOT NULL,
	"status" text DEFAULT 'new' NOT NULL,
	"times_seen" integer DEFAULT 0 NOT NULL,
	"times_fixed" integer DEFAULT 0 NOT NULL,
	"card" jsonb,
	"next_due_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "camp_cards" ADD CONSTRAINT "camp_cards_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "camp_cards_player_color_fen_idx" ON "camp_cards" USING btree ("player_id","color","fen");--> statement-breakpoint
CREATE INDEX "camp_cards_player_due_idx" ON "camp_cards" USING btree ("player_id","next_due_at");--> statement-breakpoint
CREATE TRIGGER sync_track AFTER INSERT OR DELETE ON camp_cards FOR EACH ROW EXECUTE FUNCTION sync_track('player_id', 'id');--> statement-breakpoint
CREATE TRIGGER sync_track_update AFTER UPDATE ON camp_cards FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*) EXECUTE FUNCTION sync_track('player_id', 'id');
