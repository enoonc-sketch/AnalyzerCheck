// Tests for the Confluence publish helper (injected request — no Forge).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lookupSpaceId, publishFleetReportPage, fleetReportHtml } from '../src/confluence.js';
import { scoreFleet } from '../src/scoring.js';
import { buildDemoInstruments } from '../src/demo-seed.js';

const AS_OF = new Date('2026-12-06T00:00:00Z');

function mockRequest(handlers) {
  return async (path, init) => {
    const h = handlers[path] ?? handlers[Object.keys(handlers).find((k) => path.startsWith(k))];
    if (!h) return { ok: false, status: 404, json: async () => ({}) };
    return h(path, init);
  };
}

test('lookupSpaceId resolves the numeric space id', async () => {
  const req = mockRequest({
    '/wiki/api/v2/spaces': async () => ({ ok: true, json: async () => ({ results: [{ id: '123', key: 'TEAM' }] }) }),
  });
  const res = await lookupSpaceId(req, 'TEAM');
  assert.deepEqual(res, { ok: true, spaceId: '123' });
});

test('lookupSpaceId reports a missing space instead of throwing', async () => {
  const req = mockRequest({
    '/wiki/api/v2/spaces': async () => ({ ok: true, json: async () => ({ results: [] }) }),
  });
  const res = await lookupSpaceId(req, 'NOPE');
  assert.equal(res.ok, false);
  assert.match(res.error.message, /space not found: NOPE/);
});

test('publishFleetReportPage posts the page and returns its URL', async () => {
  const calls = [];
  const req = mockRequest({
    '/wiki/api/v2/spaces': async () => ({ ok: true, json: async () => ({ results: [{ id: '123' }] }) }),
    '/wiki/api/v2/pages': async (path, init) => {
      calls.push(JSON.parse(init.body));
      return { ok: true, json: async () => ({ id: '456', _links: { webui: '/wiki/spaces/TEAM/pages/456' } }) };
    },
  });
  const res = await publishFleetReportPage(req, { spaceKey: 'TEAM', title: 'Report', html: '<p>hi</p>' });
  assert.equal(res.ok, true);
  assert.equal(res.pageId, '456');
  assert.equal(calls[0].spaceId, '123');
  assert.equal(calls[0].body.representation, 'storage');
});

test('publishFleetReportPage refuses without a space key', async () => {
  const res = await publishFleetReportPage(mockRequest({}), { spaceKey: '', title: 'x', html: 'x' });
  assert.equal(res.ok, false);
  assert.equal(res.error.step, 'input');
});

test('fleetReportHtml contains the fleet score and every instrument', () => {
  const fleet = scoreFleet(buildDemoInstruments(AS_OF), AS_OF);
  const html = fleetReportHtml(fleet, { sourceLabel: 'Demo / Jira only', generatedAt: '2026-12-06' });
  assert.match(html, /Fleet score: 78\/100 — NOT READY/);
  for (const id of ['GC-01', 'IR-02', 'MOIST-08']) assert.ok(html.includes(id), id);
  assert.ok(!html.includes('<script'), 'report HTML must not contain scripts');
});
