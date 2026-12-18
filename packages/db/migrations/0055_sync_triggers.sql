-- TG_ARGV[0] says how to find the row's player: a column holding it, or `game_id` / `mistake_id`
-- to look it up through the parent. The rest of TG_ARGV are the primary key columns.
CREATE FUNCTION sync_track() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  rec jsonb := to_jsonb(CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END);
  via text := TG_ARGV[0];
  row_k jsonb;
  old_key jsonb;
  pid uuid;
  aid uuid;
  at_time timestamptz := coalesce(nullif(current_setting('sparring.sync_at', true), '')::timestamptz, clock_timestamp());
  device text := nullif(current_setting('sparring.sync_device', true), '');
BEGIN
  SELECT jsonb_object_agg(c, rec -> c) INTO row_k FROM unnest(TG_ARGV[1:]) c;
  IF TG_OP = 'UPDATE' THEN
    SELECT jsonb_object_agg(c, to_jsonb(OLD) -> c) INTO old_key FROM unnest(TG_ARGV[1:]) c;
    IF old_key <> row_k THEN
      UPDATE sync_changes SET deleted = true, changed_at = at_time, origin_device = device,
        xid = pg_current_xact_id(), seq = nextval('sync_seq')
      WHERE table_name = TG_TABLE_NAME AND row_key = old_key;
    END IF;
  END IF;
  IF via = 'game_id' THEN
    SELECT player_id INTO pid FROM games WHERE id = (rec ->> 'game_id')::uuid;
  ELSIF via = 'mistake_id' THEN
    SELECT player_id INTO pid FROM mistakes WHERE id = (rec ->> 'mistake_id')::uuid;
  ELSE
    pid := (rec ->> via)::uuid;
  END IF;
  IF TG_TABLE_NAME = 'players' THEN
    aid := (rec ->> 'account_id')::uuid;
  ELSIF pid IS NOT NULL THEN
    SELECT account_id INTO aid FROM players WHERE id = pid;
  END IF;
  -- A cascade from a deleted parent: the parent is gone, the entry already knows the owner.
  IF pid IS NULL THEN
    UPDATE sync_changes SET deleted = true, changed_at = at_time, origin_device = device,
      xid = pg_current_xact_id(), seq = nextval('sync_seq')
    WHERE table_name = TG_TABLE_NAME AND row_key = row_k;
    RETURN NULL;
  END IF;
  INSERT INTO sync_changes (table_name, row_key, player_id, account_id, deleted, changed_at, origin_device)
  VALUES (TG_TABLE_NAME, row_k, pid, aid, TG_OP = 'DELETE', at_time, device)
  ON CONFLICT (table_name, row_key) DO UPDATE SET
    player_id = excluded.player_id,
    account_id = coalesce(excluded.account_id, sync_changes.account_id),
    deleted = excluded.deleted,
    changed_at = excluded.changed_at,
    origin_device = excluded.origin_device,
    xid = pg_current_xact_id(),
    seq = nextval('sync_seq');
  -- Devices of the new owner have cursors past these entries, so they are brought forward.
  IF TG_OP = 'UPDATE' AND TG_TABLE_NAME = 'players'
     AND (to_jsonb(OLD) ->> 'account_id') IS DISTINCT FROM (rec ->> 'account_id') THEN
    UPDATE sync_changes SET account_id = aid, xid = pg_current_xact_id(), seq = nextval('sync_seq')
    WHERE player_id = pid AND table_name <> 'players';
  ELSIF TG_OP = 'UPDATE' AND TG_TABLE_NAME IN ('games', 'mistakes')
     AND (to_jsonb(OLD) ->> 'player_id') IS DISTINCT FROM (rec ->> 'player_id') THEN
    -- Rows found through this parent keep no player of their own.
    UPDATE sync_changes SET player_id = pid, account_id = aid,
      xid = pg_current_xact_id(), seq = nextval('sync_seq')
    WHERE CASE TG_TABLE_NAME
      WHEN 'games' THEN table_name IN ('analyses', 'move_reasons') AND row_key ->> 'game_id' = rec ->> 'id'
      ELSE table_name = 'mistake_contexts' AND row_key ->> 'mistake_id' = rec ->> 'id'
    END;
  END IF;
  RETURN NULL;
END $$;
--> statement-breakpoint
DO $$
DECLARE
  t record;
  pk text;
  owner_sql text;
BEGIN
  FOR t IN SELECT * FROM (VALUES
    ('players', 'id', ARRAY['id']),
    ('games', 'player_id', ARRAY['id']),
    ('game_positions', 'player_id', ARRAY['game_id', 'ply']),
    ('analyses', 'game_id', ARRAY['game_id', 'ply']),
    ('move_reasons', 'game_id', ARRAY['game_id', 'ply']),
    ('mistakes', 'player_id', ARRAY['id']),
    ('mistake_contexts', 'mistake_id', ARRAY['mistake_id']),
    ('coach_messages', 'player_id', ARRAY['id']),
    ('puzzle_attempts', 'player_id', ARRAY['id']),
    ('opportunities', 'player_id', ARRAY['id']),
    ('revenge_encounters', 'player_id', ARRAY['id']),
    ('thinking_runs', 'player_id', ARRAY['id']),
    ('repertoire_moves', 'player_id', ARRAY['player_id', 'color', 'position', 'uci']),
    ('opening_fixes', 'player_id', ARRAY['player_id', 'color', 'position']),
    ('repertoire_removed', 'player_id', ARRAY['player_id', 'color', 'position', 'uci']),
    ('player_profiles', 'player_id', ARRAY['player_id']),
    ('player_skills', 'player_id', ARRAY['player_id', 'skill']),
    ('badges', 'player_id', ARRAY['player_id', 'key']),
    ('play_ratings', 'player_id', ARRAY['player_id']),
    ('puzzle_ratings', 'player_id', ARRAY['player_id']),
    ('lichess_puzzle_reviews', 'player_id', ARRAY['player_id', 'puzzle_id']),
    ('adaptive_levels', 'player_id', ARRAY['player_id']),
    ('goals', 'player_id', ARRAY['id']),
    ('guided_questions', 'player_id', ARRAY['id']),
    ('lesson_progress', 'player_id', ARRAY['player_id', 'lesson_id']),
    ('lesson_positions', 'player_id', ARRAY['player_id', 'lesson_id', 'idx']),
    ('placements', 'player_id', ARRAY['id']),
    ('endgame_mistakes', 'player_id', ARRAY['id']),
    ('endgame_lessons', 'player_id', ARRAY['player_id', 'lesson_id']),
    ('bot_games', 'player_id', ARRAY['id']),
    ('daily_plans', 'player_id', ARRAY['player_id', 'day']),
    ('training_days', 'player_id', ARRAY['player_id', 'day']),
    ('vision_scores', 'player_id', ARRAY['player_id', 'game'])
  ) AS v(name, via, keys) LOOP
    pk := array_to_string(ARRAY(SELECT quote_literal(k) FROM unnest(t.keys) k), ', ');
    EXECUTE format(
      'CREATE TRIGGER sync_track AFTER INSERT OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION sync_track(%L, %s)',
      t.name, t.via, pk);
    EXECUTE format(
      'CREATE TRIGGER sync_track_update AFTER UPDATE ON %I FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*) EXECUTE FUNCTION sync_track(%L, %s)',
      t.name, t.via, pk);
    owner_sql := CASE t.via
      WHEN 'game_id' THEN 'JOIN games g ON g.id = r.game_id JOIN players p ON p.id = g.player_id'
      WHEN 'mistake_id' THEN 'JOIN mistakes m ON m.id = r.mistake_id JOIN players p ON p.id = m.player_id'
      ELSE format('JOIN players p ON p.id = r.%I', t.via)
    END;
    EXECUTE format(
      'INSERT INTO sync_changes (table_name, row_key, player_id, account_id, changed_at)
       SELECT %L, (SELECT jsonb_object_agg(c, to_jsonb(r) -> c) FROM unnest(%L::text[]) c), p.id, p.account_id, now()
       FROM %I r %s',
      t.name, t.keys, t.name, owner_sql);
  END LOOP;
END $$;
