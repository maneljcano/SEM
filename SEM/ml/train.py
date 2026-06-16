"""
SEM · Smart Energy Manager
ml/train.py — Entrenamiento de todos los modelos ML

Ejecutar manualmente o programar con n8n/cron para reentrenar
periódicamente con nuevos datos históricos.

Uso:
    python train.py
"""

from data_loader import load_devices, load_hourly_consumption, load_raw_readings
from forecaster import train as train_prophet, save_model as save_prophet
from anomaly_detector import train as train_anomaly, save as save_anomaly


def main():
    print("=" * 60)
    print("  SEM · Entrenamiento de Modelos ML")
    print("=" * 60)

    devices = load_devices()
    if not devices:
        print("[ERROR] No hay dispositivos en la base de datos.")
        print("        Ejecuta el simulador primero.")
        return

    print(f"\n[INFO] Dispositivos encontrados: {len(devices)}")
    for d in devices:
        print(f"  · {d['id']} — {d['name']} ({d['circuit']})")

    print("\n── Fase 1: Forecasting con Prophet ─────────────────────")
    for device in devices:
        try:
            df = load_hourly_consumption(device_id=device["id"], months=3)
            if len(df) < 48:
                print(f"[SKIP] {device['id']}: datos insuficientes ({len(df)} registros)")
                continue
            model = train_prophet(df, device["id"])
            save_prophet(model, device["id"])
        except Exception as e:
            print(f"[ERROR] {device['id']}: {e}")

    print("\n── Fase 2: Detección de Anomalías con Isolation Forest ─")
    for device in devices:
        try:
            df = load_raw_readings(device_id=device["id"], days=90)
            if len(df) < 100:
                print(f"[SKIP] {device['id']}: datos insuficientes ({len(df)} registros)")
                continue
            model, scaler = train_anomaly(df, device["id"])
            save_anomaly(model, scaler, device["id"])
        except Exception as e:
            print(f"[ERROR] {device['id']}: {e}")

    print("\n[OK] Entrenamiento completado. Modelos guardados en ./models/")


if __name__ == "__main__":
    main()
