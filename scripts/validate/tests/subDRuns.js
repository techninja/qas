/** Phase D Moseley target runs through qas_sim's real Commands_File paths. */
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { run } from "../harness.js";
import { cliInteracts } from "../../parity/interact.js";
import { cliBirths } from "../../parity/tracks.js";
import { HC_EV_NM } from "./subCMetrics.js";
import { XRAY_TABLE, moseleyMetric } from "./subDMetrics.js";

const SEED = 716;
const PHOTON_KEV = 100;
const PHOTON_WAVELENGTH_NM = HC_EV_NM / (PHOTON_KEV * 1000);
const alphaOf = (element) =>
  Number(element.lines.find((line) => line.family === "Kalpha").energy_ev);
const commandsFor = (z) => [
  { atFrame: 0, type: "sceneBeam", on: false },
  { atFrame: 0, type: "addAtom", protons: z, x: 1000, y: 600, z: 0 },
  {
    atFrame: 0,
    type: "emitPhoton",
    x: 950,
    y: 600,
    z: 0,
    dx: 1,
    dy: 0,
    dz: 0,
    wavelength: PHOTON_WAVELENGTH_NM,
  },
];

/** Run every covered element as slot 0 so seed 716 selects its Kα table line. */
export async function runMoseley(runCli = run) {
  const dir = await mkdtemp(join(tmpdir(), "qas-subd-"));
  const t0 = performance.now();
  try {
    const samples = await Promise.all(
      XRAY_TABLE.elements.map(async (element) => {
        const file = join(dir, `z${element.z}.json`);
        await writeFile(file, JSON.stringify(commandsFor(element.z)));
        const { stderr } = await runCli([
          "beam_target",
          "2",
          "--seed",
          String(SEED),
          "--commands",
          file,
          "--events",
          "--births",
          "--tracks",
          "--no-timing",
        ]);
        const targetKev = alphaOf(element) * 1e-3;
        const emitted = cliBirths(stderr)
          .filter((row) => row[2] === 0 && row[3] < PHOTON_KEV)
          .sort(
            (a, b) => Math.abs(a[3] - targetKev) - Math.abs(b[3] - targetKev),
          )[0];
        const photoelectricEvents = cliInteracts(stderr).filter(
          (row) => row[1] === 5 && row[5] === element.z,
        ).length;
        return {
          z: element.z,
          emittedEv: emitted?.[3] * 1000,
          photoelectricEvents,
        };
      }),
    );
    const result = moseleyMetric(samples);
    return {
      ...result,
      metrics: {
        ...result.metrics,
        seed: SEED,
        seconds: +((performance.now() - t0) / 1000).toPrecision(3),
      },
    };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
