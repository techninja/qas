/**
 * Ops onto unbound nuclei on the real vendored wasm (subatomic-expansion
 * task 3.19, Req 27.3, 27.5; task 11.4 refused them). The worker's `tickle`
 * with `why: true` queues them and returns the kernel's hint of the target
 * (`wasm_tickle_hint`: the target after the atom's queued ops, the listed
 * and bound N ranges, the nearest bound N, what it sheds) with the frame it
 * was queued at. After the next step the `breakups` read returns each
 * watched atom's breakup steps, which equal the CLI's `DE` lines of the same
 * ops bit for bit, and the Inspector's text follows from the two.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as kernel from '../vendor/wasm-kernel/wasm_kernel.js';
import { createSimCore } from './simCore.js';
import { breakupText } from './inspectorCompWhy.js';
const WASM = fileURLToPath(new URL('../vendor/wasm-kernel/wasm_kernel_bg.wasm', import.meta.url));
const BIN = fileURLToPath(new URL('../../wasm-kernel/target/release/qas_sim', import.meta.url));
const out = kernel.initSync({ module: readFileSync(WASM) });
const BASE = 700;
const SCENE = 'isotope_ch4'; // slots: ¹²C, H, H, D, D, Ar
/** [slot, op]: ²H → ³H → ⁴H, ¹H + p (²He) and − n, ¹²C − n four times (⁸C). */
const OPS = [
  [3, '+n'],
  [3, '+n'],
  [1, '+p'],
  [1, '-n'],
  [0, '-n'],
  [0, '-n'],
  [0, '-n'],
  [0, '-n'],
];
/** Worker leg: the ops by id at frame 0, `why` as given, one step, the breakups of slots 0, 1, 3. */
function workerRun(why) {
  const core = createSimCore(kernel, () => out.memory);
  core.submit({ type: 'loadScene', id: SCENE, idBase: BASE });
  kernel.wasm_set_subatomic(true);
  const replies = [];
  for (const [slot, op] of OPS)
    core.submit({ type: 'tickle', atFrame: 0, id: BASE + slot, op, why }, (v) => replies.push(v));
  const steps = {};
  // Stamped one past the tickles' frame, the reads wait for the step that applies them.
  for (const slot of [0, 1, 3])
    core.submit({ type: 'breakups', atFrame: 1, id: BASE + slot }, (v) => (steps[slot] = v));
  core.submit({ type: 'step', n: 1 });
  core.submit({ type: 'step', n: 1 });
  return { replies, steps, hash: core.stateHash() };
}
const hint = (z, n, listed, bound, nearest, sheds) => ({ z, n, listed, bound, nearest, sheds });
test('the worker queues ops onto unbound nuclei, with the kernel’s hint and their breakups', () => {
  const w = workerRun(true);
  const ok = (h = null) => ({ result: 'ok', hint: h, frame: 0 });
  assert.deepEqual(w.replies, [
    ok(),
    ok(hint(1, 3, [0, 6], [0, 2], 2, 1)),
    ok(hint(2, 0, [1, 8], [1, 6], 1, -1)),
    { result: 'nNegative', hint: null, frame: 0 },
    ok(),
    ok(),
    ok(),
    ok(hint(6, 2, [2, 17], [3, 16], 3, -2)),
  ]);
  const chain = (s) => s.map((x) => `${x.z0},${x.n0}>${x.z1},${x.n1}${x.mode}`).join(' ');
  assert.equal(chain(w.steps[3]), '1,3>1,2n', '⁴H → ³H + n');
  assert.equal(chain(w.steps[1]), '2,0>1,0p', '²He → ¹H + p');
  assert.equal(
    chain(w.steps[0]),
    '6,2>5,2p 5,2>4,2p 4,2>3,2p 3,2>2,2p',
    '⁸C to ⁴He in four protons',
  );
  assert.deepEqual(
    [w.steps[3][0].illustrative, w.steps[1][0].illustrative],
    [false, true],
    'a liquid-drop ²He',
  );
  assert.ok(Math.abs(w.steps[3][0].qKev - 1600) < 1, `⁴H Q ${w.steps[3][0].qKev} keV`);
  const plain = workerRun(false);
  assert.deepEqual(
    plain.replies,
    w.replies.map((r) => r.result),
  );
  assert.equal(plain.hash, w.hash, 'asking why changes nothing');
  assert.deepEqual(plain.steps, { 0: [], 1: [], 3: [] }, 'only a why tickle watches its atom');
  assert.equal(
    breakupText(w.steps[3], w.replies[1].hint),
    '⁴H → ³H + n. ⁴H is unbound: beyond the neutron drip line it sheds a neutron at once',
  );
  assert.equal(
    breakupText(w.steps[0], w.replies[7].hint),
    '⁸C → ⁷B + p → ⁶Be + p → ⁵Li + p → ⁴He + p. ⁸C is unbound: beyond the proton drip line it ' +
      'sheds two protons at once',
  );
});
test('the CLI accepts the same ops and prints the same breakups', () => {
  if (!existsSync(BIN)) return;
  const argv = [SCENE, '2', '--subatomic', '--no-timing', '--events'];
  for (const [slot, op] of OPS) argv.push('--tickle', `0:${slot}:${op}`);
  const r = spawnSync(BIN, argv, { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const rejected = r.stderr.split('\n').filter((l) => l.startsWith('[tickle]'));
  assert.deepEqual(rejected, ['[tickle] frame 0 slot 1 -n: nNegative']);
  const de = r.stderr
    .split('\n')
    .filter((l) => l.startsWith('DE\t'))
    .map((l) => l.split('\t'))
    .filter((c) => Number(c[13]) & 256);
  const { steps } = workerRun(true);
  // DE columns: slot 3, z0 n0 z1 n1 4–7, mode 10, q_kev 11 (shortest round-trip form).
  const cli = (slot) =>
    de
      .filter((c) => Number(c[3]) === slot)
      .map((c) => [...c.slice(4, 8).map(Number), c[10], Number(c[11])]);
  for (const slot of [0, 1, 3]) {
    const want = steps[slot].map((s) => [s.z0, s.n0, s.z1, s.n1, s.mode, s.qKev]);
    assert.deepEqual(cli(slot), want, `slot ${slot}`);
  }
});
