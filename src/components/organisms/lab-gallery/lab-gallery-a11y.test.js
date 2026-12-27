/**
 * Lab_Gallery dialog behaviour (Req 14.4, 17): opens from the Lab button as
 * a modal dialog and takes focus, closes on Escape and the close button with
 * focus back on the opener, keeps Tab inside, moves between cards with the
 * arrow keys, gives every control a 44 px target and an accessible name,
 * and drops its motion under prefers-reduced-motion. Loads the component
 * CSS, since target size and motion are styling.
 */
import { expect } from '@open-wc/testing';
import { emulateMedia, sendKeys } from '@web/test-runner-commands';
import { LAB_OPENER, bindLabGallery } from '#sim/labGalleryBind.js';
import { focusables } from './labGalleryKeys.js';

const CSS = ['lab-gallery', 'lab-gallery-body', 'lab-gallery-tags', 'lab-gallery-cards'];
/** The toolbar Lab button's attribute (`LAB_OPENER`). */
const LAB_ATTR = 'data-toolbar-item="lab"';
const frame = () => new Promise((r) => requestAnimationFrame(() => r(undefined)));

describe('lab-gallery dialog', () => {
  let root, el, opener;
  const open = async () => (opener.click(), await frame());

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
    root.style.cssText = 'position: relative; width: 1024px; height: 700px';
    root.innerHTML = `<button ${LAB_ATTR} type="button">Lab</button><lab-gallery id="labGallery"></lab-gallery>`;
    document.body.append(root);
    [el, opener] = [root.querySelector('lab-gallery'), root.querySelector(LAB_OPENER)];
    expect(bindLabGallery()).to.equal(true);
    await frame();
  });
  afterEach(() => root.remove());

  it('opens from the Lab button as a modal dialog and takes focus', async () => {
    const dialog = el.querySelector('[role="dialog"]');
    expect(dialog.hidden).to.equal(true);
    expect(opener.getAttribute('aria-haspopup')).to.equal('dialog');
    expect(opener.getAttribute('aria-controls')).to.equal('labGallery');
    expect(opener.getAttribute('aria-expanded')).to.equal('false');
    await open();
    expect([dialog.hidden, el.hasAttribute('open')]).to.deep.equal([false, true]);
    expect(dialog.getAttribute('aria-modal')).to.equal('true');
    expect(opener.getAttribute('aria-expanded')).to.equal('true');
    expect(dialog.contains(document.activeElement)).to.equal(true);
  });

  it('closes on Escape and on the close button, returning focus to the Lab button', async () => {
    await open();
    await sendKeys({ press: 'Escape' });
    await frame();
    expect([el.open, document.activeElement === opener]).to.deep.equal([false, true]);
    expect(opener.getAttribute('aria-expanded')).to.equal('false');
    await open();
    el.querySelector('.lab-close').click();
    await frame();
    expect([el.open, document.activeElement === opener]).to.deep.equal([false, true]);
  });

  it('wraps Tab inside the dialog and moves between cards with the arrow keys', async () => {
    await open();
    const list = focusables(el.querySelector('.lab-gallery'));
    list.at(-1).focus();
    await sendKeys({ press: 'Tab' });
    expect(document.activeElement).to.equal(list[0]);
    await sendKeys({ press: 'Shift+Tab' });
    expect(document.activeElement).to.equal(list.at(-1));
    const stages = [...el.querySelectorAll('.lab-card-stage')];
    stages[0].focus();
    await sendKeys({ press: 'ArrowRight' });
    expect(document.activeElement).to.equal(stages[1]);
    await sendKeys({ press: 'End' });
    expect(document.activeElement).to.equal(stages.at(-1));
    await sendKeys({ press: 'ArrowDown' });
    expect(document.activeElement).to.equal(stages[0]);
  });

  it('gives every control a 44 px target and an accessible name', async () => {
    await open();
    // Layout size (offset*), not the rect: the open animation scales the dialog.
    for (const c of el.querySelectorAll('button, .lab-search, .lab-toggle')) {
      expect(Math.min(c.offsetWidth, c.offsetHeight), c.className).to.be.at.least(44);
    }
    for (const b of el.querySelectorAll('button')) {
      expect((b.getAttribute('aria-label') || b.textContent).trim(), b.className).to.not.equal('');
    }
    expect(el.querySelector('.lab-search-input').getAttribute('aria-label')).to.equal(
      'Search experiments',
    );
  });

  it('drops the open animation under prefers-reduced-motion', async () => {
    await open();
    const anim = () => getComputedStyle(el.querySelector('.lab-gallery')).animationName;
    expect(anim()).to.equal('lab-gallery-in');
    await emulateMedia({ reducedMotion: 'reduce' });
    expect(anim()).to.equal('none');
    await emulateMedia({ reducedMotion: 'no-preference' });
  });
});
