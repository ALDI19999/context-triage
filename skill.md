# Context Triage — MCP skill

Context Triage is a Forge app for Jira (Apps for Business Teams). It answers
what a cross-functional request connects to, who is involved, whether its
owner is overloaded, and what to do first — using Jira data and the
Atlassian Teamwork Graph. All tools are read-only; writes happen only
through human-confirmed buttons in the app's Jira panel.

## Tools

- `get-issue-context(issueKey?)` — the full context bundle for one issue:
  summary, status, due date, linked issues, goals, people, priority score.
- `find-related-issues(issueKey?)` — issues this one blocks, issues
  blocking it, other links, and the owner's other open work.
- `who-is-involved(issueKey?)` — owner, requester, commenters from the last
  90 days, the owner's teams and open-work count, delegation candidates
  when the owner is overloaded, and linked business goals.
- `what-is-person-working-on(person?)` — a person's open work items and
  teams. Omit `person` for the calling user.
- `suggest-priority(issueKey?)` — a deterministic urgency & business impact
  score (0–100) with human-readable reasons, plus a separate bottleneck
  flag. The scoring weights are published in the project README.

## Multi-step scenarios

- **Weekly ops escalation briefing:** call `what-is-person-working-on` for
  each team lead, then `suggest-priority` on their highest-risk items, and
  summarise only items scored High or carrying a bottleneck flag.
- **Pre-assignment capacity check:** before assigning new intake, call
  `who-is-involved` on a similar existing request — if the natural owner
  is flagged as a bottleneck, propose the returned delegation candidates
  instead of piling on.
- **Launch readiness sweep:** for each launch-blocking issue, call
  `find-related-issues` and report anything still blocked, with owners.

## Rules

- `issueKey` is optional: when omitted, the tool uses the issue open on
  screen (Rovo context). Outside Rovo, always pass an explicit key.
  Likewise pass an explicit `person` to `what-is-person-working-on`
  outside Rovo; omitting it only means "the asking user" where the
  caller context carries an account.
- Never present an empty result as "nothing exists": if a tool reports a
  source could not be read, say the answer may be incomplete. A truncated
  list (`coverage.truncated`, or a candidate with `openCountTruncated`)
  is a floor, not an exact count — say so.
- The bottleneck flag never lowers an issue's urgency score. Report both.
- If `reassign.available` is false, report `reassign.reason` verbatim;
  never invent a delegation candidate other than the returned ones.
- All data is permission-filtered for the calling user (`asUser` reads);
  the tools return nothing the caller could not already see in Jira.
