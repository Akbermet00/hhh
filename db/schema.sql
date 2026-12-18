-- Схема приложения. Выполняется при старте сервера (идемпотентно) или вручную в Supabase: SQL Editor.
CREATE TABLE IF NOT EXISTS users(
  id      SERIAL PRIMARY KEY,
  email   TEXT NOT NULL UNIQUE,
  hash    TEXT NOT NULL,
  gender  TEXT CHECK (gender IN ('female','male')),
  created TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS items(
  id       SERIAL PRIMARY KEY,
  user_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name     TEXT,
  category TEXT,
  color    TEXT,
  style    TEXT DEFAULT '',
  photo    TEXT,
  created  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_items_user ON items(user_id);

CREATE TABLE IF NOT EXISTS cache(
  key     TEXT PRIMARY KEY,
  value   TEXT,
  created BIGINT
);

-- Подтверждение email. Уже существующие пользователи считаются подтверждёнными (UPDATE срабатывает один раз),
-- новые создаются с verified = false. В базе хранится только SHA-256 от токена из письма.
ALTER TABLE users ADD COLUMN IF NOT EXISTS verified BOOLEAN;
UPDATE users SET verified = true WHERE verified IS NULL;
ALTER TABLE users ALTER COLUMN verified SET DEFAULT false;
ALTER TABLE users ALTER COLUMN verified SET NOT NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS verify_hash TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS verify_expires TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS verify_sent_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_users_verify_hash ON users(verify_hash);

-- Профиль и отзыв сессий: token_version растёт при смене пароля / удалении, старые JWT перестают работать.
ALTER TABLE users ADD COLUMN IF NOT EXISTS name TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 0;

-- 2FA (TOTP): секрет хранится зашифрованным, резервные коды — только хэшами (JSON-массив sha256)
ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_secret TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_enabled BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_last_step BIGINT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS recovery_hashes TEXT;

-- Supabase публикует таблицы схемы public через REST API с публичным anon-ключом.
-- RLS без политик закрывает к ним доступ всем, кроме прямого подключения сервера (роль postgres).
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE items ENABLE ROW LEVEL SECURITY;
ALTER TABLE cache ENABLE ROW LEVEL SECURITY;
