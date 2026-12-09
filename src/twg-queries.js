'use strict';

/**
 * Teamwork Graph curated-query documents — PURE (no Forge imports).
 *
 * Shape verified 10 Dec 2026 against the official curated-queries docs
 * (developer.atlassian.com/platform/teamwork-graph/curated-queries/):
 * every curated field returns a Relay-style connection
 * (edges { node { ... on <Type> } } + pageInfo), NOT a plain list, and
 * `since` arguments take an ISO-8601 duration ("P90D"), not a timestamp.
 * The previous plain-list documents would have failed GraphQL validation
 * on a live site, silently degrading every graph source to "unreadable".
 *
 * Field names verified against the official object-type pages:
 * JiraWorkItem { id key summary webUrl status { name statusCategory { key } } }
 * (live 10 Dec 2026: JiraWorkItemStatus has NO `key` field — FieldUndefined;
 * the category key new/indeterminate/done lives on statusCategory),
 * AtlassianTeam { id displayName }, AtlassianGoal { id name url },
 * JiraWorkItemComment { createdAt author { name } },
 * AtlassianUser { accountId name }.
 */

const COMMENTS_SINCE = 'P90D';

const Q = {
  assignedWorkItems: `
    query contexttriage_assignedWorkItems($userId: ID!, $first: Int, $after: String) {
      atlassianUserAssignedJiraWorkItems(userId: $userId, first: $first, after: $after) {
        edges { node { ... on JiraWorkItem { id key summary webUrl status { name statusCategory { key } } } } }
        pageInfo { hasNextPage endCursor }
      }
    }`,
  userTeams: `
    query contexttriage_userTeams($userId: ID!, $first: Int, $after: String) {
      atlassianUserInTeams(userId: $userId, first: $first, after: $after) {
        edges { node { ... on AtlassianTeam { id displayName } } }
        pageInfo { hasNextPage endCursor }
      }
    }`,
  teamMembers: `
    query contexttriage_teamMembers($teamAri: ID!, $first: Int, $after: String) {
      atlassianTeamMembers(teamAri: $teamAri, first: $first, after: $after) {
        edges { node { ... on AtlassianUser { accountId name } } }
        pageInfo { hasNextPage endCursor }
      }
    }`,
  issueComments: `
    query contexttriage_issueComments($id: ID!, $since: String!, $first: Int, $after: String) {
      jiraWorkItemComments(id: $id, since: $since, first: $first, after: $after) {
        edges { node { ... on JiraWorkItemComment {
          createdAt
          author { name ... on AtlassianUser { accountId } }
        } } }
        pageInfo { hasNextPage endCursor }
      }
    }`,
  issueGoals: `
    query contexttriage_issueGoals($id: ID!, $first: Int, $after: String) {
      jiraWorkItemGoals(id: $id, first: $first, after: $after) {
        edges { node { ... on AtlassianGoal { id name url } } }
        pageInfo { hasNextPage endCursor }
      }
    }`,
};

/** Normalise one connection node into the shape the assembler expects. */
function normalizeNode(node) {
  if (!node || typeof node !== 'object') return node;
  const out = { ...node };
  if (!out.summary && out.title) out.summary = out.title;
  if (out.author && typeof out.author === 'object') {
    out.author = {
      name: out.author.name || out.author.displayName || 'Unknown',
      accountId: out.author.accountId || null,
    };
  }
  return out;
}

function isDoneWorkItem(item) {
  const status = (item && item.status) || {};
  const categoryKey = (status.statusCategory && status.statusCategory.key) || status.key;
  return categoryKey === 'done' || /^(done|closed|resolved)$/i.test(String(status.name || ''));
}

module.exports = { Q, COMMENTS_SINCE, normalizeNode, isDoneWorkItem };
