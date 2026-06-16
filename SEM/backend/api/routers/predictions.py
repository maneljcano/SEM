from fastapi import APIRouter, Query, Header, HTTPException
from jose import jwt, JWTError
import psycopg2, os, json
from datetime import datetime, timezone

router = APIRouter(prefix="/predictions", tags=["predictions"])

SECRET_KEY = os.getenv("SECRET_KEY", "cambiar-en-produccion")
ALGORITHM  = "HS256"
MODELS_DIR = os.getenv("MODELS_DIR", "/app/models")

def get_conn():
    return psycopg2.connect(
        host=os.getenv("DB_HOST", "localhost"),
        port=int(os.getenv("DB_PORT", 5432)),
        dbname=os.getenv("DB_NAME", "sem"),
        user=os.getenv("DB_USER", "sem_user"),
        password=os.getenv("DB_PASSWORD", "sem_password"),
    )

def require_auth(authorization: str = None) -> str:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Token requerido.")
    token = authorization.split(" ")[1]
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        return payload["sub"]
    except JWTError:
        raise HTTPException(status_code=401, detail="Token inválido.")

# ── GET /predictions/{device_id} ──────────────────────────────────────────
@router.get("/{device_id}")
def get_prediction(
    device_id: str,
    days: int = Query(7, ge=1, le=30),
    authorization: str = Header(None),
):
    require_auth(authorization)

    # Cargar modelo Prophet (JSON nativo)
    model_path = os.path.join(MODELS_DIR, f"prophet_{device_id}.json")
    if not os.path.exists(model_path):
        raise HTTPException(
            status_code=404,
            detail=f"Modelo Prophet no encontrado para {device_id}. Ejecuta el entrenamiento ML primero."
        )

    try:
        from prophet.serialize import model_from_json
        from prophet import Prophet
        import pandas as pd
        import numpy as np

        with open(model_path, "r") as f:
            model = model_from_json(f.read())

        # Generar predicción
        future   = model.make_future_dataframe(periods=days * 24, freq="h")
        forecast = model.predict(future)
        forecast["yhat"]       = forecast["yhat"].clip(lower=0)
        forecast["yhat_lower"] = forecast["yhat_lower"].clip(lower=0)
        forecast["yhat_upper"] = forecast["yhat_upper"].clip(lower=0)

        # Devolver solo el futuro (no el histórico)
        future_df = forecast.tail(days * 24)

        # Obtener histórico reciente (últimos 7 días) para contexto en la gráfica
        conn = get_conn()
        try:
            with conn.cursor() as cur:
                cur.execute("""
                    SELECT time_bucket('1 hour', time) AS hour,
                           AVG(apower) AS apower,
                           MAX(device_name) AS device_name
                    FROM energy_readings
                    WHERE device_id = %s
                      AND time >= NOW() - INTERVAL '7 days'
                    GROUP BY hour
                    ORDER BY hour
                """, (device_id,))
                rows = cur.fetchall()
                historical = [
                    {"time": r[0].isoformat(), "apower": round(float(r[1] or 0), 2)}
                    for r in rows
                ]
                device_name = rows[0][2] if rows else device_id
        finally:
            conn.close()

        return {
            "device_id":   device_id,
            "device_name": device_name,
            "days":        days,
            "historical":  historical,
            "forecast": [
                {
                    "time":       row.ds.isoformat(),
                    "yhat":       round(float(row.yhat), 2),
                    "yhat_lower": round(float(row.yhat_lower), 2),
                    "yhat_upper": round(float(row.yhat_upper), 2),
                }
                for row in future_df.itertuples()
            ]
        }

    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error generando predicción: {str(e)}")

# ── GET /predictions — lista dispositivos con modelo disponible ────────────
@router.get("")
def list_predictions(authorization: str = Header(None)):
    require_auth(authorization)
    import glob
    models = glob.glob(os.path.join(MODELS_DIR, "prophet_*.json"))
    device_ids = [os.path.basename(m).replace("prophet_", "").replace(".json", "") for m in models]

    conn = get_conn()
    try:
        with conn.cursor() as cur:
            cur.execute("""
                SELECT DISTINCT device_id, MAX(device_name) as device_name, MAX(circuit) as circuit
                FROM energy_readings
                WHERE device_id = ANY(%s)
                GROUP BY device_id
            """, (device_ids,))
            rows = cur.fetchall()
            return [
                {"device_id": r[0], "device_name": r[1], "circuit": r[2]}
                for r in rows
            ]
    finally:
        conn.close()
