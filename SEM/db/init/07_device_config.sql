CREATE TABLE IF NOT EXISTS device_config (
    device_id   TEXT PRIMARY KEY,
    device_name TEXT NOT NULL,
    circuit     TEXT NOT NULL,
    ip          TEXT,
    mac         TEXT,
    model       TEXT,
    added_at    TIMESTAMPTZ DEFAULT NOW(),
    updated_at  TIMESTAMPTZ
);
