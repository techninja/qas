/**
 * The Inspector's proton-capture line (subatomic-expansion task 3.24, Req
 * 32.2, 32.3): the Coulomb_Barrier for a proton on the selected atom's
 * nucleus and how many times the scene's kT it is, "Coulomb barrier for a
 * proton: 10.55 MeV ≈ 4.1×10⁸ kT", then the proton captures since the load
 * and the last one when it changed this atom. The barrier is the kernel's
 * (`captureInfo` `barrierKev`, `wasm_coulomb_barrier_kev`), with the page
 * formula of the ±p tooltip (`inspectorCompWhy.js`) for an older build; both
 * print through `barrierText`, so the two agree. kT is the bath's
 * (`SimState.bathTemp`): the Snapshot carries no per-atom temperature, and a
 * kernel atom's local temperature is the bath's. Shown while the
 * Subatomic_Layer is on, from the record `captureLine` fetches; `barrierView`
 * is pure, so node tests drive it.
 * @module sim/inspectorCompBarrier
 */
import SimState from '#store/SimState.js';
import { barrierText, coulombBarrierMeV } from '#sim/inspectorCompWhy.js';
import {
  PROTON,
  captureRecord,
  countText,
  lastText,
  scaleText,
} from '#sim/inspectorCompCapture.js';

/** k_B in eV/K (CODATA 2018, exact). */
export const K_B_EV = 8.617333262e-5;
/** Why the line carries an Illustrative_Marker. */
export const BARRIER_WHY =
  'The barrier is the touching-spheres estimate, and no proton tunnels through it here. Above it a ' +
  'proton is captured with an illustrative 1 % of the geometric cross section, πR² × (1 − V_C/E) × ' +
  'the cross-section scale: real protons at these energies more often knock a neutron out, (p,n).';
/** What the barrier is. */
const BARRIER_TITLE =
  'The energy a proton needs to touch this nucleus against the push of its charge: V_C = 1.44 MeV·fm ' +
  '× Z / R with R = 1.2 fm × (1 + A^⅓).';

/**
 * The barrier line of a `captureInfo` record for composition `c` at a bath
 * of `bathK` kelvin, or a dash while there is none (no worker yet, or the
 * layer off).
 * @param {any} info @param {{ z: number, n: number } | null} c @param {number} bathK
 * @returns {{ text: string, title: string, illustrative: boolean, why: string }}
 */
export function barrierView(info, c, bathK) {
  if (typeof info?.scale !== 'number' || !c)
    return { text: 'p capture: —', title: BARRIER_TITLE, illustrative: false, why: BARRIER_WHY };
  const kev = typeof info.barrierKev === 'number' ? info.barrierKev : NaN;
  const mev = Number.isFinite(kev) ? kev / 1e3 : coulombBarrierMeV(c.z, c.z + c.n);
  const kT = K_B_EV * bathK; // eV
  const ratio = kT > 0 ? ` ≈ ${scaleText((mev * 1e6) / kT)} kT` : ' (the bath is at 0 K)';
  const l = info.last;
  const last = l?.here && l.kind === PROTON ? `; last ${lastText(l)}` : '';
  const k = Number(info.scale);
  const thermal =
    kT > 0
      ? ` kT = ${Number(kT.toPrecision(3))} eV at the bath’s ${Math.round(bathK)} K is the size of a ` +
        'particle’s thermal energy (its mean kinetic energy is 3/2 kT),'
      : ' At 0 K a particle has no thermal energy,';
  const rule =
    ' so no thermal proton reaches the nucleus: the simulation captures a proton only when its ' +
    `centre-of-mass energy is above the barrier${k !== 1 ? `, with cross sections ×${scaleText(k)}` : ''}.`;
  return {
    text: `Coulomb barrier for a proton: ${barrierText(mev)}${ratio}${countText(info.protons ?? 0)}${last}`,
    title: `${BARRIER_TITLE}${thermal}${rule}`,
    illustrative: true,
    why: BARRIER_WHY,
  };
}

/**
 * The barrier line of the shown atom (`id`, composition `c`) from the record
 * `captureLine` fetched, at the scene's bath temperature.
 * @param {number} id @param {{ z: number, n: number }} c
 */
export const barrierLine = (id, c) =>
  barrierView(captureRecord(id, c), c, Number(SimState.bathTemp));
