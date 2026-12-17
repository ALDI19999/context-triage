# Context Triage

**Cross-functional work intake, dependency & escalation triage for Jira.**
When a request lands in Jira — a legal review, a launch approval, a finance
sign-off — nobody can see what it connects to, who is overloaded, or what it
is blocking. Context Triage puts the answer on the issue itself: a
deterministic urgency score with reasons, the business goals at stake, the
people and team capacity involved, and — when the owner is a bottleneck
and a real teammate candidate exists — a lighter teammate to delegate
to, applied only after a human confirms.

Codegeist 2026 · Category: **Apps for Business Teams** · Bonus selected
on Devpost (single-select): **Best apps with Teamwork Graph integration**
— the graph drives visible panel decisions and is proven live. The MCP
server below is shipped and its tools exposure is Enabled, but an
end-to-end MCP invocation is not yet verified, so MCP is not the
selected bonus claim.

## How it scores against the judging rubric

| Criterion | Evidence in this repo |
|---|---|
| Technological Implementation | One context engine (`src/context.js` + `src/assemble.js`) feeding the Jira panel and the Rovo agent from the same bundle (verified live, same score); the MCP server declares the same five handlers, with invocation not yet proven (see Status). Defensive Teamwork Graph client (`src/twg.js`): 6s per-call budget, backoff retries, `errors[]` inspected on HTTP 200, paging capped at the curated-query limit. **100 automated tests** run offline (`npm test`); `npm run check:claims` re-verifies the test count, scoring weights, seed arithmetic and evidence boundaries in README/JUDGES/WRITEUP/SUBMISSION against the code — live-site numbers below are dated screen observations, not script-verified. |
| Design | Decision-first panel: the recommendation hero card sits above the fold, context below; progressive disclosure for the scoring breakdown; loading / empty / partial states are distinct and labelled. |
| Potential Impact | Built for the daily reality of ops, legal, marketing, sales, finance and support teams: intake that arrives without context, owners who silently become bottlenecks, launches blocked on approvals nobody escalated. |
| Innovation / Idea | A deterministic, auditable priority engine (no LLM in the scoring path) behind agentic interfaces (Rovo verified; MCP declared, invocation unproven), with workload-aware delegation candidates and human-confirmed writes. Panel, confirmed priority/label writes, and delegation ranking ship together in one workflow; the Reassign write itself is implemented but not yet proven live (see Status). |
| Presentation | One complete business workflow, end to end, on demo data judges recreate in about a minute (`JUDGES.md`): intake → score → bottleneck → confirmed priority/label write, with delegation candidates when a real teammate exists. |
| MCP surface (not the selected bonus) | A real MCP **server** via the `rovo:mcp` module (not an MCP client): the same five tools as the agent actions, documented for third-party agents in `skill.md`; the endpoint form is `https://mcp.atlassian.com/forge/<appId>`; on our site the tools exposure is **Enabled** in Connected apps (14 Dec), but an end-to-end MCP invocation from a third-party client is not yet verified (see Status), so exposure is proven, invocation is not claimed. |
| Bonus selected: Teamwork Graph | Curated Teamwork Graph queries drive visible decisions — goal links, team capacity, delegation — and the panel names the graph as its source, with a scope ledger showing which graph scopes were actually read on each run. |

## What it does — one workflow, end to end

1. A cross-functional request lands in Jira (e.g. *"Approve enterprise
   contract redlines for the Q4 launch"*).
2. The **panel** on the issue shows the Urgency & Business Impact score
   with its reasons, the goals impacted, the stakeholders, and the
   dependencies — assembled live from Jira + the Teamwork Graph.
3. If the owner carries more than 10 open items, a **Bottleneck Flag**
   appears (it never lowers the urgency) with up to two lightest
   teammates among those probed (at most six) as delegation candidates
   — only when the owner has readable teammates; otherwise the panel
   states why no candidate exists.
4. A person clicks a write action only when the recommendation calls
   for it: **Apply priority** when the score level recommends a higher
   priority than the issue already has (otherwise the panel shows
   **Keep priority** with the reason), **Add label** only when
   `triage-reviewed` is not already present (otherwise it shows the
   label as already present), or — only when a real delegation
   candidate other than the owner exists — **Reassign to …**. They
   confirm, and only then does the app write to Jira, after
   re-checking that person's Jira permissions. When no candidate
   exists the panel states why Reassign is unavailable instead of
   silently omitting it.
5. The same answers are available in **Rovo Chat** ("How urgent is this
   request and why?") and the same five read-only tools are declared as an MCP
   server (`rovo:mcp` + `skill.md`) for other agents.

## The scoring model — published on purpose

Urgency & Business Impact Score (0–100). Every point is explainable; the
weights below are the weights in `src/triage.js`, and `check:claims`
fails if this table and the code ever drift apart.

| Signal | Points |
|---|---|
| Overdue | +40 |
| Due within 2 days | +30 |
| Due within 5 days | +15 |
| Blocks another open issue | +15 each (max +30) |
| Linked to a business goal | +20 |
| Discussion this week (2+ people) | +10 |

Levels: **High ≥ 70**, Medium ≥ 40, Low < 40. Done issues score 0.
The Bottleneck Flag is reported separately: an overloaded owner is an
execution risk, not a reason to call urgent work unimportant.

## Demo data — recreate it in about a minute

The panel contains a **Seed demo data (BIZOPS)** button that creates the
complete scenario from the demo video — 10 cross-functional issues plus 9
owner-workload issues (19 total), a hero issue scoring 70/100 High out of
the box (90 only after a human creates/links a goal in Atlas — the
seeder cannot create Goals, teams or demo people), and an owner carrying
12 seeded open items so the Bottleneck Flag fires. Re-running the seeder
only verifies/repairs the hero Blocks links; it does not top up a
partial seed. `JUDGES.md` walks through it with the numbers you should
see and the conditions they depend on.

## Testing instructions for judges

**Requires Atlassian Cloud site with Rovo enabled** for the agent and MCP
surfaces. The Jira panel works on any site, with or without Rovo.

1. Install the app from the installation link in the Devpost submission.
2. Open any Jira issue — the **Context Triage** panel appears. For the
   full scenario, follow `JUDGES.md` (seed BIZOPS, open the hero issue).
3. Rovo Chat: open the **Context Triage** agent (Browse agents) and try
   the conversation starters.
4. MCP in Rovo Studio: create a custom agent → Add tools → Connected apps
   → Context Triage.
5. MCP from a third-party client (optional): a site admin enables the
   tools under Admin → Apps → Sites → *your site* → Connected apps →
   Context Triage → Tools, then connect to
   `https://mcp.atlassian.com/forge/<appId>` (OAuth consent) and use
   `skill.md` from this repo.

## Honesty is a feature

- Every data source in the panel is labelled **read**, **empty** (read —
  genuinely nothing there), **unreadable** (missing scope, rate limit,
  timeout — with the reason), or **not attempted** (not needed on that
  run, e.g. team members when there is no bottleneck). The app never
  presents "could not read" or "not attempted" as "nothing exists" or
  as a proven scope, and truncated lists report their coverage.
- All reads run `asUser` and are permission-filtered: the app returns
  nothing the caller could not already see in Jira. Zero external egress —
  everything runs on Atlassian.
- The only write path is propose-then-confirm in the panel, guarded by a
  live permission re-check and re-validated against a fresh context
  bundle immediately before writing — a stale panel cannot write on
  aged-out evidence, and Reassign can only target a current delegation
  candidate. The Rovo agent and the MCP tools are read-only.
- An issue that cannot be read at all (wrong key, no Browse permission)
  shows no score and offers no writes, rather than a fabricated 0/100.
  Blocking finished work adds no points, and a done issue is never
  flagged for delegation.

## Development

Requires Node >= 22.23.4 (see `engines` in `package.json`). From a clean
clone, install first — `npm test` alone fails with `MODULE_NOT_FOUND`
because the seeder tests load `@forge/api`:

```bash
npm ci              # root dependencies (Forge SDK)
npm test            # 100 offline tests: scoring engine + BIZOPS smoke + honesty regressions
npm run check:claims  # re-verify document numbers/boundaries against the code
cd static/context-panel && npm ci && npm run build   # panel bundle
```

The offline tests use a synthetic fixture (`fixtures/bizops.json`,
hero 100/100 with goal + discussion) — they prove the scoring/assembly
logic, never live-site behaviour. They also include an offline
invocation harness (`test/mcp-invocation.test.js`) that runs the real
five action handlers and the panel write path against a stubbed Forge
transport with realistic Jira/Teamwork Graph payloads; that proves
handler wiring and write re-validation locally, and is explicitly not
a live MCP call. Live claims are dated screen observations listed in
`EVIDENCE.md`, with their proof level.

Status (re-verified on screen 17 Dec 2026; first proven 12–15 Dec): the panel is live on a Jira
site — seeded hero **70/100 High** ("Overdue", "Blocks 2 issues",
Bottleneck 12 open items vs threshold 10). Confirmed writes proven in
Jira: **Apply priority** changed an issue Medium → High, and **Add
label** persisted `triage-reviewed` after reload on KAN-22 (43/100
Medium when that write was proven on 14 Dec; the same issue re-scored
0/100 Low on 15 Dec as its urgency signals aged out, so 43 is a
historical write-proof number, not its current score). On Atlassian's official Forge demo site the **Context Triage
Rovo agent** answered the same hero from real data — score 70, same
reasons, same bottleneck and delegation candidates — with no context
pasted in. The production **installation link is active** (Distribution
→ Sharing) and the app shows Installed/Admin in Connected apps
(version 2.13.0); the **MCP tools exposure is Enabled** there. Not yet
verified, and therefore not claimed: an end-to-end MCP invocation from
a third-party MCP client (exposure Enabled is not an invocation), a
confirmed **Reassign** write (on the test site the only visible
assignee was the owner, so no candidate existed — the panel now
states that reason explicitly), a clean-site install-swap. Atlassian's FSRT static scanner (v0.1.0, all
seven scanners including secret-logging) ran on 15 Dec 2026 with zero
findings and no scan errors. `npm audit`
runs in CI on every push: panel **0 vulnerabilities** after the 12 Dec
fix; root keeps 7 moderate advisories, all transitive inside the
Atlassian Forge SDK (`@forge/manifest` and friends), none in app code.

## License

MIT — see `LICENSE`. Built by ALDI FERDIANSYAH for Codegeist 2026.
