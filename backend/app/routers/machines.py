from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pymongo.database import Database
from pymongo.errors import DuplicateKeyError

from app.database import get_db
from app.models.schemas import MachineCreate, MachineResponse
from app.services.telemetry_service import (
    DEFAULT_THRESHOLDS,
    build_alert_if_needed,
    evaluate_machine_status,
    now_timestamp,
)

router = APIRouter(prefix="/api", tags=["Machines"])


@router.get("/machines", response_model=List[MachineResponse])
def list_machines(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    search: Optional[str] = Query(default=None),
    db: Database = Depends(get_db),
) -> List[MachineResponse]:
    query = {}
    if status_filter and status_filter != "All":
        query["status"] = status_filter
    if search and search.strip():
        pattern = {"$regex": search.strip(), "$options": "i"}
        query["$or"] = [{"id": pattern}, {"name": pattern}, {"location": pattern}]

    machines = list(db["machines"].find(query, {"_id": 0}))
    return machines


@router.post("/machines", response_model=MachineResponse, status_code=status.HTTP_201_CREATED)
def create_machine(payload: MachineCreate, db: Database = Depends(get_db)) -> MachineResponse:
    thresholds = payload.thresholds.model_dump() if payload.thresholds else dict(DEFAULT_THRESHOLDS)
    machine_status = evaluate_machine_status(
        payload.temperature,
        payload.vibration,
        payload.pressure,
        thresholds,
    )
    ts = now_timestamp()

    doc = {
        "id": payload.id,
        "name": payload.name,
        "type": payload.type,
        "location": payload.location,
        "temperature": round(payload.temperature, 2),
        "vibration": round(payload.vibration, 2),
        "pressure": round(payload.pressure, 2),
        "rotationalSpeed": payload.rotationalSpeed,
        "status": machine_status,
        "operatingHours": payload.operatingHours,
        "lastUpdated": ts,
        "thresholds": thresholds,
        "history": [
            {
                "time": ts[11:],
                "temperature": round(payload.temperature, 1),
                "vibration": round(payload.vibration, 2),
                "pressure": round(payload.pressure, 2),
                "rotationalSpeed": payload.rotationalSpeed,
            }
        ],
    }

    try:
        db["machines"].insert_one(dict(doc))
    except DuplicateKeyError:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Machine with id '{payload.id}' already exists.",
        )

    alert = build_alert_if_needed(doc, source_label="Machine Registration Threshold")
    if alert:
        db["alerts"].insert_one(dict(alert))

    return MachineResponse(**doc)
