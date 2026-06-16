import subprocess, threading, os
from fastapi import APIRouter, Header, HTTPException
from jose import jwt, JWTError
from datetime import datetime, timezone

router = APIRouter(prefix="/ml", tags=["ml"])

SECRET_KEY = os.getenv("SECRET_KEY", "cambiar-en-produccion")
ALGORITHM  = "HS256"

training_status = {"running": False, "last_result": None, "last_run": None, "last_output": None}


def require_admin(authorization: str = None):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Token requerido.")
    token = authorization.split(" ", 1)[1]
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        if payload.get("role") != "admin":
            raise HTTPException(status_code=403, detail="Se requiere rol de administrador.")
    except JWTError:
        raise HTTPException(status_code=401, detail="Token inválido.")


def run_training():
    global training_status
    try:
        result = subprocess.run(
            ["docker", "compose", "--profile", "ml", "run", "--rm", "ml", "python", "train.py"],
            capture_output=True, text=True, timeout=600,
            cwd=os.getenv("PROJECT_DIR", "/app"),
        )
        training_status["last_result"] = "success" if result.returncode == 0 else "error"
        training_status["last_output"] = (result.stdout or result.stderr or "")[-500:]
    except Exception as e:
        training_status["last_result"] = "error"
        training_status["last_output"] = str(e)
    finally:
        training_status["running"] = False
        training_status["last_run"] = datetime.now(timezone.utc).isoformat()


@router.post("/train")
def start_training(authorization: str = Header(None)):
    require_admin(authorization)
    if training_status["running"]:
        raise HTTPException(409, "Ya hay un entrenamiento en curso")
    training_status["running"] = True
    training_status["last_result"] = None
    threading.Thread(target=run_training, daemon=True).start()
    return {"started": True}


@router.get("/train/status")
def get_training_status(authorization: str = Header(None)):
    require_admin(authorization)
    return training_status
