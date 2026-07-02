from fastapi import FastAPI, Query
from fastapi.middleware.cors import CORSMiddleware
from datetime import datetime, timedelta, timezone
import psycopg2, os
from routers.auth import router as auth_router
from routers.settings import router as settings_router, shared_router
from routers.admin import router as admin_router
from routers.anomalies import router as anomalies_router
from routers.predictions import router as predictions_router
from routers.chat import router as chat_router
from routers.devices import router as devices_router
from routers.ml import router as ml_router

app = FastAPI(title="SEM API", version="1.0.0", description="Smart Energy Manager — API REST")

# ── CORS ──────────────────────────────────────────────────────────────────
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Routers ───────────────────────────────────────────────────────────────
app.include_router(auth_router)
app.include_router(settings_router)
app.include_router(shared_router)
app.include_router(admin_router)
app.include_router(anomalies_router)
app.include_router(predictions_router)
app.include_router(chat_router)
app.include_router(devices_router)
app.include_router(ml_router)

# ── DB ────────────────────────────────────────────────────────────────────
def get_conn():
    return psycopg2.connect(
        host=os.getenv("DB_HOST", "localhost"),
        port=os.getenv("DB_PORT", 5432),
        dbname=os.getenv("DB_NAME", "sem"),
        user=os.getenv("DB_USER", "sem_user"),
        password=os.getenv("DB_PASSWORD", "sem_password"),
    )

# ── Startup ───────────────────────────────────────────────────────────────
@app.on_event("startup")
def startup():
    print("SEM API arrancando...")

# ── GET /health ───────────────────────────────────────────────────────────
@app.get("/health")
def health():
    try:
        conn = get_conn()
        conn.close()
        return {"status": "ok", "db": "connected"}
    except Exception as e:
        return {"status": "error", "db": str(e)}

# ── GET /devices ──────────────────────────────────────────────────────────
@app.get("/devices")
def get_devices():
    conn = get_conn()
    try:
        with conn.cursor() as cur:
            cur.execute("""
                SELECT DISTINCT ON (device_id)
                    device_id, device_name, circuit,
                    apower, voltage, current, time
                FROM energy_readings
                ORDER BY device_id, time DESC
            """)
            rows = cur.fetchall()
            return [
                {
                    "device_id":   r[0], "device_name": r[1],
                    "circuit":     r[2], "apower":      r[3],
                    "voltage":     r[4], "current":     r[5],
                    "last_seen":   r[6].isoformat() if r[6] else None,
                }
                for r in rows
            ]
    finally:
        conn.close()

# ── GET /readings/realtime ────────────────────────────────────────────────
@app.get("/readings/realtime")
def get_realtime(minutes: int = Query(5, ge=1, le=60)):
    conn = get_conn()
    try:
        with conn.cursor() as cur:
            cur.execute("""
                SELECT time, device_id, device_name, circuit,
                       apower, voltage, current, pf, energy_wh
                FROM energy_readings
                WHERE time >= NOW() - INTERVAL '%s minutes'
                ORDER BY time DESC
            """, (minutes,))
            rows = cur.fetchall()
            return [
                {
                    "time":        r[0].isoformat(), "device_id":   r[1],
                    "device_name": r[2],             "circuit":     r[3],
                    "apower":      r[4],             "voltage":     r[5],
                    "current":     r[6],             "pf":          r[7],
                    "energy_wh":   r[8],
                }
                for r in rows
            ]
    finally:
        conn.close()

# ── GET /readings/historic ────────────────────────────────────────────────
@app.get("/readings/historic")
def get_historic(
    from_dt:   str = Query(...),
    to_dt:     str = Query(...),
    device_id: str = Query(None),
    circuit:   str = Query(None),
):
    conn = get_conn()
    try:
        with conn.cursor() as cur:
            q = """
                SELECT time_bucket('1 hour', time) AS time,
                       device_id,
                       MAX(device_name) AS device_name,
                       circuit,
                       AVG(apower) AS apower,
                       AVG(voltage) AS voltage,
                       AVG(current) AS current,
                       AVG(pf) AS pf,
                       SUM(energy_wh) AS energy_wh
                FROM energy_readings
                WHERE time BETWEEN %s AND %s
            """
            params = [from_dt, to_dt]
            if device_id: q += " AND device_id = %s"; params.append(device_id)
            if circuit:   q += " AND circuit = %s";   params.append(circuit)
            q += " GROUP BY time_bucket('1 hour', time), device_id, circuit ORDER BY time ASC"
            cur.execute(q, params)
            rows = cur.fetchall()
            return [
                {
                    "time": r[0].isoformat(), "device_id":   r[1],
                    "device_name": r[2],      "circuit":     r[3],
                    "apower": r[4],           "voltage":     r[5],
                    "current": r[6],          "pf":          r[7],
                    "energy_wh": r[8],
                }
                for r in rows
            ]
    finally:
        conn.close()

# ── GET /readings/summary ─────────────────────────────────────────────────
@app.get("/readings/summary")
def get_summary(period: str = Query("day", regex="^(hour|day|week|month)$")):
    intervals = {"hour": "1 hour", "day": "1 day", "week": "1 week", "month": "1 month"}
    conn = get_conn()
    try:
        with conn.cursor() as cur:
            cur.execute(f"""
                SELECT
                    circuit,
                    ROUND(AVG(apower)::numeric, 1)    AS avg_w,
                    ROUND(MAX(apower)::numeric, 1)    AS max_w,
                    ROUND(SUM(energy_wh)::numeric, 2) AS total_wh,
                    COUNT(*)                           AS readings
                FROM energy_readings
                WHERE time >= NOW() - INTERVAL '{intervals[period]}'
                GROUP BY circuit
                ORDER BY avg_w DESC
            """)
            rows = cur.fetchall()
            return [
                {
                    "circuit":  r[0], "avg_w":    float(r[1]),
                    "max_w":    float(r[2]), "total_wh": float(r[3]),
                    "readings": r[4],
                }
                for r in rows
            ]
    finally:
        conn.close()
