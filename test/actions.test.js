'use strict';

/**
 * Honest write-action regressions (15 Dec 2026, KAN-22): permission was
 * active, but the panel still offered "Apply priority: Medium" on a
 * 0/100 Low issue already at Low priority, and "Add label
 * triage-reviewed" when that label was already present. A write button
 * must exist only when the recommendation actually calls for that write.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { recommendPriority, labelAction } = require('../src/actions');
const { assembleContext } = require('../src/assemble');

test('KAN-22 shape: 0/100 Low at Low priority is keep, never Apply Medium', () => {
  const r = recommendPriority({ currentPriority: 'Low', level: 'Low', score: 0 });
  assert.equal(r.current, 'Low');
  assert.equal(r.recommended, 'Low');
  assert.equal(r.shouldApply, false);
  assert.match(r.reason, /already matches/);
});

test('Apply priority only when score level recommends above current priority', () => {
  const hero = recommendPriority({ currentPriority: 'Medium', level: 'High', score: 70 });
  assert.equal(hero.recommended, 'High');
  assert.equal(hero.shouldApply, true);

  const medium = recommendPriority({ currentPriority: 'Low', level: 'Medium', score: 43 });
  assert.equal(medium.recommended, 'Medium');
  assert.equal(medium.shouldApply, true);
});

test('equal or higher current priority is never bumped or lowered', () => {
  for (const [currentPriority, level, score] of [
    ['Medium', 'Medium', 40],
    ['High', 'Medium', 43],
    ['Highest', 'Low', 0],
  ]) {
    const r = recommendPriority({ currentPriority, level, score });
    assert.equal(r.shouldApply, false, `${currentPriority}/${level}`);
  }
  // Lowest -> Low is a genuine recommendation above current.
  assert.equal(
    recommendPriority({ currentPriority: 'Lowest', level: 'Low', score: 10 }).shouldApply,
    true,
  );
});

test('missing priority may be set; custom priority and Done are never overwritten', () => {
  const missing = recommendPriority({ currentPriority: '', level: 'Medium', score: 43 });
  assert.equal(missing.shouldApply, true);
  assert.equal(missing.recommended, 'Medium');

  const custom = recommendPriority({ currentPriority: 'P1 - Customer', level: 'High', score: 90 });
  assert.equal(custom.shouldApply, false);
  assert.match(custom.reason, /not a standard Jira priority/);

  const done = recommendPriority({ currentPriority: 'Low', level: 'Done', score: 0 });
  assert.equal(done.shouldApply, false);
  assert.equal(done.recommended, null);
});

test('Add label only when triage-reviewed is absent', () => {
  const present = labelAction(['bizops-seed', 'triage-reviewed']);
  assert.equal(present.present, true);
  assert.equal(present.shouldApply, false);
  assert.match(present.reason, /already present/);

  const absent = labelAction(['bizops-seed']);
  assert.equal(absent.present, false);
  assert.equal(absent.shouldApply, true);
});

function bundle({ priority, labels, duedate, blocks }) {
  return assembleContext({
    issueKey: 'KAN-22',
    issue: {
      key: 'KAN-22',
      fields: {
        summary: 'Issue',
        status: { name: 'In Progress' },
        priority: priority ? { name: priority } : null,
        duedate: duedate || null,
        assignee: { displayName: 'Aldi Ferdiansyah', accountId: 'owner-1' },
        reporter: null,
        issuelinks: (blocks || []).map((key) => ({
          type: { name: 'Blocks' },
          outwardIssue: { key, fields: { summary: key, status: { name: 'To Do' } } },
        })),
        labels,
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
    teams: { items: [] },
    teamMembers: { items: [] },
    teamLoads: [{ name: 'Aldi Ferdiansyah', accountId: 'owner-1', openCount: 12 }],
    now: new Date('2026-12-15T00:45:00Z'),
  });
}

test('bundle carries KAN-22 labels and no-write action state', () => {
  const b = bundle({
    priority: 'Low',
    labels: ['triage-reviewed', 'bizops-seed', 'triage-reviewed'],
  });
  assert.equal(b.triage.score, 0);
  assert.equal(b.triage.level, 'Low');
  assert.equal(b.triage.bottleneck.active, true);
  assert.deepEqual(b.issue.labels, ['triage-reviewed', 'bizops-seed']);
  assert.equal(b.actions.priority.shouldApply, false);
  assert.equal(b.actions.priority.current, 'Low');
  assert.equal(b.actions.label.present, true);
  assert.equal(b.actions.label.shouldApply, false);
});

test('bundle still offers Apply High for the hero shape', () => {
  const b = bundle({
    priority: 'Medium',
    labels: ['bizops-seed'],
    duedate: '2026-12-13',
    blocks: ['KAN-5', 'KAN-6'],
  });
  assert.equal(b.triage.score, 70);
  assert.equal(b.triage.level, 'High');
  assert.equal(b.actions.priority.shouldApply, true);
  assert.equal(b.actions.priority.recommended, 'High');
  assert.equal(b.actions.label.shouldApply, true);
});

test('panel renders writes only from bundle shouldApply state', () => {
  const app = fs.readFileSync(
    path.join(__dirname, '..', 'static/context-panel/src/App.jsx'),
    'utf8',
  );
  assert.doesNotMatch(app, /nextPriority/);
  assert.match(app, /priorityAction\.shouldApply \?/);
  assert.match(app, /labelAction\.shouldApply \?/);
  assert.match(app, /Keep priority/);
  assert.match(app, /already present/);
});
