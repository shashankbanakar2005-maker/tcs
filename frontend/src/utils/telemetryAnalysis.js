// Deterministic threshold-based telemetry screening utilities.
// These helpers evaluate sensor bounds transparently against engineering thresholds
// so uploaded CSV/Excel datasets reflect real rule-based status without fabricating AI outputs.

export const DEFAULT_THRESHOLDS = {
  tempWarn: 75,
  tempCrit: 88,
  vibWarn: 4.5,
  vibCrit: 7.1,
  pressMin: 2.0,
  pressMax: 150.0,
  rpmNominal: 1800,
};

export function evaluateMachineStatus(reading, thresholds = DEFAULT_THRESHOLDS) {
  const { temperature, vibration, pressure } = reading;

  const tempCrit = temperature >= thresholds.tempCrit;
  const vibCrit = vibration >= thresholds.vibCrit;
  const pressCrit =
    pressure < thresholds.pressMin * 0.88 || pressure > thresholds.pressMax * 1.12;

  if (tempCrit || vibCrit || pressCrit) return 'Critical';

  const tempWarn = temperature >= thresholds.tempWarn;
  const vibWarn = vibration >= thresholds.vibWarn;
  const pressWarn = pressure < thresholds.pressMin || pressure > thresholds.pressMax;

  if (tempWarn || vibWarn || pressWarn) return 'Attention';
  return 'Healthy';
}

// Computes transparent rule-based threshold exceedance score (0-100) for screening.
// Clearly labeled in UI as Deterministic Rule Screening rather than ML inference.
export function computeRuleScreening(machine) {
  const t = machine.thresholds || DEFAULT_THRESHOLDS;
  const issues = [];
  let score = 8;

  if (machine.temperature >= t.tempCrit) {
    score += 36;
    issues.push(`Temperature ${machine.temperature} °C >= critical limit (${t.tempCrit} °C)`);
  } else if (machine.temperature >= t.tempWarn) {
    score += 18;
    issues.push(`Temperature ${machine.temperature} °C >= warning limit (${t.tempWarn} °C)`);
  }

  if (machine.vibration >= t.vibCrit) {
    score += 38;
    issues.push(`Vibration ${machine.vibration} mm/s >= critical limit (${t.vibCrit} mm/s)`);
  } else if (machine.vibration >= t.vibWarn) {
    score += 20;
    issues.push(`Vibration ${machine.vibration} mm/s >= warning limit (${t.vibWarn} mm/s)`);
  }

  if (machine.pressure < t.pressMin || machine.pressure > t.pressMax) {
    const severe =
      machine.pressure < t.pressMin * 0.9 || machine.pressure > t.pressMax * 1.1;
    score += severe ? 22 : 12;
    issues.push(
      `Pressure ${machine.pressure} bar outside band (${t.pressMin}–${t.pressMax} bar)`
    );
  }

  const bounded = Math.min(95, score);
  let riskLevel = 'Low';
  if (bounded >= 75) riskLevel = 'Critical';
  else if (bounded >= 55) riskLevel = 'High';
  else if (bounded >= 30) riskLevel = 'Medium';

  return {
    ruleScore: bounded,
    riskLevel,
    issues,
  };
}

export function validateTelemetryRows(rawRows) {
  const requiredCols = ['machine_id', 'temperature', 'vibration', 'pressure', 'rotational_speed'];
  if (!Array.isArray(rawRows) || rawRows.length === 0) {
    return {
      isValid: false,
      errors: ['File contains no data rows.'],
      rowIssues: [],
      validRows: [],
      columns: [],
    };
  }

  // Normalize headers case-insensitively
  const firstKeys = Object.keys(rawRows[0]).map((k) => k.trim().toLowerCase());
  const missingCols = requiredCols.filter((col) => !firstKeys.includes(col));

  if (missingCols.length > 0) {
    return {
      isValid: false,
      errors: [
        `Missing required columns: ${missingCols.join(', ')}. Expected: ${requiredCols.join(', ')}.`,
      ],
      rowIssues: [],
      validRows: [],
      columns: firstKeys,
    };
  }

  const rowIssues = [];
  const validRows = [];

  rawRows.forEach((raw, idx) => {
    const normalized = {};
    Object.keys(raw).forEach((k) => {
      normalized[k.trim().toLowerCase()] = raw[k];
    });

    const rowNum = idx + 2; // 1-based + header row
    const machineId = String(normalized.machine_id ?? '').trim();
    const temperature = Number(normalized.temperature);
    const vibration = Number(normalized.vibration);
    const pressure = Number(normalized.pressure);
    const rotationalSpeed = Number(normalized.rotational_speed);

    const issues = [];
    if (!machineId) issues.push('Missing machine_id');
    if (Number.isNaN(temperature) || temperature < -50 || temperature > 400) {
      issues.push('Invalid temperature (-50 to 400 °C)');
    }
    if (Number.isNaN(vibration) || vibration < 0 || vibration > 100) {
      issues.push('Invalid vibration (0 to 100 mm/s)');
    }
    if (Number.isNaN(pressure) || pressure < 0 || pressure > 1000) {
      issues.push('Invalid pressure (0 to 1000 bar)');
    }
    if (Number.isNaN(rotationalSpeed) || rotationalSpeed < 0 || rotationalSpeed > 50000) {
      issues.push('Invalid rotational_speed (0 to 50000 RPM)');
    }

    const cleanRow = {
      rowNumber: rowNum,
      machine_id: machineId || `ROW-${rowNum}`,
      name: String(normalized.name || machineId || `Asset ${rowNum}`).trim(),
      type: String(normalized.type || 'Industrial Asset').trim(),
      location: String(normalized.location || 'Uploaded Plant Zone').trim(),
      temperature,
      vibration,
      pressure,
      rotational_speed: rotationalSpeed,
      operating_hours: Number(normalized.operating_hours) || 1200,
      hasError: issues.length > 0,
      issues,
    };

    if (issues.length > 0) {
      rowIssues.push({ rowNumber: rowNum, machineId: cleanRow.machine_id, issues });
    } else {
      validRows.push(cleanRow);
    }
  });

  return {
    isValid: validRows.length > 0 && rowIssues.length === 0,
    partialValid: validRows.length > 0,
    errors: rowIssues.length > 0 ? [`${rowIssues.length} row(s) failed numeric/schema validation.`] : [],
    rowIssues,
    validRows,
    previewRows: rawRows.map((raw, idx) => {
      const normalized = {};
      Object.keys(raw).forEach((k) => {
        normalized[k.trim().toLowerCase()] = raw[k];
      });
      const issueMatch = rowIssues.find((r) => r.rowNumber === idx + 2);
      return {
        rowNumber: idx + 2,
        machine_id: normalized.machine_id ?? '',
        name: normalized.name ?? normalized.machine_id ?? '',
        temperature: normalized.temperature ?? '',
        vibration: normalized.vibration ?? '',
        pressure: normalized.pressure ?? '',
        rotational_speed: normalized.rotational_speed ?? '',
        hasError: Boolean(issueMatch),
        issues: issueMatch?.issues || [],
      };
    }),
    columns: firstKeys,
  };
}
