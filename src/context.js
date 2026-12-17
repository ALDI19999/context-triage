'use strict';

/**
 * Context fetching — orchestrates Jira REST + Teamwork Graph reads and hands
 * raw parts to the pure assembler (src/assemble.js).
 *
 * Failure isolation (BEDAH-GITHUB.md D33): every source is fetched in its own
 * try/catch chain. One failing chain degrades to { error } for that source
 * only; it never cancels the others. The assembler labels it "unreadable"
 * so the UI/agent says "may be incomplete" instead of lying "no data".
 *
 * Fan-out is bounded on purpose (DESIGN.md §4.3): max 6 teammates probed for
 * delegation loads, one 25-row page each, lists trimmed before returning so
 * action payloads stay far below the ~1 MB / ~20s Rovo ceiling (target T8:
 * <200 KB and <5s per action on BIZOPS data).
 */

const jira = require('./jira');
const { twgAll, Q, COMMENTS_SINCE, isDoneWorkItem, userAri, issueAri } = require('./twg');
const { assembleContext, selectTeammatesToProbe, mergeTeamMembers } = require('./assemble');

const MAX_TEAMMATES_PROBED = 6;
const MAX_TEAMS_PROBED = 3;

async function attempt(fn) {
  try {
    return await fn();
  } catch (err) {
    return { error: String((err && err.message) || err) };
  }
}


/**
 * Fetch the full context bundle for one issue.
 * @param {string} issueKey
 * @param {object} payload - Forge request/action payload; payload.context
 *   carries cloudId (needed to build Teamwork Graph issue ARIs).
 */
async function fetchContext(issueKey, payload) {
  const cloudId = payload && payload.context && payload.context.cloudId;

  const issueResult = await attempt(() => jira.getIssue(issueKey));
  if (issueResult.error) {
    return assembleContext({ issueKey, issueError: issueResult.error, now: new Date() });
  }
  const issue = issueResult;
  const assigneeId = issue.fields && issue.fields.assignee && issue.fields.assignee.accountId;
  const ari = cloudId && issue.id ? issueAri(cloudId, issue.id) : null;

  const [comments, goals, assignedWork, teams] = await Promise.all([
    ari
      ? attempt(() => twgAll('jiraWorkItemComments', Q.issueComments, { id: ari, since: COMMENTS_SINCE }, 'contexttriage_issueComments'))
      : Promise.resolve({ error: 'no cloudId/issue id in context — graph ARI unavailable' }),
    ari
      ? attempt(() => twgAll('jiraWorkItemGoals', Q.issueGoals, { id: ari }, 'contexttriage_issueGoals'))
      : Promise.resolve({ error: 'no cloudId/issue id in context — graph ARI unavailable' }),
    assigneeId
      ? attempt(() => twgAll('atlassianUserAssignedJiraWorkItems', Q.assignedWorkItems, { userId: userAri(assigneeId) }, 'contexttriage_assignedWorkItems'))
      : Promise.resolve({ notAttempted: 'issue is unassigned — owner workload not applicable' }),
    assigneeId
      ? attempt(() => twgAll('atlassianUserInTeams', Q.userTeams, { userId: userAri(assigneeId) }, 'contexttriage_userTeams'))
      : Promise.resolve({ notAttempted: 'issue is unassigned — owner teams not applicable' }),
  ]);

  // Delegation loads: only when the assignee is overloaded (checked cheaply
  // here; the assembler re-derives the flag from the same numbers).
  let teamMembers; // undefined = not probed; never reported as read/empty
  let teamLoads;
  const openCount = assignedWork && !assignedWork.error ? (assignedWork.items || []).filter((w) => !isDoneWorkItem(w)).length : null;
  // Probe members across the owner's teams (bounded), not just the
  // first: a single-user first team must not hide real teammates in a
  // second team and falsely report "no candidate".
  const probedTeams =
    teams && !teams.error && Array.isArray(teams.items)
      ? teams.items.filter((t) => t && t.id).slice(0, MAX_TEAMS_PROBED)
      : [];
  if (openCount !== null && openCount > 10 && probedTeams.length > 0) {
    teamMembers = mergeTeamMembers(
      await Promise.all(
        probedTeams.map((team) =>
          attempt(() => twgAll('atlassianTeamMembers', Q.teamMembers, { teamAri: team.id }, 'contexttriage_teamMembers')),
        ),
      ),
    );
    if (!teamMembers.error) {
      // Owner excluded before the cap: at most six TEAMMATES are probed,
      // as documented, whether or not the owner appears in the list.
      const probed = selectTeammatesToProbe(
        teamMembers.items || [],
        assigneeId,
        MAX_TEAMMATES_PROBED,
      );
      const loads = await Promise.all(
        probed.map(async (member) => {
          const load = await attempt(() =>
            twgAll('atlassianUserAssignedJiraWorkItems', Q.assignedWorkItems, { userId: userAri(member.accountId) }, 'contexttriage_assignedWorkItems'),
          );
          return load.error
            ? null
            : {
                name: member.name,
                accountId: member.accountId,
                openCount: (load.items || []).filter((w) => !isDoneWorkItem(w)).length,
                openCountTruncated: Boolean(load.coverage && load.coverage.truncated),
              };
        }),
      );
      const readableLoads = loads.filter(Boolean);
      // Teammates existed but every workload read failed: that is
      // "could not be read" (undefined), never an empty candidate list
      // the assembler would report as a single-user team.
      teamLoads = probed.length > 0 && readableLoads.length === 0 ? undefined : readableLoads;
    }
  }

  const siteUrl = payload && payload.context && payload.context.siteUrl;
  return assembleContext({
    issueKey,
    issue,
    webUrl: siteUrl ? `${siteUrl}/browse/${issueKey}` : null,
    comments,
    goals,
    assignedWork,
    teams,
    teamMembers,
    teamLoads,
    now: new Date(),
  });
}

/** Resolve "the issue open on screen" from a Rovo action payload. */
function issueKeyFromPayload(payload, explicit) {
  if (explicit) return explicit;
  const ctx = (payload && payload.context && payload.context.jira) || {};
  return ctx.issueKey || null;
}

module.exports = { fetchContext, issueKeyFromPayload };
