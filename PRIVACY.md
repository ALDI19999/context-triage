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
  sample issues (`bizops-seed`) in project BIZOPS, or in the project of
  the issue you opened the panel from when BIZOPS is not visible to
  you. Re-running it only verifies/repairs the Blocks links between
  those seeded issues; it does not modify other issues.
- **Personal data:** the app stores no personal data. Names and
  workloads shown in the panel are read live from Jira/Teamwork Graph
  under the viewer's own permissions and discarded when the panel
  closes.

Questions: see [SUPPORT.md](SUPPORT.md) or open an issue in this
repository.
