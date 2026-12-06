'use strict';

/**
 * BIZOPS demo dataset — "Q4 Launch & Operations Intake" (DESIGN.md Neon
 * delta 6, BEDAH-LIVE.md D13/T5).
 *
 * One click in the panel seeds a complete cross-functional intake scenario
 * in ±60–90 seconds, so judges never face an empty app and can re-create
 * the exact data from the video themselves:
 * - 10 issues across Legal / Marketing / Sales / Finance / Ops
 * - a hero issue (BIZOPS-1) that is overdue, blocks two others, and is
 *   linked to a business goal -> Urgency Score 90–100, level High
 * - an owner (Maya Chen) carrying 12 open items -> Bottleneck Flag active
 * - two lighter teammates on her team (Priya 2 open, Tom 1 open) ->
 *   delegation candidates the panel can offer
 *
 * Due dates are day OFFSETS from the seeding day so the scenario never
 * goes stale. fixtures/bizops.json mirrors this file for the offline smoke
 * tests; scripts/check-claims.mjs fails if the two drift apart.
 */

const SEED_LABEL = 'bizops-seed';

const PEOPLE = [
  { key: 'maya', name: 'Maya Chen', role: 'Launch Operations Lead', team: 'Launch Operations' },
  { key: 'priya', name: 'Priya Nair', role: 'Launch Operations Specialist', team: 'Launch Operations' },
  { key: 'tom', name: 'Tom Alvarez', role: 'Launch Operations Specialist', team: 'Launch Operations' },
  { key: 'daniel', name: 'Daniel Okafor', role: 'Legal Counsel', team: 'Legal' },
  { key: 'sara', name: 'Sara Lindqvist', role: 'Legal Counsel (EU)', team: 'Legal' },
  { key: 'kenji', name: 'Kenji Watanabe', role: 'Finance Business Partner', team: 'Revenue Operations' },
  { key: 'ana', name: 'Ana Souza', role: 'Revenue Operations Analyst', team: 'Revenue Operations' },
];

const TEAMS = ['Launch Operations', 'Legal', 'Revenue Operations'];

const GOALS = ['Q4 Revenue Launch', 'Enterprise Readiness 2026'];

/** Issues in creation order. `blocks` lists keys created earlier in the list. */
const ISSUES = [
  {
    key: 'BIZOPS-1',
    summary: 'Approve enterprise contract redlines for the Q4 launch',
    type: 'Task',
    assignee: 'maya',
    reporter: 'daniel',
    dueOffsetDays: -2,
    priority: 'Medium',
    blocks: [],
    goal: 'Q4 Revenue Launch',
    hero: true,
  },
  {
    key: 'BIZOPS-2',
    summary: 'Finalize launch pricing page copy',
    type: 'Task',
    assignee: 'priya',
    reporter: 'maya',
    dueOffsetDays: 1,
    priority: 'Medium',
    blockedByHero: true,
  },
  {
    key: 'BIZOPS-3',
    summary: 'Confirm enterprise discount approval with Sales leadership',
    type: 'Task',
    assignee: 'daniel',
    reporter: 'maya',
    dueOffsetDays: 3,
    priority: 'Medium',
    blockedByHero: true,
  },
  {
    key: 'BIZOPS-4',
    summary: 'Complete vendor security questionnaire for the launch partner',
    type: 'Task',
    assignee: 'maya',
    reporter: 'kenji',
    dueOffsetDays: 4,
    priority: 'Low',
  },
  {
    key: 'BIZOPS-5',
    summary: 'Publish sales enablement one-pager for the launch',
    type: 'Task',
    assignee: 'ana',
    reporter: 'maya',
    dueOffsetDays: 6,
    priority: 'Low',
  },
  {
    key: 'BIZOPS-6',
    summary: 'Finance sign-off on launch discount guardrails',
    type: 'Task',
    assignee: 'kenji',
    reporter: 'ana',
    dueOffsetDays: 2,
    priority: 'High',
    goal: 'Q4 Revenue Launch',
  },
  {
    key: 'BIZOPS-7',
    summary: 'Prepare support macros for launch-day escalations',
    type: 'Task',
    assignee: 'tom',
    reporter: 'maya',
    dueOffsetDays: 9,
    priority: 'Low',
  },
  {
    key: 'BIZOPS-8',
    summary: 'Regional tax review for the EU launch',
    type: 'Task',
    assignee: 'sara',
    reporter: 'daniel',
    dueOffsetDays: 12,
    priority: 'Low',
  },
  {
    key: 'BIZOPS-9',
    summary: 'Partner co-marketing approval for launch week',
    type: 'Task',
    assignee: 'maya',
    reporter: 'ana',
    dueOffsetDays: 15,
    priority: 'Low',
  },
  {
    key: 'BIZOPS-10',
    summary: 'Schedule the post-launch retrospective',
    type: 'Task',
    assignee: 'priya',
    reporter: 'maya',
    dueOffsetDays: 20,
    priority: 'Low',
    status: 'Done',
  },
];

/**
 * Open work items per person, as the Teamwork Graph would report them.
 * Maya's 12 (3 seeded BIZOPS items above plus 9 elsewhere) trip the
 * Bottleneck Flag; Priya (2 open in total) and Tom (1) are the delegation
 * candidates on her team.
 */
const WORKLOAD = {
  maya: 12,
  priya: 2,
  tom: 1,
  daniel: 3,
  sara: 2,
  kenji: 4,
  ana: 3,
};

module.exports = { SEED_LABEL, PEOPLE, TEAMS, GOALS, ISSUES, WORKLOAD };
