/** Build the deterministic start-hash manifest document. */
import { FRAMES, OUTPUTS, SEEDS } from './capture-start.js';

export function buildManifest({ n, rejected, cells, scenes, presets }) {
  return {
    version: 1,
    description:
      'Start-of-feature hashes (realism-expansion Req 3.2). Each cell is `target/release/qas_sim <argv>` run ' +
      'from wasm-kernel/; state_hash is the final HASH line (FNV-1a, hex) and stdout_sha256 the SHA-256 of the ' +
      'whole stdout. No timing fields. Only `baseline` cells listed in an allowed_changes entry may differ.',
    cwd: 'wasm-kernel',
    binary: 'target/release/qas_sim',
    frames: FRAMES,
    seeds: SEEDS,
    outputs: OUTPUTS,
    scenes,
    presets,
    notes: [
      `Captured with one ${n}-cell Matrix_Sweep at ${FRAMES} frames for every scene (no frame cuts).`,
    ],
    allowed_changes: [],
    rejected,
    cells,
  };
}
