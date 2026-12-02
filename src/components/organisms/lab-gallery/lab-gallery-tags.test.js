/**
 * Lab_Gallery tag filter row (Req 14.3, 17.1): one row of 44 px chips that
 * scrolls sideways, with a fade on each edge that hides more chips
 * (`data-more`), so every tag is reachable and the row visibly continues.
 */
import { expect } from '@open-wc/testing';
import './lab-gallery.js';
import { overflowEdges } from './labGalleryTagFade.js';

const CSS = ['lab-gallery', 'lab-gallery-body', 'lab-gallery-tags'];
const frame = () => new Promise((r) => requestAnimationFrame(() => r(undefined)));
const settle = async () => (await frame(), frame());

describe('lab-gallery tag row', () => {
  let root, el, row;

  before(async () => {
    const load = (f) =>
      new Promise((ok, fail) => {
        const link = Object.assign(document.createElement('link'), {
          rel: 'stylesheet',
          onload: ok,
          onerror: fail,
        });
        link.href = `/src/components/organisms/lab-gallery/${f}.css`;
        document.head.append(link);
      });
    await Promise.all(CSS.map(load));
  });
  beforeEach(async () => {
    root = document.createElement('main');
    root.style.cssText = 'position: relative; width: 768px; height: 900px';
    root.innerHTML = '<lab-gallery></lab-gallery>';
    document.body.append(root);
    el = root.querySelector('lab-gallery');
    el.open = true;
    await settle();
    row = el.querySelector('.lab-tags');
  });
  afterEach(() => root.remove());

  /** Scroll the row to `left` and wait for its scroll event. */
  const scrollTo = async (left) => {
    row.scrollLeft = left;
    await new Promise((r) => row.addEventListener('scroll', r, { once: true }));
    await frame();
  };

  it('names the edges of a scroller that hide content', () => {
    expect(overflowEdges({ scrollLeft: 0, clientWidth: 700, scrollWidth: 700 })).to.equal('');
    expect(overflowEdges({ scrollLeft: 0, clientWidth: 700, scrollWidth: 3000 })).to.equal('end');
    expect(overflowEdges({ scrollLeft: 900, clientWidth: 700, scrollWidth: 3000 })).to.equal(
      'start end',
    );
    expect(overflowEdges({ scrollLeft: 2300, clientWidth: 700, scrollWidth: 3000 })).to.equal(
      'start',
    );
    expect(
      overflowEdges({ scrollLeft: 2299.5, clientWidth: 700, scrollWidth: 3000 }),
      'sub-pixel end',
    ).to.equal('start');
  });

  it('keeps the chips on one row of 44 px targets that overflows sideways', () => {
    const chips = [...row.querySelectorAll('.lab-tag')];
    expect(chips.length).to.be.greaterThan(20);
    expect(new Set(chips.map((c) => c.offsetTop)).size, 'one row').to.equal(1);
    for (const c of chips)
      expect(Math.min(c.offsetWidth, c.offsetHeight), c.dataset.tag).to.be.at.least(44);
    expect(getComputedStyle(row).overflowX).to.equal('auto');
    expect(row.scrollWidth).to.be.greaterThan(row.clientWidth);
  });

  it('fades the edges that hide chips as the row scrolls, and reaches the last chip', async () => {
    const mask = () => getComputedStyle(row).maskImage;
    expect(row.dataset.more).to.equal('end');
    expect(mask()).to.contain('linear-gradient');
    const atStart = mask();
    await scrollTo(row.scrollWidth / 2);
    expect(row.dataset.more).to.equal('start end');
    await scrollTo(row.scrollWidth);
    expect(row.dataset.more).to.equal('start');
    expect(mask()).to.not.equal(atStart);
    const last = row.querySelector('.lab-tag:last-child').getBoundingClientRect();
    expect(last.right, 'last chip in view').to.be.at.most(row.getBoundingClientRect().right + 0.5);
  });

  it('shows no fade when every chip fits', async () => {
    root.style.width = '6000px';
    window.dispatchEvent(new Event('resize'));
    await frame();
    expect(row.scrollWidth).to.be.at.most(row.clientWidth);
    expect(row.dataset.more).to.equal('');
  });
});
