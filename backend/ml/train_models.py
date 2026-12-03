"""Reproducible training and evaluation pipeline for Predictive Maintenance Copilot.

Dataset: AI4I 2020 Predictive Maintenance Dataset (UCI Machine Learning Repository).
Models:
  1. RandomForestClassifier (binary Machine Failure prediction, balanced class weights)
  2. RandomForestClassifier (multi-class Failure Category prediction, no target leakage)
  3. IsolationForest (unsupervised sensor anomaly detection)
"""

from datetime import datetime, timezone
import json
from pathlib import Path
from typing import Any, Dict, List

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest, RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

RANDOM_STATE = 42

BASE_DIR = Path(__file__).resolve().parent
DATA_PATH = BASE_DIR / "data" / "ai4i2020.csv"
ARTIFACTS_DIR = BASE_DIR / "artifacts"

FEATURE_COLUMNS: List[str] = [
    "Air temperature [K]",
    "Process temperature [K]",
    "Rotational speed [rpm]",
    "Torque [Nm]",
    "Tool wear [min]",
]

FEATURE_KEY_MAP: Dict[str, str] = {
    "Air temperature [K]": "air_temperature",
    "Process temperature [K]": "process_temperature",
    "Rotational speed [rpm]": "rotational_speed",
    "Torque [Nm]": "torque",
    "Tool wear [min]": "tool_wear",
}

TARGET_COLUMN = "Machine failure"
FAILURE_MODE_FLAGS = ["TWF", "HDF", "PWF", "OSF", "RNF"]


def _derive_failure_category(row: pd.Series) -> str:
    """Map ground-truth failure flags to a single primary failure category label."""
    if int(row[TARGET_COLUMN]) == 0:
        return "No Failure"
    for flag in FAILURE_MODE_FLAGS:
        if flag in row and int(row[flag]) == 1:
            return flag
    return "General Failure"


def load_and_clean_dataset(csv_path: Path = DATA_PATH) -> tuple[pd.DataFrame, Dict[str, Any]]:
    if not csv_path.exists():
        raise FileNotFoundError(f"Dataset not found at {csv_path}")

    raw_df = pd.read_csv(csv_path)
    initial_rows = len(raw_df)
    missing_before = {col: int(raw_df[col].isna().sum()) for col in raw_df.columns}

    # Drop rows with missing target label
    df = raw_df.dropna(subset=[TARGET_COLUMN]).copy()

    # Remove duplicate records (full duplicates and duplicate Product IDs if any)
    df = df.drop_duplicates()
    if "Product ID" in df.columns:
        df = df.drop_duplicates(subset=["Product ID"], keep="first")

    # Enforce numeric types on selected features; coerce invalid strings to NaN so
    # SimpleImputer inside the training pipeline handles them without leakage.
    for col in FEATURE_COLUMNS:
        df[col] = pd.to_numeric(df[col], errors="coerce")

    df[TARGET_COLUMN] = df[TARGET_COLUMN].astype(int)
    df["failure_category"] = df.apply(_derive_failure_category, axis=1)

    cleaning_summary = {
        "initial_rows": int(initial_rows),
        "rows_after_dedup": int(len(df)),
        "duplicates_removed": int(initial_rows - len(df)),
        "missing_values_detected": missing_before,
        "failure_rate_pct": round(float(df[TARGET_COLUMN].mean() * 100.0), 3),
        "class_distribution": {
            "no_failure_0": int((df[TARGET_COLUMN] == 0).sum()),
            "failure_1": int((df[TARGET_COLUMN] == 1).sum()),
        },
    }
    return df, cleaning_summary


def train_and_evaluate(csv_path: Path = DATA_PATH, artifacts_dir: Path = ARTIFACTS_DIR) -> Dict[str, Any]:
    artifacts_dir.mkdir(parents=True, exist_ok=True)
    df, cleaning_summary = load_and_clean_dataset(csv_path)

    # Feature selection: strictly use the 5 physical sensor measurements (no UDI/Product ID/failure flags)
    X = df[FEATURE_COLUMNS].copy()
    y = df[TARGET_COLUMN].copy()
    y_mode = df["failure_category"].copy()

    # Split BEFORE any preprocessing or fitting to eliminate data leakage
    X_train, X_test, y_train, y_test, y_mode_train, y_mode_test = train_test_split(
        X,
        y,
        y_mode,
        test_size=0.20,
        stratify=y,
        random_state=RANDOM_STATE,
    )

    # 1. Binary Failure Prediction Pipeline (Random Forest with balanced_subsample for class imbalance)
    failure_pipeline = Pipeline(
        steps=[
            ("imputer", SimpleImputer(strategy="median")),
            ("scaler", StandardScaler()),
            (
                "classifier",
                RandomForestClassifier(
                    n_estimators=300,
                    max_depth=14,
                    min_samples_leaf=2,
                    class_weight="balanced_subsample",
                    random_state=RANDOM_STATE,
                    n_jobs=-1,
                ),
            ),
        ]
    )
    failure_pipeline.fit(X_train, y_train)

    # 2. Failure Category Pipeline (Random Forest trained strictly on the 5 sensor features)
    mode_pipeline = Pipeline(
        steps=[
            ("imputer", SimpleImputer(strategy="median")),
            ("scaler", StandardScaler()),
            (
                "classifier",
                RandomForestClassifier(
                    n_estimators=250,
                    max_depth=14,
                    min_samples_leaf=2,
                    class_weight="balanced_subsample",
                    random_state=RANDOM_STATE,
                    n_jobs=-1,
                ),
            ),
        ]
    )
    mode_pipeline.fit(X_train, y_mode_train)

    # 3. Unsupervised Anomaly Detection Pipeline (Isolation Forest fit ONLY on healthy X_train samples)
    healthy_train_X = X_train[y_train == 0]
    anomaly_contamination = 0.05
    anomaly_pipeline = Pipeline(
        steps=[
            ("imputer", SimpleImputer(strategy="median")),
            ("scaler", StandardScaler()),
            (
                "detector",
                IsolationForest(
                    n_estimators=200,
                    contamination=anomaly_contamination,
                    random_state=RANDOM_STATE,
                    n_jobs=-1,
                ),
            ),
        ]
    )
    anomaly_pipeline.fit(healthy_train_X)

    # Evaluate on held-out X_test
    y_pred = failure_pipeline.predict(X_test)
    y_prob = failure_pipeline.predict_proba(X_test)[:, 1]
    cm = confusion_matrix(y_test, y_pred)

    y_mode_pred = mode_pipeline.predict(X_test)
    iso_pred_raw = anomaly_pipeline.predict(X_test)  # -1 = anomaly, 1 = normal
    iso_is_anomaly = (iso_pred_raw == -1).astype(int)

    # Normal operating baseline statistics computed strictly on healthy X_train rows
    healthy_train = X_train[y_train == 0]
    baseline_stats: Dict[str, Dict[str, float]] = {}
    for col in FEATURE_COLUMNS:
        series = healthy_train[col].dropna()
        baseline_stats[col] = {
            "key": FEATURE_KEY_MAP[col],
            "mean": round(float(series.mean()), 3),
            "std": round(float(series.std(ddof=1)), 3),
            "p05": round(float(series.quantile(0.05)), 3),
            "p95": round(float(series.quantile(0.95)), 3),
            "min": round(float(series.min()), 3),
            "max": round(float(series.max()), 3),
        }

    rf_clf = failure_pipeline.named_steps["classifier"]
    feature_importances = {
        col: round(float(imp), 4)
        for col, imp in sorted(
            zip(FEATURE_COLUMNS, rf_clf.feature_importances_),
            key=lambda item: item[1],
            reverse=True,
        )
    }

    metrics_payload: Dict[str, Any] = {
        "model_version": "ai4i2020-rf-iforest-v1",
        "trained_at": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC"),
        "dataset": {
            "name": "AI4I 2020 Predictive Maintenance Dataset (UCI)",
            "features": FEATURE_COLUMNS,
            "train_samples": int(len(X_train)),
            "test_samples": int(len(X_test)),
            **cleaning_summary,
        },
        "failure_classifier_metrics": {
            "algorithm": "RandomForestClassifier (class_weight='balanced_subsample')",
            "accuracy": round(float(accuracy_score(y_test, y_pred)), 4),
            "precision": round(float(precision_score(y_test, y_pred, zero_division=0)), 4),
            "recall": round(float(recall_score(y_test, y_pred, zero_division=0)), 4),
            "f1_score": round(float(f1_score(y_test, y_pred, zero_division=0)), 4),
            "roc_auc": round(float(roc_auc_score(y_test, y_prob)), 4),
            "confusion_matrix": {
                "labels": ["No Failure (0)", "Failure (1)"],
                "matrix": cm.tolist(),
                "tn": int(cm[0][0]),
                "fp": int(cm[0][1]),
                "fn": int(cm[1][0]),
                "tp": int(cm[1][1]),
            },
        },
        "failure_mode_classifier_metrics": {
            "algorithm": "RandomForestClassifier (multi-class failure mode)",
            "accuracy": round(float(accuracy_score(y_mode_test, y_mode_pred)), 4),
            "weighted_f1": round(float(f1_score(y_mode_test, y_mode_pred, average="weighted", zero_division=0)), 4),
            "classes": [str(c) for c in mode_pipeline.classes_],
        },
        "anomaly_detector_metrics": {
            "algorithm": "IsolationForest (fit on healthy training samples)",
            "contamination": anomaly_contamination,
            "test_anomalies_flagged": int(iso_is_anomaly.sum()),
            "test_anomaly_rate": round(float(iso_is_anomaly.mean()), 4),
            "failure_capture_recall": round(float(recall_score(y_test, iso_is_anomaly, zero_division=0)), 4),
        },
        "feature_importances": feature_importances,
        "healthy_baseline_stats": baseline_stats,
    }

    # Save trained pipelines and metrics
    joblib.dump(failure_pipeline, artifacts_dir / "failure_rf_pipeline.joblib")
    joblib.dump(mode_pipeline, artifacts_dir / "failure_mode_rf_pipeline.joblib")
    joblib.dump(anomaly_pipeline, artifacts_dir / "anomaly_iforest_pipeline.joblib")
    with open(artifacts_dir / "model_metrics.json", "w", encoding="utf-8") as f:
        json.dump(metrics_payload, f, indent=2)

    return metrics_payload


if __name__ == "__main__":
    results = train_and_evaluate()
    print(json.dumps(results, indent=2))
