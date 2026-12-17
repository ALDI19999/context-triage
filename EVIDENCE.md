# Evidence ledger — Context Triage

Proof levels, strongest first: **live** = observed on a real Atlassian
site/screen on the date shown; **CI** = GitHub Actions run; **offline**
= synthetic fixture/unit tests (logic only, never live behaviour);
**unproven** = implemented/declared but not observed end to end.
Nothing in this repo upgrades an unproven row — only a dated live
observation does. Raw screenshots are not committed to this repo; the
dated screen observation is the record alongside the public video and Devpost gallery.

| Claim | Level | Date / where |
|---|---|---|
| Jira panel live, seeded hero 70/100 High, bottleneck 12 vs 10 | live | 12–15 Dec 2026, KAN-4 + MSD-19 screens |
| Apply priority confirmed write Medium→High | live | 12 Dec 2026 |
| Add label `triage-reviewed` persisted after reload; Keep priority Low + label already present shown on re-check | live | 14–15 Dec 2026, KAN-22 |
| Rovo agent answered hero 70, same reasons/bottleneck/candidates | live | 12 Dec 2026, Atlassian Forge demo site (MSD-19) |
| Production installation link active; app Installed/Admin v2.13.0 | live | 14 Dec 2026, Distribution → Sharing / Connected apps |
| MCP tools exposure Enabled | live | 14 Dec 2026, Connected apps → Tools |
| CI green (tests + check:claims + panel build + Forge deploy) | CI | run #27 (d801dae) success, verified 15 Dec via Actions API |
| Scoring/assembly/honesty logic, 89 tests, check:claims guards | offline | `npm ci && npm test && npm run check:claims` |
| Panel bundle builds | offline | `cd static/context-panel && npm ci && npm run build` |
| Kill-test audit regressions (unreadable issue, done links, write re-validation) | offline | `test/audit-2026-12-15.test.js`, 15 Dec 2026; live write paths unchanged in shape, Reassign still unproven below |
| MCP invocation end to end from a third-party client | **unproven** | exposure Enabled is not an invocation |
| Reassign confirmed write | **unproven** | no second assignee/candidate on test site yet |
| Clean-site install-swap via installation link (other org) | **unproven** | seeder/JUDGES.md not yet run by an external tester |
| Rovo agent + MCP tools on a judge's fresh site | **unproven** | depends on install-swap above |
| FSRT scan (Atlassian FSRT v0.1.0, all 7 scanners incl. secret-logging) | offline | 15 Dec 2026: `vulns: []`, `errors: false`; npm audit in CI (panel 0, root 7 moderate transitive Forge SDK) |
| Video < 5 min, public YouTube 1:42 | live | 16 Dec 2026, https://youtu.be/B054yOpoamc (re-verified public 17 Dec) |
