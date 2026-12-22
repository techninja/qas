/**
 * Tap to select on the sim canvas, end to end (canvas-first-ui task 19.11;
 * Req 5.1–5.3, 5.7–5.9; design §16). The real Wasm kernel loads mol_h2o
 * through the Sim_Worker, `renderSimulation` draws the canvas, and
 * `bindPointerEvents` binds it; Playwright mouse presses tap the water's O
 * under the Slingshot (the desktop default) and the Force_Hand (the tablet
 * default; the router never reads the pointer type, Req 28.7). A scene starts
 * with nothing selected. The first tap selects the molecule with the O
 * marked, the second narrows to the O, a tap on empty space clears it. After
 * each tap the Inspector (the shipped markup) already shows the new
 * Selection, with no frame drawn in between, and the next frame's selection
 * pass (`lastDrawnSelection`) drew the hull and the marked-atom ring, then
 * the single-atom ring, on the O as drawn.
 * **Validates: Requirements 5.7, 5.8, 5.9**
 */
import { expect } from '@open-wc/testing';
import { resetMouse, sendMouse } from '@web/test-runner-commands';
import SimState from '#store/SimState.js';
import { initWasm, stepPhysicsWasm, wasmLoadScene, wasmReady } from '#sim/wasmBridge.js';
import { renderSimulation } from '#sim/renderer.js';
import { lastView } from '#sim/renderPick.js';
import { lastDrawnSelection } from '#sim/rendererSelection.js';
import { bindPointerEvents, pointerTrapTool } from '#pages/sandbox/sandboxFieldPointer.js';

const [W, H] = [800, 560];
const $ = (id) => document.getElementById(id);
const text = (id) => $(id).textContent.trim();
/** The Inspector's molecule scope, name, atom scope and symbol. */
const inspector = () => ['inspMolScope', 'inspMolName', 'inspAtomScope', 'inspSymbol'].map(text);
const selection = () => ({
  ids: [...SimState.selectedMoleculeIds].sort(),
  atom: SimState.selectedAtomId,
});

let host, canvas;

/** Mirror the newest snapshot and draw it, as the page's frame does. */
function draw() {
  stepPhysicsWasm();
  renderSimulation();
}

/** Client point of atom `id` as last drawn; with no id, a point far from every atom. */
function drawnPoint(id) {
  const r = canvas.getBoundingClientRect();
  if (id === undefined) return [r.left + 30, r.bottom - 30];
  const v = lastView().byId.get(id);
  return [r.left + (v._sx * r.width) / canvas.width, r.top + (v._sy * r.height) / canvas.height];
}

/** A Playwright mouse tap at `[x, y]` (client px): a press and a release without moving. */
async function tap([x, y]) {
  expect(document.elementFromPoint(x, y), 'the canvas takes the press').to.equal(canvas);
  await sendMouse({ type: 'move', position: [Math.round(x), Math.round(y)] });
  await sendMouse({ type: 'down' });
  await sendMouse({ type: 'up' });
}

/** The ring the last frame drew, checked against atom `id` as drawn. */
function ringOn(id) {
  const { rings } = lastDrawnSelection();
  expect(rings.map((g) => g.id)).to.deep.equal([id]);
  const v = lastView().byId.get(id);
  const [ring] = rings;
  expect(Math.hypot(ring.x - v._sx, ring.y - v._sy), 'ring on the drawn atom').to.be.below(4);
  expect(Number.isFinite(ring.r) && ring.r > 10, `ring radius ${ring.r}`).to.equal(true);
  return ring.kind;
}

before(async () => {
  await initWasm();
  expect(wasmReady()).to.equal(true);
  host = document.createElement('div');
  host.innerHTML = `<div id="canvasContainer" style="position:fixed;left:0;top:0;width:${W}px;height:${H}px">
    <canvas id="simCanvas" width="${W}" height="${H}" style="display:block;width:${W}px;height:${H}px"></canvas></div>`;
  const html = await (await fetch('/src/index.html')).text();
  const shipped = new DOMParser()
    .parseFromString(html, 'text/html')
    .getElementById('panelInspector');
  const panel = document.importNode(shipped, true);
  panel.style.cssText = `position:fixed;left:${W + 10}px;top:0;display:block;width:300px`;
  host.append(panel);
  document.body.append(host);
  canvas = /** @type {HTMLCanvasElement} */ ($('simCanvas'));
  bindPointerEvents(canvas);
});

after(async () => {
  host.remove();
  localStorage.removeItem('ui.tool');
  await resetMouse();
});

describe('tap to select on the sim canvas', () => {
  for (const tool of ['slingshot', 'hand']) {
    it(`selects, marks, narrows and clears under the ${tool} Tool, Inspector and highlight in step`, async () => {
      expect(pointerTrapTool().selectTool(tool)).to.equal(true);
      expect(await wasmLoadScene('mol_h2o')).to.not.equal(null);
      expect(selection(), 'a new scene has no Selection').to.deep.equal({ ids: [], atom: null });
      draw();
      const water = SimState.atoms.map((a) => a.id).sort();
      const o = SimState.atoms.find((a) => a.symbol === 'O').id;

      await tap(drawnPoint(o));
      expect(selection()).to.deep.equal({ ids: water, atom: o });
      expect(text('inspSummary')).to.equal('Water (H₂O) · 3 atoms · O marked');
      expect(inspector()).to.deep.equal(['Selected molecule', 'Water', 'Marked atom', 'O']);
      expect($('inspDetail').hidden).to.equal(false);
      draw();
      expect(lastDrawnSelection().kind).to.equal('molecule');
      expect(
        lastDrawnSelection()
          .hull.map((c) => c.id)
          .sort(),
      ).to.deep.equal(water);
      expect(ringOn(o)).to.equal('marked');

      await tap(drawnPoint(o));
      expect(selection()).to.deep.equal({ ids: [], atom: o });
      expect(text('inspSummary')).to.equal('O selected · Water (H₂O)');
      expect(inspector()).to.deep.equal(['In molecule', 'Water', 'Selected atom', 'O']);
      draw();
      expect([lastDrawnSelection().kind, lastDrawnSelection().hull]).to.deep.equal(['atom', []]);
      expect(ringOn(o)).to.equal('atom');

      await tap(drawnPoint());
      expect(selection()).to.deep.equal({ ids: [], atom: null });
      expect(text('inspSummary')).to.equal('Tap an atom to inspect it');
      expect($('inspDetail').hidden).to.equal(true);
      draw();
      const none = lastDrawnSelection();
      expect([none.kind, none.hull, none.rings]).to.deep.equal(['none', [], []]);
    });
  }
});
