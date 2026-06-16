-- SEM · Smart Energy Manager
-- 01_init.sql — Schema inicial de TimescaleDB
-- Este script se ejecuta automáticamente al crear el contenedor postgres

-- Activar extensión TimescaleDB
CREATE EXTENSION IF NOT EXISTS timescaledb;

-- ── Tabla principal de lecturas ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS energy_readings (
    time            TIMESTAMPTZ         NOT NULL,
    device_id       TEXT                NOT NULL,
    device_name     TEXT                NOT NULL,
    circuit         TEXT                NOT NULL,
    apower          DOUBLE PRECISION,       -- Potencia activa (W)
    voltage         DOUBLE PRECISION,       -- Tensión (V)
    current         DOUBLE PRECISION,       -- Corriente (A)
    pf              DOUBLE PRECISION,       -- Factor de potencia
    reactive        DOUBLE PRECISION,       -- Potencia reactiva (VAr)
    energy_wh       DOUBLE PRECISION,       -- Energía del intervalo (Wh)
    temperature     DOUBLE PRECISION        -- Temperatura dispositivo (°C)
);

-- Convertir en hypertable (particionada por tiempo)
SELECT create_hypertable(
    'energy_readings',
    'time',
    if_not_exists => TRUE
);

-- ── Índices ───────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_energy_device_time
    ON energy_readings (device_id, time DESC);

CREATE INDEX IF NOT EXISTS idx_energy_circuit_time
    ON energy_readings (circuit, time DESC);

-- ── Vista de resumen por hora (continuous aggregate) ─────────────────────────
CREATE MATERIALIZED VIEW IF NOT EXISTS energy_hourly
WITH (timescaledb.continuous) AS
SELECT
    time_bucket('1 hour', time)    AS bucket,
    device_id,
    circuit,
    AVG(apower)                    AS avg_power_w,
    MAX(apower)                    AS max_power_w,
    SUM(energy_wh)                 AS total_wh
FROM energy_readings
GROUP BY bucket, device_id, circuit
WITH NO DATA;

-- Política de refresco automático del aggregate
SELECT add_continuous_aggregate_policy(
    'energy_hourly',
    start_offset => INTERVAL '3 hours',
    end_offset   => INTERVAL '1 hour',
    schedule_interval => INTERVAL '1 hour',
    if_not_exists => TRUE
);
