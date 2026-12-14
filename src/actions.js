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

module.exports = {
  PRIORITY_LADDER,
  LEVEL_PRIORITY,
  TRIAGE_LABEL,
  canonicalPriority,
  recommendPriority,
  normalizeLabels,
  labelAction,
};
