# AnalyzerCheck 1.0.0 — Build Report (2026-12-06)

## What was built

AnalyzerCheck, a second Codegeist 2026 Forge app, **competition
version first**: Forge-native, Jira + Forge storage demo data only, no
AIMS required. Category: Apps for Specialized Industries. Target
bonuses: Best Agents (Rovo) $1,500 and Best Atlassian MCP $1,500.

- Fleet readiness score 0–100 (calibration 40 / maintenance 25 /
  spares & docs 20 / open faults 15), hard rule: calibration overdue
  or open critical fault = NOT READY. Thresholds 90 READY / 60 CAUTION.
- Demo fleet: 8 petrochemical analyzers (GC-01, IR-02, GC-03, O2-04,
  H2S-05, TOC-06, NOX-07, MOIST-08), dates as day-offsets so the demo
  never goes stale. Verified demo result: **78/100 NOT READY**
  (2 overdue calibration, 1 due soon, 4 ready, 2 caution, 1 critical fault).
- Jira project-page dashboard, per-issue panel, admin page.
- Jira work orders (Jira takes the orders) with Jira ↔ AIMS mapping.
- Rovo agent "AnalyzerCheck Advisor" (5 actions, confirmation-gated
  create) + the same 5 actions as MCP tools.
- Confluence fleet-report publish (v2 API).
- AIMS connector (Layer 2, optional): one client, two backends —
  **C++ 2.0.0-c (Drogon, port 18080) THE preferred real backend**,
  Python 1.0.14 (FastAPI, port 8000) the proven fallback. See
  `AIMS-CONNECTOR.md`. Default backend in Settings is Python, only
  because it is the one with a working installer today.

## Verified locally (this machine, 2026-12-06)

| Check | Result |
|---|---|
| `npm test` | **57 tests, 57 pass, 0 fail** (scoring incl. 90/60 boundaries + hard-rule override + caps; demo fleet mix; settings/validation/mapping; both AIMS backends against a mocked HTTP layer; Rovo actions incl. confirmation gate; Confluence publish; manifest structure; backend smoke test) |
| `npm run build:ui` | Vite build OK (`static/ui/build/index.html` + assets) |
| Manifest YAML | Parses OK (PyYAML). Modules, 6 functions, 5 actions, Rovo agent actions = MCP tools, scopes, placeholder app ID verified by script |
| JS syntax | `node --check` passes on all 9 source files |
| Backend smoke | `src/index.js` loads in Node; resolver + all 5 Rovo handlers exported; every `handler: index.*` in the manifest resolves to a real export |
| AIMS endpoints | Python routes verified in `app/api/v1/*.py`; C++ routes verified in `backend/src/controllers/*_controller.h` (`ADD_METHOD_TO`, same `/api/v1/...` paths); `/health` wire format identical; `AIMS_CPP_PORT` env override verified in `server.cpp`; CI #32 workflow confirms port 18080 health/device/login checks |
| Deploy zip | 33 files at archive root, no `node_modules`, no top-level folder. Extract-All simulation (unzip into a folder named after the zip): `manifest.yml` and `deploy-analyzercheck.bat` land directly inside |
| Deploy bat | `file` reports "DOS batch file, ASCII text, with CRLF line terminators"; 50 CRLF, 0 LF-only, ASCII-only verified |
| No ShipCheck ID | `9ea5bfd4-...` appears nowhere in the tree (grep) |
| No credentials | No URL, token or localhost address hardcoded in code (grep); AIMS base URL + token are admin-entered, token in Forge secret store |
| No Chinese | UI, code, demo data and docs are English only (grep for CJK in `src/`, `static/ui/src/`, demo seed) |
| `forge lint` | **Could NOT run here**: exits 1 silently even for ShipCheck's known-good manifest — the sandbox CLI has no login. Must run on T's PC (the deploy bat runs it and stops on failure) |

## Bugs found and fixed during the build

1. **Manifest YAML error** (line 144): an unquoted description
   containing `": "` (`Filter by severity: critical, ...`) broke YAML
   parsing. Fixed by quoting it (and a second one like it). Caught by
   PyYAML parsing, not by `forge lint`.
2. **Name collision in `src/index.js`**: the Rovo handler exports
   (`listDueCalibration`, etc.) shadowed the same-named `rovo.js`
   imports — `node --check` failed. Fixed by aliasing the imports
   (`rovoListDue`, …) and adding `test/index-smoke.test.js` so `npm
   test` catches this class of bug in future.

## AIMS connector status — separate from the competition version

| Item | Status |
|---|---|
| `InstrumentSource` interface + `ForgeDemoSource` | Done, tested |
| `AimsPythonSource` (1.0.14, port 8000) | Done, tested against mocked HTTP |
| `AimsCppSource` (2.0.0-c, Drogon, port 18080) | Done, tested against mocked HTTP; route parity verified from C++ source |
| `AIMS-CONNECTOR.md` (endpoints, auth, mapping, comparison table, localhost limitation) | Done |
| Admin UI: backend picker (C++/Python), base URL, token, Test connection (`/health` + authenticated read) | Done |
| Per-endpoint response-field parity (Python vs C++) | **Not verified** — only `/health` is verified identical; documented as unverified |
| Live end-to-end AIMS test from a Forge install | **Not done** — post-competition work (needs AIMS reachable over HTTPS) |
| C++ installer fix (`AIMS-Qt.iss` line 63) + real-Windows verification | **Not done** — packaging step, not part of this build |
| Server / secure tunnel for AIMS over HTTPS | **Not done** — future step, nothing invented |

## Needs T (on his Windows PC — nothing here needs his credentials)

1. Download `AnalyzerCheck-1.0.0-deploy.zip` + `deploy-analyzercheck.bat`
   (both in `~/workspace/your_files/`), extract the zip (Windows
   "Extract All"), double-click `deploy-analyzercheck.bat` in the
   extracted folder. It runs `npm install` → UI build → `forge lint`
   → `forge register` (first time only; writes the app's own ID) →
   `forge deploy` → `forge install` (pick Jira + the dev site).
   Forge CLI must be installed and logged in first (`npm install -g
   @forge/cli`, `forge login`).
2. Open a Jira project → AnalyzerCheck → confirm the demo fleet shows
   **78/100 NOT READY** with GC-01 worst-first.
3. Record the demo video (script in `DEMO-VIDEO-SCRIPT.md`, 60–90 s,
   live screen only), upload to YouTube (Public).
4. Create the Devpost submission from `SUBMISSION-DRAFT.md` (paste the
   install link from step 1 and the YouTube URL; category Apps for
   Specialized Industries; bonuses Best Agents + Best MCP).
5. Do NOT turn AIMS mode on for the submission — judges verify the
   Forge-native version. AIMS is post-competition work.

## NOT done (by design)

- No deploy to Atlassian and no Devpost submission from here.
- No live AIMS connection test, no tunnel, no C++ installer fix.
- No Marketplace submission for AnalyzerCheck (only the Best
  Marketplace bonus is listed as "only if feasible" in the brief —
  not attempted; ShipCheck's Marketplace track is separate and
  unaffected).
- Rovo agent not tested live (Rovo needs a paid site; the dashboard
  works fully without it, and the agent code + actions are unit-tested
  as pure functions plus the backend smoke test).
