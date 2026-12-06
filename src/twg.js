'use strict';

/**
 * Teamwork Graph client — defensive by design.
 *
 * The graph fails silently in several documented ways (DESIGN.md §5,
 * BEDAH-GITHUB.md J5), so this client treats every response as suspect:
 * - HTTP 200 can still carry `errors[]` (e.g. DataFetchingException when the
 *   operation name is malformed) — always inspect errors, never trust `ok`.
 * - A missing scope returns zero rows with no error. Callers must therefore
 *   distinguish "read, genuinely empty" from "could not be read" — this
 *   client throws on transport/GraphQL errors and lets callers label the
 *   source status (BEDAH-LIVE.md D26).
 * - Rate limiting (~128 calls / 20s) can return 0 rows instead of an error.
 *   We retry transient failures with backoff and cap fan-out via paging.
 * - Hard per-call budget of 6 seconds (BEDAH-GITHUB.md D33) so one slow
 *   chain can never eat the ~20s Rovo action ceiling.
 *
 * Only curated queries are used. Raw `cypherQuery` is rejected for new apps
 * and persisted queries need a logged-in browser session to register, so
 * neither is portable to a judge's fresh site (DESIGN.md R10, K6).
 */

const { api } = require('@forge/api');

const PAGE_SIZE = 25; // curated-query cap: first > 25 is an error
const MAX_PAGES = 4;
const CALL_BUDGET_MS = 6000;
const MAX_ATTEMPTS = 3;

/** Operation names must look like `[company]_[operation]`. */
function assertOperationName(operationName) {
  const m = /^([A-Za-z][A-Za-z0-9]*)_([A-Za-z0-9_]+)$/.exec(String(operationName || ''));
  if (!m || m[1].length < 3 || m[2].length < 4 || operationName.length > 100) {
    throw new Error(
      `Invalid Teamwork Graph operation name "${operationName}" — expected [company]_[operation] (company >= 3 chars, operation >= 4 chars, max 100 total)`,
    );
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function withBudget(promise, ms) {
  return Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error(`Teamwork Graph call exceeded ${ms}ms budget`)), ms),
    ),
  ]);
}

function isRateLimited(errors) {
  return (errors || []).some((e) =>
    String((e && (e.message || (e.extensions && e.extensions.code))) || '')
      .toUpperCase()
      .includes('RATE_LIMIT'),
  );
}

/**
 * Run one curated Teamwork Graph query as the interacting user.
 * Throws on transport errors, GraphQL errors, and budget overruns so the
 * caller can mark the source "not readable" instead of "empty".
 */
async function twg(query, variables, operationName) {
  assertOperationName(operationName);
  let lastError = null;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    try {
      const res = await withBudget(
        api.asUser().requestTeamworkGraph(query, variables, operationName),
        CALL_BUDGET_MS,
      );
      const errors = (res && res.errors) || [];
      if (errors.length > 0) {
        if (isRateLimited(errors) && attempt < MAX_ATTEMPTS - 1) {
          await sleep(300 * 2 ** attempt);
          continue;
        }
        throw new Error(
          `Teamwork Graph errors: ${errors.map((e) => e.message || 'unknown').join('; ')}`,
        );
      }
      return (res && res.data) || {};
    } catch (err) {
      lastError = err;
      if (attempt < MAX_ATTEMPTS - 1) await sleep(300 * 2 ** attempt);
    }
  }
  throw lastError || new Error('Teamwork Graph call failed');
}

/**
 * Page through a list field of a curated query (cap 25/page, max 4 pages).
 * Handles both plain-array results and connection-shaped results.
 * Returns { items, coverage: { returned, truncated } } — coverage is shown
 * to judges ("showing 25 of 61") instead of being hidden (D26).
 */
async function twgAll(field, query, variables, operationName) {
  const items = [];
  let after = undefined;
  let truncated = false;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const data = await twg(query, { ...variables, first: PAGE_SIZE, after }, operationName);
    const result = data ? data[field] : undefined;
    if (Array.isArray(result)) {
      items.push(...result);
      break; // plain list field — nothing more to page
    }
    const nodes = (result && (result.nodes || result.edges?.map((e) => e.node))) || [];
    items.push(...nodes.filter(Boolean));
    const pageInfo = (result && result.pageInfo) || {};
    if (!pageInfo.hasNextPage) break;
    after = pageInfo.endCursor;
    if (page === MAX_PAGES - 1) truncated = true;
  }
  if (items.length >= PAGE_SIZE * MAX_PAGES) truncated = true;
  return { items, coverage: { returned: items.length, truncated } };
}

/** Curated queries (field names verified against the official catalog, DESIGN.md §5.4). */
const Q = {
  assignedWorkItems: `
    query contexttriage_assignedWorkItems($userId: ID!, $first: Int, $after: String) {
      atlassianUserAssignedJiraWorkItems(userId: $userId, first: $first, after: $after) {
        key summary webUrl status { name }
      }
    }`,
  userTeams: `
    query contexttriage_userTeams($userId: ID!) {
      atlassianUserInTeams(userId: $userId) { id displayName }
    }`,
  teamMembers: `
    query contexttriage_teamMembers($teamAri: ID!) {
      atlassianTeamMembers(teamAri: $teamAri) { accountId name }
    }`,
  issueComments: `
    query contexttriage_issueComments($id: ID!, $since: String!) {
      jiraWorkItemComments(id: $id, since: $since) { createdAt author { name accountId } }
    }`,
  issueGoals: `
    query contexttriage_issueGoals($id: ID!) {
      jiraWorkItemGoals(id: $id) { name url }
    }`,
};

function userAri(accountId) {
  return `ari:cloud:identity::user/${accountId}`;
}

function issueAri(cloudId, numericIssueId) {
  return `ari:cloud:jira:${cloudId}:issue/${numericIssueId}`;
}

module.exports = { twg, twgAll, Q, userAri, issueAri, PAGE_SIZE, MAX_PAGES, CALL_BUDGET_MS };
