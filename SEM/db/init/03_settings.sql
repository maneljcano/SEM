-- Tabla genérica de configuración por usuario
CREATE TABLE IF NOT EXISTS user_settings (
    user_id    UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    key        TEXT        NOT NULL,
    value      JSONB       NOT NULL DEFAULT '{}',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, key)
);

CREATE INDEX IF NOT EXISTS idx_user_settings_user ON user_settings (user_id);
