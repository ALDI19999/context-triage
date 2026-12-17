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
const { normalizeIssueKey, validateWriteAction } = require('./actions');
const jira = require('./jira');
const { seedBizops } = require('./seed');

const resolver = new Resolver();

resolver.define('getIssueContext', async (req) => {
  const issueKey = normalizeIssueKey(
    (req.payload && req.payload.issueKey) || issueKeyFromPayload(req, null),
  );
  if (!issueKey) throw new Error('a valid issueKey is required (for example KAN-22)');
  return fetchContext(issueKey, req);
});

resolver.define('getWritePermissions', async (req) => {
  // Panel-side pre-check (D34): Apply buttons render disabled with a reason
  // when the caller lacks permission, instead of failing on the last click.
  const issueKey = normalizeIssueKey(req.payload && req.payload.issueKey);
  if (!issueKey) throw new Error('a valid issueKey is required (for example KAN-22)');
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
  const payload = req.payload || {};
  const issueKey = normalizeIssueKey(payload.issueKey);
  const { action, priorityName, assigneeAccountId, confirmed } = payload;
  const label = payload.label || 'triage-reviewed';
  if (!issueKey || !action) throw new Error('a valid issueKey and action are required');
  if (!['setPriority', 'addLabel', 'reassign'].includes(action)) {
    throw new Error(`Unknown action: ${action}`);
  }
  if (confirmed !== true) {
    throw new Error('Write refused: a human must confirm this action in the panel first');
  }
  if (
    action === 'setPriority' &&
    !['Lowest', 'Low', 'Medium', 'High', 'Highest'].includes(priorityName)
  ) {
    throw new Error('priorityName must be one of Lowest, Low, Medium, High, Highest');
  }
  if (action === 'addLabel' && !/^[A-Za-z0-9][A-Za-z0-9_-]{0,49}$/.test(label)) {
    throw new Error('label must be 1-50 chars of letters, digits, dash or underscore (no spaces)');
  }
  if (
    action === 'reassign' &&
    (!assigneeAccountId || typeof assigneeAccountId !== 'string' || assigneeAccountId.length > 128)
  ) {
    throw new Error('a valid assigneeAccountId is required for reassign');
  }

  const needed = action === 'reassign' ? 'ASSIGN_ISSUES' : 'EDIT_ISSUES';
  const perms = await jira.myPermissions(issueKey, needed);
  if (!perms[needed]) {
    throw new Error(`Write refused: you do not have the ${needed} permission on ${issueKey}`);
  }

  // Re-validate against a fresh bundle: a stale panel must not write on
  // aged-out evidence, and Reassign may only target a current delegation
  // candidate (src/actions.js validateWriteAction).
  const bundle = await fetchContext(issueKey, req);
  const verdict = validateWriteAction(bundle, {
    action,
    priorityName,
    label,
    assigneeAccountId,
  });
  if (!verdict.ok) throw new Error(verdict.reason);

  if (action === 'setPriority') {
    await jira.setPriority(issueKey, priorityName);
    return { applied: true, action, issueKey, priorityName };
  }
  if (action === 'addLabel') {
    await jira.addLabel(issueKey, label);
    return { applied: true, action, issueKey, label };
  }
  await jira.reassign(issueKey, assigneeAccountId);
  return { applied: true, action, issueKey, assigneeAccountId };
});

exports.handler = resolver.getDefinitions();

/* ---- Rovo agent actions + MCP tools (identical handlers, all GET) ---- */

/**
 * Read one declared action input from an invocation payload. The
 * documented shape is top-level (`const { issueKey } = payload`, Forge
 * Rovo MCP tutorial) and that always wins; `payload.inputs.<name>` is
 * accepted defensively so a wrapping invocation layer can never turn a
 * supplied key into a spurious "no issue key was given" answer.
 */
function actionInput(payload, name) {
  if (!payload || typeof payload !== 'object') return undefined;
  if (payload[name] !== undefined) return payload[name];
  const inputs = payload.inputs;
  return inputs && typeof inputs === 'object' ? inputs[name] : undefined;
}

async function actionContext(payload, explicitKey) {
  const rawKey = issueKeyFromPayload(payload, explicitKey);
  if (!rawKey) {
    return { notes: ['No issue key was given and no issue is open on screen — ask the user which issue they mean.'] };
  }
  const issueKey = normalizeIssueKey(rawKey);
  if (!issueKey) {
    return {
      notes: [`"${rawKey}" is not shaped like a Jira issue key (for example KAN-22) — ask the user to check it. No score was computed.`],
    };
  }
  const bundle = await fetchContext(issueKey, payload);
  if (bundle.issueError) {
    // Never hand an agent a fabricated 0/100 for an unreadable issue.
    return { issue: { key: issueKey }, notes: bundle.notes };
  }
  return bundle;
}

exports.getIssueContext = async (payload) => actionContext(payload, actionInput(payload, 'issueKey'));

exports.findRelatedIssues = async (payload) => {
  const bundle = await actionContext(payload, actionInput(payload, 'issueKey'));
  if (!bundle.issue || !bundle.triage) return bundle;
  return { issue: bundle.issue, related: bundle.related, notes: bundle.notes };
};

exports.whoIsInvolved = async (payload) => {
  const bundle = await actionContext(payload, actionInput(payload, 'issueKey'));
  if (!bundle.issue || !bundle.triage) return bundle;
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
  const rawPerson = actionInput(payload, 'person');
  const person = typeof rawPerson === 'string' ? rawPerson.trim() : '';
  let accountId = payload && payload.context && payload.context.accountId;
  let displayName = null;
  if (person) {
    let users;
    try {
      users = await jira.findUsers(person);
    } catch (err) {
      return {
        notes: [`User search for "${person}" could not be read (${String((err && err.message) || err)}) — no workload is reported rather than a guessed one.`],
      };
    }
    if (!users || users.length === 0) {
      return { notes: [`No Jira user matched "${person}" — check the name or email.`] };
    }
    const query = person.toLowerCase();
    const exact = users.filter(
      (u) =>
        (u.displayName && u.displayName.toLowerCase() === query) ||
        (u.emailAddress && u.emailAddress.toLowerCase() === query),
    );
    if (exact.length !== 1 && users.length > 1) {
      return { notes: [`"${person}" matches ${users.length} people: ${users.map((u) => u.displayName).join(', ')}. Ask which one (an exact name or email resolves it).`] };
    }
    const chosen = exact[0] || users[0];
    accountId = chosen.accountId;
    displayName = chosen.displayName;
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
  const bundle = await actionContext(payload, actionInput(payload, 'issueKey'));
  if (!bundle.issue || !bundle.triage) return bundle;
  return {
    issue: bundle.issue,
    triage: bundle.triage,
    actions: bundle.actions,
    delegation: bundle.delegation,
    reassign: bundle.reassign,
    notes: bundle.notes,
  };
};
