"""MongoDB connection management and initial collection seeding."""

import logging
from typing import Optional
from pymongo import ASCENDING, DESCENDING, MongoClient
from pymongo.database import Database
from pymongo.errors import PyMongoError

from app.config import get_settings
from app.services.ml_service import get_ml_service
from app.services.seed_data import SEED_ALERTS, SEED_MACHINES

logger = logging.getLogger(__name__)

_client: Optional[MongoClient] = None
_db: Optional[Database] = None


def init_db(custom_client: Optional[MongoClient] = None) -> Database:
    """Initialize MongoDB client, ensure indexes, and optionally seed demo records."""
    global _client, _db
    settings = get_settings()

    if custom_client is not None:
        _client = custom_client
    else:
        _client = MongoClient(
            settings.mongodb_uri,
            serverSelectionTimeoutMS=4000,
            connectTimeoutMS=4000,
        )

    _db = _client[settings.mongodb_db_name]

    try:
        # Verify server reachability only during live startup
        if custom_client is None:
            _client.admin.command("ping")
        ensure_indexes(_db)
        if settings.seed_demo_data_if_empty:
            seed_if_empty(_db)
        logger.info("Connected to MongoDB database '%s'", settings.mongodb_db_name)
    except PyMongoError as exc:
        logger.warning(
            "MongoDB is not reachable at startup (%s). Endpoints will return 503 until MongoDB is available.",
            exc,
        )

    return _db


def ensure_indexes(db: Database) -> None:
    db["machines"].create_index([("id", ASCENDING)], unique=True)
    db["predictions"].create_index([("evaluatedAt", DESCENDING)])
    db["predictions"].create_index([("machineId", ASCENDING)])
    db["alerts"].create_index([("timestamp", DESCENDING)])
    db["alerts"].create_index([("machineId", ASCENDING)])


def seed_if_empty(db: Database) -> None:
    if db["machines"].count_documents({}) == 0:
        db["machines"].insert_many([dict(m) for m in SEED_MACHINES])
    if db["alerts"].count_documents({}) == 0:
        db["alerts"].insert_many([dict(a) for a in SEED_ALERTS])
    if db["predictions"].count_documents({}) == 0:
        ml_service = get_ml_service()
        initial_preds = []
        for idx, m in enumerate(SEED_MACHINES, start=1):
            temp_c = float(m["temperature"])
            vib = float(m["vibration"])
            air_k = round(298.15 + max(0.0, (temp_c - 60.0) * 0.15), 2)
            proc_k = round(air_k + max(6.5, 11.5 - max(0.0, temp_c - 75.0) * 0.25), 2)
            torque_nm = round(min(78.0, max(15.0, 35.0 + vib * 4.2)), 2)
            wear_min = min(245.0, round(float(m.get("operatingHours", 2000)) / 50.0 + vib * 5.0, 1))
            ml_out = ml_service.predict(
                air_temperature=air_k,
                process_temperature=proc_k,
                rotational_speed=float(m["rotationalSpeed"]),
                torque=torque_nm,
                tool_wear=wear_min,
            )
            initial_preds.append(
                {
                    "id": f"ML-INIT-{idx:02d}",
                    "machineId": m["id"],
                    "machineName": m["name"],
                    "machineFailure": ml_out["machine_failure"],
                    "failureMode": ml_out["predicted_failure_category_label"],
                    "predictedCategory": ml_out["predicted_failure_category"],
                    "categoryConfidencePct": ml_out["category_confidence_pct"],
                    "probability": ml_out["failure_probability_pct"],
                    "failureProbability": ml_out["failure_probability"],
                    "riskLevel": ml_out["failure_risk"],
                    "anomalyDetected": ml_out["anomaly_detected"],
                    "anomalyScore": ml_out["anomaly_score"],
                    "horizon": f"ML Failure: {ml_out['machine_failure']} | Anomaly: {'Yes' if ml_out['anomaly_detected'] else 'No'}",
                    "source": "Random Forest + Isolation Forest (Initial Fleet Evaluation)",
                    "modelVersion": ml_out["model_version"],
                    "inputFeatures": {
                        "air_temperature": air_k,
                        "process_temperature": proc_k,
                        "rotational_speed": float(m["rotationalSpeed"]),
                        "torque": torque_nm,
                        "tool_wear": wear_min,
                    },
                    "rootCauseAnalysis": ml_out["root_cause_analysis"],
                    "maintenanceRecommendations": ml_out["maintenance_recommendations"],
                    "issues": [
                        c["factor"]
                        for c in ml_out["root_cause_analysis"].get("probable_causes", [])
                    ],
                    "evaluatedAt": m["lastUpdated"],
                }
            )
        if initial_preds:
            db["predictions"].insert_many(initial_preds)


def get_db() -> Database:
    global _db
    if _db is None:
        init_db()
    return _db


def close_db() -> None:
    global _client, _db
    if _client is not None:
        _client.close()
    _client = None
    _db = None
