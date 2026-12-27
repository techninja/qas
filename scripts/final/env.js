/** Shared deterministic environment for every final-check wrapper. */
export const FINAL_ENV = Object.freeze({
  CI: '1',
  FORCE_COLOR: '0',
  CARGO_TERM_COLOR: 'never',
  CARGO_INCREMENTAL: '0',
  TZ: 'UTC',
  LANG: 'C',
  LC_ALL: 'C',
});

/** Variables whose ambient values can select, seed, or debug only part of a suite. */
export const CLEARED_ENV = Object.freeze([
  'QAS_ALLOC_TRACE',
  'QAS_DIAG_PRESETS',
  'QAS_FORCE_CELL_ERROR',
  'QAS_GOLDEN_CONFIG',
  'QAS_NODE_TEST_SHARD',
  'QAS_P3_SEED',
  'QAS_P6_SEED',
  'QAS_PHYSICS_DEBUG',
  'QAS_SIM_BIN',
  'QAS_SIM_PREBUILT',
]);

/** Build a clean final-check environment without changing the caller. */
export function finalEnv(base = process.env, overrides = {}, unset = []) {
  const env = { ...base, ...FINAL_ENV };
  for (const key of [...CLEARED_ENV, ...unset]) delete env[key];
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined || value === null) delete env[key];
    else env[key] = String(value);
  }
  return env;
}
