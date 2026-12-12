CREATE TABLE "opening_fixes" (
	"player_id" uuid NOT NULL,
	"color" text NOT NULL,
	"position" text NOT NULL,
	"line" text[] NOT NULL,
	"habit_uci" text NOT NULL,
	"habit_san" text NOT NULL,
	"fix_uci" text NOT NULL,
	"fix_san" text NOT NULL,
	"card" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "opening_fixes_player_id_color_position_pk" PRIMARY KEY("player_id","color","position")
);
--> statement-breakpoint
ALTER TABLE "opening_fixes" ADD CONSTRAINT "opening_fixes_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;