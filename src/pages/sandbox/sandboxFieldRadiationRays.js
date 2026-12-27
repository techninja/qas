/**
 * The Photon_Ray options, legend and help in the source palette
 * (subatomic-expansion task 3.29; Req 35.2, 35.3, 35.5, 35.6, 18.2; design
 * Component 19), under the Radioactive_Source's kinds: the Radiation
 * context's popover, so the Toolbar row gains no button (task 3.28 already
 * moved Lab into More on a portrait tablet).
 *
 * - Two 44 px toggles, one roving row: "Rays" (`photonRays`, on by default:
 *   the Photon_Rays drawn) and "Wave" (`raySquiggle`, off by default: the
 *   illustrative wavelength squiggle, not to scale). Each is `aria-pressed`
 *   and kept in `SimState.view`, so `ui.view` stores it
 *   (sandboxViewPersist.js). A tap flips it and leaves the palette open.
 * - The legend (`RAY_BANDS_TEXT`): the five bands of the Particle_Palette,
 *   each with a swatch of its colours and line style, its energy (and
 *   wavelength) range, and whether its colour is true or a stand-in; a note
 *   that the bands go by energy.
 * - The help (`RAY_HELP`, Req 35.6): energy and wavelength are one property,
 *   brightness is the number of photons, the stand-in colours, and why the
 *   Cloud_Chamber_View hides the rays.
 * @module pages/sandbox/sandboxFieldRadiationRays
 */
import { viewSettings } from '#sim/renderView.js';
import {
  BANDS,
  binEnergy,
  energyText,
  photonCss,
  spectralRgb,
  rgbCss,
} from '#sim/particlePalette.js';

/** The two options: key in `SimState.view`, default, visible label, accessible name. */
export const RAY_OPTIONS = Object.freeze([
  { key: 'photonRays', on: true, text: 'Rays', name: 'Photon rays: draw each photon’s path, coloured by its energy' }, // prettier-ignore
  { key: 'raySquiggle', on: false, text: 'Wave', name: 'Wavelength wave along each ray: illustrative, not to scale' }, // prettier-ignore
]);
/** The help text (Req 35.6). */
export const RAY_HELP =
  'A photon’s colour shows its energy, and its energy and wavelength are one property: ' +
  `${'E = hc/λ ≈ 1239.84 eV·nm ÷ λ'.replaceAll(' ', '\u00a0')}. ` + // the formula on one line
  'Brighter rays mean more photons, not more energy per photon. ' +
  'Infrared, UV, X-ray and gamma colours are a stand-in palette: real ones are invisible. ' +
  'The cloud chamber view hides the rays, as a real chamber shows no photons: there light ' +
  'shows only through the electrons it knocks loose.';
/** Band `i`'s energy range: "1.65–3.26 eV", or "124 eV–100 keV" across units. @param {number} i */
function range(i) {
  const [a, b] = [energyText(BANDS[i].lo), energyText(BANDS[i].hi)];
  return a.split(' ')[1] === b.split(' ')[1] ? `${a.split(' ')[0]}–${b}` : `${a}–${b}`;
}
/** Each band's range and its colour's kind, legend order (low to high energy). */
export const RAY_BANDS_TEXT = Object.freeze([
  `below ${energyText(BANDS[0].hi)} (over 750 nm) · stand-in, dashed`,
  `${range(1)} (750–380 nm) · true colour`,
  `${range(2)} (380–10 nm) · stand-in, dashed`,
  `${range(3)} · stand-in, double line`,
  `above ${energyText(BANDS[4].lo)}, into MeV · stand-in, double line`,
]);
const BAND_NOTE = 'Bands go by energy; physicists name an X or γ ray by its source.';

/** The option `key` in effect. @param {string} key */
export function rayOption(key) {
  const opt = RAY_OPTIONS.find((o) => o.key === key);
  const v = /** @type {any} */ (viewSettings())[key];
  return opt?.on ? v !== false : v === true;
}
/** Set the option `key` (persisted with `ui.view` on the slow tick). @param {string} key @param {boolean} on */
export function setRayOption(key, on) {
  /** @type {any} */ (viewSettings())[key] = Boolean(on);
  return Boolean(on);
}

/** @param {Document} doc @param {string} tag @param {Record<string, string>} attrs @param {string} [text] */
function el(doc, tag, attrs, text = '') {
  const n = doc.createElement(tag);
  for (const [a, v] of Object.entries(attrs)) n.setAttribute(a, v);
  n.textContent = text;
  return n;
}
/** A band's swatch background: its colours from low to high energy. @param {import('#sim/particlePalette.js').Band} b */
function swatch(b) {
  const stops =
    b.key === 'visible'
      ? Array.from({ length: 9 }, (_, k) => rgbCss(spectralRgb(750 - (370 * k) / 8)))
      : Array.from({ length: b.bins }, (_, k) => photonCss(binEnergy(b.first + k)));
  return `linear-gradient(90deg, ${stops.join(', ')})`;
}

/**
 * The palette's Photon_Ray section: its caption, the option toggles, the legend and the help.
 * @param {Document} doc @returns {HTMLElement[]}
 */
export function rayOptionsChildren(doc) {
  const row = el(doc, 'div', { class: 'tb-pal-row', role: 'group', 'aria-label': 'Photon rays' });
  RAY_OPTIONS.forEach((o, i) => {
    const attrs = { type: 'button', class: 'tb-pal-centre tb-ray-opt', 'data-ray-option': o.key };
    const b = el(doc, 'button', { ...attrs, 'aria-label': o.name, title: o.name });
    b.setAttribute('aria-pressed', String(rayOption(o.key)));
    b.tabIndex = i === 0 ? 0 : -1;
    b.append(el(doc, 'span', {}, o.text));
    if (o.key === 'raySquiggle') b.append(el(doc, 'span', { class: 'tb-ray-nts' }, 'not to scale'));
    row.append(b);
  });
  const list = el(doc, 'ul', { class: 'tb-ray-legend', 'aria-label': 'Photon colour by energy' });
  BANDS.forEach((b, i) => {
    const li = el(doc, 'li', {});
    const sw = el(doc, 'span', {
      class: 'tb-ray-sw',
      'data-style': b.style,
      'aria-hidden': 'true',
    });
    sw.style.setProperty('--sw', swatch(b));
    li.append(sw, el(doc, 'b', {}, b.name), doc.createTextNode(` ${RAY_BANDS_TEXT[i]}`));
    list.append(li);
  });
  const cap = el(doc, 'p', { class: 'tb-pal-cap tb-ray-cap' }, 'Photon rays');
  const note = el(doc, 'p', { class: 'tb-pal-hint' }, BAND_NOTE);
  const help = el(doc, 'p', { class: 'tb-pal-hint tb-ray-help', role: 'note' }, RAY_HELP);
  return [cap, row, list, note, help];
}

/**
 * Wire the option toggles in the palette's container `box`: a tap flips the
 * option and its `aria-pressed`, and the palette stays open.
 * @param {HTMLElement | null} box
 */
export function bindRayOptions(box) {
  box?.addEventListener('click', (e) => {
    const b = /** @type {Element} */ (e.target).closest?.('[data-ray-option]');
    const key = /** @type {HTMLElement | null} */ (b)?.dataset.rayOption;
    if (!b || !key) return;
    b.setAttribute('aria-pressed', String(setRayOption(key, !rayOption(key))));
  });
}
