-- Puzzles stored before the 'win' goal: a quiet line already at 95 % or more is a won race.
UPDATE "mistakes" SET "puzzle" = jsonb_set("puzzle", '{goal}', '"win"')
WHERE "puzzle"->>'goal' = 'advantage' AND ("puzzle"->'steps'->0->0->>'win')::float >= 95;
