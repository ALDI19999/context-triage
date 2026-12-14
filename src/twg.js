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

// @forge/api exposes `api` as the DEFAULT export; { api } would be undefined.
const forgeApi = require('@forge/api');
const api = forgeApi.default || forgeApi;
const { Q, COMMENTS_SINCE, normalizeNode, isDoneWorkItem } = require('./twg-queries');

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
      const client = api.asUser();
      if (typeof client.requestTeamworkGraph !== 'function') {
        // @forge/api < 6 has no Teamwork Graph method at all (measured live
        // 10 Dec 2026 on 5.3.0: "requestTeamworkGraph is not a function").
        throw new Error('requestTeamworkGraph unavailable — @forge/api version too old');
      }
      const res = await withBudget(
        client.requestTeamworkGraph(query, variables, operationName),
        CALL_BUDGET_MS,
      );
      // Backend SDK returns an APIResponse (fetch-like); the { data, errors }
      // shape is only from the frontend @forge/bridge. Parse the body.
      const body = res && typeof res.json === 'function' ? await res.json() : res;
      if (res && typeof res.status === 'number' && res.status >= 400) {
        throw new Error(`Teamwork Graph HTTP ${res.status}`);
      }
      const errors = (body && body.errors) || [];
      if (errors.length > 0) {
        if (isRateLimited(errors) && attempt < MAX_ATTEMPTS - 1) {
          await sleep(300 * 2 ** attempt);
          continue;
        }
        throw new Error(
          `Teamwork Graph errors: ${errors.map((e) => e.message || 'unknown').join('; ')}`,
        );
      }
      return (body && body.data) || {};
    } catch (err) {
      lastError = err;
      // GraphQL validation/scope errors will not heal by retrying; only
      // budget overruns and transport failures are worth another attempt.
      const msg = String((err && err.message) || err);
      const transient = /budget|fetch|network|ECONN|ETIMEDOUT|HTTP 5\d\d/i.test(msg);
      if (!transient) throw err;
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
async function twgAll(field, query, variables, operationName, fetchPage = twg) {
  const items = [];
  let after = undefined;
  let truncated = false;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const data = await fetchPage(query, { ...variables, first: PAGE_SIZE, after }, operationName);
    const result = data ? data[field] : undefined;
    if (Array.isArray(result)) {
      items.push(...result.map(normalizeNode));
      break; // plain list field — nothing more to page
    }
    const nodes = (result && (result.nodes || result.edges?.map((e) => e.node))) || [];
    items.push(...nodes.filter(Boolean).map(normalizeNode));
    const pageInfo = (result && result.pageInfo) || {};
    if (!pageInfo.hasNextPage) break;
    if (!pageInfo.endCursor) { truncated = true; break; } // cannot page further honestly
    after = pageInfo.endCursor;
    if (page === MAX_PAGES - 1) truncated = true;
  }
  // Exactly PAGE_SIZE*MAX_PAGES items with hasNextPage=false is complete,
  // not truncated — only a claimed next page we did not fetch truncates.
  return { items, coverage: { returned: items.length, truncated } };
}


function userAri(accountId) {
  return `ari:cloud:identity::user/${accountId}`;
}

function issueAri(cloudId, numericIssueId) {
  return `ari:cloud:jira:${cloudId}:issue/${numericIssueId}`;
}

module.exports = { twg, twgAll, Q, COMMENTS_SINCE, isDoneWorkItem, userAri, issueAri, PAGE_SIZE, MAX_PAGES, CALL_BUDGET_MS };
