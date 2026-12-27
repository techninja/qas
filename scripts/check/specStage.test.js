import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runSpecStage, SPEC_SCOPES } from './specStage.js';

const scopeOf = (argv) => argv.at(-1);

test('spec stage runs every grouped scope in order', () => {
  const scopes = [];
  const code = runSpecStage((_command, argv) => {
    scopes.push(scopeOf(argv));
    return { status: 0 };
  });
  assert.equal(code, 0);
  assert.deepEqual(scopes, SPEC_SCOPES);
});

test('spec stage isolates the type child from Clearstack CI relocation', () => {
  let typeEnv;
  runSpecStage((_command, argv, options) => {
    if (scopeOf(argv) === 'types') typeEnv = options.env;
    return { status: 0 };
  });
  assert.equal(Object.hasOwn(typeEnv, 'CI'), false);
});

test('spec stage stops at the first failing scope', () => {
  const scopes = [];
  const code = runSpecStage((_command, argv) => {
    const scope = scopeOf(argv);
    scopes.push(scope);
    return { status: scope === 'types' ? 1 : 0 };
  });
  assert.equal(code, 1);
  assert.deepEqual(scopes, SPEC_SCOPES.slice(0, SPEC_SCOPES.indexOf('types') + 1));
});
