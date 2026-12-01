-- A mate's length is no longer an idea: these families take the mistake's first idea instead, as the worker now does.
UPDATE "mistake_contexts" AS c SET "family_id" = coalesce(
  (SELECT u.motif FROM unnest(m."allowed_motifs" || m."missed_motifs") WITH ORDINALITY AS u(motif, n)
   WHERE u.motif NOT IN ('mate', 'mateIn1', 'mateIn2', 'mateIn3', 'mateIn4', 'mateIn5', 'crushing', 'advantage',
     'equality', 'oneMove', 'short', 'long', 'veryLong', 'castling', 'quietMove', 'defensiveMove', 'enPassant',
     'pawnEndgame', 'queenEndgame', 'rookEndgame', 'bishopEndgame', 'knightEndgame', 'queenRookEndgame')
   ORDER BY u.n LIMIT 1),
  'other') || substring(c."family_id" FROM position('|' IN c."family_id"))
FROM "mistakes" AS m
WHERE m."id" = c."mistake_id" AND split_part(c."family_id", '|', 1) LIKE 'mateIn%';
