-- SEM · Smart Energy Manager
-- 04_invitations.sql — Tabla de invitaciones y columna active en users

-- ── Columna 'active' en users (para activar/desactivar cuentas) ────────────
ALTER TABLE users ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT TRUE;

-- ── Tabla de invitaciones ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS invitations (
    id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    code        TEXT        NOT NULL UNIQUE,
    created_by  UUID,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at  TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '7 days'),
    used_by     UUID,
    used_at     TIMESTAMPTZ
);
