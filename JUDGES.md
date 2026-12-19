# Judges' guide — Context Triage

Timed, click-by-click, with the numbers you should see. Total: about
10 minutes. If anything differs, the panel itself tells you why — see
"Reading the honesty labels" at the end.

**Requires Atlassian Cloud site with Rovo enabled** for Steps 5–6
(agent + MCP). Steps 1–4 (the panel) work on any site.

## Step 1 — Install (≈1 minute)

Install the app from the installation link in the Devpost submission and
approve the scopes. The app reads Jira work items and Teamwork Graph data
as you (permission-filtered) and writes only when you confirm an action
in the panel.

## Step 2 — Seed the demo data (≈60–90 seconds)

1. If you can create projects, create (or open) one with key **BIZOPS**.
   If not, open any issue in a project you can browse — the seeder falls
   back to that project when BIZOPS is not visible to you, and says so.
2. Open any issue there and open the **Context Triage** panel.
3. Click **Seed demo data (BIZOPS)** and confirm. Nineteen issues appear
   (10 scenario + 9 owner-workload), labelled `bizops-seed`, and prints a
   checklist including whether the hero Blocks links were verified by
   re-reading the hero. Clicking again never duplicates: it only
   verifies/repairs those links and reports how many of the 19 seeded
   issues it found — it does not top up a partial seed or reset due
   dates/priorities, so delete the `bizops-seed` issues and re-seed if
   you want the pristine scenario back.
4. Optional, and manual because Atlassian Goals live outside Jira and
   the seeder cannot create them: in Atlas, create a **Q4 Revenue
   Launch** goal if none exists, then link the hero issue to it. Until
   you do, the hero scores 70 — still High. With the goal linked it
   scores 90; a second person commenting within 7 days brings it to 100.
5. On a fresh site the demo people (Maya Chen, etc.) do not exist, so
   the hero + workload issues are assigned to **you** (the seeding user)
   and the Bottleneck Flag reproduces with 12 seeded open items. Other
   demo issues stay unassigned; the score does not depend on them.

## Step 3 — The hero issue (≈2 minutes)

Open the hero issue (the first seeded issue, *Approve enterprise contract redlines…*) — *"Approve enterprise contract redlines for the Q4
launch"* — and read the panel top to bottom. You should see:

- **Urgency & Business Impact: 70/100 (High)** out of the box — reasons
  include "Overdue by 2 days" and "Blocks 2 issues"; 90 after Step 2.4
  adds "Linked to goal Q4 Revenue Launch".
- **Business goals impacted** — honestly empty until you link a goal
  in Step 2.4; the panel says "No linked business goals" rather than
  inventing one.
- **Blocks**: the next two seeded issues (the seed checklist prints
  their exact keys — keys depend on your project). Only open blocked
  issues add points; completing one lowers the hero score honestly.
- A **Bottleneck** notice: the owner carries 12 seeded open items
  (threshold 10; more if the seeding user already had open work, and
  the Teamwork Graph may need a short indexing lag after seeding —
  refresh the panel if the count looks low). Delegation candidates appear when the owner belongs
  to an Atlassian team whose members' loads can be read; on a
  single-user site the flag shows without candidates and the panel
  states explicitly why Reassign is unavailable (no teammate other
  than the current owner) rather than inventing people.

## Step 4 — Confirmed write actions (≈1 minute)

On the hero (70/100 High, priority Medium) click **Apply priority:
High** or **Add label triage-reviewed**. Both write paths are proven on
our site (Apply priority Medium→High on 12 Dec; Add label persisted on
KAN-22 on 14 Dec) — the hero uses the same confirmed path. The panel offers each write only when it is
actually recommended: an issue already at its recommended priority
shows **Keep priority** with the reason instead of an Apply button,
and an issue already carrying `triage-reviewed` shows the label as
already present instead of offering a duplicate write. **Reassign to …** appears only
when a real delegation candidate other than the current owner exists;
if none exists, the panel prints the reason Reassign is unavailable
instead of omitting it silently (its live write was proven on
18 Dec on our second site: MSD-36 reassigned to Mitch Davis,
persisted after reload). Nothing is written yet: a confirmation
appears first. Confirm, and the change is made in Jira — after the app
re-checks your permissions and re-validates the action against a fresh
read of the issue, so a stale panel cannot write on aged-out evidence. While that check is running the panel says
"Checking write permissions…"; only a completed check that returns
false is reported as `EDIT_ISSUES`/`ASSIGN_ISSUES` missing, with the
buttons disabled and the reason shown instead of failing silently.

## Step 5 — Rovo agent (≈2 minutes)

Open Rovo Chat → Browse agents → **Context Triage**. Try:

Use the hero key the seed checklist printed:

- "How urgent is <hero key> and why? Who is involved, and is the owner overloaded?"
- "Which teams and stakeholders are involved in <hero key>?"
- "Who on the owner's team can take <hero key>?"

Answers cite the same score and reasons as the panel — one engine,
three surfaces.

## Step 6 — MCP (≈2 minutes)

- **Rovo Studio:** create a custom agent → Add tools → Connected apps →
  Context Triage. Ask it for a priority briefing.
- **Third-party client (optional):** as site admin, enable the tools
  under Admin → Apps → Sites → *your site* → Connected apps → Context
  Triage → Tools (on our site this exposure already shows **Enabled**,
  and the Suggest priority tool was invoked live via Rovo Studio
  Connected apps on 18 Dec; on 19 Dec VS Code for Web completed Atlassian OAuth against the endpoint and listed all five tools as Running, and later on 19 Dec our own third-party MCP client invoked suggest-priority for KAN-21 live (15/Low, bottleneck active); that invocation result is dated in README/EVIDENCE.md), then
  connect your MCP client to
  `https://mcp.atlassian.com/forge/<appId>` and hand it `skill.md` from
  the repository.

## Reading the honesty labels

- Source pills (top right of the panel): ✓ read, ○ read but genuinely
  empty, ✗ could not be read (hover for the reason — missing graph
  scope, rate limit, timeout), – not attempted on this run. The Graph
  pill shows the worst status across the graph sources. ✗/– are never
  disguised as "no data" or as a proven scope.
- The small print under *Stakeholders & team capacity* is the **scope
  ledger**: per Teamwork Graph scope, ✓ proven readable on this exact
  run, ✗ unreadable, – not attempted.
- A yellow banner ("results may be incomplete") appears whenever any
  source failed, so a partial answer is always labelled as partial.
