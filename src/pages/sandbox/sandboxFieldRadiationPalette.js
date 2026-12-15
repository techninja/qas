/**
 * The Radioactive_Source's source palette (subatomic-expansion task 3.13;
 * Req 17.4; design Component 10), in the toolbar's `<div
 * data-tb-popover="source">` (index.html), which the toolbar shows as
 * `#toolbarSourcePalette` under the bar while the Source Tool's popover is
 * open (`toolbarPlace.js` TOOL_POPOVERS), like the Element_Palette.
 *
 * - A hint: pick a source, then tap to place it or drag to aim a beam.
 * - One 44 × 44 toggle per SOURCE_KINDS kind (α, β⁻, β⁺, γ): its glyph over
 *   its energy in the particle's sprite colour (`rendererParticles.js`), the
 *   armed one pressed, named with the kind, the energy, the nuclide it is
 *   like, and the rate, for example "Alpha source, 5.49 MeV, like ²⁴¹Am, 1
 *   per second at 1×". The row is one roving tab stop (arrow keys, Home, End).
 * - An Illustrative_Marker note: the energies are the named nuclides', the
 *   mean rates (random times, task 3.16) are chosen to be seen, and the
 *   ranges are shortened by the Range_Scale.
 * - The Neutron_Source's section (task 3.32, sandboxFieldRadiationNeutron.js):
 *   the thermal and Am-Be neutron and the 0.1–20 MeV proton toggles, picked
 *   like the kinds above, the Coulomb barrier hint and their note.
 * - The stop control: "Stop all sources", a 44 px button that removes every
 *   placed source; `aria-disabled`, and saying so, while none is placed.
 * - Under it the Photon_Ray section (task 3.29, sandboxFieldRadiationRays.js):
 *   the ray and wave toggles, the photon colour legend and the help.
 * Choosing a kind arms it, closes the palette, and puts focus back on the
 * Source button, so a user picks once and then taps; stopping keeps it open.
 * @module pages/sandbox/sandboxFieldRadiationPalette
 */
import { SOURCE_KINDS, sourceKind } from '#sim/radiationSources.js';
import { SPRITES } from '#sim/rendererParticles.js';
import { photonCss } from '#sim/particlePalette.js';
import { SOURCE_KEY } from '#utils/toolbarRadiation.js';
import { rove } from '#pages/sandbox/sandboxPaletteView.js';
import * as src from '#pages/sandbox/sandboxFieldRadiationSource.js';
import { bindRayOptions, rayOptionsChildren } from '#pages/sandbox/sandboxFieldRadiationRays.js';
import { nucleonPaletteChildren } from '#pages/sandbox/sandboxFieldRadiationNeutron.js';

/** The γ toggle's colour: its 661.657 keV photon in the Particle_Palette (task 3.29). */
export const GAMMA_COLOR = photonCss(1e3 * Number(sourceKind('gamma')?.keV));
/** The Illustrative_Marker note under the kinds. */
export const SOURCE_NOTE =
  'Illustrative: the energies of ²⁴¹Am, ⁹⁰Sr, ²²Na and ¹³⁷Cs; the mean rates (per second at 1×, at random times) are chosen to be seen; ranges are shortened by the scene’s range scale (7.25×10⁷ by default) so tracks fit in the box';

/** A kind's energy, short (on the toggle) and long (in its name). @param {import('#sim/radiationSources.js').SourceKind} k */
export function kindEnergy(k) {
  const kev = k.keV ?? k.qKeV ?? 0;
  const mev = kev >= 1000;
  const v = mev ? (kev / 1000).toFixed(2) : String(Math.round(kev));
  const long = `${v} ${mev ? 'MeV' : 'keV'}`;
  const short = `${k.qKeV ? '≤' : ''}${v}${mev ? 'M' : 'k'}`;
  return { short, long: k.qKeV ? `up to ${long}` : long };
}

/** The accessible name of a kind's toggle. @param {import('#sim/radiationSources.js').SourceKind} k */
export const kindName = (k) =>
  `${k.name} source, ${kindEnergy(k).long}, like ${k.like}, ${k.rate} per second at 1×`;

/** @param {Document} doc @param {string} tag @param {Record<string, string>} attrs @param {string} [text] */
function el(doc, tag, attrs, text = '') {
  const n = doc.createElement(tag);
  for (const [a, v] of Object.entries(attrs)) n.setAttribute(a, v);
  n.textContent = text;
  return n;
}

/**
 * The palette's content for the armed kind `kind` and `count` placed sources.
 * @param {Document} doc @param {{ kind: string, count: number }} s
 * @returns {HTMLElement[]}
 */
export function sourcePaletteChildren(doc, s) {
  const hint =
    'Pick a source, then tap to place it or drag to aim a beam; tap a source to remove it';
  const row = el(doc, 'div', { class: 'tb-pal-row', role: 'group', 'aria-label': 'Sources' });
  const here = SOURCE_KINDS.some((k) => k.key === s.kind); // else a nucleon is armed (task 3.32)
  for (const k of SOURCE_KINDS) {
    const on = k.key === s.kind;
    const tab = on || (!here && k === SOURCE_KINDS[0]);
    const name = kindName(k);
    const b = el(doc, 'button', {
      ...{ type: 'button', class: 'tb-pal-el', 'data-source-kind': k.key },
      ...{
        'aria-pressed': String(on),
        tabindex: tab ? '0' : '-1',
        'aria-label': name,
        title: name,
      },
    });
    const sprite = /** @type {Record<string, { color: string }>} */ (SPRITES)[k.particle];
    b.style.setProperty('--el-color', sprite?.color ?? GAMMA_COLOR);
    b.append(
      el(doc, 'span', { class: 'tb-pal-sym', 'aria-hidden': 'true' }, k.glyph),
      el(doc, 'span', { class: 'tb-pal-num', 'aria-hidden': 'true' }, kindEnergy(k).short),
    );
    row.append(b);
  }
  const text = 'Stop all sources';
  const name = s.count ? `${text} (${s.count} placed)` : `${text} (none placed)`;
  const stop = el(doc, 'button', {
    ...{ type: 'button', class: 'tb-pal-centre tb-src-stop', 'data-source-stop': '' },
    ...{ 'aria-label': name, title: name },
  });
  if (!s.count) stop.setAttribute('aria-disabled', 'true');
  const icon = Object.assign(doc.createElement('app-icon'), { name: 'source-stop' });
  icon.setAttribute('aria-hidden', 'true');
  stop.append(icon, el(doc, 'span', {}, text));
  const note = el(doc, 'p', { class: 'tb-pal-hint', role: 'note' }, SOURCE_NOTE);
  const nucleons = nucleonPaletteChildren(doc, s.kind); // the Neutron_Source (task 3.32)
  return [el(doc, 'p', { class: 'tb-pal-hint' }, hint), row, note, ...nucleons, stop, ...rayOptionsChildren(doc)]; // prettier-ignore
}

/** The palette's container, wherever the toolbar put it. @param {Document} doc */
export const sourceBoxOf = (doc) =>
  /** @type {HTMLElement | null} */ (doc.querySelector('[data-tb-popover="source"]'));

/** Re-render the palette from the state. @param {Document} [doc] */
export function renderSourcePalette(doc = document) {
  const s = { kind: src.armedSource().key, count: src.sources().length };
  sourceBoxOf(doc)?.replaceChildren(...sourcePaletteChildren(doc, s));
}

/** Choose kind `key`: arm it, close the palette, focus back on the Source button. @param {Document} doc @param {string} key */
function pick(doc, key) {
  const box = sourceBoxOf(doc);
  const tb = /** @type {any} */ (doc.querySelector('app-toolbar'));
  const held = Boolean(box?.contains(doc.activeElement));
  src.chooseSourceKind(key, doc);
  if (tb?.popover === SOURCE_KEY) tb.popover = '';
  const back = tb?.querySelector(`[data-toolbar-item="${SOURCE_KEY}"]`);
  if (held) /** @type {HTMLElement | null | undefined} */ (back)?.focus();
}

/** Wire the source palette's clicks and keys, and re-render it on every change. @param {Document} [doc] */
export function bindSourcePalette(doc = document) {
  const box = sourceBoxOf(doc);
  box?.addEventListener('click', (e) => {
    const b = /** @type {HTMLElement | null} */ (
      /** @type {Element} */ (e.target).closest('button')
    );
    if (b?.dataset.sourceKind) return pick(doc, b.dataset.sourceKind);
    if (!b || !('sourceStop' in b.dataset) || b.getAttribute('aria-disabled') === 'true') return;
    const held = doc.activeElement === b;
    src.stopSources(doc); // re-renders the palette: keep the focus in it
    if (held) /** @type {HTMLElement | null} */ (box?.querySelector('[tabindex="0"]'))?.focus();
  });
  box?.addEventListener('keydown', rove);
  bindRayOptions(box); // the Photon_Ray toggles under the kinds (task 3.29)
  doc.addEventListener(src.SOURCE_EVENT, () => renderSourcePalette(doc));
  renderSourcePalette(doc);
}
