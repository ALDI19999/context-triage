# Submission checklist — Codegeist 2026

- **Project:** Context Triage
- **Category:** Apps for Business Teams
- **Positioning:** Cross-Functional Work Intake, Dependency & Escalation Triage
- **Bonus selected on Devpost (single-select, 16 Dec):** Best apps with
  Teamwork Graph integration — proven live in the panel. MCP tool was
  invoked live in Rovo Studio on 18 Dec and from our own third-party
  MCP client on 19 Dec (KAN-21); MCP is not the selected bonus claim
  because bonus selection is single-select.
- **Deadline:** 22 Dec 2026, 12:00 PT = **23 Dec 2026, 03:00 WIB**
- **Target submit:** 21 Dec 2026 · **Feature freeze:** 18 Dec 2026

## Freeze requirements (BEDAH-LIVE.md D14 — freeze fails if any is missing)

- [x] Jira issue panel live (12 Dec: hero 70/100 High KAN-4 + MSD-19)
- [x] Apply priority confirmed write (12 Dec Medium→High)
- [x] Add label confirmed write (14 Dec KAN-22 `triage-reviewed` persisted after reload)
- [x] Reassign confirmed write — proven live 18 Dec on one-atlas-vdnv (MSD-36 Aldi Ferdiansyah -> Mitch Davis, persisted after reload); on context-triage site panel states unavailable (no readable team)
- [x] Bottleneck 12/10 + delegation candidates on screen (12 Dec MSD-19)
- [x] Rovo agent same score 70 from real data (12 Dec Forge demo site)
- [x] MCP tools exposure **Enabled** in Connected apps (14 Dec, persistent)
- [x] MCP invocation end-to-end proven from a third-party MCP client (19 Dec, own client, KAN-21 15/Low)
- [ ] BIZOPS seeder + `JUDGES.md` verified on a clean site by an external
      tester (install-swap, by 16 Dec — D19)

## Submission assets

- [x] Installation link active (14 Dec, Distribution → Sharing, production v2.13.0 Installed/Admin)
- [x] Fresh-site install with that link (20 Dec, bounded: new Jira Free
      site in our own account, seeded 19, hero 70/High, Apply priority
      persisted; Rovo/MCP not tested there)
- [ ] Clean-site install-swap with that link (not our organisation)
- [x] Video public YouTube 1:34 (20 Dec, https://youtu.be/MSBW97enDh8 —
      live screen recording of the Forge app inside Jira, replacing the
      earlier video Devpost rejected) in the Devpost gallery
- [x] Write-up in Devpost Project details (SUBMITTED 5/5, re-verified
      18 Dec: overview + details + gallery of 4 real screenshots)
- [x] Testing instructions in the Devpost form, including the sentence:
      "Requires Atlassian Cloud site with Rovo enabled" (D26)
- [x] FSRT scan recorded (D32) — Atlassian FSRT v0.1.0, all 7 scanners
      incl. secret-logging, 15 Dec 2026: vulns [], errors false
- [x] `npm audit` in CI on every push; panel 0 vulnerabilities after the
      12 Dec fix, root 7 moderate transitive Forge SDK advisories
      recorded in README (not "clean" — do not claim clean)

## Open blockers (status 20 Dec 2026)

- [x] Atlassian developer site exists (context-triage.atlassian.net);
      Forge secrets live in GitHub Secrets (never in chat)
- [x] Development deploy green via GitHub Actions (run #9, 2ba38a9)
- [x] Install + panel numbers verified on screen 12 Dec (BUKTI-LIVE)
- [x] Rovo agent verified on Forge demo site; trial site stayed 0 agents
      (trial cancels 24 Dec); [x] MCP exposure Enabled 14 Dec;
      [x] Connected-apps tool invoked in Rovo Studio 18 Dec (MSD-19
      70/High); [x] third-party MCP client invocation 19 Dec (KAN-21)
- [x] Production deploy live (installed version 2.13.0 in Connected apps,
      14 Dec; CI #27 d801dae success verified 15 Dec)
- [x] Distribution → **Sharing** installation link active (14 Dec)
- [ ] Clean-site install-swap test with the installation link
- [x] Live demo video public 20 Dec (MSBW97enDh8); [x] Devpost
      SUBMITTED 5/5 (re-verified 20 Dec, edit window to 22 Dec 12:00 PT);
      [x] FSRT scan 15 Dec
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
- [x] K4 Reassign with a real second assignee/teammate: proven 18 Dec
      on one-atlas-vdnv MSD-36 -> Mitch Davis, persisted after reload.
- [x] K5 MCP invocation from a third-party client: proven 19 Dec
      (own client, KAN-21 15/Low, bottleneck active). Connected-apps
      Suggest priority tool also invoked in Rovo Studio 18 Dec
      (MSD-19 70/High); MCP bonus claim stays unselected (single-select).
- [ ] K6 Rovo agent on the clean site answers hero score/reasons.
      Fail = agent claim scoped to the Forge demo site only.
- [x] K7 FSRT scan recorded 15 Dec 2026 (v0.1.0, 0 findings).
