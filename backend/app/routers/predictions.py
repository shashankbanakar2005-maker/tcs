from typing import Any, Dict, List, Optional
import uuid
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pymongo.database import Database

from app.database import get_db
from app.models.schemas import PredictionRecord, PredictionRequest
from app.services.ml_service import get_ml_service
from app.services.telemetry_service import build_alert_if_needed, evaluate_machine_status, now_timestamp

router = APIRouter(prefix="/api", tags=["Predictions"])


def _resolve_ai4i_features(
    payload: PredictionRequest,
    machine: Optional[Dict[str, Any]],
) -> tuple[Dict[str, float], str]:
    """Resolve the 5 AI4I 2020 model features from explicit inputs or machine telemetry."""
    if all(
        v is not None
        for v in (
            payload.air_temperature,
            payload.process_temperature,
            payload.rotational_speed,
            payload.torque,
            payload.tool_wear,
        )
    ):
        return (
            {
                "air_temperature": float(payload.air_temperature),
                "process_temperature": float(payload.process_temperature),
                "rotational_speed": float(payload.rotational_speed),
                "torque": float(payload.torque),
                "tool_wear": float(payload.tool_wear),
            },
            "Direct AI4I Sensor Vector",
        )

    assert machine is not None
    temp_c = float(payload.temperature if payload.temperature is not None else machine["temperature"])
    vib = float(payload.vibration if payload.vibration is not None else machine["vibration"])
    rpm = float(payload.rotational_speed if payload.rotational_speed is not None else machine["rotationalSpeed"])

    # Map industrial machine telemetry into physical AI4I feature equivalents when explicit AI4I values aren't passed
    air_k = float(payload.air_temperature if payload.air_temperature is not None else round(298.15 + max(0.0, (temp_c - 60.0) * 0.15), 2))
    proc_k = float(payload.process_temperature if payload.process_temperature is not None else round(air_k + max(6.5, 11.5 - max(0.0, temp_c - 75.0) * 0.25), 2))
    torque_nm = float(payload.torque if payload.torque is not None else round(min(78.0, max(15.0, 35.0 + vib * 4.2)), 2))
    wear_min = float(payload.tool_wear if payload.tool_wear is not None else min(245.0, round(float(machine.get("operatingHours", 2000)) / 50.0 + vib * 5.0, 1)))

    return (
        {
            "air_temperature": air_k,
            "process_temperature": proc_k,
            "rotational_speed": rpm,
            "torque": torque_nm,
            "tool_wear": wear_min,
        },
        "Fleet Telemetry Mapped to AI4I Features",
    )


@router.get("/model/metrics")
def get_model_metrics() -> Dict[str, Any]:
    """Return real evaluation metrics and feature importances for trained AI4I 2020 models."""
    ml_service = get_ml_service()
    return ml_service.get_metrics()


@router.post("/predict", response_model=PredictionRecord, status_code=status.HTTP_201_CREATED)
def run_prediction(payload: PredictionRequest, db: Database = Depends(get_db)) -> PredictionRecord:
    machine: Optional[Dict[str, Any]] = None
    if payload.machine_id:
        machine = db["machines"].find_one({"id": payload.machine_id}, {"_id": 0})
        has_all_ai4i = all(
            v is not None
            for v in (
                payload.air_temperature,
                payload.process_temperature,
                payload.rotational_speed,
                payload.torque,
                payload.tool_wear,
            )
        )
        if not machine and not has_all_ai4i:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Machine '{payload.machine_id}' not found.",
            )

    # Update machine snapshot if fleet sensor overrides were provided for an existing machine
    if machine and any(v is not None for v in (payload.temperature, payload.vibration, payload.pressure, payload.rotational_speed)):
        new_temp = payload.temperature if payload.temperature is not None else machine["temperature"]
        new_vib = payload.vibration if payload.vibration is not None else machine["vibration"]
        new_press = payload.pressure if payload.pressure is not None else machine["pressure"]
        new_rpm = int(payload.rotational_speed) if payload.rotational_speed is not None else machine["rotationalSpeed"]
        new_status = evaluate_machine_status(new_temp, new_vib, new_press, machine.get("thresholds"))
        ts = now_timestamp()

        machine["temperature"] = round(float(new_temp), 2)
        machine["vibration"] = round(float(new_vib), 2)
        machine["pressure"] = round(float(new_press), 2)
        machine["rotationalSpeed"] = new_rpm
        machine["status"] = new_status
        machine["lastUpdated"] = ts

        db["machines"].update_one(
            {"id": machine["id"]},
            {
                "$set": {
                    "temperature": machine["temperature"],
                    "vibration": machine["vibration"],
                    "pressure": machine["pressure"],
                    "rotationalSpeed": machine["rotationalSpeed"],
                    "status": machine["status"],
                    "lastUpdated": ts,
                }
            },
        )
        alert = build_alert_if_needed(machine, source_label="Updated Telemetry Threshold")
        if alert:
            db["alerts"].insert_one(dict(alert))

    features, feature_source = _resolve_ai4i_features(payload, machine)
    ml_service = get_ml_service()
    ml_out = ml_service.predict(
        air_temperature=features["air_temperature"],
        process_temperature=features["process_temperature"],
        rotational_speed=features["rotational_speed"],
        torque=features["torque"],
        tool_wear=features["tool_wear"],
    )

    ts = now_timestamp()
    machine_id = machine["id"] if machine else (payload.machine_id or "AI4I-SENSOR-INPUT")
    machine_name = machine["name"] if machine else f"Sensor Unit ({machine_id})"

    probable_issues = [
        c["factor"] for c in ml_out["root_cause_analysis"].get("probable_causes", [])
    ]

    record = {
        "id": f"ML-{uuid.uuid4().hex[:6].upper()}",
        "machineId": machine_id,
        "machineName": machine_name,
        "machineFailure": ml_out["machine_failure"],
        "failureMode": ml_out["predicted_failure_category_label"],
        "predictedCategory": ml_out["predicted_failure_category"],
        "categoryConfidencePct": ml_out["category_confidence_pct"],
        "probability": ml_out["failure_probability_pct"],
        "failureProbability": ml_out["failure_probability"],
        "riskLevel": ml_out["failure_risk"],
        "anomalyDetected": ml_out["anomaly_detected"],
        "anomalyScore": ml_out["anomaly_score"],
        "horizon": (
            f"ML Failure: {ml_out['machine_failure']} | Anomaly: {'Yes' if ml_out['anomaly_detected'] else 'No'}"
        ),
        "source": f"Random Forest + Isolation Forest ({feature_source})",
        "modelVersion": ml_out["model_version"],
        "inputFeatures": features,
        "rootCauseAnalysis": ml_out["root_cause_analysis"],
        "maintenanceRecommendations": ml_out["maintenance_recommendations"],
        "issues": probable_issues,
        "evaluatedAt": ts,
    }

    db["predictions"].insert_one(dict(record))

    # Persist maintenance alert if ML model predicts failure or Isolation Forest detects anomaly
    if ml_out["failure_predicted"] or ml_out["anomaly_detected"] or ml_out["failure_risk"] in ("Medium", "High"):
        alert_doc = {
            "id": f"ML-ALT-{uuid.uuid4().hex[:5].upper()}",
            "machineId": machine_id,
            "machineName": machine_name,
            "severity": "Critical" if (ml_out["failure_predicted"] or ml_out["failure_risk"] == "High") else "Warning",
            "parameter": f"ML ({ml_out['predicted_failure_category']}) & Anomaly Detection",
            "reading": (
                f"Fail Prob {ml_out['failure_probability_pct']}% | "
                f"Torque {features['torque']} Nm | Wear {features['tool_wear']} min"
            ),
            "message": (
                f"Random Forest predicted {ml_out['predicted_failure_category_label']} "
                f"({ml_out['failure_probability_pct']}% prob, Risk: {ml_out['failure_risk']}). "
                f"Isolation Forest anomaly: {'Detected' if ml_out['anomaly_detected'] else 'Normal'}."
            ),
            "timestamp": ts,
        }
        db["alerts"].insert_one(alert_doc)

    return PredictionRecord(**record)


@router.get("/predictions", response_model=List[PredictionRecord])
def list_predictions(
    machine_id: Optional[str] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    db: Database = Depends(get_db),
) -> List[PredictionRecord]:
    query = {"machineId": machine_id} if machine_id else {}
    records = list(db["predictions"].find(query, {"_id": 0}).sort("evaluatedAt", -1).limit(limit))
    return records
