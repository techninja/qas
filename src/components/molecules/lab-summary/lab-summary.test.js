/**
 * Lab_Summary card browser tests: shows what/why/equation, Next lab, Replay,
 * Keep playing, Pick another, and fires the right events.
 * Requirements: 18.5, 18.6 / guided-labs task 3.29.
 */
import { expect } from '@open-wc/testing';
import './lab-summary.js';

const frame = () => new Promise((r) => requestAnimationFrame(() => r(undefined)));

const LAB = {
  id: 'make-water',
  goal: 'Make water',
  summary: {
    what: 'Hydrogen and oxygen combined.',
    why: 'Covalent bonds formed.',
    equation: '2H₂ + O₂ → 2H₂O',
    dH: -484,
  },
};

describe('lab-summary', () => {
  let root, el;

  beforeEach(async () => {
    root = document.createElement('div');
    document.body.append(root);
    root.innerHTML = '<lab-summary></lab-summary>';
    el = root.querySelector('lab-summary');
    await frame();
  });
  afterEach(() => root.remove());

  it('hides when lab is null', async () => {
    el.lab = null;
    await frame();
    expect(el.querySelector('[hidden]') ?? el.querySelector('div[hidden]')).to.exist;
  });

  it('shows what and why', async () => {
    el.lab = LAB;
    await frame();
    expect(el.textContent).to.include('Hydrogen and oxygen combined.');
    expect(el.textContent).to.include('Covalent bonds formed.');
  });

  it('shows equation and ΔH', async () => {
    el.lab = LAB;
    await frame();
    expect(el.textContent).to.include('2H₂ + O₂ → 2H₂O');
    expect(el.textContent).to.include('-484');
  });

  it('shows time taken', async () => {
    el.lab = LAB;
    el.timeTakenMs = 75000;
    await frame();
    expect(el.textContent).to.include('1 min');
  });

  it('shows Next lab when nextLab is set', async () => {
    el.lab = LAB;
    el.nextLab = { title: 'Build a water molecule' };
    await frame();
    expect(el.textContent).to.include('Build a water molecule');
  });

  it('fires lab-summary:next on Next click', async () => {
    el.lab = LAB;
    el.nextLab = { title: 'Build a water molecule' };
    await frame();
    let detail = null;
    document.addEventListener(
      'lab-summary:next',
      (e) => {
        detail = e.detail;
      },
      { once: true },
    );
    el.querySelector('.summary-next')?.click();
    expect(detail).to.exist;
  });

  it('fires lab-summary:replay on Replay click', async () => {
    el.lab = LAB;
    await frame();
    let fired = false;
    document.addEventListener(
      'lab-summary:replay',
      () => {
        fired = true;
      },
      { once: true },
    );
    const btn = [...el.querySelectorAll('button')].find((b) => b.textContent.includes('Replay'));
    btn?.click();
    expect(fired).to.be.true;
  });

  it('fires lab-summary:keep on Keep playing click', async () => {
    el.lab = LAB;
    await frame();
    let fired = false;
    document.addEventListener(
      'lab-summary:keep',
      () => {
        fired = true;
      },
      { once: true },
    );
    const btn = [...el.querySelectorAll('button')].find((b) =>
      b.textContent.includes('Keep playing'),
    );
    btn?.click();
    expect(fired).to.be.true;
  });

  it('fires lab-summary:pick on Pick another click', async () => {
    el.lab = LAB;
    await frame();
    let fired = false;
    document.addEventListener(
      'lab-summary:pick',
      () => {
        fired = true;
      },
      { once: true },
    );
    const btn = [...el.querySelectorAll('button')].find((b) =>
      b.textContent.includes('Pick another'),
    );
    btn?.click();
    expect(fired).to.be.true;
  });

  it('shows bonus row when lab has bonus', async () => {
    el.lab = { ...LAB, bonus: { title: 'Make mercury-198' } };
    el.bonusDone = false;
    await frame();
    expect(el.textContent).to.include('Make mercury-198');
    expect(el.querySelector('.summary-bonus')).to.exist;
  });

  it('marks bonus done', async () => {
    el.lab = { ...LAB, bonus: { title: 'Make mercury-198' } };
    el.bonusDone = true;
    await frame();
    expect(el.querySelector('.summary-bonus--done')).to.exist;
  });
});
