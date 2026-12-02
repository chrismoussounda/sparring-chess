-- Puzzles solved under the fixed 1/3/7/21-day schedule start FSRS at that interval, not as new.
UPDATE "mistake_contexts"
SET "card" = jsonb_build_object(
  'due', to_char("next_due_at" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  'stability', s.days,
  'difficulty', 5,
  'elapsedDays', 0,
  'scheduledDays', s.days,
  'learningSteps', 0,
  'reps', "times_fixed",
  'lapses', 0,
  'state', 2,
  'lastReview', to_char(("next_due_at" - make_interval(days => s.days)) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
)
FROM (SELECT "mistake_id" AS id, (ARRAY[1, 3, 7, 21])[LEAST("times_fixed", 4)] AS days FROM "mistake_contexts") s
WHERE s.id = "mistake_contexts"."mistake_id"
  AND "card" IS NULL
  AND "times_fixed" > 0
  AND "next_due_at" IS NOT NULL;
