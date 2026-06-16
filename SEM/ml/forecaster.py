"""
SEM · Smart Energy Manager
ml/forecaster.py — Predicción de consumo con Prophet

Entrena un modelo Prophet por dispositivo y genera predicciones
de consumo para los próximos N días.
"""

import os
import json
import pandas as pd
from prophet import Prophet
from prophet.serialize import model_to_json, model_from_json

MODELS_DIR = os.getenv("MODELS_DIR", "./models")


def train(df: pd.DataFrame, device_id: str) -> Prophet:
    """
    Entrena un modelo Prophet con el histórico de consumo.

    Args:
        df: DataFrame con columnas [ds, y] (formato Prophet)
        device_id: identificador del dispositivo

    Returns:
        Modelo Prophet entrenado
    """
    print(f"[Prophet] Entrenando modelo para {device_id} ({len(df)} registros)...")

    model = Prophet(
        yearly_seasonality=False,   # datos de pocos meses, no hay ciclo anual completo
        weekly_seasonality=True,    # patrón claro: lunes-viernes vs fin de semana
        daily_seasonality=True,     # patrón horario laboral muy marcado
        seasonality_mode="multiplicative",
        changepoint_prior_scale=0.05,
    )

    model.fit(df)
    print(f"[Prophet] Modelo entrenado para {device_id}")
    return model


def predict(model: Prophet, days: int = 7) -> pd.DataFrame:
    """
    Genera predicciones para los próximos N días.

    Returns:
        DataFrame con columnas: [ds, yhat, yhat_lower, yhat_upper]
    """
    future = model.make_future_dataframe(periods=days * 24, freq="h")
    forecast = model.predict(future)

    # Asegurar que las predicciones no sean negativas
    forecast["yhat"]       = forecast["yhat"].clip(lower=0)
    forecast["yhat_lower"] = forecast["yhat_lower"].clip(lower=0)
    forecast["yhat_upper"] = forecast["yhat_upper"].clip(lower=0)

    return forecast[["ds", "yhat", "yhat_lower", "yhat_upper"]].tail(days * 24)


def save_model(model: Prophet, device_id: str):
    """Guarda el modelo usando el serializador nativo de Prophet (JSON)."""
    os.makedirs(MODELS_DIR, exist_ok=True)
    path = os.path.join(MODELS_DIR, f"prophet_{device_id}.json")
    with open(path, "w") as f:
        f.write(model_to_json(model))
    print(f"[Prophet] Modelo guardado en {path}")


def load_model(device_id: str) -> Prophet:
    """Carga el modelo desde JSON usando el deserializador nativo de Prophet."""
    path = os.path.join(MODELS_DIR, f"prophet_{device_id}.json")
    if not os.path.exists(path):
        raise FileNotFoundError(f"Modelo no encontrado: {path}. Ejecuta train.py primero.")
    with open(path, "r") as f:
        return model_from_json(f.read())
