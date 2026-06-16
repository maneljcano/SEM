"""
SEM · Smart Energy Manager
mqtt-consumer/main.py — Consumer MQTT → TimescaleDB

Suscribe al broker MQTT, valida los mensajes de los dispositivos Shelly
y los persiste en PostgreSQL + TimescaleDB.

Soporta dos formatos:
  - Simulador:  topic sem/#
  - Shelly real: topic shellyplus1pm-XXXX/status/switch:0
"""

import json
import logging
import os
import time
from datetime import datetime, timezone

import psycopg2
from psycopg2.extras import execute_values
import paho.mqtt.client as mqtt

# ─── Logging ──────────────────────────────────────────────────────────────────
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s"
)
log = logging.getLogger("sem-consumer")

# ─── Config ───────────────────────────────────────────────────────────────────
MQTT_HOST     = os.getenv("MQTT_HOST", "localhost")
MQTT_PORT     = int(os.getenv("MQTT_PORT", 1883))
MQTT_USER     = os.getenv("MQTT_USER")
MQTT_PASSWORD = os.getenv("MQTT_PASSWORD")

MQTT_TOPIC_SIMULATOR = "sem/#"
MQTT_TOPIC_SHELLY    = "+/status/#"  # '+' debe ocupar un nivel completo; filtrar por device_id en on_message

DB_HOST     = os.getenv("DB_HOST", "localhost")
DB_PORT     = int(os.getenv("DB_PORT", 5432))
DB_NAME     = os.getenv("DB_NAME", "sem")
DB_USER     = os.getenv("DB_USER", "sem_user")
DB_PASSWORD = os.getenv("DB_PASSWORD", "sem_password")

INSERT_SQL = """
INSERT INTO energy_readings
    (time, device_id, device_name, circuit, apower, voltage, current, pf, reactive, energy_wh, temperature)
VALUES %s
ON CONFLICT DO NOTHING;
"""

# ─── DB Connection ────────────────────────────────────────────────────────────
def get_db_connection():
    return psycopg2.connect(
        host=DB_HOST, port=DB_PORT,
        dbname=DB_NAME, user=DB_USER, password=DB_PASSWORD
    )

# ─── MQTT Callbacks ───────────────────────────────────────────────────────────
def on_connect(client, userdata, flags, rc):
    if rc == 0:
        log.info(f"Conectado al broker MQTT {MQTT_HOST}:{MQTT_PORT}")
        client.subscribe(MQTT_TOPIC_SIMULATOR, qos=1)
        log.info(f"Suscrito al topic: {MQTT_TOPIC_SIMULATOR}")
        client.subscribe(MQTT_TOPIC_SHELLY, qos=0)
        log.info(f"Suscrito al topic: {MQTT_TOPIC_SHELLY}")
    else:
        log.error(f"Error de conexión MQTT, código: {rc}")


def on_message(client, userdata, msg):
    try:
        topic   = msg.topic
        payload = json.loads(msg.payload.decode("utf-8"))

        # ── Formato Shelly Pro 1PM real ───────────────────────────────────
        # Topic: shellyplus1pm-XXXX/status/switch:0
        if "/status/switch:0" in topic:
            device_id = topic.split("/")[0]
            # Buscar nombre y circuito en device_config
            try:
                conn = userdata["db"]
                cur2 = conn.cursor()
                cur2.execute(
                    "SELECT device_name, circuit FROM device_config WHERE device_id = %s",
                    (device_id,)
                )
                cfg_row = cur2.fetchone()
                cur2.close()
                device_name = cfg_row[0] if cfg_row else device_id
                circuit     = cfg_row[1] if cfg_row else "unknown"
            except Exception:
                device_name = device_id
                circuit     = "unknown"

            row = (
                datetime.now(timezone.utc).isoformat(),
                device_id,
                device_name,
                circuit,
                payload.get("apower"),
                payload.get("voltage"),
                payload.get("current"),
                payload.get("pf"),
                None,  # reactive — no disponible en este topic
                payload.get("aenergy", {}).get("total"),
                payload.get("temperature", {}).get("tC"),
            )

        # ── Formato simulador ─────────────────────────────────────────────
        elif topic.startswith("sem/"):
            row = (
                payload.get("timestamp"),
                payload.get("device_id"),
                payload.get("device_name"),
                payload.get("circuit"),
                payload.get("apower"),
                payload.get("voltage"),
                payload.get("current"),
                payload.get("pf"),
                payload.get("reactive"),
                payload.get("aenergy", {}).get("total"),
                payload.get("temperature"),
            )

        else:
            return  # topic desconocido, ignorar

        # Validar datos mínimos antes de insertar
        if not row[1] or row[4] is None:
            log.warning(f"Mensaje descartado por datos incompletos | topic={topic}")
            return

        conn = userdata["db"]
        cur  = conn.cursor()
        execute_values(cur, INSERT_SQL, [row])
        conn.commit()
        cur.close()

        log.info(
            f"[{row[1]}] "
            f"{row[4]:.1f} W | "
            f"{(row[5] or 0):.1f} V"
        )

    except Exception as e:
        log.error(f"Error procesando mensaje: {e} | topic={msg.topic}")


def on_disconnect(client, userdata, rc):
    if rc != 0:
        log.warning("Desconectado del broker MQTT. Reconectando...")

# ─── Main ─────────────────────────────────────────────────────────────────────
def main():
    log.info("SEM · MQTT Consumer arrancando...")

    # Conectar a la BD con reintentos
    db_conn = None
    for attempt in range(10):
        try:
            db_conn = get_db_connection()
            log.info("Conectado a PostgreSQL")
            break
        except Exception as e:
            log.warning(f"BD no disponible (intento {attempt + 1}/10): {e}")
            time.sleep(3)

    if not db_conn:
        log.error("No se pudo conectar a la BD. Abortando.")
        raise SystemExit(1)

    # Configurar cliente MQTT
    client = mqtt.Client(
        client_id="sem-mqtt-consumer",
        userdata={"db": db_conn, "device_names": {}, "device_circuits": {}},
    )
    client.on_connect    = on_connect
    client.on_message    = on_message
    client.on_disconnect = on_disconnect

    if MQTT_USER and MQTT_PASSWORD:
        client.username_pw_set(MQTT_USER, MQTT_PASSWORD)

    client.connect(MQTT_HOST, MQTT_PORT, keepalive=60)
    client.loop_forever()


if __name__ == "__main__":
    main()
