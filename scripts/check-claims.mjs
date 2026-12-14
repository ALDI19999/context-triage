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
  ['Cross-team discussion this week', WEIGHTS.crossPartyActivity],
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

// 6. Evidence-boundary guard (14 Dec): exposure Enabled and Add label /
// Apply priority are proven; MCP invocation end-to-end and a confirmed
// Reassign write are not. README must keep both boundaries explicit.
if (!/MCP tools exposure is Enabled/i.test(readme)) {
  failures.push('README Status must state the proven MCP tools exposure (Enabled)');
}
if (!/end-to-end MCP invocation[^.]*not yet verified/i.test(readme)) {
  failures.push('README Status must state MCP invocation end-to-end is not yet verified');
}
if (/MCP invocation (is )?(proven|verified live)/i.test(readme)) {
  failures.push('README claims MCP invocation proven while evidence is exposure-only');
}
if (!/confirmed \*\*Reassign\*\* write \(on the test site/i.test(readme)) {
  failures.push('README Status must keep Reassign write in the not-yet-verified list');
}
if (/Reassign (write )?(is )?(proven|verified)/i.test(readme)) {
  failures.push('README claims Reassign write proven while no candidate existed on the test site');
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

if (failures.length > 0) {
  console.error('check:claims FAILED');
  for (const f of failures) console.error(` - ${f}`);
  process.exit(1);
}
console.log(`check:claims OK — ${realPass} automated tests passing, fixture in sync, README weights match src/triage.js`);
