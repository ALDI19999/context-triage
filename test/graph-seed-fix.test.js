'use strict';

// Regressions measured live 10 Dec 2026:
// 1. Graph ✗ "api.asUser(...).requestTeamworkGraph is not a function" —
//    @forge/api 5.3.0 has no Teamwork Graph method; it exists in >= 6
//    (verified in the 8.6.0 tarball) and returns an APIResponse whose
//    body must be read with .json() (the { data, errors } shape is only
//    from the frontend @forge/bridge).
// 2. Seed "succeeded" into BIZOPS yet issues were unopenable and absent
//    from JQL — the project was invisible to the seeding user. Seeding
//    must verify project visibility and fall back to the panel's project.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');

test('@forge/api is new enough to expose requestTeamworkGraph', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const range = pkg.dependencies['@forge/api'];
  const major = Number(String(range).replace(/^[^\d]*/, '').split('.')[0]);
  assert.ok(major >= 6, `@forge/api ${range} lacks requestTeamworkGraph (added after 5.x)`);
});

test('twg client parses the APIResponse body with .json()', () => {
  const src = fs.readFileSync(path.join(root, 'src', 'twg.js'), 'utf8');
  assert.match(src, /typeof res\.json === 'function' \? await res\.json\(\)/);
  assert.match(src, /typeof client\.requestTeamworkGraph !== 'function'/);
});

test('chooseSeedProject prefers visible BIZOPS, else visible fallback, else null', () => {
  // seed.js requires jira.js which requires @forge/api — loadable offline.
  const { chooseSeedProject } = require('../src/seed');
  assert.equal(chooseSeedProject('BIZOPS', true, 'KAN', true), 'BIZOPS');
  assert.equal(chooseSeedProject('BIZOPS', false, 'KAN', true), 'KAN');
  assert.equal(chooseSeedProject('BIZOPS', false, 'KAN', false), null);
  assert.equal(chooseSeedProject('BIZOPS', false, null, false), null);
  assert.equal(chooseSeedProject('BIZOPS', false, 'BIZOPS', false), null);
});

test('hero Blocks links: outward links counted, missing detected (40 vs 70 gap)', () => {
  const { heroBlockedKeys, missingHeroLinks } = require('../src/seed');
  const noLinks = { fields: { issuelinks: [] } };
  assert.deepEqual(heroBlockedKeys(noLinks), []);
  assert.deepEqual(missingHeroLinks(noLinks, ['KAN-5', 'KAN-6']), ['KAN-5', 'KAN-6']);
  const oneLink = { fields: { issuelinks: [
    { type: { name: 'Blocks' }, outwardIssue: { key: 'KAN-5' } },
    { type: { name: 'Blocks' }, inwardIssue: { key: 'KAN-9' } },
  ] } };
  assert.deepEqual(heroBlockedKeys(oneLink), ['KAN-5']);
  assert.deepEqual(missingHeroLinks(oneLink, ['KAN-5', 'KAN-6']), ['KAN-6']);
});

test('ensureHeroLinks self-corrects if POST direction lands reversed', async () => {
  const { ensureHeroLinks } = require('../src/seed');
  // Fake Jira where inward=blocked lands as inwardIssue on the hero
  // (reversed, scores 0) and only the opposite POST lands outward.
  let links = [{ id: 'old', type: { name: 'Blocks' }, inwardIssue: { key: 'KAN-5' } }];
  let n = 0;
  const api = {
    getIssue: async () => ({ fields: { issuelinks: links } }),
    deleteIssueLink: async (id) => { links = links.filter((l) => l.id !== id); },
    createIssueLink: async (type, inward, outward) => {
      n += 1;
      if (outward === 'KAN-1') links.push({ id: String(n), type: { name: type }, inwardIssue: { key: inward } });
      else links.push({ id: String(n), type: { name: type }, outwardIssue: { key: outward } });
    },
  };
  const r = await ensureHeroLinks('KAN-1', ['KAN-5', 'KAN-6'], api);
  assert.equal(r.flipped, true);
  assert.deepEqual(r.missing, []);
  assert.deepEqual(r.present.sort(), ['KAN-5', 'KAN-6']);
});

test('ensureHeroLinks keeps first direction when re-read proves it, one failure does not abort', async () => {
  const { ensureHeroLinks } = require('../src/seed');
  let links = [];
  const api = {
    getIssue: async () => ({ fields: { issuelinks: links } }),
    deleteIssueLink: async () => {},
    createIssueLink: async (type, inward, outward) => {
      if (inward === 'KAN-6') throw new Error('HTTP 400 duplicate');
      if (outward === 'KAN-1') links.push({ id: inward, type: { name: type }, outwardIssue: { key: inward } });
      else links.push({ id: outward, type: { name: type }, outwardIssue: { key: outward } });
    },
  };
  const r = await ensureHeroLinks('KAN-1', ['KAN-5', 'KAN-6'], api);
  assert.deepEqual(r.missing, []);
  assert.ok(r.errors.length >= 1);
});
