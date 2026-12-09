# Submission checklist — Codegeist 2026

- **Project:** Context Triage
- **Category:** Apps for Business Teams
- **Positioning:** Cross-Functional Work Intake, Dependency & Escalation Triage
- **Bonus picks:** Best app with Atlassian MCP (primary) · Best Teamwork
  Graph integration (safety net)
- **Deadline:** 22 Dec 2026, 12:00 PT = **23 Dec 2026, 03:00 WIB**
- **Target submit:** 21 Dec 2026 · **Feature freeze:** 18 Dec 2026

## Freeze requirements (BEDAH-LIVE.md D14 — freeze fails if any is missing)

- [ ] Jira issue panel live end-to-end (hero card, graph context, scope ledger)
- [ ] Confirmed write actions working: Apply priority, Reassign, Add label
- [ ] Workload-aware ranking + delegation candidates working
- [ ] Rovo agent answering with the same bundle as the panel (5 actions)
- [ ] MCP server (`rovo:mcp`) exposing the same 5 tools + `skill.md`
- [ ] BIZOPS seeder + `JUDGES.md` verified on a clean site by an external
      tester (install-swap, by 16 Dec — D19)

## Submission assets

- [ ] Installation link (from the frozen **judge copy** app — D30; the
      development app keeps changing, the judge copy does not)
- [ ] Video < 5 min, public YouTube (structure: D18 — workflow complete
      by 2:30, nothing critical after 3:15)
- [ ] Write-up from `WRITEUP-DRAFT.md`, final numbers filled
- [ ] Testing instructions in the Devpost form, including the sentence:
      "Requires Atlassian Cloud site with Rovo enabled" (D26)
- [ ] FSRT scan + `npm audit` clean, recorded in README (D32)

## Open blockers (status 10 Dec 2026)

- [x] Atlassian developer site exists (context-triage.atlassian.net);
      Forge secrets live in GitHub Secrets (never in chat)
- [x] Development deploy green via GitHub Actions (run #9, 2ba38a9)
- [ ] **Install to Jira site verified** (workflow now installs +
      `forge install list`; panel screenshot/numbers recorded)
- [ ] Rovo trial (Standard/Premium, no card) to verify agent + MCP live
- [ ] Production deploy + Distribution → **Sharing** installation link
- [ ] Video, FSRT/npm audit, Devpost submit (target 21 Dec)
