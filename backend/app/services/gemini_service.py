"""Gemini AI Maintenance Assistant service grounded strictly in live MongoDB & ML context."""

import json
import logging
from typing import Any, Dict, List, Optional

from google import genai
from google.genai import types
from pymongo.database import Database

from app.config import get_settings
from app.services.ml_service import get_ml_service

logger = logging.getLogger(__name__)

SYSTEM_INSTRUCTION = """You are the Predictive Maintenance Copilot AI Assistant for an industrial plant.
Your role:
1. Explain machine failure predictions and anomaly detection scores in clear, plain language.
2. Explain abnormal sensor readings by comparing them against the machine's thresholds or healthy operating bands.
3. Describe possible (probable) root causes based strictly on the provided ML features and sensor telemetry.
4. Suggest appropriate, prioritized maintenance actions and preventive checks.
5. Answer questions about machine health and explain prediction reports.

STRICT GROUNDING RULES (NEVER VIOLATE):
- Use ONLY the data inside LIVE_CONTEXT_JSON below.
- NEVER invent, fabricate, or guess sensor readings, timestamps, machine IDs, or failure probabilities.
- NEVER claim that a failure or root cause is CONFIRMED when it is only predicted or probable. Always label ML outputs as "predicted" or "probable" and state that physical technician inspection is required to confirm root causes (`confirmed_causes` in the context).
- If the user asks about a machine, sensor, or metric missing from LIVE_CONTEXT_JSON, explicitly state that the information is not available in the current data.
"""


class GeminiNotConfiguredError(RuntimeError):
    """Raised when GEMINI_API_KEY is missing."""


def build_grounding_context(
    db: Database,
    machine_id: Optional[str] = None,
    include_report_context: bool = True,
) -> Dict[str, Any]:
    """Assemble real sensor telemetry, ML predictions, alerts, and model metrics from MongoDB."""
    machines = list(db["machines"].find({}, {"_id": 0, "history": 0}))
    fleet_summary = {
        "total_machines": len(machines),
        "healthy": sum(1 for m in machines if m.get("status") == "Healthy"),
        "attention": sum(1 for m in machines if m.get("status") == "Attention"),
        "critical": sum(1 for m in machines if m.get("status") == "Critical"),
    }

    selected_machine = None
    if machine_id:
        selected_machine = db["machines"].find_one({"id": machine_id}, {"_id": 0, "history": 0})

    pred_query = {"machineId": machine_id} if machine_id else {}
    recent_predictions = list(
        db["predictions"].find(pred_query, {"_id": 0}).sort("evaluatedAt", -1).limit(5)
    )

    alert_query = {"machineId": machine_id} if machine_id else {}
    recent_alerts = list(
        db["alerts"].find(alert_query, {"_id": 0}).sort("timestamp", -1).limit(8)
    )

    ml_metrics = get_ml_service().get_metrics()
    model_summary = {
        "model_version": ml_metrics.get("model_version"),
        "failure_classifier_metrics": ml_metrics.get("failure_classifier_metrics"),
        "anomaly_detector_metrics": ml_metrics.get("anomaly_detector_metrics"),
        "feature_importances": ml_metrics.get("feature_importances"),
    }

    context: Dict[str, Any] = {
        "fleet_summary": fleet_summary,
        "selected_machine": selected_machine,
        "recent_ml_predictions": recent_predictions,
        "recent_alerts": recent_alerts,
        "ml_model_evaluation": model_summary,
    }

    if include_report_context:
        context["fleet_machines_overview"] = [
            {
                "id": m["id"],
                "name": m["name"],
                "status": m["status"],
                "temperature_c": m["temperature"],
                "vibration_mm_s": m["vibration"],
                "pressure_bar": m["pressure"],
                "rotational_speed_rpm": m["rotationalSpeed"],
            }
            for m in machines
        ]

    return context


def _create_genai_client(api_key: str) -> genai.Client:
    return genai.Client(api_key=api_key)


def ask_gemini_copilot(
    db: Database,
    user_message: str,
    machine_id: Optional[str] = None,
    history: Optional[List[Dict[str, str]]] = None,
    include_report_context: bool = True,
) -> Dict[str, Any]:
    settings = get_settings()
    if not settings.gemini_api_key or settings.gemini_api_key == "your_gemini_api_key_here":
        raise GeminiNotConfiguredError(
            "GEMINI_API_KEY is not configured. Set GEMINI_API_KEY in backend/.env to enable the Gemini AI Copilot."
        )

    context_data = build_grounding_context(
        db=db,
        machine_id=machine_id,
        include_report_context=include_report_context,
    )
    context_json = json.dumps(context_data, indent=2, default=str)

    contents: List[types.Content] = [
        types.Content(
            role="user",
            parts=[
                types.Part.from_text(
                    text=f"LIVE_CONTEXT_JSON (authoritative plant & ML state):\n```json\n{context_json}\n```"
                )
            ],
        ),
        types.Content(
            role="model",
            parts=[
                types.Part.from_text(
                    text="Understood. I will answer strictly using LIVE_CONTEXT_JSON without inventing readings or claiming predicted failures are confirmed."
                )
            ],
        ),
    ]

    for turn in history or []:
        role = "model" if turn["role"] == "assistant" else "user"
        contents.append(
            types.Content(role=role, parts=[types.Part.from_text(text=turn["content"])])
        )

    contents.append(
        types.Content(role="user", parts=[types.Part.from_text(text=user_message)])
    )

    client = _create_genai_client(settings.gemini_api_key)
    response = client.models.generate_content(
        model=settings.gemini_model,
        contents=contents,
        config=types.GenerateContentConfig(
            system_instruction=SYSTEM_INSTRUCTION,
            temperature=0.2,
            max_output_tokens=1024,
        ),
    )

    reply_text = (response.text or "").strip()
    if not reply_text:
        reply_text = "I could not generate a response from the provided telemetry context. Please try rephrasing your question."

    latest_pred_id = (
        context_data["recent_ml_predictions"][0]["id"]
        if context_data["recent_ml_predictions"]
        else None
    )

    return {
        "reply": reply_text,
        "model": settings.gemini_model,
        "contextSummary": {
            "machineId": machine_id or "ALL_FLEET",
            "fleetTotal": context_data["fleet_summary"]["total_machines"],
            "latestPredictionId": latest_pred_id,
            "alertsCount": len(context_data["recent_alerts"]),
        },
    }
