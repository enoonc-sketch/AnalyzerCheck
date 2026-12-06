# AnalyzerCheck — Devpost Submission Draft (Codegeist 2026)

> Draft text for the Devpost submission form. All English.
> Replace `[INSTALL LINK]` with the install link from `forge install`
> on T's PC. Do NOT submit this from the sandbox — T submits it from
> his Devpost account.

## Project name

AnalyzerCheck — Instrument Calibration & Maintenance Readiness

## Category

**Apps for Specialized Industries**

## Bonus prizes claimed

- **Best Agents (Rovo)** — the "AnalyzerCheck Advisor" Rovo agent with 5 actions.
- **Best Atlassian MCP** — the same 5 actions exposed as MCP tools (`rovo:mcp`).

## Tagline

Which analytical instrument will stop the plant? A readiness score for every GC, IR and analyzer — before it does.

## Description

Online analytical instruments — gas chromatographs, infrared
analyzers, oxygen, H2S, TOC, NOx and moisture analyzers — are the
eyes of a petrochemical plant. When one drifts out of calibration,
the plant flies blind: bad product, failed environmental compliance,
or an unplanned shutdown. Yet most plants still track calibration
due dates in spreadsheets, and nobody knows which instrument is the
next risk until it alarms.

AnalyzerCheck is a Forge app that turns instrument maintenance into a
number anyone can act on. It scores every instrument 0–100 from four
transparent, rule-based slices — calibration (40), preventive
maintenance (25), spare parts & SOP documents (20), open faults (15)
— and rolls the fleet up to one score with a verdict: READY (≥90),
CAUTION (≥60), or NOT READY. The hard rule is honest: a calibration
overdue, or an open critical fault, makes the instrument NOT READY
whatever the score says.

Three surfaces:

- **Fleet dashboard** (Jira project page): fleet score, average
  breakdown bars, every instrument worst-first with its reasons.
  The built-in demo fleet of 8 realistic petrochemical analyzers
  loads with zero configuration and scores 78/100 NOT READY —
  GC-01's calibration is 5 days overdue with a critical carrier-gas
  fault, IR-02 is 2 days overdue.
- **Per-issue panel**: open a Jira issue and see whether it blocks
  its instrument, with one click to sync the issue status back to
  the maintenance backend.
- **Admin page**: demo mode, the Jira order project, the Confluence
  space for fleet reports, instrument add/edit, and the optional
  AIMS connection.

**Jira takes the orders.** From the dashboard or the Rovo agent, a
calibration-due or faulty instrument becomes a Jira work-order issue
in the order project. When the optional AIMS backend is connected,
the matching AIMS work order is created too, the Jira ↔ AIMS mapping
is kept in Forge storage, and Jira Done completes the AIMS work order.

**Rovo agent "AnalyzerCheck Advisor".** It answers "which instruments
are due for calibration in the next 30 days?", "is GC-01 ready?" and
"what work orders are open?" from live data — and always states its
data source. Creating a work order through the agent is
confirmation-gated: the agent shows the draft and asks first; without
the user's yes, nothing is created. The same five actions are exposed
as MCP tools.

**The optional AIMS backend.** AnalyzerCheck speaks to AIMS, T's own
industrial analyzer O&M platform, as the source of truth for devices,
calibration, work orders, spares and SOPs — in two flavors: **C++
2.0.0-c (Drogon, port 18080), the preferred backend for real use:
native C++, faster and more stable on the plant floor**, and Python
1.0.14 (FastAPI, port 8000) as the proven fallback. Both use the same
`/api/v1` paths; only `/health` is verified identical so far.

**Honest limitation, stated plainly:** the competition version needs
no AIMS at all — it runs Forge-native on demo data and Jira issues,
and that is what judges verify from the install link. AIMS as shipped
is a Windows offline install (localhost), which Forge Cloud cannot
reach, so the AIMS-connected mode cannot be verified from the install
link alone; reaching AIMS over HTTPS is a documented future step, not
something this submission pretends already works. Likewise the C++
backend is pre-release (installer pending, real-Windows verification
pending) — it is the preferred real backend, and Python 1.0.14 is the
fallback while its installer is fixed.

## How it meets the technical requirement

Built entirely on Atlassian Forge (Node.js 22 runtime) and integrates
three Atlassian products plus Rovo:

- **Jira** — the fleet dashboard (`jira:projectPage`), the per-issue
  panel (`jira:issuePanel`, JQL + REST reads of issues), the admin page
  (`jira:adminPage`), and work-order issues created through the Jira
  REST API (`POST /rest/api/3/issue`).
- **Confluence** — one-click fleet readiness report published as a
  page through the Confluence v2 API (`POST /wiki/api/v2/pages`,
  granular `read:page` / `write:page` scopes).
- **Rovo** — `rovo:agent` with 5 actions (`action` modules backed by
  Forge functions) and a `rovo:mcp` module exposing the same 5 tools.
  No Forge LLM is used anywhere (its free quota is 0); scoring is a
  pure deterministic function, unit-tested locally.
- **Forge Storage** — instruments, settings and the Jira ↔ AIMS
  mapping; the AIMS token lives in the encrypted secret store and is
  never shown back.

The scoring engine, the demo fleet, the Rovo logic and the Confluence
publisher are pure modules with 57 local unit tests (scoring
boundaries 90/60, hard-rule overrides, caps, both AIMS backends
against a mocked HTTP layer, manifest structure). The dashboard works
fully without Rovo, so judges on a free site verify everything.

## What makes it different from our ShipCheck entry

ShipCheck scores a **software release** (issues, PRs, deployments).
AnalyzerCheck scores **physical instruments** (calibration,
maintenance, spares, faults) for a different category (Specialized
Industries), with a different data model, different scoring, a
different verdict vocabulary, an AIMS backend and Jira work orders
that ShipCheck has neither, and a Rovo agent ShipCheck does not ship.
Shared only: the Forge Custom UI + Vite scaffold pattern and the
rule-based, $0 approach.

## Setup instructions for judges

1. Install the app from the installation link: `[INSTALL LINK]`
   (generated with `forge install` — see the README in the repo).
2. Open any Jira project → **AnalyzerCheck** in the project
   navigation. No configuration needed: the demo fleet loads
   immediately (78/100 NOT READY).
3. Try: change "Due within" to 7 days; open the issue panel on an
   issue mentioning `GC-01`; publish the fleet report to Confluence
   (set a space key in AnalyzerCheck Settings first).
4. Rovo (paid sites only): ask the agent "Which instruments are due
   for calibration in the next 30 days?" and "Is GC-01 ready?"
5. AIMS mode is optional and off by default; see `AIMS-CONNECTOR.md`
   in the repo. It is not needed to verify anything in this submission.

## Built With

`forge`, `jira`, `confluence`, `rovo`, `vite`, `javascript`,
`atlassian-mcp` — the UI is vanilla JavaScript built with Vite (no React).

## Links to fill in on the form

- Demo video (YouTube, public, < 5 min, live recording): https://www.youtube.com/watch?v=aHO19RMFLJ4
- Installation link: https://developer.atlassian.com/console/install/ab8107e1-fc3a-47f5-aca5-d01a40eaac16?signature=AYABeIuD%2BvG95N3hDRhqLFuKKxQAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBilfJ8lDHm%2F8eD3j7kAFylgAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDE9QL9FLh96JzoQCFwIBEIA7t7kPK15nQey4jrBZePjldlDapnBxEUlZJsVqE823hJ93nb88Vsg04P6crdP3VeAZcS2N8o1jCMnwJiwAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgFFBmGYYD5BjLZIP5fCZ0oDAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMkqJqHPjMvVZbsuQzAgEQgDtkoMRnt2atQuM0A4cldU9HviGHXsJ8aynVSCx97HDByeOcbf5X7iD5631ltDeL7jsnbfxGOWe5ZTNmDAAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEARHiA3TiCawr0XDgfbzFhpUAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAwQCieB2D7EoV8HtbcCARCAO9LMqa%2BerzEd2O8ezN%2BW8WPt%2BjmOZrj0BsAoOhyBkKCZS4uvR5%2BQ74sLdzxtKRHzBTsp8HPsm9LrDAL%2FAgAAAAAMAAAQAAAAAAAAAAAAAAAAAL7QcpCZNecLwIxv%2F9uRlSP%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADLpWKpohZA0ATVYUk%2FY%2FsD%2FswZng0veQJcDsuyD3Y4hLyctZvbfzeQoaASlH5TK%2Fi8hqn0xsFQprkKVsqtJsN1uS8U%3D&product=jira&product=confluence
- Source code repository: `[GITHUB REPO URL]`
- Category: Apps for Specialized Industries
- Bonus prizes: Best Agents (Rovo), Best Atlassian MCP
