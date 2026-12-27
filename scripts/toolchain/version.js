/**
 * Version parsing and comparison for Required_Tools (pure).
 * @module scripts/toolchain/version
 */

/** @typedef {{ major: number, minor: number, patch: number }} Version */

/**
 * Extract a version triple from probe output.
 * The regex must capture major, minor and (optionally) patch as groups 1–3.
 * @param {string} text - Probe output.
 * @param {RegExp} regex - Pattern with numeric capture groups.
 * @returns {Version | null}
 */
export function parseVersion(text, regex) {
  if (typeof text !== 'string' || !regex) return null;
  const m = text.match(regex);
  if (!m || m[1] === undefined || m[2] === undefined) return null;
  const [major, minor, patch] = [m[1], m[2], m[3] ?? '0'].map(Number);
  if (![major, minor, patch].every(Number.isSafeInteger)) return null;
  return { major, minor, patch };
}

/**
 * Lexicographic comparison of version triples.
 * @param {Version} a
 * @param {Version} b
 * @returns {-1 | 0 | 1}
 */
export function compareVersions(a, b) {
  for (const k of ['major', 'minor', 'patch']) {
    if (a[k] < b[k]) return -1;
    if (a[k] > b[k]) return 1;
  }
  return 0;
}

/**
 * Format a version triple as `major.minor.patch`.
 * @param {Version | null} v
 * @returns {string | null}
 */
export function formatVersion(v) {
  return v ? `${v.major}.${v.minor}.${v.patch}` : null;
}

/** Plain `x.y.z` (optionally `^`/`~`/`v` prefixed) pattern for minimum strings. */
export const SEMVER_RE = /^[\^~v=]*(\d+)\.(\d+)(?:\.(\d+))?/;
