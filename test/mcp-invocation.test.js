'use strict';

/**
 * OFFLINE invocation harness for the five Rovo agent actions / MCP
 * tools (17 Dec 2026). The Forge transport (`@forge/api`,
 * `@forge/resolver`) is stubbed with realistic Jira REST + Teamwork
 * Graph response shapes, and the real handlers in src/index.js are
 * invoked with realistic payloads. This proves handler wiring, input
 * parsing, output shaping and the write re-validation path — it does
 * NOT prove a live Atlassian MCP invocation, which remains unproven
 * (README Status / EVIDENCE.md). No live site is contacted.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const writes = [];
const hero = {
  id: '10001',
  key: 'KAN-1',
  fields: {
    summary: 'Approve enterprise contract redlines',
    duedate: '2020-01-01',
    status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
    priority: { name: 'Medium' },
    labels: [],
    assignee: { displayName: 'Owner One', accountId: 'owner-1' },
    reporter: { displayName: 'Rita Reporter', accountId: 'rep-1' },
    issuelinks: [
      { type: { name: 'Blocks' }, outwardIssue: { key: 'KAN-2', fields: { summary: 'Launch', status: { name: 'To Do' } } } },
      { type: { name: 'Blocks' }, outwardIssue: { key: 'KAN-3', fields: { summary: 'Pricing', status: { name: 'To Do' } } } },
    ],
  },
};
const conn = (nodes) => ({
  edges: nodes.map((node) => ({ node })),
  pageInfo: { hasNextPage: false, endCursor: null },
});
const work = (n, prefix) =>
  conn(
    Array.from({ length: n }, (_, i) => ({
      id: `${prefix}-${i}`,
      key: `${prefix}-${i + 1}`,
      summary: 'work',
      webUrl: `https://example.atlassian.net/browse/${prefix}-${i + 1}`,
      status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
    })),
  );
const loads = { 'owner-1': 12, p1: 2, t1: 1 };

async function requestJira(url, opts = {}) {
  const u = String(url);
  const json = (body, ok = true, status = 200) => ({ ok, status, json: async () => body });
  if (u.includes('/issue/KAN-1?')) return json(hero);
  if (u.includes('/issue/NOPE-9')) return json({}, false, 404);
  if (u.includes('/user/search')) {
    if (u.includes('Priya')) return json([{ accountId: 'p1', displayName: 'Priya' }]);
    if (u.includes('Sam')) {
      return json([
        { accountId: 's1', displayName: 'Sam A' },
        { accountId: 's2', displayName: 'Sam B' },
      ]);
    }
    return json([]);
  }
  if (u.includes('/mypermissions')) {
    return json({
      permissions: {
        EDIT_ISSUES: { havePermission: true },
        ASSIGN_ISSUES: { havePermission: true },
      },
    });
  }
  if (opts.method === 'PUT') {
    writes.push({ url: u, body: opts.body });
    return json({}, true, 204);
  }
  return json({}, false, 404);
}

async function requestTeamworkGraph(query, variables, operationName) {
  const json = (data) => ({ status: 200, json: async () => ({ data }) });
  if (operationName.endsWith('issueComments')) {
    return json({
      jiraWorkItemComments: conn([
        { createdAt: new Date().toISOString(), author: { name: 'A', accountId: 'a1' } },
        { createdAt: new Date().toISOString(), author: { name: 'B', accountId: 'b1' } },
      ]),
    });
  }
  if (operationName.endsWith('issueGoals')) {
    return json({ jiraWorkItemGoals: conn([{ id: 'g1', name: 'Q4 launch', url: 'https://example.atlassian.net/g1' }]) });
  }
  if (operationName.endsWith('userTeams')) {
    // Owner's FIRST team is single-user; teammates live in the second.
    // Probing only team[0] used to hide them and falsely report that
    // no delegation candidate exists.
    return json({
      atlassianUserInTeams: conn([
        { id: 'team-solo', displayName: 'Solo' },
        { id: 'team-ops', displayName: 'Ops' },
      ]),
    });
  }
  if (operationName.endsWith('teamMembers')) {
    return json({
      atlassianTeamMembers:
        variables.teamAri === 'team-solo'
          ? conn([{ accountId: 'owner-1', name: 'Owner One' }])
          : conn([
              { accountId: 'owner-1', name: 'Owner One' },
              { accountId: 'p1', name: 'Priya' },
              { accountId: 't1', name: 'Tom' },
            ]),
    });
  }
  if (operationName.endsWith('assignedWorkItems')) {
    const id = String(variables.userId).split('/').pop();
    return json({ atlassianUserAssignedJiraWorkItems: work(loads[id] ?? 0, `W${id}`) });
  }
  return { status: 200, json: async () => ({ errors: [{ message: 'unknown operation' }] }) };
}

const forgeApiStub = {
  default: { asUser: () => ({ requestJira, requestTeamworkGraph }) },
  route: (strings, ...vals) => strings.reduce((acc, s, i) => acc + s + (vals[i] ?? ''), ''),
};
class ResolverStub {
  constructor() { this.defs = {}; }
  define(key, fn) { this.defs[key] = fn; }
  getDefinitions() { return this.defs; }
}
const origLoad = Module._load;
Module._load = function (request, ...rest) {
  if (request === '@forge/api') return forgeApiStub;
  if (request === '@forge/resolver') return { default: ResolverStub };
  return origLoad.call(this, request, ...rest);
};
const idx = require('../src/index');
Module._load = origLoad;

const CTX = {
  context: {
    cloudId: 'cloud-1',
    siteUrl: 'https://example.atlassian.net',
    accountId: 'owner-1',
  },
};

test('get-issue-context handler: top-level issueKey, full bundle, candidates lightest first', async () => {
  const b = await idx.getIssueContext({ issueKey: ' kan-1 ', ...CTX });
  assert.equal(b.triage.score, 100);
  assert.equal(b.triage.level, 'High');
  assert.equal(b.triage.bottleneck.active, true);
  assert.deepEqual(b.reassign.candidates.map((c) => c.name), ['Tom', 'Priya']);
  assert.deepEqual(b.notes, []);
});

test('suggest-priority / find-related-issues / who-is-involved handlers shape their slices', async () => {
  const s = await idx.suggestPriority({ issueKey: 'KAN-1', ...CTX });
  assert.equal(s.triage.score, 100);
  assert.equal(s.actions.priority.shouldApply, true);
  assert.equal(s.actions.priority.recommended, 'High');

  const r = await idx.findRelatedIssues({ issueKey: 'KAN-1', ...CTX });
  assert.deepEqual(r.related.blocks.map((x) => x.key), ['KAN-2', 'KAN-3']);

  const w = await idx.whoIsInvolved({ issueKey: 'KAN-1', ...CTX });
  assert.equal(w.assignee.name, 'Owner One');
  assert.equal(w.people.assigneeOpenCount, 12);
  assert.deepEqual(w.goals.map((g) => g.name), ['Q4 launch']);
});

test('what-is-person-working-on: named person, asking user, ambiguous name', async () => {
  const priya = await idx.whatIsPersonWorkingOn({ person: 'Priya', ...CTX });
  assert.equal(priya.person, 'Priya');
  assert.equal(priya.openCount, 2);

  const self = await idx.whatIsPersonWorkingOn({ ...CTX });
  assert.equal(self.person, 'the asking user');
  assert.equal(self.openCount, 12);

  const sam = await idx.whatIsPersonWorkingOn({ person: 'Sam', ...CTX });
  assert.match(sam.notes[0], /matches 2 people/);
  assert.equal(sam.openCount, undefined);
});

test('inputs-wrapped payloads are honoured; top-level input wins', async () => {
  const wrapped = await idx.getIssueContext({ inputs: { issueKey: 'KAN-1' }, ...CTX });
  assert.equal(wrapped.triage.score, 100);

  const wrappedPerson = await idx.whatIsPersonWorkingOn({ inputs: { person: 'Priya' } });
  assert.equal(wrappedPerson.openCount, 2);

  const both = await idx.getIssueContext({
    issueKey: 'KAN-1',
    inputs: { issueKey: 'NOPE-9' },
    ...CTX,
  });
  assert.equal(both.triage.score, 100);
});

test('missing, garbage and unreadable keys never fabricate a score', async () => {
  const none = await idx.getIssueContext({ ...CTX });
  assert.match(none.notes[0], /No issue key was given/);
  assert.equal(none.triage, undefined);

  const garbage = await idx.getIssueContext({ issueKey: 'not a key!!', ...CTX });
  assert.match(garbage.notes[0], /not shaped like a Jira issue key/);
  assert.equal(garbage.triage, undefined);

  const unreadable = await idx.suggestPriority({ issueKey: 'NOPE-9', ...CTX });
  assert.equal(unreadable.issue.key, 'NOPE-9');
  assert.match(unreadable.notes[0], /could not be read/);
  assert.equal(unreadable.triage, undefined);
});

test('candidates are found across the owner teams, not only the first team', async () => {
  const b = await idx.getIssueContext({ issueKey: 'KAN-1', ...CTX });
  assert.equal(b.reassign.available, true);
  assert.ok(b.reassign.candidates.every((c) => c.accountId !== 'owner-1'));
});

test('panel write path: reassign applies only to a current candidate, confirmed', async () => {
  writes.length = 0;
  const defs = idx.handler;
  const applied = await defs.applyTriageAction({
    payload: { issueKey: 'KAN-1', action: 'reassign', assigneeAccountId: 't1', confirmed: true },
    ...CTX,
  });
  assert.equal(applied.applied, true);
  assert.equal(writes.length, 1);
  assert.match(writes[0].url, /\/issue\/KAN-1\/assignee$/);
  assert.deepEqual(JSON.parse(writes[0].body), { accountId: 't1' });

  await assert.rejects(
    defs.applyTriageAction({
      payload: { issueKey: 'KAN-1', action: 'reassign', assigneeAccountId: 'owner-1', confirmed: true },
      ...CTX,
    }),
    /already the current owner/,
  );
  await assert.rejects(
    defs.applyTriageAction({
      payload: { issueKey: 'KAN-1', action: 'reassign', assigneeAccountId: 'stranger-9', confirmed: true },
      ...CTX,
    }),
    /not a current delegation candidate/,
  );
  await assert.rejects(
    defs.applyTriageAction({
      payload: { issueKey: 'KAN-1', action: 'reassign', assigneeAccountId: 't1', confirmed: false },
      ...CTX,
    }),
    /human must confirm/,
  );
  assert.equal(writes.length, 1, 'refused writes must not reach Jira');
});
