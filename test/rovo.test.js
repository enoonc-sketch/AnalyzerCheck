// Tests for the Rovo agent action logic (pure, no Forge calls).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  listDueCalibration, checkInstrument, listOverdue, listOpenWorkOrders, buildWorkOrderDraft,
} from '../src/rovo.js';
import { buildDemoInstruments } from '../src/demo-seed.js';

const AS_OF = new Date('2026-12-06T00:00:00Z');
const fleet = () => buildDemoInstruments(AS_OF);

test('listDueCalibration returns overdue + due within N days, worst first', () => {
  const res = listDueCalibration(fleet(), 30, AS_OF);
  assert.deepEqual(res.instruments.map((i) => i.id), ['GC-01', 'IR-02', 'GC-03']);
  assert.equal(res.count, 3);
  const res7 = listDueCalibration(fleet(), 7, AS_OF);
  assert.deepEqual(res7.instruments.map((i) => i.id), ['GC-01', 'IR-02', 'GC-03']);
  const res0 = listDueCalibration(fleet(), 0, AS_OF);
  assert.deepEqual(res0.instruments.map((i) => i.id), ['GC-01', 'IR-02']);
});

test('checkInstrument finds by ID (case-insensitive) and explains', () => {
  const res = checkInstrument(fleet(), 'gc-01', AS_OF);
  assert.equal(res.found, true);
  assert.equal(res.score, 15);
  assert.equal(res.verdict, 'NOT READY');
  assert.match(res.explanation, /GC-01.*15\/100 NOT READY/);
  const missing = checkInstrument(fleet(), 'GC-99', AS_OF);
  assert.equal(missing.found, false);
  assert.match(missing.error, /GC-99/);
});

test('listOverdue lists hard-blocked instruments with fleet context', () => {
  const res = listOverdue(fleet(), AS_OF);
  assert.deepEqual(res.instruments.map((i) => i.id), ['GC-01', 'IR-02']);
  assert.equal(res.fleetScore, 78);
  assert.equal(res.fleetVerdict, 'NOT READY');
});

test('listOpenWorkOrders is critical-first and filters by severity', () => {
  const res = listOpenWorkOrders(fleet(), AS_OF);
  assert.equal(res.workOrders[0].severity, 'critical');
  assert.equal(res.workOrders[0].key, 'AC-101');
  assert.equal(res.count, 4); // AC-101 critical, AC-102/103/104 minor
  const majors = listOpenWorkOrders(fleet(), AS_OF, 'major');
  assert.equal(majors.count, 0);
  const minors = listOpenWorkOrders(fleet(), AS_OF, 'minor');
  assert.equal(minors.count, 3);
});

test('buildWorkOrderDraft refuses to create without confirmation', () => {
  const res = buildWorkOrderDraft({ instrumentId: 'GC-01', instruments: fleet(), confirm: false });
  assert.equal(res.ok, false);
  assert.equal(res.needsConfirmation, true);
  assert.match(res.message, /Please confirm/);
  assert.equal(res.draft.instrumentId, 'GC-01');
});

test('buildWorkOrderDraft with confirm returns the draft for the handler', () => {
  const res = buildWorkOrderDraft({ instrumentId: 'GC-01', instruments: fleet(), title: 'Calibrate GC-01', orderType: 'calibration', priority: 'high', confirm: true });
  assert.equal(res.ok, true);
  assert.equal(res.draft.title, 'Calibrate GC-01');
  assert.equal(res.draft.orderType, 'calibration');
  const missing = buildWorkOrderDraft({ instrumentId: 'GC-99', instruments: fleet(), confirm: true });
  assert.equal(missing.ok, false);
});
