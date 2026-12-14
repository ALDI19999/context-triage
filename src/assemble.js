'use strict';

/**
 * Context bundle assembly — PURE (no Forge imports, unit-testable).
 *
 * This is the single source of truth (DESIGN.md §6.3): the Jira panel, the
 * Rovo agent actions, and the MCP tools all render from this one bundle, so
 * panel and Rovo render the same bundle by construction; the MCP tools
 * declare the same handlers (invocation not yet proven live — README).
 *
 * Honesty contract (BEDAH-LIVE.md D26, BEDAH-GITHUB.md D26/D27):
 * - Every source is labelled 'read', 'empty' (read — genuinely nothing
 *   there), or 'unreadable' (scope missing, rate limit, timeout — with the
 *   reason). An unreadable source is never presented as an empty one.
 * - When paging is cut off, coverage is reported ("showing 25 of 61" style)
 *   instead of hidden.
 * - `scopeLedger` records which Teamwork Graph scopes were proven readable
 *   on this run, and names the ones that were not.
 */

const { scoreIssue } = require('./triage');
const { recommendPriority, labelAction, normalizeLabels } = require('./actions');
const { isDoneWorkItem } = require('./twg-queries');

const GRAPH_SCOPES = [
  { key: 'issue', scope: 'read:graph:issue:jira', source: 'assignedWork' },
  { key: 'issue-status', scope: 'read:graph:issue-status:jira', source: 'assignedWork' },
  { key: 'issue-comment', scope: 'read:graph:issue-comment:jira', source: 'comments' },
  { key: 'goal', scope: 'read:graph:goal:atlassian', source: 'goals' },
  { key: 'user', scope: 'read:graph:user:atlassian', source: 'teams' },
  { key: 'team', scope: 'read:graph:team:atlassian', source: 'teamMembers' },
];

function sourceStatus(result) {
  // Not attempted is its own state: a source we never probed (team members
  // when there is no bottleneck, workload when unassigned) must not be
  // reported as read/empty, and must not claim its scope was proven.
  if (!result || result.notAttempted) {
    return { status: 'not-attempted', reason: (result && result.notAttempted) || 'not attempted on this run' };
  }
  if (result.error) return { status: 'unreadable', reason: result.error };
  const items = result.items || [];
  return items.length > 0
    ? { status: 'read', count: items.length }
    : { status: 'empty', count: 0 };
}

function countRecentDistinctCommenters(comments, now, days = 7) {
  const since = now.getTime() - days * 86400000;
  const people = new Set();
  for (const c of comments || []) {
    const t = Date.parse(c.createdAt || '');
    if (!Number.isNaN(t) && t >= since && c.author && c.author.accountId) {
      people.add(c.author.accountId);
    }
  }
  return people.size;
}

function topCommenters(comments, limit = 5) {
  const byPerson = new Map();
  for (const c of comments || []) {
    if (!c.author || !c.author.accountId) continue;
    const entry = byPerson.get(c.author.accountId) || { name: c.author.name, accountId: c.author.accountId, count: 0 };
    entry.count += 1;
    byPerson.set(c.author.accountId, entry);
  }
  return [...byPerson.values()].sort((a, b) => b.count - a.count).slice(0, limit);
}

/**
 * @param {object} parts - raw fetched parts; each graph part is either
 *   { items: [...] } or { error: string }. See src/context.js for fetching.
 */
function assembleContext(parts) {
  const now = parts.now || new Date();
  const issue = parts.issue || {};
  const fields = issue.fields || {};

  const comments = (parts.comments && parts.comments.items) || [];
  const goals = (parts.goals && parts.goals.items) || [];
  const assignedWork = ((parts.assignedWork && parts.assignedWork.items) || []).filter((w) => !isDoneWorkItem(w));
  const teams = (parts.teams && parts.teams.items) || [];

  const links = fields.issuelinks || [];
  const blocks = links.filter((l) => l.type && l.type.name === 'Blocks' && l.outwardIssue);
  const blockedBy = links.filter((l) => l.type && l.type.name === 'Blocks' && l.inwardIssue);

  const assigneeOpenCount =
    parts.assignedWork && !parts.assignedWork.error ? assignedWork.length : null;

  const triage = scoreIssue({
    duedate: fields.duedate || null,
    statusName: (fields.status && fields.status.name) || '',
    statusCategoryKey:
      (fields.status && fields.status.statusCategory && fields.status.statusCategory.key) || '',
    blocksCount: blocks.length,
    blockedByKeys: blockedBy.map((l) => l.inwardIssue.key),
    goalNames: goals.map((g) => g.name),
    recentCommenterCount: countRecentDistinctCommenters(comments, now, 7),
    assigneeOpenCount,
    now,
  });

  // Workload-aware delegation (AUDIT-NEON delta 1, BEDAH-LIVE D14):
  // only computed when the Bottleneck Flag is active; candidates are the
  // assignee's own teammates, lightest first, assignee excluded.
  // Reassign honesty (14 Dec): a candidate must be a real, named person
  // other than the current owner/bottleneck with a readable workload.
  // When no such candidate exists the bundle says WHY Reassign is
  // unavailable instead of silently omitting the button (KAN-22: the
  // only visible assignee was the owner, so no button appeared and
  // nothing explained it).
  const assigneeId = fields.assignee && fields.assignee.accountId;
  let delegation = [];
  if (triage.bottleneck.active && Array.isArray(parts.teamLoads)) {
    const seen = new Set();
    delegation = parts.teamLoads
      .filter(
        (m) =>
          m &&
          m.accountId &&
          m.accountId !== assigneeId &&
          typeof m.name === 'string' &&
          m.name.trim() !== '' &&
          Number.isFinite(m.openCount) &&
          m.openCount >= 0 &&
          !seen.has(m.accountId) &&
          seen.add(m.accountId),
      )
      .slice()
      .sort((a, b) => a.openCount - b.openCount)
      .slice(0, 2)
      .map((m) => ({ name: m.name, accountId: m.accountId, openCount: m.openCount }));
  }
  let reassignReason = null;
  if (delegation.length === 0) {
    if (!assigneeId) {
      reassignReason =
        'Reassign unavailable: this issue has no current owner, so there is no bottleneck to delegate from.';
    } else if (!triage.bottleneck.active) {
      reassignReason =
        assigneeOpenCount === null
          ? 'Reassign unavailable: the owner workload could not be read, so no delegation candidates were probed.'
          : `Reassign unavailable: the owner is not flagged as a bottleneck (${assigneeOpenCount} open items, threshold ${triage.bottleneck.threshold}), so no delegation candidates were probed.`;
    } else if (!Array.isArray(parts.teamLoads)) {
      reassignReason =
        teams.length === 0 && sourceStatus(parts.teams).status !== 'unreadable'
          ? 'Reassign unavailable: the owner belongs to no readable Atlassian team, so there is no teammate to delegate to.'
          : 'Reassign unavailable: teammate workloads could not be read, so no delegation candidate can be named honestly.';
    } else {
      reassignReason =
        'Reassign unavailable: no teammate other than the current owner was found with a readable workload (single-user team or site).';
    }
  }
  const reassign = {
    available: delegation.length > 0,
    candidates: delegation,
    reason: reassignReason,
  };

  // Honest write actions (15 Dec, KAN-22): the panel offers Apply
  // priority only when the score level recommends a higher standard
  // priority than the issue already has, and Add label only when
  // `triage-reviewed` is not already present. Both decisions are made
  // here, in the single bundle, so panel/agent/MCP cannot disagree.
  const labels = normalizeLabels(fields.labels);
  const actions = {
    priority: recommendPriority({
      currentPriority: (fields.priority && fields.priority.name) || '',
      level: triage.level,
      score: triage.score,
    }),
    label: labelAction(labels),
  };

  const sources = {
    jira: parts.issueError
      ? { status: 'unreadable', reason: parts.issueError }
      : { status: 'read' },
    comments: sourceStatus(parts.comments),
    goals: sourceStatus(parts.goals),
    assignedWork: sourceStatus(parts.assignedWork),
    teams: sourceStatus(parts.teams),
    teamMembers: sourceStatus(parts.teamMembers),
  };

  const scopeLedger = GRAPH_SCOPES.map(({ key, scope, source }) => ({
    scope,
    status: sources[source] ? sources[source].status : 'not-attempted',
    readable: Boolean(
      sources[source] && (sources[source].status === 'read' || sources[source].status === 'empty'),
    ),
    key,
  }));

  const coverage = {};
  for (const name of ['assignedWork', 'comments']) {
    if (parts[name] && parts[name].coverage) coverage[name] = parts[name].coverage;
  }

  const notes = [];
  for (const [name, s] of Object.entries(sources)) {
    if (s.status === 'unreadable') notes.push(`Source "${name}" could not be read (${s.reason}) — results may be incomplete`);
  }
  for (const [name, c] of Object.entries(coverage)) {
    if (c.truncated) notes.push(`"${name}" was cut off at ${c.returned} rows — counts may be incomplete`);
  }

  return {
    issue: {
      key: issue.key || parts.issueKey || null,
      summary: fields.summary || '',
      status: (fields.status && fields.status.name) || '',
      priority: (fields.priority && fields.priority.name) || '',
      labels,
      duedate: fields.duedate || null,
      webUrl: parts.webUrl || null,
      assignee: fields.assignee
        ? { name: fields.assignee.displayName, accountId: fields.assignee.accountId }
        : null,
      reporter: fields.reporter
        ? { name: fields.reporter.displayName, accountId: fields.reporter.accountId }
        : null,
    },
    triage,
    actions,
    delegation,
    reassign,
    goals: goals.map((g) => ({ name: g.name, url: g.url || null })),
    people: {
      teams: teams.map((t) => ({ id: t.id, name: t.displayName })),
      commenters90d: topCommenters(comments, 5),
      assigneeOpenCount,
    },
    related: {
      blocks: blocks.map((l) => ({
        key: l.outwardIssue.key,
        summary: (l.outwardIssue.fields && l.outwardIssue.fields.summary) || '',
        status: (l.outwardIssue.fields && l.outwardIssue.fields.status && l.outwardIssue.fields.status.name) || '',
      })),
      blockedBy: blockedBy.map((l) => ({ key: l.inwardIssue.key })),
      linked: links
        .filter((l) => l.type && l.type.name !== 'Blocks')
        .map((l) => ({
          type: l.type.name,
          key: (l.outwardIssue || l.inwardIssue || {}).key || null,
        })),
      assigneesOtherOpen: assignedWork.filter((w) => w.key !== (issue.key || parts.issueKey)).slice(0, 5).map((w) => ({
        key: w.key,
        summary: w.summary,
        status: (w.status && w.status.name) || '',
        webUrl: w.webUrl || null,
      })),
    },
    graphContext: { sources, scopeLedger, coverage },
    notes,
    complete: notes.length === 0,
  };
}

module.exports = { assembleContext, countRecentDistinctCommenters, topCommenters, GRAPH_SCOPES };
