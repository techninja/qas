/**
 * Radiation_Particle parity helpers (subatomic-expansion task 3.5): the
 * spawn script stays inside the run, a spawn is one `--particle` value and
 * one `wasm_spawn_particle` call, the P-line reader returns the kernel rows
 * bit for bit, a differing row or spawn reply is named, and the Property 6
 * generator spawns any kind inside the box; the fixed Scene_Beam_Switches
 * (task 15.5) map to each leg and their replies and `[beam]` lines compare.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fc from "fast-check";
import { cliCommand, workerCommand } from "./caseCommands.js";
import { wasmApply } from "./caseCommandsWasm.js";
import { particle } from "./compArb.js";
import { beam } from "./beamArb.js";
import { beamArg } from "./beams.js";
import * as pp from "./particles.js";
import * as sb from "./sceneBeams.js";

test("the spawn script stays inside the run and maps to each leg", () => {
  for (const frames of [1, 16, 300]) {
    const all = pp.particleScript(frames);
    // Task 3.32: the three nucleon beams follow the spawns.
    assert.deepEqual(
      all.slice(12, 15).map((b) => [b.type, b.kind, b.spectrum, b.count]),
      [
        ["emitNucleon", "neutron", "thermal", 3],
        ["emitNucleon", "neutron", "ambe", 2],
        ["emitNucleon", "proton", "mono", 2],
      ],
    );
    // Task 15.5: then the Scene_Beam_Switch off at 5/16 of the run and on at 9/16.
    const f = (/** @type {number} */ x) =>
      Math.min(frames - 1, Math.floor(x * frames));
    assert.deepEqual(all.slice(15), [{ atFrame: f(5 / 16), type: 'sceneBeam', on: false }, { atFrame: f(9 / 16), type: 'sceneBeam', on: true }]); // prettier-ignore
    assert.ok(all.every((p) => p.atFrame >= 0 && p.atFrame < frames));
    const s = all.slice(0, 12);
    assert.deepEqual(
      [s[6].kind, s[6].ke],
      ["proton", 2.53e-5],
      "a thermal proton that becomes H⁺",
    );
    // Task 3.9: an α at frame 0 that ionises, and the slow electron the H⁺ captures a frame later.
    assert.deepEqual(
      [s[7].kind, s[7].atFrame, s[8].kind],
      ["alpha", 0, "electron"],
    );
    assert.equal(s[8].atFrame, Math.min(frames - 1, s[6].atFrame + 1));
    // Task 3.23: the thermal neutron the lone ¹H captures at frame 0, after the α.
    assert.deepEqual(
      [s[9].kind, s[9].atFrame, s[9].ke, s[9].x],
      ["neutron", 0, 2.53e-5, 999.8],
    );
    // Task 3.24: the 20 MeV proton the ²H captures at frame 0, above its barrier.
    assert.deepEqual(
      [s[10].kind, s[10].atFrame, s[10].ke, s[10].dz],
      ["proton", 0, 2e4, 1],
    );
    // Task 3.27: a 20 keV positron that stops in the box and annihilates.
    assert.deepEqual([s[11].kind, s[11].ke], ["positron", 20]);
    assert.ok(
      s.every(
        (p) => p.atFrame >= 0 && p.atFrame < frames && p.type === "particle",
      ),
    );
  }
  const [n] = pp.particleScript(300);
  assert.equal(pp.particleArg(n), "18:neutron:400,1000,0:1,0.2,0:0.0000253");
  assert.deepEqual(pp.cliParticleArgs([n]), ['--particles', '--tracks', '--births', '--photolysis', '--particle', pp.particleArg(n)]); // prettier-ignore
  assert.deepEqual(
    cliCommand(n),
    n,
    "the Commands_File entry is the case command",
  );
  assert.deepEqual(workerCommand(n, 100), ['particle', { kind: 'neutron', x: 400, y: 1000, z: 0, dx: 1, dy: 0.2, dz: 0, ke: 2.53e-5 }]); // prettier-ignore
  const calls = [];
  const w = {
    wasm_spawn_particle: (...a) => (calls.push(a), 7),
    wasm_emit_nucleon: (...a) => (calls.push(a), 2),
  };
  assert.equal(wasmApply(w, n), 7);
  assert.deepEqual(calls, [[4, 400, 1000, 0, 1, 0.2, 0, 2.53e-5]]);
  // Task 3.32: a beam is one `--beam` value, the case command on the worker and the
  // Commands_File, and one `wasm_emit_nucleon` call.
  const [, , p] = pp.particleScript(300).slice(12);
  assert.equal(beamArg(p), "187:proton:5000:1500,600,0:-1,0.1,0:2");
  assert.deepEqual(pp.cliParticleArgs([p]), ['--particles', '--tracks', '--births', '--photolysis', '--beam', beamArg(p)]); // prettier-ignore
  const t = { ...p, kind: "neutron", spectrum: "thermal", ke: 0 };
  assert.match(beamArg(t), /^187:neutron:thermal:/);
  assert.deepEqual(
    [cliCommand(p), workerCommand(p, 100)[0]],
    [p, "emitNucleon"],
  );
  assert.equal(wasmApply(w, p), 2);
  assert.equal(wasmApply(w, { ...t, kind: "muon", spectrum: "fast" }), 2);
  assert.deepEqual(calls.slice(1), [
    [5, 1500, 600, 0, -1, 0.1, 0, 0, 5000, 2],
    [6, 1500, 600, 0, -1, 0.1, 0, 255, 0, 2],
  ]);
  // Task 15.5: a switch is one `--scene-beam` value, the case command on the worker and the
  // Commands_File, and one `wasm_scene_beam` call, which says whether the scene has a beam.
  const [off] = pp.particleScript(300).slice(15);
  assert.deepEqual(pp.cliParticleArgs([off]), ['--particles', '--tracks', '--births', '--photolysis', '--scene-beam', '93:off']); // prettier-ignore
  assert.deepEqual(
    [cliCommand(off), workerCommand(off, 100)],
    [off, ["sceneBeam", { on: false }]],
  );
  const sw = {
    wasm_scene_beam: (/** @type {boolean} */ on) => (calls.push([on]), true),
  };
  assert.deepEqual([pp.wasmSpawn(sw, off), wasmApply(sw, { ...off, on: true }), calls.slice(3)], [true, true, [[false], [true]]]); // prettier-ignore
});

test("the Scene_Beam_Switch replies and [beam] lines agree, or the first difference is named", () => {
  const cmds = [
    { atFrame: 4, type: "sceneBeam", on: true },
    { atFrame: 1, type: "spark" },
    { atFrame: 2, type: "sceneBeam", on: false },
  ];
  const lines = sb.cliSceneBeams('[beam] frame 2 alpha: badKind\n[beam] frame=2 on=false\nHASH\t0\n[beam] frame=4 on=true\n'); // prettier-ignore
  assert.deepEqual(lines, [[2, false], [4, true]]); // prettier-ignore
  const worker = [
    { on: true, beam: true },
    "ignition",
    { on: false, beam: true },
  ];
  assert.equal(
    sb.sceneBeamReplyMismatch(cmds, [true, true, true], worker, lines, true),
    null,
  );
  assert.match(sb.sceneBeamReplyMismatch(cmds, [true, true, false], worker, lines, true), /command 2/); // prettier-ignore
  assert.match(sb.sceneBeamReplyMismatch(cmds, [true, true, true], worker, lines.slice(1), true), /\[beam\] lines/); // prettier-ignore
  const none = [{ on: true, beam: false }, "spark", { on: false, beam: false }];
  assert.equal(
    sb.sceneBeamReplyMismatch(cmds, [false, true, false], none, lines, false),
    null,
  );
  fc.assert(
    fc.property(sb.sceneBeams(30), (list) => {
      assert.ok(list.length <= 3);
      for (const m of list) assert.ok(m.type === 'sceneBeam' && m.atFrame >= 0 && m.atFrame < 30 && typeof m.on === 'boolean'); // prettier-ignore
    }),
    { numRuns: 100 },
  );
  assert.deepEqual([sb.hasBeam({ ignition: { type: 'beam' } }), sb.hasBeam({ ignition: null })], [true, false]); // prettier-ignore
});

test("the P lines read back to the kernel rows and a difference is named", () => {
  const rows = pp.particleRows(
    3,
    [0, 4, 400.5, 1000, -0, 2.53e-5, 5, 3, 1e-310, 2, 3, 5000],
  );
  assert.equal(rows.length, 2);
  const err = [
    "P\t3\t0\tneutron\t4.005e2\t1e3\t-0e0\t2.53e-5",
    "[particle] frame 2 alpha: layerOff",
    "[beam] frame 2 electron: badKind",
    "[photon] frame 2 589 nm: layerOff",
    "[electron] frame 3 100 keV: full",
    "P\t3\t5\talpha\t1e-310\t2e0\t3e0\t5e3",
    "[particles] spawned=2 dropped=0 escaped=0 live=2 segments=2 wraps=0 settled=0 no_slot=0",
  ].join("\n");
  assert.deepEqual(pp.cliParticles(err), rows);
  assert.equal(pp.particleMismatch(rows, err), null);
  assert.deepEqual(pp.cliParticleRefusals(err), [[2, 'alpha', 'layerOff'], [2, 'electron', 'badKind'], [2, 'photon', 'layerOff'], [3, 'electron', 'full']]); // prettier-ignore
  const moved = [rows[0], [3, 5, 3, 1e-310, 2, 3.0000000000000004, 5000]];
  assert.match(
    pp.particleMismatch(moved, err),
    /^particle row 1 \(2 vs 2 rows\)/,
  );
  assert.match(
    pp.particleMismatch([rows[0], [...rows[1].slice(0, 4), 0, 3, 5000]], err),
    /particle row 1/,
  );
});

test("the BORN lines read back to the kernel-born rows and a difference is named (task 3.21)", () => {
  const err = ['[particles] spawned=3 dropped=0 escaped=1 live=0 segments=9 wraps=0 settled=2 no_slot=0', 'BORN\t7\t2', 'BORN\t9\t5'].join('\n'); // prettier-ignore
  const rows = pp.bornRows([7, 2, 9, 5]);
  assert.deepEqual(rows, [[7, 2], [9, 5]]); // prettier-ignore
  assert.deepEqual(pp.cliBorn(err), rows);
  assert.equal(pp.bornMismatch(rows, err), null);
  assert.match(
    pp.bornMismatch([[7, 2]], err),
    /^born atoms: leg \[\[7,2\]\], CLI \[\[7,2\],\[9,5\]\]$/,
  );
  assert.deepEqual([pp.bornRows([]), pp.cliBorn("")], [[], []]);
});

test("spawn replies agree on every leg, or the first difference is named", () => {
  const s = (atFrame, kind) => ({ atFrame, type: "particle", kind });
  const cmds = [
    s(4, "alpha"),
    { atFrame: 1, type: "subatomic", on: true },
    s(0, "photon"),
    s(4, "neutron"),
  ];
  const wasm = [1, true, -5, -6];
  const cli = [[0, 'photon', 'layerOff'], [4, 'neutron', 'full']]; // prettier-ignore
  assert.equal(
    pp.particleReplyMismatch(cmds, wasm, [1, true, "layerOff", "full"], cli),
    null,
  );
  assert.match(pp.particleReplyMismatch(cmds, wasm, [0, true, 'layerOff', 'full'], cli), /command 0 \(particle alpha\)/); // prettier-ignore
  assert.match(
    pp.particleReplyMismatch(cmds, wasm, [1, true, "layerOff", "full"], []),
    /refused spawns/,
  );
  // Task 5.12: Photon_Source replies use the same id/reason mapping and `[photon]` line.
  const photons = [
    ...cmds,
    { atFrame: 3, type: "emitPhoton", wavelength: 589 },
  ];
  const photonCli = [cli[0], [3, "photon", "layerOff"], cli[1]];
  assert.equal(pp.particleReplyMismatch(photons, [...wasm, -5], [1, true, 'layerOff', 'full', 'layerOff'], photonCli), null); // prettier-ignore
  assert.match(pp.particleReplyMismatch(photons, [...wasm, 8], [1, true, 'layerOff', 'full', 7], cli), /command 4 \(photon\)/); // prettier-ignore
  // Task 7.3: Electron_Gun replies use the same id/reason mapping and `[electron]` line.
  const electrons = [...cmds, { atFrame: 3, type: "emitElectron", ke: 100 }];
  const electronCli = [cli[0], [3, "electron", "layerOff"], cli[1]];
  assert.equal(pp.particleReplyMismatch(electrons, [...wasm, -5], [1, true, 'layerOff', 'full', 'layerOff'], electronCli), null); // prettier-ignore
  assert.match(pp.particleReplyMismatch(electrons, [...wasm, 8], [1, true, 'layerOff', 'full', 7], cli), /command 4 \(electron\)/); // prettier-ignore
  // Task 3.32: a beam replies its count; a refused one is a `[beam]` line.
  const beams = [...cmds, { atFrame: 5, type: 'emitNucleon', kind: 'alpha' }, { atFrame: 6, type: 'emitNucleon', kind: 'proton' }]; // prettier-ignore
  const both = [...cli, [5, "alpha", "badKind"]];
  assert.equal(pp.particleReplyMismatch(beams, [...wasm, -1, 3], [1, true, 'layerOff', 'full', 'badKind', 3], both), null); // prettier-ignore
  assert.match(pp.particleReplyMismatch(beams, [...wasm, -1, 3], [1, true, 'layerOff', 'full', 'badKind', 2], both), /command 5/); // prettier-ignore
});

test("the beam generator emits nucleons (and now and then another kind) inside the box", () => {
  const kinds = new Set();
  fc.assert(
    fc.property(beam({ box: [2000, 1200] }, 50), (m) => {
      assert.equal(m.type, "emitNucleon");
      assert.ok(
        m.atFrame >= 0 && m.atFrame < 50 && m.count >= 0 && m.count <= 6,
      );
      assert.ok(
        m.x >= 0 &&
          m.x <= 2000 &&
          m.y >= 0 &&
          m.y <= 1200 &&
          Math.abs(m.z) <= 100,
      );
      assert.ok(['mono', 'thermal', 'ambe'].includes(m.spectrum) && m.ke >= 0 && m.ke <= 2e4 * (1 + 1e-12)); // prettier-ignore
      assert.ok([m.dx, m.dy, m.dz].every(Number.isFinite));
      kinds.add(m.kind);
    }),
    { numRuns: 300 },
  );
  assert.ok(
    kinds.has("neutron") && kinds.has("proton") && kinds.size > 2,
    [...kinds].join(),
  );
});

test("the generator spawns any kind inside the box with a finite energy", () => {
  const sc = { box: [2000, 1200] };
  fc.assert(
    fc.property(particle(sc, 50), (m) => {
      assert.equal(m.type, "particle");
      assert.ok(m.atFrame >= 0 && m.atFrame < 50);
      assert.ok(
        m.x >= 0 &&
          m.x <= 2000 &&
          m.y >= 0 &&
          m.y <= 1200 &&
          Math.abs(m.z) <= 100,
      );
      assert.ok(m.ke >= 1e-5 * (1 - 1e-12) && m.ke <= 1e4 * (1 + 1e-12));
      assert.ok([m.dx, m.dy, m.dz].every(Number.isFinite));
    }),
    { numRuns: 200 },
  );
});
