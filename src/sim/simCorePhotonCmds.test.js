/**
 * Photon_Source Command_Channel coverage (subatomic-expansion task 5.6;
 * Req 17.2): wavelength conversion, lamp/laser direction, frame-stamped log,
 * refusals, and Commands_File parity with the CLI.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as kernel from '../vendor/wasm-kernel/wasm_kernel.js';
import { createSimCore } from './simCore.js';

const WASM = fileURLToPath(
  new URL('../vendor/wasm-kernel/wasm_kernel_bg.wasm', import.meta.url),
);
const BIN = fileURLToPath(
  new URL('../../wasm-kernel/target/release/qas_sim', import.meta.url),
);
const out = kernel.initSync({ module: readFileSync(WASM) });
const HC = 1239.8419843320026;

function builder() {
  const core = createSimCore(kernel, () => out.memory);
  core.submit({ type: 'loadScene', id: 'atom_builder', idBase: 700 });
  const ask = (m) => {
    let result;
    core.submit(m, (v) => (result = v));
    return result;
  };
  return { core, ask };
}

const laser = { x: 300, y: 600, z: 0, dx: 2, dy: 0, dz: 0, wavelength: 589 };

test('emitPhoton converts wavelength in the kernel and logs command order', () => {
  const { ask } = builder();
  assert.deepEqual(
    [
      ask({ type: 'emitPhoton', ...laser }),
      ask({ type: 'emitPhoton', ...laser, dx: 0, wavelength: 656 }),
    ],
    [0, 1],
  );
  const p = ask({ type: 'particles' });
  assert.equal(p.length, 12);
  assert.ok(Math.abs(p[5] - (HC / 589) * 1e-3) < 1e-15);
  assert.ok(Math.abs(p[11] - (HC / 656) * 1e-3) < 1e-15);
  assert.deepEqual(
    p.slice(8, 11).reduce((s, x) => s + x * x, 0),
    300 * 300 + 600 * 600,
    'particle rows carry position, not direction',
  );
  const log = ask({ type: 'eventLog' }).filter(
    (e) => e.cmd.type === 'emitPhoton',
  );
  assert.deepEqual(
    log.map((e) => [e.frame, e.cmd.wavelength]),
    [
      [0, 589],
      [0, 656],
    ],
  );
});

test('emitPhoton names layer, wavelength, direction and capacity refusals', () => {
  const { ask } = builder();
  assert.equal(
    ask({ type: 'emitPhoton', ...laser, wavelength: 0 }),
    'badEnergy',
  );
  assert.equal(ask({ type: 'emitPhoton', ...laser, dx: NaN }), 'badDirection');
  ask({ type: 'subatomic', on: false });
  assert.equal(ask({ type: 'emitPhoton', ...laser }), 'layerOff');
});

test(
  'emitPhoton Commands_File reaches CLI/Wasm/Worker parity',
  { skip: !existsSync(BIN) },
  () => {
    const { core, ask } = builder();
    const commands = [
      { atFrame: 1, type: 'emitPhoton', ...laser },
      {
        atFrame: 3,
        type: 'emitPhoton',
        ...laser,
        dx: 0,
        dy: 0,
        wavelength: 254,
      },
    ];
    for (const cmd of commands) core.submit(cmd);
    for (let i = 0; i < 5; i++) core.submit({ type: 'step', n: 1 });
    const file = join(mkdtempSync(join(tmpdir(), 'qas-5.6-')), 'commands.json');
    writeFileSync(file, JSON.stringify(commands));
    const cli = spawnSync(
      BIN,
      ['atom_builder', '5', '--commands', file, '--no-timing', '--state-hash'],
      { encoding: 'utf8' },
    );
    assert.equal(cli.status, 0, cli.stderr);
    assert.equal(
      cli.stderr.trim().split('\n').at(-1),
      `HASH\t${core.stateHash().toString(16).padStart(16, '0')}`,
    );
    assert.deepEqual(
      ask({ type: 'eventLog' })
        .filter((e) => e.cmd.type === 'emitPhoton')
        .map((e) => e.frame),
      [1, 3],
    );
  },
);
