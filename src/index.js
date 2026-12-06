// AnalyzerCheck — Forge backend entry point.
// Thin glue between Forge resolvers / Rovo actions and the pure core
// (scoring.js, demo-seed.js, store.js, sources.js, rovo.js,
// confluence.js), which is unit-tested locally without any Atlassian
// account. Requires at deploy time (NOT for local tests):
//   @forge/api, @forge/resolver
//
// Resolver construction: use `makeResolver` (named export), NOT
// `new Resolver()` — under ESM the default import of @forge/resolver
// is the module namespace, and `new Resolver()` throws at load time
// (same failure ShipCheck hit live 2026-11-16).
//
// LAYERS (mandatory distinction):
//   Layer 1 — competition / judge mode (default): Forge-native. Data
//     comes from Forge storage + the built-in demo fleet + Jira issues.
//     Works on a free site, no external server. This is the version the
//     Devpost submission describes and judges verify.
//   Layer 2 — AIMS-connected mode (optional, admin opt-in): AIMS is the
//     source of truth, in either of two backends (admin picks one):
//       C++ 2.0.0-c (Drogon, port 18080) — THE preferred backend for the
//         real product (native, faster, more stable, best for plant-floor
//         use). Pre-release: installer blocked, not yet verified on a
//         real Windows machine — a packaging step still to do.
//       Python 1.0.14 (FastAPI, port 8000) — proven fallback / backup.
//     Only works when AIMS is reachable over HTTPS; AIMS as shipped is a
//     Windows offline install on localhost, which Forge Cloud cannot
//     reach. See AIMS-CONNECTOR.md.
//     Any AIMS failure returns an explicit error — never silent fallback.
//
// Secrets: the AIMS Bearer token lives in Forge's encrypted secret
// store (storage.setSecret/getSecret), never in settings, never in the
// repo. The admin page never shows it back after saving.

import { makeResolver } from '@forge/resolver';
import api, { route, storage } from '@forge/api';
import { scoreFleet, scoreInstrument, explainInstrument } from './scoring.js';
import { buildDemoInstruments } from './demo-seed.js';
import {
  SETTINGS_STORAGE_KEY, INSTRUMENTS_STORAGE_KEY, MAPPINGS_STORAGE_KEY, AIMS_SECRET_KEY,
  DEFAULT_SETTINGS, normalizeSettings, validateInstrument, normalizeInstrument,
  findMapping, upsertMapping, aimsStatusForJiraStatus,
} from './store.js';
import { createForgeDemoSource, createAimsSource, SOURCE_LABELS } from './sources.js';
import { listDueCalibration as rovoListDue, checkInstrument as rovoCheckInstrument, listOverdue as rovoListOverdue, listOpenWorkOrders as rovoListOpen, buildWorkOrderDraft } from './rovo.js';
import { publishFleetReportPage, fleetReportHtml } from './confluence.js';

async function loadSettings() {
  return normalizeSettings(await storage.get(SETTINGS_STORAGE_KEY));
}

async function loadStoredInstruments() {
  return (await storage.get(INSTRUMENTS_STORAGE_KEY)) ?? null;
}

async function loadMappings() {
  return (await storage.get(MAPPINGS_STORAGE_KEY)) ?? [];
}

async function getAimsToken() {
  try {
    return (await storage.getSecret(AIMS_SECRET_KEY)) ?? '';
  } catch {
    return '';
  }
}

/**
 * Load instruments through the InstrumentSource interface.
 * Returns { source, sourceLabel, instruments, warnings, error? }.
 * In demo mode the instruments are enriched with live Jira issues:
 * any open issue in the configured project whose summary/description
 * mentions an instrument ID (e.g. GC-01) becomes an open fault on it.
 * That is the read side of "Jira takes the orders".
 */
async function loadSourceInstruments(settings, { forceDemo = false } = {}) {
  const stored = await loadStoredInstruments();
  if (!forceDemo && settings.aimsEnabled && settings.aimsBaseUrl) {
    const token = await getAimsToken();
    const flavor = settings.aimsBackend === 'cpp' ? 'cpp' : 'python';
    const sourceValue = flavor === 'cpp' ? 'aims-cpp' : 'aims-python';
    if (!token) {
      return { source: sourceValue, sourceLabel: SOURCE_LABELS[sourceValue], instruments: [], warnings: [], error: 'AIMS is enabled but no API token is saved. Save a token in AnalyzerCheck Settings, or turn AIMS off to use demo data.' };
    }
    const source = createAimsSource({ baseUrl: settings.aimsBaseUrl, token, fetchFn: api.fetch, settings, flavor });
    const result = await source.loadInstruments();
    if (result.error) return result;
    return result;
  }
  const source = createForgeDemoSource({ storedInstruments: stored, demoMode: settings.demoMode });
  const result = await source.loadInstruments();
  if (settings.jiraProjectKey) {
    try {
      await enrichWithJiraIssues(result.instruments, settings.jiraProjectKey);
    } catch (e) {
      result.warnings.push(`Jira issues could not be read: ${String(e?.message ?? e)}`);
    }
  }
  return result;
}

async function enrichWithJiraIssues(instruments, projectKey) {
  const jql = `project = ${projectKey} AND status != Done ORDER BY priority DESC`;
  const res = await api.asApp().requestJira(route`/rest/api/3/search/jql?jql=${encodeURIComponent(jql)}&fields=summary,description,status,priority&maxResults=100`, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`Jira search returned ${res.status}`);
  const data = await res.json();
  for (const issue of data.issues ?? []) {
    const text = `${issue.fields?.summary ?? ''} ${adfToText(issue.fields?.description)}`.toUpperCase();
    const priority = issue.fields?.priority?.name ?? 'Medium';
    for (const inst of instruments) {
      if (!text.includes(inst.id.toUpperCase())) continue;
      const key = issue.key;
      if ((inst.faults ?? []).some((f) => f.key === key)) continue;
      inst.faults = [...(inst.faults ?? []), {
        key,
        severity: ['Blocker', 'Highest'].includes(priority) ? 'critical' : priority === 'High' ? 'major' : 'minor',
        status: 'Open',
        summary: issue.fields?.summary ?? key,
      }];
    }
  }
}

function adfToText(adf) {
  if (!adf) return '';
  if (typeof adf === 'string') return adf;
  let out = '';
  const walk = (node) => {
    if (!node) return;
    if (node.type === 'text') out += node.text ?? '';
    if (Array.isArray(node.content)) node.content.forEach(walk);
  };
  walk(adf);
  return out;
}

const JIRA_PRIORITY = { critical: 'Highest', major: 'High', minor: 'Medium' };

/**
 * Create a work order: a Jira issue FIRST (Jira takes the order), then
 * the matching AIMS work order when AIMS mode is on and the instrument
 * has an AIMS device id. Never silent: callers must pass confirm: true
 * (dashboard button click counts as the confirmation; the Rovo agent
 * must ask the user first — see the agent prompt in manifest.yml).
 */
async function createWorkOrderInternal({ instrumentId, title, orderType = 'repair', priority = 'medium', confirm = false }) {
  const settings = await loadSettings();
  const { instruments } = await loadSourceInstruments(settings);
  const draft = buildWorkOrderDraft({ instrumentId, instruments, title, orderType, priority, confirm });
  if (!draft.ok) return draft;
  if (!settings.jiraProjectKey) {
    return { ok: false, error: 'No Jira project configured. Set the order project in AnalyzerCheck Settings first.' };
  }
  const d = draft.draft;
  const jiraRes = await api.asApp().requestJira(route`/rest/api/3/issue`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      fields: {
        project: { key: settings.jiraProjectKey },
        summary: d.title,
        issuetype: { name: 'Task' },
        priority: { name: JIRA_PRIORITY[priority] ?? 'Medium' },
        description: {
          type: 'doc', version: 1,
          content: [{ type: 'paragraph', content: [{ type: 'text', text: `AnalyzerCheck work order for instrument ${d.instrumentId} (${d.instrumentName}). Type: ${d.orderType}. Created from the AnalyzerCheck dashboard / Rovo agent.` }] }],
        },
      },
    }),
  });
  if (!jiraRes.ok) return { ok: false, error: `Jira issue creation returned ${jiraRes.status}` };
  const jiraIssue = await jiraRes.json();
  const result = { ok: true, jiraIssueKey: jiraIssue.key, aimsWorkOrderId: null, warnings: [] };

  // AIMS mirror (Layer 2 only, best-effort: Jira is the order front-end).
  if (settings.aimsEnabled && settings.aimsBaseUrl && d.aimsDeviceId) {
    const token = await getAimsToken();
    if (!token) {
      result.warnings.push('AIMS work order not created: no AIMS token saved.');
    } else {
      const source = createAimsSource({ baseUrl: settings.aimsBaseUrl, token, fetchFn: api.fetch, settings, flavor: settings.aimsBackend === 'cpp' ? 'cpp' : 'python' });
      const aimsRes = await source.client.createWorkOrder({
        device_id: d.aimsDeviceId, title: d.title, order_type: d.orderType, priority: d.priority, status: 'open',
      });
      if (aimsRes.ok) {
        result.aimsWorkOrderId = aimsRes.data.id;
        const mappings = await loadMappings();
        await storage.set(MAPPINGS_STORAGE_KEY, upsertMapping(mappings, {
          jiraIssueKey: jiraIssue.key, aimsWorkOrderId: aimsRes.data.id, aimsDeviceId: d.aimsDeviceId, instrumentId: d.instrumentId,
        }));
      } else {
        result.warnings.push(`AIMS work order not created: ${aimsRes.error}. The Jira issue above is the order of record.`);
      }
    }
  }
  return result;
}

/**
 * Sync one Jira issue's status back to AIMS (flow c/d): Jira Done ->
 * POST /complete; other status changes -> PATCH status. No mapping or
 * no AIMS mode = nothing to sync, reported plainly (not an error).
 */
async function syncIssueStatusInternal(issueKey) {
  const settings = await loadSettings();
  const mappings = await loadMappings();
  const mapping = findMapping(mappings, { jiraIssueKey: issueKey });
  if (!mapping || mapping.aimsWorkOrderId === undefined || mapping.aimsWorkOrderId === null) {
    return { ok: true, synced: false, reason: 'No AIMS work order is mapped to this Jira issue.' };
  }
  if (!settings.aimsEnabled || !settings.aimsBaseUrl) {
    return { ok: true, synced: false, reason: 'AIMS mode is off.' };
  }
  const token = await getAimsToken();
  if (!token) return { ok: false, synced: false, error: 'No AIMS token saved.' };
  const issueRes = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}?fields=status`, {
    headers: { Accept: 'application/json' },
  });
  if (!issueRes.ok) return { ok: false, synced: false, error: `Jira issue read returned ${issueRes.status}` };
  const issue = await issueRes.json();
  const jiraStatus = issue.fields?.status?.name ?? '';
  const aimsStatus = aimsStatusForJiraStatus(jiraStatus);
  const source = createAimsSource({ baseUrl: settings.aimsBaseUrl, token, fetchFn: api.fetch, settings, flavor: settings.aimsBackend === 'cpp' ? 'cpp' : 'python' });
  if (aimsStatus === 'done') {
    const res = await source.client.completeWorkOrder(mapping.aimsWorkOrderId, {
      action_taken: `Completed via Jira issue ${issueKey}.`, outcome: 'fixed',
    });
    return res.ok
      ? { ok: true, synced: true, action: 'complete', aimsWorkOrderId: mapping.aimsWorkOrderId }
      : { ok: false, synced: false, error: res.error };
  }
  const res = await source.client.updateWorkOrder(mapping.aimsWorkOrderId, { status: aimsStatus });
  return res.ok
    ? { ok: true, synced: true, action: 'patch-status', aimsStatus, aimsWorkOrderId: mapping.aimsWorkOrderId }
    : { ok: false, synced: false, error: res.error };
}

export const handler = makeResolver({
  getFleet: async ({ payload }) => {
    const settings = await loadSettings();
    const loaded = await loadSourceInstruments(settings, { forceDemo: payload?.forceDemo === true });
    if (loaded.error) return { ...loaded, fleet: scoreFleet([]) };
    const fleet = scoreFleet(loaded.instruments);
    return { ...loaded, fleet, demo: loaded.source === 'demo', settings: { demoMode: settings.demoMode, aimsEnabled: settings.aimsEnabled, jiraProjectKey: settings.jiraProjectKey } };
  },

  getInstrument: async ({ payload }) => {
    const settings = await loadSettings();
    const loaded = await loadSourceInstruments(settings);
    const inst = (loaded.instruments ?? []).find((i) => i.id === String(payload?.instrumentId ?? '').trim().toUpperCase());
    if (!inst) return { found: false, source: loaded.source, sourceLabel: loaded.sourceLabel };
    return { found: true, source: loaded.source, sourceLabel: loaded.sourceLabel, instrument: inst, scored: scoreInstrument(inst), explanation: explainInstrument(scoreInstrument(inst)) };
  },

  getSettings: async () => {
    const settings = await loadSettings();
    const token = await getAimsToken();
    const stored = await loadStoredInstruments();
    return { ...settings, aimsTokenSaved: Boolean(token), storedInstrumentCount: stored?.length ?? 0 };
  },

  saveSettings: async ({ payload }) => {
    const settings = normalizeSettings(payload);
    await storage.set(SETTINGS_STORAGE_KEY, settings);
    return { ok: true, settings };
  },

  saveAimsToken: async ({ payload }) => {
    if (!payload?.token) return { ok: false, error: 'No token provided.' };
    await storage.setSecret(AIMS_SECRET_KEY, String(payload.token));
    return { ok: true, aimsTokenSaved: true };
  },

  removeAimsToken: async () => {
    try { await storage.deleteSecret(AIMS_SECRET_KEY); } catch { /* already gone */ }
    return { ok: true, aimsTokenSaved: false };
  },

  testAimsConnection: async () => {
    const settings = await loadSettings();
    if (!settings.aimsBaseUrl) return { ok: false, error: 'No AIMS base URL configured.' };
    const token = await getAimsToken();
    if (!token) return { ok: false, error: 'No AIMS token saved.' };
    const flavor = settings.aimsBackend === 'cpp' ? 'cpp' : 'python';
    const source = createAimsSource({ baseUrl: settings.aimsBaseUrl, token, fetchFn: api.fetch, settings, flavor });
    const health = await source.client.health();
    if (!health.ok) return { ok: false, error: `AIMS /health failed: ${health.error}` };
    if (health.data?.status !== 'ok') return { ok: false, error: `AIMS /health did not return status ok: ${JSON.stringify(health.data)}` };
    const res = await source.client.ping();
    return res.ok
      ? { ok: true, flavor, message: `AIMS reachable (${flavor === 'cpp' ? 'C++ 2.0.0-c' : 'Python 1.0.14'}, /health status ok, version ${health.data.version ?? 'unknown'}). Note: AIMS on localhost cannot be reached from Forge Cloud — see AIMS-CONNECTOR.md.` }
      : { ok: false, error: res.error };
  },

  saveInstrument: async ({ payload }) => {
    const inst = normalizeInstrument(payload?.instrument ?? {});
    const errors = validateInstrument(inst);
    if (errors.length > 0) return { ok: false, errors };
    const stored = (await loadStoredInstruments()) ?? buildDemoInstruments();
    const i = stored.findIndex((x) => x.id === inst.id);
    if (i >= 0) stored[i] = inst; else stored.push(inst);
    await storage.set(INSTRUMENTS_STORAGE_KEY, stored);
    return { ok: true, instrument: inst };
  },

  deleteInstrument: async ({ payload }) => {
    const id = String(payload?.instrumentId ?? '').trim().toUpperCase();
    const stored = (await loadStoredInstruments()) ?? buildDemoInstruments();
    await storage.set(INSTRUMENTS_STORAGE_KEY, stored.filter((x) => x.id !== id));
    return { ok: true, deleted: id };
  },

  resetDemo: async () => {
    await storage.delete(INSTRUMENTS_STORAGE_KEY);
    await storage.delete(MAPPINGS_STORAGE_KEY);
    return { ok: true, instruments: buildDemoInstruments() };
  },

  getIssueContext: async ({ payload }) => {
    const issueKey = String(payload?.issueKey ?? '').trim().toUpperCase();
    if (!issueKey) return { found: false, error: 'No issue key provided.' };
    const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}?fields=summary,description,status,priority`, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return { found: false, error: `Jira issue ${issueKey} returned ${res.status}` };
    const issue = await res.json();
    const text = `${issue.fields?.summary ?? ''} ${adfToText(issue.fields?.description)}`.toUpperCase();
    const settings = await loadSettings();
    const loaded = await loadSourceInstruments(settings);
    const inst = (loaded.instruments ?? []).find((i) => text.includes(i.id.toUpperCase()));
    const mappings = await loadMappings();
    const mapping = findMapping(mappings, { jiraIssueKey: issueKey });
    if (!inst) {
      return { found: true, issueKey, status: issue.fields?.status?.name, instrument: null, blocks: false, mapping: mapping ?? null, message: 'This issue does not mention any registered instrument, so it blocks nothing.' };
    }
    const scored = scoreInstrument(inst);
    const blocks = scored.hardBlocked || scored.verdict === 'NOT READY';
    return {
      found: true, issueKey, status: issue.fields?.status?.name,
      instrument: inst, scored, explanation: explainInstrument(scored),
      blocks, mapping: mapping ?? null,
      message: blocks
        ? `${inst.id} is ${scored.verdict} — this issue is on an instrument that is not ready.`
        : `${inst.id} is ${scored.verdict} — this issue does not by itself make it not ready.`,
    };
  },

  syncIssueStatus: async ({ payload }) => syncIssueStatusInternal(String(payload?.issueKey ?? '').trim().toUpperCase()),

  createWorkOrder: async ({ payload }) => createWorkOrderInternal(payload ?? {}),

  publishFleetReport: async ({ payload }) => {
    const settings = await loadSettings();
    const spaceKey = String(payload?.spaceKey ?? settings.confluenceSpaceKey ?? '').trim().toUpperCase();
    if (!spaceKey) return { ok: false, error: 'No Confluence space key configured.' };
    if (settings.confluenceSpaceKey && spaceKey !== settings.confluenceSpaceKey) {
      return { ok: false, error: `Space "${spaceKey}" does not match the configured docs space "${settings.confluenceSpaceKey}".` };
    }
    const loaded = await loadSourceInstruments(settings);
    if (loaded.error) return { ok: false, error: loaded.error };
    const fleet = scoreFleet(loaded.instruments);
    const html = fleetReportHtml(fleet, { sourceLabel: loaded.sourceLabel, generatedAt: new Date().toISOString().slice(0, 10) });
    const request = (path, init) => api.asApp().requestConfluence(route`${path}`, init);
    return publishFleetReportPage(request, {
      spaceKey,
      title: `AnalyzerCheck Fleet Readiness — ${new Date().toISOString().slice(0, 10)}`,
      html,
    });
  },
});

// --- Rovo action handlers -------------------------------------------
// Each receives the action inputs as `payload` (Forge Rovo convention).
// They share the same InstrumentSource loading as the dashboard, and
// every answer states which source was used.

async function loadForRovo() {
  const settings = await loadSettings();
  const loaded = await loadSourceInstruments(settings);
  return { settings, loaded };
}

export async function listDueCalibration(payload) {
  const { loaded } = await loadForRovo();
  if (loaded.error) return { ok: false, error: loaded.error, source: loaded.source };
  return { ok: true, source: loaded.source, sourceLabel: loaded.sourceLabel, ...rovoListDue(loaded.instruments, payload?.days, new Date()) };
}

export async function checkInstrumentAction(payload) {
  const { loaded } = await loadForRovo();
  if (loaded.error) return { ok: false, error: loaded.error, source: loaded.source };
  return { ok: true, source: loaded.source, sourceLabel: loaded.sourceLabel, ...rovoCheckInstrument(loaded.instruments, payload?.instrumentId, new Date()) };
}

export async function listOverdueAction(payload) {
  const { loaded } = await loadForRovo();
  if (loaded.error) return { ok: false, error: loaded.error, source: loaded.source };
  const out = { ok: true, source: loaded.source, sourceLabel: loaded.sourceLabel, ...rovoListOverdue(loaded.instruments, new Date()) };
  if (payload?.includeCaution === true) {
    const fleet = scoreFleet(loaded.instruments, new Date());
    out.instruments = fleet.instruments.filter((i) => i.verdict !== 'READY');
    out.count = out.instruments.length;
  }
  return out;
}

export async function listOpenWorkOrdersAction(payload) {
  const { loaded } = await loadForRovo();
  if (loaded.error) return { ok: false, error: loaded.error, source: loaded.source };
  return { ok: true, source: loaded.source, sourceLabel: loaded.sourceLabel, ...rovoListOpen(loaded.instruments, new Date(), payload?.severity ?? '') };
}

export async function createWorkOrderAction(payload) {
  // Confirmation gate lives here too: without confirm: true the agent
  // gets a draft + a question, never a created issue.
  if (payload?.confirm !== true) {
    const { loaded } = await loadForRovo();
    if (loaded.error) return { ok: false, error: loaded.error, source: loaded.source };
    return { ok: false, source: loaded.source, sourceLabel: loaded.sourceLabel, ...buildWorkOrderDraft({ instrumentId: payload?.instrumentId, instruments: loaded.instruments, title: payload?.title, orderType: payload?.orderType, priority: payload?.priority, confirm: false }) };
  }
  const result = await createWorkOrderInternal(payload ?? {});
  return { ...result, source: 'jira', sourceLabel: 'Jira issue created first; AIMS mirrored when connected' };
}
