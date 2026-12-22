#!/usr/bin/env node
/** Reproducible Wasm build followed by the browser component suite. */
import { finish, MINUTE, run } from './runner.js';

await finish(() => {
  run(['node', 'scripts/build-wasm.js'], {
    label: 'rebuild committed Wasm bundle',
    timeoutMs: 20 * MINUTE,
  });
  run(['git', 'diff', '--exit-code', '--', 'src/vendor/wasm-kernel'], {
    label: 'verify Wasm bundle is byte-identical',
    timeoutMs: MINUTE,
  });
  run(['node', 'scripts/test.js', 'browser'], {
    label: 'browser component tests',
    timeoutMs: 20 * MINUTE,
  });
});
