/**
 * Welcome_Back_Card browser tests: shows on return visit, fires continue/pick/free,
 * and hides when hidden or labId is empty.
 * Requirements: 20.5, 20.6 / guided-labs task 3.29.
 */
import { expect } from '@open-wc/testing';
import './welcome-back.js';

const frame = () => new Promise((r) => requestAnimationFrame(() => r(undefined)));

describe('welcome-back', () => {
  let root, el;

  beforeEach(async () => {
    root = document.createElement('div');
    document.body.append(root);
    root.innerHTML = '<welcome-back></welcome-back>';
    el = root.querySelector('welcome-back');
    await frame();
  });
  afterEach(() => root.remove());

  it('hides when hidden is true', async () => {
    el.labId = 'make-water';
    el.labTitle = 'Make water';
    el.hidden = true;
    await frame();
    expect(el.querySelector('[hidden]') ?? el.querySelector('div[hidden]')).to.exist;
  });

  it('hides when labId is empty', async () => {
    el.labId = '';
    el.hidden = false;
    await frame();
    expect(el.querySelector('[hidden]') ?? el.querySelector('div[hidden]')).to.exist;
  });

  it('shows lab title when visible', async () => {
    el.labId = 'make-water';
    el.labTitle = 'Make water';
    el.hidden = false;
    await frame();
    expect(el.textContent).to.include('Make water');
  });

  it('fires welcome-back:continue with id on Continue click', async () => {
    el.labId = 'make-water';
    el.labTitle = 'Make water';
    el.hidden = false;
    await frame();
    let detail = null;
    document.addEventListener(
      'welcome-back:continue',
      (e) => {
        detail = e.detail;
      },
      { once: true },
    );
    el.querySelector('.welcome-continue')?.click();
    expect(detail?.id).to.equal('make-water');
  });

  it('fires welcome-back:pick on Pick a lab click', async () => {
    el.labId = 'make-water';
    el.labTitle = 'Make water';
    el.hidden = false;
    await frame();
    let fired = false;
    document.addEventListener(
      'welcome-back:pick',
      () => {
        fired = true;
      },
      { once: true },
    );
    const btn = [...el.querySelectorAll('button')].find((b) =>
      b.textContent.includes('Pick a lab'),
    );
    btn?.click();
    expect(fired).to.be.true;
  });

  it('fires welcome-back:free on Free play click', async () => {
    el.labId = 'make-water';
    el.labTitle = 'Make water';
    el.hidden = false;
    await frame();
    let fired = false;
    document.addEventListener(
      'welcome-back:free',
      () => {
        fired = true;
      },
      { once: true },
    );
    const btn = [...el.querySelectorAll('button')].find((b) => b.textContent.includes('Free play'));
    btn?.click();
    expect(fired).to.be.true;
  });
});
