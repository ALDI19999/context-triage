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
  // Fallback target: the project of the issue this panel was opened from,
  // used when BIZOPS is not visible to the seeding user (seed.js).
  const contextIssueKey =
    req.context &&
    req.context.extension &&
    req.context.extension.issue &&
    req.context.extension.issue.key;
  const issueKey = (req.payload && req.payload.issueKey) || contextIssueKey || '';
  const fallbackProjectKey = String(issueKey).split('-')[0] || null;
  return seedBizops(projectKey, fallbackProjectKey);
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
    if (!['Lowest', 'Low', 'Medium', 'High', 'Highest'].includes(priorityName)) {
      throw new Error('priorityName must be one of Lowest, Low, Medium, High, Highest');
    }
    await jira.setPriority(issueKey, priorityName);
    return { applied: true, action, issueKey, priorityName };
  }
  if (action === 'addLabel') {
    const value = label || 'triage-reviewed';
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,49}$/.test(value)) {
      throw new Error('label must be 1-50 chars of letters, digits, dash or underscore (no spaces)');
    }
    await jira.addLabel(issueKey, value);
    return { applied: true, action, issueKey, label: value };
  }
  if (action === 'reassign') {
    if (!assigneeAccountId || typeof assigneeAccountId !== 'string' || assigneeAccountId.length > 128) throw new Error('a valid assigneeAccountId is required for reassign');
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
    reassign: bundle.reassign,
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
    if (users.length > 1 && !users.some((u) => u.displayName && u.displayName.toLowerCase() === String(person).toLowerCase())) {
      return { notes: [`"${person}" matches ${users.length} people: ${users.map((u) => u.displayName).join(', ')}. Ask which one.`] };
    }
    const exact = users.find((u) => u.displayName && u.displayName.toLowerCase() === String(person).toLowerCase()) || users[0];
    accountId = exact.accountId;
    displayName = exact.displayName;
  }
  if (!accountId) return { notes: ['Could not determine whose work to list.'] };
  const { twgAll, Q, userAri, isDoneWorkItem } = require('./twg');
  const notes = [];
  let work = { items: [], coverage: null };
  try {
    work = await twgAll(
      'atlassianUserAssignedJiraWorkItems',
      Q.assignedWorkItems,
      { userId: userAri(accountId) },
      'contexttriage_assignedWorkItems',
    );
  } catch (err) {
    notes.push(`Assigned work could not be read (${String((err && err.message) || err)}) — the list may be incomplete`);
  }
  let teams = [];
  try {
    const teamsData = await twgAll(
      'atlassianUserInTeams',
      Q.userTeams,
      { userId: userAri(accountId) },
      'contexttriage_userTeams',
    );
    teams = (teamsData.items || []).map((t) => t.displayName);
  } catch (err) {
    notes.push(`Teams could not be read (${String((err && err.message) || err)}) — the answer may be incomplete`);
  }
  const openItems = (work.items || []).filter((w) => !isDoneWorkItem(w));
  if (work.coverage && work.coverage.truncated) notes.push('The work list was cut off — the count may be incomplete');
  return {
    person: displayName || 'the asking user',
    openItems: openItems.map((w) => ({
      key: w.key,
      summary: w.summary,
      status: (w.status && w.status.name) || '',
      webUrl: w.webUrl || null,
    })),
    openCount: openItems.length,
    teams,
    coverage: work.coverage,
    notes,
  };
};

exports.suggestPriority = async (payload) => {
  const bundle = await actionContext(payload, payload && payload.issueKey);
  if (!bundle.issue) return bundle;
  return {
    issue: bundle.issue,
    triage: bundle.triage,
    actions: bundle.actions,
    delegation: bundle.delegation,
    reassign: bundle.reassign,
    notes: bundle.notes,
  };
};
