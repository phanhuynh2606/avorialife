CREATE TABLE career_progress (
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE ON UPDATE CASCADE,
  career TEXT NOT NULL,
  points INTEGER NOT NULL DEFAULT 0 CHECK (points >= 0),
  PRIMARY KEY (player_id, career)
);
CREATE TABLE career_shifts (
  id TEXT PRIMARY KEY,
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE ON UPDATE CASCADE,
  career TEXT NOT NULL,
  started_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ends_at TIMESTAMP(3),
  closed_at TIMESTAMP(3),
  snapshot JSONB NOT NULL,
  paid INTEGER NOT NULL DEFAULT 0 CHECK (paid >= 0)
);
CREATE INDEX career_shifts_player_id_closed_at_idx ON career_shifts(player_id, closed_at);
CREATE UNIQUE INDEX career_shifts_one_open ON career_shifts(player_id) WHERE closed_at IS NULL;
