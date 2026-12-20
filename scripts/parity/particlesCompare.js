/** Particle CLI parsing and cross-leg parity comparisons. */
import { PARTICLE_KINDS } from "../../src/sim/simProtocolLayout.js";
import { particleReply } from "../../src/sim/simCoreParticleCmds.js";
import { chunkRows, sameRows } from "./rows.js";

/** The rows of the `P` lines, in print order. @param {string} err */
export const cliParticles = (err) =>
  err
    .split("\n")
    .filter((l) => l.startsWith("P\t"))
    .map((l) => l.split("\t").slice(1))
    .map((c) => [
      Number(c[0]),
      Number(c[1]),
      PARTICLE_KINDS.indexOf(c[2]),
      ...c.slice(3).map(Number),
    ]);
/** `[frame, kind, reason]` of each refused particle, photon or beam Command. @param {string} err */
export const cliParticleRefusals = (err) =>
  [
    ...err.matchAll(
      /^\[(particle|beam|photon|electron)\] frame (\d+) (\S+)(?: (?:nm|keV))?: (\w+)$/gm,
    ),
  ].map((m) => [
    Number(m[2]),
    m[1] === "photon" ? "photon" : m[1] === "electron" ? "electron" : m[3],
    m[4],
  ]);
/** `[slot, particleId]` rows of a `get_born_atoms` read. @param {ArrayLike<number>} flat */
export const bornRows = (flat) => chunkRows(flat ?? [], 2);
/** `[slot, particleId]` of each `BORN` line after the run. @param {string} err */
export const cliBorn = (err) =>
  err
    .split("\n")
    .filter((l) => l.startsWith("BORN\t"))
    .map((l) => l.split("\t").slice(1).map(Number));
/** The first born-atom disagreement, or null. */
export function bornMismatch(rows, cliErr) {
  const cli = cliBorn(cliErr);
  return sameRows(rows, cli)
    ? null
    : `born atoms: leg ${JSON.stringify(rows)}, CLI ${JSON.stringify(cli)}`;
}
/** The first live-particle disagreement, or null. */
export function particleMismatch(rows, cliErr) {
  const cli = cliParticles(cliErr);
  if (sameRows(rows, cli)) return null;
  const k = rows.findIndex((r, i) => !sameRows([r], cli[i] ? [cli[i]] : []));
  const i = k < 0 ? Math.min(rows.length, cli.length) : k;
  return `particle row ${i} (${rows.length} vs ${cli.length} rows): ${rows[i]?.join(" ")} ≠ CLI ${cli[i]?.join(" ")}`;
}
/** The first spawn-reply disagreement of a case, or null. */
export function particleReplyMismatch(
  cmds,
  wasmReplies,
  workerReplies,
  cliRefusals,
) {
  const kinds = new Set([
    "particle",
    "emitPhoton",
    "emitElectron",
    "emitNucleon",
  ]);
  const spawns = cmds.map((m, i) => [m, i]).filter(([m]) => kinds.has(m.type));
  for (const [m, i] of spawns)
    if (workerReplies[i] !== particleReply(wasmReplies[i])) {
      const what =
        m.type === "emitPhoton"
          ? "photon"
          : m.type === "emitElectron"
            ? "electron"
            : `particle ${m.kind}`;
      return `command ${i} (${what}): worker ${workerReplies[i]}, Wasm_Build ${wasmReplies[i]}`;
    }
  const refused = spawns
    .sort((a, b) => a[0].atFrame - b[0].atFrame || a[1] - b[1])
    .filter(([, i]) => wasmReplies[i] < 0)
    .map(([m, i]) => [
      m.atFrame,
      m.type === "emitPhoton"
        ? "photon"
        : m.type === "emitElectron"
          ? "electron"
          : m.kind,
      particleReply(wasmReplies[i]),
    ]);
  return JSON.stringify(refused) === JSON.stringify(cliRefusals)
    ? null
    : `refused spawns: CLI ${JSON.stringify(cliRefusals)}, Wasm_Build ${JSON.stringify(refused)}`;
}
