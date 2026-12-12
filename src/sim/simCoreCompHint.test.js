/**
 * Refused nucleon ops and their teaching facts (subatomic-expansion task
 * 11.4, Req 27.2–27.4) on the real vendored wasm. The worker's `tickle` with
 * `why: true` returns the kernel's reason and, for `unbound` and
 * `noNuclide`, its `wasm_tickle_hint` (the target after the atom's queued
 * ops, the listed and bound N ranges, the nearest bound N, what it sheds).
 * The CLI prints the same facts on its `[tickle]` line, so the two legs are
 * compared here; the Inspector's text follows from the reply.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as kernel from '../vendor/wasm-kernel/wasm_kernel.js';
import { createSimCore } from './simCore.js';
import { SYMBOLS } from './nuclideFormat.js';
import { tickleReason } from './inspectorComp.js';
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
/** Worker leg: the ops by id at frame 0, `why` as given; the replies and the state hash. */
function workerRun(why) {
  const core = createSimCore(kernel, () => out.memory);
  core.submit({ type: 'loadScene', id: SCENE, idBase: BASE });
  kernel.wasm_set_subatomic(true);
  const replies = [];
  for (const [slot, op] of OPS)
    core.submit({ type: 'tickle', atFrame: 0, id: BASE + slot, op, why }, (v) => replies.push(v));
  core.submit({ type: 'step', n: 2 });
  return { replies, hash: core.stateHash() };
}
/** The CLI's hint text of a `TickleHint`: `(4H sheds 1n, nearest bound 3H, …)`. */
function cliHint(h) {
  const at = (n) => `${h.z + n}${SYMBOLS[h.z]}`;
  const shed = `${Math.abs(h.sheds)}${h.sheds > 0 ? 'n' : 'p'}`;
  const [lo, hi] = h.bound.map(at);
  const [a, b] = h.listed.map(at);
  const near = `nearest bound ${at(h.nearest)}`;
  return `(${at(h.n)} sheds ${shed}, ${near}, bound ${lo}-${hi}, listed ${a}-${b})`;
}
const hint = (z, n, listed, bound, nearest, sheds) => ({ z, n, listed, bound, nearest, sheds });

test('the worker names unbound, noNuclide and nNegative, with the kernel’s hint', () => {
  const w = workerRun(true);
  const ok = { result: 'ok', hint: null };
  assert.deepEqual(w.replies, [
    ok,
    { result: 'unbound', hint: hint(1, 3, [0, 6], [0, 2], 2, 1) },
    { result: 'noNuclide', hint: hint(2, 0, [1, 8], [1, 6], 1, -1) },
    { result: 'nNegative', hint: null },
    ok,
    ok,
    ok,
    { result: 'unbound', hint: hint(6, 2, [2, 17], [3, 16], 3, -2) },
  ]);
  const plain = workerRun(false);
  assert.deepEqual(
    plain.replies,
    w.replies.map((r) => r.result),
  );
  assert.equal(plain.hash, w.hash, 'asking why changes nothing');
  const d = { z: 1, n: 1, ne: 1, net: 0, flags: 0 };
  assert.equal(
    tickleReason('unbound', { ...d, n: 2 }, '+n', w.replies[1].hint),
    '⁴H is unbound: beyond the neutron drip line it sheds a neutron at once (try ³H)',
  );
  assert.equal(
    tickleReason('unbound', { z: 6, n: 3, ne: 6, net: 0, flags: 0 }, '-n', w.replies[7].hint),
    '⁸C is unbound: beyond the proton drip line it sheds two protons at once (try ⁹C)',
  );
});

test('the CLI [tickle] lines name the same reasons and hints', () => {
  if (!existsSync(BIN)) return;
  const argv = [SCENE, '2', '--subatomic', '--no-timing'];
  for (const [slot, op] of OPS) argv.push('--tickle', `0:${slot}:${op}`);
  const r = spawnSync(BIN, argv, { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const lines = r.stderr.split('\n').filter((l) => l.startsWith('[tickle]'));
  const { replies } = workerRun(true);
  const want = OPS.map(([slot, op], i) => [slot, op, replies[i]])
    .filter(([, , rep]) => rep.result !== 'ok')
    .map(([slot, op, rep]) => {
      const tail = rep.hint ? ` ${cliHint(rep.hint)}` : '';
      return `[tickle] frame 0 slot ${slot} ${op}: ${rep.result}${tail}`;
    });
  assert.deepEqual(lines, want);
  const h4 = '(4H sheds 1n, nearest bound 3H, bound 1H-3H, listed 1H-7H)';
  assert.equal(lines[0], `[tickle] frame 0 slot 3 +n: unbound ${h4}`);
});
