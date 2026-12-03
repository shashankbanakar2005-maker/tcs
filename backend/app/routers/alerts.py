from typing import List, Optional
from fastapi import APIRouter, Depends, Query
from pymongo.database import Database

from app.database import get_db
from app.models.schemas import AlertRecord

router = APIRouter(prefix="/api", tags=["Alerts"])


@router.get("/alerts", response_model=List[AlertRecord])
def list_alerts(
    severity: Optional[str] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    db: Database = Depends(get_db),
) -> List[AlertRecord]:
    query = {"severity": severity} if severity and severity != "All" else {}
    alerts = list(db["alerts"].find(query, {"_id": 0}).sort("timestamp", -1).limit(limit))
    return alerts
