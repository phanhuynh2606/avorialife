-- Independent tables keep the partitioned analytics_events allowlist intact.
ALTER TABLE ledger_transactions ADD COLUMN item_code text;

CREATE TABLE analytics_play_windows (
  player_id text NOT NULL REFERENCES players(id) ON DELETE CASCADE ON UPDATE CASCADE,
  window_id uuid NOT NULL,
  started_at timestamptz NOT NULL,
  ended_at timestamptz NOT NULL,
  start_level integer NOT NULL CHECK (start_level > 0),
  PRIMARY KEY (player_id, window_id),
  CHECK (ended_at >= started_at)
);
CREATE INDEX analytics_play_windows_end_idx ON analytics_play_windows (ended_at);

CREATE TABLE analytics_fishing (
  cast_id uuid NOT NULL,
  event_name text NOT NULL CHECK (event_name IN ('fishing_cast','fishing_hook','fishing_reel')),
  player_id text NOT NULL REFERENCES players(id) ON DELETE CASCADE ON UPDATE CASCADE,
  occurred_at timestamptz NOT NULL,
  payload jsonb NOT NULL,
  PRIMARY KEY (cast_id, event_name)
);
CREATE INDEX analytics_fishing_time_idx ON analytics_fishing (occurred_at);

CREATE TABLE analytics_exclusions (
  player_id text PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE ON UPDATE CASCADE
);
