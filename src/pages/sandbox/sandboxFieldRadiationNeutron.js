/**
 * The Neutron_Source in the Radiation context (subatomic-expansion task 3.32;
 * Req 33.1, 33.2, 17.1, 17.8; design Component 18): its section of the source
 * palette (`sandboxFieldRadiationPalette.js`).
 *
 * Decision: the Neutron_Source is a set of kinds of the Source Tool, not a
 * Toolbar button of its own. It is placed and aimed as the Radioactive_Source
 * is (a tap sets the point, a drag sets the direction; `sandboxFieldRadiation*`)
 * and so inherits its Tool_Chip, its Mode_Chip ("Emitting n thermal",
 * "Emitting p 20 MeV") and the two-finger Camera; the Toolbar row, which
 * task 3.28 already filled (Lab in More on a portrait tablet), is unchanged.
 *
 * - A caption and one roving row of 44 × 44 toggles (`NUCLEON_KINDS`): the
 *   thermal neutron (the default nucleon) and the Am-Be fast neutron, then the
 *   proton beam at 0.1, 1, 5, 10 and 20 MeV; each its glyph over its tag in
 *   the particle's sprite colour, named with its energy or spectrum, what it
 *   is like and its rate. A tap arms the kind as any source kind does.
 * - The teaching hint: protons fuse only above the Coulomb barrier, which
 *   the Inspector shows for a selected atom (task 3.24).
 * - An Illustrative_Marker note on the spectra and the rates.
 * - While the loaded scene has a beam, its on/off (task 15.5,
 *   `sandboxFieldBeamControl.js`), which task 15.15's Beam_Control extends.
 * @module pages/sandbox/sandboxFieldRadiationNeutron
 */
import { BARRIER_HINT, NUCLEON_KINDS, NUCLEON_NOTE } from '#sim/radiationNucleons.js';
import { SPRITES } from '#sim/rendererParticles.js';
import {
  sceneBeamChildren,
  sceneBeamMeta,
} from '#pages/sandbox/sandboxFieldBeamControl.js';

/** The accessible name of a nucleon kind's toggle. @param {import('#sim/radiationSources.js').SourceKind} k */
export function nucleonName(k) {
  const what = k.spectrum === 'mono' ? `${Number(k.keV) / 1e3} MeV` : k.energy;
  return `${k.name}${k.spectrum === 'mono' ? '' : ' source'}, ${what}, like ${k.like}, ${k.rate} per second at 1×`;
}

/** @param {Document} doc @param {string} tag @param {Record<string, string>} attrs @param {string} [text] */
function el(doc, tag, attrs, text = '') {
  const n = doc.createElement(tag);
  for (const [a, v] of Object.entries(attrs)) n.setAttribute(a, v);
  n.textContent = text;
  return n;
}

/**
 * The palette's nucleon section with the kind `armed` pressed: its caption,
 * the toggle row (one tab stop: the armed toggle, else the first), the
 * barrier hint and the note.
 * @param {Document} doc @param {string} armed @returns {HTMLElement[]}
 */
export function nucleonPaletteChildren(doc, armed) {
  const beam = Boolean(sceneBeamMeta());
  const label = beam ? 'Beam control' : 'Neutrons and protons';
  const row = el(doc, 'div', { class: 'tb-pal-row', role: 'group', 'aria-label': label });
  const here = NUCLEON_KINDS.some((k) => k.key === armed);
  NUCLEON_KINDS.forEach((k, i) => {
    const on = k.key === armed;
    const name = nucleonName(k);
    const b = el(doc, 'button', {
      ...{
        type: 'button',
        class: 'tb-pal-el',
        'data-source-kind': k.key,
        ...(beam ? { 'data-beam-preset': '' } : {}),
        'aria-pressed': String(on),
      },
      ...{ tabindex: on || (!here && i === 0) ? '0' : '-1', 'aria-label': name, title: name },
    });
    b.style.setProperty('--el-color', /** @type {any} */ (SPRITES)[k.particle]?.color ?? '');
    b.append(
      el(doc, 'span', { class: 'tb-pal-sym', 'aria-hidden': 'true' }, k.glyph),
      el(doc, 'span', { class: 'tb-pal-num', 'aria-hidden': 'true' }, String(k.tag)),
    );
    row.append(b);
  });
  const cap = el(doc, 'p', { class: 'tb-pal-cap tb-ray-cap' }, label);
  const aim = beam
    ? [
        el(
          doc,
          'p',
          { class: 'tb-pal-hint', 'data-beam-aim': '' },
          'Choose a neutron spectrum or proton energy, then drag in the box from the source point along the beam aim.',
        ),
      ]
    : [];
  const barrier = el(doc, 'p', { class: 'tb-pal-hint', role: 'note' }, BARRIER_HINT);
  const note = el(doc, 'p', { class: 'tb-pal-hint', role: 'note' }, NUCLEON_NOTE);
  return [cap, row, ...aim, barrier, note, ...sceneBeamChildren(doc)];
}
