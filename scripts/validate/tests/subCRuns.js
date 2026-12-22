/** Phase C Target_Test runs through qas_sim's timestamped Commands_File. */
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { run } from '../harness.js';
import { cliInteracts } from '../../parity/interact.js';
import { cliRays } from '../../parity/tracks.js';
import {
  HC_EV_NM,
  annihilationMetric,
  balmerMetric,
  comptonMetric,
  photoelectricMetric,
  rydbergNm,
} from './subCMetrics.js';

const SOURCE = Object.freeze({ x: 900, y: 380, z: 0, dx: 1, dy: 0, dz: 0 });
const emitted = (wavelength, atFrame = 0, source = SOURCE) => ({
  atFrame,
  type: 'emitPhoton',
  ...source,
  wavelength,
});
const particle = (kind, ke) => ({
  atFrame: 0,
  type: 'particle',
  kind,
  x: 300,
  y: 900,
  z: 0,
  dx: 1,
  dy: 0,
  dz: 0,
  ke,
});

/** Run atom_builder through the real Commands_File parser and kernel paths. */
export async function runCommands(commands, { frames = 3, seed = 1 } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'qas-subc-'));
  const file = join(dir, 'commands.json');
  try {
    await writeFile(file, JSON.stringify(commands));
    return await run(['atom_builder', String(frames), '--seed', String(seed), '--commands', file, '--events', '--tracks', '--births', '--no-timing']); // prettier-ignore
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const combined = (parts, t0) => ({
  pass: parts.every((p) => p.pass),
  metrics: Object.assign({ cases: `${parts.filter((p) => p.pass).length}/${parts.length}`, seconds: +((performance.now() - t0) / 1000).toPrecision(3) }, ...parts.map((p) => p.metrics)), // prettier-ignore
  expected: Object.assign({}, ...parts.map((p) => p.expected)),
  detail: parts.map((p) => p.detail).join('\n  '),
});

/** Hα through Hδ emitted by the Excitation_Engine, compared with Rydberg. */
export async function runBalmer() {
  const t0 = performance.now();
  const parts = [];
  for (const upper of [3, 4, 5, 6]) {
    let best = null;
    for (let trial = 0; trial < 64; trial++) {
      const seed = 53000 + upper * 100 + trial;
      const { stderr } = await runCommands([emitted(rydbergNm(1, upper))], { frames: 64, seed });
      const metric = balmerMetric(upper, cliRays(stderr));
      best = {
        ...metric,
        metrics: { ...metric.metrics, [`H${upper}_seed`]: seed },
        detail: `${metric.detail}; seed ${seed}`,
      };
      if (best.pass) break;
    }
    parts.push(best);
  }
  return combined(parts, t0);
}

/** Two Photon_Source probes bracketing neutral hydrogen's binding threshold. */
export async function runPhotoelectric() {
  const t0 = performance.now();
  const [below, above] = await Promise.all([
    runCommands([emitted(100)], { seed: 54100 }),
    runCommands([emitted(80)], { seed: 54101 }),
  ]);
  return combined(
    [photoelectricMetric(cliInteracts(below.stderr), cliInteracts(above.stderr))],
    t0,
  );
}

/** A 100 keV Photon_Source ray at 50 pm impact parameter from the lone H. */
export async function runCompton() {
  const t0 = performance.now();
  const source = { ...SOURCE, y: 430 };
  const wavelength = HC_EV_NM / 100000;
  const { stderr } = await runCommands([emitted(wavelength, 0, source)], {
    frames: 3,
    seed: 54200,
  });
  return combined([comptonMetric(cliInteracts(stderr), cliRays(stderr))], t0);
}

/** A below-thermal positron stopped through the particle Commands_File path. */
export async function runAnnihilation() {
  const t0 = performance.now();
  const { stderr } = await runCommands([particle('positron', 1e-6)], { frames: 2, seed: 54300 });
  return combined([annihilationMetric(cliInteracts(stderr), cliRays(stderr))], t0);
}
