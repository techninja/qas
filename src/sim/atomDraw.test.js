/**
 * Drawing a transmuted atom by its composition Z (subatomic-expansion task
 * 1.14): with the composition naming the page symbol's element (every
 * layer-off scene) every helper returns what the renderer used before, the
 * same `ELEMENTS` record and label, and `drawAtom` makes the same canvas
 * calls; once a Composition_API op changed Z the canvas draws, labels and
 * names the new element, from a display-only record for He–Ne or the
 * Element_Display_Record past them (task 11.7), while the Element_Palette
 * keeps its 16 elements. The splat element follows Z too.
 * **Validates: Requirements 5.3, 5.5, 4.2, 28.3**
 */
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import SimState from '#store/SimState.js';
import { ELEMENTS } from '#data/elements.js';
import { DISPLAY_ELEMENTS } from '#data/elementsDisplay.js';
import { classifyCluster } from '#data/moleculeClassifier.js';
import { EL_SYMBOLS } from '#sim/elementTable.js';
import { drawAtom } from '#sim/rendererAtoms.js';
import { setSplatClouds } from '#sim/splat/splatChoice.js';
import { splatElementOfZ } from '#sim/splat/splatElements.js';
import * as d from '#sim/atomDraw.js';

/** A page atom of `symbol` whose Snapshot composition is (z, n, ne). */
const atom = (symbol, z, n, ne, extra = {}) => ({
  id: 1,
  symbol,
  mass: ELEMENTS[symbol]?.defaultMass ?? 1,
  charge: 0,
  phase: 0,
  comp: { z, n, ne, net: z - ne, flags: 2 },
  ...extra,
});
/** 2D context calls of one `drawAtom`, gradients included. */
function calls(a) {
  const ops = [];
  const grad = { addColorStop: (...x) => ops.push(['stop', ...x]) };
  const ctx = new Proxy({}, {
    get: (t, k) => (k in t ? t[k] : (...x) => (ops.push([k, ...x]), k === 'createRadialGradient' ? grad : undefined)),
    set: (t, k, v) => ((t[k] = v), ops.push(['set', k, v]), true),
  }); // prettier-ignore
  drawAtom(/** @type {any} */ (ctx), /** @type {any} */ (a), 100, 100, 0, 1);
  return ops;
}
afterEach(() => {
  SimState.subatomic = false;
  setSplatClouds(false);
});

test('an atom whose Z is its page element draws exactly as before, layer on or off', () => {
  setSplatClouds(false);
  for (const on of [false, true]) {
    SimState.subatomic = on;
    for (const sym of EL_SYMBOLS) {
      const e = ELEMENTS[sym];
      const a = atom(sym, e.Z, Math.round(e.defaultMass) - e.Z, e.Z, { mass: e.defaultMass });
      assert.equal(d.transmuted(a), false, sym);
      assert.equal(d.drawElement(a), e, `${sym}: the same record object`);
      assert.equal(d.drawSymbol(a), sym);
      if (!on)
        assert.deepEqual(calls(a), calls({ ...a, comp: null }), `${sym}: the same canvas calls`);
      assert.equal(splatElementOfZ(e.Z)?.symbol, sym);
    }
  }
  SimState.subatomic = false;
  const dLoad = atom('H', 1, 1, 1, { mass: 2 });
  assert.equal(d.labelSymbol(dLoad), '²D', 'deuterium at mass 2, as before');
  assert.equal(
    d.labelSymbol(atom('H', 1, 2, 1, { mass: 3 })),
    'H',
    'tritium unlabelled with the layer off',
  );
  assert.equal(d.labelMass(atom('O', 8, 8, 8, { mass: 15.999 })), '15.999');
  assert.equal(d.labelCharge(atom('Na', 11, 12, 10, { charge: 1 })), 1);
  assert.deepEqual(d.labelCharge(atom('O', 8, 8, 8, { charge: -0.66 })), -0.66);
  const water = [atom('O', 8, 8, 8, { charge: -0.66 }), atom('H', 1, 0, 1, { charge: 0.33 })];
  assert.equal(d.asDrawn(water), water, 'nothing to rename: the same array');
});

test('a transmuted atom draws, labels and names its new element', () => {
  setSplatClouds(false);
  SimState.subatomic = true;
  // ²H + p → ³He⁺: the page atom is still 'H'.
  const he = atom('H', 2, 1, 1, { mass: 3.016 });
  assert.equal(d.drawSymbol(he), 'He');
  assert.equal(d.drawElement(he), DISPLAY_ELEMENTS.He);
  assert.deepEqual([d.labelSymbol(he), d.labelMass(he), d.labelCharge(he)], ['He', '3', 1]);
  const ops = calls(he);
  assert.ok(
    ops.some((o) => o[0] === 'fillText' && o[1] === 'He'),
    'the canvas labels it He',
  );
  assert.ok(
    ops.some((o) => o[0] === 'set' && o[1] === 'strokeStyle' && o[2] === DISPLAY_ELEMENTS.He.color),
  );
  assert.ok(
    ops.some((o) => o[0] === 'fillText' && o[1] === '+1'),
    'He⁺',
  );
  // Task 11.10: the cloud draws He too, in the colour the canvas draws it.
  assert.deepEqual(splatElementOfZ(2)?.rgb, [165, 243, 252], 'a splat element: He has a cloud');
  // Na⁺ + p → Mg: an ELEMENTS record.
  assert.equal(d.drawElement(atom('Na', 12, 12, 10, { charge: 1 })), ELEMENTS.Mg);
  // Past the 21 kernel rows: the Element_Display_Record, still marked unsupported (task 11.7).
  const al = d.drawElement(atom('Na', 13, 14, 13));
  assert.deepEqual(
    [al.symbol, al.name, al.Z, al.color, al.radiusPm, al.unsupported],
    ['Al', 'Aluminium', 13, '#bfa6a6', 126, true],
  );
  assert.equal(d.elementOfZ(13), al, 'built once');
  // ¹²⁷I + p → ¹²⁸Xe⁺: Jmol's xenon colour, an Xe label, named Xenon.
  const xe = atom('I', 54, 74, 53, { mass: 127.904 });
  assert.equal(d.drawElement(xe), d.recordOf('Xe'));
  assert.deepEqual([d.labelSymbol(xe), d.recordOf('Xe').name], ['Xe', 'Xenon']);
  assert.ok(calls(xe).some((o) => o[0] === 'set' && o[1] === 'strokeStyle' && o[2] === '#429eb0'));
  assert.equal(classifyCluster(d.asDrawn([xe])).macroName, 'Xenon Ion');
  const og = d.elementOfZ(118);
  assert.deepEqual(
    [og.name, og.color, og.colorNote],
    ['Oganesson', '#94a3b8', 'no standard colour'],
  );
  // With the layer on, hydrogen isotopes come from N and ions from Z − e.
  assert.deepEqual(
    [atom('H', 1, 1, 1), atom('H', 1, 2, 1), atom('H', 1, 0, 0)].map(d.labelSymbol),
    ['²D', '³T', 'H'],
  );
  assert.equal(d.labelCharge(atom('H', 1, 0, 0)), 1, 'H⁺ after −e');
  // The classifier names the drawn atoms.
  const [lone] = d.asDrawn([he]);
  assert.deepEqual(
    [lone.symbol, lone.charge, he.symbol],
    ['He', 1, 'H'],
    'a copy; the page atom is kept',
  );
  assert.equal(classifyCluster([lone]).macroName, 'Helium Ion');
  assert.equal(classifyCluster([{ ...lone, charge: 0 }]).macroName, 'Helium Atom');
});

test('He, Li, Be, B and Ne have display records, and the palette keeps its 16 elements', () => {
  assert.deepEqual(Object.keys(DISPLAY_ELEMENTS), ['He', 'Li', 'Be', 'B', 'Ne']);
  assert.deepEqual(
    Object.keys(ELEMENTS),
    EL_SYMBOLS,
    'not in ELEMENTS: palette and tables unchanged',
  );
  for (const [sym, e] of Object.entries(DISPLAY_ELEMENTS)) {
    assert.equal(d.elementOfZ(e.Z), e, sym);
    assert.equal(d.recordOf(sym), e);
    assert.match(e.color, /^#[0-9a-f]{6}$/);
    assert.equal(e.maxBonds, 0);
    assert.ok(e.covRadius > 0 && e.config.length > 0 && e.isotopes.length > 0, sym);
  }
});
