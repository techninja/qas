/**
 * Electron_Gun Command_Channel coverage (subatomic-expansion task 7.3; Req
 * 17.3, 18.3): energy and kind, frame-stamped order, refusals, and
 * Commands_File parity with the CLI.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as kernel from "../vendor/wasm-kernel/wasm_kernel.js";
import { createSimCore } from "./simCore.js";

const WASM = fileURLToPath(
  new URL("../vendor/wasm-kernel/wasm_kernel_bg.wasm", import.meta.url),
);
const BIN = fileURLToPath(
  new URL("../../wasm-kernel/target/release/qas_sim", import.meta.url),
);
const out = kernel.initSync({ module: readFileSync(WASM) });
const beam = { x: 300, y: 600, z: 0, dx: 2, dy: 0, dz: 0, ke: 100 };

function builder() {
  const core = createSimCore(kernel, () => out.memory);
  core.submit({ type: "loadScene", id: "atom_builder", idBase: 700 });
  const ask = (m) => {
    let result;
    core.submit(m, (v) => (result = v));
    return result;
  };
  return { core, ask };
}

test("emitElectron injects electron particles at the chosen energy in command order", () => {
  const { ask } = builder();
  assert.deepEqual(
    [
      ask({ type: "emitElectron", ...beam }),
      ask({ type: "emitElectron", ...beam, ke: 40 }),
    ],
    [0, 1],
  );
  const rows = ask({ type: "particles" });
  assert.deepEqual([rows[1], rows[5], rows[7], rows[11]], [1, 100, 1, 40]);
  assert.deepEqual(
    ask({ type: "eventLog" })
      .filter((e) => e.cmd.type === "emitElectron")
      .map((e) => [e.frame, e.cmd.ke]),
    [
      [0, 100],
      [0, 40],
    ],
  );
});

test("emitElectron names direction, energy and layer refusals", () => {
  const { ask } = builder();
  assert.equal(ask({ type: "emitElectron", ...beam, ke: 0 }), "badEnergy");
  assert.equal(ask({ type: "emitElectron", ...beam, dx: 0 }), "badDirection");
  ask({ type: "subatomic", on: false });
  assert.equal(ask({ type: "emitElectron", ...beam }), "layerOff");
});

test(
  "emitElectron Commands_File reaches CLI/Wasm/Worker parity",
  { skip: !existsSync(BIN) },
  () => {
    const { core, ask } = builder();
    const commands = [
      { atFrame: 1, type: "emitElectron", ...beam },
      { atFrame: 3, type: "emitElectron", ...beam, dx: 0.6, dy: 0.8, ke: 40 },
    ];
    for (const cmd of commands) core.submit(cmd);
    for (let i = 0; i < 5; i++) core.submit({ type: "step", n: 1 });
    const file = join(mkdtempSync(join(tmpdir(), "qas-7.3-")), "commands.json");
    writeFileSync(file, JSON.stringify(commands));
    const cli = spawnSync(
      BIN,
      ["atom_builder", "5", "--commands", file, "--no-timing", "--state-hash"],
      { encoding: "utf8" },
    );
    assert.equal(cli.status, 0, cli.stderr);
    assert.equal(
      cli.stderr.trim().split("\n").at(-1),
      `HASH\t${core.stateHash().toString(16).padStart(16, "0")}`,
    );
    assert.deepEqual(
      ask({ type: "eventLog" })
        .filter((e) => e.cmd.type === "emitElectron")
        .map((e) => e.frame),
      [1, 3],
    );
  },
);
