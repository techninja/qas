/**
 * Demo_Action translation: convert one Demo_Action and the newest Snapshot
 * into effects for the Demo_Runner (ghost, page ops, commands, wait).
 * Design Component 14 / guided-labs task 3.15.
 * @module sim/labDemo
 */
import { resolveAtom } from './labDemoSelect.js';
import { ATOM_F, ATOM_STRIDE } from '#sim/simProtocol.js';

/**
 * @typedef {{ kind: 'ghost', x: number, y: number }} GhostEffect
 * @typedef {{ kind: 'page', op: string, args: object }} PageEffect
 * @typedef {{ kind: 'cmd', cmd: object }} CmdEffect
 * @typedef {{ kind: 'wait', frames: number }} WaitEffect
 * @typedef {{ kind: 'wait-success', max: number }} WaitSuccessEffect
 * @typedef {{ kind: 'error', message: string }} ErrorEffect
 * @typedef {GhostEffect|PageEffect|CmdEffect|WaitEffect|WaitSuccessEffect|ErrorEffect} DemoEffect
 */

/**
 * Translate one Demo_Action into a list of effects.
 * @param {object} action
 * @param {import('./labObserve.js').LabObservation} obs
 * @param {import('#sim/simProtocol.js').DecodedSnapshot} snap
 * @returns {DemoEffect[]}
 */
export function translateAction(action, obs, snap) {
  const { do: kind } = action;
  switch (kind) {
    case 'tool':
      return [{ kind: 'page', op: 'selectTool', args: { tool: action.tool } }];

    case 'arm':
      return [
        {
          kind: 'page',
          op: 'armElement',
          args: { element: action.element, charge: action.charge ?? 0 },
        },
      ];

    case 'place': {
      const x = action.at[0] * (obs.box[0] ?? 1);
      const y = action.at[1] * (obs.box[1] ?? 1);
      return [
        { kind: 'ghost', x, y },
        { kind: 'cmd', cmd: { type: 'addAtom', args: { x, y } } },
      ];
    }

    case 'drag': {
      const id = resolveAtom(action.target, obs, snap);
      if (id === null)
        return [{ kind: 'error', message: "Couldn't show this step here. Try Reset." }];
      const toX = Array.isArray(action.to)
        ? action.to[0] * (obs.box[0] ?? 1)
        : (() => {
            const tid = resolveAtom(action.to, obs, snap);
            return tid !== null ? _atomX(snap, tid) : obs.box[0] / 2;
          })();
      const toY = Array.isArray(action.to)
        ? action.to[1] * (obs.box[1] ?? 1)
        : (() => {
            const tid = resolveAtom(action.to, obs, snap);
            return tid !== null ? _atomY(snap, tid) : obs.box[1] / 2;
          })();
      return [
        { kind: 'ghost', x: _atomX(snap, id), y: _atomY(snap, id) },
        { kind: 'page', op: 'dragAtom', args: { id, toX, toY, ms: action.ms, with: action.with } },
      ];
    }

    case 'action':
      return [{ kind: 'page', op: 'toolbarAction', args: { action: action.action } }];

    case 'geiger': {
      const x = action.at[0] * (obs.box[0] ?? 1);
      const y = action.at[1] * (obs.box[1] ?? 1);
      return [
        { kind: 'ghost', x, y },
        { kind: 'page', op: 'placeGeiger', args: { x, y } },
      ];
    }

    case 'source': {
      const x = action.at[0] * (obs.box[0] ?? 1);
      const y = action.at[1] * (obs.box[1] ?? 1);
      return [
        { kind: 'ghost', x, y },
        { kind: 'page', op: 'placeSource', args: { kind: action.kind, x, y, aim: action.aim } },
      ];
    }

    case 'select': {
      const id = resolveAtom(action.target, obs, snap);
      if (id === null)
        return [{ kind: 'error', message: "Couldn't show this step here. Try Reset." }];
      return [{ kind: 'page', op: 'selectAtom', args: { id } }];
    }

    case 'wait':
      if (action.until === 'success') return [{ kind: 'wait-success', max: action.max ?? 600 }];
      return [{ kind: 'wait', frames: action.frames }];

    case 'beam':
      return [
        {
          kind: 'page',
          op: 'beam',
          args: { on: action.on, particle: action.particle, energy: action.energy },
        },
      ];

    case 'analysis':
      return [{ kind: 'page', op: 'analysis', args: { mode: action.mode } }];

    default:
      return [{ kind: 'error', message: `Unknown demo action: ${kind}` }];
  }
}

function _atomX(snap, id) {
  for (let k = 0; k < snap.nAtoms; k++)
    if (snap.atoms[k * ATOM_STRIDE + ATOM_F.ID] === id)
      return snap.atoms[k * ATOM_STRIDE + ATOM_F.X];
  return 0;
}

function _atomY(snap, id) {
  for (let k = 0; k < snap.nAtoms; k++)
    if (snap.atoms[k * ATOM_STRIDE + ATOM_F.ID] === id)
      return snap.atoms[k * ATOM_STRIDE + (ATOM_F.X + 1)];
  return 0;
}
