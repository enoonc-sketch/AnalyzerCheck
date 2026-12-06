# AIMS Connector — AnalyzerCheck ↔ AIMS

**Status: optional Layer 2. Done in code, documented here. NOT required
for judging — the competition version (Layer 1, Forge-native) is
complete without any AIMS. Do not spend competition time making the
live AIMS connection work end-to-end; that is post-competition work.**

## The two AIMS backends

| | C++ 2.0.0-c — THE preferred real backend | Python 1.0.14 — proven fallback only |
|---|---|---|
| Stack | Drogon (C++ HTTP server) + Qt Widgets frontend, SQLite (`backend/schema/aims_schema_sqlite.sql`) | FastAPI + PostgreSQL |
| Default port | **18080** (`AIMS_CPP_PORT` env var overrides `settings.port`) | **8000** |
| Source | `~/workspace/your_files/AIMS-2.0.0-c-Cpp-Source.zip` — 223 files, branch `qt-fullrewrite`, tag `v2.0.0-c` (pre-release), merged to main PR #3 | `~/workspace/work-aims-1014/merged-1.0.14/aims-backend-1.0.14-merged/` |
| Tests | CI #32 (2026-12-04): **160/161 passed, 0 failed, 1 skipped** | Verified working, installer produced |
| Installer | **Blocked**: `AIMS-Qt.iss` line 63 `SetupIconFile=..\assets\aims.ico` — the icon is in the repo root `assets/`, not `cpp/assets/`; no installer produced yet | Already produced |
| Real-Windows verification | **Pending** (5 items) | Done |
| Why preferred | Native C++, faster and more stable than Python, best for plant-floor (現場) use. T's own rewrite; settled 2026-12-06. | Backup while the C++ installer is fixed |
| Why not the default in Settings | No working installer yet — an admin picking C++ today has nothing to install | The only backend with a working installer **today** |

**The honest status note, kept separate from the judgment:** C++ is
pre-release and its installer is blocked. That is a packaging step
still to do. It does not change the preference: for the real product,
C++ is the backend. Python is the fallback, not a co-equal choice.

## Endpoints used (verified from source, 2026-12-06)

Base: `<aims-base-url>/api/v1`. Auth: Bearer JWT from
`POST /api/v1/auth/login` (username + password → `access_token`,
`token_type: "bearer"`). The admin pastes the token into
AnalyzerCheck Settings; it is stored in Forge's encrypted secret
store and never shown back. **AIMS has no static API key** — the token
is a login JWT and expires; when calls start returning 401, log in to
AIMS again and paste the fresh token. A long-lived service token is a
future AIMS change, not something this connector invents.

| AnalyzerCheck need | Endpoint | Python 1.0.14 (verified) | C++ 2.0.0-c (verified from source) |
|---|---|---|---|
| Health check (no auth) | `GET /health` | `{"status":"ok","version":...}` | Same wire format, own version value (`0.1.0-stage6` in this source snapshot) — **verified identical shape** |
| List devices | `GET /devices?limit=100` | `DeviceOut[]` | `ADD_METHOD_TO(listDevices, "/api/v1/devices", Get)` |
| Calibration due | `GET /calibration/due?days=90` | `CalibrationDueOut[]` | `ADD_METHOD_TO(listDue, "/api/v1/calibration/due", Get)` |
| Drift trend | `GET /calibration/{device_id}/trend` | `CalibrationTrendOut` (OLS slope, `slope_per_day`) | `ADD_METHOD_TO(getTrend, "/api/v1/calibration/{device_id}/trend", Get)` |
| Create calibration record | `POST /calibration` | `CalibrationRecordCreate` → 201 | `ADD_METHOD_TO(createRecord, "/api/v1/calibration", Post)` |
| List work orders | `GET /maintenance/work-orders?device_id=&status=` | `WorkOrderOut[]`, statuses open/in_progress/done/cancelled | `ADD_METHOD_TO(listWorkOrders, "/api/v1/maintenance/work-orders", Get)` |
| Create work order | `POST /maintenance/work-orders` | `WorkOrderCreate` → 201. `order_type: "calibration"` needs `calibration.write` (403 otherwise) | `ADD_METHOD_TO(createWorkOrder, "/api/v1/maintenance/work-orders", Post)` |
| Update work order | `PATCH /maintenance/work-orders/{id}` | `WorkOrderUpdate` | `ADD_METHOD_TO(updateWorkOrder, "/api/v1/maintenance/work-orders/{id}", Patch)` |
| Close work order | `POST /maintenance/work-orders/{id}/close` | Sets status done | `ADD_METHOD_TO(closeWorkOrder, ".../close", Post)` |
| Complete work order | `POST /maintenance/work-orders/{id}/complete` | `WorkOrderComplete {action_taken, outcome}` → writes a maintenance record, closes alarms on fixed | `ADD_METHOD_TO(completeWorkOrder, ".../complete", Post)` |
| Maintenance records | `GET /maintenance/records` | `MaintenanceRecordOut[]` | `ADD_METHOD_TO(listRecords, "/api/v1/maintenance/records", Get)` |
| SOP library | `GET /maintenance/sop?device_model_id=` | `MaintenanceSOPOut[]` | `ADD_METHOD_TO(listSop, "/api/v1/maintenance/sop", Get)` |
| Spare parts | `GET /maintenance/spare-parts` | `SparePartOut[]` (`part_code`, `stock_qty`, `device_model_id`) | `ADD_METHOD_TO(listSpareParts, "/api/v1/maintenance/spare-parts", Get)` |
| Active alarms | `GET /alarms?status=active` | `AlarmOut[]` | `ADD_METHOD_TO(listAlarms, "/api/v1/alarms", Get)` |
| Login | `POST /api/v1/auth/login` | `TokenResponse` | `ADD_METHOD_TO(login, "/api/v1/auth/login", Post)` |

### Parity status — read this before assuming anything

- **Route paths: verified identical** for every endpoint in the table
  above (Python routers vs C++ `ADD_METHOD_TO` routes, same
  `/api/v1/...` strings).
- **`/health`: verified identical** wire format (field names +
  `status: "ok"`). The `version` value differs per backend and must
  never be compared across backends.
- **Response fields per endpoint: UNVERIFIED.** The C++ controllers
  exist and the routes match, but field-by-field parity against
  Python's 136 endpoints was not checked, and the C++ backend has not
  run on a real Windows machine yet. AnalyzerCheck therefore reads
  AIMS fields defensively: missing fields degrade to an explicit
  warning, never to invented data. The per-endpoint verification
  (same request against Python :8000 and C++ :18080, diff the JSON)
  is listed as post-competition work in BUILD-REPORT.md.
- **Do NOT claim** the C++ API already matches all 136 Python
  endpoints. Only `/health` is verified identical.

## Field mapping (AIMS → AnalyzerCheck instrument)

AIMS `DeviceOut`: `{ id, device_code, name, model_id, location,
status, health_score, installed_at, components[] }` — note: **no
model-name string and no `next_due` in this payload**.

| AnalyzerCheck field | Source |
|---|---|
| `id` | `device_code` (e.g. `GC-01`) |
| `name` | `name` |
| `site` | `location` |
| `model` | `"Model " + model_id` (name unavailable in the API) |
| `aimsDeviceId` | `id` (numeric) |
| `nextCalibrationDue` | `CalibrationDueOut.next_due` for that `device_id` |
| `lastCalibration` | Derived: `next_due − interval` (interval is a Forge setting, default 90 days — **AIMS has no calibration-interval field**) |
| `lastMaintenance` | Latest `MaintenanceRecord.performed_at` for the device; else `installed_at`; else unknown (scored as "due soon", never invented) |
| `spares` | Spare parts for `device_model_id`: any `stock_qty == 0` → `missing`; any `≤ 2` → `low`; no rows for the model → `low` (unknown, conservative) |
| `sopPresent` | Any SOP row for `device_model_id` |
| `faults` | Device `status == "fault"` → critical; open work orders (urgent → critical, high → major, else minor, key `AIMS-WO-{id}`); active alarms → major |

## Jira ↔ AIMS work-order mapping

One Jira issue ↔ one AIMS work order, kept in Forge storage:

```
{ jiraIssueKey, aimsWorkOrderId, aimsDeviceId, instrumentId, createdAt }
```

Flows (all in `src/index.js`, all tested with mocks — no live AIMS):

- **(a) Calibration due / fault → Jira issue.** Dashboard "Create
  work order" button, or the Rovo `create-work-order` action **after
  user confirmation**. Creates the Jira issue FIRST (Jira takes the
  order), then the AIMS work order (`POST /maintenance/work-orders`,
  `order_type` repair/calibration/inspection/replacement,
  `priority` low/medium/high/urgent). If the AIMS create fails, the
  Jira issue stands and the failure is reported as a warning — the
  Jira issue is the order of record.
- **(b) Jira issue created manually → AIMS work order.** Same
  `createWorkOrder` path: if the instrument has an `aimsDeviceId` and
  AIMS mode is on, the mirror is created and the mapping stored.
  In demo mode there is no `aimsDeviceId`, so no mirror is attempted.
- **(c) Jira issue Done → AIMS complete.** Issue-panel "Sync status
  to AIMS" (or the `syncIssueStatus` resolver) calls
  `POST /maintenance/work-orders/{id}/complete` with
  `{ action_taken: "Completed via Jira issue <KEY>.", outcome: "fixed" }`.
- **(d) Other status changes → AIMS PATCH.**
  `PATCH /maintenance/work-orders/{id} { status }` with the Jira
  status mapped to `open / in_progress / done / cancelled`.
  No mapping or AIMS off → sync reports "nothing to sync", not an error.

## Admin setup (Layer 2, post-competition)

1. Make AIMS reachable over HTTPS from the internet (server or secure
   tunnel — **future step, not provided here**). Pick the backend:
   C++ 2.0.0-c on port 18080 (preferred) or Python 1.0.14 on port 8000
   (fallback). Ports are the backends' defaults, not AnalyzerCheck
   constants — the base URL you type is what matters.
2. In `manifest.yml`, add your AIMS host to
   `permissions.external.fetch.backend` (Forge egress hosts are static;
   the manifest cannot take a variable host), then redeploy. Never add
   localhost — Forge Cloud cannot reach it.
3. In AnalyzerCheck Settings (Jira admin page): turn **AIMS connected**
   on, pick the backend (C++ / Python), paste the base URL
   (e.g. `https://aims.example.com`, no trailing slash), paste the
   Bearer token from `POST /api/v1/auth/login`, Save, then **Test
   connection** (checks `/health` first, then an authenticated read).
4. The dashboard badge changes to "AIMS connected (C++ 2.0.0-c)" or
   "AIMS connected (Python 1.0.14)", and every Rovo answer states its
   source. If AIMS is unreachable, the dashboard shows an explicit
   error with a "Use demo data instead" button — it never silently
   shows demo data as if it were AIMS data.

## What is NOT done (post-competition)

- Per-endpoint response-field parity check (Python :8000 vs C++ :18080).
- Live end-to-end test of the AIMS connection from a Forge install.
- C++ installer fix (`AIMS-Qt.iss` line 63) and real-Windows verification.
- Server / secure tunnel so AIMS is reachable over HTTPS.
- A long-lived AIMS service token (today the admin re-pastes a login JWT when it expires).
