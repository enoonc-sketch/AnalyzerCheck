// AnalyzerCheck — Rovo agent action logic (PURE, no Forge calls).
// The Forge backend (src/index.js) loads instruments through the
// InstrumentSource interface and hands them here; these functions only
// compute answers. That is why the same actions work in both modes:
// demo/Jira mode reads Forge storage, AIMS mode reads AIMS first — the
// agent always states which source answered.
//
// Actions (5, matching the manifest):
//   list-due-calibration  GET  instruments due for calibration in N days
//   check-instrument       GET  one instrument by ID, with its score
//   list-overdue           GET  calibration-overdue instruments
//   list-open-work-orders  GET  open faults / work orders, worst first
//   create-work-order      CREATE  build (not send) a work-order draft —
//     the Forge handler creates the Jira issue + AIMS work order ONLY
//     when the caller passes confirm: true. The agent prompt requires
//     it to ask the user for confirmation first and to pass
//     confirm: true only after the user says yes. Nothing is ever
//     created silently.

import { scoreFleet, scoreInstrument, explainInstrument, calibrationDueDate } from './scoring.js';

export function listDueCalibration(instruments, days = 30, asOf = new Date()) {
  const n = Number.isInteger(days) && days >= 0 ? days : 30;
  const fleet = scoreFleet(instruments, asOf);
  const due = fleet.instruments
    .filter((i) => i.daysToCalibration <= n)
    .map((i) => ({ id: i.id, name: i.name, score: i.score, verdict: i.verdict, daysToCalibration: i.daysToCalibration, dueDate: calibrationDueDate(instruments.find((x) => x.id === i.id)) }));
  return { days: n, count: due.length, instruments: due };
}

export function checkInstrument(instruments, instrumentId, asOf = new Date()) {
  const inst = (instruments ?? []).find((i) => i.id === String(instrumentId ?? '').trim().toUpperCase());
  if (!inst) return { found: false, instrumentId, error: `No instrument with ID "${instrumentId}".` };
  const scored = scoreInstrument(inst, asOf);
  return { found: true, ...scored, explanation: explainInstrument(scored) };
}

export function listOverdue(instruments, asOf = new Date()) {
  const fleet = scoreFleet(instruments, asOf);
  const overdue = fleet.instruments.filter((i) => i.daysToCalibration < 0 || i.hardBlocked);
  return {
    count: overdue.length,
    fleetScore: fleet.score,
    fleetVerdict: fleet.verdict,
    instruments: overdue.map((i) => ({ id: i.id, name: i.name, score: i.score, verdict: i.verdict, daysToCalibration: i.daysToCalibration, reasons: i.reasons })),
  };
}

export function listOpenWorkOrders(instruments, asOf = new Date(), severity = '') {
  const fleet = scoreFleet(instruments, asOf);
  const items = [];
  for (const inst of instruments ?? []) {
    for (const f of (inst.faults ?? []).filter((x) => x.status !== 'Done' && x.status !== 'Closed' && x.status !== 'Resolved')) {
      if (severity && f.severity !== severity) continue;
      items.push({ instrumentId: inst.id, instrumentName: inst.name, key: f.key, severity: f.severity, summary: f.summary });
    }
  }
  const rank = { critical: 0, major: 1, minor: 2 };
  items.sort((a, b) => rank[a.severity] - rank[b.severity]);
  return { count: items.length, fleetScore: fleet.score, fleetVerdict: fleet.verdict, workOrders: items };
}

/**
 * Build a work-order draft. Pure: returns the draft and whether the
 * caller confirmed. The Forge handler performs the actual create.
 */
export function buildWorkOrderDraft({ instrumentId, instruments, title, orderType = 'repair', priority = 'medium', confirm = false }) {
  const inst = (instruments ?? []).find((i) => i.id === String(instrumentId ?? '').trim().toUpperCase());
  if (!inst) return { ok: false, error: `No instrument with ID "${instrumentId}".` };
  if (confirm !== true) {
    return {
      ok: false, needsConfirmation: true,
      draft: {
        instrumentId: inst.id, instrumentName: inst.name,
        title: title ?? `Maintenance: ${inst.id} ${inst.name}`,
        orderType, priority,
      },
      message: `Please confirm: create a ${orderType} work order for ${inst.id} (${inst.name}) titled "${title ?? `Maintenance: ${inst.id} ${inst.name}`}"? Reply yes to create it.`,
    };
  }
  return {
    ok: true,
    draft: {
      instrumentId: inst.id, instrumentName: inst.name, aimsDeviceId: inst.aimsDeviceId ?? null,
      title: title ?? `Maintenance: ${inst.id} ${inst.name}`,
      orderType, priority,
    },
  };
}
