// Tests for settings / validation / Jira<->AIMS mapping (pure logic).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SETTINGS, normalizeSettings, validateInstrument, normalizeInstrument,
  findMapping, upsertMapping, removeMapping, aimsStatusForJiraStatus,
} from '../src/store.js';

test('defaults are competition-safe: demo on, AIMS off, Python backend', () => {
  assert.equal(DEFAULT_SETTINGS.demoMode, true);
  assert.equal(DEFAULT_SETTINGS.aimsEnabled, false);
  assert.equal(DEFAULT_SETTINGS.aimsBackend, 'python');
  assert.equal(DEFAULT_SETTINGS.aimsBaseUrl, '');
});

test('normalizeSettings clamps the calibration interval and backend', () => {
  assert.equal(normalizeSettings({ aimsCalibrationIntervalDays: 0 }).aimsCalibrationIntervalDays, 90);
  assert.equal(normalizeSettings({ aimsCalibrationIntervalDays: 400 }).aimsCalibrationIntervalDays, 90);
  assert.equal(normalizeSettings({ aimsCalibrationIntervalDays: 180 }).aimsCalibrationIntervalDays, 180);
  assert.equal(normalizeSettings({ aimsBackend: 'cpp' }).aimsBackend, 'cpp');
  assert.equal(normalizeSettings({ aimsBackend: 'bogus' }).aimsBackend, 'python');
  assert.equal(normalizeSettings({ aimsBaseUrl: 'https://aims.example.com/' }).aimsBaseUrl, 'https://aims.example.com');
  assert.equal(normalizeSettings({ jiraProjectKey: 'analyzer' }).jiraProjectKey, 'ANALYZER');
});

test('validateInstrument accepts a good instrument and rejects bad ones', () => {
  const good = {
    id: 'GC-01', name: 'Process GC', lastCalibration: '2026-11-01',
    calibrationIntervalDays: 90, spares: 'ok', sopPresent: true, faults: [],
  };
  assert.deepEqual(validateInstrument(good), []);
  assert.ok(validateInstrument({ ...good, id: 'gc 01' }).length > 0);
  assert.ok(validateInstrument({ ...good, spares: 'plenty' }).length > 0);
  assert.ok(validateInstrument({ ...good, lastCalibration: 'Nov 1' }).length > 0);
  assert.ok(validateInstrument({ ...good, faults: [{ key: 'F1', severity: 'huge', status: 'Open' }] }).length > 0);
  assert.deepEqual(validateInstrument({ ...good, nextCalibrationDue: '2027-01-30', lastCalibration: undefined }), []);
});

test('normalizeInstrument uppercases the ID and defaults spares to low', () => {
  const n = normalizeInstrument({ id: 'gc-01', name: 'x', spares: 'weird' });
  assert.equal(n.id, 'GC-01');
  assert.equal(n.spares, 'low');
});

test('mapping upsert / find / remove round-trips', () => {
  let maps = [];
  maps = upsertMapping(maps, { jiraIssueKey: 'ANALYZER-1', aimsWorkOrderId: 42, aimsDeviceId: 7, instrumentId: 'GC-01' });
  assert.equal(findMapping(maps, { jiraIssueKey: 'ANALYZER-1' }).aimsWorkOrderId, 42);
  assert.equal(findMapping(maps, { aimsWorkOrderId: 42 }).jiraIssueKey, 'ANALYZER-1');
  maps = upsertMapping(maps, { jiraIssueKey: 'ANALYZER-1', aimsWorkOrderId: 43, aimsDeviceId: 7, instrumentId: 'GC-01' });
  assert.equal(maps.length, 1);
  assert.equal(maps[0].aimsWorkOrderId, 43);
  maps = removeMapping(maps, 'ANALYZER-1');
  assert.equal(maps.length, 0);
  assert.equal(findMapping(maps, { jiraIssueKey: 'ANALYZER-1' }), null);
});

test('Jira status maps to the AIMS work-order vocabulary', () => {
  assert.equal(aimsStatusForJiraStatus('Done'), 'done');
  assert.equal(aimsStatusForJiraStatus('In Progress'), 'in_progress');
  assert.equal(aimsStatusForJiraStatus('To Do'), 'open');
  assert.equal(aimsStatusForJiraStatus('Cancelled'), 'cancelled');
});
