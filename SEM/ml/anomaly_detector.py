"""
SEM · Smart Energy Manager
ml/anomaly_detector.py — Detección de anomalías con scikit-learn

Detecta lecturas de consumo anómalas usando Isolation Forest,
un algoritmo no supervisado ideal cuando no tenemos etiquetas de anomalías.
"""

import os
import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest
from sklearn.preprocessing import StandardScaler

MODELS_DIR = os.getenv("MODELS_DIR", "./models")


def build_features(df: pd.DataFrame) -> pd.DataFrame:
    """
    Construye features temporales y eléctricas para el modelo.
    """
    df = df.copy()
    df["hour"]      = pd.to_datetime(df["time"]).dt.hour
    df["weekday"]   = pd.to_datetime(df["time"]).dt.weekday
    df["is_weekend"] = (df["weekday"] >= 5).astype(int)

    features = ["apower", "voltage", "current", "pf", "hour", "weekday", "is_weekend"]
    return df[features].fillna(0)


def train(df: pd.DataFrame, device_id: str, contamination: float = 0.005):
    """
    Entrena el detector de anomalías para un dispositivo.

    Args:
        df: DataFrame con lecturas en bruto
        device_id: identificador del dispositivo
        contamination: fracción esperada de anomalías (0.005 = 0.5%)

    Returns:
        Tuple (modelo, scaler)
    """
    print(f"[Anomaly] Entrenando para {device_id} ({len(df)} registros)...")

    X = build_features(df)
    scaler = StandardScaler()
    X_scaled = scaler.fit_transform(X)

    model = IsolationForest(
        n_estimators=100,
        contamination=contamination,
        random_state=42,
        n_jobs=-1,
    )
    model.fit(X_scaled)
    print(f"[Anomaly] Modelo entrenado para {device_id}")
    return model, scaler


def detect(df: pd.DataFrame, model: IsolationForest, scaler: StandardScaler) -> pd.DataFrame:
    """
    Detecta anomalías en un DataFrame de lecturas.

    Returns:
        DataFrame original con columna 'is_anomaly' (True/False)
        y 'anomaly_score' (más negativo = más anómalo)
    """
    X = build_features(df)
    X_scaled = scaler.transform(X)

    predictions = model.predict(X_scaled)         # 1 = normal, -1 = anomalía
    scores      = model.score_samples(X_scaled)   # score de anomalía

    result = df.copy()
    result["is_anomaly"]    = predictions == -1
    result["anomaly_score"] = np.round(scores, 4)
    return result


def save(model, scaler, device_id: str):
    os.makedirs(MODELS_DIR, exist_ok=True)
    joblib.dump(model,  os.path.join(MODELS_DIR, f"anomaly_model_{device_id}.pkl"))
    joblib.dump(scaler, os.path.join(MODELS_DIR, f"anomaly_scaler_{device_id}.pkl"))
    print(f"[Anomaly] Modelo guardado para {device_id}")


def load(device_id: str):
    model  = joblib.load(os.path.join(MODELS_DIR, f"anomaly_model_{device_id}.pkl"))
    scaler = joblib.load(os.path.join(MODELS_DIR, f"anomaly_scaler_{device_id}.pkl"))
    return model, scaler
