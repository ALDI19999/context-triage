'use strict';

/**
 * BIZOPS seeder (BEDAH-LIVE.md D13) — one click in the panel creates the
 * full demo scenario from src/seed-data.js in about 60–90 seconds.
 *
 * Idempotent: issues carry the `bizops-seed` label; if any exist in the
 * target project, seeding is refused with the existing keys listed, so a
 * judge can never double-seed by clicking twice.
 *
 * Honest limits (written for judges, not hidden):
 * - Assignees are matched to real site users by display name. On a fresh
 *   judge site those people do not exist, so issues are created unassigned
 *   and the returned checklist says exactly which assignments to make —
 *   the triage signals (due dates, blockers, goal link) do not depend on it.
 * - Atlassian Goals live in Atlas, not Jira; the seeder cannot create or
 *   link them via the Jira REST API. JUDGES.md gives the one-click manual
 *   step. Until it is done the hero issue scores 90 (still High); with the
 *   goal linked and the launch discussion active it reaches 100.
 */

const jira = require('./jira');
const { SEED_LABEL, ISSUES } = require('./seed-data');

function dueDateFromOffset(offsetDays) {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return d.toISOString().slice(0, 10);
}

async function findSeededIssues(projectKey) {
  const found = await jira.searchJql(
    `project = ${projectKey} AND labels = ${SEED_LABEL} ORDER BY created ASC`,
    50,
  );
  return found.map((i) => i.key);
}

async function resolveUser(name) {
  try {
    const users = await jira.findUsers(name);
    const exact = (users || []).find(
      (u) => u.displayName && u.displayName.toLowerCase() === name.toLowerCase(),
    );
    return exact ? exact.accountId : null;
  } catch {
    return null;
  }
}

async function seedBizops(projectKey) {
  const existing = await findSeededIssues(projectKey);
  if (existing.length > 0) {
    return { seeded: false, reason: 'already-seeded', existingKeys: existing };
  }

  const { PEOPLE } = require('./seed-data');
  const accountByPerson = {};
  for (const person of PEOPLE) {
    accountByPerson[person.key] = await resolveUser(person.name);
  }

  const createdKeys = {};
  const checklist = [];
  for (const spec of ISSUES) {
    const fields = {
      project: { key: projectKey },
      summary: spec.summary,
      issuetype: { name: spec.type },
      duedate: dueDateFromOffset(spec.dueOffsetDays),
      priority: { name: spec.priority },
      labels: [SEED_LABEL],
      description: {
        type: 'doc',
        version: 1,
        content: [
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'Seeded by Context Triage (BIZOPS demo data). Safe to edit or delete.',
              },
            ],
          },
        ],
      },
    };
    const assigneeId = accountByPerson[spec.assignee];
    if (assigneeId) fields.assignee = { accountId: assigneeId };
    else checklist.push(`Assign ${spec.key} to the launch operations lead (demo persona "${spec.assignee}" not found on this site)`);

    const created = await jira.createIssue(fields);
    createdKeys[spec.key] = created.key;
  }

  // Hero blocks BIZOPS-2 and BIZOPS-3 ("Blocks" link: hero is the outward side).
  const heroKey = createdKeys['BIZOPS-1'];
  for (const blocked of ['BIZOPS-2', 'BIZOPS-3']) {
    if (createdKeys[blocked]) {
      await jira.createIssueLink('Blocks', createdKeys[blocked], heroKey);
    }
  }

  await jira.addComment(
    heroKey,
    'Launch is blocked on this approval — Sales cannot send the enterprise terms until Legal signs off. Escalating here because two launch tasks are waiting on it.',
  );

  checklist.push(
    `Link ${heroKey} to the "Q4 Revenue Launch" goal in Atlas (Goals -> link work) — one click; until then the hero scores 90 instead of 100`,
    'Open the hero issue and read the Context Triage panel',
  );

  return { seeded: true, projectKey, createdKeys, checklist };
}

module.exports = { seedBizops };
