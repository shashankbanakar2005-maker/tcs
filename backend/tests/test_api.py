import io
import mongomock
import pandas as pd
import pytest
from fastapi.testclient import TestClient

from app.database import ensure_indexes, get_db, seed_if_empty
from app.main import create_app


@pytest.fixture
def client():
    mock_client = mongomock.MongoClient()
    mock_db = mock_client["test_predictive_maintenance"]
    ensure_indexes(mock_db)
    seed_if_empty(mock_db)

    app = create_app()
    app.dependency_overrides[get_db] = lambda: mock_db

    with TestClient(app) as test_client:
        yield test_client

    app.dependency_overrides.clear()
    mock_client.close()


def test_health(client: TestClient):
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"


def test_dashboard(client: TestClient):
    res = client.get("/api/dashboard")
    assert res.status_code == 200
    body = res.json()
    assert body["fleetStats"]["total"] == 12
    assert body["fleetStats"]["healthy"] == 7
    assert body["fleetStats"]["attention"] == 3
    assert body["fleetStats"]["critical"] == 2
    assert len(body["machines"]) == 12
    assert len(body["alerts"]) >= 5


def test_get_machines_filters(client: TestClient):
    res_all = client.get("/api/machines")
    assert res_all.status_code == 200
    assert len(res_all.json()) == 12

    res_crit = client.get("/api/machines?status=Critical")
    assert res_crit.status_code == 200
    assert len(res_crit.json()) == 2
    assert all(m["status"] == "Critical" for m in res_crit.json())

    res_search = client.get("/api/machines?search=Turbine")
    assert res_search.status_code == 200
    assert any(m["id"] == "GEN-TRB-06" for m in res_search.json())


def test_post_machines_and_validation(client: TestClient):
    payload = {
        "id": "PMP-NEW-99",
        "name": "Booster Pump #99",
        "type": "Centrifugal Pump",
        "location": "Bay Z",
        "temperature": 91.5,
        "vibration": 8.2,
        "pressure": 5.5,
        "rotationalSpeed": 1800,
        "operatingHours": 250,
    }
    res = client.post("/api/machines", json=payload)
    assert res.status_code == 201
    created = res.json()
    assert created["id"] == "PMP-NEW-99"
    assert created["status"] == "Critical"

    # Duplicate check -> 409
    dup = client.post("/api/machines", json=payload)
    assert dup.status_code == 409

    # Invalid temperature -> 422
    bad_payload = {**payload, "id": "PMP-BAD-01", "temperature": 999}
    bad = client.post("/api/machines", json=bad_payload)
    assert bad.status_code == 422


def test_upload_csv_and_excel(client: TestClient):
    csv_content = (
        "machine_id,name,type,location,temperature,vibration,pressure,rotational_speed\n"
        "CNC-MTR-01,CNC Spindle Motor #1,Spindle Drive,Line A,63.2,1.95,6.1,2840\n"
        "NEW-UPL-01,Uploaded Mixer #1,Mixer,Zone X,89.5,7.9,4.2,1450\n"
        "BAD-ROW-01,Broken Row,Motor,Zone X,not_a_number,2.1,5.0,1500\n"
    )
    res_csv = client.post(
        "/api/upload",
        files={"file": ("telemetry.csv", csv_content.encode("utf-8"), "text/csv")},
    )
    assert res_csv.status_code == 200
    data_csv = res_csv.json()
    assert data_csv["totalRows"] == 3
    assert data_csv["validCount"] == 2
    assert data_csv["invalidCount"] == 1
    assert data_csv["persistedMachines"] == 2
    assert data_csv["alertsGenerated"] == 1

    # Excel upload
    df = pd.DataFrame(
        [
            {
                "machine_id": "XLS-MTR-02",
                "name": "Excel Fan #2",
                "temperature": 55.0,
                "vibration": 1.6,
                "pressure": 3.1,
                "rotational_speed": 1750,
            }
        ]
    )
    xlsx_buf = io.BytesIO()
    df.to_excel(xlsx_buf, index=False)
    xlsx_buf.seek(0)

    res_xlsx = client.post(
        "/api/upload",
        files={
            "file": (
                "telemetry.xlsx",
                xlsx_buf.getvalue(),
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
        },
    )
    assert res_xlsx.status_code == 200
    assert res_xlsx.json()["validCount"] == 1

    # Unsupported extension -> 400
    res_bad_ext = client.post(
        "/api/upload",
        files={"file": ("notes.txt", b"hello", "text/plain")},
    )
    assert res_bad_ext.status_code == 400

    # Missing required columns -> 400
    res_missing_col = client.post(
        "/api/upload",
        files={"file": ("bad.csv", b"machine_id,temperature\nM1,50\n", "text/csv")},
    )
    assert res_missing_col.status_code == 400


def test_predict_and_predictions_history(client: TestClient):
    # 1. Model metrics endpoint
    metrics_res = client.get("/api/model/metrics")
    assert metrics_res.status_code == 200
    metrics = metrics_res.json()
    clf = metrics["failure_classifier_metrics"]
    assert clf["accuracy"] > 0.90
    assert "precision" in clf and "recall" in clf and "f1_score" in clf
    assert len(clf["confusion_matrix"]["matrix"]) == 2

    # 2. Direct AI4I nominal sample -> No failure, Low risk
    nominal_res = client.post(
        "/api/predict",
        json={
            "machine_id": "CNC-MTR-01",
            "air_temperature": 298.4,
            "process_temperature": 308.9,
            "rotational_speed": 1550,
            "torque": 38.5,
            "tool_wear": 65,
        },
    )
    assert nominal_res.status_code == 201
    nominal = nominal_res.json()
    assert nominal["machineFailure"] == "No"
    assert nominal["riskLevel"] == "Low"
    assert nominal["rootCauseAnalysis"]["confirmed_causes"] == []

    # 3. Direct AI4I fault/overstrain sample -> Failure Yes, High risk, probable causes & recommendations
    fault_res = client.post(
        "/api/predict",
        json={
            "machine_id": "GEN-TRB-06",
            "air_temperature": 300.4,
            "process_temperature": 310.1,
            "rotational_speed": 1240,
            "torque": 69.8,
            "tool_wear": 225,
        },
    )
    assert fault_res.status_code == 201
    fault = fault_res.json()
    assert fault["machineFailure"] == "Yes"
    assert fault["riskLevel"] == "High"
    assert fault["probability"] >= 50.0
    assert len(fault["rootCauseAnalysis"]["probable_causes"]) >= 1
    assert fault["rootCauseAnalysis"]["confirmed_causes"] == []
    assert len(fault["maintenanceRecommendations"]) >= 1

    # 4. Out-of-distribution vector -> Isolation Forest flags anomaly
    anom_res = client.post(
        "/api/predict",
        json={
            "air_temperature": 312.0,
            "process_temperature": 325.0,
            "rotational_speed": 2650,
            "torque": 12.0,
            "tool_wear": 245,
        },
    )
    assert anom_res.status_code == 201
    assert anom_res.json()["anomalyDetected"] is True

    # 5. History endpoint returns persisted ML predictions
    hist = client.get("/api/predictions?machine_id=GEN-TRB-06")
    assert hist.status_code == 200
    assert any(p["id"] == fault["id"] for p in hist.json())

    # 6. Unknown machine without full AI4I vector -> 404
    not_found = client.post("/api/predict", json={"machine_id": "DOES-NOT-EXIST"})
    assert not_found.status_code == 404


def test_alerts_and_reports(client: TestClient):
    alerts_res = client.get("/api/alerts")
    assert alerts_res.status_code == 200
    assert len(alerts_res.json()) >= 5

    crit_alerts = client.get("/api/alerts?severity=Critical")
    assert crit_alerts.status_code == 200
    assert all(a["severity"] == "Critical" for a in crit_alerts.json())

    report_json = client.get("/api/reports")
    assert report_json.status_code == 200
    r_data = report_json.json()
    assert r_data["fleetStats"]["total"] == 12
    assert len(r_data["machines"]) == 12

    report_pdf = client.get("/api/reports?format=pdf")
    assert report_pdf.status_code == 200
    assert report_pdf.headers["content-type"].startswith("application/pdf")
    assert report_pdf.content.startswith(b"%PDF-")


def test_groq_chat_status_and_grounding(client: TestClient, monkeypatch):
    from app.config import get_settings
    from app.services import groq_service

    # 1. Unconfigured API key -> status reports configured=False and POST returns 503
    monkeypatch.setenv("GROQ_API_KEY", "")
    get_settings.cache_clear()
    status_res = client.get("/api/chat/status")
    assert status_res.status_code == 200
    assert status_res.json()["configured"] is False

    unconfigured_res = client.post(
        "/api/chat",
        json={"message": "Explain GEN-TRB-06 health", "machine_id": "GEN-TRB-06"},
    )
    assert unconfigured_res.status_code == 503

    # 2. Configured API key with mocked Groq client verifying live sensor/ML grounding
    captured = {}

    class FakeCompletions:
        def create(self, model, messages, temperature, max_tokens):
            captured["model"] = model
            captured["messages"] = messages
            captured["temperature"] = temperature
            captured["max_tokens"] = max_tokens

            class FakeMessage:
                content = "Based on live telemetry, GEN-TRB-06 shows 96.4 C and 9.15 mm/s. Predicted failure risk is probable and requires physical inspection."

            class FakeChoice:
                message = FakeMessage()

            class FakeResp:
                choices = [FakeChoice()]

            return FakeResp()

    class FakeChat:
        completions = FakeCompletions()

    class FakeClient:
        chat = FakeChat()

    monkeypatch.setenv("GROQ_API_KEY", "test-only-dummy-key")
    get_settings.cache_clear()
    monkeypatch.setattr(groq_service, "_create_groq_client", lambda _key, _base_url=None: FakeClient())

    status_ok = client.get("/api/chat/status")
    assert status_ok.status_code == 200
    assert status_ok.json()["configured"] is True

    chat_res = client.post(
        "/api/chat",
        json={
            "message": "Explain the prediction and abnormal sensors for GEN-TRB-06.",
            "machine_id": "GEN-TRB-06",
            "history": [{"role": "user", "content": "Hi"}, {"role": "assistant", "content": "Hello"}],
        },
    )
    assert chat_res.status_code == 200
    body = chat_res.json()
    assert "GEN-TRB-06" in body["reply"]
    assert body["contextSummary"]["machineId"] == "GEN-TRB-06"
    assert body["contextSummary"]["fleetTotal"] == 12

    # Ensure actual telemetry & anti-hallucination instructions were sent to Groq
    system_text = captured["messages"][0]["content"]
    context_text = captured["messages"][1]["content"]
    assert "NEVER invent" in system_text
    assert "GEN-TRB-06" in context_text
    assert "96.4" in context_text
    assert "confirmed_causes" in context_text

    get_settings.cache_clear()
