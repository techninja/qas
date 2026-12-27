/**
 * Wasm_Build side of the catalog parity tests: load the build in node, read
 * the frame-0 state, step and hash it like `qas_sim --state-hash` (split
 * from parity.js).
 * @module scripts/validate/tests/parityWasm
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const WASM_DIR = join(ROOT, 'src', 'vendor', 'wasm-kernel');
export const MISSING_WASM = 'Wasm_Build missing: run `npm run build:wasm` first';

/** The 64 bits of a double as a BigInt. */
const bits = (/** @type {number} */ x) => new BigUint64Array(new Float64Array([x]).buffer)[0];

/**
 * First bitwise mismatch between two frame-0 states, or null.
 * Each state is `{positions, velocities, elements}` with flat arrays.
 * @param {Record<string, ArrayLike<number>>} wasm @param {Record<string, ArrayLike<number>>} cli
 * @returns {{field: string, index: number, wasm: number | undefined, cli: number | undefined} | null}
 */
export function firstMismatch(wasm, cli) {
  for (const field of ['positions', 'velocities', 'elements']) {
    const a = wasm[field],
      b = cli[field];
    const n = Math.max(a.length, b.length);
    for (let i = 0; i < n; i++) {
      if (i >= a.length || i >= b.length || bits(a[i]) !== bits(b[i]))
        return { field, index: i, wasm: a[i], cli: b[i] };
    }
  }
  return null;
}

/** Flatten `--dump-init` JSON into the comparison shape. @param {any} d */
export const cliState = (d) => ({
  positions: d.positions.flat(),
  velocities: d.velocities.flat(),
  elements: d.elements,
});

/** Load the Wasm_Build in node, or null if the package is missing. */
export async function loadWasm(dir = WASM_DIR) {
  const js = join(dir, 'wasm_kernel.js'),
    bin = join(dir, 'wasm_kernel_bg.wasm');
  if (!existsSync(js) || !existsSync(bin)) return null;
  const mod = await import(pathToFileURL(js).href);
  mod.initSync({ module: readFileSync(bin) });
  return mod;
}

/** Frame-0 state of scene `id` from the Wasm_Build. @param {any} w @param {string} id */
export function wasmState(w, id) {
  w.wasm_init();
  if (!w.wasm_load_scene(id)) return null;
  const kin = w.get_atom_kinematics(),
    props = w.get_atom_props();
  const n = kin.length / 6;
  const positions = [],
    velocities = [],
    elements = [];
  for (let s = 0; s < n; s++) {
    positions.push(kin[s * 6], kin[s * 6 + 1], kin[s * 6 + 2]);
    velocities.push(kin[s * 6 + 3], kin[s * 6 + 4], kin[s * 6 + 5]);
    elements.push(props[s * 3 + 2]);
  }
  return { positions, velocities, elements };
}

const FNV_OFFSET = 0xcbf29ce484222325n,
  FNV_PRIME = 0x100000001b3n,
  MASK64 = 0xffffffffffffffffn;
/**
 * FNV-1a over x,y,z of every active slot, then vx,vy,vz, then element ids as
 * u64, all little-endian: the `qas_sim --state-hash` definition.
 * @param {any} w - Wasm_Build module.
 */
export function wasmStateHash(w) {
  let h = FNV_OFFSET;
  const eat = (/** @type {Uint8Array} */ buf) => {
    for (const b of buf) h = ((h ^ BigInt(b)) * FNV_PRIME) & MASK64;
  };
  const kin = w.get_atom_kinematics(),
    props = w.get_atom_props();
  const n = kin.length / 6;
  const f = new Float64Array(1),
    fb = new Uint8Array(f.buffer);
  const u = new BigUint64Array(1),
    ub = new Uint8Array(u.buffer);
  for (const off of [0, 3])
    for (let s = 0; s < n; s++)
      for (let d = 0; d < 3; d++) {
        f[0] = kin[s * 6 + off + d];
        eat(fb);
      }
  for (let s = 0; s < n; s++) {
    u[0] = BigInt(props[s * 3 + 2]);
    eat(ub);
  }
  return h.toString(16).padStart(16, '0');
}
/**
 * Run scene `id` for `frames` frames in the Wasm_Build, firing the ignition
 * after `sparkAt` frames when it is not null. Returns the state hash.
 * @param {any} w @param {string} id @param {number} frames @param {number | null} sparkAt
 */
export function wasmRunHash(w, id, frames, sparkAt) {
  w.wasm_init();
  if (!w.wasm_load_scene(id)) throw new Error(`wasm_load_scene(${id}) returned false`);
  for (let k = 0; k < frames; k++) {
    if (k === sparkAt) w.wasm_fire_ignition();
    w.step_frame();
  }
  return wasmStateHash(w);
}
