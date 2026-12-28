CREATE TABLE "camp_moves" (
	"player_id" uuid NOT NULL,
	"program" text NOT NULL,
	"position" text NOT NULL,
	"uci" text NOT NULL,
	"san" text NOT NULL,
	"own" boolean NOT NULL,
	"rank" integer NOT NULL,
	"card" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "camp_moves_player_id_program_position_uci_pk" PRIMARY KEY("player_id","program","position","uci")
);
--> statement-breakpoint
CREATE TABLE "camp_programs" (
	"player_id" uuid NOT NULL,
	"program" text NOT NULL,
	"rating" integer NOT NULL,
	"built" boolean DEFAULT false NOT NULL,
	"understood" boolean DEFAULT false NOT NULL,
	"decided" integer DEFAULT 0 NOT NULL,
	"played" integer DEFAULT 0 NOT NULL,
	"finished" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "camp_programs_player_id_program_pk" PRIMARY KEY("player_id","program")
);
--> statement-breakpoint
ALTER TABLE "camp_moves" ADD CONSTRAINT "camp_moves_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "camp_programs" ADD CONSTRAINT "camp_programs_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE TRIGGER sync_track AFTER INSERT OR DELETE ON camp_programs FOR EACH ROW EXECUTE FUNCTION sync_track('player_id', 'player_id', 'program');--> statement-breakpoint
CREATE TRIGGER sync_track_update AFTER UPDATE ON camp_programs FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*) EXECUTE FUNCTION sync_track('player_id', 'player_id', 'program');--> statement-breakpoint
CREATE TRIGGER sync_track AFTER INSERT OR DELETE ON camp_moves FOR EACH ROW EXECUTE FUNCTION sync_track('player_id', 'player_id', 'program', 'position', 'uci');--> statement-breakpoint
CREATE TRIGGER sync_track_update AFTER UPDATE ON camp_moves FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*) EXECUTE FUNCTION sync_track('player_id', 'player_id', 'program', 'position', 'uci');
