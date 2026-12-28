/**
 * Property 1: Chip face states the entry and its progress.
 *
 * For any CurrentEntry, the chip face's visible text and accessible name
 * contain the entry's title; a running lab adds "Step k of n"; a Free_Scene
 * with a verdict adds the verdict word; an edited entry adds the Edited_Marker.
 *
 * Feature: guided-labs, Property 1: Chip face states the entry and its progress
 * @module sim/experimentChipFace.test
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { chipFace } from '#sim/experimentChipFace.js';

// ── Arbitraries ───────────────────────────────────────────────────────────────

const kindArb = fc.constantFrom('scene', 'lab', 'empty', 'none');
const verdictArb = fc.constantFrom('NONE', 'PARTIAL', 'COMPLETE', null);

const labArb = fc.record({
  id: fc.string({ minLength: 1, maxLength: 12 }),
  step: fc.integer({ min: 1, max: 12 }),
  steps: fc.integer({ min: 1, max: 12 }),
  done: fc.integer({ min: 0, max: 12 }),
});

const entryArb = fc.record({
  id: fc.string({ minLength: 1, maxLength: 24 }),
  kind: kindArb,
  title: fc.string({ minLength: 0, maxLength: 60 }),
  name: fc.string({ minLength: 0, maxLength: 60 }),
  icon: fc.string({ minLength: 0, maxLength: 4 }),
  loading: fc.boolean(),
  edited: fc.boolean(),
  epoch: fc.integer({ min: -1, max: 100 }),
  verdict: verdictArb,
  badge: fc.string({ minLength: 0, maxLength: 30 }),
  lab: fc.option(labArb, { nil: null }),
});

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('experimentChipFace — Property 1: Chip face states the entry and its progress', () => {
  it('loading state shows "Loading" in label', () => {
    const face = chipFace({
      id: 'x',
      kind: 'scene',
      title: 'Test',
      name: '',
      icon: '',
      loading: true,
      edited: false,
      epoch: -1,
      verdict: null,
      badge: '',
      lab: null,
    });
    assert.ok(face.loading);
    assert.ok(face.label.includes('Loading'));
  });

  it('empty kind shows "Empty field"', () => {
    const face = chipFace({
      id: '',
      kind: 'empty',
      title: '',
      name: '',
      icon: '',
      loading: false,
      edited: false,
      epoch: 0,
      verdict: null,
      badge: '',
      lab: null,
    });
    assert.equal(face.label, 'Empty field');
  });

  it('lab running shows step progress', () => {
    const face = chipFace({
      id: 'x',
      kind: 'lab',
      title: 'Make water',
      name: '',
      icon: '',
      loading: false,
      edited: false,
      epoch: 1,
      verdict: null,
      badge: '',
      lab: { id: 'x', step: 2, steps: 3, done: 1 },
    });
    assert.ok(face.label.includes('Step 2 of 3'));
    assert.equal(face.ringDone, 1);
    assert.equal(face.ringTotal, 3);
  });

  it('edited entry adds "edited" suffix', () => {
    const face = chipFace({
      id: 'x',
      kind: 'scene',
      title: 'Test',
      name: '',
      icon: '',
      loading: false,
      edited: true,
      epoch: 1,
      verdict: null,
      badge: '',
      lab: null,
    });
    assert.ok(face.label.includes('edited'));
    assert.ok(face.accessibleName.includes('edited'));
  });

  it('COMPLETE verdict shows green dot', () => {
    const face = chipFace({
      id: 'x',
      kind: 'scene',
      title: 'Test',
      name: '',
      icon: '',
      loading: false,
      edited: false,
      epoch: 1,
      verdict: 'COMPLETE',
      badge: '',
      lab: null,
    });
    assert.equal(face.dot, 'green');
    assert.ok(face.label.includes('Complete'));
  });

  it('property: label always contains the title for non-empty, non-none, non-loading entries', () => {
    fc.assert(
      fc.property(entryArb, (entry) => {
        if (entry.loading || entry.kind === 'empty' || entry.kind === 'none') return true;
        const title = entry.title || entry.name || entry.id;
        if (!title) return true;
        const face = chipFace(entry);
        return face.label.includes(title) && face.accessibleName.includes(title);
      }),
      { numRuns: 100 },
    );
  });

  it('property: lab step range is valid when lab is present', () => {
    fc.assert(
      fc.property(entryArb, (entry) => {
        if (entry.loading || !entry.lab) return true;
        const face = chipFace({ ...entry, kind: 'lab' });
        return face.ringTotal === entry.lab.steps && face.ringDone === entry.lab.done;
      }),
      { numRuns: 100 },
    );
  });
});
