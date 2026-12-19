'use strict';

/**
 * Audit regressions (15 Dec 2026, evidence-first / anti-Agentware):
 * every case below was first reproduced against HEAD 44427b8 with a
 * node one-liner, then fixed. An unreadable issue must not fabricate a
 * score or write buttons, finished work must not create urgency or
 * delegation, invalid dates must not roll over into overdue signals,
 * truncation must be reported for every graph source, and confirmed
 * writes are re-validated against fresh evidence before they land.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  assembleContext,
  countRecentDistinctCommenters,
  selectTeammatesToProbe,
} = require('../src/assemble');
const { scoreIssue } = require('../src/triage');
const { normalizeIssueKey, validateWriteAction } = require('../src/actions');

const NOW = new Date('2026-12-15T00:00:00Z');

function bundle(overrides = {}) {
  return assembleContext({
    issueKey: 'X-1',
    issue: {
      key: 'X-1',
      fields: {
        summary: 'Approve the thing',
        status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
        priority: { name: 'Medium' },
        duedate: '2026-12-13',
        assignee: { displayName: 'Owner', accountId: 'owner-1' },
        reporter: null,
        issuelinks: [
          { type: { name: 'Blocks' }, outwardIssue: { key: 'X-2', fields: { summary: 'a', status: { name: 'To Do' } } } },
          { type: { name: 'Blocks' }, outwardIssue: { key: 'X-3', fields: { summary: 'b', status: { name: 'To Do' } } } },
        ],
        labels: [],
      },
    },
    comments: { items: [] },
    goals: { items: [] },
    assignedWork: {
      items: Array.from({ length: 12 }, (_, i) => ({
        key: `X-${i + 1}`,
        summary: 'work',
        status: { name: 'In Progress' },
      })),
    },
    teams: { items: [{ id: 'team-1', displayName: 'Ops' }] },
    teamMembers: { items: [] },
    teamLoads: [{ name: 'Priya', accountId: 'p1', openCount: 2 }],
    now: NOW,
    ...overrides,
  });
}

test('unreadable issue: no fabricated score, no write actions, reason carried', () => {
  const b = assembleContext({
    issueKey: 'NOPE-1',
    issueError: 'Jira getIssue NOPE-1 failed: HTTP 404',
    now: NOW,
  });
  assert.equal(b.triage, null);
  assert.equal(b.issueError, 'Jira getIssue NOPE-1 failed: HTTP 404');
  assert.equal(b.actions.priority.shouldApply, false);
  assert.equal(b.actions.label.shouldApply, false);
  assert.equal(b.reassign.available, false);
  assert.match(b.reassign.reason, /could not be read/);
  assert.equal(b.complete, false);
  assert.match(b.notes.join(' '), /no score is shown rather than a fabricated one/);
  assert.equal(b.graphContext.sources.jira.status, 'unreadable');
  assert.ok(b.graphContext.scopeLedger.every((s) => s.readable === false));
});

test('done issue: bottleneck never flags and reassign says why', () => {
  const r = scoreIssue({ statusName: 'Done', assigneeOpenCount: 12, now: NOW });
  assert.equal(r.bottleneck.active, false);
  assert.equal(r.bottleneck.recommendation, null);
  assert.equal(r.bottleneck.assigneeOpenCount, 12);

  const b = bundle();
  b.issue.status = 'Done';
  const done = assembleContext({
    issueKey: 'X-1',
    issue: {
      key: 'X-1',
      fields: {
        summary: 'Finished',
        status: { name: 'Shipped', statusCategory: { key: 'done' } },
        priority: { name: 'Medium' },
        assignee: { displayName: 'Owner', accountId: 'owner-1' },
        reporter: null,
        issuelinks: [],
        labels: [],
      },
    },
    comments: { items: [] },
    goals: { items: [] },
    assignedWork: {
      items: Array.from({ length: 12 }, (_, i) => ({ key: `X-${i + 1}`, summary: 'w', status: { name: 'To Do' } })),
    },
    teams: { items: [{ id: 'team-1', displayName: 'Ops' }] },
    teamLoads: [{ name: 'Priya', accountId: 'p1', openCount: 2 }],
    now: NOW,
  });
  assert.equal(done.triage.level, 'Done');
  assert.deepEqual(done.delegation, []);
  assert.match(done.reassign.reason, /this issue is done/);
});

test('invalid due dates never roll over into overdue signals', () => {
  for (const duedate of ['2026-02-31', '2026-13-40', '2026-00-10', 'not-a-date']) {
    const r = scoreIssue({ duedate, now: NOW });
    assert.equal(r.signals.dueInDays, null, duedate);
    assert.equal(r.score, 0, duedate);
  }
  const leap = scoreIssue({ duedate: '2028-02-29', now: NOW });
  assert.notEqual(leap.signals.dueInDays, null);
});

test('blocking finished work scores nothing; open blocks still score', () => {
  const b = bundle({
    issue: {
      key: 'X-1',
      fields: {
        summary: 'Approve the thing',
        status: { name: 'To Do' },
        priority: { name: 'Medium' },
        assignee: null,
        reporter: null,
        issuelinks: [
          { type: { name: 'Blocks' }, outwardIssue: { key: 'X-2', fields: { summary: 'done', status: { name: 'Done', statusCategory: { key: 'done' } } } } },
          { type: { name: 'Blocks' }, outwardIssue: { key: 'X-3', fields: { summary: 'open', status: { name: 'To Do' } } } },
          { type: { name: 'Blocks' }, inwardIssue: { key: 'X-4', fields: { summary: 'done blocker', status: { name: 'Closed' } } } },
        ],
        labels: [],
      },
    },
    assignedWork: { notAttempted: 'unassigned' },
    teams: { notAttempted: 'unassigned' },
    teamLoads: undefined,
  });
  assert.equal(b.triage.score, 15); // only the one open blocked issue
  assert.match(b.triage.reasons.join(' '), /Blocks 1 issue/);
  assert.deepEqual(b.triage.warnings, []); // done blocker is no warning
  // Related lists still show every link, done ones included.
  assert.deepEqual(b.related.blocks.map((x) => x.key), ['X-2', 'X-3']);
  assert.deepEqual(b.related.blockedBy.map((x) => x.key), ['X-4']);
});

test('truncation is reported for goals, teams and team members too', () => {
  const cut = { returned: 100, truncated: true };
  const b = bundle({
    goals: { items: [{ name: 'G' }], coverage: cut },
    teams: { items: [{ id: 'team-1', displayName: 'Ops' }], coverage: cut },
    teamMembers: { items: [], coverage: cut },
  });
  assert.equal(b.complete, false);
  for (const name of ['goals', 'teams', 'teamMembers']) {
    assert.equal(b.graphContext.coverage[name].truncated, true, name);
    assert.match(b.notes.join(' '), new RegExp(`"${name}" was cut off`));
  }
});

test('future-dated comments do not count as this-week discussion', () => {
  const comments = [
    { createdAt: '2027-01-01T00:00:00Z', author: { accountId: 'a' } },
    { createdAt: '2027-01-02T00:00:00Z', author: { accountId: 'b' } },
    { createdAt: '2026-12-14T00:00:00Z', author: { accountId: 'c' } },
  ];
  assert.equal(countRecentDistinctCommenters(comments, NOW, 7), 1);
});

test('teammate probing caps at six teammates, owner excluded first', () => {
  const members = [
    { name: 'Ghost' }, // no accountId
    { name: '', accountId: 'blank' },
    ...Array.from({ length: 9 }, (_, i) => ({ name: `Mate ${i}`, accountId: `m${i}` })),
    { name: 'Mate 0 duplicate', accountId: 'm0' },
  ];
  // Owner absent from the list: still at most six probed (was seven).
  const probed = selectTeammatesToProbe(members, 'owner-1', 6);
  assert.equal(probed.length, 6);
  assert.deepEqual(probed.map((m) => m.accountId), ['m0', 'm1', 'm2', 'm3', 'm4', 'm5']);
  const withOwner = selectTeammatesToProbe(
    [{ name: 'Owner', accountId: 'owner-1' }, ...members],
    'owner-1',
    6,
  );
  assert.equal(withOwner.length, 6);
  assert.ok(withOwner.every((m) => m.accountId !== 'owner-1'));
});

test('heavier or truncated candidate is not offered as lighter teammate', () => {
  const heavy = bundle({
    teamLoads: [{ name: 'Priya', accountId: 'p1', openCount: 100, openCountTruncated: true }],
  });
  assert.equal(heavy.reassign.available, false);
  assert.match(heavy.reassign.reason, /proven lighter/);
  const equal = bundle({
    teamLoads: [{ name: 'Priya', accountId: 'p1', openCount: 12 }],
  });
  assert.equal(equal.reassign.available, false);
});

test('normalizeIssueKey accepts real keys, rejects garbage', () => {
  assert.equal(normalizeIssueKey(' kan-22 '), 'KAN-22');
  assert.equal(normalizeIssueKey('BIZOPS-1'), 'BIZOPS-1');
  for (const bad of ['', 'KAN', 'KAN-', '-22', 'KAN 22', 'KAN-22; DROP', 42, null, {}]) {
    assert.equal(normalizeIssueKey(bad), null, JSON.stringify(bad));
  }
});

test('write guard: fresh recommendation passes, stale or arbitrary writes refuse', () => {
  const hero = bundle(); // 70 High, Medium priority, label absent, Priya candidate
  assert.equal(hero.triage.score, 70);
  assert.deepEqual(
    validateWriteAction(hero, { action: 'setPriority', priorityName: 'High' }),
    { ok: true },
  );
  assert.equal(
    validateWriteAction(hero, { action: 'setPriority', priorityName: 'Highest' }).ok,
    false,
  );
  assert.deepEqual(
    validateWriteAction(hero, { action: 'addLabel', label: 'triage-reviewed' }),
    { ok: true },
  );
  assert.equal(
    validateWriteAction(hero, { action: 'addLabel', label: 'anything-else' }).ok,
    false,
  );
  assert.deepEqual(
    validateWriteAction(hero, { action: 'reassign', assigneeAccountId: 'p1' }),
    { ok: true },
  );
  // Arbitrary accountId and the owner themself are never valid targets.
  assert.equal(
    validateWriteAction(hero, { action: 'reassign', assigneeAccountId: 'someone-else' }).ok,
    false,
  );
  assert.equal(
    validateWriteAction(hero, { action: 'reassign', assigneeAccountId: 'owner-1' }).ok,
    false,
  );
  assert.equal(validateWriteAction(hero, { action: 'deleteIssue' }).ok, false);
});

test('write guard: aged-out score and duplicate label refuse with the reason', () => {
  const aged = bundle({
    issue: {
      key: 'KAN-22',
      fields: {
        summary: 'Aged out',
        status: { name: 'In Progress' },
        priority: { name: 'Low' },
        assignee: { displayName: 'Owner', accountId: 'owner-1' },
        reporter: null,
        issuelinks: [],
        labels: ['triage-reviewed'],
      },
    },
    assignedWork: { items: [] },
    teamLoads: undefined,
  });
  const priority = validateWriteAction(aged, { action: 'setPriority', priorityName: 'Medium' });
  assert.equal(priority.ok, false);
  assert.match(priority.reason, /already matches/);
  const label = validateWriteAction(aged, { action: 'addLabel', label: 'triage-reviewed' });
  assert.equal(label.ok, false);
  assert.match(label.reason, /already present/);
  const unreadable = validateWriteAction(
    assembleContext({ issueKey: 'NOPE-1', issueError: 'HTTP 404', now: NOW }),
    { action: 'addLabel', label: 'triage-reviewed' },
  );
  assert.equal(unreadable.ok, false);
  assert.match(unreadable.reason, /could not be re-read/);
});

test('panel handles the unreadable-issue bundle and double-confirm', () => {
  const app = fs.readFileSync(
    path.join(__dirname, '..', 'static/context-panel/src/App.jsx'),
    'utf8',
  );
  assert.match(app, /if \(!triage\)/);
  assert.match(app, /no score is\s+shown rather than a fabricated one/);
  assert.match(app, /disabled=\{applying\}/);
  assert.match(app, /Blocks another open issue/);
});

test('index re-validates writes and never scores an unreadable issue for agents', () => {
  const index = fs.readFileSync(path.join(__dirname, '..', 'src/index.js'), 'utf8');
  assert.match(index, /validateWriteAction\(bundle/);
  assert.match(index, /normalizeIssueKey/);
  assert.match(index, /bundle\.issueError/);
  // Validation precedes the permission check and the write itself.
  assert.ok(index.indexOf('Unknown action') < index.indexOf('myPermissions(issueKey, needed)'));
  assert.ok(index.indexOf('validateWriteAction(bundle') < index.indexOf('jira.setPriority'));
});
