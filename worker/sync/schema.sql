-- Our List · sincronización. Un "cuaderno" = dos personas como máximo.
CREATE TABLE IF NOT EXISTS notebooks (
  id      TEXT PRIMARY KEY,
  created TEXT NOT NULL,
  seq     INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS members (
  notebook_id TEXT NOT NULL,
  member_id   TEXT NOT NULL,
  token_hash  TEXT NOT NULL,
  joined      TEXT NOT NULL,
  PRIMARY KEY (notebook_id, member_id)
);
-- Códigos de un solo uso: invitación (entra la 2ª persona) y transferencia (recuperar/mover una identidad)
CREATE TABLE IF NOT EXISTS codes (
  hash        TEXT PRIMARY KEY,
  notebook_id TEXT NOT NULL,
  kind        TEXT NOT NULL,   -- 'invite' | 'transfer'
  member_id   TEXT,            -- para 'transfer': a quién se le restaura la identidad
  expires     INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS docs (
  notebook_id TEXT NOT NULL,
  kind        TEXT NOT NULL,   -- item | note | profile | list
  id          TEXT NOT NULL,
  json        TEXT NOT NULL,
  updated     TEXT NOT NULL,
  seq         INTEGER NOT NULL,
  PRIMARY KEY (notebook_id, kind, id)
);
CREATE INDEX IF NOT EXISTS docs_seq ON docs (notebook_id, seq);
CREATE TABLE IF NOT EXISTS attempts (
  ip TEXT NOT NULL,
  ts INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS attempts_ip ON attempts (ip, ts);
