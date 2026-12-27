/**
 * The Energy mode's markup and text (subatomic-expansion task 13.18; Req
 * 45.5–45.7; design Component 26 "Energy_Histogram"), for
 * radiationAnalysisEnergy.js:
 * - `ENERGY_MARKUP`: the canvas first (right under the panel's header), the
 *   note, one 44 px toggle per kind (its line sample in its colour and
 *   pattern, and its glyph; pressed while shown), the Linear / Log
 *   count-axis toggles, and the list;
 * - `paintNote`: the births in the window by kind, those below 1 meV and
 *   from 100 MeV, a shortened window, and the Illustrative_Marker of each
 *   shown illustrative series;
 * - `paintList`: the shown lines with their counts and the endpoint ticks,
 *   by energy, each with its Illustrative_Marker when illustrative.
 * @module components/organisms/radiation-analysis/radiationAnalysisEnergyDom
 */
import { windowTotal } from '#sim/radiationHistogram.js';
import { KIND_STYLES, SHOW_ORDER } from '#sim/radiationHistogramKinds.js';

/** Why a series or a line carries the Illustrative_Marker (Req 45.7). */
export const ILLUSTRATIVE_WHY =
  'Illustrative energies: a nuclide known only from the full tables (ground state to ground state, estimated masses), liquid-drop masses, or capture γ rays split by illustrative draws';
/** Each kind's line pattern in words, by kind code. */
const PATTERN = ['double line', 'dashed line', 'dotted line', 'solid line', 'long-dash line', 'dash-dot line']; // prettier-ignore

/** A kind's line sample: a 20 × 8 SVG in its colour and pattern. @param {import('#sim/radiationHistogramKinds.js').KindStyle} st */
function swatch(st) {
  const line = (/** @type {number} */ y) => `<line x1="0" y1="${y}" x2="20" y2="${y}" stroke="${st.color}" stroke-width="${st.double ? 1.2 : 1.6}" stroke-dasharray="${st.dash.join(' ')}"/>`; // prettier-ignore
  return `<svg width="20" height="8" aria-hidden="true">${st.double ? line(2) + line(6) : line(4)}</svg>`;
}
const kindButton = (/** @type {number} */ k) => {
  const st = KIND_STYLES[k];
  return `<button type="button" class="ra-btn ra-kind" data-ra-kind="${k}" aria-pressed="true" aria-label="Show ${st.name}" title="${st.name}: ${PATTERN[k]}">${swatch(st)}<span>${st.glyph}</span></button>`; // prettier-ignore
};
const axisButton = (/** @type {string} */ key, /** @type {string} */ label) =>
  `<button type="button" class="ra-btn" data-ra-axis="${key}" aria-pressed="${key === 'linear'}" aria-label="${label} count axis">${label}</button>`; // prettier-ignore
/** The mode's content. */
export const ENERGY_MARKUP =
  '<div class="ra-energy"><canvas class="ra-energy-canvas" role="img" data-ra-energy-canvas></canvas>' +
  '<p class="ra-energy-note" data-ra-energy-note role="status"></p>' +
  `<div class="ra-energy-bar"><div class="ra-kinds" role="group" aria-label="Kinds shown">${SHOW_ORDER.map(kindButton).join('')}</div>` +
  `<div class="ra-axis" role="group" aria-label="Count axis">${axisButton('linear', 'Linear')}${axisButton('log', 'Log')}</div></div>` +
  '<ul class="ra-lines" data-ra-lines aria-label="Lines and endpoints"></ul></div>'; // prettier-ignore

/** An Illustrative_Marker tag reading `text`. @param {string} text */
function tag(text) {
  const t = Object.assign(document.createElement('span'), { className: 'illustrative-tag', textContent: text, title: ILLUSTRATIVE_WHY }); // prettier-ignore
  t.setAttribute('role', 'note');
  t.setAttribute('aria-label', `illustrative: ${ILLUSTRATIVE_WHY}`);
  return t;
}

/** "α 11, e⁻ 20, γ 6": the kinds with births in the window. @param {import('#sim/radiationHistogram.js').Histogram} h */
export const kindCounts = (h) =>
  SHOW_ORDER.filter((k) => h.totals[k] > 0).map((k) => `${KIND_STYLES[k].glyph} ${h.totals[k]}`);

/**
 * Fill the note. @param {HTMLElement} note
 * @param {import('#sim/radiationHistogram.js').Histogram} h @param {{ shown: boolean[], illus: boolean[] }} v
 */
export function paintNote(note, h, v) {
  const sum = (/** @type {Int32Array} */ a) => a.reduce((x, n) => x + n, 0);
  const total = windowTotal(h);
  const parts = [total ? `${total} births in the window (${kindCounts(h).join(', ')})` : 'No particle births in this window yet']; // prettier-ignore
  if (sum(h.under)) parts.push(`${sum(h.under)} below 1 meV`);
  if (sum(h.over)) parts.push(`${sum(h.over)} from 100 MeV up`);
  if (h.shortened) parts.push('the window holds only the newest 65 536 births');
  note.replaceChildren(`${parts.join('; ')}.`);
  for (const k of SHOW_ORDER) if (v.illus[k] && v.shown[k]) note.append(' ', tag(`${KIND_STYLES[k].glyph} illustrative`)); // prettier-ignore
}

/**
 * Fill the list of the shown lines and endpoint ticks.
 * @param {HTMLElement} list @param {{ shown: boolean[], lines: any[], ticks: any[] }} v
 */
export function paintList(list, v) {
  const items = [...v.lines.map((l) => ({ ...l, n: ` · ${l.count}` })), ...v.ticks.map((t) => ({ ...t, n: '' }))]; // prettier-ignore
  const shown = items.filter((l) => v.shown[l.kind]).sort((a, b) => a.keV - b.keV);
  list.replaceChildren(
    ...shown.map((l) => {
      const li = Object.assign(document.createElement('li'), { textContent: `${l.text}${l.n}` });
      li.style.setProperty('--ra-c', KIND_STYLES[l.kind].color);
      if (!l.n) li.dataset.raTick = '';
      if (l.illustrative) li.append(' ', tag('illustrative'));
      return li;
    }),
  );
}
