from fastapi import APIRouter, Query, Header, HTTPException
from jose import jwt, JWTError
import psycopg2, os, numpy as np
try:
    import joblib
except ImportError:
    import pickle as joblib
from datetime import datetime, timezone

router = APIRouter(prefix="/anomalies", tags=["anomalies"])

SECRET_KEY = os.getenv("SECRET_KEY", "cambiar-en-produccion")
ALGORITHM  = "HS256"
MODELS_DIR = os.getenv("MODELS_DIR", "/app/models")

def anomaly_level(score: float) -> dict:
    """Clasifica el score de Isolation Forest en niveles de severidad."""
    if score > -0.55:
        return {"level": "normal",    "label": "Normal",     "emoji": "⚪", "color": "#888888"}
    elif score > -0.65:
        return {"level": "uncommon",  "label": "Poco común", "emoji": "🟡", "color": "#FFD700"}
    elif score > -0.75:
        return {"level": "rare",      "label": "Raro",       "emoji": "🟠", "color": "#FFA500"}
    elif score > -0.85:
        return {"level": "very_rare", "label": "Muy raro",   "emoji": "🔴", "color": "#FF4500"}
    else:
        return {"level": "extreme",   "label": "Extremo",    "emoji": "🚨", "color": "#FF0000"}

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

def load_model(device_id: str):
    """Carga el modelo y scaler de Isolation Forest para un dispositivo."""
    model_path  = os.path.join(MODELS_DIR, f"anomaly_model_{device_id}.pkl")
    scaler_path = os.path.join(MODELS_DIR, f"anomaly_scaler_{device_id}.pkl")
    if not os.path.exists(model_path) or not os.path.exists(scaler_path):
        return None, None
    model  = joblib.load(model_path)
    scaler = joblib.load(scaler_path)
    return model, scaler

def build_features(row):
    """Construye las 7 features que usa Isolation Forest."""
    dt = row['time']
    return [
        row['apower']  or 0,
        row['voltage'] or 0,
        row['current'] or 0,
        row['pf']      or 0,
        dt.hour,
        dt.weekday(),
        1 if dt.weekday() >= 5 else 0,
    ]

# ── GET /anomalies ────────────────────────────────────────────────────────
@router.get("")
def get_anomalies(
    from_dt:   str  = Query(...),
    to_dt:     str  = Query(...),
    device_id: str  = Query(None),
    limit:     int  = Query(200, ge=1, le=1000),
    min_level: str  = Query(None),  # uncommon, rare, very_rare, extreme
    authorization: str = Header(None),
):
    require_auth(authorization)
    conn = get_conn()
    try:
        with conn.cursor() as cur:
            q = """
                SELECT time, device_id, device_name, circuit,
                       apower, voltage, current, pf
                FROM energy_readings
                WHERE time BETWEEN %s AND %s
            """
            params = [from_dt, to_dt]
            if device_id:
                q += " AND device_id = %s"
                params.append(device_id)
            q += " ORDER BY time DESC LIMIT 10000"
            cur.execute(q, params)
            cols = ['time','device_id','device_name','circuit','apower','voltage','current','pf']
            rows = [dict(zip(cols, r)) for r in cur.fetchall()]

        if not rows:
            return []

        # Agrupar por dispositivo y aplicar el modelo
        by_device = {}
        for r in rows:
            by_device.setdefault(r['device_id'], []).append(r)

        anomalies = []
        for dev_id, dev_rows in by_device.items():
            model, scaler = load_model(dev_id)
            if not model:
                continue

            features = [build_features(r) for r in dev_rows]
            X = np.array(features)
            X_scaled = scaler.transform(X)
            preds  = model.predict(X_scaled)       # 1=normal, -1=anomalía
            scores = model.score_samples(X_scaled) # más negativo = más anómalo

            for r, pred, score in zip(dev_rows, preds, scores):
                if pred == -1:
                    level_info = anomaly_level(float(score))
                    anomalies.append({
                        "time":        r['time'].isoformat(),
                        "device_id":   r['device_id'],
                        "device_name": r['device_name'],
                        "circuit":     r['circuit'],
                        "apower":      r['apower'],
                        "voltage":     r['voltage'],
                        "current":     r['current'],
                        "score":       round(float(score), 4),
                        "level":       level_info["level"],
                        "level_label": level_info["label"],
                        "level_emoji": level_info["emoji"],
                        "level_color": level_info["color"],
                    })

        # Filtrar por nivel mínimo si se especifica
        LEVEL_ORDER = ["normal", "uncommon", "rare", "very_rare", "extreme"]
        if min_level and min_level in LEVEL_ORDER:
            min_idx = LEVEL_ORDER.index(min_level)
            anomalies = [a for a in anomalies if LEVEL_ORDER.index(a['level']) >= min_idx]

        # Ordenar por score (más anómalo primero) y limitar
        anomalies.sort(key=lambda x: x['score'])
        return anomalies[:limit]

    finally:
        conn.close()
