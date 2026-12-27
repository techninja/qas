/**
 * Property 2: Version parsing round trip and ordering.
 * **Validates: Requirements 2.1**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { parseVersion, compareVersions, formatVersion, requiredTools } from './tools.js';
import { SEMVER_RE } from './version.js';

const part = fc.nat({ max: 100_000 });
const triple = fc.tuple(part, part, part).map(([major, minor, patch]) => ({ major, minor, patch }));

/** Version-string formats each Required_Tool's probe emits, keyed by tool name. */
const FORMATS = {
  node: (v) => `v${formatVersion(v)}\n`,
  rustup: (v) => `rustup ${formatVersion(v)} (a1b2c3d 2025-03-04)\ninfo: active toolchain`,
  'rust toolchain': (v) => `rustc ${formatVersion(v)} (4eb161250 2025-03-15)`,
  'wasm-pack': (v) => `wasm-pack ${formatVersion(v)}`,
  'Playwright Chromium': (v) => `Chromium 136.0.7103.25\nVersion ${formatVersion(v)}`,
};

const versioned = requiredTools().filter((t) => t.regex);

test('every versioned tool has a format under test', () => {
  assert.deepEqual(versioned.map((t) => t.name).sort(), Object.keys(FORMATS).sort());
});

test('parseVersion round-trips a triple embedded in each tool format', () => {
  fc.assert(
    fc.property(fc.constantFrom(...versioned), triple, (tool, v) => {
      assert.deepEqual(parseVersion(FORMATS[tool.name](v), tool.regex), v);
    }),
    { numRuns: 300 },
  );
});

test('parseVersion round-trips minimum strings with optional range prefix', () => {
  fc.assert(
    fc.property(fc.constantFrom('', '^', '~', 'v', '='), triple, (prefix, v) => {
      const s = prefix + formatVersion(v);
      assert.deepEqual(parseVersion(s, SEMVER_RE), v);
      assert.equal(formatVersion(parseVersion(s, SEMVER_RE)), formatVersion(v));
    }),
  );
});

test('compareVersions agrees with lexicographic triple comparison', () => {
  const lex = (a, b) => {
    for (const k of ['major', 'minor', 'patch']) if (a[k] !== b[k]) return a[k] < b[k] ? -1 : 1;
    return 0;
  };
  const s3 = fc.nat(3);
  const small = fc.tuple(s3, s3, s3).map(([major, minor, patch]) => ({ major, minor, patch }));
  fc.assert(
    fc.property(fc.oneof(triple, small), fc.oneof(triple, small), (a, b) => {
      const c = compareVersions(a, b);
      assert.equal(c, lex(a, b));
      assert.equal(compareVersions(b, a), c === 0 ? 0 : -c);
      assert.equal(compareVersions(a, a), 0);
    }),
    { numRuns: 500 },
  );
});

test('examples: missing patch defaults to 0, garbage is null', () => {
  assert.deepEqual(parseVersion('^1.58', SEMVER_RE), { major: 1, minor: 58, patch: 0 });
  assert.equal(parseVersion('no version here', SEMVER_RE), null);
  assert.equal(parseVersion(undefined, SEMVER_RE), null);
  assert.equal(
    compareVersions({ major: 1, minor: 10, patch: 0 }, { major: 1, minor: 9, patch: 99 }),
    1,
  );
});
