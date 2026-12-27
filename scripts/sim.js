#!/usr/bin/env node
/**
 * `npm run sim -- <qas_sim args>`: build the release `qas_sim` CLI_Harness
 * and run it from the repo root with stdio passed through.
 *
 * Builds via `scripts/lib/cli.js`, so cargo runs inside `wasm-kernel/` (the
 * pinned `rust-toolchain.toml` applies) and resolves through `$CARGO_HOME/bin`
 * even when `~/.cargo/bin` is not on PATH.
 * @module scripts/sim
 */
import { spawnSync } from 'node:child_process';
import { buildCli } from './lib/cli.js';
import { ROOT, childEnv } from './toolchain/probe.js';

let bin;
try {
  bin = await buildCli();
} catch (err) {
  console.error(/** @type {Error} */ (err).message);
  process.exit(1);
}
const r = spawnSync(bin, process.argv.slice(2), { cwd: ROOT, env: childEnv(), stdio: 'inherit' });
if (r.error) console.error(`qas_sim: ${r.error.message}`);
process.exitCode = r.status ?? 1;
