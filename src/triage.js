'use strict';

/**
 * Context Triage — deterministic priority scoring (pure, no I/O, unit-testable).
 *
 * Design contract (AUDIT-NEON-KATEGORI.md delta 2, BEDAH-LIVE.md D23):
 * - The Urgency & Business Impact Score measures how much this issue matters.
 *   It is NEVER reduced by how busy the assignee is. An urgent legal contract
 *   does not become less urgent because its owner is overloaded.
 * - Execution risk is reported separately as a Bottleneck Flag. The flag
 *   recommends delegation; it does not change the score.
 * - Every point is explainable: `signals` echoes the raw inputs and each
 *   reason carries the points it contributed. The weights table is published
 *   in the README on purpose — auditability is a feature, not a detail.
 */

const WEIGHTS = Object.freeze({
  dueOverdue: 40,
  dueWithin2Days: 30,
  dueWithin5Days: 15,
  blocksPerIssue: 15,
  blocksMax: 30,
  linkedGoal: 20,
  crossPartyActivity: 10,
});

/** Assignee open-item count strictly above this raises the Bottleneck Flag. */
const BOTTLENECK_THRESHOLD = 10;

const DONE_STATUS_NAMES = new Set(['done', 'closed', 'resolved', 'complete', 'completed']);

/** Parse a YYYY-MM-DD date (Jira `duedate` format) to a UTC day number. */
function dayNumber(isoDate) {
  if (typeof isoDate !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  if (!m) return null;
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const utc = Date.UTC(year, month - 1, day);
  const roundTrip = new Date(utc);
  // Date.UTC silently rolls invalid dates over (2026-02-31 -> 3 Mar,
  // 2026-13-40 -> next year). An invalid due date is no due date, never
  // a fabricated overdue signal.
  if (
    roundTrip.getUTCFullYear() !== year ||
    roundTrip.getUTCMonth() !== month - 1 ||
    roundTrip.getUTCDate() !== day
  ) {
    return null;
  }
  return Math.floor(utc / 86400000);
}

function levelFor(score, isDone) {
  if (isDone) return 'Done';
  if (score >= 70) return 'High';
  if (score >= 40) return 'Medium';
  return 'Low';
}

/**
 * Score one issue.
 *
 * @param {object} input
 * @param {string|null} input.duedate - Jira duedate (YYYY-MM-DD) or null.
 * @param {string} [input.statusName] - Jira status name, e.g. "In Progress".
 * @param {string} [input.statusCategoryKey] - Jira statusCategory key; 'done' scores 0 even when the status name is custom (e.g. "Shipped").
 * @param {number} [input.blocksCount] - how many issues this issue blocks.
 * @param {string[]} [input.blockedByKeys] - keys of issues blocking this one.
 * @param {string[]} [input.goalNames] - names of linked Atlassian Goals.
 * @param {number} [input.recentCommenterCount] - distinct commenters, last 7 days.
 * @param {number|null} [input.assigneeOpenCount] - open items of the assignee.
 * @param {Date} [input.now] - injectable clock for tests.
 * @returns {{score:number, level:string, reasons:string[],
 *            signals:object, bottleneck:object, warnings:string[]}}
 */
function scoreIssue(input) {
  const {
    duedate = null,
    statusName = '',
    blocksCount = 0,
    blockedByKeys = [],
    goalNames = [],
    recentCommenterCount = 0,
    assigneeOpenCount = null,
    now = new Date(),
  } = input || {};

  const isDone =
    DONE_STATUS_NAMES.has(String(statusName).trim().toLowerCase()) ||
    String((input && input.statusCategoryKey) || '').trim().toLowerCase() === 'done';

  const scored = []; // {points, text}
  let dueInDays = null;

  const dueDay = dayNumber(duedate);
  if (dueDay !== null) {
    const today = Math.floor(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) / 86400000,
    );
    dueInDays = dueDay - today;
    if (!isDone) {
      if (dueInDays < 0) {
        scored.push({
          points: WEIGHTS.dueOverdue,
          text: `Overdue by ${Math.abs(dueInDays)} day${Math.abs(dueInDays) === 1 ? '' : 's'}`,
        });
      } else if (dueInDays <= 2) {
        scored.push({
          points: WEIGHTS.dueWithin2Days,
          text: dueInDays === 0 ? 'Due today' : `Due in ${dueInDays} day${dueInDays === 1 ? '' : 's'}`,
        });
      } else if (dueInDays <= 5) {
        scored.push({ points: WEIGHTS.dueWithin5Days, text: `Due in ${dueInDays} days` });
      }
    }
  }

  const safeBlocks = Math.max(0, Math.floor(Number(blocksCount) || 0));
  if (!isDone && safeBlocks > 0) {
    scored.push({
      points: Math.min(safeBlocks * WEIGHTS.blocksPerIssue, WEIGHTS.blocksMax),
      text: `Blocks ${safeBlocks} issue${safeBlocks === 1 ? '' : 's'}`,
    });
  }

  const goals = Array.isArray(goalNames) ? goalNames.filter(Boolean) : [];
  if (!isDone && goals.length > 0) {
    scored.push({ points: WEIGHTS.linkedGoal, text: `Linked to goal ${goals[0]}` });
  }

  const commenters = Math.max(0, Math.floor(Number(recentCommenterCount) || 0));
  if (!isDone && commenters >= 2) {
    scored.push({
      points: WEIGHTS.crossPartyActivity,
      text: `Active discussion across ${commenters} people this week`,
    });
  }

  let score = scored.reduce((sum, r) => sum + r.points, 0);
  if (isDone) score = 0;
  score = Math.min(score, 100);

  const reasons = isDone
    ? ['Already done — no triage needed']
    : scored
        .slice()
        .sort((a, b) => b.points - a.points)
        .slice(0, 4) // all four signal categories: every point stays explained
        .map((r) => r.text);

  if (!isDone && reasons.length === 0) {
    reasons.push('No urgency signals — no due date, blockers, goals, or recent discussion');
  }

  // Bottleneck Flag: separate from the score by design (see header).
  const openCount =
    assigneeOpenCount === null || assigneeOpenCount === undefined
      ? null
      : Math.max(0, Math.floor(Number(assigneeOpenCount) || 0));
  // A done issue needs no delegation, however overloaded its owner is:
  // flagging it would offer Reassign on finished work.
  const bottleneckActive =
    !isDone && openCount !== null && openCount > BOTTLENECK_THRESHOLD;
  const bottleneck = {
    active: bottleneckActive,
    assigneeOpenCount: openCount,
    threshold: BOTTLENECK_THRESHOLD,
    recommendation: bottleneckActive
      ? 'Delegate to a lighter teammate instead of relying on the overloaded owner'
      : null,
  };

  const warnings = [];
  const blockedBy = Array.isArray(blockedByKeys) ? blockedByKeys.filter(Boolean) : [];
  if (!isDone && blockedBy.length > 0) {
    warnings.push(`Blocked by ${blockedBy.join(', ')} — unblock first`);
  }

  return {
    score,
    level: levelFor(score, isDone),
    reasons,
    signals: {
      dueInDays,
      blocksCount: safeBlocks,
      goalCount: goals.length,
      recentCommenterCount: commenters,
      assigneeOpenCount: openCount,
      statusName: String(statusName || ''),
    },
    bottleneck,
    warnings,
  };
}

module.exports = { scoreIssue, WEIGHTS, BOTTLENECK_THRESHOLD };
