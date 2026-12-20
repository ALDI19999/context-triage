# Evidence ledger — Context Triage

Proof levels, strongest first: **live** = observed on a real Atlassian
site/screen on the date shown; **CI** = GitHub Actions run; **offline**
= synthetic fixture/unit tests (logic only, never live behaviour);
**unproven** = implemented/declared but not observed end to end.
Nothing in this repo upgrades an unproven row — only a dated live
observation does. Raw screenshots are not committed to this repo; the
dated screen observation is the record, alongside the public video and
Devpost gallery below.

| Claim | Level | Date / where |
|---|---|---|
| Jira panel live, seeded hero 70/100 High, bottleneck 12 vs 10 | live | 12–15 Dec 2026, KAN-4 + MSD-19 screens |
| Apply priority confirmed write Medium→High | live | 12 Dec 2026 |
| Add label `triage-reviewed` persisted after reload; Keep priority Low + label already present shown on re-check | live | 14–15 Dec 2026, KAN-22 |
| Rovo agent answered hero 70, same reasons/bottleneck/candidates | live | 12 Dec 2026, Atlassian Forge demo site (MSD-19) |
| Production installation link active; app Installed/Admin v2.13.0 | live | 14 Dec 2026, Distribution → Sharing / Connected apps |
| MCP tools exposure Enabled | live | 14 Dec 2026, Connected apps → Tools |
| CI green (tests + check:claims + panel build + Forge deploy) | CI | run #27 (d801dae) success, verified 15 Dec via Actions API |
| Scoring/assembly/honesty logic, 100 tests, check:claims guards | offline | `npm ci && npm test && npm run check:claims` |
| Panel bundle builds | offline | `cd static/context-panel && npm ci && npm run build` |
| Kill-test audit regressions (unreadable issue, done links, write re-validation) | offline | `test/audit-2026-12-15.test.js`, 15 Dec 2026; live write paths unchanged in shape |
| Connected-apps tool invocation in Rovo Studio | live | 18 Dec 2026, one-atlas-vdnv: custom agent called Suggest priority (development) for MSD-19, returned 70/High, overdue 9 days, blocks 2, bottleneck 11 vs 10 |
| Third-party MCP client connection + tool registration | live | 19 Dec 2026, VS Code for Web: official Atlassian OAuth consent for one-atlas-vdnv, server Running, 5 tools listed (incl. suggest_priority_development); no direct invoke control without an agent host, so no tool result obtained | |
| MCP invocation end to end from a third-party client | live | 19 Dec 2026, own MCP client: dynamic registration + Atlassian OAuth consent (context-triage site, PKCE), initialize/tools/list returned all 5 tools, tools/call suggest-priority_development for KAN-21 returned HTTP 200, score 15/Low, bottleneck 12 vs threshold 10 |
| Reassign confirmed write | live | 18 Dec 2026, one-atlas-vdnv MSD-36: Aldi Ferdiansyah -> Mitch Davis, assignee persisted after reload; on context-triage site still unavailable (no readable team) |
| Add label on non-hero seed issue | live | 18 Dec 2026, KAN-21: labels bizops-seed + triage-reviewed after reload |
| Fresh-site install via judge installation link (own account, bounded) | live | 20 Dec 2026, new Jira Free site context-triage-clean-20261220.atlassian.net in our own account: installed via the judge installation link, seeded 19 issues in under a minute, hero KAN-5 70/100 High, bottleneck 12 vs threshold 10, Apply priority High persisted after reload; Rovo/MCP not tested on that Free site |
| Clean-site install-swap via installation link (other org) | **unproven** | the 20 Dec fresh site is in our own account, not an other-org/external-tester install, so that stronger claim stays unproven and is not claimed |
| Rovo agent + MCP tools on a judge's fresh site | **unproven** | depends on install-swap above |
| FSRT scan (Atlassian FSRT v0.1.0, all 7 scanners incl. secret-logging) | offline | 15 Dec 2026: `vulns: []`, `errors: false`; npm audit in CI (panel 0, root 7 moderate transitive Forge SDK) |
| Video < 5 min, public YouTube 1:34 | live | 20 Dec 2026, https://youtu.be/MSBW97enDh8 — live screen recording of the Forge app working inside Jira (KAN-4 & KAN-21), verified public and playable; replaces the earlier video Devpost rejected for showing slides/screenshots |
| Devpost submission 1350825: overview/details/gallery 4 real screenshots, bonus = Teamwork Graph (single-select) | live | SUBMITTED 5/5, re-verified 20 Dec 2026 with the live demo video above; edit window to 22 Dec 2026 12:00 PT |
| Panel re-verified: KAN-4 70/100 High, Reassign unavailable reason shown; KAN-21 15/100 Low Add label persisted; MSD-36 Reassign persisted; MSD-22 panel on second site | live | 18 Dec 2026 screen check with the two writes above |
