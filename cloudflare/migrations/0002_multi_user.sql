CREATE TABLE IF NOT EXISTS app_users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE,
  password_hash TEXT,
  auth_tag TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('admin','member')),
  disabled_at INTEGER,
  created_at INTEGER NOT NULL
);
INSERT INTO app_users(id,email,password_hash,auth_tag,role,created_at)
  VALUES('owner',NULL,NULL,'legacy','admin',CAST(strftime('%s','now') AS INTEGER)*1000)
  ON CONFLICT(id) DO NOTHING;
CREATE TABLE IF NOT EXISTS user_credentials (
  user_id TEXT PRIMARY KEY REFERENCES app_users(id),
  account_id TEXT NOT NULL,
  revision TEXT NOT NULL,
  encrypted TEXT NOT NULL
);
INSERT INTO user_credentials(user_id,account_id,revision,encrypted)
  SELECT 'owner',account_id,revision,encrypted FROM credentials WHERE id=1
  ON CONFLICT(user_id) DO NOTHING;
CREATE TABLE IF NOT EXISTS plan_owners (
  plan_id TEXT PRIMARY KEY REFERENCES plans(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES app_users(id)
);
CREATE INDEX IF NOT EXISTS plans_by_user ON plan_owners(user_id);
INSERT INTO plan_owners(plan_id,user_id) SELECT id,'owner' FROM plans WHERE 1
  ON CONFLICT(plan_id) DO NOTHING;
CREATE TABLE IF NOT EXISTS session_owners (
  token_hash TEXT PRIMARY KEY REFERENCES sessions(token_hash) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES app_users(id)
);
CREATE INDEX IF NOT EXISTS sessions_by_user ON session_owners(user_id);
INSERT INTO session_owners(token_hash,user_id) SELECT token_hash,'owner' FROM sessions WHERE 1
  ON CONFLICT(token_hash) DO NOTHING;
CREATE TABLE IF NOT EXISTS invitations (
  token_hash TEXT PRIMARY KEY,
  created_by TEXT NOT NULL REFERENCES app_users(id),
  purpose TEXT NOT NULL CHECK(purpose IN ('invite','reset')),
  target_user_id TEXT REFERENCES app_users(id),
  expires_at INTEGER NOT NULL,
  used_by TEXT REFERENCES app_users(id),
  used_at INTEGER
);
CREATE TABLE IF NOT EXISTS app_settings (name TEXT PRIMARY KEY,value TEXT NOT NULL);
INSERT INTO app_settings(name,value) VALUES('registration_open','0') ON CONFLICT(name) DO NOTHING;
INSERT INTO app_settings(name,value) VALUES('schema_version','2') ON CONFLICT(name) DO NOTHING;
