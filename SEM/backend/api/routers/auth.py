from fastapi import APIRouter, HTTPException, Header
import secrets
from typing import Optional
from pydantic import BaseModel, EmailStr
from jose import jwt, JWTError
from datetime import datetime, timedelta, timezone
import psycopg2, os, bcrypt

router = APIRouter(prefix="/auth", tags=["auth"])

SECRET_KEY   = os.getenv("SECRET_KEY", "cambiar-en-produccion")
ALGORITHM    = "HS256"
TOKEN_EXPIRE = 60 * 24  # 24 horas

def get_conn():
    return psycopg2.connect(
        host=os.getenv("DB_HOST", "localhost"),
        port=int(os.getenv("DB_PORT", 5432)),
        dbname=os.getenv("DB_NAME", "sem"),
        user=os.getenv("DB_USER", "sem_user"),
        password=os.getenv("DB_PASSWORD", "sem_password"),
    )

class RegisterRequest(BaseModel):
    name:            str
    email:           EmailStr
    password:        str
    invitation_code: str

class LoginRequest(BaseModel):
    email:    EmailStr
    password: str

def hash_password(plain: str) -> str:
    return bcrypt.hashpw(plain.encode(), bcrypt.gensalt()).decode()

def verify_password(plain: str, hashed: str) -> bool:
    return bcrypt.checkpw(plain.encode(), hashed.encode())

def create_token(user_id: str, email: str, name: str, role: str) -> str:
    expire = datetime.now(timezone.utc) + timedelta(minutes=TOKEN_EXPIRE)
    return jwt.encode(
        {"sub": user_id, "email": email, "name": name, "role": role, "exp": expire},
        SECRET_KEY, algorithm=ALGORITHM
    )

@router.post("/register", status_code=201)
def register(body: RegisterRequest):
    if len(body.password) < 8:
        raise HTTPException(status_code=400, detail="La contraseña debe tener al menos 8 caracteres.")
    conn = get_conn()
    try:
        with conn:
            with conn.cursor() as cur:
                # Validar código de invitación
                cur.execute(
                    "SELECT id FROM invitations WHERE code = %s AND used_at IS NULL AND expires_at > NOW()",
                    (body.invitation_code.upper().strip(),)
                )
                inv = cur.fetchone()
                if not inv:
                    raise HTTPException(status_code=400, detail="Código de invitación inválido o expirado.")

                # Verificar email único
                cur.execute("SELECT id FROM users WHERE email = %s", (body.email.lower(),))
                if cur.fetchone():
                    raise HTTPException(status_code=409, detail="Ya existe una cuenta con ese correo.")

                # Crear usuario
                hashed = hash_password(body.password)
                cur.execute(
                    "INSERT INTO users (name, email, password_hash) VALUES (%s, %s, %s) RETURNING id, name, email, role",
                    (body.name.strip(), body.email.lower(), hashed)
                )
                row = cur.fetchone()
                user = {"id": str(row[0]), "name": row[1], "email": row[2], "role": row[3]}

                # Marcar invitación como usada
                cur.execute(
                    "UPDATE invitations SET used_by = %s, used_at = NOW() WHERE id = %s",
                    (user["id"], inv[0])
                )

        token = create_token(user["id"], user["email"], user["name"], user["role"])
        return {"token": token, "user": user}
    finally:
        conn.close()

class UpdateProfileRequest(BaseModel):
    name: Optional[str] = None
    current_password: Optional[str] = None
    new_password: Optional[str] = None

@router.put("/profile")
def update_profile(body: UpdateProfileRequest, authorization: str = Header(None)):
    # 1. Verificar JWT y obtener user_id
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="No autorizado")
    token = authorization.split(" ", 1)[1]
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        user_id = payload.get("sub")
    except JWTError:
        raise HTTPException(status_code=401, detail="Token inválido")
    if not user_id:
        raise HTTPException(status_code=401, detail="Token inválido")

    # 2. Si new_password: verificar current_password, validar longitud ≥ 8
    new_hash = None
    if body.new_password:
        if len(body.new_password) < 8:
            raise HTTPException(status_code=400, detail="La contraseña debe tener al menos 8 caracteres.")
        if not body.current_password:
            raise HTTPException(status_code=400, detail="Debes proporcionar la contraseña actual.")
        conn = get_conn()
        try:
            with conn.cursor() as cur:
                cur.execute("SELECT password_hash FROM users WHERE id = %s", (user_id,))
                row = cur.fetchone()
                if not row or not verify_password(body.current_password, row[0]):
                    raise HTTPException(status_code=400, detail="La contraseña actual es incorrecta.")
        finally:
            conn.close()
        new_hash = hash_password(body.new_password)

    # 3. Actualizar name y/o password_hash + last_login
    conn = get_conn()
    try:
        with conn:
            with conn.cursor() as cur:
                if body.name and new_hash:
                    cur.execute(
                        "UPDATE users SET name = %s, password_hash = %s, last_login = NOW() WHERE id = %s RETURNING name",
                        (body.name.strip(), new_hash, user_id)
                    )
                elif body.name:
                    cur.execute(
                        "UPDATE users SET name = %s, last_login = NOW() WHERE id = %s RETURNING name",
                        (body.name.strip(), user_id)
                    )
                elif new_hash:
                    cur.execute(
                        "UPDATE users SET password_hash = %s, last_login = NOW() WHERE id = %s RETURNING name",
                        (new_hash, user_id)
                    )
                else:
                    cur.execute("UPDATE users SET last_login = NOW() WHERE id = %s RETURNING name", (user_id,))
                row = cur.fetchone()
                new_name = row[0] if row else None
        return {"updated": True, "name": new_name}
    finally:
        conn.close()

class ForgotPasswordRequest(BaseModel):
    email: EmailStr

@router.post("/forgot-password")
def forgot_password(body: ForgotPasswordRequest):
    # Por ahora solo devuelve ok; la lógica de email se añadirá cuando se configure SMTP
    return {"message": "ok"}

@router.post("/login")
def login(body: LoginRequest):
    conn = get_conn()
    try:
        with conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT id, name, email, password_hash, role, active FROM users WHERE email = %s",
                    (body.email.lower(),)
                )
                row = cur.fetchone()
                if not row or not verify_password(body.password, row[3]):
                    raise HTTPException(status_code=401, detail="Correo o contraseña incorrectos.")
                # Comprobar si la cuenta está activa (columna active, por defecto True)
                active = row[5] if len(row) > 5 else True
                if active is False:
                    raise HTTPException(status_code=403, detail="Esta cuenta está desactivada. Contacta con el administrador.")
                user = {"id": str(row[0]), "name": row[1], "email": row[2], "role": row[4]}
                cur.execute("UPDATE users SET last_login = NOW() WHERE id = %s", (row[0],))
        token = create_token(user["id"], user["email"], user["name"], user["role"])
        return {"token": token, "user": user}
    finally:
        conn.close()
