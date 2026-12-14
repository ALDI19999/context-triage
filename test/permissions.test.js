'use strict';

/**
 * Permission honesty regression (15 Dec 2026, KAN-22): the panel used to
 * render "EDIT_ISSUES permission missing" while getWritePermissions was
 * still in flight (perms === null), even though Add label had already
 * succeeded on the same issue. Checking, unreadable, and checked-missing
 * are three different states and must stay distinct.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { parseMyPermissions } = require('../src/permissions');

test('parseMyPermissions returns explicit booleans for requested permissions', () => {
  assert.deepEqual(
    parseMyPermissions(
      {
        permissions: {
          EDIT_ISSUES: { havePermission: true },
          ASSIGN_ISSUES: { havePermission: false },
          BROWSE_PROJECTS: { havePermission: true },
        },
      },
      'EDIT_ISSUES,ASSIGN_ISSUES',
    ),
    { EDIT_ISSUES: true, ASSIGN_ISSUES: false },
  );
});

test('omitted requested permission is checked-missing false, never undefined', () => {
  assert.deepEqual(parseMyPermissions({ permissions: {} }, 'EDIT_ISSUES'), {
    EDIT_ISSUES: false,
  });
  assert.deepEqual(parseMyPermissions(null, 'EDIT_ISSUES, ASSIGN_ISSUES'), {
    EDIT_ISSUES: false,
    ASSIGN_ISSUES: false,
  });
});

test('panel distinguishes checking from checked-missing permission', () => {
  const app = fs.readFileSync(
    path.join(__dirname, '..', 'static/context-panel/src/App.jsx'),
    'utf8',
  );
  assert.match(app, /const permsChecking = perms === null/);
  assert.match(app, /Checking write permissions…/);
  assert.match(app, /perms\.EDIT_ISSUES === false/);
  assert.match(app, /perms\.ASSIGN_ISSUES === false/);
  assert.doesNotMatch(
    app,
    /\{!canEdit && <p className="perm-note">Write actions are disabled: EDIT_ISSUES permission missing\.<\/p>\}/,
  );
});

test('failed permission check does not hide loaded issue context', () => {
  const app = fs.readFileSync(
    path.join(__dirname, '..', 'static/context-panel/src/App.jsx'),
    'utf8',
  );
  assert.match(app, /setPermError\(String\(\(e && e\.message\) \|\| e\)\)/);
  assert.match(app, /permissions could not be read/);
});
