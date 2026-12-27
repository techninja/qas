/**
 * Golden `qas_sim` entry list and stderr splitting for capture-golden.js
 * (split from that script; see it for the recorded format).
 * @module scripts/golden/entries
 */

const GRID_SCENES = ['h2_f2', 'knallgas', 'methane_burn'];
const SPARK_SCENES = ['h2_f2', 'knallgas', 'methane_burn'];
const EXPLICIT_SCENES = ['hf_water', 'nacl_water', 'isotope_ch4', 'neutralization', 'sodium_water'];
/** `null` = catalog layout seed (no `--seed` flag). */
const SEEDS = [null, 7, 42];
const FRAMES = [100, 300];
const SPARK_FRAMES = 250; // + ignition frame (≤ 40) stays ≤ 300 simulated frames
const SWEEP_FRAMES = 200;
const SWEEPS = [
  ['--sweep', 'tests/fixtures/legacy_water.json'],
  ['--sweep-spark', 'tests/fixtures/legacy_knallgas.json'],
  ['--sweep-morse', 'tests/fixtures/legacy_knallgas.json'],
  ['--sweep-photon', 'tests/fixtures/legacy_knallgas.json'],
];

/** The fixed entry list: `{ id, kind, argv }`, argv relative to wasm-kernel/. */
export function entries() {
  const out = [];
  const single = (scene, seed, frames, extra = []) => {
    const seedPart = seed === null ? 'default' : String(seed);
    const prefix = extra.includes('--spark') ? 'spark' : 'single';
    const argv = [
      scene,
      String(frames),
      ...(seed === null ? [] : ['--seed', String(seed)]),
      ...extra,
    ];
    argv.push('--atoms', '--reaction');
    out.push({ id: `${prefix}__${scene}__seed-${seedPart}__f${frames}`, kind: 'single', argv });
  };
  for (const scene of GRID_SCENES)
    for (const seed of SEEDS) for (const f of FRAMES) single(scene, seed, f);
  for (const scene of SPARK_SCENES)
    for (const seed of SEEDS.slice(0, 2)) single(scene, seed, SPARK_FRAMES, ['--spark']);
  for (const scene of EXPLICIT_SCENES) for (const f of FRAMES) single(scene, null, f);
  for (const [flag, file] of SWEEPS) {
    const name = file
      .split('/')
      .pop()
      .replace(/\.json$/, '');
    out.push({
      id: `${flag.slice(2)}__${name}__f${SWEEP_FRAMES}`,
      kind: 'legacy_sweep',
      argv: [file, String(SWEEP_FRAMES), flag],
    });
  }
  return out;
}

/** Split stderr into the last frame's `A` lines and everything else. */
export function splitStderr(stderr) {
  const lines = stderr.split('\n');
  const atomLines = lines.filter((l) => l.startsWith('A\t'));
  const rest = lines.filter((l) => !l.startsWith('A\t')).join('\n');
  if (atomLines.length === 0) return { finalAtoms: null, rest };
  const lastFrame = atomLines[atomLines.length - 1].split('\t')[1];
  const finalAtoms = atomLines.filter((l) => l.split('\t')[1] === lastFrame).join('\n') + '\n';
  return { finalAtoms, rest };
}
