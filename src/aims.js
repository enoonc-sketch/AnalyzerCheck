// AnalyzerCheck — AIMS HTTP client (TWO backends, one client).
//   C++ 2.0.0-c: Drogon (C++ HTTP server) + Qt Widgets frontend,
//     SQLite, default port 18080 (AIMS_CPP_PORT env var). THE preferred
//     backend for the real product — native C++, faster and more stable
//     than Python, best for plant-floor use. (T's own rewrite; settled.)
//     Status, stated separately from that judgment: PRE-RELEASE — tag
//     v2.0.0-c, installer blocked by the AIMS-Qt.iss line 63 icon path,
//     not yet verified on a real Windows machine. That is a packaging
//     step still to do, not a reason to demote it.
//   Python 1.0.14: FastAPI, default port 8000, 136 APIs, installer
//     already produced and verified working. The proven FALLBACK /
//     backup only — used while the C++ installer is being fixed.
// Both expose the SAME /api/v1 paths AnalyzerCheck uses (verified from
// source 2026-12-06: Python app/api/v1/*.py and C++
// backend/src/controllers/*_controller.h ADD_METHOD_TO routes).
// Only /health is verified IDENTICAL wire format; full response-field
// parity per endpoint is UNVERIFIED — see AIMS-CONNECTOR.md. The client
// therefore reads fields defensively (missing fields degrade, never crash).
// Base URL and port are admin-configured, never hardcoded in this code.
// Talks to AIMS over its documented REST API (base /api/v1, Bearer JWT
// from POST /api/v1/auth/login — see AIMS-CONNECTOR.md). The `fetchFn`
// is injected so unit tests run offline against a mock and never touch
// a live AIMS server. In the Forge backend, fetchFn is api.fetch with
// the admin-configured base URL; the token is read from Forge's secret
// store (never hardcoded, never in the repo).
//
// Verified against aims-backend-1.0.14-merged (2026-12-06):
//   GET  /api/v1/devices                        DeviceOut[]
//   GET  /api/v1/calibration/due?days=90        CalibrationDueOut[]
//   GET  /api/v1/calibration/{device_id}/trend  CalibrationTrendOut
//   GET  /api/v1/maintenance/work-orders        WorkOrderOut[]
//   POST /api/v1/maintenance/work-orders        WorkOrderCreate -> 201
//   PATCH /api/v1/maintenance/work-orders/{id}  WorkOrderUpdate
//   POST /api/v1/maintenance/work-orders/{id}/complete  WorkOrderComplete
//   GET  /api/v1/maintenance/records            MaintenanceRecordOut[]
//   GET  /api/v1/maintenance/sop                MaintenanceSOPOut[]
//   GET  /api/v1/maintenance/spare-parts        SparePartOut[]
//   GET  /api/v1/alarms?status=active           AlarmOut[]
//   POST /api/v1/auth/login                     { access_token, token_type }
// Auth: every endpoint above requires a logged-in user (Bearer JWT).
// Every method returns { ok, data } or { ok: false, error } — never throws
// for an HTTP error, so one failed AIMS call degrades to demo mode
// instead of breaking the dashboard.

export function createAimsClient({ baseUrl, token, fetchFn, flavor = 'python' }) {
  if (!baseUrl) throw new Error('AIMS base URL is required');
  if (!fetchFn) throw new Error('fetchFn is required');
  const base = String(baseUrl).replace(/\/+$/, '');

  async function request(path, { method = 'GET', body } = {}) {
    const res = await fetchFn(`${base}/api/v1${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    if (!res.ok) {
      let detail = '';
      try { detail = (await res.json())?.detail ?? ''; } catch { /* ignore */ }
      return { ok: false, error: `AIMS ${method} ${path} returned ${res.status}${detail ? `: ${detail}` : ''}` };
    }
    return { ok: true, data: await res.json() };
  }

  return {
    flavor,
    request,
    // GET /health (no auth, no /api/v1 prefix). Same wire format on both
    // backends: {"status":"ok","version":...}. Only /health is verified
    // identical — the version VALUE differs per backend (Python 1.0.14
    // vs the C++ build's own version), so callers must check status only.
    health: async () => {
      const res = await fetchFn(`${base}/health`, { headers: { Accept: 'application/json' } });
      if (!res.ok) return { ok: false, error: `AIMS /health returned ${res.status}` };
      return { ok: true, data: await res.json() };
    },
    listDevices: () => request('/devices?limit=100'),
    listCalibrationDue: (days = 90) => request(`/calibration/due?days=${days}`),
    getCalibrationTrend: (deviceId) => request(`/calibration/${deviceId}/trend`),
    listWorkOrders: ({ deviceId, status } = {}) => {
      const q = new URLSearchParams();
      if (deviceId) q.set('device_id', String(deviceId));
      if (status) q.set('status', status);
      const s = q.toString();
      return request(`/maintenance/work-orders${s ? `?${s}` : ''}`);
    },
    createWorkOrder: (payload) => request('/maintenance/work-orders', { method: 'POST', body: payload }),
    updateWorkOrder: (id, payload) => request(`/maintenance/work-orders/${id}`, { method: 'PATCH', body: payload }),
    completeWorkOrder: (id, payload) => request(`/maintenance/work-orders/${id}/complete`, { method: 'POST', body: payload }),
    listMaintenanceRecords: (deviceId) => request(`/maintenance/records${deviceId ? `?device_id=${deviceId}` : ''}`),
    listSop: (deviceModelId) => request(`/maintenance/sop${deviceModelId ? `?device_model_id=${deviceModelId}` : ''}`),
    listSpareParts: (deviceModelId) => request(`/maintenance/spare-parts${deviceModelId ? `?device_model_id=${deviceModelId}` : ''}`),
    listActiveAlarms: () => request('/alarms?status=active'),
    // Connectivity check used by the admin page: a cheap authenticated read.
    ping: () => request('/devices?limit=1'),
  };
}

/** AIMS login: exchange username/password for a Bearer JWT. The Forge app
 *  never calls this itself — the admin logs in to AIMS once and pastes the
 *  token into the admin page. Kept here so the flow is documented in code. */
export async function aimsLogin(fetchFn, baseUrl, username, password) {
  const res = await fetchFn(`${String(baseUrl).replace(/\/+$/, '')}/api/v1/auth/login`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  if (!res.ok) return { ok: false, error: `AIMS login returned ${res.status}` };
  const data = await res.json();
  return { ok: true, token: data.access_token, tokenType: data.token_type ?? 'bearer' };
}
