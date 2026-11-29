CREATE TABLE IF NOT EXISTS credentials (
  id INTEGER PRIMARY KEY CHECK(id=1),
  account_id TEXT NOT NULL,
  revision TEXT NOT NULL,
  encrypted TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS plans (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  occurrence_id TEXT NOT NULL,
  studio_id INTEGER NOT NULL,
  studio_name TEXT NOT NULL,
  course_name TEXT NOT NULL,
  starts_at INTEGER NOT NULL,
  opens_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'planned',
  next_attempt INTEGER,
  attempts INTEGER NOT NULL DEFAULT 0,
  checks INTEGER NOT NULL DEFAULT 0,
  lease_until INTEGER NOT NULL DEFAULT 0,
  run_token TEXT,
  message TEXT NOT NULL DEFAULT 'Wartet auf das Anmeldefenster.',
  UNIQUE(account_id,occurrence_id,studio_id)
);
CREATE INDEX IF NOT EXISTS due_plans ON plans(status,next_attempt,opens_at);
CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL, owner_tag TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS login_limits (ip_hash TEXT PRIMARY KEY, window_at INTEGER NOT NULL, attempts INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS meta (id INTEGER PRIMARY KEY CHECK(id=1), last_checked INTEGER);
INSERT INTO meta(id,last_checked) VALUES(1,NULL) ON CONFLICT(id) DO NOTHING;
