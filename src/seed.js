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

async function findSeededIssueObjects(projectKey) {
  return jira.searchJql(
    `project = ${projectKey} AND labels = ${SEED_LABEL} ORDER BY created ASC`,
    50,
  );
}

async function findSeededIssues(projectKey) {
  const found = await findSeededIssueObjects(projectKey);
  return found.map((i) => i.key);
}

/** Outward Blocks links on the hero = issues the hero blocks (+15 each). */
function heroBlockedKeys(issue) {
  const links = (issue && issue.fields && issue.fields.issuelinks) || [];
  return links
    .filter((l) => l.type && l.type.name === 'Blocks' && l.outwardIssue)
    .map((l) => l.outwardIssue.key);
}

function missingHeroLinks(issue, blockedKeys) {
  const present = new Set(heroBlockedKeys(issue));
  return blockedKeys.filter((key) => key && !present.has(key));
}

/**
 * Create any missing hero->blocked links, then re-read the hero and prove
 * both outward Blocks links exist. Live 10 Dec 2026 the hero showed
 * 40/100 (overdue only) while docs claimed 70 (overdue + blocks 2):
 * link creation had never been verified, and an already-seeded site
 * could never be repaired because seeding refused to run again.
 */
/** Blocks links pointing the wrong way on the hero (hero shown as blocked
 *  BY a wanted issue). Per Atlassian's issue-linking model, a GET on an
 *  issue that is blocked lists the blocker as inwardIssue, while issues
 *  it blocks appear as outwardIssue — so an inwardIssue in the wanted set
 *  is a reversed link that scores 0 and blocks re-creation as a duplicate. */
function reversedHeroLinks(issue, blockedKeys) {
  const wanted = new Set(blockedKeys.filter(Boolean));
  const links = (issue && issue.fields && issue.fields.issuelinks) || [];
  return links.filter(
    (l) => l.type && l.type.name === 'Blocks' && l.inwardIssue && wanted.has(l.inwardIssue.key),
  );
}

async function ensureHeroLinks(heroKey, blockedKeys, api = jira) {
  const wanted = blockedKeys.filter(Boolean);
  const errors = [];
  let flipped = false;
  async function dropReversed(issue, keys) {
    for (const link of reversedHeroLinks(issue, keys)) {
      if (!link.id || typeof api.deleteIssueLink !== 'function') continue;
      try { await api.deleteIssueLink(link.id); }
      catch (err) { errors.push(`delete reversed link ${link.id}: ${String((err && err.message) || err)}`); }
    }
  }
  async function attempt(keys, inwardIsBlocked) {
    for (const blockedKey of keys) {
      try {
        if (inwardIsBlocked) await api.createIssueLink('Blocks', blockedKey, heroKey);
        else await api.createIssueLink('Blocks', heroKey, blockedKey);
      } catch (err) {
        // One duplicate/rejected link must not abort repair of the other.
        errors.push(`link ${heroKey}->${blockedKey}: ${String((err && err.message) || err)}`);
      }
    }
  }
  let issue = await api.getIssue(heroKey);
  await dropReversed(issue, wanted);
  await attempt(missingHeroLinks(issue, wanted), true);
  issue = await api.getIssue(heroKey);
  let missing = missingHeroLinks(issue, wanted);
  if (missing.length > 0) {
    // POST direction is documented ambiguously across sources; trust only
    // the re-read. If the first direction did not land as outwardIssue on
    // the hero, remove any reversed links and create the opposite way.
    flipped = true;
    await dropReversed(issue, missing);
    await attempt(missing, false);
    issue = await api.getIssue(heroKey);
    missing = missingHeroLinks(issue, wanted);
  }
  return { present: heroBlockedKeys(issue), missing, errors, flipped };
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

const PROJECT_KEY_RE = /^[A-Z][A-Z0-9_]{1,9}$/;

/**
 * Pick where demo issues land. The requested project (BIZOPS) is used only
 * when the seeding user can actually SEE it; otherwise fall back to the
 * project of the issue the panel was opened from. Seeding into an
 * invisible project "succeeds" (create permission) but the issues can
 * never be opened or found in JQL (measured live 10 Dec 2026).
 */
function chooseSeedProject(requested, requestedVisible, fallback, fallbackVisible) {
  if (requestedVisible) return requested;
  if (fallback && fallback !== requested && fallbackVisible) return fallback;
  return null;
}

async function seedBizops(requestedProjectKey, fallbackProjectKey) {
  if (!PROJECT_KEY_RE.test(String(requestedProjectKey || ''))) {
    throw new Error(`Invalid project key "${requestedProjectKey}" — expected e.g. BIZOPS`);
  }
  const fallback =
    fallbackProjectKey && PROJECT_KEY_RE.test(String(fallbackProjectKey))
      ? String(fallbackProjectKey)
      : null;
  const requestedVisible = Boolean(await jira.getProject(requestedProjectKey));
  const fallbackVisible =
    fallback && fallback !== requestedProjectKey ? Boolean(await jira.getProject(fallback)) : false;
  const projectKey = chooseSeedProject(
    requestedProjectKey,
    requestedVisible,
    fallback,
    fallbackVisible,
  );
  if (!projectKey) {
    throw new Error(
      `Project ${requestedProjectKey} is not visible to you (missing or no Browse permission), ` +
        'so seeded issues would be unopenable. Open this panel from an issue in a project ' +
        'you can browse and seed again — the demo data will land there instead.',
    );
  }
  const existingObjects = await findSeededIssueObjects(projectKey);
  const existing = existingObjects.map((i) => i.key);
  if (existing.length > 0) {
    // Repair path: an earlier seed may have created issues without the
    // hero Blocks links (hero then scores 40, not the claimed 70).
    // Re-running Seed now verifies/repairs those links idempotently.
    const keyBySummary = new Map(
      existingObjects.map((i) => [i.fields && i.fields.summary, i.key]),
    );
    const heroSpec = ISSUES.find((spec) => spec.hero);
    const heroKey = heroSpec && keyBySummary.get(heroSpec.summary);
    const blockedKeys = ISSUES.filter((spec) => spec.blockedByHero)
      .map((spec) => keyBySummary.get(spec.summary))
      .filter(Boolean);
    const checklist = [
      `Found ${existing.length} of 19 seeded issue(s) in ${projectKey}. Re-running Seed only verifies/repairs the hero Blocks links — it does not top up a partial seed, reset due dates/priorities, or undo write actions you already applied.`,
    ];
    if (existing.length < 19) {
      checklist.push(
        'Partial seed: fewer than 19 demo issues exist, so the Bottleneck Flag (12 owner items) may not reproduce. Delete the bizops-seed issues and seed again for the full scenario.',
      );
    }
    if (!heroKey) {
      checklist.push('Hero issue not found among the seeded issues — the 70/100 hero cannot be verified; delete the bizops-seed issues and seed again.');
    }
    let linkCheck = null;
    if (heroKey && blockedKeys.length > 0) {
      try {
        linkCheck = await ensureHeroLinks(heroKey, blockedKeys);
        checklist.push(
          linkCheck.missing.length === 0
            ? `Hero links verified: ${heroKey} blocks ${linkCheck.present.join(', ')} — expect 70/100 High (overdue 40 + blocks 30) while the hero is still overdue and those issues are still open`
            : `Hero link repair incomplete: ${heroKey} still missing Blocks link(s) to ${linkCheck.missing.join(', ')} — hero will score below 70 until fixed`,
        );
      } catch (err) {
        checklist.push(`Hero link repair failed: ${String((err && err.message) || err)}`);
      }
    }
    return {
      seeded: false,
      reason: 'already-seeded',
      projectKey,
      requestedProjectKey,
      existingKeys: existing,
      heroKey: heroKey || null,
      linkCheck,
      checklist,
    };
  }

  const accountByPerson = {};
  for (const person of PEOPLE) {
    accountByPerson[person.key] = await resolveUser(person.name);
  }
  const checklist = [];
  if (projectKey !== requestedProjectKey) {
    checklist.push(
      `Project ${requestedProjectKey} is not visible to you — seeded into ${projectKey} instead so every demo issue is openable`,
    );
  }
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
  let heroLinkCheck = null;
  if (heroKey) {
    try {
      heroLinkCheck = await ensureHeroLinks(
        heroKey,
        ['BIZOPS-2', 'BIZOPS-3'].map((k) => createdKeys[k]).filter(Boolean),
      );
      if (heroLinkCheck.missing.length > 0) {
        failures.push(
          `hero Blocks links unverified: missing ${heroLinkCheck.missing.join(', ')} (hero will score 40, not 70)`,
        );
      }
    } catch (err) {
      failures.push(`link ${heroKey} blocks BIZOPS-2/BIZOPS-3: ${String((err && err.message) || err)}`);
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
      heroLinkCheck && heroLinkCheck.missing.length === 0
        ? `Open ${heroKey}: hero Blocks links verified (${heroLinkCheck.present.join(', ')}) — expect 70/100 High (overdue + blocks 2 open issues) and a Bottleneck flag (owner carries 12 seeded open items)`
        : `Open ${heroKey}: WARNING hero Blocks links not verified — score may be 40/100 Medium (overdue only), not 70; re-run Seed to repair`,
      `Optional: create a "Q4 Revenue Launch" goal in Atlas if it does not exist yet (the seeder cannot create Goals), link ${heroKey} to it (Goals -> link work) to reach 90; a second commenter within 7 days reaches 100`,
    );
  }
  if (failures.length > 0) {
    checklist.push(`Partial seed — ${failures.length} step(s) failed: ${failures.join('; ')}`);
  }

  // Prove the seeded issues are actually findable by the seeding user —
  // creation alone proved nothing on 10 Dec 2026 (invisible BIZOPS).
  let visibleSeededKeys = [];
  try {
    visibleSeededKeys = await findSeededIssues(projectKey);
  } catch {
    visibleSeededKeys = [];
  }
  const createdCount = Object.keys(createdKeys).length + fillerKeys.length;
  checklist.push(
    visibleSeededKeys.length > 0
      ? `Verified visible: ${visibleSeededKeys.length} seeded issue(s) searchable in ${projectKey} (labels = ${SEED_LABEL})`
      : `Warning: ${createdCount} issue(s) created in ${projectKey} but none are searchable yet — check Browse permission / search indexing`,
  );

  return {
    seeded: Object.keys(createdKeys).length > 0,
    projectKey,
    requestedProjectKey,
    createdKeys,
    workloadKeys: fillerKeys,
    visibleSeededKeys,
    failures,
    checklist,
  };
}

module.exports = { seedBizops, chooseSeedProject, heroBlockedKeys, missingHeroLinks, reversedHeroLinks, ensureHeroLinks, WORKLOAD_FILLER_COUNT };
