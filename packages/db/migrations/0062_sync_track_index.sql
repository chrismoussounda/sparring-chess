-- TG_TABLE_NAME is a `name`, which sorts by another collation than the key index, even cast to text: each
-- deleted row read the whole log. A text variable has the index's collation.
CREATE OR REPLACE FUNCTION sync_track() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  rec jsonb := to_jsonb(CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END);
  tab text := TG_TABLE_NAME;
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
      WHERE table_name = tab AND row_key = old_key;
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
    WHERE table_name = tab AND row_key = row_k;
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
