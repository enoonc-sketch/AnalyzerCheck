// AnalyzerCheck Custom UI — Vite entry (static/ui/src/app.js).
// One static app serves three modules; view.getContext() picks the view:
//   jira.projectPage -> dashboard, jira.issuePanel -> issue view,
//   jira.adminPage   -> admin view. Without a bridge context (local
//   preview) it falls back to the dashboard.
// Every async flow has three states: loading, error (inline, with retry),
// empty (guidance, no dead end). All UI text is English only.
import { invoke, view } from '@forge/bridge';

const $ = (id) => document.getElementById(id);
const COLORS = { READY: '#34C759', CAUTION: '#FF9F0A', 'NOT READY': '#FF3B30' };

function show(el) { el.classList.remove('hidden'); }
function hide(el) { el.classList.add('hidden'); }

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function barRow(label, value, weight) {
  const pct = weight === 0 ? 0 : Math.round((value / weight) * 100);
  return `<div class="barRow${value === 0 ? ' zero' : ''}"><span>${escapeHtml(label)}</span>` +
    `<div class="bar"><div style="width:${pct}%"></div></div>` +
    `<span>${value} / ${weight}</span></div>`;
}

// ---------------------------------------------------------------- dashboard

async function loadFleet(forceDemo = false) {
  hide($('error')); hide($('scoreCard')); hide($('fleetCard')); hide($('dueCard'));
  hide($('sourceBanner'));
  show($('loading'));
  $('refresh').disabled = true;
  try {
    const res = await invoke('getFleet', { forceDemo });
    hide($('loading'));
    $('refresh').disabled = false;
    if (res.error) {
      $('errorMessage').textContent = res.error;
      show($('error'));
      return;
    }
    const fleet = res.fleet;
    show($('sourceBanner'));
    const badge = $('sourceBadge');
    if (String(res.source).startsWith('aims')) {
      badge.textContent = res.sourceLabel;
      badge.className = 'badge aims';
    } else {
      badge.textContent = 'Demo data';
      badge.className = 'badge demo';
    }
    $('sourceText').textContent = `${res.sourceLabel}. Fleet score is the mean of the instrument scores; the verdict is NOT READY if any instrument is hard-blocked (calibration overdue or open critical fault).`;
    const ring = $('ring');
    ring.textContent = fleet.score;
    ring.style.background = COLORS[fleet.verdict] || COLORS['NOT READY'];
    const verdict = $('verdict');
    verdict.textContent = `${fleet.score}/100 — ${fleet.verdict}`;
    verdict.className = `verdict ${fleet.verdict === 'NOT READY' ? 'NOTREADY' : fleet.verdict}`;
    $('counts').textContent = `${fleet.counts.ready} ready · ${fleet.counts.caution} caution · ${fleet.counts.notReady} not ready — ${fleet.counts.total} instruments. ` +
      `Calibration overdue: ${fleet.counts.overdueCalibration}. Critical faults: ${fleet.counts.criticalFaults}.`;
    const avg = fleet.instruments.length > 0 ? {
      calibration: Math.round(fleet.instruments.reduce((s, i) => s + i.breakdown.calibration, 0) / fleet.instruments.length),
      maintenance: Math.round(fleet.instruments.reduce((s, i) => s + i.breakdown.maintenance, 0) / fleet.instruments.length),
      sparesDocs: Math.round(fleet.instruments.reduce((s, i) => s + i.breakdown.sparesDocs, 0) / fleet.instruments.length),
      faults: Math.round(fleet.instruments.reduce((s, i) => s + i.breakdown.faults, 0) / fleet.instruments.length),
    } : { calibration: 0, maintenance: 0, sparesDocs: 0, faults: 0 };
    $('bars').innerHTML =
      barRow('Calibration', avg.calibration, 40) +
      barRow('Maintenance', avg.maintenance, 25) +
      barRow('Spares & docs', avg.sparesDocs, 20) +
      barRow('Open faults', avg.faults, 15);
    $('fleetWarnings').textContent = (res.warnings ?? []).join(' ');
    $('fleetRows').innerHTML = fleet.instruments.map((i) => (
      `<tr><td><b>${escapeHtml(i.id)}</b></td><td>${escapeHtml(i.name)}<br><span class="hint">${escapeHtml(i.site)}</span></td>` +
      `<td>${i.score}</td><td><span class="badge ${i.verdict === 'NOT READY' ? 'NOTREADY' : i.verdict}">${i.verdict}</span></td>` +
      `<td>${i.daysToCalibration < 0 ? `${-i.daysToCalibration}d overdue` : `${i.daysToCalibration}d`}</td>` +
      `<td>${escapeHtml(i.reasons.join(' ')) || '—'}</td></tr>`
    )).join('');
    const dueDays = Number($('dueDays').value) || 30;
    const due = fleet.instruments.filter((i) => i.daysToCalibration <= dueDays);
    $('dueList').innerHTML = due.length === 0
      ? '<li>No instrument is due for calibration in this window.</li>'
      : due.map((i) => `<li><b>${escapeHtml(i.id)}</b> — ${escapeHtml(i.name)}: calibration ${i.daysToCalibration < 0 ? `overdue by ${-i.daysToCalibration} day(s)` : `in ${i.daysToCalibration} day(s)`} (${i.score}/100 ${i.verdict})</li>`).join('');
    show($('scoreCard')); show($('fleetCard')); show($('dueCard'));
  } catch (e) {
    hide($('loading'));
    $('refresh').disabled = false;
    $('errorMessage').textContent = String(e?.message ?? e);
    show($('error'));
  }
}

async function publishReport() {
  $('publishStatus').textContent = 'Publishing…';
  try {
    const res = await invoke('publishFleetReport', {});
    $('publishStatus').textContent = res.ok ? `Published: ${res.url}` : `Failed: ${res.error?.message ?? res.error}`;
  } catch (e) {
    $('publishStatus').textContent = `Failed: ${String(e?.message ?? e)}`;
  }
}

async function createWorkOrder() {
  const instrumentId = $('woInstrument').value.trim();
  const title = $('woTitle').value.trim();
  if (!instrumentId) { $('woStatus').textContent = 'Enter an instrument ID first.'; return; }
  $('woStatus').textContent = 'Creating…';
  try {
    const res = await invoke('createWorkOrder', { instrumentId, title: title || undefined, confirm: true });
    if (res.ok) {
      $('woStatus').textContent = `Created ${res.jiraIssueKey}${res.aimsWorkOrderId ? ` (AIMS work order ${res.aimsWorkOrderId})` : ''}${(res.warnings ?? []).length ? ` — ${res.warnings.join(' ')}` : ''}`;
      loadFleet();
    } else if (res.needsConfirmation) {
      $('woStatus').textContent = res.message;
    } else {
      $('woStatus').textContent = `Failed: ${res.error}`;
    }
  } catch (e) {
    $('woStatus').textContent = `Failed: ${String(e?.message ?? e)}`;
  }
}

// ---------------------------------------------------------------- issue panel

async function loadIssue() {
  const issueKey = $('issueKey').value.trim();
  if (!issueKey) return;
  hide($('issueError')); hide($('issueCard'));
  show($('issueLoading'));
  try {
    const res = await invoke('getIssueContext', { issueKey });
    hide($('issueLoading'));
    if (!res.found) {
      $('issueErrorMessage').textContent = res.error ?? 'Issue not found.';
      show($('issueError'));
      return;
    }
    $('issueTitle').textContent = `${issueKey} — ${res.status ?? ''}`;
    const badge = $('issueBadge');
    if (!res.instrument) {
      badge.textContent = 'No instrument';
      badge.className = 'badge';
      $('issueMeta').textContent = '';
      $('issueMessage').textContent = res.message;
      $('issueReasons').textContent = '';
    } else {
      const s = res.scored;
      badge.textContent = `${res.instrument.id} — ${s.score}/100 ${s.verdict}`;
      badge.className = `badge ${s.verdict === 'NOT READY' ? 'NOTREADY' : s.verdict}`;
      $('issueMeta').textContent = `${res.instrument.name} · ${res.instrument.site}`;
      $('issueMessage').textContent = res.message;
      $('issueReasons').textContent = s.reasons.join(' ');
    }
    $('syncStatus').textContent = res.mapping ? `Mapped to AIMS work order ${res.mapping.aimsWorkOrderId}.` : 'No AIMS work order mapped to this issue.';
    show($('issueCard'));
  } catch (e) {
    hide($('issueLoading'));
    $('issueErrorMessage').textContent = String(e?.message ?? e);
    show($('issueError'));
  }
}

async function syncIssue() {
  const issueKey = $('issueKey').value.trim();
  if (!issueKey) return;
  $('syncStatus').textContent = 'Syncing…';
  try {
    const res = await invoke('syncIssueStatus', { issueKey });
    $('syncStatus').textContent = res.ok
      ? (res.synced ? `Synced to AIMS (${res.action}).` : `Nothing to sync: ${res.reason}`)
      : `Sync failed: ${res.error}`;
  } catch (e) {
    $('syncStatus').textContent = `Sync failed: ${String(e?.message ?? e)}`;
  }
}

// ---------------------------------------------------------------- admin page

let lastSettings = null;

async function loadSettings() {
  try {
    const s = await invoke('getSettings', {});
    lastSettings = s;
    $('demoMode').checked = s.demoMode === true;
    $('jiraProjectKey').value = s.jiraProjectKey ?? '';
    $('confluenceSpaceKey').value = s.confluenceSpaceKey ?? '';
    $('aimsInterval').value = s.aimsCalibrationIntervalDays ?? 90;
    $('aimsEnabled').checked = s.aimsEnabled === true;
    $('aimsBackend').value = s.aimsBackend === 'cpp' ? 'cpp' : 'python';
    $('aimsBaseUrl').value = s.aimsBaseUrl ?? '';
    $('aimsTokenHint').textContent = s.aimsTokenSaved
      ? 'A token is saved (never shown back). Leave blank to keep it.'
      : 'No token saved yet.';
    $('instList').textContent = s.storedInstrumentCount
      ? `${s.storedInstrumentCount} instrument(s) stored. The dashboard lists them; empty the list with "Reset to demo fleet".`
      : 'No instruments stored — the dashboard shows the built-in demo fleet.';
  } catch (e) {
    $('settingsStatus').textContent = `Failed to load settings: ${String(e?.message ?? e)}`;
  }
}

function settingsPayload() {
  return {
    demoMode: $('demoMode').checked,
    jiraProjectKey: $('jiraProjectKey').value.trim(),
    confluenceSpaceKey: $('confluenceSpaceKey').value.trim(),
    aimsCalibrationIntervalDays: Number($('aimsInterval').value) || 90,
    aimsEnabled: $('aimsEnabled').checked,
    aimsBackend: $('aimsBackend').value,
    aimsBaseUrl: $('aimsBaseUrl').value.trim(),
  };
}

async function saveSettings() {
  $('settingsStatus').textContent = 'Saving…';
  try {
    await invoke('saveSettings', settingsPayload());
    $('settingsStatus').textContent = 'Saved.';
  } catch (e) {
    $('settingsStatus').textContent = `Failed: ${String(e?.message ?? e)}`;
  }
}

async function saveAimsToken() {
  const token = $('aimsToken').value.trim();
  if (!token) { $('aimsStatus').textContent = 'Paste a token first (or leave blank to keep the saved one).'; return; }
  try {
    await invoke('saveAimsToken', { token });
    $('aimsToken').value = '';
    $('aimsStatus').textContent = 'Token saved.';
    loadSettings();
  } catch (e) {
    $('aimsStatus').textContent = `Failed: ${String(e?.message ?? e)}`;
  }
}

async function removeAimsToken() {
  try {
    await invoke('removeAimsToken', {});
    $('aimsStatus').textContent = 'Token removed.';
    loadSettings();
  } catch (e) {
    $('aimsStatus').textContent = `Failed: ${String(e?.message ?? e)}`;
  }
}

async function testAims() {
  $('aimsStatus').textContent = 'Testing…';
  try {
    await invoke('saveSettings', settingsPayload());
    const res = await invoke('testAimsConnection', {});
    $('aimsStatus').textContent = res.ok ? res.message : `Failed: ${res.error}`;
  } catch (e) {
    $('aimsStatus').textContent = `Failed: ${String(e?.message ?? e)}`;
  }
}

async function saveInstrument() {
  const inst = {
    id: $('instId').value.trim(),
    name: $('instName').value.trim(),
    type: $('instType').value.trim() || 'Analyzer',
    site: $('instSite').value.trim(),
    lastCalibration: $('instLastCal').value,
    calibrationIntervalDays: Number($('instInterval').value) || 90,
    lastMaintenance: $('instLastMaint').value || $('instLastCal').value,
    maintenanceIntervalDays: 180,
    spares: $('instSpares').value,
    sopPresent: $('instSop').checked,
    faults: [],
  };
  $('instStatus').textContent = 'Saving…';
  try {
    const res = await invoke('saveInstrument', { instrument: inst });
    $('instStatus').textContent = res.ok ? `Saved ${inst.id}.` : `Failed: ${(res.errors ?? []).join(' ')}`;
    if (res.ok) loadSettings();
  } catch (e) {
    $('instStatus').textContent = `Failed: ${String(e?.message ?? e)}`;
  }
}

async function resetDemo() {
  try {
    await invoke('resetDemo', {});
    $('instStatus').textContent = 'Reset to the demo fleet.';
    loadSettings();
  } catch (e) {
    $('instStatus').textContent = `Failed: ${String(e?.message ?? e)}`;
  }
}

// ---------------------------------------------------------------- routing

async function getModuleKey() {
  try {
    const ctx = await view.getContext();
    const key = ctx.moduleKey || ctx.extension?.moduleKey || '';
    const type = ctx.extension?.type || '';
    if (key === 'analyzercheck-issue-panel' || type === 'jira:issuePanel') return 'issue';
    if (key === 'analyzercheck-admin-page' || type === 'jira:adminPage') return 'admin';
    if (ctx.extension?.issue?.key) {
      $('issueKey').value = ctx.extension.issue.key;
      return 'issue';
    }
    return 'dashboard';
  } catch (e) {
    return 'dashboard'; // no bridge context (local preview) -> dashboard
  }
}

async function init() {
  const moduleKey = await getModuleKey();
  hide($('dashboardView')); hide($('issueView')); hide($('adminView'));
  if (moduleKey === 'issue') {
    show($('issueView'));
    $('checkIssue').addEventListener('click', loadIssue);
    $('issueRetry').addEventListener('click', loadIssue);
    $('syncIssue').addEventListener('click', syncIssue);
    if ($('issueKey').value.trim()) loadIssue();
  } else if (moduleKey === 'admin') {
    show($('adminView'));
    $('saveSettings').addEventListener('click', saveSettings);
    $('saveAimsToken').addEventListener('click', saveAimsToken);
    $('removeAimsToken').addEventListener('click', removeAimsToken);
    $('testAims').addEventListener('click', testAims);
    $('saveInstrument').addEventListener('click', saveInstrument);
    $('resetDemo').addEventListener('click', resetDemo);
    loadSettings();
  } else {
    show($('dashboardView'));
    $('refresh').addEventListener('click', () => loadFleet());
    $('retry').addEventListener('click', () => loadFleet());
    $('useDemo').addEventListener('click', () => loadFleet(true));
    $('publishReport').addEventListener('click', publishReport);
    $('createWo').addEventListener('click', createWorkOrder);
    loadFleet();
  }
}

init();
