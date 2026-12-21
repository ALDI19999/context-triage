#!/usr/bin/env node
/**
 * check:claims — verify the numbers printed in README.md against the code.
 *
 * Pattern borrowed from AssureLoop (BEDAH-GITHUB.md D25): a README number
 * that cannot be reproduced by running the code is a claim, not evidence.
 * This script fails (exit 1) when:
 *  1. the automated test count claimed in README ("**N automated tests**")
 *     differs from the real `node --test` result, or any test fails;
 *  2. fixtures/bizops.json has drifted from src/seed-data.js;
 *  3. the scoring weights table in README differs from src/triage.js.
 *
 * Run: npm run check:claims
 */

import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = new URL('..', import.meta.url).pathname;
const failures = [];

// 1. Real test count
const testFiles = readdirSync(`${root}test`)
  .filter((f) => f.endsWith('.test.js'))
  .map((f) => `test/${f}`);
let testOutput = '';
try {
  testOutput = execFileSync('node', ['--test', ...testFiles], {
    cwd: root,
    encoding: 'utf8',
  });
} catch (err) {
  testOutput = String(err.stdout || '');
  failures.push('test suite failed to run green — see npm test output');
}
const passMatch = /ℹ pass (\d+)/.exec(testOutput);
const failMatch = /ℹ fail (\d+)/.exec(testOutput);
const realPass = passMatch ? Number(passMatch[1]) : 0;
const realFail = failMatch ? Number(failMatch[1]) : -1;
if (realFail !== 0) failures.push(`test suite reports fail=${realFail}`);

// 2. README claims
const readme = readFileSync(`${root}README.md`, 'utf8');
const claimMatch = /\*\*(\d+) automated tests\*\*/.exec(readme);
if (!claimMatch) {
  failures.push('README does not contain a "**N automated tests**" claim to verify');
} else if (Number(claimMatch[1]) !== realPass) {
  failures.push(`README claims ${claimMatch[1]} automated tests but the suite passes ${realPass}`);
}

// 3. Fixture drift
const fixture = JSON.parse(readFileSync(`${root}fixtures/bizops.json`, 'utf8'));
const seedData = require(`${root}src/seed-data.js`);
if (fixture.seed.issueCount !== seedData.ISSUES.length) failures.push('fixture issueCount drifted from seed-data');
if (fixture.seed.goalCount !== seedData.GOALS.length) failures.push('fixture goalCount drifted from seed-data');
const canonical = (obj) =>
  JSON.stringify(Object.fromEntries(Object.entries(obj).sort(([a], [b]) => a.localeCompare(b))));
if (canonical(fixture.seed.workload) !== canonical(seedData.WORKLOAD)) {
  failures.push('fixture workload drifted from seed-data WORKLOAD');
}

// 4. Weights table in README vs src/triage.js
const { WEIGHTS } = require(`${root}src/triage.js`);
const weightRows = [
  ['Overdue', WEIGHTS.dueOverdue],
  ['Due within 2 days', WEIGHTS.dueWithin2Days],
  ['Due within 5 days', WEIGHTS.dueWithin5Days],
  ['Linked to a business goal', WEIGHTS.linkedGoal],
  ['Discussion this week', WEIGHTS.crossPartyActivity],
];
for (const [label, points] of weightRows) {
  const row = new RegExp(`\\| ${label}[^|]*\\| \\+${points} \\|`);
  if (!row.test(readme)) failures.push(`README weights table row "${label}" does not show +${points}`);
}


// 5. MCP honesty guard (13 Dec): manifest rovo:mcp tools must equal agent
// actions, and README must not claim a live/reachable MCP call while the
// Status section says it is not yet verified.
const manifest = readFileSync(`${root}manifest.yml`, 'utf8');
const listAfter = (marker) => {
  const seg = manifest.split(marker)[1] || '';
  const block = seg.split(/\n  [a-z]/)[0];
  return [...block.matchAll(/^\s+- ([a-z-]+)$/gm)].map((m) => m[1]).filter((x) => x.includes('-'));
};
const agentActions = listAfter('actions:');
const mcpTools = listAfter('tools:');
if (JSON.stringify(agentActions) !== JSON.stringify(mcpTools) || mcpTools.length !== 5) {
  failures.push(`rovo:mcp tools ${JSON.stringify(mcpTools)} != agent actions ${JSON.stringify(agentActions)} (expected same 5)`);
}
if (/not yet verified/i.test(readme) && /reachable at `https:\/\/mcp\.atlassian\.com/.test(readme)) {
  failures.push('README claims MCP reachable while Status says live MCP call not yet verified');
}

// 6. Evidence-boundary guard (updated 18 Dec): exposure Enabled, Add
// label / Apply priority, a Rovo Studio Connected-apps tool invocation
// and a confirmed Reassign write are proven live (dated in README).
// A third-party MCP client invocation was proven live 19 Dec 2026
// (own client, KAN-21 result dated in README). A fresh-site install via
// the judge link was proven live 20 Dec 2026 on a new Free site in our
// own account (bounded); an other-org clean-site install-swap is still
// not proven; README must keep both the proof and that boundary explicit.
if (!/MCP tools exposure is Enabled/i.test(readme)) {
  failures.push('README Status must state the proven MCP tools exposure (Enabled)');
}
if (!/third-party MCP client[^.]*KAN-21/i.test(readme)) {
  failures.push('README must carry the dated 19 Dec third-party MCP invocation result for KAN-21');
}
if (!/clean-site install-swap/i.test(readme)) {
  failures.push('README must keep clean-site install-swap unproven boundary explicit');
}
if (!/20 Dec 2026/.test(readme) || !/context-triage-clean-20261220/.test(readme)) {
  failures.push('README must carry the dated 20 Dec bounded fresh-site install proof');
}
if (!/Suggest priority \(development\)/.test(readme) || !/MSD-36/.test(readme)) {
  failures.push('README Status must carry the dated 18 Dec Studio invocation and Reassign evidence');
}


// 7. KAN-22 score honesty guard (15 Dec): 43/100 was the score when the
// Add label write was proven on 14 Dec; the issue re-scored 0/100 Low on
// 15 Dec. README must not present 43 as the current score.
if (/KAN-22, 43\/100/.test(readme)) {
  failures.push('README presents KAN-22 43/100 as current; it re-scored 0/100 Low on 15 Dec');
}
if (!/0\/100 Low on 15 Dec/.test(readme)) {
  failures.push('README Status must record the KAN-22 0/100 Low re-score on 15 Dec');
}


// 8. Cross-document honesty guards (15 Dec, Agentware lesson): JUDGES /
// WRITEUP / SUBMISSION must carry the same evidence boundaries as the
// README, and numbers derived from code (seed size, hero score,
// bottleneck threshold, graph budget, panel weights) must match the code
// wherever the documents print them. Live-site observations are dated in
// the docs and are NOT verified here — this script must not pretend to.
const judges = readFileSync(`${root}JUDGES.md`, 'utf8');
const writeup = readFileSync(`${root}WRITEUP-DRAFT.md`, 'utf8');
const submission = readFileSync(`${root}SUBMISSION.md`, 'utf8');
const panel = readFileSync(`${root}static/context-panel/src/App.jsx`, 'utf8');
const allDocs = { README: readme, JUDGES: judges, WRITEUP: writeup, SUBMISSION: submission };

for (const [name, doc] of Object.entries(allDocs)) {
  if (/cross-team discussion/i.test(doc)) {
    failures.push(`${name} claims "cross-team discussion" but the code counts any 2+ recent commenters, with no team check`);
  }
  if (/two lightest teammates(?! among)/i.test(doc)) {
    failures.push(`${name} claims the two lightest teammates unqualified; only at most six teammates are probed`);
  }
  if (/confirmed delegation/i.test(doc)) {
    failures.push(`${name} claims confirmed delegation unqualified; Reassign proof is dated/scoped in EVIDENCE.md`);
  }
  if (/can never disagree|zero disagreement/i.test(doc)) {
    failures.push(`${name} claims surfaces can never disagree unqualified`);
  }
}
if (!/not claimed/i.test(writeup) || !/clean-site install-swap/i.test(writeup)) {
  failures.push('WRITEUP must keep the clean-site install-swap not-claimed boundary explicit');
}
if (!/- \[x\] Reassign confirmed write/.test(submission)) {
  failures.push('SUBMISSION must record Reassign confirmed write proven 18 Dec');
}
if (!/- \[x\] MCP invocation end-to-end/.test(submission)) {
  failures.push('SUBMISSION must record MCP invocation end-to-end proven 19 Dec');
}
const writeupTests = /(\d+) automated tests/.exec(writeup);
if (!writeupTests || Number(writeupTests[1]) !== realPass) {
  failures.push(`WRITEUP test count ${writeupTests && writeupTests[1]} != real ${realPass}`);
}

// Seed arithmetic from code: 10 scenario + 9 workload = 19; hero owner 12.
const { WORKLOAD_FILLER_COUNT } = require(`${root}src/seed.js`);
const seedTotal = seedData.ISSUES.length + WORKLOAD_FILLER_COUNT;
if (seedTotal !== 19) failures.push(`seed total from code is ${seedTotal}, docs claim 19`);
for (const [name, doc] of Object.entries(allDocs)) {
  if (/\b19 (total|demo|seeded|issues)/.test(doc) && seedTotal !== 19) {
    failures.push(`${name} seed count drifted from code (${seedTotal})`);
  }
}
if (seedData.WORKLOAD.maya !== 12) failures.push('fixture owner workload is not the documented 12');

// Hero arithmetic from the scoring engine itself: overdue + blocks 2 = 70.
const { scoreIssue, BOTTLENECK_THRESHOLD } = require(`${root}src/triage.js`);
const hero = scoreIssue({
  duedate: '2026-12-08', blocksCount: 2, goalNames: [], recentCommenterCount: 1,
  assigneeOpenCount: 12, now: new Date('2026-12-10T00:00:00Z'),
});
if (hero.score !== 70 || hero.level !== 'High' || !hero.bottleneck.active) {
  failures.push(`hero arithmetic from code is ${hero.score}/${hero.level}, docs claim 70/High + bottleneck`);
}
if (BOTTLENECK_THRESHOLD !== 10) failures.push(`bottleneck threshold is ${BOTTLENECK_THRESHOLD}, docs claim 10`);

// Graph per-call budget printed as 6s in README must match src/twg.js.
const twgSrc = readFileSync(`${root}src/twg.js`, 'utf8');
if (!/CALL_BUDGET_MS = 6000/.test(twgSrc) || !/6s per-call budget/.test(readme)) {
  failures.push('README 6s graph budget drifted from src/twg.js CALL_BUDGET_MS');
}

// Panel hard-coded weights table must match src/triage.js.
for (const pts of [WEIGHTS.dueOverdue, WEIGHTS.dueWithin2Days, WEIGHTS.dueWithin5Days, WEIGHTS.linkedGoal, WEIGHTS.crossPartyActivity]) {
  if (!panel.includes(`<td>+${pts}</td>`)) failures.push(`panel weights table missing +${pts} from src/triage.js`);
}
if (/Cross-team discussion/.test(panel)) failures.push('panel weights claim cross-team discussion the code does not check');
if (!panel.includes(`<td>+${WEIGHTS.blocksPerIssue} each (max +${WEIGHTS.blocksMax})</td>`)) {
  failures.push('panel weights table blocks row drifted from src/triage.js');
}

// 9. Evidence ledger + every printed test count (15 Dec audit): EVIDENCE.md
// was previously unchecked, so its test count and unproven rows could drift
// silently. Every "N tests" printed in a submission document must equal the
// real suite, and the unproven rows must stay unproven until a dated live
// observation replaces them.
const evidence = readFileSync(`${root}EVIDENCE.md`, 'utf8');
const support = readFileSync(`${root}SUPPORT.md`, 'utf8');
const skill = readFileSync(`${root}skill.md`, 'utf8');
const prompt = readFileSync(`${root}prompts/prompt.md`, 'utf8');
for (const [name, doc] of Object.entries({ ...allDocs, EVIDENCE: evidence, SUPPORT: support })) {
  for (const m of doc.matchAll(/(\d+) (?:automated |offline )?tests\b/g)) {
    if (Number(m[1]) !== realPass) {
      failures.push(`${name} prints ${m[1]} tests but the suite passes ${realPass}`);
    }
  }
}
if (!/Fresh-site install via judge installation link \(own account, bounded\) \| live \| 20 Dec 2026/.test(evidence)) {
  failures.push('EVIDENCE.md must keep the dated 20 Dec bounded fresh-site install row marked live');
}
if (!/youtu\.be\/MSBW97enDh8/.test(evidence) || /B054yOpoamc/.test(evidence)) {
  failures.push('EVIDENCE.md video row must point at the live demo MSBW97enDh8, not the rejected earlier video');
}
// 21 Dec: SUBMISSION.md still pointed at the rejected video while
// EVIDENCE was fixed — the rejected ID must not survive in ANY doc.
for (const [name, doc] of Object.entries({ ...allDocs, EVIDENCE: evidence })) {
  if (/B054yOpoamc/.test(doc)) {
  failures.push(`${name} still references the rejected demo video B054yOpoamc`);
    }
    }
if (!/youtu\.be\/MSBW97enDh8/.test(submission)) {
  failures.push('SUBMISSION.md must point at the live demo video MSBW97enDh8');
  }
for (const claim of [
  'Clean-site install-swap',
]) {
  const row = new RegExp(`\\| ${claim}[^|]*\\| \\*\\*unproven\\*\\*`);
  if (!row.test(evidence)) {
    failures.push(`EVIDENCE.md must keep "${claim}" marked **unproven** until proven live`);
  }
}
// skill.md must document exactly the manifest MCP tools, and both agent
// surfaces must carry the reassign-reason honesty rule.
const skillTools = [...skill.matchAll(/^- `([a-z-]+)\(/gm)].map((m) => m[1]);
if (JSON.stringify(skillTools) !== JSON.stringify(mcpTools)) {
  failures.push(`skill.md tools ${JSON.stringify(skillTools)} != manifest rovo:mcp tools ${JSON.stringify(mcpTools)}`);
}
for (const [name, doc] of [['skill.md', skill], ['prompts/prompt.md', prompt]]) {
  if (!/reassign\.reason/.test(doc)) {
    failures.push(`${name} must instruct reporting reassign.reason instead of inventing a candidate`);
  }
}

if (failures.length > 0) {
  console.error('check:claims FAILED');
  for (const f of failures) console.error(` - ${f}`);
  process.exit(1);
}
console.log(`check:claims OK — ${realPass} automated tests passing, fixture/seed/hero arithmetic in sync, weights + evidence boundaries match code across README/JUDGES/WRITEUP/SUBMISSION`);
