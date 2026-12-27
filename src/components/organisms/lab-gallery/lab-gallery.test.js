/**
 * Lab_Gallery content (Req 14.1, 14.2, 14.3, 14.5): category grouping, the
 * Layman_Title plus formula on each card, the search and tag filters, the
 * validation toggle, and every Experiment_Catalog id listed. Wasm-free; the
 * dialog behaviour is in lab-gallery-a11y.test.js and loading a scene by id
 * in lab-gallery-load.test.js.
 */
import { expect } from '@open-wc/testing';
import {
  EXPERIMENT_CATALOG,
  LAB_CATEGORIES,
  VALIDATION_CATEGORY,
  getExperiment,
} from '#data/experimentCatalog.js';
import { categorySlug, fold } from '#sim/labGallery.js';
import './lab-gallery.js';

const frame = () => new Promise((r) => requestAnimationFrame(() => r(undefined)));
const cardIds = (el) => [...el.querySelectorAll('.lab-card')].map((c) => c.dataset.id);
const groupNames = (el) => [...el.querySelectorAll('.lab-group')].map((g) => g.dataset.category);
const plainIds = EXPERIMENT_CATALOG.filter((e) => e.category !== VALIDATION_CATEGORY).map(
  (e) => e.id,
);
const sorted = (a) => [...a].sort();

describe('lab-gallery', () => {
  let el;
  const search = async (q) => {
    const input = el.querySelector('.lab-search-input');
    input.value = q;
    input.dispatchEvent(new Event('input'));
    await frame();
  };

  beforeEach(async () => {
    el = document.createElement('lab-gallery');
    el.open = true;
    document.body.append(el);
    await frame();
  });
  afterEach(() => el.remove());

  it('groups cards by category in LAB_CATEGORIES order with category icons', () => {
    const used = new Set(plainIds.map((id) => getExperiment(id).category));
    expect(groupNames(el)).to.deep.equal(LAB_CATEGORIES.filter((c) => used.has(c)));
    for (const g of el.querySelectorAll('.lab-group')) {
      const slug = categorySlug(g.dataset.category);
      expect(g.querySelector('h3 app-icon').name).to.equal(`category-${slug}`);
      for (const c of g.querySelectorAll('.lab-card')) {
        expect(getExperiment(c.dataset.id).category).to.equal(g.dataset.category);
      }
    }
  });

  it('shows the Layman_Title, formula, technical name, ΔH and Stage/Trigger on each card', () => {
    for (const card of el.querySelectorAll('.lab-card')) {
      const e = getExperiment(card.dataset.id);
      const text = (sel) => card.querySelector(sel).textContent.trim();
      expect(text('.lab-card-title'), e.id).to.equal(e.layman);
      expect(text('.lab-card-formula'), e.id).to.equal(e.equation);
      expect(text('.lab-card-name'), e.id).to.equal(e.name);
      expect(text('.lab-dh-value'), e.id).to.equal(`ΔH ${e.dH} kJ/mol`);
      expect(card.querySelector('.lab-card-icon app-icon'), e.id).to.exist;
      expect(card.querySelector(`.lab-card-stage[data-lab-key="${e.id}"]`), e.id).to.exist;
      const trigger = card.querySelector(`.lab-card-trigger[data-lab-trigger="${e.id}"]`);
      expect(!!trigger, e.id).to.equal(e.trigger === true);
      // An Illustrative_Marker line where the entry states one (task 3.33).
      const tag = card.querySelector('.lab-card-marker .illustrative-tag[role="note"]');
      expect(!!tag, e.id).to.equal(!!e.marker);
      if (tag) {
        const line = text('.lab-card-marker').replace(/\s+/g, ' ');
        expect([line, tag.getAttribute('title')], e.id).to.deep.equal([
          `illustrative ${e.marker.text}`,
          e.marker.why,
        ]);
      }
    }
  });

  it('lists every catalog id once validation scenes are shown', async () => {
    expect(sorted(cardIds(el))).to.deep.equal(sorted(plainIds));
    expect(el.querySelector('.lab-tag[data-tag="validation"]')).to.equal(null);
    el.querySelector('.lab-validation-toggle').click();
    await frame();
    expect(el.showValidation).to.equal(true);
    expect(sorted(cardIds(el))).to.deep.equal(sorted(EXPERIMENT_CATALOG.map((e) => e.id)));
    expect(groupNames(el).at(-1)).to.equal(VALIDATION_CATEGORY);
    expect(el.querySelector('.lab-tag[data-tag="validation"]')).to.exist;
  });

  it('filters by search text over name, formula and tags, and clears the filter', async () => {
    await search('h2o');
    expect(cardIds(el)).to.include('knallgas');
    for (const c of el.querySelectorAll('.lab-card')) expect(fold(c.textContent)).to.contain('h2o');
    await search('Oxyhydrogen');
    expect(cardIds(el)).to.deep.equal(['knallgas']);
    await search('no-such-experiment');
    expect([cardIds(el).length, !!el.querySelector('.lab-empty')]).to.deep.equal([0, true]);
    el.querySelector('.lab-clear').click();
    await frame();
    expect([el.query, cardIds(el).length]).to.deep.equal(['', plainIds.length]);
  });

  it('filters by tag and clears it on a second press', async () => {
    const chip = () => el.querySelector('.lab-tag[data-tag="combustion"]');
    chip().click();
    await frame();
    expect(chip().getAttribute('aria-pressed')).to.equal('true');
    const ids = cardIds(el);
    expect(ids.length).to.be.greaterThan(1);
    for (const id of ids) expect(getExperiment(id).tags).to.include('combustion');
    chip().click();
    await frame();
    expect(chip().getAttribute('aria-pressed')).to.equal('false');
    expect(cardIds(el).length).to.equal(plainIds.length);
  });

  it('drops a validation-only tag filter when validation scenes are hidden again', async () => {
    el.querySelector('.lab-validation-toggle').click();
    await frame();
    el.querySelector('.lab-tag[data-tag="validation"]').click();
    await frame();
    expect(cardIds(el).every((id) => getExperiment(id).category === VALIDATION_CATEGORY)).to.equal(
      true,
    );
    el.querySelector('.lab-validation-toggle').click();
    await frame();
    expect([el.filterTag, sorted(cardIds(el))]).to.deep.equal(['', sorted(plainIds)]);
  });
});
