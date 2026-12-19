'use strict';

/**
 * Unit tests for the deterministic scoring engine (src/triage.js).
 * Run: npm test  (node --test, no dependencies, no Atlassian site needed)
 *
 * The published weights are part of the product's auditability claim —
 * if a weight changes, these tests and the README table must change too
 * (scripts/check-claims.mjs guards the README numbers).
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { scoreIssue, WEIGHTS, BOTTLENECK_THRESHOLD } = require('../src/triage');

const NOW = new Date('2026-12-10T12:00:00Z');
const base = {
  duedate: null,
  statusName: 'In Progress',
  blocksCount: 0,
  blockedByKeys: [],
  goalNames: [],
  recentCommenterCount: 0,
  assigneeOpenCount: null,
  now: NOW,
};
const score = (overrides) => scoreIssue({ ...base, ...overrides });

test('no signals at all scores 0 / Low with an explanatory reason', () => {
  const r = score({});
  assert.equal(r.score, 0);
  assert.equal(r.level, 'Low');
  assert.match(r.reasons[0], /No urgency signals/);
});

test('overdue by 2 days gives the overdue weight', () => {
  const r = score({ duedate: '2026-12-08' });
  assert.equal(r.score, WEIGHTS.dueOverdue);
  assert.equal(r.signals.dueInDays, -2);
  assert.match(r.reasons[0], /Overdue by 2 days/);
});

test('due today counts as due within 2 days', () => {
  const r = score({ duedate: '2026-12-10' });
  assert.equal(r.score, WEIGHTS.dueWithin2Days);
  assert.match(r.reasons[0], /Due today/);
});

test('due in 2 days gives the within-2-days weight', () => {
  const r = score({ duedate: '2026-12-12' });
  assert.equal(r.score, WEIGHTS.dueWithin2Days);
});

test('due in 5 days gives the within-5-days weight', () => {
  const r = score({ duedate: '2026-12-15' });
  assert.equal(r.score, WEIGHTS.dueWithin5Days);
});

test('due in 6 days gives no due-date points', () => {
  const r = score({ duedate: '2026-12-16' });
  assert.equal(r.score, 0);
  assert.equal(r.signals.dueInDays, 6);
});

test('missing due date gives no due-date points and null signal', () => {
  const r = score({ duedate: null });
  assert.equal(r.score, 0);
  assert.equal(r.signals.dueInDays, null);
});

test('malformed due date is ignored, never crashes', () => {
  const r = score({ duedate: 'next Friday' });
  assert.equal(r.score, 0);
  assert.equal(r.signals.dueInDays, null);
});

test('blocking 1 issue adds the per-issue weight', () => {
  const r = score({ blocksCount: 1 });
  assert.equal(r.score, WEIGHTS.blocksPerIssue);
  assert.match(r.reasons[0], /Blocks 1 issue/);
});

test('blocking 2 issues adds twice the per-issue weight', () => {
  const r = score({ blocksCount: 2 });
  assert.equal(r.score, 2 * WEIGHTS.blocksPerIssue);
});

test('blocking points are capped at the published maximum', () => {
  const r = score({ blocksCount: 9 });
  assert.equal(r.score, WEIGHTS.blocksMax);
});

test('a linked goal adds the goal weight and names the goal', () => {
  const r = score({ goalNames: ['Q4 Revenue Launch'] });
  assert.equal(r.score, WEIGHTS.linkedGoal);
  assert.match(r.reasons[0], /Q4 Revenue Launch/);
});

test('one recent commenter is not cross-party activity', () => {
  const r = score({ recentCommenterCount: 1 });
  assert.equal(r.score, 0);
});

test('two distinct recent commenters add the activity weight', () => {
  const r = score({ recentCommenterCount: 2 });
  assert.equal(r.score, WEIGHTS.crossPartyActivity);
});

test('hero combination (overdue + blocks 2 + goal + discussion) reaches 100 / High', () => {
  const r = score({
    duedate: '2026-12-08',
    blocksCount: 2,
    goalNames: ['Q4 Revenue Launch'],
    recentCommenterCount: 2,
  });
  assert.equal(r.score, 100);
  assert.equal(r.level, 'High');
});

test('score is capped at 100 even if signals stack higher', () => {
  const r = score({
    duedate: '2026-12-01',
    blocksCount: 5,
    goalNames: ['G'],
    recentCommenterCount: 4,
  });
  assert.ok(r.score <= 100);
});

test('level boundary: exactly 70 is High', () => {
  const r = score({ duedate: '2026-12-08', blocksCount: 2 }); // 40 + 30
  assert.equal(r.score, 70);
  assert.equal(r.level, 'High');
});

test('level boundary: 40 is Medium, 39 would be Low', () => {
  const r = score({ duedate: '2026-12-08' }); // 40
  assert.equal(r.level, 'Medium');
  const low = score({ duedate: '2026-12-12', recentCommenterCount: 0 }); // 30
  assert.equal(low.level, 'Low');
});

test('done issues score 0 with level Done regardless of signals', () => {
  for (const statusName of ['Done', 'Closed', 'Resolved']) {
    const r = score({
      statusName,
      duedate: '2026-12-01',
      blocksCount: 3,
      goalNames: ['G'],
      recentCommenterCount: 3,
    });
    assert.equal(r.score, 0, statusName);
    assert.equal(r.level, 'Done', statusName);
  }
});

test('bottleneck flag activates strictly above the threshold', () => {
  assert.equal(score({ assigneeOpenCount: BOTTLENECK_THRESHOLD }).bottleneck.active, false);
  assert.equal(score({ assigneeOpenCount: BOTTLENECK_THRESHOLD + 1 }).bottleneck.active, true);
});

test('bottleneck NEVER reduces the urgency score (Neon delta 2 regression)', () => {
  const calm = score({ duedate: '2026-12-08', assigneeOpenCount: 2 });
  const overloaded = score({ duedate: '2026-12-08', assigneeOpenCount: 25 });
  assert.equal(overloaded.score, calm.score);
  assert.equal(overloaded.bottleneck.active, true);
  assert.match(overloaded.bottleneck.recommendation, /delegate/i);
});

test('unknown assignee load leaves the flag inactive with null count', () => {
  const r = score({ assigneeOpenCount: null });
  assert.equal(r.bottleneck.active, false);
  assert.equal(r.bottleneck.assigneeOpenCount, null);
});

test('being blocked produces a warning, not points', () => {
  const r = score({ blockedByKeys: ['OPS-77'] });
  assert.equal(r.score, 0);
  assert.match(r.warnings[0], /Blocked by OPS-77/);
});

test('every scoring signal is explained in reasons, ordered by points descending', () => {
  const r = score({
    duedate: '2026-12-15', // +15
    blocksCount: 1, // +15
    goalNames: ['G'], // +20
    recentCommenterCount: 2, // +10
  });
  assert.equal(r.reasons.length, 4); // due + blocks + goal + discussion: no hidden points
  assert.match(r.reasons[0], /goal/i);
});

test('empty input object does not crash', () => {
  const r = scoreIssue({});
  assert.equal(r.score, 0);
  assert.equal(r.level, 'Low');
  assert.equal(scoreIssue(null).score, 0);
  assert.equal(scoreIssue(undefined).level, 'Low');
});

test('negative or fractional counts are normalised, never negative points', () => {
  const r = score({ blocksCount: -3, recentCommenterCount: -1 });
  assert.equal(r.score, 0);
  assert.equal(r.signals.blocksCount, 0);
});
