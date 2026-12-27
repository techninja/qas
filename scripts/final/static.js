#!/usr/bin/env node
/** Static, type, import, and generated-table checks used locally and in CI. */
import { finish, MINUTE, run } from './runner.js';

export const STATIC_SCOPES = Object.freeze([
  'lint',
  'format',
  'types',
  'audit',
  'imports',
  'tables',
]);

await finish(() => {
  for (const scope of STATIC_SCOPES)
    run(['node', 'scripts/check/specScope.js', scope], {
      label: `static scope: ${scope}`,
      timeoutMs: 15 * MINUTE,
      // Clearstack's CI merge relocates jsconfig includes, and its TypeScript
      // output parser treats FORCE_COLOR=0 as one diagnostic. Use the source
      // configuration and uncoloured default selected outside CI for this child.
      unset: scope === 'types' ? ['CI', 'FORCE_COLOR'] : [],
    });
});
