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
    // Future-dated comments are not "this week" discussion.
    if (!Number.isNaN(t) && t >= since && t <= now.getTime() && c.author && c.author.accountId) {
      people.add(c.author.accountId);
    }
  }
  return people.size;
}

/**
 * Pick whose workloads to probe for delegation: real, named teammates
 * other than the owner, de-duplicated, at most `max`. The owner is
 * excluded BEFORE the cap, so the documented "at most six teammates
 * probed" holds even when the owner is not in the member list at all
 * (previously slice(0, 7) could probe seven teammates).
 */
function selectTeammatesToProbe(members, assigneeId, max = 6) {
  const seen = new Set();
  const out = [];
  for (const m of members || []) {
    if (!m || typeof m.accountId !== 'string' || !m.accountId) continue;
    if (m.accountId === assigneeId || seen.has(m.accountId)) continue;
    if (typeof m.name !== 'string' || m.name.trim() === '') continue;
    seen.add(m.accountId);
    out.push(m);
    if (out.length >= max) break;
  }
  return out;
}

/**
 * Merge per-team member reads into one honest source result. The owner
 * may belong to several teams; probing only the first team hid real
 * teammates in the others and could report "single-user team" while a
 * second team had candidates. All teams unreadable -> unreadable;
 * some unreadable -> the members that were read, with `partialError`
 * so the bundle can say the candidate list may be incomplete.
 */
function mergeTeamMembers(results) {
  const list = Array.isArray(results) ? results : [];
  const read = list.filter((r) => r && !r.error);
  if (read.length === 0) {
    const firstError = list.find((r) => r && r.error);
    return { error: (firstError && firstError.error) || 'team members could not be read' };
  }
  const seen = new Set();
  const items = [];
  let truncated = false;
  for (const r of read) {
    if (r.coverage && r.coverage.truncated) truncated = true;
    for (const m of r.items || []) {
      if (!m || !m.accountId || seen.has(m.accountId)) continue;
      seen.add(m.accountId);
      items.push(m);
    }
  }
  const failed = list.length - read.length;
  const merged = { items, coverage: { returned: items.length, truncated } };
  if (failed > 0) {
    merged.partialError = `${failed} of ${list.length} team member lists could not be read`;
  }
  return merged;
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

  if (parts.issueError) {
    // The issue itself could not be read (typo key, no Browse permission,
    // Jira error). Never fabricate a 0/100 Low score or write actions
    // from empty fields: triage is null, every write is refused, and the
    // note carries the reason. (Before 15 Dec this path scored 0 Low and
    // offered Apply priority + Add label on a nonexistent issue.)
    const sources = {
      jira: { status: 'unreadable', reason: parts.issueError },
      comments: { status: 'not-attempted', reason: 'issue could not be read' },
      goals: { status: 'not-attempted', reason: 'issue could not be read' },
      assignedWork: { status: 'not-attempted', reason: 'issue could not be read' },
      teams: { status: 'not-attempted', reason: 'issue could not be read' },
      teamMembers: { status: 'not-attempted', reason: 'issue could not be read' },
    };
    return {
      issue: {
        key: parts.issueKey || null,
        summary: '',
        status: '',
        priority: '',
        labels: [],
        duedate: null,
        webUrl: parts.webUrl || null,
        assignee: null,
        reporter: null,
      },
      issueError: parts.issueError,
      triage: null,
      actions: {
        priority: {
          current: null,
          recommended: null,
          shouldApply: false,
          reason: 'Priority unchanged: this issue could not be read, so no priority change is offered.',
        },
        label: {
          label: 'triage-reviewed',
          present: false,
          shouldApply: false,
          reason: 'Label unchanged: this issue could not be read, so no label change is offered.',
        },
      },
      delegation: [],
      reassign: {
        available: false,
        candidates: [],
        reason: 'Reassign unavailable: this issue could not be read.',
      },
      goals: [],
      people: { teams: [], commenters90d: [], assigneeOpenCount: null },
      related: { blocks: [], blockedBy: [], linked: [], assigneesOtherOpen: [] },
      graphContext: {
        sources,
        scopeLedger: GRAPH_SCOPES.map(({ key, scope }) => ({
          scope,
          status: 'not-attempted',
          readable: false,
          key,
        })),
        coverage: {},
      },
      notes: [
        `Issue ${parts.issueKey || ''} could not be read (${parts.issueError}) — check the issue key and your Browse permission; no score is shown rather than a fabricated one`.trim(),
      ],
      complete: false,
    };
  }

  const comments = (parts.comments && parts.comments.items) || [];
  const goals = (parts.goals && parts.goals.items) || [];
  const assignedWork = ((parts.assignedWork && parts.assignedWork.items) || []).filter((w) => !isDoneWorkItem(w));
  const teams = (parts.teams && parts.teams.items) || [];

  const links = fields.issuelinks || [];
  const blocksAll = links.filter((l) => l.type && l.type.name === 'Blocks' && l.outwardIssue);
  const blockedByAll = links.filter((l) => l.type && l.type.name === 'Blocks' && l.inwardIssue);
  // Only OPEN linked issues create urgency: blocking finished work, or
  // being blocked by it, is not a reason to escalate. A linked issue
  // whose status is unknown still counts (unknown is not done). The
  // related lists below still show every link, done ones included.
  const linkIsOpen = (linked) =>
    !isDoneWorkItem({ status: linked && linked.fields && linked.fields.status });
  const blocks = blocksAll.filter((l) => linkIsOpen(l.outwardIssue));
  const blockedBy = blockedByAll.filter((l) => linkIsOpen(l.inwardIssue));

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
          // Proven-lighter only (19 Dec audit): a candidate at/above the
          // owner's load, or with a truncated floor that cannot prove it
          // is lighter, must not be offered as a "lighter teammate".
          assigneeOpenCount !== null &&
          m.openCount < assigneeOpenCount &&
          !m.openCountTruncated &&
          !seen.has(m.accountId) &&
          seen.add(m.accountId),
      )
      .slice()
      // Lightest first; on a tie an exact count beats a truncated floor
      // (a cut-off "25+" may really be far heavier than an exact 25).
      .sort(
        (a, b) =>
          a.openCount - b.openCount ||
          Number(Boolean(a.openCountTruncated)) - Number(Boolean(b.openCountTruncated)),
      )
      .slice(0, 2)
      .map((m) => ({
        name: m.name,
        accountId: m.accountId,
        openCount: m.openCount,
        // True when paging cut the candidate's work list off: the count
        // is a floor ("100+"), never presented as exact.
        openCountTruncated: Boolean(m.openCountTruncated),
      }));
  }
  let reassignReason = null;
  if (delegation.length === 0) {
    if (triage.level === 'Done') {
      reassignReason =
        'Reassign unavailable: this issue is done, so there is nothing to delegate.';
    } else if (!assigneeId) {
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
        'Reassign unavailable: no teammate was proven lighter than the current owner with a readable, untruncated workload.';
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
  // Every graph source reports truncation, not just two of them: a cut-off
  // goals/teams/team-members list must not read as a complete answer.
  for (const name of ['assignedWork', 'comments', 'goals', 'teams', 'teamMembers']) {
    if (parts[name] && parts[name].coverage) coverage[name] = parts[name].coverage;
  }

  const notes = [];
  for (const [name, s] of Object.entries(sources)) {
    if (s.status === 'unreadable') notes.push(`Source "${name}" could not be read (${s.reason}) — results may be incomplete`);
  }
  for (const [name, c] of Object.entries(coverage)) {
    if (c.truncated) notes.push(`"${name}" was cut off at ${c.returned} rows — counts may be incomplete`);
  }
  if (parts.teamMembers && parts.teamMembers.partialError) {
    notes.push(`Team members partially read (${parts.teamMembers.partialError}) — delegation candidates may be incomplete`);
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
    issueError: null,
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
      blocks: blocksAll.map((l) => ({
        key: l.outwardIssue.key,
        summary: (l.outwardIssue.fields && l.outwardIssue.fields.summary) || '',
        status: (l.outwardIssue.fields && l.outwardIssue.fields.status && l.outwardIssue.fields.status.name) || '',
      })),
      blockedBy: blockedByAll.map((l) => ({
        key: l.inwardIssue.key,
        summary: (l.inwardIssue.fields && l.inwardIssue.fields.summary) || '',
        status: (l.inwardIssue.fields && l.inwardIssue.fields.status && l.inwardIssue.fields.status.name) || '',
      })),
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

module.exports = {
  assembleContext,
  countRecentDistinctCommenters,
  topCommenters,
  selectTeammatesToProbe,
  mergeTeamMembers,
  GRAPH_SCOPES,
};
