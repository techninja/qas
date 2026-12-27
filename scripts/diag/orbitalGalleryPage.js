/**
 * In-page steps of the Orbital_Gallery (`orbitalGallery.js`, canvas-first-ui
 * task 21.6), run with Playwright `page.evaluate` on the served sandbox page;
 * src/ is not changed. The page is opened with the live-reload no-op of
 * `.check/cfui-14.1/noReload.mjs`, the sim is paused before anything is
 * loaded and never stepped, and each subject is drawn by the page's own
 * orbital layer (`sandboxOrbitals.js`) from its own Snapshot.
 * @module scripts/diag/orbitalGalleryPage
 */

/** @typedef {import('playwright').Page} Page */
/** @typedef {import('./orbitalGallerySubjects.js').Molecule} Molecule */

/** The Reference_Device viewport (canvas-first-ui design, "Performance budgets"). */
export const VIEWPORT = Object.freeze({ width: 1024, height: 768 });

/** Init script: the dev server's live-reload EventSource becomes a no-op, so a save in src/ does not reload the page mid-run. */
export const noReload = () => {
  /** @type {any} */ (window).EventSource = class {
    addEventListener() {}
    close() {}
  };
};
/** Init script: hide `navigator.gpu`, so the page picks the splat Canvas fallback. */
const hideGpu = () => Object.defineProperty(navigator, 'gpu', { value: undefined });

/** Why `url` is not reachable, or null when it answers 2xx. @param {string} url */
export async function unreachable(url) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(5000) });
    return r.ok ? null : `HTTP ${r.status}`;
  } catch (e) {
    return String(e?.cause?.code ?? e?.message ?? e);
  }
}

/**
 * A sandbox page of `browser` with the orbital layer's renderer built: the
 * worker ready, a first drawn view, `pageOrbitals().ready()` settled and a
 * few frames drawn, so `state().kind` is the renderer the page chose.
 * @param {import('playwright').Browser} browser @param {string} url @param {boolean} gpuHidden
 */
export async function openSandbox(browser, url, gpuHidden) {
  const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 1 });
  await context.addInitScript(noReload);
  if (gpuHidden) await context.addInitScript(hideGpu);
  const page = await context.newPage();
  /** @type {string[]} */
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(
    async () =>
      document.documentElement.hasAttribute('data-ready') && // Page_Ready (task 36.1)
      (await import('/sim/wasmBridge.js')).wasmReady() &&
      (await import('/sim/renderPick.js')).lastView()?.atoms.length > 0 &&
      (await import('/pages/sandbox/sandboxOrbitals.js')).pageOrbitals() !== null,
    null,
    { timeout: 30000 },
  );
  const state = await page.evaluate(async () => {
    const o = (await import('/pages/sandbox/sandboxOrbitals.js')).pageOrbitals();
    await o.ready();
    for (let i = 0; i < 4; i++) await new Promise((r) => requestAnimationFrame(r));
    return o.state();
  });
  return { context, page, errors, state };
}

/**
 * Pause the sim (and wait for the worker to say so), and leave only the
 * drawn cloud canvas visible: no HUD, label, panels, Toolbar or #simCanvas.
 * @param {Page} page
 */
export const quiet = (page) =>
  page.evaluate(async () => {
    (await import('/sim/wasmBridge.js')).wasmSetPaused(true);
    const { bridge } = await import('/sim/wasmBridgeState.js');
    const s = Object.assign(document.createElement('style'), { id: 'orbital-gallery-only' });
    s.textContent =
      'body * { visibility: hidden !important; } ' +
      'canvas.orbital-layer:not([style*="visibility: hidden"]) { visibility: visible !important; }';
    document.head.append(s);
    for (let i = 0; i < 100 && !bridge.client?.latest()?.paused; i++)
      await new Promise((r) => setTimeout(r, 20));
    return Boolean(bridge.client?.latest()?.paused);
  });

/**
 * Load catalog scene `scene` (paused, `seed`) and read from its first
 * Snapshot the bond component of the first `root` atom (default: the first
 * atom): symbols, masses, charges, positions (unwrapped about that atom)
 * and the seeded bond parameters.
 * @param {Page} page @param {string} scene @param {number} seed @param {string} [root]
 * @returns {Promise<Molecule>}
 */
export const sceneMolecule = (page, scene, seed, root) =>
  page.evaluate(
    async ({ scene, seed, root }) => {
      const { wasmLoadScene } = await import('/sim/wasmBridge.js');
      const { bridge } = await import('/sim/wasmBridgeState.js');
      const { EL_SYMBOLS } = await import('/sim/elementTable.js');
      const { ATOM_STRIDE: AS, BOND_STRIDE: BS } = await import('/sim/simProtocolLayout.js');
      if (!(await wasmLoadScene(scene, { seed }))) throw new Error(`scene ${scene} did not load`);
      const s = bridge.client.latest();
      const [A, B] = [s.atoms, s.bonds];
      const atoms = Array.from({ length: s.nAtoms }, (_, k) => k * AS).map((o) => {
        const pos = [A[o + 4], A[o + 5], A[o + 6]];
        return { id: A[o], sym: EL_SYMBOLS[A[o + 1]], mass: A[o + 2], q: A[o + 3], pos };
      });
      const bonds = Array.from({ length: s.nBonds }, (_, k) => k * BS).map((o) => {
        return { ia: B[o], ib: B[o + 1], De: B[o + 2], r0: B[o + 3], alpha: B[o + 4] };
      });
      const first = atoms[Math.max(0, root ? atoms.findIndex((a) => a.sym === root) : 0)];
      const keep = new Set([first.id]);
      for (let grew = true; grew;) {
        grew = false;
        for (const b of bonds) {
          if (keep.has(b.ia) === keep.has(b.ib)) continue;
          keep.add(keep.has(b.ia) ? b.ib : b.ia);
          grew = true;
        }
      }
      const mine = atoms.filter((a) => keep.has(a.id));
      const index = new Map(mine.map((a, i) => [a.id, i]));
      const mic = (d, L) => (L > 0 ? d - L * Math.round(d / L) : d);
      return {
        atoms: mine.map(({ sym, mass, q, pos }) => ({
          sym,
          mass,
          q,
          pos: pos.map((v, c) => first.pos[c] + mic(v - first.pos[c], s.box[c])),
        })),
        bonds: bonds
          .filter((b) => keep.has(b.ia))
          .map((b) => ({
            a: index.get(b.ia),
            b: index.get(b.ib),
            De: b.De,
            r0: b.r0,
            alpha: b.alpha,
          })),
      };
    },
    { scene, seed, root },
  );
