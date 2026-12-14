'use strict';

/**
 * Offline smoke tests — assemble the BIZOPS hero context from the frozen
 * SYNTHETIC fixture (fixtures/bizops.json: hero 100/100 with goal +
 * discussion, delegation candidates present). This is a closed synthetic
 * loop: it proves scoring/assembly logic only, never live-site
 * behaviour. The seeded live hero is 70/100 out of the box and usually
 * has no delegation candidate (JUDGES.md). No Atlassian site, no
 * network. Run: npm ci && npm test.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fixture = require('../fixtures/bizops.json');
const { assembleContext } = require('../src/assemble');
const seedData = require('../src/seed-data');

function heroBundle() {
  const h = fixture.heroContext;
  const assignedItems = h.assignedWorkKeys.map((key) => ({
    key,
    summary: `Work item ${key}`,
    status: { name: 'In Progress' },
    webUrl: null,
  }));
  return assembleContext({
    issueKey: h.issue.key,
    issue: h.issue,
    webUrl: 'https://example.atlassian.net/browse/BIZOPS-1',
    comments: { items: h.comments },
    goals: { items: h.goals },
    assignedWork: { items: assignedItems, coverage: { returned: assignedItems.length, truncated: false } },
    teams: { items: h.teams },
    teamMembers: { items: h.teamLoads.map((m) => ({ accountId: m.accountId, name: m.name })) },
    teamLoads: h.teamLoads,
    now: new Date(h.now),
  });
}

test('hero issue scores 100 / High from the fixture', () => {
  const b = heroBundle();
  assert.equal(b.triage.score, fixture.heroContext.expected.score);
  assert.equal(b.triage.level, fixture.heroContext.expected.level);
});

test('hero bottleneck flag is active and delegation is lightest-first', () => {
  const b = heroBundle();
  assert.equal(b.triage.bottleneck.active, true);
  assert.deepEqual(
    b.delegation.map((d) => d.name),
    fixture.heroContext.expected.delegationNames,
  );
});

test('hero blocks list and goal list match the fixture', () => {
  const b = heroBundle();
  assert.deepEqual(
    b.related.blocks.map((x) => x.key),
    fixture.heroContext.expected.blocksKeys,
  );
  assert.deepEqual(
    b.goals.map((g) => g.name),
    fixture.heroContext.expected.goalNames,
  );
});

test('top commenter is computed from the 90-day comment list', () => {
  const b = heroBundle();
  assert.equal(b.people.commenters90d[0].name, fixture.heroContext.expected.topCommenter);
});

test('all graph sources read cleanly -> bundle is complete, ledger all readable', () => {
  const b = heroBundle();
  assert.equal(b.complete, true);
  assert.ok(b.graphContext.scopeLedger.every((s) => s.readable));
});

test('an unreadable source is labelled unreadable, never empty (D26)', () => {
  const h = fixture.heroContext;
  const b = assembleContext({
    issueKey: h.issue.key,
    issue: h.issue,
    comments: { error: 'RATE_LIMIT_EXCEEDED' },
    goals: { items: h.goals },
    assignedWork: { items: [] },
    teams: { items: h.teams },
    now: new Date(h.now),
  });
  assert.equal(b.graphContext.sources.comments.status, 'unreadable');
  assert.equal(b.complete, false);
  assert.ok(b.notes.some((n) => n.includes('comments')));
  const goalScope = b.graphContext.scopeLedger.find((s) => s.key === 'goal');
  assert.equal(goalScope.readable, true);
  const commentScope = b.graphContext.scopeLedger.find((s) => s.key === 'issue-comment');
  assert.equal(commentScope.readable, false);
});

test('a genuinely empty source is labelled empty, distinct from unreadable', () => {
  const h = fixture.heroContext;
  const b = assembleContext({
    issueKey: h.issue.key,
    issue: h.issue,
    comments: { items: h.comments },
    goals: { items: [] },
    assignedWork: { items: [] },
    teams: { items: h.teams },
    now: new Date(h.now),
  });
  assert.equal(b.graphContext.sources.goals.status, 'empty');
  assert.equal(b.goals.length, 0);
});

test('fixture seed block mirrors src/seed-data.js (drift guard)', () => {
  const s = fixture.seed;
  assert.equal(s.issueCount, seedData.ISSUES.length);
  assert.equal(s.goalCount, seedData.GOALS.length);
  assert.equal(s.teamCount, seedData.TEAMS.length);
  assert.deepEqual(s.workload, seedData.WORKLOAD);
  const hero = seedData.ISSUES.find((i) => i.hero);
  assert.equal(s.heroKey, hero.key);
});
