/**
 * The Inspector's composition fields (subatomic-expansion task 1.13, Req
 * 5.3, 23.4) from Snapshot v2 records: counts, the nuclide in superscript
 * notation, net charge, stability with the half-life from the page copy of
 * the Nuclide_Table, the Unsupported_Element label, the Illustrative_Marker
 * cases, and the reasons of rejected tickles. The element symbols and the
 * Madelung order agree with the kernel's `composition.rs`. Task 11.4: the
 * teaching reasons of refused nucleon ops and the ±p / ±n tooltip.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COMP_FLAG as F } from './simProtocol.js';
import { afterOp, compositionView, tickleReason, LAYER_OFF_WHY } from './inspectorComp.js';
import { coulombBarrierMeV, nucleonTip } from './inspectorCompWhy.js';
import { SYMBOLS, nuclideText, superscript } from './nuclideFormat.js';
import { SUBSHELLS, configText, subshellOccupancy } from './shellConfig.js';
import { setFullTier } from './nuclideFull.js';

// A nuclide with no nuclides.js row reads the Nuclide_Page_Data (task 11.6), from disk here.
setFullTier(
  JSON.parse(readFileSync(new URL('../data/nuclidesFull.json', import.meta.url), 'utf8')),
);
const RS = readFileSync(
  new URL('../../wasm-kernel/src/physics/composition.rs', import.meta.url),
  'utf8',
);
const view = (z, n, ne, net, flags) => compositionView({ z, n, ne, net, flags });
/** The fields the composition row shows. */
const row = (v) => [v.nuclide, `p ${v.p} · n ${v.n} · e ${v.e}`, v.net, v.stability];

test('symbols, flag bits and the Madelung order are the kernel’s', () => {
  const syms = RS.match(/pub const SYMBOLS: \[&str; 119\] = \[([^\]]+)\]/)[1];
  assert.deepEqual(
    SYMBOLS,
    [...syms.matchAll(/"(\w+)"/g)].map((m) => m[1]),
  );
  const sub = RS.match(/pub const SUBSHELLS: \[\(u8, u8\); 19\] = \[([^\]]+)\]/)[1];
  assert.deepEqual(
    SUBSHELLS,
    [...sub.matchAll(/\((\d), (\d)\)/g)].map((m) => [+m[1], +m[2]]),
  );
  const snap = [...RS.matchAll(/pub const SNAP_([A-Z]+): u8 = (\d+);/g)];
  assert.deepEqual(
    Object.fromEntries(snap.map((m) => [m[1], +m[2]])),
    { ...F },
    'COMP_FLAG = SNAP_*',
  );
  assert.deepEqual(subshellOccupancy(26).slice(0, 7), [2, 2, 6, 2, 6, 2, 6]);
  assert.equal(
    subshellOccupancy(300).reduce((a, b) => a + b),
    118,
    'electrons past 118 unplaced',
  );
});

test('superscript nuclides', () => {
  assert.equal(superscript(1234567890), '¹²³⁴⁵⁶⁷⁸⁹⁰');
  assert.deepEqual(
    [nuclideText(1, 0), nuclideText(1, 1), nuclideText(6, 8), nuclideText(11, 13, 1)],
    ['¹H', '²H', '¹⁴C', '²⁴ᵐNa'],
  );
});

test('the composition row of H, D, Na⁺, ¹⁴C, an isomer, unsupported Pb and natural mode', () => {
  const N = F.NATURAL;
  assert.deepEqual(row(view(1, 0, 1, 0, N)), ['H (natural)', 'p 1 · n 0 · e 1', 'net 0', 'stable']);
  assert.deepEqual(row(view(1, 1, 1, 0, 0)), ['²H', 'p 1 · n 1 · e 1', 'net 0', 'stable']);
  assert.equal(view(1, 1, 1, 0, N).nuclide, '²H', 'a D stored at 2 u is not the natural mix');
  const na = view(11, 12, 10, 1, N);
  assert.deepEqual(row(na), ['Na (natural)', 'p 11 · n 12 · e 10', 'net +1', 'stable']);
  assert.equal(na.config, '1s² 2s² 2p⁶');
  const c14 = view(6, 8, 6, 0, F.RADIOACTIVE);
  assert.deepEqual(row(c14), ['¹⁴C', 'p 6 · n 8 · e 6', 'net 0', 'radioactive · β⁻ · t½ 5.70 ky']);
  assert.equal(c14.tone, 'radioactive');
  assert.equal(view(1, 2, 1, 0, F.RADIOACTIVE).stability, 'radioactive · β⁻ · t½ 12.32 y');
  const m = view(11, 13, 11, 0, F.RADIOACTIVE | F.ISOMER);
  assert.deepEqual(row(m).slice(0, 1), ['²⁴ᵐNa']);
  assert.equal(m.stability, 'radioactive · IT (γ) · t½ 20.18 ms');
  assert.match(m.stabilityTitle, /IT \(γ\) 99\.9\d? %, β⁻ 0\.05 %/);
  assert.equal(view(11, 11, 11, 0, F.RADIOACTIVE).stability, 'radioactive · β⁺ / EC · t½ 2.6019 y');
  assert.equal(view(19, 21, 19, 0, F.RADIOACTIVE).stability, 'radioactive · β⁻ / EC · t½ 1.248 Gy');
  const pb = view(82, 124, 80, 2, F.UNSUPPORTED);
  assert.deepEqual(row(pb), ['²⁰⁶Pb', 'p 82 · n 124 · e 80', 'net +2', 'stable']);
  assert.equal(pb.unsupported, true);
  const po = view(84, 126, 84, 0, F.UNSUPPORTED | F.NATURAL | F.RADIOACTIVE);
  assert.deepEqual([po.nuclide, po.stability], ['²¹⁰Po', 'radioactive · α · t½ 138.376 d']);
  const cl = view(17, 18, 18, -1, N);
  assert.deepEqual([cl.nuclide, cl.net, cl.unsupported], ['Cl (natural)', 'net −1', false]);
});

test('untabulated nuclides and transition-metal ions carry the Illustrative_Marker', () => {
  const c15 = view(6, 9, 6, 0, F.UNTABULATED);
  assert.deepEqual(
    [c15.nuclide, c15.stability, c15.tone],
    ['¹⁵C', 'not in the nuclide table', 'unknown'],
  );
  assert.equal(c15.massIllustrative, true);
  assert.equal(view(6, 8, 6, 0, F.RADIOACTIVE).massIllustrative, false);
  const fe = view(26, 30, 26, 0, F.NATURAL);
  assert.deepEqual([fe.config, fe.configIllustrative], ['[Ar] 3d⁶ 4s²', false]);
  const fe2 = view(26, 30, 24, 2, F.NATURAL);
  assert.deepEqual([fe2.config, fe2.configIllustrative], ['[Ar] 3d⁴ 4s²', true]);
  assert.equal(view(24, 28, 24, 0, F.UNSUPPORTED).configIllustrative, true, 'neutral Cr');
  assert.equal(view(11, 12, 10, 1, F.NATURAL).configIllustrative, false, 'Na⁺ is exact');
  assert.deepEqual(
    [configText(0), configText(1), configText(18), configText(53)],
    ['no electrons', '1s¹', '[Ne] 3s² 3p⁶', '[Kr] 4d¹⁰ 5s² 5p⁵'],
  );
});

test('a rejected tickle names its reason', () => {
  const t = { z: 1, n: 2, ne: 1, net: 0, flags: F.RADIOACTIVE };
  assert.deepEqual(afterOp(t, '+n'), { z: 1, n: 3, ne: 1 });
  assert.equal(tickleReason('zBelowOne', t, '-p'), 'At least one proton');
  assert.equal(tickleReason('layerOff', t, '+e'), LAYER_OFF_WHY);
  assert.match(LAYER_OFF_WHY, /^Composition changes need the subatomic layer/);
  assert.equal(tickleReason('nNegative', t, '-n'), 'No neutrons left to remove');
  assert.equal(tickleReason(null, t, '+e'), 'The simulation is not running');
  assert.equal(tickleReason('weird', t, '+e'), 'Rejected (weird)');
});

test('refused nucleon ops teach why: unbound, outside the listed range, ²He, Z above 118', () => {
  const h3 = { z: 1, n: 2, ne: 1, net: 0, flags: F.RADIOACTIVE };
  const hint = (z, n, listed, bound, nearest, sheds) => ({ z, n, listed, bound, nearest, sheds });
  const why = (result, h, c = h3, op = '+n') => tickleReason(result, c, op, h);
  // Hints as the kernel gives them (wasm_tickle_hint; simCoreCompHint.test.js checks the kernel).
  assert.equal(
    why('unbound', hint(1, 3, [0, 6], [0, 2], 2, 1)),
    '⁴H is unbound: beyond the neutron drip line it sheds a neutron at once (try ³H)',
  );
  assert.match(why('unbound', hint(1, 4, [0, 6], [0, 2], 2, 2)), /it sheds two neutrons at once/);
  assert.equal(
    why('unbound', hint(2, 3, [1, 8], [1, 6], 2, 1)),
    '⁵He is unbound: though inside the neutron drip line, it sheds a neutron at once (try ⁴He)',
  );
  assert.equal(
    why('unbound', hint(6, 2, [2, 22], [3, 16], 3, -2)),
    '⁸C is unbound: beyond the proton drip line it sheds two protons at once (try ⁹C)',
  );
  assert.equal(
    why('noNuclide', hint(53, 95, [53, 94], [55, 94], 94, 1)),
    '¹⁴⁸I is not known: NUBASE2020 lists ¹⁰⁶I to ¹⁴⁷I, so here it counts as past the neutron ' +
      'drip line (try ¹⁴⁷I)',
  );
  assert.match(why('noNuclide', hint(53, 52, [53, 94], [55, 94], 55, -1)), /past the proton drip/);
  const he2 = '²He is unbound: two protons with no neutron can’t hold together (try ³He)';
  const h1 = { z: 1, n: 0, ne: 1, net: 0, flags: F.NATURAL };
  assert.equal(why('noNuclide', hint(2, 0, [1, 8], [1, 6], 1, -1), h1, '+p'), he2);
  assert.equal(why('noNuclide', null, h1, '+p'), he2, 'without a hint');
  assert.equal(why('unbound', null), '⁴H is unbound: it sheds a nucleon at once', 'without a hint');
  assert.equal(why('nNegative', null, h1, '-n'), 'No neutrons left to remove');
  const og = { z: 118, n: 176, ne: 118, net: 0, flags: F.UNSUPPORTED | F.RADIOACTIVE };
  assert.equal(why('zAboveMax', null, og, '+p'), 'No element beyond oganesson (Z = 118) is known');
});

test('the ±p / ±n tooltip: placed directly, the Coulomb barrier for a proton, none for a neutron', () => {
  // 1.44 MeV·fm × 53 / (1.2 × (1 + 127^⅓)) fm = 10.55 MeV.
  assert.ok(Math.abs(coulombBarrierMeV(53, 127) - 10.553) < 0.001, `${coulombBarrierMeV(53, 127)}`);
  const tip = nucleonTip({ z: 53, n: 74 });
  assert.match(tip, /^These buttons place or remove the nucleon directly/);
  assert.match(tip, /slow neutron has no charge/);
  assert.match(tip, /Coulomb barrier, about 10\.6 MeV for ¹²⁷I/);
  assert.match(nucleonTip({ z: 1, n: 0 }), /about 0\.60 MeV for ¹H/);
});
