'use strict';

// Regression: @forge/api exposes `api` as the DEFAULT export
// (import api, { route } from '@forge/api'). Destructuring { api }
// yields undefined and every backend call dies with
// "Cannot read properties of undefined (reading 'asUser')" — the panel
// then degrades to all-zero signals and EDIT_ISSUES reads as missing.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

for (const file of ['jira.js', 'twg.js']) {
  test(`${file} takes api from the @forge/api default export`, () => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'src', file), 'utf8');
    assert.ok(
      !/const\s*\{[^}]*\bapi\b[^}]*\}\s*=\s*require\('@forge\/api'\)/.test(src),
      'must not destructure { api } from @forge/api (undefined at runtime)',
    );
    assert.match(src, /forgeApi\.default \|\| forgeApi/);
  });
}

test('manifest keeps write:jira-work scope for Apply actions', () => {
  const manifest = fs.readFileSync(path.join(__dirname, '..', 'manifest.yml'), 'utf8');
  assert.match(manifest, /-\s*write:jira-work/);
  assert.match(manifest, /-\s*read:jira-work/);
});
