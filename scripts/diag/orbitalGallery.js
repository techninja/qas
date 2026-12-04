#!/usr/bin/env node
/**
 * Orbital_Gallery (canvas-first-ui tasks 21.6 and 23.6, Req 30.27, 31.27,
 * 31.28): a contact sheet of the single atoms H, C, N, O, F, Na, Cl, Ar and
 * the molecules H₂, H₂O, NH₃, CH₄, HF, NaCl, O₂, N₂ in the three Cloud_Modes
 * (Combined, the default, then Orbitals and Density) at two zooms, plus a
 * size-comparison row of the single atoms side by side at one zoom without
 * and with the Size_Reference rings, drawn by the served sandbox page's own
 * orbital layer, for maintainer review. A diagnostic, not an assertion test.
 * It never starts or stops the dev server.
 *
 *   node scripts/diag/orbitalGallery.js [url=http://localhost:6342/sandbox]
 *     [--out=.check/orbital-gallery] [--renderers=webgpu,canvas]
 *
 * Renderers: `webgpu` (Chromium with --enable-unsafe-webgpu --use-angle=metal)
 * and `canvas` (`navigator.gpu` hidden: the splat Canvas fallback). Per
 * renderer the sim is paused and each subject is put in alone (a scene's
 * first Snapshot, or the worker's addAtom/seedBond commands; see
 * `orbitalGallerySubjects.js`), turned by its fixed tilt
 * (`orbitalGalleryOrient.js`) and drawn ortho with only the cloud canvas
 * visible (`orbitalGallerySize.js` for the size row). The tiles and sheets
 * carry no run time, so a second run writes byte-identical PNGs. Writes
 * `<mode>-<renderer>.png` sheets, `tiles/*.png`, `index.html` and
 * `gallery.json` to `--out`; exits 1 when a renderer was not the one asked
 * for or a tile drew no clouds, 2 when the server is down.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { BOX, CENTRE, MODES, RENDERERS, SEED, SUBJECTS, ZOOMS } from './orbitalGallerySubjects.js';
import { bestTilt, place } from './orbitalGalleryOrient.js';
import * as G from './orbitalGalleryLayout.js';
import { indexHtml } from './orbitalGalleryIndex.js';
import { openSandbox, quiet, sceneMolecule, unreachable } from './orbitalGalleryPage.js';
import { canvasRect, composeSheet, frameAt, inject } from './orbitalGalleryDraw.js';
import * as Size from './orbitalGallerySize.js';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const url =
  process.argv.slice(2).find((a) => !a.startsWith('--')) ?? 'http://localhost:6342/sandbox';
const out = arg('out', '.check/orbital-gallery');
const pick = arg('renderers', 'webgpu,canvas').split(',');
const say = (s) => process.stderr.write(`[gallery] ${s}\n`);

const down = await unreachable(url);
if (down) {
  console.error(`Orbital_Gallery: the dev server is not reachable at ${url} (${down}).`);
  console.error('Start it (npm run dev) and run again; this script never starts or stops it.');
  process.exit(2);
}
mkdirSync(join(out, 'tiles'), { recursive: true });
const rows = G.sheetRows(SUBJECTS, ZOOMS);
const cols = Math.max(...rows.map((r) => r.subjects.length));
const L = G.sheetLayout({ rows: rows.length, cols, strip: Size.SIZE_STRIP });
/** The text of each caption: the subject over a square tile, the atom over a size-row mark. */
const captions = L.captions.map((p) =>
  p.row < rows.length ? (rows[p.row].subjects[p.col]?.label ?? '') : Size.SIZE_ROW.symbols[p.k],
);
/** @type {import('./orbitalGalleryIndex.js').GalleryRun} */
const run = { at: new Date().toISOString(), url, seed: SEED, box: BOX, zooms: [], sheets: [] };
Object.assign(run, { subjects: [], sizeRow: Size.sizeRecord(), browsers: {}, problems: [] });
const written = [];

/** The subject's geometry (its scene's first Snapshot, or built), turned and centred. */
async function subjectMolecule(page, s) {
  const base = s.scene ? await sceneMolecule(page, s.scene, SEED, s.root) : s.mol;
  const { a, b, score, R } = bestTilt(base);
  const { key, label, source } = s;
  if (!run.subjects.some((x) => x.key === key))
    run.subjects.push({ key, label, source, atoms: base.atoms.length, a, b, score });
  return place(base, R, CENTRE);
}

/** Every tile of one renderer, keyed `mode/zoom/subject`, as PNG buffers. */
async function captureAll(page, r) {
  const shots = new Map();
  for (const s of SUBJECTS) {
    say(`${r.key}: ${s.key}`);
    await inject(page, await subjectMolecule(page, s), BOX);
    for (const m of MODES)
      for (const z of ZOOMS) {
        const f = await frameAt(page, m.key, z.ppm);
        if (!run.zooms.some((x) => x.key === z.key))
          run.zooms.push({ key: z.key, ppm: z.ppm, pageZoom: f.zoom });
        const late = f.stuck ? ' (no clouds within 2 s)' : '';
        if (f.stuck || f.kind !== r.kind || f.mode !== m.key)
          run.problems.push(`${r.title} ${m.key} ${z.key} ${s.label}: ${f.kind}, ${f.mode}${late}`);
        const png = await page.screenshot({
          clip: G.centreClip(await canvasRect(page), G.SHEET.tile),
        });
        writeFileSync(join(out, G.tileFile(r.key, m.key, z.key, s.key)), png);
        shots.set(`${m.key}/${z.key}/${s.key}`, png);
      }
  }
  say(`${r.key}: size row`);
  for (const [k, png] of await Size.captureSizeRow(page, r, run, out)) shots.set(k, png);
  return shots;
}

/** Compose and write the sheet of each Cloud_Mode for renderer `r`. */
async function writeSheets(context, r, shots) {
  const blank = await context.newPage();
  const b64 = (k) => shots.get(k)?.toString('base64') ?? null;
  for (const m of MODES) {
    const file = G.sheetFile(m.key, r.key);
    const title = `Orbital_Gallery · ${m.title} · ${r.title}`;
    const tiles = [
      ...rows.map((row) => row.subjects.map((s) => b64(`${m.key}/${row.zoom.key}/${s.key}`))),
      Size.SIZE_ROW.variants.map((v) => b64(`${m.key}/${Size.SIZE_ROW.key}/${v.key}`)),
    ];
    const rowLabels = [...rows.map((x) => x.label), [...Size.SIZE_LABEL]];
    const png = await composeSheet(blank, { L, title, rowLabels, captions, tiles });
    writeFileSync(join(out, file), Buffer.from(png, 'base64'));
    run.sheets.push({ file, title: `${m.title} · ${r.title}` });
    written.push(join(out, file));
  }
  await blank.close();
}

for (const r of RENDERERS.filter((x) => pick.includes(x.key))) {
  const browser = await chromium.launch({ args: [...r.args] });
  try {
    const { context, page, errors, state } = await openSandbox(browser, url, r.hideGpu);
    const why = state.fallback?.reason ? ` (${state.fallback.reason})` : '';
    const how = state.gpu ? `, adapter ${JSON.stringify(state.gpu.adapter)}` : why;
    run.browsers[r.key] = `${state.kind}${how}; Chromium ${browser.version()} ${r.args.join(' ')}`;
    if (state.kind !== r.kind) {
      run.problems.push(`${r.title}: the page chose ${state.kind}${why}; no sheets written`);
      continue;
    }
    if (!(await quiet(page))) throw new Error('the worker did not pause');
    await writeSheets(context, r, await captureAll(page, r));
    run.problems.push(...[...new Set(errors)].map((e) => `${r.title}: ${e}`));
  } catch (e) {
    run.problems.push(`${r.title}: ${e?.message ?? e}`);
  } finally {
    await browser.close();
  }
}

writeFileSync(join(out, 'index.html'), indexHtml(run));
writeFileSync(join(out, 'gallery.json'), `${JSON.stringify(run, null, 2)}\n`);
for (const f of written) console.log(f);
console.log(join(out, 'index.html'));
if (run.problems.length)
  console.error(`\nproblems (${run.problems.length}):\n  ${run.problems.join('\n  ')}`);
process.exit(run.problems.length ? 1 : 0);
