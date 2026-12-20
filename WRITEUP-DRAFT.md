# Context Triage — Devpost write-up

> Panel 70/100, Apply priority + Add label confirmed writes and Rovo
> agent verified on screen (12–14 Dec 2026); installation link active,
> MCP tools exposure Enabled 14 Dec, Reassign write proven 18 Dec, and
> third-party MCP invocation proven 19 Dec (KAN-21), fresh-site install
> via the judge link proven 20 Dec on a new Free site in our own
> account (seeded 19, hero 70/High, write persisted). An other-org
> clean-site install-swap is NOT proven and is not claimed. Numbers checked;
> `npm run check:claims` in the repo re-verifies the test count.
> Target length: 900–1,200 words (2025 winners' median was 741; the
> Business Teams winner ran about 1,100).

## Inspiration

Every cross-functional team has the same invisible failure. A request
lands in Jira — "approve the enterprise contract redlines", "sign off
the launch discount", "clear the vendor security review" — and it looks
like one small task. It is not. It is two days overdue, it blocks two
launch tasks owned by other teams, it belongs to the quarter's biggest
revenue goal, and its owner already carries twelve open items. None of
that is visible on the issue. So the request waits, the launch slips,
and someone discovers the bottleneck in a status meeting three weeks
later.

Project and portfolio tools show you *your* queue. Nobody shows the
person looking at one request the whole picture: what it connects to,
who is involved, whether the owner can actually absorb it, and what
should happen first. We built the app we kept wishing existed during
every launch we have ever run.

## What it does

Context Triage is a Forge app for Jira that answers four questions on
every issue, live:

1. **How urgent is this, exactly?** A deterministic Urgency & Business
   Impact score (0–100) computed from published signals — due date,
   blockers, linked Atlassian Goals, recent discussion — with the
   reasons printed next to the number. No LLM in the scoring path, so
   the same issue always gets the same score, and anyone can audit why.
2. **What does it connect to?** Issues it blocks and is blocked by, the
   business goals it serves, and the owner's other open work, assembled
   from Jira and the Teamwork Graph.
3. **Who is involved — and can they cope?** Owner, requester, recent
   commenters, the owner's teams and open-work count. When the owner
   passes ten open items, a separate **Bottleneck Flag** appears: it
   never lowers the urgency (urgent work stays urgent), it recommends
   delegation — and, when the owner has readable teammates, names up to
   two lightest among those probed (at most six) who could take it; on
   a single-user site it says why no candidate exists instead of
   inventing one.
4. **What happens next?** A human clicks Apply priority or Add label
   — or Reassign, offered only when a real delegation candidate other
   than the owner exists; when none exists the panel says why instead
   of silently omitting it — confirms, and only then does the app
   write, after re-checking that person's Jira permissions.
   Propose-then-confirm, always. Apply priority and Add label are
   proven writes on our site; Reassign was proven live on 18 Dec on
   our second site (MSD-36 moved to Mitch Davis and persisted after
   reload), while on our single-team site the panel states why no
   candidate exists.

The same engine answers in **Rovo Chat**: asked only "How urgent is
MSD-19 and why? Who is involved, and is the owner overloaded?", the
Context Triage agent returned score 70, the same reasons, the same
12-vs-10 bottleneck and the same delegation candidates as the panel —
from live data, nothing pasted in. The same five read-only tools are
also declared as an **MCP server** (`rovo:mcp`, documented in
`skill.md`) so other agents consume identical triage; the tools
exposure is Enabled in Connected apps, and on 18 Dec a Rovo Studio
custom agent invoked the Suggest priority tool via Connected apps
(MSD-19: 70/High, same reasons); an end-to-end invocation from a
third-party MCP client returned a live result on 19 Dec (our own
client, OAuth consent, suggest-priority for KAN-21: 15/Low, bottleneck
active). On 20 Dec the judge installation link installed the app on a brand-new Free site in our own account and the seeder rebuilt the scenario there (19 issues, hero 70/High, Apply priority persisted); an other-org clean-site install-swap is not claimed here. One engine behind the panel and the
agent (same bundle, same score, verified live); the MCP tools declare
the same handlers.

Judges never face an empty app: a one-click seeder in the panel
rebuilds the complete demo scenario — ten cross-functional issues plus nine
owner-workload issues, a hero issue scoring High, and an overloaded
owner whose Bottleneck Flag really fires — in about a minute. `JUDGES.md` in the repo lists the
exact numbers you should see.

## How we built it

Forge throughout: a Custom UI (React) issue panel, a resolver and five
read-only actions shared verbatim between the Rovo agent and the
`rovo:mcp` module, and curated Teamwork Graph queries for goals, teams,
comments and workloads. The scoring engine is a pure function with
100 automated tests that run offline; a `check:claims` script
fails if the test count, scoring weights, seed arithmetic or evidence
boundaries in the submission documents drift from the code. Live-site
numbers are dated screen observations, not script-verified.

Two engineering choices are deliberate. First, **honesty as a data
model**: every source is labelled read, genuinely empty, or unreadable
(with the reason), truncated lists report their coverage, and a scope
ledger in the panel shows which graph scopes were actually read on
that run — because the Teamwork Graph's failure mode is silence, and
an app that cannot tell "nothing there" from "could not look" will
lie to its users. The same rule covers the issue itself: an unreadable
issue shows no score at all rather than a fabricated 0/100, blocking
finished work adds no points, and every confirmed write is
re-validated against a fresh read before it lands. Second, **bounded fan-out**: graph calls carry a
six-second budget, capped paging and isolated retries, keeping every
action far below Rovo's response ceiling on real data.

Runs on Atlassian — zero external egress, all reads `asUser` and
permission-filtered.

## Challenges we ran into

The Teamwork Graph fails quietly in at least four ways: HTTP 200
responses carrying errors, missing scopes returning empty results
without a word, rate limits returning zero rows instead of an error,
and short pages that still claim a next page exists. Each one
initially looked like "no data" in our panel; the source-status model
and scope ledger exist because of those afternoons. Rovo's practical
response ceiling (well below the documented function limit) forced
the fan-out budget: delegation probing touches at most six teammates,
one page each, and only when a bottleneck is actually suspected.

## Accomplishments that we're proud of

- A triage decision a manager can defend in the room: score, reasons,
  and the delegation maths all on one screen, reproducible by anyone.
- What chat-only triage tools list as future work — an in-issue panel,
  confirmed priority/label writes, workload-aware delegation ranking —
  shipped in one app, in this sprint, by a solo builder. (The Reassign
  write is implemented; its live proof still needs a site with a real
  second assignee.)
- A demo a judge can recreate from scratch in about a minute — hero
  70/100 High and the bottleneck out of the box, with the goal link
  (90) as the one manual Atlas step the seeder cannot do.

## What we learned

Context is not a summary. A paragraph about an issue is easy; a
decision — with the capacity maths and the write path to act on it —
is the product. We also learned to distrust silent success: in
graph-shaped systems, "empty" is a claim that has to be earned.

## What's next

Persisted-query traversals for deeper dependency chains, a weekly
escalation digest agent built on the same MCP tools, and a Confluence
surface that turns the week's bottlenecks into a pre-meeting brief.

## For judges

Installation link and full timed walkthrough: see `JUDGES.md` in the
repository. Requires an Atlassian Cloud site with Rovo enabled for the
agent and MCP surfaces; the panel works without Rovo. Three questions
to try in Rovo Chat: "How urgent is <hero key> and why?", "Who is
involved in <hero key>?", "Is the owner of <hero key> overloaded, and
who can take it?" — the seeder prints the hero key for your site.
