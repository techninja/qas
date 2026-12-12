/**
 * Composition_Clouds for every Z (subatomic-expansion task 11.10, Req 29.1–29.4, 29.8; design
 * Component 16): a splat element for every Z 1–118, the page elements' unchanged; charge states
 * up to the bare nucleus, which draws nothing; a mixture for every occupied valence subshell of
 * every Z, from the committed shapes and the extension, with an f subshell spherically averaged;
 * the He–Ne Density_Mode fits; and the cases whose cloud label carries the Illustrative_Marker.
 * **Validates: Requirements 29.1, 29.2, 29.3, 29.4, 29.8**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ELEMENTS } from '#data/elements.js';
import { DISPLAY_ELEMENTS } from '#data/elementsDisplay.js';
import { SYMBOLS } from '#sim/nuclideFormat.js';
import { SPLAT_ELEMENTS, hexRgb, splatElementOfZ } from '#sim/splat/splatElements.js';
import { chargeStates, cloudElectrons, minState } from '#sim/splat/splatCharge.js';
import { atomOrbitals, densityFit, shapeOf, shellUnit } from '#sim/splat/orbitalFitLookup.js';
import { transformMixture } from '#sim/splat/orbitalMixture.js';
import { valenceShell } from '#sim/splat/slaterRules.js';
import { nobleShell } from '#sim/splat/splatHybrid.js';
import { stateMixture } from '#sim/splat/splatMixtures.js';
import { RELATIVISTIC_Z, cloudIllustrative } from '#sim/splat/splatIllustrative.js';

const I = [1, 0, 0, 0, 1, 0, 0, 0, 1];

test('a splat element for every Z 1–118; the 16 page elements keep theirs', () => {
  for (const e of SPLAT_ELEMENTS) assert.equal(splatElementOfZ(e.Z), e, e.symbol);
  for (let z = 1; z <= 118; z++) {
    const e = splatElementOfZ(z);
    assert.ok(e && e.Z === z && e.symbol === SYMBOLS[z] && e.rgb.length === 3, `Z ${z}`);
    assert.equal(splatElementOfZ(z), e, 'built once');
  }
  for (const [sym, d] of Object.entries(DISPLAY_ELEMENTS))
    assert.deepEqual(splatElementOfZ(d.Z).rgb, hexRgb(d.color), `${sym}: the colour the canvas draws`); // prettier-ignore
  const xe = splatElementOfZ(54);
  assert.deepEqual([xe.symbol, xe.rgb, xe.covRadius], ['Xe', hexRgb('#429eb0'), 131], 'Jmol, r1');
  assert.deepEqual(splatElementOfZ(118).rgb, hexRgb('#94a3b8'), 'Og: no standard colour');
  for (const z of [0, 119, 1.5, NaN]) assert.equal(splatElementOfZ(z), null, `Z ${z}`);
});

test('the charge state follows the composition up to the bare nucleus, which draws nothing', () => {
  for (const Z of [1, 2, 4, 6, 26, 54, 118]) {
    assert.deepEqual(chargeStates(Z, Z), [{ q: Z, w: 1 }], `bare Z ${Z}`);
    assert.deepEqual(chargeStates(Z + 0.7, Z), [{ q: Z, w: 1 }], `at most +Z (${Z})`);
    assert.equal(cloudElectrons(Z, Z), 0);
    for (const m of ['density', 'orbitals']) assert.equal(stateMixture(Z, SYMBOLS[Z], Z, m).n, 0);
  }
  // Be⁴⁺ is bare (the +3 clamp drew it as Be³⁺), Be³⁺ one 1s electron, C⁵·⁵⁺ half and half.
  assert.equal(cloudElectrons(4, 4), 0);
  assert.equal(cloudElectrons(4, 3), 1);
  assert.ok(Math.abs(cloudElectrons(6, 5.5) - 0.5) < 1e-12);
  // He²⁺, He⁺, He: none, then the 1s¹ and 1s² clouds.
  assert.deepEqual([2, 1, 0].map((q) => stateMixture(2, 'He', q, 'orbitals').electrons), [0, 1, 2]); // prettier-ignore
  // The page elements' states from −2 to +3 are the ones drawn before (Req 29.8).
  for (const e of Object.values(ELEMENTS))
    for (let q = -2.5; q <= 3.5; q += 0.05) {
      const old = Math.min(Math.min(3, e.Z), Math.max(minState(e.Z), q));
      if (q <= 3)
        assert.deepEqual(chargeStates(q, e.Z), chargeStates(old, e.Z), `${e.symbol} ${q}`);
    }
});

test('every occupied valence subshell of every Z has a mixture; f is the s of its n*', () => {
  for (let Z = 1; Z <= 118; Z++)
    for (let q = minState(Z); q < Z; q++) {
      const at = `Z ${Z} q ${q}`;
      for (const o of atomOrbitals(Z, q)) assert.ok(o.g?.length, `${at} ${o.n}${o.form}`);
      for (const s of valenceShell(Z, q)) assert.ok(shapeOf(s.nStar, 's'), `${at} s at ${s.nStar}`);
      const sum = (/** @type {string} */ m) => stateMixture(Z, SYMBOLS[Z], q, m).electrons;
      const e = valenceShell(Z, q).reduce((t, s) => t + s.e, 0);
      assert.ok(Math.abs(sum('density') - e) < 1e-3, `${at}: density ${sum('density')} of ${e}`);
      if (!nobleShell(Z, q)) assert.ok(Math.abs(sum('orbitals') - e) < 1e-3, `${at}: orbitals`);
    }
  // Neutral Pr: [Xe] 4f³ 6s², its 4f one spherical 'f' of the n* = 3.7 s at the 4f's 1/ζ.
  const f = atomOrbitals(59).find((o) => o.l === 3);
  const s4f = valenceShell(59).find((s) => s.l === 3);
  assert.deepEqual([f?.n, f?.form, f?.e], [4, 'f', 3]);
  assert.deepEqual(f.g, transformMixture(shapeOf(3.7, 's').g, I, shellUnit(s4f)));
  // The extension's shapes: 6s (n* = 4.2), 4d (n* = 3.7) and 5d (n* = 4.0).
  for (const [ns, form] of [
    [4.2, 's'],
    [4.2, 'sp3'],
    [3.7, 'dz2'],
    [4, 'dxy'],
  ])
    assert.ok(shapeOf(ns, form), `n* ${ns} ${form}`);
});

test('He, Li, Be, B and Ne draw their extension Density_Mode fits when neutral', () => {
  for (const [sym, d] of Object.entries(DISPLAY_ELEMENTS)) {
    const fit = densityFit(sym);
    assert.ok(fit, sym);
    assert.deepEqual(Array.from(stateMixture(d.Z, sym, 0, 'density').g), fit, sym);
  }
});

test('the Illustrative_Marker cases of design Component 16', () => {
  const marked = (/** @type {number} */ Z, /** @type {number} */ net) => cloudIllustrative(Z, net);
  // Madelung exceptions, neutral: Cr, Cu, Pd, Au, and past Rn Th, U, Lr.
  for (const Z of [24, 29, 46, 79, 90, 92, 103]) assert.ok(marked(Z, 0), `exception ${Z}`);
  // A d- or f-block ion; the neutral atom is exact.
  assert.ok(marked(26, 1) && marked(26, -1) && marked(64, 3) && !marked(26, 0));
  // An f subshell: neutral Pr and Eu (not exceptions); Lu's 4f is closed, not drawn.
  assert.ok(marked(59, 0) && marked(63, 0) && !marked(71, 0));
  // Z ≥ 87: Fr and Og, even one-electron U⁹¹⁺; a bare nucleus has no cloud and no marker.
  assert.ok(marked(RELATIVISTIC_Z, 0) && marked(118, 0) && marked(92, 91));
  for (const Z of [26, 92, 118]) assert.ok(!marked(Z, Z), `bare ${Z}`);
  // Main-group atoms and ions: Xe⁺, Na⁺, Cl⁻, I, He⁺.
  for (const [Z, net] of [
    [54, 1],
    [11, 1],
    [17, -1],
    [53, 0],
    [2, 1],
  ])
    assert.ok(!marked(Z, net));
  // Every page element at −2 … +3 apart from an Fe ion (no catalog scene has one).
  for (const e of Object.values(ELEMENTS))
    for (let q = minState(e.Z); q <= Math.min(3, e.Z); q++)
      assert.equal(marked(e.Z, q), e.Z === 26 && q !== 0, `${e.symbol} ${q}`);
});
