CREATE TABLE "camps" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"player_id" uuid NOT NULL,
	"plan" text NOT NULL,
	"color" text NOT NULL,
	"opening" text,
	"elo" integer NOT NULL,
	"personality" text NOT NULL,
	"moves" jsonb NOT NULL,
	"judged" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "camps" ADD CONSTRAINT "camps_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "camps_player_plan_idx" ON "camps" USING btree ("player_id","plan");--> statement-breakpoint
CREATE TRIGGER sync_track AFTER INSERT OR DELETE ON camps FOR EACH ROW EXECUTE FUNCTION sync_track('player_id', 'id');--> statement-breakpoint
CREATE TRIGGER sync_track_update AFTER UPDATE ON camps FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*) EXECUTE FUNCTION sync_track('player_id', 'id');
