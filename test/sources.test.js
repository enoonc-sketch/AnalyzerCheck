// Tests for the InstrumentSource implementations (mock fetch — no live AIMS).
// The mock records every URL so the tests prove both backends call the
// SAME /api/v1 paths; only the source label differs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createForgeDemoSource, createAimsSource, createAimsPythonSource, createAimsCppSource,
  mapAimsDeviceToInstrument, SOURCE_LABELS,
} from '../src/sources.js';
import { buildDemoInstruments } from '../src/demo-seed.js';

const AS_OF = new Date('2026-12-06T00:00:00Z');

function mockFetch(routes) {
  const calls = [];
  const fetchFn = async (url, init) => {
    calls.push({ url, method: init?.method ?? 'GET' });
    const path = url.replace(/^https?:\/\/[^/]+/, '');
    const route = routes[path] ?? routes[Object.keys(routes).find((k) => path.startsWith(k))];
    if (!route) return { ok: false, status: 404, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => route };
  };
  return { fetchFn, calls };
}

const aimsRoutes = {
  '/api/v1/devices?limit=100': [
    { id: 1, device_code: 'GC-01', name: 'Process GC', model_id: 10, location: 'Unit 1', status: 'online', health_score: 90, installed_at: '2025-01-01' },
    { id: 2, device_code: 'IR-02', name: 'IR Analyzer', model_id: 11, location: 'Unit 1', status: 'fault', health_score: 40, installed_at: '2025-01-01' },
  ],
  '/api/v1/calibration/due?days=90': [
    { device_id: 1, device_code: 'GC-01', device_name: 'Process GC', next_due: '2026-12-01', days_left: -5, overdue: true },
  ],
  '/api/v1/maintenance/work-orders?status=open': [
    { id: 7, device_id: 1, title: 'Replace sample valve', order_type: 'repair', priority: 'urgent', status: 'open' },
  ],
  '/api/v1/alarms?status=active': [],
  '/api/v1/maintenance/spare-parts': [
    { id: 1, part_code: 'VALVE-1', name: 'Sample valve', device_model_id: 10, stock_qty: 0 },
    { id: 2, part_code: 'CELL-1', name: 'IR cell', device_model_id: 11, stock_qty: 5 },
  ],
  '/api/v1/maintenance/sop': [{ id: 1, device_model_id: 10, sop_type: 'Calibration', title: 'GC cal SOP', content: 'x', version: '1.0' }],
  '/api/v1/maintenance/records': [
    { id: 1, device_id: 1, performed_at: '2026-11-01T00:00:00Z', action_taken: 'PM', outcome: 'fixed' },
  ],
};

test('ForgeDemoSource returns the demo fleet with the demo label', async () => {
  const src = createForgeDemoSource({ demoMode: true, asOf: AS_OF });
  const res = await src.loadInstruments();
  assert.equal(res.source, 'demo');
  assert.equal(res.sourceLabel, SOURCE_LABELS.demo);
  assert.equal(res.instruments.length, 8);
});

test('ForgeDemoSource prefers stored instruments over the demo fleet', async () => {
  const stored = buildDemoInstruments(AS_OF).slice(0, 2);
  const res = await createForgeDemoSource({ storedInstruments: stored, asOf: AS_OF }).loadInstruments();
  assert.equal(res.instruments.length, 2);
});

test('AimsPythonSource maps devices + due + work orders + spares + SOP', async () => {
  const { fetchFn, calls } = mockFetch(aimsRoutes);
  const src = createAimsPythonSource({ baseUrl: 'https://aims.example.com', token: 't', fetchFn, settings: {}, asOf: AS_OF });
  const res = await src.loadInstruments();
  assert.equal(res.source, 'aims-python');
  assert.equal(res.sourceLabel, SOURCE_LABELS['aims-python']);
  assert.equal(res.instruments.length, 2);
  const gc = res.instruments.find((i) => i.id === 'GC-01');
  assert.equal(gc.nextCalibrationDue, '2026-12-01'); // from AIMS due list
  assert.equal(gc.spares, 'missing'); // VALVE-1 stock 0 for model 10
  assert.equal(gc.sopPresent, true);
  assert.ok(gc.faults.some((f) => f.key === 'AIMS-WO-7' && f.severity === 'critical')); // urgent WO
  assert.equal(gc.lastMaintenance, '2026-11-01'); // latest record
  const ir = res.instruments.find((i) => i.id === 'IR-02');
  assert.ok(ir.faults.some((f) => f.severity === 'critical')); // device status fault
  assert.equal(ir.nextCalibrationDue, '2027-03-07'); // not in due list -> 91 days out
  assert.equal(ir.spares, 'ok');
  assert.ok(calls.some((c) => c.url.includes('/api/v1/devices')));
  assert.ok(calls.some((c) => c.url.includes('/api/v1/calibration/due?days=90')));
});

test('AimsCppSource calls the SAME paths, only the label differs', async () => {
  const { fetchFn, calls } = mockFetch(aimsRoutes);
  const res = await createAimsCppSource({ baseUrl: 'https://aims.example.com', token: 't', fetchFn, settings: {}, asOf: AS_OF }).loadInstruments();
  assert.equal(res.source, 'aims-cpp');
  assert.equal(res.sourceLabel, SOURCE_LABELS['aims-cpp']);
  assert.equal(res.instruments.length, 2);
  const urls = calls.map((c) => c.url);
  assert.ok(urls.every((u) => u.startsWith('https://aims.example.com/api/v1/')));
});

test('AIMS device failure returns an explicit error, never silent demo data', async () => {
  const { fetchFn } = mockFetch({}); // every route 404
  const res = await createAimsSource({ baseUrl: 'https://aims.example.com', token: 't', fetchFn, settings: {}, asOf: AS_OF }).loadInstruments();
  assert.equal(res.instruments.length, 0);
  assert.match(res.error, /AIMS GET \/devices\?limit=100 returned 404/);
});

test('mapAimsDeviceToInstrument: no records and no install date is maintenance-unknown', () => {
  const inst = mapAimsDeviceToInstrument(
    { id: 9, device_code: 'GC-09', name: 'GC', model_id: null, location: '', status: 'online' },
    { asOf: AS_OF },
  );
  assert.equal(inst.maintenanceUnknown, true);
  assert.equal(inst.spares, 'low'); // no spare-part rows for the model
  assert.equal(inst.sopPresent, false);
});
