# Submission checklist — Codegeist 2026

- **Project:** Context Triage
- **Category:** Apps for Business Teams
- **Positioning:** Cross-Functional Work Intake, Dependency & Escalation Triage
- **Bonus selected on Devpost (single-select, 16 Dec):** Best apps with
  Teamwork Graph integration — proven live in the panel. MCP invocation
  is unproven (exposure only), so MCP is not the selected bonus claim.
- **Deadline:** 22 Dec 2026, 12:00 PT = **23 Dec 2026, 03:00 WIB**
- **Target submit:** 21 Dec 2026 · **Feature freeze:** 18 Dec 2026

## Freeze requirements (BEDAH-LIVE.md D14 — freeze fails if any is missing)

- [x] Jira issue panel live (12 Dec: hero 70/100 High KAN-4 + MSD-19)
- [x] Apply priority confirmed write (12 Dec Medium→High)
- [x] Add label confirmed write (14 Dec KAN-22 `triage-reviewed` persisted after reload)
- [ ] Reassign confirmed write — not yet proven: only visible assignee was the owner, no candidate existed; panel now states the unavailable reason explicitly
- [x] Bottleneck 12/10 + delegation candidates on screen (12 Dec MSD-19)
- [x] Rovo agent same score 70 from real data (12 Dec Forge demo site)
- [x] MCP tools exposure **Enabled** in Connected apps (14 Dec, persistent)
- [ ] MCP invocation end-to-end proven from a third-party MCP client (exposure ≠ invocation)
- [ ] BIZOPS seeder + `JUDGES.md` verified on a clean site by an external
      tester (install-swap, by 16 Dec — D19)

## Submission assets

- [x] Installation link active (14 Dec, Distribution → Sharing, production v2.13.0 Installed/Admin)
- [ ] Clean-site install-swap with that link (not our organisation)
- [x] Video public YouTube 1:42 (16 Dec, https://youtu.be/B054yOpoamc,
      re-verified public 17 Dec) and filled into the Devpost draft
- [x] Write-up in Devpost Project details (draft 3/5 on 17 Dec:
      overview + details + gallery of 4 real screenshots complete)
- [ ] Testing instructions in the Devpost form, including the sentence:
      "Requires Atlassian Cloud site with Rovo enabled" (D26)
- [x] FSRT scan recorded (D32) — Atlassian FSRT v0.1.0, all 7 scanners
      incl. secret-logging, 15 Dec 2026: vulns [], errors false
- [x] `npm audit` in CI on every push; panel 0 vulnerabilities after the
      12 Dec fix, root 7 moderate transitive Forge SDK advisories
      recorded in README (not "clean" — do not claim clean)

## Open blockers (status 17 Dec 2026)

- [x] Atlassian developer site exists (context-triage.atlassian.net);
      Forge secrets live in GitHub Secrets (never in chat)
- [x] Development deploy green via GitHub Actions (run #9, 2ba38a9)
- [x] Install + panel numbers verified on screen 12 Dec (BUKTI-LIVE)
- [x] Rovo agent verified on Forge demo site; trial site stayed 0 agents
      (trial cancels 24 Dec); [x] MCP exposure Enabled 14 Dec;
      [ ] MCP invocation end-to-end
- [x] Production deploy live (installed version 2.13.0 in Connected apps,
      14 Dec; CI #27 d801dae success verified 15 Dec)
- [x] Distribution → **Sharing** installation link active (14 Dec)
- [ ] Clean-site install-swap test with the installation link
- [x] Video public 16 Dec; [ ] Devpost submit — remaining fields are
      2 survey dropdowns, 3 attestations and the Official Rules
      checkbox (verified empty on 17 Dec); [x] FSRT scan 15 Dec
- [x] Evidence-honesty audit 15 Dec: scope ledger not-attempted state,
      all-signal reasons, Done-category scoring, seed-repair checklist
      shown in panel, cross-document claim guards in check:claims
- [x] Kill-test audit 15 Dec (offline, 100 tests): unreadable issue
      fabricates no score/writes, done links/issues create no urgency
      or delegation, invalid dates never roll over, truncation reported
      for every graph source, at most six teammates probed, confirmed
      writes re-validated server-side against fresh evidence,
      check:claims now also guards EVIDENCE.md — production redeploy of
      this commit (push with [production] marker) still required before
      it is judge-visible; CI for this commit is not claimed until the
      push lands

## Field kill-tests before freeze (18 Dec) — synthetic green is not proof

Run in this order; a failure cuts the matching claim, not the test:

- [ ] K1 Clean-site install-swap: installation link on a site outside our
      org → panel appears on an issue. Fail = cut judge-install claims.
- [ ] K2 Seeder on that clean site (no BIZOPS project pre-created):
      19 issues, checklist hero links verified, hero 70/100 High,
      bottleneck fires after graph indexing. Fail = fix seeder/JUDGES.md
      numbers before freeze.
- [ ] K3 Write actions on the seeded hero: Apply priority Medium→High
      and Add label, both persisted after reload. Fail = cut write claims.
- [ ] K4 Reassign with a real second assignee/teammate: candidate named,
      confirm, assignee changed after reload. Fail = Reassign stays
      unproven in every document.
- [ ] K5 MCP invocation from a third-party client (not just exposure
      Enabled): list tools + call suggest-priority on the hero, score
      matches panel. Fail = MCP bonus claim stays exposure-only.
- [ ] K6 Rovo agent on the clean site answers hero score/reasons.
      Fail = agent claim scoped to the Forge demo site only.
- [x] K7 FSRT scan recorded 15 Dec 2026 (v0.1.0, 0 findings).
