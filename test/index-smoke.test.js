// Smoke test for the Forge backend entry point (src/index.js).
// It imports @forge/api / @forge/resolver but never calls them, so it
// runs locally. This catches the class of bug where a Rovo action
// handler name collides with an imported helper (2026-12-06: the
// handlers listDueCalibration / checkInstrument / listOverdue /
// listOpenWorkOrders shadowed the rovo.js imports and node --check
// failed) and where a manifest handler name has no matching export.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as backend from '../src/index.js';

test('index.js loads and exports the resolver plus all 5 Rovo handlers', () => {
  assert.equal(typeof backend.handler, 'function');
  for (const name of ['listDueCalibration', 'checkInstrumentAction', 'listOverdueAction', 'listOpenWorkOrdersAction', 'createWorkOrderAction']) {
    assert.equal(typeof backend[name], 'function', name);
  }
});

test('every function handler named in manifest.yml exists in index.js', () => {
  const m = readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8');
  const handlers = [...m.matchAll(/handler: index\.(\w+)/g)].map((x) => x[1]);
  assert.deepEqual([...handlers].sort(), ['checkInstrumentAction', 'createWorkOrderAction', 'handler', 'listDueCalibration', 'listOpenWorkOrdersAction', 'listOverdueAction'].sort());
  for (const h of handlers) assert.equal(typeof backend[h], 'function', h);
});

test('every action function named in manifest.yml exists in index.js', () => {
  const m = readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8');
  const fns = [...m.matchAll(/function: (\w+)/g)].map((x) => x[1]);
  const known = { main: 'handler', rovoDue: 'listDueCalibration', rovoCheck: 'checkInstrumentAction', rovoOverdue: 'listOverdueAction', rovoWorkOrders: 'listOpenWorkOrdersAction', rovoCreate: 'createWorkOrderAction' };
  for (const f of fns) assert.equal(typeof backend[known[f]], 'function', f);
});
