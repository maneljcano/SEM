from fastapi import APIRouter, HTTPException, Header
from pydantic import BaseModel
from jose import jwt, JWTError
from typing import Any
import psycopg2, os, json

# Dos routers separados con prefijos distintos
router        = APIRouter(prefix="/settings",        tags=["settings"])
shared_router = APIRouter(prefix="/shared-settings", tags=["shared-settings"])

SECRET_KEY  = os.getenv("SECRET_KEY", "cambiar-en-produccion")
ALGORITHM   = "HS256"
SHARED_USER = '00000000-0000-0000-0000-000000000000'

def get_conn():
    return psycopg2.connect(
        host=os.getenv("DB_HOST", "localhost"),
        port=int(os.getenv("DB_PORT", 5432)),
        dbname=os.getenv("DB_NAME", "sem"),
        user=os.getenv("DB_USER", "sem_user"),
        password=os.getenv("DB_PASSWORD", "sem_password"),
    )

def get_user_id(authorization: str = None) -> str:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Token requerido.")
    token = authorization.split(" ")[1]
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        return payload["sub"]
    except JWTError:
        raise HTTPException(status_code=401, detail="Token inválido.")

class SettingBody(BaseModel):
    value: Any

# ── /settings/{key} — por usuario ────────────────────────────────────────
@router.get("/{key:path}")
def get_setting(key: str, authorization: str = Header(None)):
    user_id = get_user_id(authorization)
    conn = get_conn()
    try:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT value FROM user_settings WHERE user_id = %s AND key = %s",
                (user_id, key)
            )
            row = cur.fetchone()
            return {"key": key, "value": row[0] if row else None}
    finally:
        conn.close()

@router.put("/{key:path}")
def save_setting(key: str, body: SettingBody, authorization: str = Header(None)):
    user_id = get_user_id(authorization)
    conn = get_conn()
    try:
        with conn:
            with conn.cursor() as cur:
                cur.execute("""
                    INSERT INTO user_settings (user_id, key, value, updated_at)
                    VALUES (%s, %s, %s, NOW())
                    ON CONFLICT (user_id, key)
                    DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
                    """, (user_id, key, json.dumps(body.value)))
        return {"key": key, "saved": True}
    finally:
        conn.close()

# ── /shared-settings/{key} — compartido para todos ───────────────────────
@shared_router.get("/{key:path}")
def get_shared_setting(key: str, authorization: str = Header(None)):
    get_user_id(authorization)
    conn = get_conn()
    try:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT value, updated_at FROM user_settings WHERE user_id = %s AND key = %s",
                (SHARED_USER, key)
            )
            row = cur.fetchone()
            return {
                "key":        key,
                "value":      row[0] if row else None,
                "updated_at": row[1].isoformat() if row else None,
            }
    finally:
        conn.close()

@shared_router.put("/{key:path}")
def save_shared_setting(key: str, body: SettingBody, authorization: str = Header(None)):
    get_user_id(authorization)
    conn = get_conn()
    try:
        with conn:
            with conn.cursor() as cur:
                cur.execute("""
                    INSERT INTO user_settings (user_id, key, value, updated_at)
                    VALUES (%s, %s, %s, NOW())
                    ON CONFLICT (user_id, key)
                    DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
                    RETURNING updated_at
                    """, (SHARED_USER, key, json.dumps(body.value)))
                row = cur.fetchone()
        return {"key": key, "saved": True, "updated_at": row[0].isoformat()}
    finally:
        conn.close()
