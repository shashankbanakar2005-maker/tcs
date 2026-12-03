"""Pandas and NumPy backed telemetry processing, validation, and rule-based anomaly screening."""

from datetime import datetime, timezone
import io
from typing import Any, Dict, List, Tuple
import uuid

import numpy as np
import pandas as pd

REQUIRED_COLUMNS = ["machine_id", "temperature", "vibration", "pressure", "rotational_speed"]

DEFAULT_THRESHOLDS = {
    "tempWarn": 75.0,
    "tempCrit": 88.0,
    "vibWarn": 4.5,
    "vibCrit": 7.1,
    "pressMin": 2.0,
    "pressMax": 150.0,
    "rpmNominal": 1800,
}


def now_timestamp() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M")


def evaluate_machine_status(
    temperature: float,
    vibration: float,
    pressure: float,
    thresholds: Dict[str, Any] | None = None,
) -> str:
    t = thresholds or DEFAULT_THRESHOLDS
    temp_crit = temperature >= t["tempCrit"]
    vib_crit = vibration >= t["vibCrit"]
    press_crit = pressure < t["pressMin"] * 0.88 or pressure > t["pressMax"] * 1.12
    if temp_crit or vib_crit or press_crit:
        return "Critical"

    temp_warn = temperature >= t["tempWarn"]
    vib_warn = vibration >= t["vibWarn"]
    press_warn = pressure < t["pressMin"] or pressure > t["pressMax"]
    if temp_warn or vib_warn or press_warn:
        return "Attention"

    return "Healthy"


def compute_rule_prediction(
    machine: Dict[str, Any],
    override_readings: Dict[str, float] | None = None,
) -> Dict[str, Any]:
    """Compute transparent deterministic threshold + statistical z-score risk screening."""
    t = machine.get("thresholds") or DEFAULT_THRESHOLDS
    temp = float(override_readings.get("temperature")) if override_readings and override_readings.get("temperature") is not None else float(machine["temperature"])
    vib = float(override_readings.get("vibration")) if override_readings and override_readings.get("vibration") is not None else float(machine["vibration"])
    press = float(override_readings.get("pressure")) if override_readings and override_readings.get("pressure") is not None else float(machine["pressure"])
    rpm = int(override_readings.get("rotational_speed")) if override_readings and override_readings.get("rotational_speed") is not None else int(machine["rotationalSpeed"])

    issues: List[str] = []
    score = 6.0

    # Threshold evaluations
    if temp >= t["tempCrit"]:
        score += 34.0
        issues.append(f"Temperature {temp:.1f} °C >= critical limit ({t['tempCrit']} °C)")
    elif temp >= t["tempWarn"]:
        score += 18.0
        issues.append(f"Temperature {temp:.1f} °C >= warning limit ({t['tempWarn']} °C)")

    if vib >= t["vibCrit"]:
        score += 36.0
        issues.append(f"Vibration {vib:.2f} mm/s >= critical limit ({t['vibCrit']} mm/s)")
    elif vib >= t["vibWarn"]:
        score += 20.0
        issues.append(f"Vibration {vib:.2f} mm/s >= warning limit ({t['vibWarn']} mm/s)")

    if press < t["pressMin"] or press > t["pressMax"]:
        severe = press < t["pressMin"] * 0.9 or press > t["pressMax"] * 1.1
        score += 20.0 if severe else 11.0
        issues.append(f"Pressure {press:.1f} bar outside safe band ({t['pressMin']}–{t['pressMax']} bar)")

    # NumPy statistical drift check against machine's recent history
    history = machine.get("history") or []
    if len(history) >= 6:
        vib_hist = np.array([float(h["vibration"]) for h in history], dtype=float)
        vib_std = float(np.std(vib_hist))
        vib_mean = float(np.mean(vib_hist))
        if vib_std > 0.05:
            z_vib = (vib - vib_mean) / vib_std
            if z_vib > 1.8:
                score += min(10.0, z_vib * 2.5)
                issues.append(f"Vibration z-score +{z_vib:.2f}σ above 24h baseline ({vib_mean:.2f} mm/s)")

    rpm_nom = float(t.get("rpmNominal", 1800) or 1800)
    rpm_dev_pct = abs(rpm - rpm_nom) / rpm_nom * 100.0
    if rpm_dev_pct > 5.0:
        score += 7.0
        issues.append(f"Rotational speed {rpm} RPM deviates {rpm_dev_pct:.1f}% from nominal ({int(rpm_nom)} RPM)")

    probability = int(np.clip(round(score), 5, 96))

    if probability >= 75:
        risk_level = "Critical"
        horizon = "Threshold Screening (~18–48 hrs)"
    elif probability >= 55:
        risk_level = "High"
        horizon = "Threshold Screening (~3–7 days)"
    elif probability >= 30:
        risk_level = "Medium"
        horizon = "Threshold Screening (~7–14 days)"
    else:
        risk_level = "Low"
        horizon = "Threshold Screening (>30 days)"

    # Failure mode diagnostic classification based on active sensor signatures
    if not issues:
        failure_mode = "Nominal Operation (No Threshold Breach)"
    elif vib >= t["vibWarn"] and temp >= t["tempWarn"]:
        failure_mode = "Bearing Wear & Thermal Friction Anomaly"
    elif press < t["pressMin"] and vib >= t["vibWarn"]:
        failure_mode = "Cavitation / Flow Restriction Risk"
    elif temp >= t["tempWarn"] and press > t["pressMax"]:
        failure_mode = "Over-Compression / Cooling Fouling"
    elif vib >= t["vibWarn"]:
        failure_mode = "Mechanical Unbalance / Misalignment"
    elif temp >= t["tempWarn"]:
        failure_mode = "Thermal Overload / Lubrication Fatigue"
    else:
        failure_mode = "Pressure / Speed Band Deviation"

    return {
        "id": f"PRD-{uuid.uuid4().hex[:6].upper()}",
        "machineId": machine["id"],
        "machineName": machine["name"],
        "failureMode": failure_mode,
        "probability": probability,
        "riskLevel": risk_level,
        "horizon": horizon,
        "source": "FastAPI Threshold & Statistical Screening",
        "issues": issues,
        "evaluatedAt": now_timestamp(),
    }


def parse_and_validate_upload(file_bytes: bytes, filename: str) -> Dict[str, Any]:
    """Read CSV or Excel bytes with Pandas, validate schema and numeric bounds."""
    lower = filename.lower()
    if lower.endswith(".csv"):
        df = pd.read_csv(io.BytesIO(file_bytes))
    elif lower.endswith(".xlsx") or lower.endswith(".xls"):
        df = pd.read_excel(io.BytesIO(file_bytes))
    else:
        raise ValueError("Unsupported file extension. Allowed formats: .csv, .xlsx, .xls")

    if df.empty:
        raise ValueError("Uploaded file contains no data rows.")

    # Normalize column headers
    df.columns = [str(c).strip().lower() for c in df.columns]
    missing = [col for col in REQUIRED_COLUMNS if col not in df.columns]
    if missing:
        raise ValueError(
            f"Missing required columns: {', '.join(missing)}. Expected: {', '.join(REQUIRED_COLUMNS)}"
        )

    preview_rows: List[Dict[str, Any]] = []
    valid_rows: List[Dict[str, Any]] = []
    errors: List[str] = []

    for idx, row in df.iterrows():
        row_num = int(idx) + 2
        row_issues: List[str] = []

        raw_id = row.get("machine_id", "")
        machine_id = "" if pd.isna(raw_id) else str(raw_id).strip()
        if not machine_id:
            row_issues.append("Missing machine_id")

        def _parse_num(val: Any, name: str, lo: float, hi: float) -> Tuple[float | None, str | None]:
            if pd.isna(val) or str(val).strip() == "":
                return None, f"Missing {name}"
            try:
                num = float(val)
            except (ValueError, TypeError):
                return None, f"Non-numeric {name}"
            if not np.isfinite(num) or num < lo or num > hi:
                return None, f"Invalid {name} ({lo} to {hi})"
            return num, None

        temp, err = _parse_num(row.get("temperature"), "temperature", -50, 400)
        if err:
            row_issues.append(err)
        vib, err = _parse_num(row.get("vibration"), "vibration", 0, 100)
        if err:
            row_issues.append(err)
        press, err = _parse_num(row.get("pressure"), "pressure", 0, 1000)
        if err:
            row_issues.append(err)
        rpm, err = _parse_num(row.get("rotational_speed"), "rotational_speed", 0, 50000)
        if err:
            row_issues.append(err)

        raw_name = row.get("name")
        asset_name = machine_id if pd.isna(raw_name) or not str(raw_name).strip() else str(raw_name).strip()
        raw_type = row.get("type")
        asset_type = "Industrial Asset" if pd.isna(raw_type) or not str(raw_type).strip() else str(raw_type).strip()
        raw_loc = row.get("location")
        asset_loc = "Uploaded Plant Zone" if pd.isna(raw_loc) or not str(raw_loc).strip() else str(raw_loc).strip()
        raw_hrs = row.get("operating_hours")
        op_hours = 1200
        if raw_hrs is not None and not pd.isna(raw_hrs):
            try:
                op_hours = max(0, int(float(raw_hrs)))
            except (ValueError, TypeError):
                op_hours = 1200

        has_error = len(row_issues) > 0
        preview_rows.append(
            {
                "rowNumber": row_num,
                "machine_id": machine_id or f"ROW-{row_num}",
                "name": asset_name or f"Asset {row_num}",
                "temperature": "" if pd.isna(row.get("temperature")) else row.get("temperature"),
                "vibration": "" if pd.isna(row.get("vibration")) else row.get("vibration"),
                "pressure": "" if pd.isna(row.get("pressure")) else row.get("pressure"),
                "rotational_speed": "" if pd.isna(row.get("rotational_speed")) else row.get("rotational_speed"),
                "hasError": has_error,
                "issues": row_issues,
            }
        )

        if has_error:
            errors.append(f"Row {row_num} ({machine_id or 'unknown'}): {'; '.join(row_issues)}")
        else:
            valid_rows.append(
                {
                    "machine_id": machine_id,
                    "name": asset_name,
                    "type": asset_type,
                    "location": asset_loc,
                    "temperature": round(float(temp), 2),
                    "vibration": round(float(vib), 2),
                    "pressure": round(float(press), 2),
                    "rotational_speed": int(round(float(rpm))),
                    "operating_hours": op_hours,
                }
            )

    return {
        "totalRows": len(df),
        "validRows": valid_rows,
        "invalidCount": len(df) - len(valid_rows),
        "errors": errors,
        "previewRows": preview_rows,
    }


def build_alert_if_needed(machine: Dict[str, Any], source_label: str = "Sensor Telemetry") -> Dict[str, Any] | None:
    status = machine["status"]
    if status == "Healthy":
        return None
    severity = "Critical" if status == "Critical" else "Warning"
    return {
        "id": f"ALT-{uuid.uuid4().hex[:5].upper()}",
        "machineId": machine["id"],
        "machineName": machine["name"],
        "severity": severity,
        "parameter": source_label,
        "reading": f"{machine['temperature']} °C | {machine['vibration']} mm/s | {machine['pressure']} bar",
        "message": f"{machine['name']} triggered {status.lower()} operating threshold check.",
        "timestamp": machine["lastUpdated"],
    }
