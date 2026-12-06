# Privacy — Context Triage

Context Triage runs entirely on Atlassian Forge. It has no backend of
its own and sends no data to any external service.

- **What it reads:** Jira issue fields (summary, status, priority, due
  date, assignee, reporter, issue links), and Teamwork Graph data
  (comments, goals, team membership, assigned work items) — always
  through Atlassian APIs, always **as the user who is interacting with
  the app** (`asUser`), so every result is filtered by that user's
  existing Jira permissions. The app can never show a user something
  they could not already open in Jira themselves.
- **What it stores:** nothing. The app is stateless by design; no issue
  content, user data, or graph results are persisted anywhere.
- **What it writes:** only what a user explicitly confirms in the
  panel — setting an issue's priority, adding the `triage-reviewed`
  label, or reassigning an issue. Each write re-checks the confirming
  user's Jira permissions first. The Rovo agent and the MCP tools are
  read-only.
- **Demo data:** the optional BIZOPS seeder creates clearly labelled
  sample issues (`bizops-seed`) in a project you choose. It never
  touches existing issues.

Questions: open an issue in this repository.
