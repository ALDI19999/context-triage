'use strict';

/**
 * BIZOPS seeder — one click in the panel creates the demo scenario from
 * src/seed-data.js: 10 cross-functional issues plus 9 workload issues for
 * the hero owner, so the owner really carries 12 seeded open items and
 * the Bottleneck Flag (>10) actually fires on a clean judge site.
 * (Before 10 Dec 2026 only 10 issues were seeded and the owner held 3,
 * so the promised bottleneck could never appear — fixed.)
 *
 * Owner resolution: demo personas are matched by display name. The hero
 * owner role ("maya") falls back to the seeding user, so the bottleneck
 * reproduces even when no demo people exist on the site. Other personas
 * stay unassigned with a checklist note; the score does not depend on it.
 *
 * Score arithmetic (honest): hero = overdue 40 + blocks 2 (30) = 70 High
 * out of the box; +20 once linked to the Q4 Revenue Launch goal = 90;
 * +10 only when a second person comments within 7 days = 100.
 *
 * Robustness: project key is validated (no JQL injection), issue
 * creation retries without priority, then without duedate, if the
 * project screen rejects those fields, and partial failures are
 * reported with the keys created so far instead of throwing them away.
 * Idempotent: if `bizops-seed` issues already exist, seeding is refused.
 */

const jira = require('./jira');
const { SEED_LABEL, ISSUES, PEOPLE } = require('./seed-data');

const WORKLOAD_FILLER_COUNT = 9;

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

async function createWithFallbacks(fields, checklist, specKey) {
  try {
    return await jira.createIssue(fields);
  } catch (firstErr) {
    const noPriority = { ...fields };
    delete noPriority.priority;
    try {
      const created = await jira.createIssue(noPriority);
      checklist.push(`${specKey}: created without priority (project screen rejected it)`);
      return created;
    } catch {
      const bare = { ...noPriority };
      delete bare.duedate;
      const created = await jira.createIssue(bare);
      checklist.push(
        `${specKey}: created without priority/duedate (project screen rejected them) — set a due date manually or the score will differ`,
      );
      return created;
    }
  }
}

function issueFields(projectKey, spec, assigneeId) {
  const fields = {
    project: { key: projectKey },
    summary: spec.summary,
    issuetype: { name: spec.type || 'Task' },
    duedate: dueDateFromOffset(spec.dueOffsetDays),
    priority: { name: spec.priority || 'Medium' },
    labels: [SEED_LABEL],
    description: {
      type: 'doc',
      version: 1,
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Seeded by Context Triage (BIZOPS demo data). Safe to edit or delete.' },
          ],
        },
      ],
    },
  };
  if (assigneeId) fields.assignee = { accountId: assigneeId };
  return fields;
}

async function seedBizops(projectKey) {
  if (!/^[A-Z][A-Z0-9_]{1,9}$/.test(String(projectKey || ''))) {
    throw new Error(`Invalid project key "${projectKey}" — expected e.g. BIZOPS`);
  }
  const existing = await findSeededIssues(projectKey);
  if (existing.length > 0) {
    return { seeded: false, reason: 'already-seeded', existingKeys: existing };
  }

  const accountByPerson = {};
  for (const person of PEOPLE) {
    accountByPerson[person.key] = await resolveUser(person.name);
  }
  const checklist = [];
  if (!accountByPerson.maya) {
    try {
      const me = await jira.myself();
      accountByPerson.maya = me.accountId;
      checklist.push(
        `Demo owner "Maya Chen" not found — hero + workload assigned to you (${me.displayName || 'seeding user'}) so the bottleneck reproduces`,
      );
    } catch {
      checklist.push('Demo owner not found and seeding user could not be resolved — assign the hero issue manually');
    }
  }
  const unassignedPersonas = PEOPLE.filter((p) => p.key !== 'maya' && !accountByPerson[p.key]).map((p) => p.name);
  if (unassignedPersonas.length > 0) {
    checklist.push(`Demo people not on this site (${unassignedPersonas.join(', ')}) — their issues are unassigned; score/bottleneck do not depend on them`);
  }

  const createdKeys = {};
  const failures = [];
  for (const spec of ISSUES) {
    try {
      const created = await createWithFallbacks(
        issueFields(projectKey, spec, accountByPerson[spec.assignee]),
        checklist,
        spec.key,
      );
      createdKeys[spec.key] = created.key;
    } catch (err) {
      failures.push(`${spec.key}: ${String((err && err.message) || err)}`);
    }
  }

  // Workload filler: hero owner must exceed the bottleneck threshold (10).
  const fillerKeys = [];
  for (let i = 1; i <= WORKLOAD_FILLER_COUNT; i += 1) {
    const spec = {
      summary: `Launch operations follow-up ${i} (owner workload)`,
      type: 'Task',
      dueOffsetDays: 5 + i,
      priority: 'Low',
    };
    try {
      const created = await createWithFallbacks(
        issueFields(projectKey, spec, accountByPerson.maya),
        checklist,
        `workload-${i}`,
      );
      fillerKeys.push(created.key);
    } catch (err) {
      failures.push(`workload-${i}: ${String((err && err.message) || err)}`);
    }
  }

  const heroKey = createdKeys['BIZOPS-1'];
  if (heroKey) {
    for (const blocked of ['BIZOPS-2', 'BIZOPS-3']) {
      if (createdKeys[blocked]) {
        try {
          await jira.createIssueLink('Blocks', createdKeys[blocked], heroKey);
        } catch (err) {
          failures.push(`link ${heroKey} blocks ${createdKeys[blocked]}: ${String((err && err.message) || err)}`);
        }
      }
    }
    try {
      await jira.addComment(
        heroKey,
        'Launch is blocked on this approval — Sales cannot send the enterprise terms until Legal signs off. Escalating here because two launch tasks are waiting on it.',
      );
    } catch (err) {
      failures.push(`hero comment: ${String((err && err.message) || err)}`);
    }
    checklist.push(
      `Open ${heroKey}: expect 70/100 High (overdue + blocks 2) and a Bottleneck flag (owner carries 12 seeded open items)`,
      `Link ${heroKey} to the "Q4 Revenue Launch" goal in Atlas (Goals -> link work) to reach 90; a second commenter within 7 days reaches 100`,
    );
  }
  if (failures.length > 0) {
    checklist.push(`Partial seed — ${failures.length} step(s) failed: ${failures.join('; ')}`);
  }

  return {
    seeded: Object.keys(createdKeys).length > 0,
    projectKey,
    createdKeys,
    workloadKeys: fillerKeys,
    failures,
    checklist,
  };
}

module.exports = { seedBizops, WORKLOAD_FILLER_COUNT };
