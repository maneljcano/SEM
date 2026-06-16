"""
SEM · Smart Energy Manager
historical_data_generator.py — Generador de datos históricos para TimescaleDB

Genera 3 meses de lecturas de consumo eléctrico de una oficina con 5 circuitos
e inserta los datos directamente en PostgreSQL + TimescaleDB.

Requisitos:
    pip install psycopg2-binary

Uso:
    python historical_data_generator.py

Variables de entorno (opcionales):
    DB_HOST     → localhost
    DB_PORT     → 5432
    DB_NAME     → sem
    DB_USER     → sem_user
    DB_PASSWORD → sem_password
    MONTHS_BACK → 3  (meses de histórico a generar)
    INTERVAL_MIN → 5 (minutos entre lecturas)
"""

import os
import random
from datetime import datetime, timedelta

import psycopg2
from psycopg2.extras import execute_values

# ─── Configuración de Base de Datos ──────────────────────────────────────────
DB_HOST = os.getenv("DB_HOST", "localhost")
DB_PORT = int(os.getenv("DB_PORT", 5432))
DB_NAME = os.getenv("DB_NAME", "sem")
DB_USER = os.getenv("DB_USER", "sem_user")
DB_PASSWORD = os.getenv("DB_PASSWORD", "sem_password")
MONTHS_BACK = int(os.getenv("MONTHS_BACK", 3))
INTERVAL_MIN = int(os.getenv("INTERVAL_MIN", 5))

# ─── Definición de dispositivos (idéntica al simulador MQTT) ─────────────────
DEVICES = [
    {
        "id": "shelly-oficina-01",
        "name": "Iluminación Planta 1",
        "circuit": "lighting",
        "profile": {
            "night":    {"min": 0,    "max": 5},
            "morning":  {"min": 800,  "max": 1200},
            "work":     {"min": 1100, "max": 1400},
            "lunch":    {"min": 400,  "max": 700},
            "evening":  {"min": 1000, "max": 1300},
            "closing":  {"min": 100,  "max": 400},
            "late":     {"min": 0,    "max": 10},
        },
    },
    {
        "id": "shelly-oficina-02",
        "name": "Climatización HVAC",
        "circuit": "hvac",
        "profile": {
            "night":    {"min": 0,    "max": 50},
            "morning":  {"min": 1500, "max": 2500},
            "work":     {"min": 2000, "max": 3500},
            "lunch":    {"min": 1000, "max": 2000},
            "evening":  {"min": 2000, "max": 3200},
            "closing":  {"min": 500,  "max": 1500},
            "late":     {"min": 0,    "max": 100},
        },
    },
    {
        "id": "shelly-oficina-03",
        "name": "Equipos Informáticos",
        "circuit": "computers",
        "profile": {
            "night":    {"min": 50,   "max": 150},
            "morning":  {"min": 600,  "max": 1200},
            "work":     {"min": 1500, "max": 2200},
            "lunch":    {"min": 800,  "max": 1400},
            "evening":  {"min": 1400, "max": 2000},
            "closing":  {"min": 200,  "max": 600},
            "late":     {"min": 50,   "max": 150},
        },
    },
    {
        "id": "shelly-oficina-04",
        "name": "Cocina / Cafetería",
        "circuit": "kitchen",
        "profile": {
            "night":    {"min": 0,    "max": 20},
            "morning":  {"min": 800,  "max": 2000},
            "work":     {"min": 100,  "max": 300},
            "lunch":    {"min": 1500, "max": 3000},
            "evening":  {"min": 100,  "max": 300},
            "closing":  {"min": 50,   "max": 200},
            "late":     {"min": 0,    "max": 20},
        },
    },
    {
        "id": "shelly-oficina-05",
        "name": "Sala de Reuniones",
        "circuit": "meeting_room",
        "profile": {
            "night":    {"min": 0,    "max": 10},
            "morning":  {"min": 0,    "max": 200},
            "work":     {"min": 200,  "max": 1800},
            "lunch":    {"min": 0,    "max": 100},
            "evening":  {"min": 200,  "max": 1500},
            "closing":  {"min": 0,    "max": 100},
            "late":     {"min": 0,    "max": 10},
        },
    },
]

# ─── SQL ──────────────────────────────────────────────────────────────────────

DDL = """
-- Tabla principal de lecturas de energía (hypertable de TimescaleDB)
CREATE TABLE IF NOT EXISTS energy_readings (
    time            TIMESTAMPTZ     NOT NULL,
    device_id       TEXT            NOT NULL,
    device_name     TEXT            NOT NULL,
    circuit         TEXT            NOT NULL,
    apower          DOUBLE PRECISION,   -- Potencia activa (W)
    voltage         DOUBLE PRECISION,   -- Tensión (V)
    current         DOUBLE PRECISION,   -- Corriente (A)
    pf              DOUBLE PRECISION,   -- Factor de potencia
    reactive        DOUBLE PRECISION,   -- Potencia reactiva (VAr)
    energy_wh       DOUBLE PRECISION,   -- Energía del intervalo (Wh)
    temperature     DOUBLE PRECISION    -- Temperatura del dispositivo (°C)
);

-- Convertir en hypertable de TimescaleDB (particionada por tiempo)
SELECT create_hypertable(
    'energy_readings',
    'time',
    if_not_exists => TRUE
);

-- Índice para consultas por dispositivo + tiempo
CREATE INDEX IF NOT EXISTS idx_energy_device_time
    ON energy_readings (device_id, time DESC);

-- Índice para consultas por circuito
CREATE INDEX IF NOT EXISTS idx_energy_circuit_time
    ON energy_readings (circuit, time DESC);
"""

INSERT_SQL = """
INSERT INTO energy_readings
    (time, device_id, device_name, circuit, apower, voltage, current, pf, reactive, energy_wh, temperature)
VALUES %s
ON CONFLICT DO NOTHING;
"""

# ─── Helpers ─────────────────────────────────────────────────────────────────

def get_time_slot(hour: int) -> str:
    if 0 <= hour < 7:
        return "night"
    elif 7 <= hour < 9:
        return "morning"
    elif 9 <= hour < 14:
        return "work"
    elif 14 <= hour < 16:
        return "lunch"
    elif 16 <= hour < 19:
        return "evening"
    elif 19 <= hour < 21:
        return "closing"
    else:
        return "late"


def get_weekend_factor(weekday: int) -> float:
    return 0.05 if weekday >= 5 else 1.0


def get_seasonal_factor(month: int) -> dict:
    """
    Factor estacional por mes para HVAC y climatización.
    Invierno y verano tienen más consumo de climatización.
    """
    hvac_factors = {
        1: 1.4, 2: 1.3, 3: 1.0, 4: 0.8, 5: 0.7, 6: 1.2,
        7: 1.5, 8: 1.5, 9: 1.1, 10: 0.9, 11: 1.1, 12: 1.4
    }
    return {"hvac": hvac_factors.get(month, 1.0)}


def generate_reading(device: dict, ts: datetime, interval_min: int) -> tuple:
    """Genera una tupla de lectura lista para insertar en la BD."""
    slot = get_time_slot(ts.hour)
    weekend = get_weekend_factor(ts.weekday())
    seasonal = get_seasonal_factor(ts.month)
    profile = device["profile"][slot]

    base_power = random.uniform(profile["min"], profile["max"])
    base_power *= weekend

    # Aplicar factor estacional al HVAC
    if device["circuit"] == "hvac":
        base_power *= seasonal["hvac"]

    noise = random.gauss(0, base_power * 0.05)
    power_w = max(0.0, base_power + noise)

    voltage = random.uniform(228.0, 232.0)
    current = power_w / voltage if voltage > 0 else 0.0
    power_factor = random.uniform(0.92, 0.99)
    reactive = power_w * (1 - power_factor)
    energy_wh = power_w * (interval_min / 60)
    temperature = random.uniform(30.0, 55.0)

    return (
        ts,
        device["id"],
        device["name"],
        device["circuit"],
        round(power_w, 2),
        round(voltage, 2),
        round(current, 4),
        round(power_factor, 3),
        round(reactive, 2),
        round(energy_wh, 4),
        round(temperature, 1),
    )


# ─── Main ─────────────────────────────────────────────────────────────────────

def main():
    print("=" * 60)
    print("  SEM · Generador de Datos Históricos")
    print("=" * 60)

    # Rango de fechas
    end_dt = datetime.now().replace(second=0, microsecond=0)
    start_dt = end_dt - timedelta(days=MONTHS_BACK * 30)
    total_intervals = int((end_dt - start_dt).total_seconds() / (INTERVAL_MIN * 60))
    total_rows = total_intervals * len(DEVICES)

    print(f"  Desde:        {start_dt.strftime('%Y-%m-%d %H:%M')}")
    print(f"  Hasta:        {end_dt.strftime('%Y-%m-%d %H:%M')}")
    print(f"  Intervalo:    {INTERVAL_MIN} minutos")
    print(f"  Dispositivos: {len(DEVICES)}")
    print(f"  Total filas:  ~{total_rows:,}")
    print("=" * 60)

    # Conexión a la base de datos
    print(f"\n[DB] Conectando a {DB_HOST}:{DB_PORT}/{DB_NAME}...")
    conn = psycopg2.connect(
        host=DB_HOST, port=DB_PORT,
        dbname=DB_NAME, user=DB_USER, password=DB_PASSWORD
    )
    conn.autocommit = False
    cur = conn.cursor()

    # Crear schema
    print("[DB] Creando tabla e hypertable (si no existen)...")
    cur.execute(DDL)
    conn.commit()
    print("[DB] Schema listo.")

    # Generar e insertar datos en lotes
    BATCH_SIZE = 5000
    batch = []
    inserted = 0
    current_dt = start_dt

    print("\n[GEN] Generando datos históricos...")

    while current_dt <= end_dt:
        for device in DEVICES:
            row = generate_reading(device, current_dt, INTERVAL_MIN)
            batch.append(row)

        if len(batch) >= BATCH_SIZE:
            execute_values(cur, INSERT_SQL, batch)
            conn.commit()
            inserted += len(batch)
            progress = (inserted / total_rows) * 100
            print(
                f"  [{progress:5.1f}%] {inserted:>10,} filas insertadas  "
                f"| Hasta: {current_dt.strftime('%Y-%m-%d %H:%M')}",
                end="\r"
            )
            batch = []

        current_dt += timedelta(minutes=INTERVAL_MIN)

    # Insertar resto del último lote
    if batch:
        execute_values(cur, INSERT_SQL, batch)
        conn.commit()
        inserted += len(batch)

    print(f"\n\n[OK] Inserción completada: {inserted:,} filas en total.")

    # Estadísticas finales
    print("\n[DB] Resumen por circuito:")
    cur.execute("""
        SELECT
            circuit,
            device_name,
            COUNT(*) as lecturas,
            ROUND(AVG(apower)::numeric, 1) as avg_w,
            ROUND(MAX(apower)::numeric, 1) as max_w,
            ROUND(SUM(energy_wh)::numeric, 0) as total_wh
        FROM energy_readings
        GROUP BY circuit, device_name
        ORDER BY total_wh DESC;
    """)
    rows = cur.fetchall()
    print(f"\n  {'Circuito':<20} {'Lecturas':>10} {'Avg W':>8} {'Max W':>8} {'Total Wh':>12}")
    print("  " + "─" * 62)
    for r in rows:
        print(f"  {r[0]:<20} {r[2]:>10,} {r[3]:>8} {r[4]:>8} {r[5]:>12,.0f}")

    cur.close()
    conn.close()
    print("\n[SEM] Generación completada. ¡Base de datos lista para SEM!")


if __name__ == "__main__":
    main()
