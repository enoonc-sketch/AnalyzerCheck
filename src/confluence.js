// AnalyzerCheck — Confluence publish helper (v2 API).
// Pattern verified in ShipCheck (live 2026-11-16): the v1 content API
// is gone (410), so pages are created through POST /wiki/api/v2/pages,
// which needs the NUMERIC space id — looked up first via
// GET /wiki/api/v2/spaces?keys=<key>. `request` is injected (in Forge:
// api.asApp().requestConfluence wrapped with route``), so this module
// is unit-tested without Forge. It never throws: failures come back as
// { ok: false, error }.

function fail(step, message, status) {
  return { ok: false, error: { step, status: status ?? null, message } };
}

export async function lookupSpaceId(request, spaceKey) {
  const res = await request(`/wiki/api/v2/spaces?keys=${encodeURIComponent(spaceKey)}`, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) return fail('space-lookup', `space lookup failed: ${res.status}`, res.status);
  const data = await res.json();
  const id = data?.results?.[0]?.id;
  if (!id) return fail('space-lookup', `space not found: ${spaceKey}`, 404);
  return { ok: true, spaceId: String(id) };
}

/** Publish the fleet readiness report as a Confluence page (storage format HTML). */
export async function publishFleetReportPage(request, { spaceKey, title, html }) {
  try {
    if (!spaceKey) return fail('input', 'no Confluence space key configured');
    const space = await lookupSpaceId(request, spaceKey);
    if (!space.ok) return space;
    const res = await request('/wiki/api/v2/pages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        spaceId: space.spaceId,
        status: 'current',
        title,
        body: { representation: 'storage', value: html },
      }),
    });
    if (!res.ok) return fail('create-page', `Confluence returned ${res.status}`, res.status);
    const page = await res.json();
    return { ok: true, pageId: page.id, url: page._links?.webui ?? `/wiki/spaces/${spaceKey}/pages/${page.id}` };
  } catch (e) {
    return fail('request', String(e?.message ?? e));
  }
}

/** Fleet report as simple storage-format HTML (no scripts, no external refs). */
export function fleetReportHtml(fleet, { sourceLabel, generatedAt }) {
  const rows = fleet.instruments.map((i) => (
    `<tr><td>${escapeHtml(i.id)}</td><td>${escapeHtml(i.name)}</td><td>${i.score}</td>` +
    `<td>${i.verdict}</td><td>${i.daysToCalibration} day(s)</td><td>${escapeHtml(i.reasons.join(' '))}</td></tr>`
  )).join('');
  return `<h1>AnalyzerCheck — Fleet Readiness Report</h1>` +
    `<p>Generated ${escapeHtml(generatedAt)} — Source: ${escapeHtml(sourceLabel)}</p>` +
    `<p><strong>Fleet score: ${fleet.score}/100 — ${fleet.verdict}</strong></p>` +
    `<p>Ready ${fleet.counts.ready} / Caution ${fleet.counts.caution} / Not ready ${fleet.counts.notReady} ` +
    `of ${fleet.counts.total} instruments. Calibration overdue: ${fleet.counts.overdueCalibration}. ` +
    `Critical faults: ${fleet.counts.criticalFaults}.</p>` +
    `<table><tr><th>ID</th><th>Instrument</th><th>Score</th><th>Verdict</th><th>Calibration in</th><th>Reasons</th></tr>${rows}</table>`;
}

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}
