/**
 * In-page drawing steps of the Orbital_Gallery (`orbitalGallery.js`,
 * canvas-first-ui tasks 21.6 and 23.6): put one subject into the paused
 * worker through its own `clear`, `setBounds`, `addAtom` and `seedBond`
 * commands, draw it in a Cloud_Mode at a zoom, and compose the captured
 * tiles (square, or the wide size-comparison tiles) into a sheet.
 * @module scripts/diag/orbitalGalleryDraw
 */

/** @typedef {import('playwright').Page} Page */
/** @typedef {import('./orbitalGallerySubjects.js').Molecule} Molecule */

/**
 * Empty the field (the page's Clear path), set the box, add the atoms and
 * seed the bonds, then wait until the page mirrors and draws them with an
 * empty Selection. The worker is paused, so nothing moves.
 * @param {Page} page @param {Molecule} mol @param {readonly number[]} box
 */
export const inject = (page, mol, box) =>
  page.evaluate(
    async ({ mol, box }) => {
      const { clearField } = await import('/sim/presets.js');
      const { bridge } = await import('/sim/wasmBridgeState.js');
      const { EL_SYMBOLS } = await import('/sim/elementTable.js');
      const { lastView } = await import('/sim/renderPick.js');
      const S = (await import('/store/SimState.js')).default;
      const c = bridge.client;
      clearField();
      await c.request('setBounds', { w: box[0], h: box[1], d: box[2], pad: 0 });
      const id0 = S.nextId;
      S.nextId += mol.atoms.length;
      for (const [i, a] of mol.atoms.entries()) {
        const el = EL_SYMBOLS.indexOf(a.sym);
        if (el < 0) throw new Error(`no kernel element ${a.sym}`);
        const [x, y, z] = a.pos;
        await c.request('addAtom', { id: id0 + i, x, y, z, mass: a.mass, charge: a.q, el });
      }
      for (const b of mol.bonds) {
        const bond = { a: id0 + b.a, b: id0 + b.b, De: b.De, r0: b.r0, alpha: b.alpha };
        if (!(await c.request('seedBond', bond))) throw new Error('seedBond was refused');
      }
      S.selectedAtomId = null;
      S.selectedMoleculeIds = new Set();
      const [n, nb] = [mol.atoms.length, mol.bonds.length];
      for (let i = 0; i < 300; i++) {
        await new Promise((r) => requestAnimationFrame(r));
        if (S.atoms.length === n && S.bonds.length === nb && lastView()?.atoms.length === n)
          return { atoms: n, bonds: nb, frame: c.latest()?.frame ?? -1 };
      }
      throw new Error(`the page did not mirror the subject (${S.atoms.length}/${n} atoms)`);
    },
    { mol, box },
  );

/**
 * Draw the field in Cloud_Mode `mode` and Lobe_Style `style` (task 25.1) at
 * `ppm` drawn px per pm (ortho, the box centre at the canvas centre), and
 * wait until a frame at that scale has drawn clouds, plus two more frames.
 * `stuck` when none did within 2 s.
 * @param {Page} page @param {string} mode @param {number} ppm @param {string} [style]
 */
export const frameAt = (page, mode, ppm, style = 'faithful') =>
  page.evaluate(
    async ({ mode, ppm, style }) => {
      const S = (await import('/store/SimState.js')).default;
      const { setCloudMode } = await import('/pages/sandbox/sandboxCloudMode.js');
      const { setLobeStyle } = await import('/pages/sandbox/sandboxLobeStyle.js');
      const { lastView } = await import('/sim/renderPick.js');
      const o = (await import('/pages/sandbox/sandboxOrbitals.js')).pageOrbitals();
      setCloudMode(mode);
      setLobeStyle(style);
      const zoom = ppm / S.pxPerPm;
      S.view = { ...S.view, mode: 'ortho', locality: 1, zoom, panX: 0, panY: 0 };
      const raf = () => new Promise((r) => requestAnimationFrame(r));
      let stuck = true;
      for (let i = 0; i < 120 && stuck; i++) {
        await raf();
        const v = lastView();
        stuck = !(i >= 2 && v && Math.abs(v.scale - ppm) < 1e-9 && o.state().drawn > 0);
      }
      await raf();
      await raf();
      const st = o.state();
      const label = document.querySelector('orbital-label')?.textContent?.trim() ?? '';
      const { cloudMode, lobeStyle } = S.view;
      return { zoom, stuck, kind: st.kind, drawn: st.drawn, mode: cloudMode, lobeStyle, label };
    },
    { mode, ppm, style },
  );

/** The client rect of #simCanvas. @param {Page} page */
export const canvasRect = (page) =>
  page.evaluate(() => {
    const r = /** @type {HTMLElement} */ (
      document.getElementById('simCanvas')
    ).getBoundingClientRect();
    return { left: r.left, top: r.top, width: r.width, height: r.height };
  });

/**
 * @typedef {object} SheetSpec
 * @property {ReturnType<typeof import('./orbitalGalleryLayout.js').sheetLayout>} L
 * @property {string} title
 * @property {string[][]} rowLabels  per row, its lines
 * @property {string[]} captions  the text of each `L.captions` entry
 * @property {(string | null)[][]} tiles  per row and column, a base64 PNG
 */

/**
 * Compose a sheet on an OffscreenCanvas in `page` (a blank page) and return it as base64 PNG.
 * @param {Page} page @param {SheetSpec} spec @returns {Promise<string>}
 */
export const composeSheet = (page, spec) =>
  page.evaluate(async ({ L, title, rowLabels, captions, tiles }) => {
    const c = new OffscreenCanvas(L.width, L.height);
    const g = /** @type {OffscreenCanvasRenderingContext2D} */ (c.getContext('2d'));
    g.fillStyle = '#050811';
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#e2e8f0';
    g.font = '600 20px system-ui, sans-serif';
    g.fillText(title, L.title.x, L.title.y);
    g.font = '600 15px system-ui, sans-serif';
    g.fillStyle = '#cbd5e1';
    for (const p of L.rowLabels)
      rowLabels[p.row].forEach((t, i) => g.fillText(t, p.x, p.y + 20 * i));
    L.captions.forEach((p, i) => {
      g.textAlign = p.align === 'center' ? 'center' : 'left';
      g.fillText(captions[i] ?? '', p.x, p.y);
    });
    g.textAlign = 'left';
    g.strokeStyle = '#1e293b';
    for (const cell of L.cells) {
      const b64 = tiles[cell.row]?.[cell.col];
      if (!b64) continue;
      const blob = await (await fetch(`data:image/png;base64,${b64}`)).blob();
      g.drawImage(await createImageBitmap(blob), cell.x, cell.y, cell.w, cell.h);
      g.strokeRect(cell.x + 0.5, cell.y + 0.5, cell.w - 1, cell.h - 1);
    }
    const buf = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
    let s = '';
    for (let i = 0; i < buf.length; i += 0x8000)
      s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return btoa(s);
  }, spec);
