import { useCallback, useEffect, useState } from 'react';
import { invoke, view, rovo } from '@forge/bridge';

/**
 * Context Triage panel.
 *
 * Layout follows the decision-first order (AUDIT-NEON delta 3): the
 * recommendation is above the fold, context below it. Graph data is always
 * labelled with its source (BEDAH-LIVE D15) and unreadable sources are
 * shown as unreadable — never as empty (D26).
 */

function SourcePill({ label, source }) {
  if (!source) return null;
  const symbol =
    source.status === 'read' ? '✓' : source.status === 'empty' ? '○' : source.status === 'not-attempted' ? '–' : '✗';
  const title =
    source.status === 'unreadable'
      ? `Could not be read: ${source.reason || 'unknown error'}`
      : source.status === 'empty'
        ? 'Read — genuinely empty'
        : source.status === 'not-attempted'
          ? `Not attempted on this run: ${source.reason || 'not needed'}`
          : 'Read';
  return (
    <span className={`pill pill-${source.status}`} title={title}>
      {label} {symbol}
    </span>
  );
}

export default function App() {
  const [issueKey, setIssueKey] = useState(null);
  const [bundle, setBundle] = useState(null);
  const [perms, setPerms] = useState(null);
  const [permError, setPermError] = useState(null);
  const [error, setError] = useState(null);
  const [pendingAction, setPendingAction] = useState(null);
  const [applying, setApplying] = useState(false);
  const [actionResult, setActionResult] = useState(null);
  const [showWeights, setShowWeights] = useState(false);
  const [rovoEnabled, setRovoEnabled] = useState(false);
  const [seedState, setSeedState] = useState(null);
  const [seedConfirm, setSeedConfirm] = useState(false);
  const [seeding, setSeeding] = useState(false);

  const load = useCallback(async (key) => {
    setPerms(null);
    setPermError(null);
    try {
      const data = await invoke('getIssueContext', { issueKey: key });
      setBundle(data);
    } catch (e) {
      setError(String((e && e.message) || e));
      return;
    }
    // Permission state is tri-state: null = still checking, {} = check
    // failed/unreadable, {EDIT_ISSUES:false} = checked and missing.
    // A failed permission check must not hide the loaded context, and
    // "still checking" must never be reported as "permission missing".
    try {
      const p = await invoke('getWritePermissions', { issueKey: key });
      setPerms(p || {});
    } catch (e) {
      setPerms({});
      setPermError(String((e && e.message) || e));
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const ctx = await view.getContext();
        const key =
          (ctx && ctx.extension && ctx.extension.issue && ctx.extension.issue.key) || null;
        setIssueKey(key);
        if (key) await load(key);
        else setError('No issue in context — open this panel from a Jira issue.');
      } catch (e) {
        setError(String((e && e.message) || e));
      }
      try {
        setRovoEnabled(Boolean(await rovo.isEnabled()));
      } catch {
        setRovoEnabled(false);
      }
    })();
  }, [load]);

  const apply = async () => {
    if (!pendingAction || applying) return;
    setApplying(true);
    try {
      const res = await invoke('applyTriageAction', {
        issueKey,
        confirmed: true,
        ...pendingAction.payload,
      });
      setActionResult(`Applied: ${res.action} on ${res.issueKey}.`);
      setPendingAction(null);
      await load(issueKey);
    } catch (e) {
      setActionResult(`Not applied: ${String((e && e.message) || e)}`);
      setPendingAction(null);
    } finally {
      setApplying(false);
    }
  };

  const askAgent = async () => {
    try {
      await rovo.open({
        type: 'forge',
        agentName: 'Context Triage',
        agentKey: 'context-triage-agent',
        prompt: `How urgent is ${issueKey} and why? Who is involved, and is the owner overloaded?`,
      });
    } catch (e) {
      setActionResult(`Could not open the Context Triage agent: ${String((e && e.message) || e)}`);
    }
  };

  const seed = async () => {
    setSeedConfirm(false);
    setSeeding(true);
    setSeedState('Seeding BIZOPS demo data…');
    try {
      const res = await invoke('seedBizops', { projectKey: 'BIZOPS', issueKey });
      const checklist = (res.checklist || []).join(' ');
      setSeedState(
        res.seeded
          ? `Seeded ${Object.keys(res.createdKeys || {}).length + (res.workloadKeys || []).length} issues. ${checklist}`
          : `Already seeded (${(res.existingKeys || []).length} issue(s) found). ${checklist}`,
      );
    } catch (e) {
      setSeedState(`Seeding failed: ${String((e && e.message) || e)}`);
    } finally {
      setSeeding(false);
    }
  };

  if (error) return <div className="panel error-box">Context Triage could not load: {error}</div>;
  if (!bundle) return <div className="panel">Loading context…</div>;

  const { issue, triage, delegation, goals, people, related, graphContext, notes } = bundle;
  const seedFooter = (
    <footer className="seed">
      {!seedConfirm ? (
        <button type="button" disabled={seeding} onClick={() => setSeedConfirm(true)}>
          Seed demo data (BIZOPS)
        </button>
      ) : (
        <span>
          Create 19 demo issues in project BIZOPS (or this project if BIZOPS is not
          visible to you)?{' '}
          <button type="button" disabled={seeding} onClick={seed}>Confirm seed</button>{' '}
          <button type="button" onClick={() => setSeedConfirm(false)}>Cancel</button>
        </span>
      )}
      {seedState && <p>{seedState}</p>}
    </footer>
  );
  if (!triage) {
    // Issue could not be read: say so, show no fabricated score, and keep
    // the seeder reachable (it does not depend on this issue loading).
    return (
      <div className="panel">
        <div className="incomplete-banner">
          Context Triage could not read {issue.key || 'this issue'} — no score is
          shown rather than a fabricated one.
          {notes && notes.length > 0 && (
            <ul>
              {notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          )}
        </div>
        {seedFooter}
      </div>
    );
  }
  // Reassign is offered only for a real candidate other than the current
  // owner/bottleneck; otherwise the panel states why it is unavailable
  // instead of silently omitting the button.
  const reassignCandidates =
    bundle.reassign && Array.isArray(bundle.reassign.candidates)
      ? bundle.reassign.candidates
      : delegation;
  const reassignReason =
    bundle.reassign && bundle.reassign.reason
      ? bundle.reassign.reason
      : reassignCandidates.length === 0
        ? 'Reassign unavailable: no delegation candidate other than the current owner was found.'
        : null;
  const permsChecking = perms === null;
  const canEdit = Boolean(perms && perms.EDIT_ISSUES === true);
  const canAssign = Boolean(perms && perms.ASSIGN_ISSUES === true);
  const editMissing = Boolean(perms && perms.EDIT_ISSUES === false);
  const assignMissing = Boolean(perms && perms.ASSIGN_ISSUES === false);
  // Write actions come from the bundle's honest recommendation state:
  // Apply priority only when the score recommends a higher priority
  // than the issue already has; Add label only when the label is not
  // already present. Missing action state (version skew) offers no
  // write rather than guessing.
  const priorityAction =
    bundle.actions && bundle.actions.priority
      ? bundle.actions.priority
      : {
          current: issue.priority || null,
          recommended: null,
          shouldApply: false,
          reason: 'Priority recommendation unavailable — no priority change is offered.',
        };
  const labelAction =
    bundle.actions && bundle.actions.label
      ? bundle.actions.label
      : {
          label: 'triage-reviewed',
          present: false,
          shouldApply: false,
          reason: 'Label state unavailable — no label change is offered.',
        };
  const hasEditAction = Boolean(priorityAction.shouldApply || labelAction.shouldApply);

  return (
    <div className="panel">
      <header className="issue-head">
        <div>
          <strong>{issue.key}</strong> — {issue.summary}
          <div className="badges">
            <span className="badge">{issue.status || 'No status'}</span>
            <span className="badge">Priority: {issue.priority || 'None'}</span>
            <span className="badge">
              {issue.duedate ? `Due ${issue.duedate}` : 'No due date set — add one for SLA scoring'}
            </span>
          </div>
        </div>
        <div className="pills" aria-label="Source health">
          <SourcePill label="Jira" source={graphContext.sources.jira} />
          <SourcePill
            label="Graph"
            source={(() => {
              const graph = ['comments', 'goals', 'assignedWork', 'teams', 'teamMembers']
                .map((k) => graphContext.sources[k])
                .filter(Boolean);
              const bad = graph.find((s) => s.status === 'unreadable');
              if (bad) return bad;
              if (graph.some((s) => s.status === 'read')) return { status: 'read' };
              if (graph.some((s) => s.status === 'empty')) return { status: 'empty' };
              return { status: 'not-attempted', reason: 'no graph source was needed on this run' };
            })()}
          />
        </div>
      </header>

      {notes && notes.length > 0 && (
        <div className="incomplete-banner">
          Some sources could not be read — results may be incomplete.
          <ul>
            {notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </div>
      )}

      <section className="hero">
        <h2>Triage recommendation</h2>
        <div className={`score score-${triage.level.toLowerCase()}`}>
          {triage.score}/100 — {triage.level}
        </div>
        <p className="score-caption">Urgency &amp; Business Impact (deterministic, no LLM)</p>
        <ul>
          {triage.reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
        <button type="button" className="linklike" onClick={() => setShowWeights(!showWeights)}>
          {showWeights ? 'Hide' : 'How this score is calculated'}
        </button>
        {showWeights && (
          <table className="weights">
            <tbody>
              <tr><td>Overdue</td><td>+40</td></tr>
              <tr><td>Due within 2 days</td><td>+30</td></tr>
              <tr><td>Due within 5 days</td><td>+15</td></tr>
              <tr><td>Blocks another open issue</td><td>+15 each (max +30)</td></tr>
              <tr><td>Linked to a business goal</td><td>+20</td></tr>
              <tr><td>Discussion this week (2+ people)</td><td>+10</td></tr>
            </tbody>
          </table>
        )}

        {triage.warnings && triage.warnings.length > 0 && (
          <div className="warning">{triage.warnings.join(' ')}</div>
        )}

        {triage.bottleneck.active && (
          <div className="bottleneck">
            <strong>Bottleneck:</strong> {issue.assignee ? issue.assignee.name : 'The owner'} has{' '}
            {triage.bottleneck.assigneeOpenCount} open items (threshold{' '}
            {triage.bottleneck.threshold}). {triage.bottleneck.recommendation}
            {delegation.length > 0 && (
              <div>
                Lighter teammates:{' '}
                {delegation.map((d) => `${d.name} (${d.openCount}${d.openCountTruncated ? '+' : ''} open)`).join(', ')}
              </div>
            )}
          </div>
        )}

        <div className="actions">
          {priorityAction.shouldApply ? (
            <button
              type="button"
              disabled={!canEdit}
              title={canEdit ? '' : permsChecking ? 'Checking write permissions…' : 'You do not have the EDIT_ISSUES permission on this issue'}
              onClick={() =>
                setPendingAction({
                  label: `Set priority of ${issue.key} to ${priorityAction.recommended}`,
                  payload: { action: 'setPriority', priorityName: priorityAction.recommended },
                })
              }
            >
              Apply priority: {priorityAction.recommended}
            </button>
          ) : (
            <button type="button" disabled title={priorityAction.reason}>
              Keep priority{priorityAction.current ? `: ${priorityAction.current}` : ''}
            </button>
          )}
          {reassignCandidates.map((d) => (
            <button
              key={d.accountId}
              type="button"
              disabled={!canAssign}
              title={canAssign ? '' : permsChecking ? 'Checking write permissions…' : 'You do not have the ASSIGN_ISSUES permission on this issue'}
              onClick={() =>
                setPendingAction({
                  label: `Reassign ${issue.key} to ${d.name} (${d.openCount}${d.openCountTruncated ? '+' : ''} open items)`,
                  payload: { action: 'reassign', assigneeAccountId: d.accountId },
                })
              }
            >
              Reassign to {d.name}
            </button>
          ))}
          {labelAction.shouldApply ? (
            <button
              type="button"
              disabled={!canEdit}
              title={canEdit ? '' : permsChecking ? 'Checking write permissions…' : 'You do not have the EDIT_ISSUES permission on this issue'}
              onClick={() =>
                setPendingAction({
                  label: `Add label "${labelAction.label}" to ${issue.key}`,
                  payload: { action: 'addLabel', label: labelAction.label },
                })
              }
            >
              Add label {labelAction.label}
            </button>
          ) : (
            <button type="button" disabled title={labelAction.reason}>
              {labelAction.present
                ? `Label ${labelAction.label} already present`
                : `Label ${labelAction.label} unavailable`}
            </button>
          )}
          {rovoEnabled && (
            <button type="button" onClick={askAgent}>
              Ask Context Triage
            </button>
          )}
        </div>
        {!priorityAction.shouldApply && priorityAction.reason && (
          <p className="perm-note">{priorityAction.reason}</p>
        )}
        {!labelAction.shouldApply && labelAction.reason && (
          <p className="perm-note">{labelAction.reason}</p>
        )}
        {reassignCandidates.length === 0 && reassignReason && (
          <p className="perm-note">{reassignReason}</p>
        )}
        {permsChecking && (hasEditAction || reassignCandidates.length > 0) && (
          <p className="perm-note">Checking write permissions…</p>
        )}
        {!permsChecking && permError && (hasEditAction || reassignCandidates.length > 0) && (
          <p className="perm-note">
            Write actions are disabled: permissions could not be read ({permError}).
          </p>
        )}
        {reassignCandidates.length > 0 && assignMissing && (
          <p className="perm-note">Reassign is disabled: ASSIGN_ISSUES permission missing.</p>
        )}
        {hasEditAction && editMissing && (
          <p className="perm-note">Write actions are disabled: EDIT_ISSUES permission missing.</p>
        )}
        {actionResult && <p className="action-result">{actionResult}</p>}

        {pendingAction && (
          <div className="confirm" role="dialog" aria-modal="true">
            <p>{pendingAction.label}? This writes to Jira immediately.</p>
            <button type="button" disabled={applying} onClick={apply}>
              {applying ? 'Applying…' : 'Confirm'}
            </button>
            <button type="button" disabled={applying} onClick={() => setPendingAction(null)}>Cancel</button>
          </div>
        )}
      </section>

      <section>
        <h3>Business goals impacted <span className="source-tag">via Teamwork Graph</span></h3>
        {goals.length === 0 ? (
          <p>{graphContext.sources.goals && graphContext.sources.goals.status === 'unreadable'
            ? 'Goals could not be read — this does not mean none are linked.'
            : 'No linked business goals.'}</p>
        ) : (
          <ul>
            {goals.map((g, i) => (
              <li key={`${g.name}-${i}`}>{g.url ? <a href={g.url}>{g.name}</a> : g.name}</li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h3>Stakeholders &amp; team capacity <span className="source-tag">via Teamwork Graph</span></h3>
        <p>
          Owner: {issue.assignee ? issue.assignee.name : 'Unassigned'}
          {people.assigneeOpenCount !== null && people.assigneeOpenCount !== undefined
            ? ` — ${people.assigneeOpenCount} open items`
            : ''}
          <br />
          Requester: {issue.reporter ? issue.reporter.name : 'Unknown'}
          <br />
          Teams: {people.teams.length ? people.teams.map((t) => t.name).join(', ') : (graphContext.sources.teams && graphContext.sources.teams.status === 'unreadable' ? 'could not be read' : 'none')}
        </p>
        {people.commenters90d.length > 0 && (
          <p>
            Active in the last 90 days:{' '}
            {people.commenters90d.map((c) => `${c.name} (${c.count})`).join(', ')}
          </p>
        )}
        <p className="ledger">
          Graph scopes this run (✓ read · ✗ unreadable · – not attempted):{' '}
          {graphContext.scopeLedger
            .map((s) => `${s.scope} ${s.readable ? '✓' : s.status === 'not-attempted' ? '–' : '✗'}`)
            .join(' · ')}
        </p>
      </section>

      <section>
        <h3>Dependencies &amp; related work</h3>
        {related.blocks.length === 0 && related.blockedBy.length === 0 && related.linked.length === 0 ? (
          <p>No linked issues.</p>
        ) : (
          <ul>
            {related.blocks.map((b, i) => (
              <li key={`${b.key}-${i}`}>Blocks {b.key} — {b.summary} ({b.status})</li>
            ))}
            {related.blockedBy.map((b, i) => (
              <li key={`${b.key}-${i}`}>
                Blocked by {b.key}
                {b.summary ? ` — ${b.summary}` : ''}
                {b.status ? ` (${b.status})` : ''}
              </li>
            ))}
            {related.linked.map((l, i) => (
              <li key={`${l.type}-${l.key}-${i}`}>{l.type}: {l.key}</li>
            ))}
          </ul>
        )}
        {related.assigneesOtherOpen.length > 0 && (
          <p>
            Owner&apos;s other open work:{' '}
            {related.assigneesOtherOpen.map((w) => w.key).join(', ')}
            {graphContext.coverage.assignedWork && graphContext.coverage.assignedWork.truncated
              ? ' (list cut off — count may be incomplete)'
              : ''}
          </p>
        )}
      </section>

      {seedFooter}
    </div>
  );
}
