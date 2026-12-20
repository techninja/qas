/** Display metadata for the Radioactive_Source kind toggles. */
import { sourceKind } from '#sim/radiationSources.js';
import { photonCss } from '#sim/particlePalette.js';

/** The γ toggle's colour: its 661.657 keV photon in the Particle_Palette. */
export const GAMMA_COLOR = photonCss(1e3 * Number(sourceKind('gamma')?.keV));
/** The Illustrative_Marker note under the kinds. */
export const SOURCE_NOTE =
  'Illustrative: the energies of ²⁴¹Am, ⁹⁰Sr, ²²Na and ¹³⁷Cs; the mean rates (per second at 1×, at random times) are chosen to be seen; ranges are shortened by the scene’s range scale (7.25×10⁷ by default) so tracks fit in the box';

/** A kind's energy, short (on the toggle) and long (in its name). */
export function kindEnergy(k) {
  const kev = k.keV ?? k.qKeV ?? 0;
  const mev = kev >= 1000;
  const v = mev ? (kev / 1000).toFixed(2) : String(Math.round(kev));
  const long = `${v} ${mev ? 'MeV' : 'keV'}`;
  const short = `${k.qKeV ? '≤' : ''}${v}${mev ? 'M' : 'k'}`;
  return { short, long: k.qKeV ? `up to ${long}` : long };
}

/** The accessible name of a kind's toggle. */
export const kindName = (k) =>
  `${k.name} source, ${kindEnergy(k).long}, like ${k.like}, ${k.rate} per second at 1×`;
