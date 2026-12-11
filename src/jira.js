'use strict';

/**
 * Jira REST helpers (as the interacting user, permission-filtered).
 *
 * Lessons baked in (BEDAH-GITHUB.md J1–J3):
 * - Use the `route` template from @forge/api — it already URL-encodes
 *   interpolations. Encoding again by hand double-encodes JQL/CQL.
 * - Writes happen only through the panel's propose-then-confirm path
 *   (src/index.js applyTriageAction) — never silently, never from the agent.
 */

// @forge/api exposes `api` as the DEFAULT export (import api, { route });
// destructuring { api } yields undefined -> "reading 'asUser'" at runtime.
const forgeApi = require('@forge/api');
const api = forgeApi.default || forgeApi;
const { route } = forgeApi;

const ISSUE_FIELDS =
  'summary,status,priority,duedate,assignee,reporter,issuelinks,project,labels';

async function asUser() {
  return api.asUser();
}

async function getIssue(issueKey) {
  const res = await (await asUser()).requestJira(
    route`/rest/api/3/issue/${issueKey}?fields=${ISSUE_FIELDS}`,
    { headers: { Accept: 'application/json' } },
  );
  if (!res.ok) throw new Error(`Jira getIssue ${issueKey} failed: HTTP ${res.status}`);
  return res.json();
}

async function searchJql(jql, maxResults = 10) {
  const res = await (await asUser()).requestJira(route`/rest/api/3/search/jql`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ jql, maxResults, fields: ['summary', 'status', 'priority', 'duedate', 'assignee'] }),
  });
  if (!res.ok) throw new Error(`Jira JQL search failed: HTTP ${res.status}`);
  const body = await res.json();
  return body.issues || [];
}

/** Resolve a person's name or email to Jira users (for the Rovo action input). */
async function findUsers(query) {
  const res = await (await asUser()).requestJira(route`/rest/api/3/user/search?query=${query}`, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`Jira user search failed: HTTP ${res.status}`);
  return res.json();
}

/**
 * Pre-check write permission before the panel enables an Apply button
 * (BEDAH-GITHUB.md D34). Returns a map permission -> boolean.
 */
async function myPermissions(issueKey, permissions) {
  const res = await (await asUser()).requestJira(
    route`/rest/api/3/mypermissions?issueKey=${issueKey}&permissions=${permissions}`,
    { headers: { Accept: 'application/json' } },
  );
  if (!res.ok) throw new Error(`Jira mypermissions failed: HTTP ${res.status}`);
  const body = await res.json();
  const out = {};
  for (const [name, entry] of Object.entries(body.permissions || {})) {
    out[name] = Boolean(entry && entry.havePermission);
  }
  return out;
}

async function setPriority(issueKey, priorityName) {
  const res = await (await asUser()).requestJira(route`/rest/api/3/issue/${issueKey}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: { priority: { name: priorityName } } }),
  });
  if (!res.ok) throw new Error(`Set priority failed: HTTP ${res.status}`);
}

async function addLabel(issueKey, label) {
  const res = await (await asUser()).requestJira(route`/rest/api/3/issue/${issueKey}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ update: { labels: [{ add: label }] } }),
  });
  if (!res.ok) throw new Error(`Add label failed: HTTP ${res.status}`);
}

async function reassign(issueKey, accountId) {
  const res = await (await asUser()).requestJira(route`/rest/api/3/issue/${issueKey}/assignee`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ accountId }),
  });
  if (!res.ok) throw new Error(`Reassign failed: HTTP ${res.status}`);
}

/**
 * Project visibility as the interacting user. Returns the project object,
 * or null when Jira will not show it (missing project OR no Browse
 * permission — Jira deliberately makes the two indistinguishable).
 * Measured live 10 Dec 2026: BIZOPS accepted issue creation yet was
 * invisible in search/JQL, so seeded issues could never be opened.
 */
async function getProject(projectKey) {
  const res = await (await asUser()).requestJira(route`/rest/api/3/project/${projectKey}`, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) return null;
  return res.json();
}

/** Seeder helpers (BIZOPS demo data, src/seed.js). */
async function createIssue(fields) {
  const res = await (await asUser()).requestJira(route`/rest/api/3/issue`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields }),
  });
  if (!res.ok) throw new Error(`Create issue failed: HTTP ${res.status}`);
  return res.json(); // { id, key }
}

async function createIssueLink(typeName, inwardKey, outwardKey) {
  const res = await (await asUser()).requestJira(route`/rest/api/3/issueLink`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      type: { name: typeName },
      inwardIssue: { key: inwardKey },
      outwardIssue: { key: outwardKey },
    }),
  });
  if (!res.ok) throw new Error(`Create issue link failed: HTTP ${res.status}`);
}

async function deleteIssueLink(linkId) {
  const res = await (await asUser()).requestJira(route`/rest/api/3/issueLink/${linkId}`, {
    method: 'DELETE',
  });
  if (!res.ok) throw new Error(`Delete issue link failed: HTTP ${res.status}`);
}

async function addComment(issueKey, text) {
  const res = await (await asUser()).requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      body: {
        type: 'doc',
        version: 1,
        content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
      },
    }),
  });
  if (!res.ok) throw new Error(`Add comment failed: HTTP ${res.status}`);
}

async function myself() {
  const res = await (await asUser()).requestJira(route`/rest/api/3/myself`, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`Jira myself failed: HTTP ${res.status}`);
  return res.json(); // { accountId, displayName, ... }
}

module.exports = {
  myself,
  getIssue,
  searchJql,
  findUsers,
  myPermissions,
  setPriority,
  addLabel,
  reassign,
  getProject,
  createIssue,
  createIssueLink,
  deleteIssueLink,
  addComment,
  ISSUE_FIELDS,
};
