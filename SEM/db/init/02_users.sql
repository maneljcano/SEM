-- ── Extensión para UUIDs ─────────────────────────────────────────────────
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ── Tabla de usuarios ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS users (
    id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    name         TEXT        NOT NULL,
    email        TEXT        NOT NULL UNIQUE,
    password_hash TEXT       NOT NULL,
    role         TEXT        NOT NULL DEFAULT 'user',  -- 'user' | 'admin'
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_login   TIMESTAMPTZ
);

-- Índice para búsquedas por email (login)
CREATE INDEX IF NOT EXISTS idx_users_email ON users (email);
