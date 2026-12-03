from fastapi import APIRouter, Depends
from pymongo.database import Database

from app.database import get_db
from app.models.schemas import DashboardResponse, FleetStats

router = APIRouter(prefix="/api", tags=["Dashboard"])


@router.get("/dashboard", response_model=DashboardResponse)
def get_dashboard(db: Database = Depends(get_db)) -> DashboardResponse:
    machines = list(db["machines"].find({}, {"_id": 0}))
    alerts = list(db["alerts"].find({}, {"_id": 0}).sort("timestamp", -1).limit(20))

    total = len(machines)
    healthy = sum(1 for m in machines if m.get("status") == "Healthy")
    attention = sum(1 for m in machines if m.get("status") == "Attention")
    critical = sum(1 for m in machines if m.get("status") == "Critical")

    return DashboardResponse(
        fleetStats=FleetStats(
            total=total,
            healthy=healthy,
            attention=attention,
            critical=critical,
        ),
        machines=machines,
        alerts=alerts,
        dataSource=f"MongoDB Fleet ({total} Assets)",
    )
