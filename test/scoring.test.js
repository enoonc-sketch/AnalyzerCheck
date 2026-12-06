// Tests for the AnalyzerCheck scoring engine (pure logic, no Forge calls).
// Run: npm test   (node --test test/*.test.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  WEIGHTS, scoreInstrument, scoreFleet, verdictFor, daysBetween,
  calibrationDueDate, maintenanceDueDate, openFaults,
} from '../src/scoring.js';

const AS_OF = new Date('2026-12-06T00:00:00Z');

const base = (over = {}) => ({
  id: 'GC-01',
  name: 'Process Gas Chromatograph',
  type: 'Gas Chromatograph',
  site: 'Ethylene Plant — Unit 1',
  lastCalibration: '2026-11-01', // +90d -> 2027-01-30, 55 days out
  calibrationIntervalDays: 90,
  lastMaintenance: '2026-11-01', // +180d -> 2027-04-30
  maintenanceIntervalDays: 180,
  spares: 'ok',
  sopPresent: true,
  faults: [],
  ...over,
});

test('weights sum to 100', () => {
  assert.equal(Object.values(WEIGHTS).reduce((a, b) => a + b, 0), 100);
  assert.deepEqual(WEIGHTS, { calibration: 40, maintenance: 25, sparesDocs: 20, faults: 15 });
});

test('all-green instrument scores 100 READY', () => {
  const r = scoreInstrument(base(), AS_OF);
  assert.equal(r.score, 100);
  assert.equal(r.verdict, 'READY');
  assert.deepEqual(r.breakdown, { calibration: 40, maintenance: 25, sparesDocs: 20, faults: 15 });
  assert.equal(r.hardBlocked, false);
  assert.deepEqual(r.reasons, []);
});

test('calibration due date math', () => {
  assert.equal(calibrationDueDate(base()), '2027-01-30');
  assert.equal(maintenanceDueDate(base()), '2027-04-30');
  assert.equal(daysBetween('2026-12-06', '2027-01-30'), 55);
});

test('calibration overdue scores 0 on that slice and forces NOT READY', () => {
  const r = scoreInstrument(base({ lastCalibration: '2026-08-01' }), AS_OF); // due 2026-10-30, -37d
  assert.equal(r.breakdown.calibration, 0);
  assert.equal(r.daysToCalibration, -37);
  assert.equal(r.score, 60); // 0 + 25 + 20 + 15 — score alone would be CAUTION
  assert.equal(r.verdict, 'NOT READY'); // hard rule overrides the score
  assert.equal(r.hardBlocked, true);
  assert.match(r.reasons.join(' '), /overdue by 37/);
});

test('calibration due within 7 days scores 20', () => {
  const r = scoreInstrument(base({ lastCalibration: '2026-09-10' }), AS_OF); // due 2026-12-09, 3d
  assert.equal(r.daysToCalibration, 3);
  assert.equal(r.breakdown.calibration, 20);
  assert.equal(r.score, 80);
  assert.equal(r.verdict, 'CAUTION');
});

test('calibration due in 8-30 days scores 30', () => {
  const r = scoreInstrument(base({ lastCalibration: '2026-09-20' }), AS_OF); // due 2026-12-19, 13d
  assert.equal(r.breakdown.calibration, 30);
  assert.equal(r.score, 90);
  assert.equal(r.verdict, 'READY'); // boundary: 90 is READY
});

test('exactly 90 is READY, 89 would be CAUTION (boundary)', () => {
  assert.equal(verdictFor(90, false), 'READY');
  assert.equal(verdictFor(89, false), 'CAUTION');
  assert.equal(verdictFor(60, false), 'CAUTION');
  assert.equal(verdictFor(59, false), 'NOT READY');
  assert.equal(verdictFor(100, true), 'NOT READY');
});

test('exactly 60 is CAUTION', () => {
  // cal 30 (due in 13d) + maint 0 (overdue) + sparesDocs 15 (low spares + SOP) + faults 15
  const r = scoreInstrument(base({
    lastCalibration: '2026-09-20',
    lastMaintenance: '2026-01-01', // +180d -> 2026-06-30, overdue
    spares: 'low',
  }), AS_OF);
  assert.equal(r.score, 60);
  assert.equal(r.verdict, 'CAUTION');
});

test('maintenance overdue scores 0; due within 14 days scores 12', () => {
  const overdue = scoreInstrument(base({ lastMaintenance: '2026-01-01' }), AS_OF);
  assert.equal(overdue.breakdown.maintenance, 0);
  const soon = scoreInstrument(base({ lastMaintenance: '2026-06-20' }), AS_OF); // due 2026-12-17, 11d
  assert.equal(soon.daysToMaintenance, 11);
  assert.equal(soon.breakdown.maintenance, 12);
});

test('maintenance unknown (AIMS, no record) scores 12, never invented', () => {
  const r = scoreInstrument(base({ maintenanceUnknown: true }), AS_OF);
  assert.equal(r.breakdown.maintenance, 12);
  assert.match(r.reasons.join(' '), /No maintenance record/);
});

test('spares and SOP split 10 + 10', () => {
  assert.equal(scoreInstrument(base({ spares: 'missing', sopPresent: false }), AS_OF).breakdown.sparesDocs, 0);
  assert.equal(scoreInstrument(base({ spares: 'low', sopPresent: true }), AS_OF).breakdown.sparesDocs, 15);
  assert.equal(scoreInstrument(base({ spares: 'ok', sopPresent: false }), AS_OF).breakdown.sparesDocs, 10);
});

test('critical fault zeroes the faults slice and forces NOT READY', () => {
  const r = scoreInstrument(base({ faults: [{ key: 'AC-101', severity: 'critical', status: 'Open', summary: 'x' }] }), AS_OF);
  assert.equal(r.breakdown.faults, 0);
  assert.equal(r.score, 85);
  assert.equal(r.verdict, 'NOT READY');
  assert.equal(r.hardBlocked, true);
});

test('major fault deducts 10, minor deducts 5; done faults do not count', () => {
  assert.equal(scoreInstrument(base({ faults: [{ key: 'F1', severity: 'major', status: 'Open', summary: 'x' }] }), AS_OF).breakdown.faults, 5);
  assert.equal(scoreInstrument(base({ faults: [{ key: 'F1', severity: 'minor', status: 'Open', summary: 'x' }] }), AS_OF).breakdown.faults, 10);
  assert.equal(scoreInstrument(base({ faults: [{ key: 'F1', severity: 'critical', status: 'Done', summary: 'x' }] }), AS_OF).breakdown.faults, 15);
  assert.equal(openFaults(base({ faults: [{ key: 'F1', severity: 'critical', status: 'Done', summary: 'x' }] })).length, 0);
});

test('nextCalibrationDue override wins over lastCalibration + interval', () => {
  const r = scoreInstrument(base({ nextCalibrationDue: '2026-12-20' }), AS_OF);
  assert.equal(r.daysToCalibration, 14);
  assert.equal(r.breakdown.calibration, 30);
});

test('fleet score is the mean; any hard block makes the fleet NOT READY', () => {
  const fleet = scoreFleet([base(), base({ id: 'IR-02', lastCalibration: '2026-08-01' })], AS_OF);
  assert.equal(fleet.score, 80); // (100 + 60) / 2
  assert.equal(fleet.verdict, 'NOT READY');
  assert.equal(fleet.counts.total, 2);
  assert.equal(fleet.counts.overdueCalibration, 1);
  assert.equal(fleet.counts.notReady, 1);
  assert.equal(fleet.instruments[0].id, 'IR-02'); // worst first
});

test('all-ready fleet is READY; empty fleet is 0 NOT READY', () => {
  const fleet = scoreFleet([base(), base({ id: 'IR-02' })], AS_OF);
  assert.equal(fleet.score, 100);
  assert.equal(fleet.verdict, 'READY');
  const empty = scoreFleet([], AS_OF);
  assert.equal(empty.score, 0);
  assert.equal(empty.verdict, 'NOT READY');
  assert.equal(empty.counts.total, 0);
});
