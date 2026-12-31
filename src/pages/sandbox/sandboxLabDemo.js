/**
 * Demo_Runner: executes a Show_Me action sequence one step per frame,
 * stops on user input, clears traps, caps at 30 s at 1×.
 * Design Component 14 / guided-labs task 3.21.
 * @module pages/sandbox/sandboxLabDemo
 */
import { translateAction } from '#sim/labDemo.js';
import { showGhost, hideGhost } from './sandboxLabGhost.js';

const MAX_FRAMES = 1800; // 30 s at 60 fps × 1×

let _running = false;
let _stopFlag = false;
const _successCheck = null;

/** Stop the current demo (user input or explicit stop). */
export function stopDemo() {
  _stopFlag = true;
  hideGhost();
}

/** True while a demo is running. */
export const isDemoRunning = () => _running;

/**
 * Run a Show_Me sequence.
 * @param {object[]} actions  Demo_Action array
 * @param {() => import('#sim/simProtocol.js').DecodedSnapshot} getSnap
 * @param {() => import('#sim/labObserve.js').LabObservation} getObs
 * @param {(op: string, args: object) => void} pageOp
 * @param {(cmd: object) => void} sendCmd
 * @param {() => boolean} isSuccess  for wait-success
 * @param {(msg: string) => void} onError
 */
export async function runDemo(actions, getSnap, getObs, pageOp, sendCmd, isSuccess, onError) {
  if (_running) return;
  _running = true;
  _stopFlag = false;
  let frames = 0;

  for (const action of actions) {
    if (_stopFlag || frames >= MAX_FRAMES) break;
    const snap = getSnap();
    const obs = getObs();
    if (!snap || !obs) break;

    const effects = translateAction(action, obs, snap);
    for (const eff of effects) {
      if (_stopFlag) break;
      if (eff.kind === 'error') {
        onError(eff.message);
        _stopFlag = true;
        break;
      }
      if (eff.kind === 'ghost') {
        showGhost(eff.x, eff.y);
      } else if (eff.kind === 'cmd') {
        sendCmd(eff.cmd);
      } else if (eff.kind === 'page') {
        pageOp(eff.op, eff.args);
      } else if (eff.kind === 'wait') {
        await _waitFrames(eff.frames);
        frames += eff.frames;
      } else if (eff.kind === 'wait-success') {
        const done = await _waitUntil(isSuccess, eff.max);
        frames += eff.max;
        if (!done) break;
      }
    }
  }

  hideGhost();
  _running = false;
}

function _waitFrames(n) {
  return new Promise((resolve) => {
    let left = n;
    function tick() {
      if (_stopFlag || --left <= 0) {
        resolve();
        return;
      }
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  });
}

function _waitUntil(check, max) {
  return new Promise((resolve) => {
    let left = max;
    function tick() {
      if (_stopFlag || check()) {
        resolve(true);
        return;
      }
      if (--left <= 0) {
        resolve(false);
        return;
      }
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  });
}

// Stop on any user pointer or key input on the canvas
if (typeof document !== 'undefined') {
  const stop = () => {
    if (_running) stopDemo();
  };
  document.addEventListener('pointerdown', stop, { passive: true, capture: true });
  document.addEventListener('keydown', stop, { passive: true, capture: true });
}
