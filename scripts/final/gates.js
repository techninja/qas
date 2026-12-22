#!/usr/bin/env node
/** Validation gates, exhaustive local targets, and CLI/Wasm/worker parity. */
import { option, rejectUnknown } from './args.js';
import { finish, KERNEL, MINUTE, run } from './runner.js';

export const SUBATOMIC_SCENES = Object.freeze([
  'atom_builder',
  'tritium_decay',
  'decay_chain',
  'neutron_activation',
  'superheavy_chain',
  'beam_target',
  'flame_sodium',
  'xray_tube',
]);
export const GATE_GROUPS = Object.freeze(['gates', 'parity-baseline', 'parity-all', 'experiments']);

function buildCli() {
  run(['cargo', 'build', '--release', '--features', 'cli', '--bin', 'qas_sim'], {
    cwd: KERNEL,
    label: 'prepare qas_sim for validation/parity',
    timeoutMs: 20 * MINUTE,
  });
}

function runGateGroup(group) {
  buildCli();
  if (group === 'gates') {
    run(['node', 'scripts/validate.js', '--gates-only'], {
      label: 'all 15 validation gates',
      timeoutMs: 25 * MINUTE,
    });
    return run(['node', 'scripts/sweep/smoke.js'], {
      label: 'matrix sweep smoke gate',
      timeoutMs: 10 * MINUTE,
    });
  }
  if (group === 'validation')
    return run(['node', 'scripts/validate.js'], {
      label: 'exhaustive local validation targets and gates',
      timeoutMs: 90 * MINUTE,
    });
  if (group === 'parity-baseline')
    return run(['node', 'scripts/diag/parity-presets.js', 'baseline'], {
      label: 'baseline CLI/Wasm parity for every scene',
      timeoutMs: 30 * MINUTE,
    });
  if (group === 'parity-all')
    return run(
      ['node', 'scripts/diag/parity-presets.js', '--all', '--scenes', SUBATOMIC_SCENES.join(',')],
      { label: 'all-preset parity for every subatomic scene', timeoutMs: 40 * MINUTE },
    );
  if (group === 'experiments')
    return run(['node', 'scripts/parity/experiments.js'], {
      label: 'CLI/worker parity for every lab experiment',
      timeoutMs: 30 * MINUTE,
    });
  throw new Error(`unknown gate/parity group: ${group}`);
}

await finish(() => {
  const argv = process.argv.slice(2);
  rejectUnknown(argv, ['--group']);
  const group = option(argv, '--group');
  const groups = group ? [group] : GATE_GROUPS;
  for (const selected of groups) runGateGroup(selected);
});
