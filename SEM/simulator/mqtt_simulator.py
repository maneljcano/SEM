"""
SEM · Smart Energy Manager
mqtt_simulator.py — Simulador MQTT de dispositivos Shelly para oficina

Simula 5 circuitos eléctricos de una oficina publicando mensajes MQTT
con patrones de consumo realistas (horario laboral, fines de semana, etc.)

Requisitos:
    pip install paho-mqtt

Uso:
    python mqtt_simulator.py

Variables de entorno (opcionales):
    MQTT_HOST     → localhost (por defecto)
    MQTT_PORT     → 1883 (por defecto)
    MQTT_USER     → sin autenticación (por defecto)
    MQTT_PASSWORD → sin autenticación (por defecto)
    INTERVAL_SEC  → 10 (segundos entre publicaciones, por defecto)
"""

import json
import os
import random
import time
from datetime import datetime

import paho.mqtt.client as mqtt

# ─── Configuración MQTT ───────────────────────────────────────────────────────
MQTT_HOST = os.getenv("MQTT_HOST", "localhost")
MQTT_PORT = int(os.getenv("MQTT_PORT", 1883))
MQTT_USER = os.getenv("MQTT_USER", None)
MQTT_PASSWORD = os.getenv("MQTT_PASSWORD", None)
INTERVAL_SEC = int(os.getenv("INTERVAL_SEC", 10))

# ─── Definición de circuitos (dispositivos Shelly) ───────────────────────────
# Cada dispositivo tiene un perfil de consumo base por franja horaria
# potencia en Watts
DEVICES = [
    {
        "id": "shelly-oficina-01",
        "name": "Iluminación Planta 1",
        "circuit": "lighting",
        "topic": "sem/oficina/shelly-oficina-01/status",
        # consumo base (W) por franja: noche, mañana, mediodía, tarde, noche
        "profile": {
            "night":    {"min": 0,    "max": 5},      # 00-07h apagado casi
            "morning":  {"min": 800,  "max": 1200},   # 07-09h encendido progresivo
            "work":     {"min": 1100, "max": 1400},   # 09-14h plena actividad
            "lunch":    {"min": 400,  "max": 700},    # 14-16h mitad encendido
            "evening":  {"min": 1000, "max": 1300},   # 16-19h vuelta actividad
            "closing":  {"min": 100,  "max": 400},    # 19-21h cierre progresivo
            "late":     {"min": 0,    "max": 10},     # 21-00h apagado
        },
    },
    {
        "id": "shelly-oficina-02",
        "name": "Climatización HVAC",
        "circuit": "hvac",
        "topic": "sem/oficina/shelly-oficina-02/status",
        "profile": {
            "night":    {"min": 0,    "max": 50},
            "morning":  {"min": 1500, "max": 2500},
            "work":     {"min": 2000, "max": 3500},
            "lunch":    {"min": 1000, "max": 2000},
            "evening":  {"min": 2000, "max": 3200},
            "closing":  {"min": 500,  "max": 1500},
            "late":     {"min": 0,    "max": 100},
        },
    },
    {
        "id": "shelly-oficina-03",
        "name": "Equipos Informáticos",
        "circuit": "computers",
        "topic": "sem/oficina/shelly-oficina-03/status",
        "profile": {
            "night":    {"min": 50,   "max": 150},    # standby servidores
            "morning":  {"min": 600,  "max": 1200},
            "work":     {"min": 1500, "max": 2200},
            "lunch":    {"min": 800,  "max": 1400},
            "evening":  {"min": 1400, "max": 2000},
            "closing":  {"min": 200,  "max": 600},
            "late":     {"min": 50,   "max": 150},
        },
    },
    {
        "id": "shelly-oficina-04",
        "name": "Cocina / Cafetería",
        "circuit": "kitchen",
        "topic": "sem/oficina/shelly-oficina-04/status",
        "profile": {
            "night":    {"min": 0,    "max": 20},
            "morning":  {"min": 800,  "max": 2000},   # café matutino
            "work":     {"min": 100,  "max": 300},
            "lunch":    {"min": 1500, "max": 3000},   # pico hora comida
            "evening":  {"min": 100,  "max": 300},
            "closing":  {"min": 50,   "max": 200},
            "late":     {"min": 0,    "max": 20},
        },
    },
    {
        "id": "shelly-oficina-05",
        "name": "Sala de Reuniones",
        "circuit": "meeting_room",
        "topic": "sem/oficina/shelly-oficina-05/status",
        "profile": {
            "night":    {"min": 0,    "max": 10},
            "morning":  {"min": 0,    "max": 200},
            "work":     {"min": 200,  "max": 1800},   # uso intermitente
            "lunch":    {"min": 0,    "max": 100},
            "evening":  {"min": 200,  "max": 1500},
            "closing":  {"min": 0,    "max": 100},
            "late":     {"min": 0,    "max": 10},
        },
    },
]


# ─── Helpers ─────────────────────────────────────────────────────────────────

def get_time_slot(hour: int) -> str:
    """Devuelve la franja horaria según la hora del día."""
    if 0 <= hour < 7:
        return "night"
    elif 7 <= hour < 9:
        return "morning"
    elif 9 <= hour < 14:
        return "work"
    elif 14 <= hour < 16:
        return "lunch"
    elif 16 <= hour < 19:
        return "evening"
    elif 19 <= hour < 21:
        return "closing"
    else:
        return "late"


def get_weekend_factor(weekday: int) -> float:
    """Reduce el consumo en fines de semana (0=lunes, 6=domingo)."""
    if weekday >= 5:  # sábado o domingo
        return 0.05  # 5% del consumo normal
    return 1.0


def generate_reading(device: dict, now: datetime) -> dict:
    """
    Genera una lectura de consumo realista para un dispositivo Shelly.
    El formato del payload imita la respuesta real de la API Shelly.
    """
    slot = get_time_slot(now.hour)
    weekend_factor = get_weekend_factor(now.weekday())
    profile = device["profile"][slot]

    # Consumo base con ruido gaussiano
    base_power = random.uniform(profile["min"], profile["max"])
    base_power *= weekend_factor

    # Añadir variación aleatoria ±5%
    noise = random.gauss(0, base_power * 0.05)
    power_w = max(0.0, base_power + noise)

    # Simular tensión y corriente a partir de la potencia
    voltage = random.uniform(228.0, 232.0)
    current = power_w / voltage if voltage > 0 else 0.0
    power_factor = random.uniform(0.92, 0.99)
    reactive_power = power_w * (1 - power_factor)

    # Energía acumulada del día (simplificada)
    energy_wh = power_w * (INTERVAL_SEC / 3600)

    return {
        "device_id": device["id"],
        "device_name": device["name"],
        "circuit": device["circuit"],
        "timestamp": now.isoformat(),
        "apower": round(power_w, 2),          # Potencia activa (W)
        "voltage": round(voltage, 2),          # Tensión (V)
        "current": round(current, 4),          # Corriente (A)
        "pf": round(power_factor, 3),          # Factor de potencia
        "reactive": round(reactive_power, 2),  # Potencia reactiva (VAr)
        "aenergy": {
            "total": round(energy_wh, 4),      # Energía del intervalo (Wh)
            "minute_ts": int(now.timestamp()),
        },
        "temperature": round(random.uniform(30.0, 55.0), 1),  # Temperatura del dispositivo
    }


# ─── Callbacks MQTT ──────────────────────────────────────────────────────────

def on_connect(client, userdata, flags, rc):
    if rc == 0:
        print(f"[MQTT] Conectado al broker {MQTT_HOST}:{MQTT_PORT}")
    else:
        print(f"[MQTT] Error de conexión, código: {rc}")


def on_publish(client, userdata, mid):
    pass  # silencioso para no saturar el log


# ─── Main ─────────────────────────────────────────────────────────────────────

def main():
    client = mqtt.Client(client_id="sem-mqtt-simulator")
    client.on_connect = on_connect
    client.on_publish = on_publish

    if MQTT_USER and MQTT_PASSWORD:
        client.username_pw_set(MQTT_USER, MQTT_PASSWORD)

    print(f"[SEM] Iniciando simulador MQTT")
    print(f"[SEM] Broker: {MQTT_HOST}:{MQTT_PORT}")
    print(f"[SEM] Dispositivos: {len(DEVICES)}")
    print(f"[SEM] Intervalo: {INTERVAL_SEC}s")
    print(f"[SEM] Topics: sem/oficina/<device_id>/status")
    print("─" * 50)

    client.connect(MQTT_HOST, MQTT_PORT, keepalive=60)
    client.loop_start()

    try:
        while True:
            now = datetime.now()
            for device in DEVICES:
                reading = generate_reading(device, now)
                payload = json.dumps(reading)
                result = client.publish(device["topic"], payload, qos=1)

                print(
                    f"[{now.strftime('%H:%M:%S')}] {device['name']:<30} "
                    f"{reading['apower']:>8.1f} W  "
                    f"{reading['voltage']} V  "
                    f"PF={reading['pf']}"
                )

            print(f"{'─' * 50} (próxima en {INTERVAL_SEC}s)")
            time.sleep(INTERVAL_SEC)

    except KeyboardInterrupt:
        print("\n[SEM] Simulador detenido.")
    finally:
        client.loop_stop()
        client.disconnect()


if __name__ == "__main__":
    main()
