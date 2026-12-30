/**
 * Lab run browser tests: lab-coach renders steps, hint/show-me/skip fire events,
 * and the coach hides when lab is null.
 * Requirements: 15.1, 15.4, 15.5, 15.7, 15.8 / guided-labs task 3.29.
 */
import { expect } from '@open-wc/testing';
import './lab-coach.js';

const frame = () => new Promise((r) => requestAnimationFrame(() => r(undefined)));

const LAB = {
  id: 'make-water',
  goal: 'Make water',
  steps: [
    {
      id: 'push',
      title: 'Push atoms',
      instruction: 'Drag O toward H₂.',
      hints: ['Try the hand tool.'],
    },
    { id: 'spark', title: 'Add a spark', instruction: 'Press Spark.', hints: [] },
    { id: 'water', title: 'Watch water form', instruction: 'Wait for H₂O.', hints: [] },
  ],
};

describe('lab-coach', () => {
  let root, el;

  beforeEach(async () => {
    root = document.createElement('div');
    document.body.append(root);
    root.innerHTML = '<lab-coach></lab-coach>';
    el = root.querySelector('lab-coach');
    await frame();
  });
  afterEach(() => root.remove());

  it('hides when lab is null', async () => {
    el.lab = null;
    await frame();
    expect(el.querySelector('[hidden]') ?? el.querySelector('div[hidden]')).to.exist;
  });

  it('shows step title and instruction', async () => {
    el.lab = LAB;
    el.step = 0;
    el.done = [];
    await frame();
    expect(el.textContent).to.include('Push atoms');
    expect(el.textContent).to.include('Drag O toward H₂.');
  });

  it('shows step count', async () => {
    el.lab = LAB;
    el.step = 1;
    el.done = ['push'];
    await frame();
    expect(el.textContent).to.include('Step 2 of 3');
  });

  it('fires lab-coach:hint on Hint click', async () => {
    el.lab = LAB;
    el.step = 0;
    el.done = [];
    await frame();
    let fired = false;
    document.addEventListener(
      'lab-coach:hint',
      () => {
        fired = true;
      },
      { once: true },
    );
    el.querySelector('.coach-hint-btn')?.click();
    expect(fired).to.be.true;
  });

  it('fires lab-coach:show-me on Show me click', async () => {
    el.lab = LAB;
    el.step = 0;
    el.done = [];
    await frame();
    let fired = false;
    document.addEventListener(
      'lab-coach:show-me',
      () => {
        fired = true;
      },
      { once: true },
    );
    el.querySelector('.coach-show-me')?.click();
    expect(fired).to.be.true;
  });

  it('fires lab-coach:skip on Skip click', async () => {
    el.lab = LAB;
    el.step = 0;
    el.done = [];
    await frame();
    let fired = false;
    document.addEventListener(
      'lab-coach:skip',
      () => {
        fired = true;
      },
      { once: true },
    );
    el.querySelector('.coach-skip')?.click();
    expect(fired).to.be.true;
  });

  it('collapses and expands', async () => {
    el.lab = LAB;
    el.step = 0;
    el.done = [];
    await frame();
    el.querySelector('.coach-collapse')?.click();
    await frame();
    expect(el.querySelector('.coach--collapsed')).to.exist;
    el.querySelector('.coach-summary')?.click();
    await frame();
    expect(el.querySelector('.coach--collapsed')).to.not.exist;
  });

  it('marks done dots', async () => {
    el.lab = LAB;
    el.step = 1;
    el.done = ['push'];
    await frame();
    await frame();
    expect(el.querySelector('.coach-dot--done')).to.exist;
    expect(el.querySelector('.coach-dot--current')).to.exist;
  });
});
