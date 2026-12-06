# AnalyzerCheck — Instrument Calibration & Maintenance Readiness

**Codegeist 2026 entry — Apps for Specialized Industries.**
Target bonuses: **Best Agents (Rovo)** and **Best Atlassian MCP**.
Deadline: **2026-12-22 12:00 PT (2026-12-23 04:00 CST)**.

AnalyzerCheck answers one question for the people who keep a
petrochemical plant running: **which analytical instruments are ready,
and which one will stop the plant?** It scores a fleet of online
analytical instruments (gas chromatographs, infrared analyzers, oxygen,
H2S, TOC, NOx and moisture analyzers) from calibration currency,
preventive maintenance, spare parts, SOP documents and open faults —
and turns the worst ones into Jira work orders.

> **All UI text is English only. The score is deterministic and
> rule-based — no AI, no Forge LLM (free quota is 0, it bills), $0.**

## What it does

- **Fleet dashboard** (Jira project page): fleet score 0–100, average
  breakdown bars, and every instrument listed worst-first with its
  score, verdict and reasons. Demo fleet: **78/100 NOT READY**
  (GC-01 calibration overdue + critical fault, IR-02 calibration overdue).
- **Scoring** (transparent, in `src/scoring.js`):
  calibration **40**, maintenance **25**, spares & docs **20**,
  open faults **15**. Hard rule: **calibration overdue OR an open
  critical fault = NOT READY, whatever the score.** ≥90 READY,
  ≥60 CAUTION, else NOT READY.
- **Per-issue panel**: open a Jira issue and see whether it blocks its
  instrument, with a button to sync the issue status back to AIMS.
- **Work orders — Jira takes the orders**: from the dashboard or the
  Rovo agent, create a Jira issue for an instrument. In AIMS mode the
  matching AIMS work order is created too, and the Jira ↔ AIMS mapping
  (issue key ↔ work-order id ↔ device id) is kept in Forge storage.
  Jira Done → AIMS work order complete; other status changes → AIMS
  status update.
- **Rovo agent "AnalyzerCheck Advisor"** (Best Agents bonus): 5 actions
  — list instruments due for calibration, check one instrument,
  list overdue, list open work orders, create a work order. The create
  action is confirmation-gated: the agent must show the draft and ask
  first; without `confirm: true` it only returns the draft.
  The same 5 actions are exposed as MCP tools (`rovo:mcp`, Best MCP bonus).
- **Confluence**: one click publishes the fleet readiness report as a
  Confluence page (storage-format HTML, no scripts).
- **Admin page** (Jira admins only): demo mode, Jira order project,
  Confluence space, AIMS connection (base URL + token in the encrypted
  secret store), add/edit instruments, reset to the demo fleet.

## Two layers — do not blur them

| | Layer 1 — competition / judge mode (default) | Layer 2 — AIMS-connected mode (optional) |
|---|---|---|
| Data | Forge storage + built-in 8-instrument demo fleet + Jira issues | AIMS 1.0.14 / AIMS C++ 2.0.0-c as source of truth |
| Needs | Nothing but the install link | AIMS reachable over HTTPS + admin base URL + token |
| Judges | **This is what is judged.** Works on a free site, no external server | Not required for judging |
| Source label | "Demo / Jira only" | "AIMS connected (Python 1.0.14)" / "AIMS connected (C++ 2.0.0-c)" |

**Honest limitation (also in the Devpost submission):** AIMS as
shipped is a Windows offline install on the plant PC
(localhost:8000 Python, localhost:18080 C++). Atlassian Forge Cloud
cannot reach localhost, so AIMS-connected mode cannot be verified by
judges from the install link alone. For real use AIMS would need to be
reachable from the internet over HTTPS — that is a clearly-marked
future step (server / secure tunnel). No tunnel is invented here, and
localhost is never claimed to work. See `AIMS-CONNECTOR.md`.

## How it differs from ShipCheck

ShipCheck (our other Codegeist entry) scores a **software release**
from Jira issues, Bitbucket PRs and deployments. AnalyzerCheck is a
different product, not a rename:

| | ShipCheck | AnalyzerCheck |
|---|---|---|
| Domain | Software release readiness | Physical instrument readiness (GC, IR, O2, H2S, …) |
| Scored object | A release version | An instrument / a fleet of instruments |
| Data model | Issues + PRs + deployments + docs | Calibration dates + maintenance + spares + SOP + faults |
| Scoring | Blockers 40 / PRs 25 / issues 20 / docs 15; BLOCKED on open Blocker bug or failed deployment | Calibration 40 / maintenance 25 / spares&docs 20 / faults 15; NOT READY on overdue calibration or critical fault |
| Verdicts | READY / CAUTION / BLOCKED | READY / CAUTION / NOT READY |
| Backend | Forge only | **AIMS (C++ 2.0.0-c preferred, Python 1.0.14 fallback) + Jira as the order front-end — ShipCheck has neither** |
| Work orders | None | Jira issue ↔ AIMS work order, 1-to-1 mapping, status sync both ways |
| Rovo | None in the submitted app | Rovo agent + 5 actions + MCP tools (Best Agents / Best MCP) |
| Category | Apps for Software Teams | **Apps for Specialized Industries** |
| Demo data | A troubled software release | 8 petrochemical analyzers, dates as offsets so the demo never goes stale |

## The AIMS backends (Layer 2)

- **C++ 2.0.0-c — THE preferred real backend.** Drogon (C++ HTTP
  server) + Qt Widgets frontend, SQLite, default port 18080
  (`AIMS_CPP_PORT` env var). Native C++, faster and more stable than
  Python, best for plant-floor use. Tests 160/161 passed (CI #32).
  Status, stated separately from that judgment: **pre-release** —
  tag `v2.0.0-c`, installer blocked by the `AIMS-Qt.iss` line 63 icon
  path (`SetupIconFile=..\assets\aims.ico`, the icon is in the repo
  root `assets/`, not `cpp/assets/`), real-Windows verification still
  pending. That is a packaging step still to do, not a reason to
  demote it.
- **Python 1.0.14 — the proven fallback / backup only.** FastAPI,
  default port 8000, 136 APIs, installer already produced and verified
  working. Used while the C++ installer is being fixed.
- Both expose the same `/api/v1` paths AnalyzerCheck uses (verified
  from source 2026-12-06). Only `/health` is verified identical wire
  format (`{"status":"ok","version":...}`); full per-endpoint
  response-field parity is **unverified** — see `AIMS-CONNECTOR.md`.
- The admin picks the backend in Settings. The default is Python,
  because it is the only backend with a working installer **today**;
  switch to C++ once its installer is fixed.
- Ports and base URLs are admin-configured, never hardcoded. No URL,
  token or localhost address is in this repo.

## Judge test in 5 minutes (no configuration)

1. Install from the install link (generated with `forge install` —
   see SUBMISSION-DRAFT.md for the placeholder).
2. Open any Jira project → **AnalyzerCheck** in the project navigation.
   The demo fleet loads with zero configuration: **78/100 NOT READY**,
   GC-01 worst-first (calibration overdue 5 days + critical fault
   AC-101), IR-02 overdue 2 days, GC-03 and O2-04 CAUTION, the other
   four READY.
3. Change "Due within" to 7 days: the due list shrinks to GC-01, IR-02, GC-03.
4. Open the issue panel on any issue whose summary mentions `GC-01`:
   it shows GC-01's score and whether the issue blocks it.
5. Admin page (Jira admins): turn demo mode off and on, add an
   instrument, reset to the demo fleet. Everything still works with
   Rovo absent — Rovo is a bonus, not a dependency.
6. (Paid sites only) Ask the Rovo agent: "Which instruments are due
   for calibration in the next 30 days?" and "Is GC-01 ready?" —
   it answers from the same data and states its source.

## Install on a dev site (T's PC)

```bat
cd AnalyzerCheck-1.0.0-deploy
deploy-analyzercheck.bat
```

The bat file (pure ASCII, CRLF) runs `npm install`, builds the UI,
then `forge register` (first time only — it writes the app's own ID
into `manifest.yml`; never reuse ShipCheck's ID) and
`forge deploy`, then prints the install-link command. Full steps are
in `BUILD-REPORT.md` under "Needs T".

## Project layout

```
manifest.yml            Forge modules, scopes, Rovo agent + actions + MCP
package.json            @forge/api, @forge/bridge, @forge/resolver only
src/
  scoring.js            pure readiness engine (calibration 40 / maint 25 / spares&docs 20 / faults 15)
  demo-seed.js          8-instrument demo fleet (day offsets — never goes stale)
  store.js              settings, validation, Jira <-> AIMS mapping
  aims.js               AIMS client (Python 1.0.14 + C++ 2.0.0-c, one client)
  sources.js            InstrumentSource: ForgeDemoSource, AimsPythonSource, AimsCppSource
  rovo.js               pure Rovo action logic (confirmation-gated create)
  confluence.js         fleet report publish (Confluence v2 API)
  index.js              Forge resolvers + Rovo action handlers + Jira/AIMS sync
static/ui/              Vite + vanilla JS Custom UI (English only)
static/icon.svg
test/                   57 tests, all pure / mocked — no live Atlassian or AIMS needed
```

## Tests

```bash
npm install
npm test          # 57 tests, 0 failures (2026-12-06)
npm run build:ui  # Vite build -> static/ui/build
```

`forge lint` could **not** be run in this sandbox (it exits 1 silently
even for ShipCheck's known-good manifest — it needs a logged-in Forge
CLI). T must run `forge lint` on his Windows PC before deploy; the
manifest was checked instead by YAML parsing, `node --check` on every
source file, and the structural tests in `test/manifest.test.js`.

## Files in this folder

- `README.md` — this file
- `AIMS-CONNECTOR.md` — the AIMS connector: endpoints, auth, mapping, admin setup, C++ vs Python, localhost limitation
- `SUBMISSION-DRAFT.md` — Devpost draft text (English)
- `DEMO-VIDEO-SCRIPT.md` — 60–90 second live-recording script
- `BUILD-REPORT.md` — what was verified, what still needs T
- `deploy/` — `AnalyzerCheck-1.0.0-deploy.zip` (files at the archive root) + `deploy-analyzercheck.bat`
