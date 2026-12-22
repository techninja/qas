/**
 * Interaction-latency trials of the perf harness (Req 18.5), driven with
 * Playwright mouse input on the sandbox canvas (the task 11.1 live-check
 * approach) and timed from the `perfProbe.js` logs:
 * - Selection: tap an atom; pointerup → first drawn frame with it selected;
 * - Trap: drag an atom; the pointermove that starts the drag → the posted
 *   `trap` Command, and → the first drawn frame whose snapshot has that
 *   Command applied (`cmdSeq` ≥ its seq);
 * - Slingshot: long-press an atom; the aim start → the first drawn frame
 *   showing the aim (ms from the long-press deadline).
 * Frame counts start at the page's handling of the event (`at`); ms start
 * at the event's own timestamp (`t`).
 * @module scripts/perf/perfGestures
 */
import { reflectAfter } from './perfBudgets.js';
import { clearLog, takeLog, waitFrames } from './perfProbe.js';
import { LONG_PRESS_MS } from '../../src/pages/sandbox/sandboxFieldGesture.js';

/**
 * Client point of a drawn atom away from the edges and panels, with no other
 * drawn atom within `gap` px, nearest the canvas centre (or null). 24 px: in
 * the ~200-atom 3D scene a bonded partner is often within 48 px.
 * @param {import('playwright').Page} page @param {number} [gap]
 * @returns {Promise<{ id: number, x: number, y: number } | null>}
 */
export const findAtom = (page, gap = 24) =>
  page.evaluate(async (gap) => {
    const { lastView } = await import('/sim/renderPick.js');
    const c = document.getElementById('simCanvas');
    const r = c.getBoundingClientRect();
    const k = r.width / c.width;
    const pts = lastView().atoms.map((a) => ({
      id: a.id,
      x: r.left + a._sx * k,
      y: r.top + a._sy * k,
    }));
    const inner = (p) =>
      p.x > r.left + 80 && p.x < r.right - 80 && p.y > r.top + 90 && p.y < r.bottom - 60;
    const alone = (p) => pts.every((q) => q === p || Math.hypot(q.x - p.x, q.y - p.y) > gap);
    const ok = pts.filter((p) => inner(p) && document.elementFromPoint(p.x, p.y) === c && alone(p));
    const d = (p) => Math.hypot(p.x - (r.left + r.width / 2), p.y - (r.top + r.height / 2));
    return ok.sort((a, b) => d(a) - d(b))[0] ?? null;
  }, gap);

const clearSelection = (page) =>
  page.evaluate(async () => {
    const S = (await import('/store/SimState.js')).default;
    S.selectedAtomId = null;
    S.selectedMoleculeIds = new Set();
  });

/** Make `id` the page's active Tool (a `TOOL_IDS` id of `#sim/trapTool.js`). */
const useTool = (page, id) =>
  page.evaluate(async (id) => {
    const { pointerTrapTool } = await import('/pages/sandbox/sandboxFieldPointer.js');
    return pointerTrapTool().selectTool(id);
  }, id);

/** One tap trial: { frames, ms } or null. */
async function selectTrial(page, a) {
  await page.mouse.click(a.x, a.y);
  await waitFrames(page, 4);
  const log = await takeLog(page);
  const up = log.input.findLast((e) => e.type === 'pointerup');
  const hit = up && reflectAfter(log.frames, up.at, (f) => f.sel !== null && f.sel !== undefined);
  return hit && { frames: hit.frames, ms: hit.frame.t - up.t, queueMs: up.at - up.t };
}

/** One drag trial: { cmdMs, frames, ms } or null. */
async function trapTrial(page, a) {
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) {
    await page.mouse.move(a.x + 4 * i, a.y);
    await page.waitForTimeout(16);
  }
  await page.waitForTimeout(120);
  await page.mouse.up();
  await waitFrames(page, 3);
  const log = await takeLog(page);
  const cmd = log.cmds.find((m) => m.type === 'trap' && m.id >= 0);
  const ev = cmd && log.input.findLast((e) => e.type === 'pointermove' && e.at <= cmd.t);
  if (!ev) return null;
  const hit = reflectAfter(log.frames, ev.at, (f) => f.cmdSeq >= cmd.seq);
  const ms = hit ? hit.frame.t - ev.t : null;
  return { cmdMs: cmd.t - ev.t, frames: hit?.frames ?? null, ms, queueMs: ev.at - ev.t };
}

/** One long-press trial: { frames, ms } or null. */
async function aimTrial(page, a) {
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.waitForTimeout(LONG_PRESS_MS + 150);
  const log = await takeLog(page);
  await page.mouse.up();
  const down = log.input.findLast((e) => e.type === 'pointerdown');
  const start = log.aims[0];
  const hit =
    down && start !== null && start !== undefined && reflectAfter(log.frames, start, (f) => f.aim);
  return hit && { frames: hit.frames, ms: hit.frame.t - (down.t + LONG_PRESS_MS) };
}

/**
 * `trials` rounds of the three gestures on the loaded scene.
 * @param {import('playwright').Page} page @param {number} trials
 */
export async function latencyTrials(page, trials) {
  const out = { select: [], trap: [], aim: [], skipped: 0 };
  // Each trial starts with no Selection, so a drag is a single-atom Trap, and with its Tool
  // (task 19.5): a mouse drag traps only under a grab Tool (the Optical_Tweezer), and a
  // fine pointer's long press aims only under the Slingshot (Req 8.1).
  const run = async (list, trial, tool = 'tweezer') => {
    await clearSelection(page);
    await useTool(page, tool);
    let a = null;
    for (let tries = 0; !a && tries < 5; tries++)
      a = (await waitFrames(page, 3), await findAtom(page));
    await clearLog(page);
    const r = a && (await trial(page, a));
    if (r) list.push(r);
    else out.skipped++;
    await page.waitForTimeout(250);
  };
  for (let i = 0; i < trials; i++) {
    await run(out.select, selectTrial);
    await run(out.trap, trapTrial);
    await run(out.aim, aimTrial, 'slingshot');
  }
  return out;
}
