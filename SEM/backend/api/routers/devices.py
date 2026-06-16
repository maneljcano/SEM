from fastapi import APIRouter, HTTPException, Header, Query
from pydantic import BaseModel
from jose import jwt, JWTError
import os, asyncio, aiohttp, ipaddress, socket
import psycopg2

router = APIRouter(prefix="/devices", tags=["devices"])

SECRET_KEY = os.getenv("SECRET_KEY", "cambiar-en-produccion")
ALGORITHM  = "HS256"


def get_conn():
    return psycopg2.connect(
        host=os.getenv("DB_HOST", "localhost"),
        port=int(os.getenv("DB_PORT", 5432)),
        dbname=os.getenv("DB_NAME", "sem"),
        user=os.getenv("DB_USER", "sem_user"),
        password=os.getenv("DB_PASSWORD", "sem_password"),
    )


def require_auth_admin(authorization: str = None):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Token requerido.")
    token = authorization.split(" ", 1)[1]
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        if payload.get("role") != "admin":
            raise HTTPException(status_code=403, detail="Se requiere rol de administrador.")
        return payload.get("sub")
    except JWTError:
        raise HTTPException(status_code=401, detail="Token inválido.")


def require_auth(authorization: str = None) -> str:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Token requerido.")
    token = authorization.split(" ", 1)[1]
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        return payload.get("sub")
    except JWTError:
        raise HTTPException(status_code=401, detail="Token inválido.")


class ConfigureDeviceRequest(BaseModel):
    ip:          str
    device_id:   str
    device_name: str
    circuit:     str
    mac:         str = ""
    model:       str = ""


class UpdateDeviceRequest(BaseModel):
    device_name: str
    circuit:     str


@router.get("/scan")
async def scan_network(
    network_range: str = Query("192.168.1.0/24"),
    authorization: str = Header(None),
):
    require_auth_admin(authorization)

    try:
        network = ipaddress.IPv4Network(network_range, strict=False)
    except ValueError:
        raise HTTPException(status_code=400, detail="Rango de red inválido.")

    # device_id → configured_name (None if not configured)
    configured: dict = {}
    conn = get_conn()
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT device_id, device_name FROM device_config")
            configured = {r[0]: r[1] for r in cur.fetchall()}
    except Exception:
        pass
    finally:
        conn.close()

    found = []

    async def check_ip(session, ip):
        try:
            async with session.get(
                f"http://{ip}/rpc/Shelly.GetStatus",
                timeout=aiohttp.ClientTimeout(total=1),
            ) as resp:
                if resp.status == 200:
                    data = await resp.json(content_type=None)
                    mac  = (data.get("sys", {}).get("mac") or "").lower()
                    if not mac:
                        return
                    dev_id = f"shellyplus1pm-{mac}"
                    sta_ip = data.get("wifi", {}).get("sta_ip") or str(ip)
                    found.append({
                        "ip":                 sta_ip,
                        "model":              "Shelly Plus 1PM",
                        "name":               dev_id,
                        "mac":                mac,
                        "id":                 dev_id,
                        "fw_version":         data.get("sys", {}).get("fw_id", ""),
                        "already_configured": dev_id in configured,
                        "configured_name":    configured.get(dev_id),
                    })
        except Exception:
            pass

    async with aiohttp.ClientSession() as session:
        tasks = [check_ip(session, ip) for ip in network.hosts()]
        await asyncio.gather(*tasks)

    return {"devices": found, "scanned": str(network)}


@router.post("/configure")
async def configure_device(body: ConfigureDeviceRequest, authorization: str = Header(None)):
    require_auth_admin(authorization)

    local_ip = socket.gethostbyname(socket.gethostname())

    mqtt_config = {
        "config": {
            "enable":         True,
            "server":         f"{local_ip}:1883",
            "client_id":      body.device_id,
            "user":           "",
            "pass":           "",
            "topic_prefix":   body.device_id,
            "ssl_ca":         None,
            "enable_rpc":     True,
            "enable_control": True,
            "rpc_ntf":        True,
            "status_ntf":     True,
        }
    }

    async with aiohttp.ClientSession() as session:
        async with session.post(
            f"http://{body.ip}/rpc/MQTT.SetConfig",
            json=mqtt_config,
            timeout=aiohttp.ClientTimeout(total=5),
        ) as resp:
            if resp.status != 200:
                raise HTTPException(status_code=500, detail="No se pudo configurar MQTT en el dispositivo")

        try:
            await session.post(
                f"http://{body.ip}/rpc/Shelly.Reboot",
                timeout=aiohttp.ClientTimeout(total=5),
            )
        except Exception:
            pass  # reboot drops the connection, that's expected

    conn = get_conn()
    try:
        with conn:
            with conn.cursor() as cur:
                cur.execute("""
                    INSERT INTO device_config (device_id, device_name, circuit, ip, mac, model, added_at)
                    VALUES (%s, %s, %s, %s, %s, %s, NOW())
                    ON CONFLICT (device_id) DO UPDATE SET
                        device_name = EXCLUDED.device_name,
                        circuit     = EXCLUDED.circuit,
                        ip          = EXCLUDED.ip,
                        updated_at  = NOW()
                """, (body.device_id, body.device_name, body.circuit, body.ip, body.mac, body.model))
                cur.execute("""
                    UPDATE energy_readings
                    SET device_name = %s, circuit = %s
                    WHERE device_id = %s
                """, (body.device_name, body.circuit, body.device_id))
    finally:
        conn.close()

    return {"success": True, "message": "Dispositivo configurado. Reiniciando..."}


@router.get("/configured")
def get_configured_devices(authorization: str = Header(None)):
    require_auth(authorization)
    conn = get_conn()
    try:
        with conn.cursor() as cur:
            cur.execute("""
                SELECT
                    dc.device_id, dc.device_name, dc.circuit, dc.ip,
                    dc.mac, dc.model, dc.added_at, dc.updated_at,
                    er.apower, er.voltage, er.current, er.time AS last_seen
                FROM device_config dc
                LEFT JOIN (
                    SELECT DISTINCT ON (device_id)
                        device_id, apower, voltage, current, time
                    FROM energy_readings
                    ORDER BY device_id, time DESC
                ) er ON dc.device_id = er.device_id
                ORDER BY dc.added_at DESC
            """)
            cols = ["device_id", "device_name", "circuit", "ip", "mac", "model",
                    "added_at", "updated_at", "apower", "voltage", "current", "last_seen"]
            rows = cur.fetchall()
            return [
                {k: (v.isoformat() if hasattr(v, "isoformat") else v)
                 for k, v in zip(cols, row)}
                for row in rows
            ]
    finally:
        conn.close()


@router.put("/{device_id}")
def update_device(device_id: str, body: UpdateDeviceRequest, authorization: str = Header(None)):
    require_auth_admin(authorization)
    conn = get_conn()
    try:
        with conn:
            with conn.cursor() as cur:
                cur.execute("""
                    UPDATE device_config
                    SET device_name = %s, circuit = %s, updated_at = NOW()
                    WHERE device_id = %s
                """, (body.device_name, body.circuit, device_id))
                cur.execute("""
                    UPDATE energy_readings
                    SET device_name = %s, circuit = %s
                    WHERE device_id = %s
                """, (body.device_name, body.circuit, device_id))
        return {"success": True}
    finally:
        conn.close()


@router.post("/{device_id}/reconfigure")
async def reconfigure_device(device_id: str, authorization: str = Header(None)):
    require_auth_admin(authorization)

    conn = get_conn()
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT ip FROM device_config WHERE device_id = %s", (device_id,))
            row = cur.fetchone()
    finally:
        conn.close()

    if not row or not row[0]:
        raise HTTPException(status_code=404, detail="Dispositivo no encontrado o sin IP registrada.")

    ip       = row[0]
    local_ip = socket.gethostbyname(socket.gethostname())

    mqtt_config = {
        "config": {
            "enable":         True,
            "server":         f"{local_ip}:1883",
            "client_id":      device_id,
            "user":           "",
            "pass":           "",
            "topic_prefix":   device_id,
            "ssl_ca":         None,
            "enable_rpc":     True,
            "enable_control": True,
            "rpc_ntf":        True,
            "status_ntf":     True,
        }
    }

    async with aiohttp.ClientSession() as session:
        async with session.post(
            f"http://{ip}/rpc/MQTT.SetConfig",
            json=mqtt_config,
            timeout=aiohttp.ClientTimeout(total=5),
        ) as resp:
            if resp.status != 200:
                raise HTTPException(status_code=500, detail="No se pudo configurar MQTT en el dispositivo")
        try:
            await session.post(f"http://{ip}/rpc/Shelly.Reboot", timeout=aiohttp.ClientTimeout(total=5))
        except Exception:
            pass

    return {"success": True, "message": "MQTT reconfigurado. Reiniciando..."}


@router.delete("/{device_id}")
def delete_device(device_id: str, authorization: str = Header(None)):
    require_auth_admin(authorization)
    conn = get_conn()
    try:
        with conn:
            with conn.cursor() as cur:
                cur.execute("DELETE FROM device_config WHERE device_id = %s", (device_id,))
        return {"success": True}
    finally:
        conn.close()
