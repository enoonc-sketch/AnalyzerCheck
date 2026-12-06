// Tests for manifest.yml — structural guardrails. `forge lint` on T's
// Windows PC is the final authority; this file only guards the rules
// that were verified against the official Forge docs on 2026-12-06.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const m = readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8');
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
// Comment lines name the wrong values — strip them so assertions see live content.
const stripped = m.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');

test('function declarations live UNDER modules:', () => {
  assert.match(m, /^  function:\n/m);
  assert.ok(m.indexOf('  function:') > m.indexOf('modules:'));
  assert.doesNotMatch(m, /^function:/m);
});

test('manifest has storage:app scope (required for the Storage API)', () => {
  assert.match(m, /storage:app/);
});

test('app id is a placeholder, NOT ShipCheck\u2019s id', () => {
  assert.doesNotMatch(m, /9ea5bfd4-251e-4c99-91d7-6771f7501799/);
  assert.match(m, /00000000-0000-0000-0000-000000000000/);
});

test('no Forge LLM, no external fetch hosts, no localhost in live config', () => {
  assert.ok(!/llm/i.test(stripped));
  assert.doesNotMatch(stripped, /external:/);
  // localhost appears only in the header comment explaining why it is
  // NEVER allowlisted — never as a live host, URL or default.
  assert.doesNotMatch(stripped, /localhost|127\.0\.0\.1/);
  assert.match(m, /No localhost is ever listed/);
});

test('Rovo agent + 5 actions + MCP are present, with actionVerbs', () => {
  assert.match(m, /rovo:agent:/);
  assert.match(m, /rovo:mcp:/);
  for (const key of ['list-due-calibration', 'check-instrument', 'list-overdue', 'list-open-work-orders', 'create-work-order']) {
    assert.ok(stripped.includes(`- key: ${key}`), key);
  }
  assert.match(m, /actionVerb: GET/);
  assert.match(m, /actionVerb: CREATE/);
  // The CREATE action is the only one that may create anything.
  assert.equal((stripped.match(/actionVerb: CREATE/g) ?? []).length, 1);
});

test('all three Jira modules and the Custom UI resource are present', () => {
  assert.match(m, /jira:projectPage:/);
  assert.match(m, /jira:issuePanel:/);
  assert.match(m, /jira:adminPage:/);
  assert.match(m, /path: static\/ui\/build/);
});

test('runtime is nodejs22.x (same proven runtime as ShipCheck)', () => {
  assert.match(m, /name: nodejs22\.x/);
});

test('package.json has no extra runtime dependencies beyond Forge', () => {
  assert.deepEqual(Object.keys(pkg.dependencies).sort(), ['@forge/api', '@forge/bridge', '@forge/resolver']);
  assert.equal(pkg.version, '1.0.0');
});

test('UI build output exists (npm run build:ui was run)', () => {
  assert.ok(existsSync(new URL('../static/ui/build/index.html', import.meta.url)));
});
