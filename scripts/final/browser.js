#!/usr/bin/env node
/** Reproducible Wasm build and browser tests, together or as scoped CI groups. */
import { option, rejectUnknown } from './args.js';
import { finish, MINUTE, run } from './runner.js';

await finish(() => {
  const argv = process.argv.slice(2);
  rejectUnknown(argv, ['--group']);
  const group = option(argv, '--group');
  if (group && group !== 'wasm' && group !== 'tests')
    throw new Error(`unknown browser group: ${group}`);
  if (group !== 'tests') {
    run(['node', 'scripts/build-wasm.js'], {
      label: 'rebuild committed Wasm bundle',
      timeoutMs: 20 * MINUTE,
    });
    run(['git', 'diff', '--exit-code', '--', 'src/vendor/wasm-kernel'], {
      label: 'verify Wasm bundle is byte-identical',
      timeoutMs: MINUTE,
    });
  }
  if (group !== 'wasm')
    run(['node', 'scripts/test.js', 'browser'], {
      label: 'browser component tests',
      timeoutMs: 20 * MINUTE,
    });
});
