from fastapi import APIRouter, HTTPException, Header
from pydantic import BaseModel
from jose import jwt, JWTError
from typing import Optional
import psycopg2, os

router = APIRouter(prefix="/admin", tags=["admin"])

SECRET_KEY = os.getenv("SECRET_KEY", "cambiar-en-produccion")
ALGORITHM  = "HS256"
SYSTEM_ID  = '00000000-0000-0000-0000-000000000000'

def get_conn():
    return psycopg2.connect(
        host=os.getenv("DB_HOST", "localhost"),
        port=int(os.getenv("DB_PORT", 5432)),
        dbname=os.getenv("DB_NAME", "sem"),
        user=os.getenv("DB_USER", "sem_user"),
        password=os.getenv("DB_PASSWORD", "sem_password"),
    )

def require_admin(authorization: str = None) -> str:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Token requerido.")
    token = authorization.split(" ")[1]
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        if payload.get("role") != "admin":
            raise HTTPException(status_code=403, detail="Se requieren permisos de administrador.")
        return payload["sub"]
    except JWTError:
        raise HTTPException(status_code=401, detail="Token inválido.")

class UpdateUserBody(BaseModel):
    role:   Optional[str]  = None   # 'user' | 'admin'
    active: Optional[bool] = None

# ── GET /admin/users ──────────────────────────────────────────────────────
@router.get("/users")
def get_users(authorization: str = Header(None)):
    require_admin(authorization)
    conn = get_conn()
    try:
        with conn.cursor() as cur:
            cur.execute("""
                SELECT id, name, email, role, active, created_at, last_login
                FROM users
                WHERE id != %s AND role != 'system'
                ORDER BY created_at DESC
            """, (SYSTEM_ID,))
            rows = cur.fetchall()
            return [
                {
                    "id":         str(r[0]),
                    "name":       r[1],
                    "email":      r[2],
                    "role":       r[3],
                    "active":     r[4] if r[4] is not None else True,
                    "created_at": r[5].isoformat() if r[5] else None,
                    "last_login": r[6].isoformat() if r[6] else None,
                }
                for r in rows
            ]
    finally:
        conn.close()

# ── PUT /admin/users/{id} ─────────────────────────────────────────────────
@router.put("/users/{user_id}")
def update_user(user_id: str, body: UpdateUserBody, authorization: str = Header(None)):
    admin_id = require_admin(authorization)
    if user_id == admin_id:
        raise HTTPException(status_code=400, detail="No puedes modificar tu propio usuario.")
    conn = get_conn()
    try:
        with conn:
            with conn.cursor() as cur:
                if body.role is not None:
                    if body.role not in ('user', 'admin'):
                        raise HTTPException(status_code=400, detail="Rol inválido.")
                    cur.execute("UPDATE users SET role = %s WHERE id = %s", (body.role, user_id))
                if body.active is not None:
                    cur.execute("UPDATE users SET active = %s WHERE id = %s", (body.active, user_id))
        return {"updated": True}
    finally:
        conn.close()

# ── DELETE /admin/users/{id} ──────────────────────────────────────────────
@router.delete("/users/{user_id}")
def delete_user(user_id: str, authorization: str = Header(None)):
    admin_id = require_admin(authorization)
    if user_id == admin_id:
        raise HTTPException(status_code=400, detail="No puedes eliminar tu propio usuario.")
    conn = get_conn()
    try:
        with conn:
            with conn.cursor() as cur:
                cur.execute("DELETE FROM users WHERE id = %s AND role != 'system'", (user_id,))
        return {"deleted": True}
    finally:
        conn.close()


# ── POST /admin/invitations — generar código ──────────────────────────────
@router.post("/invitations")
def create_invitation(authorization: str = Header(None)):
    admin_id = require_admin(authorization)
    import secrets, string
    # Código formato XXXX-XXXX (8 chars alfanuméricos sin ambiguos)
    chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
    code  = ''.join(secrets.choice(chars) for _ in range(4)) + '-' + \
            ''.join(secrets.choice(chars) for _ in range(4))
    conn = get_conn()
    try:
        with conn:
            with conn.cursor() as cur:
                cur.execute("""
                    INSERT INTO invitations (code, created_by)
                    VALUES (%s, %s)
                    RETURNING id, code, created_at, expires_at
                """, (code, admin_id))
                row = cur.fetchone()
        return {
            "id":         str(row[0]),
            "code":       row[1],
            "created_at": row[2].isoformat(),
            "expires_at": row[3].isoformat(),
        }
    finally:
        conn.close()

# ── GET /admin/invitations — listar códigos ───────────────────────────────
@router.get("/invitations")
def list_invitations(authorization: str = Header(None)):
    require_admin(authorization)
    conn = get_conn()
    try:
        with conn.cursor() as cur:
            cur.execute("""
                SELECT i.id, i.code, i.created_at, i.expires_at, i.used_at,
                       u.email as used_by_email
                FROM invitations i
                LEFT JOIN users u ON u.id = i.used_by
                ORDER BY i.created_at DESC
                LIMIT 50
            """)
            rows = cur.fetchall()
            return [
                {
                    "id":            str(r[0]),
                    "code":          r[1],
                    "created_at":    r[2].isoformat(),
                    "expires_at":    r[3].isoformat(),
                    "used_at":       r[4].isoformat() if r[4] else None,
                    "used_by_email": r[5],
                    "status": "usado" if r[4] else ("expirado" if r[3].replace(tzinfo=None) < __import__('datetime').datetime.utcnow() else "activo")
                }
                for r in rows
            ]
    finally:
        conn.close()

# ── DELETE /admin/invitations/{id} — revocar código ──────────────────────
@router.delete("/invitations/{inv_id}")
def delete_invitation(inv_id: str, authorization: str = Header(None)):
    require_admin(authorization)
    conn = get_conn()
    try:
        with conn:
            with conn.cursor() as cur:
                cur.execute("DELETE FROM invitations WHERE id = %s AND used_at IS NULL", (inv_id,))
        return {"deleted": True}
    finally:
        conn.close()
