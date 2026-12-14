'use strict';

/**
 * Normalize Jira's mypermissions response for exactly the permissions we
 * requested. A requested permission omitted by Jira is false, never
 * undefined: the panel must distinguish "checked and missing" from
 * "not checked yet" (its own loading state).
 */
function parseMyPermissions(body, requested) {
  const names = String(requested || '')
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean);
  const returned = (body && body.permissions) || {};
  const out = {};
  for (const name of names) {
    const entry = returned[name];
    out[name] = Boolean(entry && entry.havePermission === true);
  }
  return out;
}

module.exports = { parseMyPermissions };
