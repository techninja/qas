/**
 * Lab_Gallery card and category-group templates (split from
 * labGalleryTemplate.js). A card shows the category `app-icon`, the
 * Layman_Title, the formula, the technical name, ΔH as a value, a bar and
 * "releases/absorbs heat", the description, tags and the ignition kind.
 * Its Stage button covers the card; Trigger (when the entry has one) also
 * arms the scene's ignition.
 * @module components/organisms/lab-gallery/labGalleryCards
 */
import { html } from 'hybrids';
import { cardView } from '#sim/labGallery.js';

/** @typedef {Record<'stage'|'trigger'|'tag'|'clear'|'close'|'key'|'validation'|'tagScroll', Function>} Handlers */

/** Decorative Icon_Set glyph. @param {string} name @param {'sm'|'md'|'lg'} [size] */
export const icon = (name, size = 'md') =>
  html`<app-icon name="${name}" size="${size}" aria-hidden="true"></app-icon>`;

/** Ignition badge: Icon_Set name and label, by the entry's `spark`/`thermal` tag. */
const IGNITION = { spark: ['spark', 'Spark'], thermal: ['hot', 'Heat'] };

/** @param {ReturnType<typeof cardView>} v @param {Handlers} h */
const triggerButton = (v, h) =>
  html`<button
    type="button"
    class="lab-card-trigger"
    data-lab-trigger="${v.id}"
    aria-label="Load and trigger ${v.title}"
    onclick="${h.trigger}"
  >
    ${icon('spark', 'sm')}<span>Trigger</span>
  </button>`;

/** The card's Illustrative_Marker line (task 3.33). @param {{ text: string, why: string }} m */
const marker = (m) =>
  html`<p class="lab-card-marker">
    <span class="illustrative-tag" role="note" title="${m.why}" aria-label="Illustrative: ${m.why}"
      >illustrative</span
    >
    ${m.text}
  </p>`;

/** One experiment card. @param {any} e @param {Handlers} h */
function card(e, h) {
  const v = cardView(e);
  const ign = IGNITION[v.ignition];
  const dhId = `lab-dh-${v.id}`;
  const descId = `lab-desc-${v.id}`;
  return html`
    <li class="lab-card" data-id="${v.id}">
      <button
        type="button"
        class="lab-card-stage"
        data-lab-key="${v.id}"
        aria-describedby="${dhId} ${descId}"
        onclick="${h.stage}"
      >
        <span class="lab-card-icon">${icon(v.icon, 'lg')}</span>
        <span class="lab-card-text">
          <span class="lab-card-title">${v.title}</span>
          <span class="lab-card-formula">${v.formula}</span>
          ${v.name ? html`<span class="lab-card-name">${v.name}</span>` : ''}
        </span>
      </button>
      <span class="lab-card-dh" id="${dhId}" data-kind="${v.dH.kind}">
        <span class="lab-dh-value">ΔH ${v.dH.text} kJ/mol</span>
        <span class="lab-dh-track" aria-hidden="true">
          <span class="lab-dh-bar" style="${{ width: `${Math.round(v.dH.bar * 100)}%` }}"></span>
        </span>
        <span class="lab-dh-hint">${v.dH.hint}</span>
      </span>
      <p class="lab-card-desc" id="${descId}">${v.desc}</p>
      ${v.marker ? marker(v.marker) : ''}
      <div class="lab-card-foot">
        <span class="lab-card-tags"
          >${v.tags.map((t) => html`<span class="lab-chip">${t}</span>`)}</span
        >
        ${
          ign
            ? html`<span class="lab-ignition" data-ignition="${v.ignition}"
                >${icon(ign[0], 'sm')}${ign[1]}</span
              >`
            : ''
        }
        ${v.trigger ? triggerButton(v, h) : ''}
      </div>
    </li>
  `.key(v.id);
}

/**
 * One category group: a sticky heading with the category icon and count,
 * then its cards.
 * @param {ReturnType<typeof import('#sim/labGallery.js').groupEntries>[number]} g
 * @param {Handlers} h
 */
export function group(g, h) {
  const id = `lab-group-${g.slug}`;
  return html`
    <section class="lab-group" data-category="${g.category}" aria-labelledby="${id}">
      <h3 class="lab-group-title" id="${id}">
        ${icon(g.icon)}<span>${g.category}</span
        ><span class="lab-group-count">${g.entries.length}</span>
      </h3>
      <ul class="lab-grid">
        ${g.entries.map((e) => card(e, h))}
      </ul>
    </section>
  `.key(g.category);
}
