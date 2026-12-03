from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from pymongo.database import Database

from app.config import get_settings
from app.database import get_db
from app.models.schemas import UploadResponse
from app.services.telemetry_service import (
    DEFAULT_THRESHOLDS,
    build_alert_if_needed,
    evaluate_machine_status,
    now_timestamp,
    parse_and_validate_upload,
)

router = APIRouter(prefix="/api", tags=["Upload"])


@router.post("/upload", response_model=UploadResponse)
async def upload_telemetry(
    file: UploadFile = File(...),
    db: Database = Depends(get_db),
) -> UploadResponse:
    if not file.filename:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Filename is required.")

    settings = get_settings()
    max_bytes = settings.max_upload_size_mb * 1024 * 1024
    raw_bytes = await file.read()

    if not raw_bytes:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty.")
    if len(raw_bytes) > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File exceeds maximum allowed size of {settings.max_upload_size_mb} MB.",
        )

    try:
        parsed = parse_and_validate_upload(raw_bytes, file.filename)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Could not parse telemetry spreadsheet: {exc}",
        )

    valid_rows = parsed["validRows"]
    persisted = 0
    alerts_generated = 0
    ts = now_timestamp()

    for row in valid_rows:
        existing = db["machines"].find_one({"id": row["machine_id"]}, {"_id": 0})
        thresholds = existing.get("thresholds", DEFAULT_THRESHOLDS) if existing else dict(DEFAULT_THRESHOLDS)
        machine_status = evaluate_machine_status(
            row["temperature"],
            row["vibration"],
            row["pressure"],
            thresholds,
        )

        new_point = {
            "time": ts[11:],
            "temperature": round(row["temperature"], 1),
            "vibration": round(row["vibration"], 2),
            "pressure": round(row["pressure"], 2),
            "rotationalSpeed": row["rotational_speed"],
        }

        if existing:
            history = list(existing.get("history") or [])
            history = (history[-23:] + [new_point]) if history else [new_point]
            updated_doc = {
                **existing,
                "temperature": row["temperature"],
                "vibration": row["vibration"],
                "pressure": row["pressure"],
                "rotationalSpeed": row["rotational_speed"],
                "operatingHours": row.get("operating_hours") or existing.get("operatingHours", 1200),
                "status": machine_status,
                "lastUpdated": ts,
                "history": history,
            }
            db["machines"].update_one({"id": row["machine_id"]}, {"$set": updated_doc})
        else:
            updated_doc = {
                "id": row["machine_id"],
                "name": row["name"],
                "type": row["type"],
                "location": row["location"],
                "temperature": row["temperature"],
                "vibration": row["vibration"],
                "pressure": row["pressure"],
                "rotationalSpeed": row["rotational_speed"],
                "status": machine_status,
                "operatingHours": row.get("operating_hours", 1200),
                "lastUpdated": ts,
                "thresholds": thresholds,
                "history": [new_point],
            }
            db["machines"].insert_one(dict(updated_doc))

        persisted += 1
        alert = build_alert_if_needed(updated_doc, source_label="Uploaded Telemetry Threshold")
        if alert:
            db["alerts"].insert_one(dict(alert))
            alerts_generated += 1

    return UploadResponse(
        filename=file.filename,
        totalRows=parsed["totalRows"],
        validCount=len(valid_rows),
        invalidCount=parsed["invalidCount"],
        persistedMachines=persisted,
        alertsGenerated=alerts_generated,
        errors=parsed["errors"][:25],
        previewRows=parsed["previewRows"][:100],
        message=f"Processed {len(valid_rows)} valid row(s) into MongoDB ({alerts_generated} alert(s) generated).",
    )
