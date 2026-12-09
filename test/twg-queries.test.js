'use strict';

/**
 * Regression tests for the 10 Dec 2026 live-shape fixes:
 * - curated Teamwork Graph fields are Relay connections, not plain lists;
 * - `since` is an ISO-8601 duration;
 * - Done work items never count toward owner workload/bottleneck.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { Q, COMMENTS_SINCE, normalizeNode, isDoneWorkItem } = require('../src/twg-queries');
const { assembleContext } = require('../src/assemble');

test('every curated query selects edges/node/pageInfo with an inline fragment', () => {
  for (const [name, doc] of Object.entries(Q)) {
    assert.match(doc, /edges \{ node \{ \.\.\. on \w+/, name);
    assert.match(doc, /pageInfo \{ hasNextPage endCursor \}/, name);
    assert.match(doc, new RegExp(`query contexttriage_${name}\\(`), name);
  }
});

test('comments since is an ISO-8601 duration, not a timestamp', () => {
  assert.equal(COMMENTS_SINCE, 'P90D');
  assert.match(Q.issueComments, /\$since: String!/);
});

test('normalizeNode maps title->summary and author displayName->name', () => {
  const n = normalizeNode({ title: 'T', author: { displayName: 'Maya', accountId: 'a1' } });
  assert.equal(n.summary, 'T');
  assert.deepEqual(n.author, { name: 'Maya', accountId: 'a1' });
});

test('assignedWork query uses statusCategory.key (status.key is FieldUndefined live)', () => {
  assert.match(Q.assignedWorkItems, /status \{ name statusCategory \{ key \} \}/);
  assert.doesNotMatch(Q.assignedWorkItems, /status \{ name key \}/);
});

test('isDoneWorkItem recognises statusCategory key and name', () => {
  assert.equal(isDoneWorkItem({ status: { name: 'Done', statusCategory: { key: 'done' } } }), true);
  assert.equal(isDoneWorkItem({ status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } } }), false);
  assert.equal(isDoneWorkItem({ status: { name: 'Closed' } }), true);
  assert.equal(isDoneWorkItem({ status: { key: 'indeterminate', name: 'In Progress' } }), false);
  assert.equal(isDoneWorkItem({}), false);
});

test('assembler excludes Done items from owner open count', () => {
  const items = [
    ...Array.from({ length: 10 }, (_, i) => ({ key: `X-${i}`, summary: 'open', status: { name: 'To Do', key: 'new' } })),
    { key: 'X-99', summary: 'done', status: { name: 'Done', key: 'done' } },
    { key: 'X-100', summary: 'done2', status: { name: 'Done', key: 'done' } },
  ];
  const b = assembleContext({
    issueKey: 'X-1',
    issue: { key: 'X-1', fields: { summary: 's', status: { name: 'To Do' }, assignee: { displayName: 'Maya', accountId: 'a1' } } },
    comments: { items: [] },
    goals: { items: [] },
    assignedWork: { items },
    teams: { items: [] },
    teamMembers: { items: [] },
    now: new Date('2026-12-10T00:00:00Z'),
  });
  assert.equal(b.people.assigneeOpenCount, 10);
  assert.equal(b.triage.bottleneck.active, false);
});
