# Support — Context Triage

Context Triage is an Atlassian Forge app built by Aldi Ferdiansyah for
Codegeist 2026. It runs entirely inside your Atlassian Cloud site.

## How to get help

Open an issue in this repository:
https://github.com/ALDI19999/context-triage/issues

Please include:

- What you clicked or asked, and on which issue key
- What the panel or agent showed (the exact score and reasons help a lot)
- What you expected instead

Do not paste private issue content you would not publish — the score,
reasons, and issue structure are enough to debug almost everything.

## Common questions

- **The panel says the score is Medium but the issue feels urgent.**
  The score is deterministic and its weights are published in the
  README and in the panel ("How this score is calculated"). A missing
  due date is labelled on the issue header; unreadable graph sources
  are labelled unreadable with the reason instead of guessed.
- **The Rovo agent does not appear on my site.** The agent needs Rovo
  enabled on the site. On a site where the app was installed before
  Rovo was activated, reinstalling the app re-registers the agent
  (Atlassian support workaround for missing Forge Rovo agents).
- **Demo data.** The optional seeder creates 19 clearly labelled
  sample issues (`bizops-seed`) and prints a verification checklist.
  Delete them any time by searching that label.
- **Data and privacy.** See [PRIVACY.md](PRIVACY.md): no storage, no
  external services, everything read as the interacting user.

## Response expectations

This is a solo hackathon project, not a commercial product with an
SLA. Issues are read and answered on a best-effort basis, fastest
during Codegeist judging.
