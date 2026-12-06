# AnalyzerCheck — Demo Video Script (60–90 seconds)

**Rules (Codegeist): video < 5 minutes, must show the app actually
running on the target device — live screen recording only, no
slides-only video. Upload to YouTube (public) and paste the link in
the Devpost form. No copyrighted music, no third-party trademarks.
All on-screen text is English (the app UI is English only).**

Record on T's Windows PC: the Forge app installed on the Atlassian
dev site, in Edge/Chrome, screen-recorded with the mouse visible.
One continuous take if possible; cut only dead time. Total target:
**~75 seconds**.

## Script

| Time | Show (live screen) | Say (English voiceover, calm and plain) |
|---|---|---|
| 0:00–0:08 | Jira project open. Click **AnalyzerCheck** in the left nav. Dashboard loads: big ring **78/100 NOT READY**. | "This is AnalyzerCheck. It tells a plant team which analytical instruments are ready — and which one will stop the plant." |
| 0:08–0:20 | Scroll the worst-first table. Point at **GC-01, 15/100, calibration overdue 5 days, critical fault AC-101**. Then IR-02, GC-03, O2-04. | "GC-01 is the worst: its calibration is five days overdue and it has a critical carrier-gas fault. IR-02 is overdue too. The other four are ready." |
| 0:20–0:32 | Change "Due within" to **7 days**. The due list shrinks to three instruments. | "The score is four simple rules: calibration, maintenance, spares and documents, and open faults. Overdue calibration, or a critical fault, means not ready — whatever the score says." |
| 0:32–0:48 | Click **Create work order** for GC-01 (title "Calibration: GC-01"). The new Jira issue appears; open it. | "One click turns the worst instrument into a Jira work order. Jira takes the order — and when our AIMS maintenance system is connected, the same work order is mirrored there." |
| 0:48–1:00 | Open the issue panel on that issue: it shows GC-01, 15/100, NOT READY, and the reasons. | "Open the issue and the panel tells you straight away: this issue blocks its instrument." |
| 1:00–1:15 | (Paid site only — otherwise skip this shot.) Rovo chat: type "Which instruments are due for calibration in the next 30 days?" The agent lists GC-01, IR-02, GC-03 with scores and states its data source. | "Or just ask the Rovo agent. It answers from the same live data — and it always says where the data came from." |
| 1:15–1:20 | Back to the dashboard, ring 78/100. End card (plain text on screen): "AnalyzerCheck — Codegeist 2026". | "AnalyzerCheck. Know which instrument is next — before it stops the plant." |

## Recording checklist (before you press record)

- [ ] App installed from the install link on the dev site; demo fleet loads (78/100 NOT READY). If it shows anything else, reset to the demo fleet in AnalyzerCheck Settings first.
- [ ] Jira order project set in Settings (e.g. ANALYZER) so "Create work order" works.
- [ ] Browser zoom 100%, bookmarks bar hidden, no personal tabs visible.
- [ ] Microphone on, quiet room. Speak the script above, slowly.
- [ ] Record the whole screen (not a window) at 1080p, mouse cursor visible.
- [ ] After recording: watch it once end-to-end. Every number on screen must be readable; nothing may be slides or still images.
- [ ] Upload to YouTube as **Public** (not Unlisted — judges must be able to open it), title: `AnalyzerCheck — Instrument Readiness for Jira Teams (Live Demo)`, paste the URL into the Devpost form and into SUBMISSION-DRAFT.md.
