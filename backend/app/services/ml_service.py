"""Production ML inference service backed by trained Random Forest and Isolation Forest models."""

import json
import math
from pathlib import Path
from typing import Any, Dict, List, Optional

import joblib
import pandas as pd

from ml.train_models import ARTIFACTS_DIR, FEATURE_COLUMNS, train_and_evaluate

FAILURE_CATEGORY_LABELS: Dict[str, str] = {
    "No Failure": "No Failure Predicted",
    "TWF": "Tool Wear Failure (TWF)",
    "HDF": "Heat Dissipation Failure (HDF)",
    "PWF": "Power Failure (PWF)",
    "OSF": "Overstrain Failure (OSF)",
    "RNF": "Random Failure (RNF)",
    "General Failure": "Multi-Factor Equipment Failure",
}


class MLPredictionService:
    """Loads persisted scikit-learn pipelines and runs real-time inference."""

    def __init__(self, artifacts_dir: Path = ARTIFACTS_DIR) -> None:
        self.artifacts_dir = artifacts_dir
        self._failure_model = None
        self._mode_model = None
        self._anomaly_model = None
        self._metrics: Optional[Dict[str, Any]] = None
        self._load_artifacts()

    def _load_artifacts(self) -> None:
        failure_path = self.artifacts_dir / "failure_rf_pipeline.joblib"
        mode_path = self.artifacts_dir / "failure_mode_rf_pipeline.joblib"
        anomaly_path = self.artifacts_dir / "anomaly_iforest_pipeline.joblib"
        metrics_path = self.artifacts_dir / "model_metrics.json"

        if not (failure_path.exists() and mode_path.exists() and anomaly_path.exists() and metrics_path.exists()):
            # Train reproducibly if artifacts were not generated yet
            train_and_evaluate(artifacts_dir=self.artifacts_dir)

        self._failure_model = joblib.load(failure_path)
        self._mode_model = joblib.load(mode_path)
        self._anomaly_model = joblib.load(anomaly_path)
        with open(metrics_path, "r", encoding="utf-8") as f:
            self._metrics = json.load(f)

    def get_metrics(self) -> Dict[str, Any]:
        if self._metrics is None:
            self._load_artifacts()
        return self._metrics or {}

    def predict(
        self,
        air_temperature: float,
        process_temperature: float,
        rotational_speed: float,
        torque: float,
        tool_wear: float,
    ) -> Dict[str, Any]:
        if self._failure_model is None:
            self._load_artifacts()

        input_row = {
            "Air temperature [K]": float(air_temperature),
            "Process temperature [K]": float(process_temperature),
            "Rotational speed [rpm]": float(rotational_speed),
            "Torque [Nm]": float(torque),
            "Tool wear [min]": float(tool_wear),
        }
        df = pd.DataFrame([input_row], columns=FEATURE_COLUMNS)

        # 1. Random Forest binary machine failure prediction
        pred_class = int(self._failure_model.predict(df)[0])
        failure_prob = float(self._failure_model.predict_proba(df)[0][1])
        failure_prob_pct = round(failure_prob * 100.0, 2)
        machine_failure = "Yes" if pred_class == 1 else "No"

        # 2. Random Forest multi-class failure category prediction
        mode_probs = self._mode_model.predict_proba(df)[0]
        mode_classes = [str(c) for c in self._mode_model.classes_]
        best_mode_idx = int(mode_probs.argmax())
        predicted_category = mode_classes[best_mode_idx]
        category_confidence = round(float(mode_probs[best_mode_idx]) * 100.0, 2)

        # If binary classifier predicts failure but argmax category was "No Failure", pick highest failure mode
        if pred_class == 1 and predicted_category == "No Failure":
            failure_candidates = [
                (cls, float(prob))
                for cls, prob in zip(mode_classes, mode_probs)
                if cls != "No Failure"
            ]
            if failure_candidates:
                top_cls, top_prob = max(failure_candidates, key=lambda x: x[1])
                predicted_category = top_cls
                category_confidence = round(top_prob * 100.0, 2)

        # 3. Isolation Forest anomaly detection
        iso_label = int(self._anomaly_model.predict(df)[0])  # -1 = anomaly, 1 = normal
        iso_decision = float(self._anomaly_model.decision_function(df)[0])
        is_anomaly = iso_label == -1

        # Risk tier derived from trained model probability & anomaly flag
        if failure_prob >= 0.65 or pred_class == 1:
            failure_risk = "High"
        elif failure_prob >= 0.30 or (is_anomaly and failure_prob >= 0.12):
            failure_risk = "Medium"
        else:
            failure_risk = "Low"

        # 4. Root Cause Analysis (explicitly distinguishing probable vs confirmed causes)
        root_cause = self._analyze_root_cause(
            input_row=input_row,
            predicted_category=predicted_category,
            is_anomaly=is_anomaly,
            failure_prob=failure_prob,
        )

        # 5. Maintenance Recommendations
        recommendations = self._generate_recommendations(
            failure_risk=failure_risk,
            predicted_category=predicted_category,
            is_anomaly=is_anomaly,
            root_cause=root_cause,
        )

        return {
            "machine_failure": machine_failure,
            "failure_predicted": pred_class == 1,
            "failure_probability": round(failure_prob, 4),
            "failure_probability_pct": failure_prob_pct,
            "failure_risk": failure_risk,
            "predicted_failure_category": predicted_category,
            "predicted_failure_category_label": FAILURE_CATEGORY_LABELS.get(
                predicted_category, predicted_category
            ),
            "category_confidence_pct": category_confidence,
            "anomaly_detected": is_anomaly,
            "anomaly_score": round(iso_decision, 4),
            "model_version": self._metrics.get("model_version", "ai4i2020-rf-iforest-v1"),
            "root_cause_analysis": root_cause,
            "maintenance_recommendations": recommendations,
        }

    def _analyze_root_cause(
        self,
        input_row: Dict[str, float],
        predicted_category: str,
        is_anomaly: bool,
        failure_prob: float,
    ) -> Dict[str, Any]:
        metrics = self.get_metrics()
        baselines = metrics.get("healthy_baseline_stats", {})
        importances = metrics.get("feature_importances", {})

        abnormal_sensors: List[Dict[str, Any]] = []
        contributing_factors: List[Dict[str, Any]] = []

        for col in FEATURE_COLUMNS:
            val = input_row[col]
            b = baselines.get(col, {})
            mean = float(b.get("mean", val))
            std = max(float(b.get("std", 1.0)), 1e-6)
            p05 = float(b.get("p05", mean - 2 * std))
            p95 = float(b.get("p95", mean + 2 * std))
            z_score = round((val - mean) / std, 2)
            importance = float(importances.get(col, 0.0))

            is_out_of_band = val < p05 or val > p95 or abs(z_score) >= 2.0
            if is_out_of_band:
                direction = "above" if val > mean else "below"
                abnormal_sensors.append(
                    {
                        "feature": col,
                        "measured_value": round(val, 2),
                        "healthy_p05": p05,
                        "healthy_p95": p95,
                        "healthy_mean": mean,
                        "z_score": z_score,
                        "direction": direction,
                        "model_importance": importance,
                    }
                )
                impact_score = round(abs(z_score) * max(importance, 0.05), 3)
                contributing_factors.append(
                    {
                        "factor": f"{col} is {direction} healthy operating band ({val:.1f} vs {p05:.1f}–{p95:.1f})",
                        "feature": col,
                        "z_score": z_score,
                        "model_importance": importance,
                        "contribution_score": impact_score,
                        "cause_status": "Probable (ML & Statistical Inference)",
                    }
                )

        # Derived engineering indicators (AI4I 2020 physical relationships)
        temp_diff = round(input_row["Process temperature [K]"] - input_row["Air temperature [K]"], 2)
        mech_power_w = round(
            input_row["Torque [Nm]"] * input_row["Rotational speed [rpm]"] * (2.0 * math.pi / 60.0),
            1,
        )

        if temp_diff < 8.6 and input_row["Rotational speed [rpm]"] < 1380:
            contributing_factors.append(
                {
                    "factor": f"Low thermal gradient (ΔT={temp_diff} K < 8.6 K) paired with low speed ({input_row['Rotational speed [rpm]']:.0f} rpm) — typical heat dissipation bottleneck",
                    "feature": "Process/Air ΔT & Rotational speed",
                    "z_score": None,
                    "model_importance": round(importances.get("Rotational speed [rpm]", 0.0) + importances.get("Air temperature [K]", 0.0), 4),
                    "contribution_score": 1.4,
                    "cause_status": "Probable (ML & Physical Signature)",
                }
            )

        if mech_power_w > 9000 or mech_power_w < 3500:
            contributing_factors.append(
                {
                    "factor": f"Mechanical shaft power ({mech_power_w} W) outside typical 3,500–9,000 W operating envelope",
                    "feature": "Torque × Rotational speed",
                    "z_score": None,
                    "model_importance": round(importances.get("Torque [Nm]", 0.0) + importances.get("Rotational speed [rpm]", 0.0), 4),
                    "contribution_score": 1.3,
                    "cause_status": "Probable (ML & Physical Signature)",
                }
            )

        contributing_factors.sort(key=lambda item: item["contribution_score"], reverse=True)

        if not contributing_factors and (failure_prob >= 0.30 or is_anomaly):
            contributing_factors.append(
                {
                    "factor": f"Multivariate feature interaction flagged by Random Forest ({predicted_category}) / Isolation Forest",
                    "feature": "Multivariate Sensor Vector",
                    "z_score": None,
                    "model_importance": 1.0,
                    "contribution_score": 0.5,
                    "cause_status": "Probable (ML Multivariate Inference)",
                }
            )

        return {
            "probable_causes": contributing_factors,
            "confirmed_causes": [],
            "confirmation_status": "Unconfirmed — ML inferences require physical technician inspection before confirming root cause.",
            "abnormal_sensors": abnormal_sensors,
            "derived_telemetry": {
                "temperature_differential_k": temp_diff,
                "mechanical_power_watts": mech_power_w,
            },
        }

    def _generate_recommendations(
        self,
        failure_risk: str,
        predicted_category: str,
        is_anomaly: bool,
        root_cause: Dict[str, Any],
    ) -> List[Dict[str, Any]]:
        recommendations: List[Dict[str, Any]] = []
        priority = "Urgent" if failure_risk == "High" else ("High" if failure_risk == "Medium" else "Low")

        category_actions = {
            "TWF": {
                "title": "Inspect & Replace Cutting/Spindle Tooling",
                "action": "Tool wear profile aligns with Tool Wear Failure (TWF). Schedule immediate tool indexing/replacement and verify tool offset calibration.",
                "preventive": "Enforce automated tool-life cycle counters below 200 min wear limit.",
            },
            "HDF": {
                "title": "Inspect Heat Exchanger & Cooling Airflow",
                "action": "Thermal profile indicates probable Heat Dissipation Failure (HDF). Clean cooling fins/filters, check coolant pump flow, and verify speed regulation.",
                "preventive": "Monitor ΔT (Process − Air temp) and clean thermal ducts every 500 hours.",
            },
            "PWF": {
                "title": "Audit Electrical Drive & Load Power Envelope",
                "action": "Torque–speed combination indicates probable Power Failure (PWF). Inspect VFD drive current draw, supply voltage stability, and mechanical load resistance.",
                "preventive": "Configure drive power-band interlocks between 3.5 kW and 9.0 kW.",
            },
            "OSF": {
                "title": "Reduce Mechanical Load & Inspect Transmission",
                "action": "High torque paired with accumulated wear indicates probable Overstrain Failure (OSF). Inspect gearbox/coupling alignment, reduce feed rate, and replace worn tooling.",
                "preventive": "Add torque-limiting clutch checks and wear-compensated feed scheduling.",
            },
            "RNF": {
                "title": "Perform Comprehensive Subsystem Inspection",
                "action": "Transient or non-standard fault pattern flagged. Inspect electrical connections, sensor wiring integrity, and lubrication levels.",
                "preventive": "Schedule quarterly sensor calibration and vibration baseline sweep.",
            },
            "General Failure": {
                "title": "Controlled Inspection & Diagnostics Check",
                "action": "Random Forest classifier detected elevated failure risk across sensor inputs. Inspect bearings, cooling circuit, and load torque before next production run.",
                "preventive": "Increase telemetry polling cadence and review trend logs.",
            },
        }

        if predicted_category != "No Failure" or failure_risk in ("Medium", "High"):
            tmpl = category_actions.get(predicted_category, category_actions["General Failure"])
            recommendations.append(
                {
                    "priority": priority,
                    "category": predicted_category,
                    "title": tmpl["title"],
                    "recommended_action": tmpl["action"],
                    "preventive_suggestion": tmpl["preventive"],
                }
            )

        if is_anomaly:
            recommendations.append(
                {
                    "priority": "High" if failure_risk != "Low" else "Medium",
                    "category": "Isolation Forest Anomaly",
                    "title": "Verify Out-of-Distribution Sensor Readings",
                    "recommended_action": "Isolation Forest flagged an abnormal multivariate operating point compared to healthy AI4I training baselines. Cross-check physical gauges and log technician observations.",
                    "preventive_suggestion": "Confirm accelerometer/thermocouple calibration if no physical defect is found.",
                }
            )

        for sensor in root_cause.get("abnormal_sensors", [])[:2]:
            recommendations.append(
                {
                    "priority": priority,
                    "category": sensor["feature"],
                    "title": f"Address Abnormal {sensor['feature']}",
                    "recommended_action": f"Reading ({sensor['measured_value']}) is {sensor['direction']} healthy 5th–95th percentile ({sensor['healthy_p05']}–{sensor['healthy_p95']}). Inspect related subsystem.",
                    "preventive_suggestion": f"Set automated warning alert for {sensor['feature']} outside {sensor['healthy_p05']}–{sensor['healthy_p95']}.",
                }
            )

        if not recommendations:
            recommendations.append(
                {
                    "priority": "Low",
                    "category": "Nominal",
                    "title": "Continue Routine Preventive Schedule",
                    "recommended_action": "Random Forest and Isolation Forest indicate nominal operating conditions. No corrective intervention required.",
                    "preventive_suggestion": "Maintain standard scheduled lubrication and periodic inspection cadence.",
                }
            )

        return recommendations


_ml_service_instance: Optional[MLPredictionService] = None


def get_ml_service() -> MLPredictionService:
    global _ml_service_instance
    if _ml_service_instance is None:
        _ml_service_instance = MLPredictionService()
    return _ml_service_instance
