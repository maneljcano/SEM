from fastapi import APIRouter, HTTPException, Header
from pydantic import BaseModel
from jose import jwt, JWTError
from typing import List, Optional, Any
import os, json, secrets
import psycopg2
from datetime import datetime
import anthropic

router = APIRouter(prefix="/chat", tags=["chat"])

SECRET_KEY  = os.getenv("SECRET_KEY", "cambiar-en-produccion")
ALGORITHM   = "HS256"
SHARED_USER = '00000000-0000-0000-0000-000000000000'
ADMIN_TOOLS = ["create_invitation", "list_users", "change_user_role", "toggle_user_active", "update_energy_config"]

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
    token = authorization.split(" ", 1)[1]
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        user_id = payload.get("sub")
        if not user_id:
            raise HTTPException(status_code=401, detail="Token inválido.")
        return user_id
    except JWTError:
        raise HTTPException(status_code=401, detail="Token inválido.")

class ChatRequest(BaseModel):
    message: str
    history: List[Any] = []
    user_role: Optional[str] = "user"

# ── Herramientas disponibles ──────────────────────────────────────────────
TOOLS = [
    # CONSULTA DE DATOS
    {
        "name": "get_realtime_readings",
        "description": "Obtiene las lecturas de consumo en tiempo real de todos los dispositivos (últimos 5 minutos)",
        "input_schema": {"type": "object", "properties": {}, "required": []}
    },
    {
        "name": "get_summary",
        "description": "Obtiene el resumen de consumo agregado por período",
        "input_schema": {
            "type": "object",
            "properties": {
                "period": {"type": "string", "enum": ["hour", "day", "week", "month"]}
            },
            "required": ["period"]
        }
    },
    {
        "name": "get_devices",
        "description": "Obtiene la lista de todos los dispositivos con su estado actual",
        "input_schema": {"type": "object", "properties": {}, "required": []}
    },
    {
        "name": "get_anomalies",
        "description": "Obtiene las anomalías detectadas en un período",
        "input_schema": {
            "type": "object",
            "properties": {
                "period": {"type": "string", "enum": ["today", "week", "month"]},
                "min_level": {"type": "string", "enum": ["uncommon", "rare", "very_rare", "extreme"]}
            },
            "required": ["period"]
        }
    },
    {
        "name": "get_historic",
        "description": "Obtiene el histórico de consumo de un dispositivo específico",
        "input_schema": {
            "type": "object",
            "properties": {
                "device_id": {"type": "string"},
                "period": {"type": "string", "enum": ["day", "week", "month"]}
            },
            "required": ["device_id", "period"]
        }
    },
    {
        "name": "get_groups",
        "description": "Obtiene la estructura actual de grupos de dispositivos",
        "input_schema": {"type": "object", "properties": {}, "required": []}
    },

    # GESTIÓN DE GRUPOS
    {
        "name": "create_group",
        "description": "Crea un nuevo grupo de dispositivos. Puede ser raíz o subgrupo",
        "input_schema": {
            "type": "object",
            "properties": {
                "name": {"type": "string"},
                "parent_id": {"type": "string", "description": "ID del grupo padre. Omitir para grupo raíz"}
            },
            "required": ["name"]
        }
    },
    {
        "name": "rename_group",
        "description": "Renombra un grupo existente",
        "input_schema": {
            "type": "object",
            "properties": {
                "group_id": {"type": "string"},
                "new_name": {"type": "string"}
            },
            "required": ["group_id", "new_name"]
        }
    },
    {
        "name": "delete_group",
        "description": "Elimina un grupo. Requiere confirmación previa del usuario",
        "input_schema": {
            "type": "object",
            "properties": {
                "group_id": {"type": "string"},
                "confirmed": {"type": "boolean", "description": "El usuario ha confirmado la eliminación"}
            },
            "required": ["group_id", "confirmed"]
        }
    },
    {
        "name": "add_device_to_group",
        "description": "Añade un dispositivo a un grupo existente",
        "input_schema": {
            "type": "object",
            "properties": {
                "device_id": {"type": "string"},
                "group_id": {"type": "string"}
            },
            "required": ["device_id", "group_id"]
        }
    },
    {
        "name": "remove_device_from_group",
        "description": "Elimina un dispositivo de un grupo",
        "input_schema": {
            "type": "object",
            "properties": {
                "device_id": {"type": "string"},
                "group_id": {"type": "string"}
            },
            "required": ["device_id", "group_id"]
        }
    },

    # GESTIÓN DE USUARIOS (solo admins)
    {
        "name": "create_invitation",
        "description": "Genera un código de invitación para un nuevo usuario. Solo admins",
        "input_schema": {"type": "object", "properties": {}, "required": []}
    },
    {
        "name": "list_users",
        "description": "Lista todos los usuarios con su rol y estado. Solo admins",
        "input_schema": {"type": "object", "properties": {}, "required": []}
    },
    {
        "name": "change_user_role",
        "description": "Cambia el rol de un usuario entre user y admin. Solo admins",
        "input_schema": {
            "type": "object",
            "properties": {
                "user_id": {"type": "string"},
                "role": {"type": "string", "enum": ["user", "admin"]}
            },
            "required": ["user_id", "role"]
        }
    },
    {
        "name": "toggle_user_active",
        "description": "Activa o desactiva una cuenta. Requiere confirmación. Solo admins",
        "input_schema": {
            "type": "object",
            "properties": {
                "user_id": {"type": "string"},
                "active": {"type": "boolean"},
                "confirmed": {"type": "boolean"}
            },
            "required": ["user_id", "active", "confirmed"]
        }
    },

    # AJUSTES
    {
        "name": "get_energy_config",
        "description": "Obtiene la configuración actual de tarifas (precio kWh, potencia contratada)",
        "input_schema": {"type": "object", "properties": {}, "required": []}
    },
    {
        "name": "update_energy_config",
        "description": "Actualiza las tarifas eléctricas. Solo admins",
        "input_schema": {
            "type": "object",
            "properties": {
                "price_kwh": {"type": "number"},
                "contracted_power": {"type": "number"}
            },
            "required": []
        }
    },
]

# ── Ejecutor de herramientas ──────────────────────────────────────────────
def execute_tool(name, inp, user_role, user_id):
    if name in ADMIN_TOOLS and user_role != "admin":
        return {"error": "No tienes permisos de administrador para esta acción"}

    conn = get_conn()
    try:
        with conn.cursor() as cur:

            if name == "get_realtime_readings":
                cur.execute("""
                    SELECT DISTINCT ON (device_id) device_id, device_name, circuit, apower, voltage, current, pf, time
                    FROM energy_readings WHERE time >= NOW() - INTERVAL '5 minutes'
                    ORDER BY device_id, time DESC
                """)
                cols = ["device_id", "device_name", "circuit", "apower", "voltage", "current", "pf", "time"]
                return [dict(zip(cols, r)) for r in cur.fetchall()]

            elif name == "get_summary":
                period = inp.get("period", "day")
                cur.execute("""
                    SELECT time_bucket('1 hour', time) as hour,
                           SUM(apower) as total_w, SUM(energy_wh) as total_wh
                    FROM energy_readings
                    WHERE time >= NOW() - CASE %s
                        WHEN 'hour'  THEN INTERVAL '1 hour'
                        WHEN 'day'   THEN INTERVAL '1 day'
                        WHEN 'week'  THEN INTERVAL '7 days'
                        WHEN 'month' THEN INTERVAL '30 days'
                    END
                    GROUP BY hour ORDER BY hour
                """, (period,))
                rows = cur.fetchall()
                return {
                    "period": period,
                    "buckets": [
                        {"time": str(r[0]), "total_w": round(float(r[1] or 0), 2), "total_wh": round(float(r[2] or 0), 2)}
                        for r in rows
                    ]
                }

            elif name == "get_devices":
                cur.execute("""
                    SELECT DISTINCT ON (device_id) device_id, device_name, circuit, apower, voltage, current, time
                    FROM energy_readings ORDER BY device_id, time DESC
                """)
                cols = ["device_id", "device_name", "circuit", "apower", "voltage", "current", "time"]
                return [dict(zip(cols, r)) for r in cur.fetchall()]

            elif name == "get_anomalies":
                period = inp.get("period", "today")
                delta = {"today": "1 day", "week": "7 days", "month": "30 days"}.get(period, "1 day")
                cur.execute("""
                    SELECT time, device_id, device_name, circuit, apower, voltage, current
                    FROM energy_readings
                    WHERE time >= NOW() - INTERVAL %s
                    ORDER BY time DESC LIMIT 1000
                """, (delta,))
                rows = cur.fetchall()
                cols = ["time", "device_id", "device_name", "circuit", "apower", "voltage", "current"]
                return {"count": len(rows), "samples": [dict(zip(cols, r)) for r in rows[:10]]}

            elif name == "get_historic":
                device_id = inp["device_id"]
                period = inp.get("period", "day")
                delta = {"day": "1 day", "week": "7 days", "month": "30 days"}.get(period, "1 day")
                cur.execute("""
                    SELECT time_bucket('1 hour', time) as hour, AVG(apower) as avg_w, MAX(apower) as max_w
                    FROM energy_readings
                    WHERE device_id = %s AND time >= NOW() - INTERVAL %s
                    GROUP BY hour ORDER BY hour
                """, (device_id, delta))
                rows = cur.fetchall()
                return {
                    "device_id": device_id,
                    "period": period,
                    "data": [
                        {"time": str(r[0]), "avg_w": round(float(r[1] or 0), 2), "max_w": round(float(r[2] or 0), 2)}
                        for r in rows
                    ]
                }

            elif name == "get_groups":
                cur.execute(
                    "SELECT value FROM user_settings WHERE user_id = %s AND key = 'device_groups'",
                    (SHARED_USER,)
                )
                row = cur.fetchone()
                return row[0] if row else []

            elif name in ["create_group", "rename_group", "delete_group", "add_device_to_group", "remove_device_from_group"]:
                cur.execute(
                    "SELECT value FROM user_settings WHERE user_id = %s AND key = 'device_groups'",
                    (SHARED_USER,)
                )
                row = cur.fetchone()
                groups = row[0] if row else []

                gen_id = lambda: f"g-{int(datetime.now().timestamp()*1000)}-{secrets.token_hex(3)}"

                def find_and_modify(nodes, action, **kwargs):
                    if action == "create":
                        parent_id = kwargs.get("parent_id")
                        new_group = {"id": gen_id(), "name": kwargs["name"], "type": "group", "children": []}
                        if not parent_id:
                            nodes.append(new_group)
                            return nodes, new_group["id"]
                        for n in nodes:
                            if n.get("type") == "group":
                                if n["id"] == parent_id:
                                    n["children"].append(new_group)
                                    return nodes, new_group["id"]
                                n["children"], gid = find_and_modify(n["children"], action, **kwargs)
                                if gid:
                                    return nodes, gid
                        return nodes, None

                    elif action == "rename":
                        for n in nodes:
                            if n.get("type") == "group":
                                if n["id"] == kwargs["group_id"]:
                                    n["name"] = kwargs["new_name"]
                                    return nodes, True
                                n["children"], ok = find_and_modify(n["children"], action, **kwargs)
                                if ok:
                                    return nodes, True
                        return nodes, False

                    elif action == "delete":
                        if not kwargs.get("confirmed"):
                            return nodes, False
                        new_nodes = [n for n in nodes if not (n.get("type") == "group" and n["id"] == kwargs["group_id"])]
                        changed = len(new_nodes) != len(nodes)
                        if not changed:
                            for n in new_nodes:
                                if n.get("type") == "group":
                                    n["children"], changed = find_and_modify(n["children"], action, **kwargs)
                                    if changed:
                                        break
                        return new_nodes, changed

                    elif action == "add_device":
                        for n in nodes:
                            if n.get("type") == "group":
                                if n["id"] == kwargs["group_id"]:
                                    existing_ids = [c["device_id"] for c in n["children"] if c.get("type") == "device"]
                                    if kwargs["device_id"] not in existing_ids:
                                        n["children"].insert(0, {"type": "device", "device_id": kwargs["device_id"], "children": []})
                                    return nodes, True
                                n["children"], ok = find_and_modify(n["children"], action, **kwargs)
                                if ok:
                                    return nodes, True
                        return nodes, False

                    elif action == "remove_device":
                        for n in nodes:
                            if n.get("type") == "group":
                                if n["id"] == kwargs["group_id"]:
                                    n["children"] = [c for c in n["children"] if not (c.get("type") == "device" and c.get("device_id") == kwargs["device_id"])]
                                    return nodes, True
                                n["children"], ok = find_and_modify(n["children"], action, **kwargs)
                                if ok:
                                    return nodes, True
                        return nodes, False

                    return nodes, None

                action_map = {
                    "create_group":            ("create",        {"name": inp["name"], "parent_id": inp.get("parent_id")}),
                    "rename_group":            ("rename",        {"group_id": inp["group_id"], "new_name": inp["new_name"]}),
                    "delete_group":            ("delete",        {"group_id": inp["group_id"], "confirmed": inp.get("confirmed", False)}),
                    "add_device_to_group":     ("add_device",    {"device_id": inp["device_id"], "group_id": inp["group_id"]}),
                    "remove_device_from_group":("remove_device", {"device_id": inp["device_id"], "group_id": inp["group_id"]}),
                }
                action, kwargs = action_map[name]
                new_groups, result = find_and_modify(groups, action, **kwargs)

                if not result and name == "delete_group" and not inp.get("confirmed"):
                    return {"needs_confirmation": True, "message": "¿Confirmas que quieres eliminar este grupo?"}

                with conn:
                    cur.execute("""
                        INSERT INTO user_settings (user_id, key, value, updated_at)
                        VALUES (%s, 'device_groups', %s, NOW())
                        ON CONFLICT (user_id, key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
                    """, (SHARED_USER, json.dumps(new_groups)))
                return {"success": True, "action": name, "result": result}

            elif name == "create_invitation":
                chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
                code = ''.join(secrets.choice(chars) for _ in range(4)) + '-' + ''.join(secrets.choice(chars) for _ in range(4))
                with conn:
                    cur.execute(
                        "INSERT INTO invitations (code, created_by) VALUES (%s, %s) RETURNING code, expires_at",
                        (code, user_id)
                    )
                    row = cur.fetchone()
                return {"code": row[0], "expires_at": str(row[1])}

            elif name == "list_users":
                cur.execute(
                    "SELECT id, name, email, role, active, created_at, last_login FROM users WHERE role != 'system' ORDER BY created_at DESC"
                )
                cols = ["id", "name", "email", "role", "active", "created_at", "last_login"]
                return [dict(zip(cols, r)) for r in cur.fetchall()]

            elif name == "change_user_role":
                with conn:
                    cur.execute(
                        "UPDATE users SET role = %s WHERE id = %s AND id != %s",
                        (inp["role"], inp["user_id"], user_id)
                    )
                return {"success": True, "user_id": inp["user_id"], "new_role": inp["role"]}

            elif name == "toggle_user_active":
                if not inp.get("confirmed"):
                    return {"needs_confirmation": True, "message": f"¿Confirmas {'activar' if inp['active'] else 'desactivar'} esta cuenta?"}
                with conn:
                    cur.execute(
                        "UPDATE users SET active = %s WHERE id = %s AND id != %s",
                        (inp["active"], inp["user_id"], user_id)
                    )
                return {"success": True, "user_id": inp["user_id"], "active": inp["active"]}

            elif name == "get_energy_config":
                cur.execute(
                    "SELECT value FROM user_settings WHERE user_id = %s AND key = 'energy_config'",
                    (SHARED_USER,)
                )
                row = cur.fetchone()
                return row[0] if row else {"price_kwh": 0.18, "contracted_power": 15}

            elif name == "update_energy_config":
                cur.execute(
                    "SELECT value FROM user_settings WHERE user_id = %s AND key = 'energy_config'",
                    (SHARED_USER,)
                )
                row = cur.fetchone()
                current = row[0] if row else {"price_kwh": 0.18, "contracted_power": 15}
                if "price_kwh" in inp:
                    current["price_kwh"] = inp["price_kwh"]
                if "contracted_power" in inp:
                    current["contracted_power"] = inp["contracted_power"]
                with conn:
                    cur.execute("""
                        INSERT INTO user_settings (user_id, key, value, updated_at)
                        VALUES (%s, 'energy_config', %s, NOW())
                        ON CONFLICT (user_id, key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
                    """, (SHARED_USER, json.dumps(current)))
                return {"success": True, "config": current}

            return {"error": f"Herramienta desconocida: {name}"}
    finally:
        conn.close()

# ── GET /chat/history ────────────────────────────────────────────────────
@router.get("/history")
def get_history(authorization: str = Header(None)):
    user_id = require_auth(authorization)
    conn = get_conn()
    try:
        with conn.cursor() as cur:
            cur.execute("""
                SELECT id, role, content, chart_data, actions, created_at
                FROM chat_history
                WHERE user_id = %s
                ORDER BY created_at ASC
                LIMIT 50
            """, (user_id,))
            cols = ["id", "role", "content", "chart_data", "actions", "created_at"]
            return [dict(zip(cols, r)) for r in cur.fetchall()]
    finally:
        conn.close()

# ── DELETE /chat/history ──────────────────────────────────────────────────
@router.delete("/history")
def delete_history(authorization: str = Header(None)):
    user_id = require_auth(authorization)
    conn = get_conn()
    try:
        with conn:
            with conn.cursor() as cur:
                cur.execute("DELETE FROM chat_history WHERE user_id = %s", (user_id,))
        return {"deleted": True}
    finally:
        conn.close()

# ── System prompt ─────────────────────────────────────────────────────────
SYSTEM_PROMPT = """
Eres el asistente inteligente de SEM (Smart Energy Manager).
Tienes herramientas para consultar datos reales y ejecutar acciones en el sistema.

CAPACIDADES:
- Consultar consumo en tiempo real, histórico y resumen por período
- Ver y gestionar grupos de dispositivos (crear, renombrar, eliminar, mover dispositivos)
- Gestionar usuarios e invitaciones (solo si el usuario es admin)
- Consultar y modificar tarifas eléctricas (solo admins)

COMPORTAMIENTO:
- Antes de eliminar grupos o desactivar usuarios, siempre pide confirmación explícita
- Si el usuario no tiene permisos para una acción, explícalo con claridad
- Cuando muestres datos numéricos graficables, incluye al final del mensaje:
|||CHART_START|||
{"type": "bar", "title": "...", "data": [{"name": "...", "value": N}], "unit": "W"}
|||CHART_END|||
- Responde siempre en español, de forma concisa y clara
- Cuando ejecutes una acción confirma exactamente qué hiciste
"""

# ── Endpoint ──────────────────────────────────────────────────────────────
@router.post("")
def chat(body: ChatRequest, authorization: str = Header(None)):
    api_key = os.getenv("ANTHROPIC_API_KEY")
    if not api_key:
        raise HTTPException(status_code=503, detail="Asistente no configurado. Falta ANTHROPIC_API_KEY.")

    user_id   = require_auth(authorization)
    user_role = body.user_role or "user"

    client = anthropic.Anthropic(api_key=api_key)

    messages = list(body.history) + [{"role": "user", "content": body.message}]

    actions_taken = []
    response = None

    try:
        for _ in range(10):
            response = client.messages.create(
                model="claude-sonnet-4-6",
                max_tokens=2048,
                system=SYSTEM_PROMPT,
                tools=TOOLS,
                messages=messages,
            )

            if response.stop_reason != "tool_use":
                break

            tool_results = []
            for block in response.content:
                if block.type == "tool_use":
                    result = execute_tool(block.name, block.input, user_role, user_id)
                    tool_results.append({
                        "type": "tool_result",
                        "tool_use_id": block.id,
                        "content": json.dumps(result, default=str),
                    })
                    actions_taken.append(block.name)

            messages.append({"role": "assistant", "content": response.content})
            messages.append({"role": "user", "content": tool_results})

    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error del asistente: {str(e)}")

    if response is None:
        raise HTTPException(status_code=500, detail="No se recibió respuesta del asistente.")

    # Extraer texto de la respuesta final
    final_text = ""
    for block in response.content:
        if hasattr(block, "text"):
            final_text += block.text

    # Extraer chart_data incrustado si existe
    chart_data = None
    if "|||CHART_START|||" in final_text:
        try:
            chart_json = final_text.split("|||CHART_START|||")[1].split("|||CHART_END|||")[0].strip()
            chart_data = json.loads(chart_json)
            final_text = final_text.split("|||CHART_START|||")[0].strip()
        except Exception:
            pass

    # Persistir en BD
    try:
        conn = get_conn()
        with conn:
            with conn.cursor() as cur:
                cur.execute(
                    "INSERT INTO chat_history (user_id, role, content) VALUES (%s, 'user', %s)",
                    (user_id, body.message)
                )
                cur.execute(
                    """INSERT INTO chat_history (user_id, role, content, chart_data, actions)
                       VALUES (%s, 'assistant', %s, %s, %s)""",
                    (
                        user_id,
                        final_text,
                        json.dumps(chart_data) if chart_data else None,
                        json.dumps(actions_taken) if actions_taken else None,
                    )
                )
        conn.close()
    except Exception:
        pass  # No bloquear la respuesta si falla la persistencia

    return {
        "response": final_text,
        "chart_data": chart_data,
        "actions_taken": actions_taken,
    }
