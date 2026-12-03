const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000').replace(/\/+$/, '');

async function requestJson(path, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);

  try {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      signal: controller.signal,
    });

    if (!response.ok) {
      let detail = `Request failed with status ${response.status}`;
      try {
        const errBody = await response.json();
        if (errBody?.detail) {
          detail = typeof errBody.detail === 'string' ? errBody.detail : JSON.stringify(errBody.detail);
        }
      } catch {
        // Ignore JSON parse failure on error body
      }
      const err = new Error(detail);
      err.status = response.status;
      throw err;
    }

    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}

export function getApiBaseUrl() {
  return API_BASE_URL;
}

export function fetchDashboard() {
  return requestJson('/api/dashboard');
}

export function fetchMachines({ status, search } = {}) {
  const params = new URLSearchParams();
  if (status && status !== 'All') params.set('status', status);
  if (search) params.set('search', search);
  const qs = params.toString();
  return requestJson(`/api/machines${qs ? `?${qs}` : ''}`);
}

export function createMachine(payload) {
  return requestJson('/api/machines', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function uploadTelemetryFile(file) {
  const formData = new FormData();
  formData.append('file', file);
  return requestJson('/api/upload', {
    method: 'POST',
    body: formData,
  });
}

export function runPrediction(payload) {
  return requestJson('/api/predict', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function fetchPredictions(machineId) {
  const qs = machineId ? `?machine_id=${encodeURIComponent(machineId)}` : '';
  return requestJson(`/api/predictions${qs}`);
}

export function fetchModelMetrics() {
  return requestJson('/api/model/metrics');
}

export function fetchAlerts(severity) {
  const qs = severity && severity !== 'All' ? `?severity=${encodeURIComponent(severity)}` : '';
  return requestJson(`/api/alerts${qs}`);
}

export function fetchReportsSummary(machineId) {
  const qs = machineId && machineId !== 'ALL' ? `?machine_id=${encodeURIComponent(machineId)}` : '';
  return requestJson(`/api/reports${qs}`);
}

export function getBackendPdfUrl(machineId = 'ALL') {
  const params = new URLSearchParams({ format: 'pdf' });
  if (machineId && machineId !== 'ALL') params.set('machine_id', machineId);
  return `${API_BASE_URL}/api/reports?${params.toString()}`;
}

export function fetchChatStatus() {
  return requestJson('/api/chat/status');
}

export function sendChatMessage(payload) {
  return requestJson('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}
