// AnalyzerCheck — InstrumentSource interface (THREE implementations).
//
//   ForgeDemoSource: Layer 1 (default, judge mode). Instruments live in
//     Forge storage (admin-edited) or the built-in demo fleet; work orders
//     are Jira issues. No external server, works on a free site.
//   AimsPythonSource / AimsCppSource: Layer 2 (optional, admin opt-in).
//     AIMS is the source of truth for devices / calibration / work orders
//     / spares / SOP. Two backends, one client (src/aims.js):
//       C++ 2.0.0-c — Drogon + Qt Widgets, SQLite, default port 18080
//         (AIMS_CPP_PORT env var). THE preferred backend for the real
//         product (native C++, faster, more stable, best for plant-floor
//         use). Pre-release: tag v2.0.0-c, installer blocked by the
//         AIMS-Qt.iss icon path, not yet verified on a real Windows
//         machine — a packaging step still to do, not a demotion.
//       Python 1.0.14 — FastAPI, default port 8000, installer produced,
//         verified working. The proven FALLBACK / backup only.
//     Default backend in settings is Python, because it is the only one
//     with a working installer TODAY; switch to C++ once its installer
//     is fixed. Either backend requires AIMS reachable over HTTPS — AIMS
//     as shipped is a Windows offline install on localhost, which Forge
//     Cloud cannot reach (see AIMS-CONNECTOR.md). Any AIMS failure
//     degrades to an explicit error result, never to silently wrong data.
//
// Both sources return the SAME instrument shape (see src/scoring.js) and
// a `source` label the dashboard and the Rovo agent always display:
//   { source: 'demo' | 'aims-python' | 'aims-cpp', sourceLabel, instruments, warnings[] }
// The dashboard and the Rovo agent call the interface only — they never
// know which implementation answered.
//
// AIMS mapping (verified against aims-backend-1.0.14-merged, 2026-12-06):
//   DeviceOut { id, device_code, name, model_id, location, status,
//     health_score, installed_at } — note: NO model name string and NO
//     next_due in this payload; next_due comes from /calibration/due.
//   CalibrationDueOut { device_id, device_code, next_due, days_left, overdue }
//   AIMS has no calibration-interval field: the interval is a Forge
//     setting (default 90 days, per-device override) used only to derive
//     lastCalibration = next_due - interval for scoring.
//   Devices NOT in the due list (days=90) are due more than 90 days out:
//     calibration slice scores full, daysToCalibration reported as 91.
//   Faults in AIMS mode come from open work orders (urgent -> critical,
//     high -> major, else minor) plus active alarms (major) plus a device
//     status of 'fault' (critical). WorkOrderOut statuses:
//     open / in_progress / done / cancelled.
//   Spares per device model: parts with stock 0 -> missing; any stock
//     <= 2 -> low; no spare-part rows for the model -> low (unknown,
//     conservative). SOP: any SOP row for the model -> sopPresent.

import { buildDemoInstruments } from './demo-seed.js';
import { createAimsClient } from './aims.js';
import { addDays, formatDate } from './scoring.js';

export const SOURCE_LABELS = {
  demo: 'Demo / Jira only — no AIMS connected',
  'aims-python': 'AIMS connected (Python 1.0.14)',
  'aims-cpp': 'AIMS connected (C++ 2.0.0-c)',
  // Back-compat label for the generic 'aims' source value.
  aims: 'AIMS connected',
};

/** Layer 1: Forge storage instruments, or the built-in demo fleet. */
export function createForgeDemoSource({ storedInstruments, demoMode = true, asOf = new Date() } = {}) {
  return {
    kind: 'demo',
    async loadInstruments() {
      const instruments = storedInstruments && storedInstruments.length > 0
        ? storedInstruments
        : demoMode ? buildDemoInstruments(asOf) : [];
      return { source: 'demo', sourceLabel: SOURCE_LABELS.demo, instruments, warnings: [] };
    },
  };
}

/** Map one AIMS device + the joined AIMS data to an AnalyzerCheck instrument. */
export function mapAimsDeviceToInstrument(device, ctx) {
  const {
    dueByDeviceId = {}, workOrdersByDeviceId = {}, alarmsByDeviceId = {},
    sparesByModelId = {}, sopByModelId = {}, recordsByDeviceId = {},
    intervalDays = 90, intervalOverrides = {}, asOf = new Date(),
  } = ctx;
  const today = formatDate(asOf);
  const interval = intervalOverrides[device.device_code] ?? intervalOverrides[device.id] ?? intervalDays;
  const due = dueByDeviceId[device.id];
  const inst = {
    id: device.device_code,
    aimsDeviceId: device.id,
    name: device.name,
    type: 'Analyzer',
    site: device.location ?? '',
    model: device.model_id ? `Model ${device.model_id}` : '',
    spares: 'low',
    sopPresent: (sopByModelId[device.model_id] ?? []).length > 0,
    faults: [],
  };

  // Calibration: AIMS gives next_due, not last date or interval.
  if (due) {
    inst.nextCalibrationDue = due.next_due;
    inst.lastCalibration = addDays(due.next_due, -interval);
    inst.calibrationIntervalDays = interval;
  } else {
    // Not due within 90 days: full calibration slice, due in 91+ days.
    inst.nextCalibrationDue = addDays(today, 91);
    inst.lastCalibration = addDays(inst.nextCalibrationDue, -interval);
    inst.calibrationIntervalDays = interval;
  }

  // Maintenance: latest AIMS maintenance record, else installed date,
  // else unknown (scoring treats unknown as "due soon", never as current).
  const records = recordsByDeviceId[device.id] ?? [];
  const latest = records.map((r) => r.performed_at).filter(Boolean).sort().at(-1);
  if (latest) {
    inst.lastMaintenance = String(latest).slice(0, 10);
    inst.maintenanceIntervalDays = 180;
  } else if (device.installed_at) {
    inst.lastMaintenance = String(device.installed_at).slice(0, 10);
    inst.maintenanceIntervalDays = 180;
  } else {
    inst.maintenanceUnknown = true;
    inst.lastMaintenance = today;
    inst.maintenanceIntervalDays = 180;
  }

  // Spares for this device's model.
  const parts = sparesByModelId[device.model_id] ?? [];
  if (parts.length > 0) {
    if (parts.some((p) => p.stock_qty === 0)) inst.spares = 'missing';
    else if (parts.some((p) => p.stock_qty <= 2)) inst.spares = 'low';
    else inst.spares = 'ok';
  }

  // Faults: device status + open work orders + active alarms.
  if (device.status === 'fault') {
    inst.faults.push({ key: `${device.device_code}:STATUS`, severity: 'critical', status: 'Open', summary: 'Device status is fault in AIMS' });
  }
  for (const wo of workOrdersByDeviceId[device.id] ?? []) {
    if (wo.status === 'done' || wo.status === 'cancelled') continue;
    inst.faults.push({
      key: `AIMS-WO-${wo.id}`,
      severity: wo.priority === 'urgent' ? 'critical' : wo.priority === 'high' ? 'major' : 'minor',
      status: 'Open',
      summary: wo.title,
    });
  }
  for (const alarm of alarmsByDeviceId[device.id] ?? []) {
    inst.faults.push({ key: `AIMS-ALARM-${alarm.id}`, severity: 'major', status: 'Open', summary: alarm.message ?? alarm.title ?? 'Active alarm' });
  }
  return inst;
}

/** Layer 2: AIMS as source of truth. `fetchFn` is injected.
 *  `flavor` is 'python' (1.0.14, proven) or 'cpp' (2.0.0-c, preferred
 *  for the real product, pre-release). Both use the same /api/v1 paths;
 *  only the source label differs, so the dashboard and Rovo agent can
 *  state which backend answered. */
export function createAimsSource({ baseUrl, token, fetchFn, settings = {}, asOf = new Date(), flavor = 'python' } = {}) {
  const client = createAimsClient({ baseUrl, token, fetchFn, flavor });
  const sourceValue = flavor === 'cpp' ? 'aims-cpp' : 'aims-python';
  return {
    kind: sourceValue,
    flavor,
    client,
    async loadInstruments() {
      const warnings = [];
      const [devicesRes, dueRes, woRes, alarmsRes, partsRes, sopRes, recordsRes] = await Promise.all([
        client.listDevices(),
        client.listCalibrationDue(90),
        client.listWorkOrders({ status: 'open' }),
        client.listActiveAlarms(),
        client.listSpareParts(),
        client.listSop(),
        client.listMaintenanceRecords(),
      ]);
      if (!devicesRes.ok) {
        return { source: sourceValue, sourceLabel: SOURCE_LABELS[sourceValue], instruments: [], warnings, error: devicesRes.error };
      }
      for (const [name, res] of [['calibration due', dueRes], ['work orders', woRes], ['alarms', alarmsRes], ['spare parts', partsRes], ['SOP', sopRes], ['maintenance records', recordsRes]]) {
        if (!res.ok) warnings.push(`AIMS ${name} unavailable: ${res.error}`);
      }
      const groupBy = (rows, key) => {
        const m = {};
        for (const r of rows ?? []) { (m[r[key]] ??= []).push(r); }
        return m;
      };
      const dueByDeviceId = {};
      for (const d of dueRes.data ?? []) dueByDeviceId[d.device_id] = d;
      const instruments = (devicesRes.data ?? []).map((device) => mapAimsDeviceToInstrument(device, {
        dueByDeviceId,
        workOrdersByDeviceId: groupBy(woRes.data ?? [], 'device_id'),
        alarmsByDeviceId: groupBy(alarmsRes.data ?? [], 'device_id'),
        sparesByModelId: groupBy(partsRes.data ?? [], 'device_model_id'),
        sopByModelId: groupBy(sopRes.data ?? [], 'device_model_id'),
        recordsByDeviceId: groupBy(recordsRes.data ?? [], 'device_id'),
        intervalDays: settings.aimsCalibrationIntervalDays ?? 90,
        intervalOverrides: settings.aimsCalibrationIntervalByDevice ?? {},
        asOf,
      }));
      return { source: sourceValue, sourceLabel: SOURCE_LABELS[sourceValue], instruments, warnings };
    },
  };
}

/** AIMS Python 1.0.14 backend (FastAPI, port 8000) — proven, default. */
export function createAimsPythonSource(opts = {}) {
  return createAimsSource({ ...opts, flavor: 'python' });
}

/** AIMS C++ 2.0.0-c backend (Drogon, port 18080) — THE preferred backend
 *  for the real product (native C++, faster, more stable, best for
 *  plant-floor use). Pre-release: installer blocked, not yet verified
 *  on a real Windows machine — a packaging step still to do. Same
 *  /api/v1 paths as Python; only /health is verified identical.
 *  See AIMS-CONNECTOR.md. */
export function createAimsCppSource(opts = {}) {
  return createAimsSource({ ...opts, flavor: 'cpp' });
}
