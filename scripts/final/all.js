#!/usr/bin/env node
/** Exhaustive local final check. CI runs the same wrappers as bounded jobs. */
import { finish, MINUTE, run } from './runner.js';

const wrapper = (name, timeoutMinutes = 60) =>
  run(['node', `scripts/final/${name}.js`], {
    label: `final group: ${name}`,
    timeoutMs: timeoutMinutes * MINUTE,
  });

await finish(() => {
  run(['node', 'scripts/toolchain/doctor.js'], {
    label: 'final prerequisite check',
    timeoutMs: 5 * MINUTE,
  });
  wrapper('static', 30);
  wrapper('size', 20);
  wrapper('node', 40);
  wrapper('browser', 40);
  wrapper('rust', 90);
  wrapper('gates', 120);
  wrapper('hashes', 120);
});
