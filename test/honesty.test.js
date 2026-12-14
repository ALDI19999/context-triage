'use strict';

/**
 * Evidence-honesty regressions (15 Dec 2026, Agentware lesson): a source
 * that was never probed must not read as proven, a Done-category issue
 * must not score, paging must not claim truncation it did not hit, and
 * "other open work" must not list the issue itself.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { assembleContext } = require('../src/assemble');
const { scoreIssue } = require('../src/triage');
const { twgAll, PAGE_SIZE, MAX_PAGES } = require('../src/twg');

function bundle(overrides = {}) {
  return assembleContext({
    issueKey: 'X-1',
    issue: {
      key: 'X-1',
      fields: {
        summary: 'Approve the thing',
        status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
        priority: { name: 'Medium' },
        assignee: { displayName: 'Owner', accountId: 'owner-1' },
        reporter: null,
        issuelinks: [],
        labels: [],
      },
    },
    comments: { items: [] },
    goals: { items: [] },
    assignedWork: { items: [{ key: 'X-1', summary: 'self', status: { name: 'In Progress' } }, { key: 'X-2', summary: 'other', status: { name: 'To Do' } }] },
    teams: { items: [] },
    now: new Date('2026-12-15T00:00:00Z'),
    ...overrides,
  });
}

test('unprobed team-members source is not-attempted, never read/empty or scope-proven', () => {
  const b = bundle(); // teamMembers omitted: no bottleneck, never probed
  assert.equal(b.graphContext.sources.teamMembers.status, 'not-attempted');
  const teamScope = b.graphContext.scopeLedger.find((s) => s.key === 'team');
  assert.equal(teamScope.readable, false);
  assert.equal(teamScope.status, 'not-attempted');
  assert.equal(b.complete, true); // not attempted is not incomplete
});

test('scope ledger covers every graph scope in the manifest', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const manifest = fs.readFileSync(path.join(__dirname, '..', 'manifest.yml'), 'utf8');
  const manifestScopes = [...manifest.matchAll(/- (read:graph:[a-z:-]+)/g)].map((m) => m[1]);
  const ledgerScopes = bundle().graphContext.scopeLedger.map((s) => s.scope);
  assert.deepEqual(ledgerScopes.sort(), manifestScopes.sort());
});

test('bottleneck owner with no team gets the no-team reassign reason', () => {
  const items = Array.from({ length: 12 }, (_, i) => ({ key: `X-${i + 1}`, summary: 'w', status: { name: 'To Do' } }));
  const b = bundle({ assignedWork: { items }, teams: { items: [] } });
  assert.equal(b.triage.bottleneck.active, true);
  assert.match(b.reassign.reason, /no readable Atlassian team/);
});

test("owner's other open work excludes the issue itself", () => {
  const b = bundle();
  assert.deepEqual(b.related.assigneesOtherOpen.map((w) => w.key), ['X-2']);
});

test('Done status category scores 0 even with a custom status name', () => {
  const r = scoreIssue({
    statusName: 'Shipped',
    statusCategoryKey: 'done',
    duedate: '2026-12-01',
    blocksCount: 2,
    goalNames: ['G'],
    now: new Date('2026-12-15T00:00:00Z'),
  });
  assert.equal(r.score, 0);
  assert.equal(r.level, 'Done');
});

test('twgAll: exactly the page cap with no next page is complete, not truncated', async () => {
  let page = 0;
  const fetchPage = async () => {
    page += 1;
    const nodes = Array.from({ length: PAGE_SIZE }, (_, i) => ({ key: `P${page}-${i}` }));
    return { f: { edges: nodes.map((node) => ({ node })), pageInfo: { hasNextPage: page < MAX_PAGES, endCursor: `c${page}` } } };
  };
  const r = await twgAll('f', 'q', {}, 'contexttriage_test', fetchPage);
  assert.equal(r.items.length, PAGE_SIZE * MAX_PAGES);
  assert.equal(r.coverage.truncated, false);
});

test('twgAll: claimed next page without a cursor is truncated, never looped', async () => {
  const fetchPage = async () => ({
    f: { edges: [{ node: { key: 'A-1' } }], pageInfo: { hasNextPage: true, endCursor: null } },
  });
  const r = await twgAll('f', 'q', {}, 'contexttriage_test', fetchPage);
  assert.equal(r.items.length, 1);
  assert.equal(r.coverage.truncated, true);
});
