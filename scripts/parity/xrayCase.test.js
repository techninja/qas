/** Focused CLI/Wasm/Worker parity for real X-ray-tube output and events. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { BIN, runCase } from "./caseLegs.js";
import { decodeRows, sameRows } from "./composition.js";
import { particleReplyMismatch } from "./particles.js";
import { loadWasm } from "../validate/tests/parityWasm.js";
import { XRAY_TABLE } from "../validate/tests/subDMetrics.js";

const w = existsSync(BIN) ? await loadWasm() : null;
const skip = !existsSync(BIN)
  ? "qas_sim not built (cargo build --release --features cli --bin qas_sim)"
  : !w?.wasm_load_scene_seeded || !w?.wasm_emit_electron
    ? "Wasm_Build missing or stale: run `npm run build:wasm`"
    : false;
const EMIT = Object.freeze({
  atFrame: 0,
  type: "emitElectron",
  x: 850,
  y: 600,
  z: -45,
  dx: 10,
  dy: 0,
  dz: 3,
  ke: 100,
});
const CASE = Object.freeze({
  scene: "xray_tube",
  seed: 716,
  preset: null,
  frames: 30,
  autoTrigger: false,
  sparkAt: null,
  commands: [EMIT],
});
const cu = XRAY_TABLE.elements.find((element) => element.z === 29);
const lineKev = cu.lines.map((line) => Number(line.energy_ev) * 1e-3);
const near = (a, b) => Math.abs(a - b) <= 1e-12;

test(
  "X-ray tube output and events agree across CLI, Wasm_Build, and Sim_Worker",
  { skip, timeout: 120000 },
  async (t) => {
    const { cli, wasm, worker } = await runCase(CASE);
    assert.ok(cli.hash);
    assert.equal(wasm.hash, cli.hash, "Wasm_Build hash differs from CLI");
    assert.equal(worker.hash, cli.hash, "Sim_Worker hash differs from CLI");
    assert.equal(
      particleReplyMismatch(
        CASE.commands,
        wasm.replies,
        worker.applied,
        cli.particleRefusals,
      ),
      null,
      "Electron_Gun command reply differs",
    );

    for (const [part, cliRows] of [
      ["births", cli.births],
      ["rays", cli.rays],
      ["interacts", cli.interacts],
    ]) {
      assert.ok(
        sameRows(decodeRows(wasm[part]), cliRows),
        `Wasm_Build ${part} differ`,
      );
      assert.ok(
        sameRows(decodeRows(worker[part]), cliRows),
        `Sim_Worker ${part} differ`,
      );
    }

    const photons = cli.births
      .filter((row) => row[2] === 0)
      .map((row) => row[3]);
    assert.ok(
      lineKev.every((line) => photons.some((energy) => near(energy, line))),
      "missing Cu Kα/Kβ output",
    );
    assert.ok(
      photons.some(
        (energy) =>
          energy < 100 && lineKev.every((line) => !near(energy, line)),
      ),
      "missing bremsstrahlung continuum output",
    );
    assert.ok(cli.rays.length > 0, "missing X-ray Photon_Rays");
    assert.ok(
      cli.interacts.some(
        (row) =>
          (row[1] === 1 || row[1] === 2) && row[3] === 1 && row[5] === 29,
      ),
      "missing electron interaction event on copper",
    );
    t.diagnostic(
      `${photons.length} photon births, ${cli.rays.length} Photon_Rays, ${cli.interacts.length} Interaction_Events`,
    );
  },
);
