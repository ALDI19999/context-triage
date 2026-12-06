'use strict';

/**
 * Context Triage — Forge entry points.
 *
 * Surfaces (one engine, three doors — DESIGN.md §6.3):
 * - Panel resolver: getIssueContext, applyTriageAction, seedBizops.
 * - Rovo agent actions (all GET, read-only): the five handlers below.
 * - MCP tools: the SAME five actions, exposed via the `rovo:mcp` module.
 *
 * Write policy (BEDAH-GITHUB.md D29, official propose-then-confirm pattern):
 * the only write path is applyTriageAction, it refuses to run without an
 * explicit human confirmation flag, and it re-checks the caller's Jira
 * permissions immediately before writing (D34). The agent can propose;
 * only a person at the panel can apply.
 *
 * Action input lesson (BEDAH-GITHUB.md J1): Rovo action inputs arrive
 * TOP-LEVEL on the first handler argument, not under `payload.inputs`.
 */

const Resolver = require('@forge/resolver').default;
const { fetchContext, issueKeyFromPayload } = require('./context');
const jira = require('./jira');
const { seedBizops } = require('./seed');

const resolver = new Resolver();

resolver.define('getIssueContext', async (req) => {
  const issueKey = (req.payload && req.payload.issueKey) || issueKeyFromPayload(req, null);
  if (!issueKey) throw new Error('issueKey is required');
  return fetchContext(issueKey, req);
});

resolver.define('getWritePermissions', async (req) => {
  // Panel-side pre-check (D34): Apply buttons render disabled with a reason
  // when the caller lacks permission, instead of failing on the last click.
  const issueKey = req.payload && req.payload.issueKey;
  if (!issueKey) throw new Error('issueKey is required');
  return jira.myPermissions(issueKey, 'EDIT_ISSUES,ASSIGN_ISSUES');
});

resolver.define('seedBizops', async (req) => {
  const projectKey = (req.payload && req.payload.projectKey) || 'BIZOPS';
  return seedBizops(projectKey);
});

resolver.define('applyTriageAction', async (req) => {
  const { issueKey, action, priorityName, label, assigneeAccountId, confirmed } = req.payload || {};
  if (!issueKey || !action) throw new Error('issueKey and action are required');
  if (confirmed !== true) {
    throw new Error('Write refused: a human must confirm this action in the panel first');
  }

  const needed =
    action === 'reassign' ? 'ASSIGN_ISSUES' : 'EDIT_ISSUES';
  const perms = await jira.myPermissions(issueKey, needed);
  if (!perms[needed]) {
    throw new Error(`Write refused: you do not have the ${needed} permission on ${issueKey}`);
  }

  if (action === 'setPriority') {
    if (!priorityName) throw new Error('priorityName is required for setPriority');
    await jira.setPriority(issueKey, priorityName);
    return { applied: true, action, issueKey, priorityName };
  }
  if (action === 'addLabel') {
    const value = label || 'triage-reviewed';
    await jira.addLabel(issueKey, value);
    return { applied: true, action, issueKey, label: value };
  }
  if (action === 'reassign') {
    if (!assigneeAccountId) throw new Error('assigneeAccountId is required for reassign');
    await jira.reassign(issueKey, assigneeAccountId);
    return { applied: true, action, issueKey, assigneeAccountId };
  }
  throw new Error(`Unknown action: ${action}`);
});

exports.handler = resolver.getDefinitions();

/* ---- Rovo agent actions + MCP tools (identical handlers, all GET) ---- */

async function actionContext(payload, explicitKey) {
  const issueKey = issueKeyFromPayload(payload, explicitKey);
  if (!issueKey) {
    return { notes: ['No issue key was given and no issue is open on screen — ask the user which issue they mean.'] };
  }
  return fetchContext(issueKey, payload);
}

exports.getIssueContext = async (payload) => actionContext(payload, payload && payload.issueKey);

exports.findRelatedIssues = async (payload) => {
  const bundle = await actionContext(payload, payload && payload.issueKey);
  if (!bundle.issue) return bundle;
  return { issue: bundle.issue, related: bundle.related, notes: bundle.notes };
};

exports.whoIsInvolved = async (payload) => {
  const bundle = await actionContext(payload, payload && payload.issueKey);
  if (!bundle.issue) return bundle;
  return {
    issue: bundle.issue,
    assignee: bundle.issue.assignee,
    reporter: bundle.issue.reporter,
    people: bundle.people,
    goals: bundle.goals,
    delegation: bundle.delegation,
    bottleneck: bundle.triage.bottleneck,
    notes: bundle.notes,
  };
};

exports.whatIsPersonWorkingOn = async (payload) => {
  const person = payload && payload.person;
  let accountId = payload && payload.context && payload.context.accountId;
  let displayName = null;
  if (person) {
    const users = await jira.findUsers(person);
    if (!users || users.length === 0) {
      return { notes: [`No Jira user matched "${person}" — check the name or email.`] };
    }
    accountId = users[0].accountId;
    displayName = users[0].displayName;
  }
  if (!accountId) return { notes: ['Could not determine whose work to list.'] };
  const { twgAll, Q, userAri } = require('./twg');
  const work = await twgAll(
    'atlassianUserAssignedJiraWorkItems',
    Q.assignedWorkItems,
    { userId: userAri(accountId) },
    'contexttriage_assignedWorkItems',
  );
  const teamsData = await require('./twg').twg(
    Q.userTeams,
    { userId: userAri(accountId) },
    'contexttriage_userTeams',
  );
  return {
    person: displayName || 'the asking user',
    openItems: (work.items || []).map((w) => ({
      key: w.key,
      summary: w.summary,
      status: (w.status && w.status.name) || '',
      webUrl: w.webUrl || null,
    })),
    openCount: (work.items || []).length,
    teams: ((teamsData && teamsData.atlassianUserInTeams) || []).map((t) => t.displayName),
    coverage: work.coverage,
    notes: work.coverage && work.coverage.truncated ? ['The work list was cut off — the count may be incomplete'] : [],
  };
};

exports.suggestPriority = async (payload) => {
  const bundle = await actionContext(payload, payload && payload.issueKey);
  if (!bundle.issue) return bundle;
  return {
    issue: bundle.issue,
    triage: bundle.triage,
    delegation: bundle.delegation,
    notes: bundle.notes,
  };
};
