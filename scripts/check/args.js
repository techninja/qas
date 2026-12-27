/**
 * Check_Command argument parsing (split from scripts/check.js).
 * @module scripts/check/args
 */
import { DEFAULT_TIMEOUT_MS } from './run.js';

/**
 * Parse CLI arguments.
 * @param {string[]} argv - Arguments after the script name.
 * @returns {{ stages: string[], quick: boolean, timeoutMs: number }}
 * @throws {Error} On an unknown option or a bad `--timeout` value.
 */
export function parseArgs(argv) {
  /** @type {string[]} */
  const stages = [];
  let quick = false;
  let timeoutMs = DEFAULT_TIMEOUT_MS;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--quick') quick = true;
    else if (a === '--timeout' || a.startsWith('--timeout=')) {
      const v = a === '--timeout' ? argv[++i] : a.slice('--timeout='.length);
      const s = Number(v);
      if (!Number.isFinite(s) || s <= 0)
        throw new Error(`--timeout needs a positive number of seconds, got: ${v}`);
      timeoutMs = s * 1000;
    } else if (a.startsWith('-'))
      throw new Error(`Unknown option: ${a}. Options: --quick, --timeout <seconds>`);
    else stages.push(a);
  }
  return { stages, quick, timeoutMs };
}
