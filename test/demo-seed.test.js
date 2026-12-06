// Tests for the demo fleet seed (pure logic).
// The demo is built from day-offsets so it never goes stale: the same
// mix must appear no matter when the test (or the judge) runs it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildDemoInstruments, demoDefinitions } from '../src/demo-seed.js';
import { scoreFleet } from '../src/scoring.js';

const AS_OF = new Date('2026-12-06T00:00:00Z');

test('demo fleet has 8 instruments with unique IDs', () => {
  const fleet = buildDemoInstruments(AS_OF);
  assert.equal(fleet.length, 8);
  assert.equal(new Set(fleet.map((i) => i.id)).size, 8);
  assert.deepEqual(fleet.map((i) => i.id), ['GC-01', 'IR-02', 'GC-03', 'O2-04', 'H2S-05', 'TOC-06', 'NOX-07', 'MOIST-08']);
});

test('demo fleet is all English, no Chinese anywhere', () => {
  const text = JSON.stringify(buildDemoInstruments(AS_OF));
  assert.ok(!/[\u4e00-\u9fff]/.test(text), 'demo data must be English only');
});

test('demo mix is fixed: 2 overdue calibration, 1 due soon, 4 healthy', () => {
  const fleet = scoreFleet(buildDemoInstruments(AS_OF), AS_OF);
  assert.equal(fleet.counts.overdueCalibration, 2); // GC-01, IR-02
  assert.equal(fleet.counts.dueSoonCalibration, 1); // GC-03 (6d); O2-04 is 60d out
  assert.equal(fleet.counts.notReady, 2);
  assert.equal(fleet.counts.ready, 4);
  assert.equal(fleet.counts.caution, 2);
  assert.equal(fleet.counts.criticalFaults, 1); // AC-101 on GC-01
  assert.equal(fleet.score, 78); // (15+60+70+82+100+100+95+100)/8
  assert.equal(fleet.verdict, 'NOT READY');
});

test('demo worst-first order puts GC-01 at the bottom of the fleet', () => {
  const fleet = scoreFleet(buildDemoInstruments(AS_OF), AS_OF);
  assert.equal(fleet.instruments[0].id, 'GC-01');
  assert.ok(fleet.instruments[0].score < 60);
  assert.equal(fleet.instruments.at(-1).id, 'MOIST-08');
  assert.equal(fleet.instruments.at(-1).score, 100);
});

test('demo seed is reproducible a year later (offsets, not fixed dates)', () => {
  const later = scoreFleet(buildDemoInstruments(new Date('2027-06-01T00:00:00Z')), new Date('2027-06-01T00:00:00Z'));
  assert.equal(later.counts.overdueCalibration, 2);
  assert.equal(later.counts.notReady, 2);
  assert.equal(later.verdict, 'NOT READY');
});

test('demo definitions expose the raw offsets for the admin page', () => {
  const defs = demoDefinitions();
  assert.equal(defs.length, 8);
  assert.equal(defs[0].lastCalibrationDaysAgo, 95);
  assert.equal(defs[0].calibrationIntervalDays, 90);
});
