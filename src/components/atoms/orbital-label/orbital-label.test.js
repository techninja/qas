/**
 * Browser tests for <orbital-label> (canvas-first-ui task 15.1, Req 21.5):
 * the corner tag says the clouds are illustrative and gives the reason as
 * its accessible name.
 */
import { expect } from '@open-wc/testing';
import { LABEL_DETAIL, LABEL_TEXT } from './orbital-label.js';

const frame = () => new Promise((r) => requestAnimationFrame(() => r(undefined)));

describe('orbital-label', () => {
  /** @type {HTMLElement | null} */
  let el = null;
  afterEach(() => el?.remove());

  it('shows the illustrative label with its reason as the accessible name', async () => {
    el = document.createElement('orbital-label');
    document.body.append(el);
    await frame();
    const tag = /** @type {HTMLElement} */ (el.querySelector('.orbital-label'));
    expect(tag.textContent?.trim()).to.equal(LABEL_TEXT);
    expect(tag.textContent).to.match(/illustrative/i);
    expect(tag.getAttribute('role')).to.equal('note');
    expect(tag.getAttribute('aria-label')).to.contain(LABEL_DETAIL);
    expect(LABEL_DETAIL)
      .to.match(/classical/)
      .and.to.match(/no electrons/);
  });
});
