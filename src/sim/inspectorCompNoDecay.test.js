/**
 * The Inspector's notes of task 13.7 (subatomic-expansion; design Component
 * 25, D26, OD20): a radioactive nuclide that is not a Decaying_Nuclide
 * states its unmodelled decay, its real half-life and that the atom will not
 * decay here, with the Illustrative_Marker and no Decay_Clock time (²⁸²Cn,
 * ¹³⁰Te, ¹²⁸Te from the Detailed_Tier, ²⁷⁶Bh, a bound ⁴¹Mg with no
 * half-life); an unbound one is left to its breakup. With the layer off a
 * radioactive nuclide that would decay adds "decay is off: the subatomic
 * layer is off", and the nuclide tooltip names a Placement_Default's reason.
 * Task 15.4 (design Component 27, OD29): a nuclide with a modelled and an
 * unmodelled branch says which share is not modelled and how the modelled
 * ones run, marked (²⁸⁶Fl, ²⁹⁴Og, ¹⁷⁸Tl, ²⁴⁸Md, ⁴⁸Ca).
 * **Validates: Requirements 43.1, 43.4, 43.7, 51.1, 51.2, 51.3, 51.4**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COMP_FLAG as F } from './simProtocol.js';
import { compositionView } from './inspectorComp.js';
import { clockFields } from './decayClock.js';
import { DECAY_OFF_NOTE, layerFields } from './inspectorCompLayer.js';
import { NO_DECAY_WHY, RENORM_TITLE, RENORM_WHY, unmodelledOf } from './inspectorCompNoDecay.js';
import { setFullTier } from './nuclideFull.js';

setFullTier(
  JSON.parse(readFileSync(new URL('../data/nuclidesFull.json', import.meta.url), 'utf8')),
);
const R = F.RADIOACTIVE;
/** The section's fields of a neutral (z, n) as the panel builds them: clock ×1.44·10¹¹, then the layer. */
const shown = (/** @type {number} */ z, /** @type {number} */ n, layerOn = true, flags = R) =>
  layerFields(clockFields(compositionView({ z, n, ne: z, net: 0, flags }), 1.44e11), layerOn);

test('²⁸²Cn: fission ≈ 100 %, its real half-life, and no decay here', () => {
  const v = shown(112, 170);
  assert.equal(
    v.stability,
    'radioactive · spontaneous fission ≈ 100 % · t½ 1.1 ms · fission is not modelled, so this ' +
      'atom will not decay here',
  );
  assert.equal(v.tone, 'radioactive');
  assert.ok(v.stabilityIllustrative && v.stabilityWhy === NO_DECAY_WHY.modes);
  assert.match(v.stabilityTitle, /^Half-life 1\.1 ms \(NUBASE2020\)\. Branches.*SF ≈ 100 % · α \?.*does not model fission/); // prettier-ignore
  assert.ok(!/shown ≈/.test(v.stability), 'no Decay_Clock time for an atom that will not decay');
  // The layer off changes nothing: it would not decay with the layer on either.
  assert.deepEqual(shown(112, 170, false), v);
});

test('double β, a Detailed_Tier row, a Q-less α and a missing half-life', () => {
  assert.equal(shown(52, 78).stability, 'radioactive · double β⁻ decay 100 % · t½ 791 Ey · double β decay is not modelled, so this atom will not decay here'); // prettier-ignore
  // ¹²⁸Te has a Detailed_Tier row (task 3.33), whose only mode is 2β⁻.
  assert.equal(shown(52, 76).stability, 'radioactive · double β⁻ decay 100 % · t½ 2.25 Yy · double β decay is not modelled, so this atom will not decay here'); // prettier-ignore
  // ²⁷⁶Bh: α ? (its daughter is not tabulated, so no Q) and SF ?.
  const bh = shown(107, 169, true, R | F.ESTIMATED);
  assert.match(bh.stability, /^radioactive · α \? \/ spontaneous fission \? · t½ 60 s \(est\.\) · fission is not modelled/); // prettier-ignore
  assert.match(bh.stabilityWhy, /^NUBASE2020 estimates t½ 60 s from systematics.*only in ways the simulation does not model/); // prettier-ignore
  // ⁴¹Mg is bound but NUBASE2020 gives it no half-life.
  const mg = shown(12, 29);
  assert.match(mg.stability, /t½ not measured · NUBASE2020 gives no half-life, so this atom will not decay here$/); // prettier-ignore
  assert.equal(mg.stabilityWhy, NO_DECAY_WHY.halfLife);
  // ³⁶Na is unbound: its breakup sheds the neutron, so no note.
  assert.ok(!/will not decay/.test(shown(11, 25).stability));
  assert.deepEqual(['SF', 'B+SF', '2B+', '14C', 'A', 'B-'].map(unmodelledOf), [
    ...['fission', 'fission', 'double β decay', 'cluster emission', '', ''],
  ]);
});

test('task 15.4: a modelled and an unmodelled branch: the modelled run scaled up, marked', () => {
  const fl = shown(114, 172);
  assert.equal(
    fl.stability,
    'radioactive · α / SF · SF 41 % not modelled here; α runs as 100 % · t½ 130 ms · shown ≈ 10 s ' +
      '(clock ×1.4×10¹¹)',
  );
  assert.ok(
    fl.stabilityIllustrative && fl.stabilityWhy.startsWith(`${RENORM_WHY} The decay clock`),
  );
  assert.ok(fl.stabilityTitle.includes(`α 59 % · SF 41 %. ${RENORM_TITLE}`));
  assert.ok(!fl.noDecay, 'it decays, so the layer-off note applies as well');
  // ²⁹⁴Og and ²⁹⁰Lv list SF as `?`, which weighs nothing: α already runs as 100 %.
  for (const [z, n, hl] of [[118, 176, '0.7 ms'], [116, 174, '9 ms']]) // prettier-ignore
    assert.match(shown(z, n).stability, new RegExp(`^radioactive · α · SF \\? not modelled here; α runs as 100 % · t½ ${hl} · shown ≈ `)); // prettier-ignore
  // Several modelled branches share what is left; ¹⁷⁸Tl's β⁺SF is carved out of its β⁺+EC.
  assert.match(shown(81, 97).stability, /· β⁺SF 0\.15 % not modelled here; α runs as 62\.1 % and β⁺\+EC as 37\.9 % ·/); // prettier-ignore
  // A limit is taken at its value and stays marked as a limit.
  const md = shown(101, 147);
  assert.match(md.stability, /· β⁺SF < 0\.05 % not modelled here; β⁺\+EC runs as 80 % and α as 20 % ·/); // prettier-ignore
  assert.match(md.stabilityWhy, /^NUBASE2020 gives β⁺SF < 0\.05 % only as a limit.*In nature this nuclide also decays/); // prettier-ignore
  // Every item `?`: ⁴⁸Ca's β⁻ takes the dropped 2β⁻'s equal weight.
  assert.match(shown(20, 28).stability, /^radioactive · 2β⁻ \/ β⁻ · 2β⁻ \? not modelled here; β⁻ runs as 100 % · t½ 56 Ey/); // prettier-ignore
  // No modelled channel (²⁸²Cn), or 2β⁻ only (¹³⁰Te, ¹²⁸Te): the "will not decay" note, as before.
  for (const [z, n] of [
    [112, 170],
    [52, 78],
    [52, 76],
  ]) {
    const v = shown(z, n);
    assert.ok(
      /will not decay here$/.test(v.stability) && !v.stability.includes('not modelled here;'),
    );
  }
});

test('the layer off: a decaying nuclide adds the note, a stable one does not (OD20)', () => {
  const og = 'radioactive · α · SF ? not modelled here; α runs as 100 % · t½ 0.7 ms';
  const on = shown(118, 176);
  assert.ok(on.stability.startsWith(`${og} · shown ≈ `));
  assert.equal(on.decayOff, false);
  const off = layerFields(compositionView({ z: 118, n: 176, ne: 118, net: 0, flags: R }), false);
  assert.equal(off.stability, `${og} · ${DECAY_OFF_NOTE}`);
  assert.equal(DECAY_OFF_NOTE, 'decay is off: the subatomic layer is off');
  assert.match(off.stabilityTitle, /Developer drawer’s Subatomic layer switch\.$/);
  assert.ok(off.decayOff);
  const xe = layerFields(compositionView({ z: 54, n: 78, ne: 54, net: 0, flags: 0 }), false);
  assert.ok(!xe.decayOff && !xe.stability.includes(DECAY_OFF_NOTE), 'stable ¹³²Xe');
});

test('the nuclide tooltip names a Placement_Default’s reason', () => {
  const og = compositionView({ z: 118, n: 176, ne: 118, net: 0, flags: R | F.UNSUPPORTED });
  assert.equal(
    og.nuclideTitle,
    '²⁹⁴Og: the longest-lived oganesson isotope with a measured half-life and decay energy, the ' +
      'isotope placed by default; 118 protons and 176 neutrons',
  );
  const og295 = compositionView({ z: 118, n: 177, ne: 118, net: 0, flags: R | F.UNSUPPORTED });
  assert.equal(og295.nuclideTitle, '²⁹⁵Og: 118 protons and 177 neutrons');
  const tc = compositionView({ z: 43, n: 54, ne: 43, net: 0, flags: R | F.UNSUPPORTED });
  assert.match(tc.nuclideTitle, /^⁹⁷Tc: the longest-lived technetium isotope with a measured/);
});
