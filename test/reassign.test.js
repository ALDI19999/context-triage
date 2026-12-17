'use strict';

/**
 * Reassign honesty tests (14 Dec 2026, KAN-22): the Reassign action is
 * offered only when a real candidate other than the current
 * owner/bottleneck exists with a readable workload. In every other case
 * the bundle must state why Reassign is unavailable instead of silently
 * omitting it.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { assembleContext } = require('../src/assemble');

function bundle({ assignee, openCount, teamLoads, assignedWorkError }) {
  const assignedWork = assignedWorkError
    ? { error: 'RATE_LIMIT_EXCEEDED' }
    : {
        items: Array.from({ length: openCount }, (_, i) => ({
          key: `X-${i + 1}`,
          summary: 'work',
          status: { name: 'In Progress' },
        })),
      };
  return assembleContext({
    issueKey: 'X-1',
    issue: {
      key: 'X-1',
      fields: {
        summary: 'Approve the thing',
        status: { name: 'In Progress' },
        priority: { name: 'Medium' },
        assignee: assignee || null,
        reporter: null,
        issuelinks: [],
        labels: [],
      },
    },
    comments: { items: [] },
    goals: { items: [] },
    assignedWork,
    teams: { items: [{ id: 'team-1', displayName: 'Ops' }] },
    teamMembers: { items: [] },
    teamLoads,
    now: new Date('2026-12-14T00:00:00Z'),
  });
}

const OWNER = { displayName: 'Aldi Ferdiansyah', accountId: 'owner-1' };

test('reassign available only for real candidates besides the owner, lightest first', () => {
  const b = bundle({
    assignee: OWNER,
    openCount: 12,
    teamLoads: [
      { name: 'Aldi Ferdiansyah', accountId: 'owner-1', openCount: 0 },
      { name: 'Priya', accountId: 'p1', openCount: 2 },
      { name: 'Tom', accountId: 't1', openCount: 1 },
      { name: 'Tom duplicate', accountId: 't1', openCount: 0 },
      { name: '', accountId: 'ghost', openCount: 0 },
      { name: 'Unreadable', accountId: 'u1', openCount: NaN },
    ],
  });
  assert.equal(b.triage.bottleneck.active, true);
  assert.equal(b.reassign.available, true);
  assert.equal(b.reassign.reason, null);
  assert.deepEqual(
    b.reassign.candidates.map((c) => c.name),
    ['Tom', 'Priya'],
  );
  assert.ok(b.reassign.candidates.every((c) => c.accountId !== 'owner-1'));
  assert.deepEqual(b.delegation, b.reassign.candidates);
});

test('only the owner visible (KAN-22 shape) -> unavailable with single-user reason', () => {
  const b = bundle({
    assignee: OWNER,
    openCount: 12,
    teamLoads: [{ name: 'Aldi Ferdiansyah', accountId: 'owner-1', openCount: 12 }],
  });
  assert.equal(b.reassign.available, false);
  assert.deepEqual(b.reassign.candidates, []);
  assert.match(b.reassign.reason, /no teammate other than the current owner/);
});

test('owner not a bottleneck -> unavailable, reason carries the counts', () => {
  const b = bundle({ assignee: OWNER, openCount: 3, teamLoads: undefined });
  assert.equal(b.triage.bottleneck.active, false);
  assert.equal(b.reassign.available, false);
  assert.match(b.reassign.reason, /not flagged as a bottleneck \(3 open items, threshold 10\)/);
});

test('bottleneck but teammate workloads unreadable -> unavailable, never invented', () => {
  const b = bundle({ assignee: OWNER, openCount: 12, teamLoads: undefined });
  assert.equal(b.triage.bottleneck.active, true);
  assert.equal(b.reassign.available, false);
  assert.match(b.reassign.reason, /teammate workloads could not be read/);
});

test('no owner, and unreadable owner workload, each state their own reason', () => {
  const unassigned = bundle({ assignee: null, openCount: 0, teamLoads: undefined });
  assert.equal(unassigned.reassign.available, false);
  assert.match(unassigned.reassign.reason, /no current owner/);

  const unreadable = bundle({
    assignee: OWNER,
    openCount: 0,
    teamLoads: undefined,
    assignedWorkError: true,
  });
  assert.equal(unreadable.reassign.available, false);
  assert.match(unreadable.reassign.reason, /owner workload could not be read/);
});

const { mergeTeamMembers } = require('../src/assemble');
const { validateWriteAction } = require('../src/actions');

test('mergeTeamMembers dedupes across teams and labels partial reads', () => {
  const merged = mergeTeamMembers([
    { items: [{ accountId: 'owner-1', name: 'Owner' }] },
    { error: 'RATE_LIMIT_EXCEEDED' },
    {
      items: [
        { accountId: 'owner-1', name: 'Owner duplicate' },
        { accountId: 'p1', name: 'Priya' },
      ],
    },
  ]);
  assert.deepEqual(merged.items.map((m) => m.accountId), ['owner-1', 'p1']);
  assert.match(merged.partialError, /1 of 3 team member lists could not be read/);

  const allFailed = mergeTeamMembers([{ error: 'A' }, { error: 'B' }]);
  assert.equal(allFailed.error, 'A');
  assert.equal(allFailed.items, undefined);
});

test('partial team-member read is surfaced in bundle notes, not hidden', () => {
  const b = assembleContext({
    issueKey: 'X-1',
    issue: {
      key: 'X-1',
      fields: {
        summary: 'Approve the thing',
        status: { name: 'In Progress' },
        priority: { name: 'Medium' },
        assignee: OWNER,
        reporter: null,
        issuelinks: [],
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
    teamMembers: {
      items: [{ accountId: 'p1', name: 'Priya' }],
      partialError: '1 of 2 team member lists could not be read',
    },
    teamLoads: [{ name: 'Priya', accountId: 'p1', openCount: 2 }],
    now: new Date('2026-12-14T00:00:00Z'),
  });
  assert.equal(b.reassign.available, true);
  assert.ok(b.notes.some((n) => /partially read/.test(n)));
});

test('truncated workload floor never outranks an equal exact count', () => {
  const b = bundle({
    assignee: OWNER,
    openCount: 12,
    teamLoads: [
      { name: 'CutOff', accountId: 'c1', openCount: 2, openCountTruncated: true },
      { name: 'Exact', accountId: 'e1', openCount: 2 },
    ],
  });
  assert.deepEqual(b.reassign.candidates.map((c) => c.name), ['Exact', 'CutOff']);
});

test('write re-validation refuses the owner even if listed as a candidate', () => {
  const verdict = validateWriteAction(
    {
      issue: { assignee: { accountId: 'owner-1' } },
      triage: { level: 'High' },
      reassign: { available: true, candidates: [{ accountId: 'owner-1', name: 'Owner' }] },
    },
    { action: 'reassign', assigneeAccountId: 'owner-1' },
  );
  assert.equal(verdict.ok, false);
  assert.match(verdict.reason, /already the current owner/);
});
