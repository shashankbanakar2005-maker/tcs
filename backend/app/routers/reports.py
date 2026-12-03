import io
from typing import Optional
from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse
from pymongo.database import Database
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from app.database import get_db
from app.models.schemas import FleetStats, ReportSummaryResponse
from app.services.telemetry_service import now_timestamp

router = APIRouter(prefix="/api", tags=["Reports"])


@router.get("/reports")
def get_reports(
    machine_id: Optional[str] = Query(default=None),
    format: str = Query(default="json", pattern="^(json|pdf)$"),
    db: Database = Depends(get_db),
):
    machine_query = {"id": machine_id} if machine_id and machine_id != "ALL" else {}
    pred_query = {"machineId": machine_id} if machine_id and machine_id != "ALL" else {}
    alert_query = {"machineId": machine_id} if machine_id and machine_id != "ALL" else {}

    machines = list(db["machines"].find(machine_query, {"_id": 0}))
    predictions = list(db["predictions"].find(pred_query, {"_id": 0}).sort("evaluatedAt", -1).limit(30))
    alerts = list(db["alerts"].find(alert_query, {"_id": 0}).sort("timestamp", -1).limit(30))

    stats = FleetStats(
        total=len(machines),
        healthy=sum(1 for m in machines if m.get("status") == "Healthy"),
        attention=sum(1 for m in machines if m.get("status") == "Attention"),
        critical=sum(1 for m in machines if m.get("status") == "Critical"),
    )
    generated_at = now_timestamp()

    if format == "pdf":
        buffer = io.BytesIO()
        doc = SimpleDocTemplate(buffer, pagesize=letter, title="Predictive Maintenance Copilot Report")
        styles = getSampleStyleSheet()
        story = [
            Paragraph("Predictive Maintenance Copilot — Fleet Report", styles["Title"]),
            Paragraph(f"Generated: {generated_at} UTC | Scope: {machine_id or 'ALL'}", styles["Normal"]),
            Spacer(1, 12),
            Paragraph(
                f"Summary: Total={stats.total}, Healthy={stats.healthy}, Attention={stats.attention}, Critical={stats.critical}",
                styles["Heading3"],
            ),
            Spacer(1, 8),
        ]

        table_data = [["Machine ID", "Name", "Temp (°C)", "Vib (mm/s)", "Press (bar)", "RPM", "Status"]]
        for m in machines:
            table_data.append(
                [
                    m["id"],
                    m["name"][:28],
                    f"{m['temperature']:.1f}",
                    f"{m['vibration']:.2f}",
                    f"{m['pressure']:.1f}",
                    str(m["rotationalSpeed"]),
                    m["status"],
                ]
            )

        table = Table(table_data, repeatRows=1)
        table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0f172a")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("FONTSIZE", (0, 0), (-1, -1), 8),
                    ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#cbd5e1")),
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f8fafc")]),
                ]
            )
        )
        story.append(table)
        doc.build(story)
        buffer.seek(0)

        return StreamingResponse(
            buffer,
            media_type="application/pdf",
            headers={"Content-Disposition": "attachment; filename=predictive-maintenance-backend-report.pdf"},
        )

    return ReportSummaryResponse(
        generatedAt=generated_at,
        fleetStats=stats,
        machines=machines,
        recentPredictions=predictions,
        recentAlerts=alerts,
    )
