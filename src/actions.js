'use strict';

/**
 * Honest write-action recommendations — PURE (no Forge imports).
 *
 * The panel must never offer a write merely because a button exists:
 * - Apply priority is offered only when the deterministic score level
 *   recommends a standard Jira priority above the issue's current one
 *   (or the issue has no priority at all). A Low score on a Low issue
 *   is "keep", not an invitation to bump it to Medium.
 * - Add label is offered only when `triage-reviewed` is not already on
 *   the issue. When it is present, the panel shows that persisted state
 *   instead of offering a duplicate write.
 */

const PRIORITY_LADDER = ['Lowest', 'Low', 'Medium', 'High', 'Highest'];
const LEVEL_PRIORITY = Object.freeze({ Low: 'Low', Medium: 'Medium', High: 'High' });
const TRIAGE_LABEL = 'triage-reviewed';

function canonicalPriority(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return (
    PRIORITY_LADDER.find((p) => p.toLowerCase() === trimmed.toLowerCase()) || null
  );
}

function recommendPriority({ currentPriority, level, score } = {}) {
  const rawCurrent =
    typeof currentPriority === 'string' && currentPriority.trim()
      ? currentPriority.trim()
      : null;
  const current = canonicalPriority(rawCurrent);
  const scoreText =
    Number.isFinite(score) && typeof level === 'string' && level
      ? `${score}/100 ${level}`
      : typeof level === 'string' && level
        ? level
        : 'the current score';

  if (level === 'Done') {
    return {
      current: rawCurrent,
      recommended: null,
      shouldApply: false,
      reason: 'Priority unchanged: this issue is done, so no priority change is recommended.',
    };
  }

  const recommended = LEVEL_PRIORITY[level] || null;
  if (!recommended) {
    return {
      current: rawCurrent,
      recommended: null,
      shouldApply: false,
      reason: 'Priority unchanged: no standard priority recommendation could be derived from the score.',
    };
  }

  if (!rawCurrent) {
    return {
      current: null,
      recommended,
      shouldApply: true,
      reason: `No priority is set; ${scoreText} recommends ${recommended}.`,
    };
  }

  if (!current) {
    return {
      current: rawCurrent,
      recommended,
      shouldApply: false,
      reason: `Priority unchanged: "${rawCurrent}" is not a standard Jira priority, so Context Triage will not overwrite it.`,
    };
  }

  const currentRank = PRIORITY_LADDER.indexOf(current);
  const recommendedRank = PRIORITY_LADDER.indexOf(recommended);
  if (recommendedRank > currentRank) {
    return {
      current,
      recommended,
      shouldApply: true,
      reason: `${scoreText} recommends raising priority from ${current} to ${recommended}.`,
    };
  }
  if (recommendedRank === currentRank) {
    return {
      current,
      recommended,
      shouldApply: false,
      reason: `Priority already matches the recommendation: ${scoreText} recommends ${recommended}, and the issue is already ${current}.`,
    };
  }
  return {
    current,
    recommended,
    shouldApply: false,
    reason: `Keep ${current} priority: ${scoreText} does not justify raising it, and Context Triage never lowers priority automatically.`,
  };
}

function normalizeLabels(labels) {
  if (!Array.isArray(labels)) return [];
  const seen = new Set();
  const out = [];
  for (const label of labels) {
    if (typeof label !== 'string') continue;
    const trimmed = label.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

function labelAction(labels) {
  const normalized = normalizeLabels(labels);
  const present = normalized.includes(TRIAGE_LABEL);
  return {
    label: TRIAGE_LABEL,
    present,
    shouldApply: !present,
    reason: present
      ? `Label ${TRIAGE_LABEL} is already present on this issue.`
      : `Label ${TRIAGE_LABEL} is not present yet.`,
  };
}

/**
 * Normalise a user/agent-supplied issue key (" kan-22 " -> "KAN-22").
 * Returns null for anything that is not shaped like a Jira issue key, so
 * callers can ask again instead of querying Jira with garbage and
 * presenting the failure as a score.
 */
function normalizeIssueKey(value) {
  if (typeof value !== 'string') return null;
  const key = value.trim().toUpperCase();
  return /^[A-Z][A-Z0-9_]{0,19}-\d{1,10}$/.test(key) ? key : null;
}

/**
 * Server-side write guard: a confirmed panel action is re-validated
 * against a FRESH context bundle immediately before writing, so a stale
 * panel (score aged out, label already added, candidate no longer a
 * delegation candidate, issue since completed) cannot write on old
 * evidence, and Reassign can only ever target a current candidate other
 * than the owner — never an arbitrary accountId. Pure: unit-tested
 * offline; the live write paths it guards are the proven Apply
 * priority / Add label flows plus the not-yet-proven Reassign.
 */
function validateWriteAction(bundle, payload = {}) {
  const refuse = (reason) => ({ ok: false, reason });
  if (!bundle || bundle.issueError || !bundle.triage) {
    return refuse(
      'Write refused: this issue could not be re-read, so the action cannot be re-validated. Reopen the panel and try again.',
    );
  }
  if (payload.action === 'setPriority') {
    const priority = bundle.actions && bundle.actions.priority;
    if (!priority || !priority.shouldApply) {
      return refuse(
        `Write refused: ${(priority && priority.reason) || 'no priority change is currently recommended.'} Reopen the panel for the current recommendation.`,
      );
    }
    if (payload.priorityName !== priority.recommended) {
      return refuse(
        `Write refused: the current score recommends ${priority.recommended}, not ${payload.priorityName}. Reopen the panel for the current recommendation.`,
      );
    }
    return { ok: true };
  }
  if (payload.action === 'addLabel') {
    const label = bundle.actions && bundle.actions.label;
    if (payload.label !== TRIAGE_LABEL) {
      return refuse(`Write refused: Context Triage only adds the ${TRIAGE_LABEL} label.`);
    }
    if (!label || !label.shouldApply) {
      return refuse(
        `Write refused: ${(label && label.reason) || 'the label change is not currently offered.'}`,
      );
    }
    return { ok: true };
  }
  if (payload.action === 'reassign') {
    const ownerId = bundle.issue && bundle.issue.assignee && bundle.issue.assignee.accountId;
    if (ownerId && payload.assigneeAccountId === ownerId) {
      return refuse(
        'Write refused: that person is already the current owner of this issue. Reopen the panel for the current candidates.',
      );
    }
    const candidates =
      (bundle.reassign && bundle.reassign.candidates) || bundle.delegation || [];
    const candidate = candidates.find((c) => c.accountId === payload.assigneeAccountId);
    if (!candidate) {
      return refuse(
        `Write refused: ${(bundle.reassign && bundle.reassign.reason) || 'that person is not a current delegation candidate for this issue.'} Reopen the panel for the current candidates.`,
      );
    }
    return { ok: true };
  }
  return refuse(`Write refused: unknown action "${payload.action}".`);
}

module.exports = {
  PRIORITY_LADDER,
  LEVEL_PRIORITY,
  TRIAGE_LABEL,
  canonicalPriority,
  recommendPriority,
  normalizeLabels,
  labelAction,
  normalizeIssueKey,
  validateWriteAction,
};
