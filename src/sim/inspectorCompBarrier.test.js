/**
 * The Inspector's proton-capture line (subatomic-expansion task 3.24, Req
 * 32.2, 32.3): the Coulomb barrier of a `captureInfo` record and its ratio
 * to the bath's kT, the proton captures and the last one on the shown atom,
 * the Illustrative_Marker, and the same barrier text as the ±p tooltip.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BARRIER_WHY, K_B_EV, barrierView } from './inspectorCompBarrier.js';
import { captureView } from './inspectorCompCapture.js';
import { coulombBarrierMeV, nucleonTip } from './inspectorCompWhy.js';

const I127 = { z: 53, n: 74 };
const info = (extra = {}) => ({
  scale: 1,
  captured: 0,
  protons: 0,
  row: null,
  last: null,
  ...extra,
});

test('the barrier and how many kT it is', () => {
  assert.deepEqual(barrierView(null, I127, 298).text, 'p capture: —');
  assert.equal(barrierView(info(), null, 298).text, 'p capture: —', 'no composition');
  // The kernel's 10 553.34 keV; kT = 0.025680 eV at 298 K.
  const v = barrierView(info({ barrierKev: 10553.344 }), I127, 298);
  assert.equal(v.text, 'Coulomb barrier for a proton: 10.55 MeV ≈ 4.1×10⁸ kT');
  assert.deepEqual([v.illustrative, v.why], [true, BARRIER_WHY]);
  assert.match(v.title, /^The energy a proton needs.*kT = 0\.0257 eV at the bath’s 298 K.*only when its centre-of-mass energy is above the barrier\.$/); // prettier-ignore
  assert.ok(Math.abs(10553.344e3 / (K_B_EV * 298) / 4.11e8 - 1) < 1e-3);
  // An older build without the export: the page formula, the same text.
  assert.equal(barrierView(info(), I127, 298).text, v.text);
  assert.equal(barrierView(info({ barrierKev: 600 }), { z: 1, n: 0 }, 298).text, 'Coulomb barrier for a proton: 0.60 MeV ≈ 2.3×10⁷ kT'); // prettier-ignore
  assert.equal(barrierView(info({ barrierKev: 600 }), { z: 1, n: 0 }, 8000).text, 'Coulomb barrier for a proton: 0.60 MeV ≈ 8.7×10⁵ kT'); // prettier-ignore
  assert.equal(barrierView(info({ barrierKev: 600 }), { z: 1, n: 0 }, 0).text, 'Coulomb barrier for a proton: 0.60 MeV (the bath is at 0 K)'); // prettier-ignore
  assert.match(
    barrierView(info({ scale: 1e12 }), I127, 298).title,
    /, with cross sections ×10¹²\.$/,
  );
  // The ±p tooltip prints the same barrier.
  assert.match(nucleonTip(I127), /about 10\.55 MeV for ¹²⁷I/);
  assert.ok(Math.abs(coulombBarrierMeV(53, 127) * 1e3 - 10553.344) < 1e-3);
});

test('proton captures go on the barrier line, neutron captures on the n line', () => {
  const last = {
    kind: 5,
    z0: 53,
    n0: 74,
    z1: 54,
    n1: 74,
    n_gamma: 3,
    e_star_kev: 28006.98,
    here: true,
  };
  const rec = info({ scale: 1e12, captured: 3, protons: 2, row: { sigma: 6.15, channel: 'ng', limit: false }, last }); // prettier-ignore
  assert.equal(
    barrierView({ ...rec, barrierKev: 10553.344 }, I127, 298).text,
    'Coulomb barrier for a proton: 10.55 MeV ≈ 4.1×10⁸ kT · 2 captures; last ¹²⁷I + p → ¹²⁸Xe, 28.01 MeV in 3 γ',
  );
  assert.equal(
    captureView(rec).text,
    'n capture: σ 6.15 b × 10¹² · 1 capture',
    'the n line counts neutrons only',
  );
  const neutron = { ...last, kind: 4, z1: 53, n1: 75, n_gamma: 2, e_star_kev: 6826.13 };
  assert.equal(barrierView({ ...rec, last: neutron }, I127, 298).text, 'Coulomb barrier for a proton: 10.55 MeV ≈ 4.1×10⁸ kT · 2 captures'); // prettier-ignore
  assert.match(
    captureView({ ...rec, last: neutron }).text,
    /; last ¹²⁷I \+ n → ¹²⁸I, 6\.83 MeV in 2 γ$/,
  );
  assert.doesNotMatch(
    barrierView({ ...rec, last: { ...last, here: false } }, I127, 298).text,
    /last/,
  );
});
