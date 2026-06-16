"""
SEM · Smart Energy Manager
ml/data_loader.py — Carga datos de TimescaleDB para entrenamiento ML

Utilidades para extraer y preparar datos históricos de consumo
en el formato que esperan scikit-learn y Prophet.
"""

import os
import pandas as pd
import psycopg2

DB_CONFIG = {
    "host":     os.getenv("DB_HOST", "localhost"),
    "port":     int(os.getenv("DB_PORT", 5432)),
    "dbname":   os.getenv("DB_NAME", "sem"),
    "user":     os.getenv("DB_USER", "sem_user"),
    "password": os.getenv("DB_PASSWORD", "sem_password"),
}


def get_connection():
    return psycopg2.connect(**DB_CONFIG)


def load_hourly_consumption(device_id: str = None, months: int = 3) -> pd.DataFrame:
    """
    Carga el consumo agregado por hora de los últimos N meses.
    Si device_id es None, agrega todos los dispositivos.

    Retorna un DataFrame con columnas: [ds, y]
    donde ds=timestamp y y=potencia media (W) — formato Prophet.
    """
    filter_clause = "AND device_id = %(device_id)s" if device_id else ""

    query = f"""
        SELECT
            time_bucket('1 hour', time) AS ds,
            AVG(apower)                 AS y
        FROM energy_readings
        WHERE time >= NOW() - INTERVAL '{months} months'
        {filter_clause}
        GROUP BY ds
        ORDER BY ds ASC
    """

    params = {"device_id": device_id} if device_id else {}

    conn = get_connection()
    df = pd.read_sql(query, conn, params=params)
    conn.close()

    df["ds"] = pd.to_datetime(df["ds"], utc=True).dt.tz_localize(None)
    df["y"] = df["y"].fillna(0).clip(lower=0)
    return df


def load_raw_readings(device_id: str = None, days: int = 30) -> pd.DataFrame:
    """
    Carga lecturas en bruto de los últimos N días para detección de anomalías.
    """
    filter_clause = "AND device_id = %(device_id)s" if device_id else ""

    query = f"""
        SELECT time, device_id, circuit, apower, voltage, current, pf
        FROM energy_readings
        WHERE time >= NOW() - INTERVAL '{days} days'
        {filter_clause}
        ORDER BY time ASC
    """

    params = {"device_id": device_id} if device_id else {}

    conn = get_connection()
    df = pd.read_sql(query, conn, params=params)
    conn.close()

    df["time"] = pd.to_datetime(df["time"], utc=True)
    return df


def load_devices() -> list:
    """Lista todos los device_id únicos disponibles."""
    conn = get_connection()
    cur = conn.cursor()
    cur.execute("SELECT DISTINCT device_id, device_name, circuit FROM energy_readings ORDER BY device_id")
    devices = [{"id": r[0], "name": r[1], "circuit": r[2]} for r in cur.fetchall()]
    conn.close()
    return devices
