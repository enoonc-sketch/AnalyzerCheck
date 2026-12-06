// AnalyzerCheck — settings, instrument validation, Jira <-> AIMS mapping.
// PURE logic (no Forge calls): the Forge backend (src/index.js) passes
// storage in; unit tests pass plain objects. All secrets (the AIMS Bearer
// token) live in Forge's encrypted secret store, never in these settings
// and never in the repo — see src/index.js loadAimsSecret().
//
// Two layers (mandatory distinction, see README.md):
//   Layer 1 — Forge-native / judge mode (default): instruments + work
//     orders live in Jira issues + Forge storage demo data. No AIMS.
//   Layer 2 — AIMS-connected mode (optional, admin opt-in): AIMS 1.0.14
//     is the source of truth for devices / calibration / work orders.
//     It only works when AIMS is reachable from the internet over HTTPS;
//     AIMS 1.0.14 as shipped is a Windows offline install on localhost,
//     which Forge Cloud cannot reach — see AIMS-CONNECTOR.md.

export const SETTINGS_STORAGE_KEY = 'analyzercheck-settings';
export const INSTRUMENTS_STORAGE_KEY = 'analyzercheck-instruments';
export const MAPPINGS_STORAGE_KEY = 'analyzercheck-jira-aims-map';
export const AIMS_SECRET_KEY = 'analyzercheck-aims-token';

export const DEFAULT_SETTINGS = {
  demoMode: true, // Layer 1: show the built-in 8-instrument demo fleet
  aimsEnabled: false, // Layer 2: off by default; admin turns it on
  aimsBackend: 'python', // 'python' (1.0.14, proven fallback) or 'cpp' (2.0.0-c, THE preferred real backend). Default is Python only because it is the one with a working installer today; switch to C++ once its installer is fixed.
  aimsBaseUrl: '', // e.g. https://aims.example.com — NEVER localhost in production use
  aimsCalibrationIntervalDays: 90, // AIMS reports next_due, not an interval (see AIMS-CONNECTOR.md)
  jiraProjectKey: '', // Jira project that takes the orders, e.g. ANALYZER
  confluenceSpaceKey: '', // optional: where the fleet report is published
};

export function normalizeSettings(raw) {
  const s = { ...DEFAULT_SETTINGS, ...(raw ?? {}) };
  s.demoMode = s.demoMode !== false;
  s.aimsEnabled = s.aimsEnabled === true;
  s.aimsBackend = s.aimsBackend === 'cpp' ? 'cpp' : 'python';
  s.aimsBaseUrl = String(s.aimsBaseUrl ?? '').trim().replace(/\/+$/, '');
  const interval = Number(s.aimsCalibrationIntervalDays);
  s.aimsCalibrationIntervalDays = Number.isInteger(interval) && interval > 0 && interval <= 365 ? interval : 90;
  s.jiraProjectKey = String(s.jiraProjectKey ?? '').trim().toUpperCase();
  s.confluenceSpaceKey = String(s.confluenceSpaceKey ?? '').trim().toUpperCase();
  return s;
}

/** Validate one instrument; returns an array of error strings (empty = valid). */
export function validateInstrument(inst) {
  const errors = [];
  if (!inst || typeof inst !== 'object') return ['instrument must be an object'];
  if (!inst.id || !/^[A-Z0-9-]{2,20}$/.test(String(inst.id))) errors.push('id must be 2-20 chars, A-Z 0-9 and hyphen (e.g. GC-01)');
  if (!inst.name) errors.push('name is required');
  if (!inst.lastCalibration && !inst.nextCalibrationDue) errors.push('lastCalibration or nextCalibrationDue is required');
  if (inst.lastCalibration && !/^\d{4}-\d{2}-\d{2}$/.test(inst.lastCalibration)) errors.push('lastCalibration must be YYYY-MM-DD');
  if (inst.calibrationIntervalDays !== undefined && !(Number.isInteger(inst.calibrationIntervalDays) && inst.calibrationIntervalDays > 0)) {
    errors.push('calibrationIntervalDays must be a positive integer');
  }
  if (!['ok', 'low', 'missing'].includes(inst.spares)) errors.push("spares must be 'ok', 'low' or 'missing'");
  for (const f of inst.faults ?? []) {
    if (!['critical', 'major', 'minor'].includes(f.severity)) errors.push(`fault ${f.key ?? '?'}: severity must be critical, major or minor`);
  }
  return errors;
}

export function normalizeInstrument(inst) {
  const out = { ...inst };
  out.id = String(inst.id ?? '').trim().toUpperCase();
  out.faults = (inst.faults ?? []).map((f) => ({ ...f }));
  out.spares = ['ok', 'low', 'missing'].includes(inst.spares) ? inst.spares : 'low';
  out.sopPresent = inst.sopPresent === true;
  return out;
}

// --- Jira <-> AIMS mapping -------------------------------------------
// One Jira issue <-> one AIMS work order. Stored as an array of:
//   { jiraIssueKey, aimsWorkOrderId, aimsDeviceId, instrumentId, createdAt }
export function findMapping(mappings, { jiraIssueKey, aimsWorkOrderId } = {}) {
  const list = mappings ?? [];
  if (jiraIssueKey) return list.find((m) => m.jiraIssueKey === jiraIssueKey) ?? null;
  if (aimsWorkOrderId !== undefined) return list.find((m) => m.aimsWorkOrderId === aimsWorkOrderId) ?? null;
  return null;
}

export function upsertMapping(mappings, entry) {
  const list = [...(mappings ?? [])];
  const i = list.findIndex((m) => m.jiraIssueKey === entry.jiraIssueKey);
  if (i >= 0) list[i] = { ...list[i], ...entry };
  else list.push({ createdAt: new Date().toISOString(), ...entry });
  return list;
}

export function removeMapping(mappings, jiraIssueKey) {
  return (mappings ?? []).filter((m) => m.jiraIssueKey !== jiraIssueKey);
}

/** Map a Jira issue status to the AIMS work-order status vocabulary. */
export function aimsStatusForJiraStatus(jiraStatus) {
  const s = String(jiraStatus ?? '').toLowerCase();
  if (['done', 'closed', 'resolved'].includes(s)) return 'done';
  if (['in progress', 'in_progress', 'inprogress'].includes(s)) return 'in_progress';
  if (['cancelled', 'canceled'].includes(s)) return 'cancelled';
  return 'open';
}

/** Map an AIMS work-order status to the Jira-side wording the UI shows. */
export function jiraStatusLabelForAimsStatus(aimsStatus) {
  return { open: 'To Do', in_progress: 'In Progress', done: 'Done', cancelled: 'Cancelled' }[aimsStatus] ?? aimsStatus;
}
