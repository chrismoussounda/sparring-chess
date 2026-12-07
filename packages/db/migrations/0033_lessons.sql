CREATE TABLE "lesson_positions" (
	"player_id" uuid NOT NULL,
	"lesson_id" text NOT NULL,
	"idx" integer NOT NULL,
	"status" text DEFAULT 'new' NOT NULL,
	"times_seen" integer DEFAULT 0 NOT NULL,
	"times_fixed" integer DEFAULT 0 NOT NULL,
	"card" jsonb,
	"next_due_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lesson_positions_player_id_lesson_id_idx_pk" PRIMARY KEY("player_id","lesson_id","idx")
);
--> statement-breakpoint
CREATE TABLE "lesson_progress" (
	"player_id" uuid NOT NULL,
	"lesson_id" text NOT NULL,
	"best" integer NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"passed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lesson_progress_player_id_lesson_id_pk" PRIMARY KEY("player_id","lesson_id")
);
--> statement-breakpoint
ALTER TABLE "lesson_positions" ADD CONSTRAINT "lesson_positions_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_progress" ADD CONSTRAINT "lesson_progress_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "lesson_positions_player_due_idx" ON "lesson_positions" USING btree ("player_id","next_due_at");