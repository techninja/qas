/**
 * Demo_Action translation for the Lab_Walkthrough_Test.
 * @module scripts/labs/walkthroughAction
 */
import { elIdxOf, resolveAtom, atomX, atomY, atomEl, atomNuclide } from './walkthroughAtoms.js';
import { snap } from './walkthroughKit.js';

/**
 * Translate one Demo_Action. Returns null (applied immediately),
 * { wait }, { waitSuccess, max }, or { dragTrap: { id, toX, toY, frames } }.
 */
export function applyAction(action, core, decoded, shimState) {
  const { do: kind } = action;
  if (kind === 'tool') {
    shimState.tool = action.tool;
    return null;
  }
  if (kind === 'arm') {
    shimState.armedElement = action.element;
    shimState.armedCharge = action.charge ?? 0;
    return null;
  }
  if (kind === 'place') {
    const x = action.at[0] * (decoded.box[0] ?? 1);
    const y = action.at[1] * (decoded.box[1] ?? 1);
    const id = shimState.nextId++;
    core.submit({
      type: 'addAtom',
      id,
      x,
      y,
      z: 0,
      mass: 1,
      el: elIdxOf(shimState.armedElement ?? 'H'),
      idBase: 1,
    });
    return null;
  }
  if (kind === 'drag') {
    const targetId = resolveAtom(action.target, decoded);
    if (targetId === null) return null;
    const toSnap = Array.isArray(action.to) ? null : snap(core);
    const ref = toSnap ?? decoded;
    const toX = Array.isArray(action.to)
      ? action.to[0] * (decoded.box[0] ?? 1)
      : atomX(ref, resolveAtom(action.to, ref) ?? targetId);
    const toY = Array.isArray(action.to)
      ? action.to[1] * (decoded.box[1] ?? 1)
      : atomY(ref, resolveAtom(action.to, ref) ?? targetId);
    return {
      dragTrap: {
        id: targetId,
        toX,
        toY,
        frames: Math.max(10, Math.round((action.ms ?? 500) / (1000 / 60))),
      },
    };
  }
  if (kind === 'action') {
    if (action.action === 'spark') {
      core.submit({ type: 'fireIgnition' });
      shimState.actions = new Map(shimState.actions ?? []);
      shimState.actions.set('spark', (shimState.actions.get('spark') ?? 0) + 1);
    }
    return null;
  }
  if (kind === 'geiger') {
    shimState.geigerDet = true;
    return null;
  }
  if (kind === 'source') {
    const sx = action.at[0] * (decoded.box[0] ?? 1);
    const sy = action.at[1] * (decoded.box[1] ?? 1);
    const ax = action.aim ? action.aim[0] * (decoded.box[0] ?? 1) : decoded.box[0] / 2;
    const ay = action.aim ? action.aim[1] * (decoded.box[1] ?? 1) : decoded.box[1] / 2;
    const len = Math.hypot(ax - sx, ay - sy) || 1;
    shimState.source = {
      kind: action.kind ?? 'beta-',
      x: sx,
      y: sy,
      dx: (ax - sx) / len,
      dy: (ay - sy) / len,
    };
    return null;
  }
  if (kind === 'select') {
    const id = resolveAtom(action.target, decoded);
    if (id !== null) {
      const el = atomEl(decoded, id);
      shimState.selection = { id, element: el, nuclide: atomNuclide(decoded, id), formula: el };
    }
    return null;
  }
  if (kind === 'wait') {
    if (action.until === 'success') return { waitSuccess: true, max: action.max ?? 600 };
    return { wait: action.frames };
  }
  return null; // beam / analysis — Beam_Labs not yet wired
}
