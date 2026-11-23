/**
 * Unit tests for the Toolchain_Doctor (read-only report and exit codes).
 * Validates: Requirements 1.6, 2.2, 2.3, 2.4
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { doctorReport, formatLine, pathHint, probeAll, requirement, runDoctor } from './doctor.js';

/** @returns {import('./plan.js').ToolSpec[]} */
function fakeSpecs() {
  return [
    {
      name: 'alpha',
      probe: { bin: 'alpha', args: ['--version'] },
      regex: /alpha (\d+)\.(\d+)\.(\d+)/,
      minimum: '1.2.0',
      install: { bin: 'get-alpha', args: ['-y'] },
      deps: [],
    },
    {
      name: 'beta-tool',
      probe: { bin: 'beta', args: ['--version'] },
      regex: /beta (\d+)\.(\d+)\.(\d+)/,
      minimum: '2.0.0',
      exact: true,
      install: { bin: 'get-beta', args: ['install'], cwd: 'sub' },
      deps: ['alpha'],
    },
    {
      name: 'gamma',
      probe: { bin: 'gamma', args: ['list'] },
      regex: null,
      match: /^gamma-target$/m,
      minimum: null,
      install: null,
      hint: 'Install gamma by hand.',
      deps: [],
    },
  ];
}

/** Fake probe answering from a bin -> output table; unknown bins are missing. */
function fakeProbe(outputs, calls = []) {
  return (cmd) => {
    calls.push(cmd);
    return cmd.bin in outputs
      ? { ok: true, output: outputs[cmd.bin] }
      : { ok: false, output: `${cmd.bin}: not found` };
  };
}

const ALL_OK = { alpha: 'alpha 1.3.0', beta: 'beta 2.0.0', gamma: 'other\ngamma-target\n' };

test('requirement describes minimum, pinned, any version and presence', () => {
  const [a, b, g] = fakeSpecs();
  assert.equal(requirement(a), '>= 1.2.0');
  assert.equal(requirement(b), 'pinned 2.0.0');
  assert.equal(requirement(g), 'present');
  assert.equal(requirement({ ...a, minimum: null }), 'any version');
});

test('formatLine shows mark, padded name, version and verdict', () => {
  const [a] = fakeSpecs();
  assert.equal(
    formatLine(a, { name: 'alpha', present: true, version: '1.3.0', satisfies: true }, 9),
    'ok   alpha      1.3.0       >= 1.2.0 (satisfied)',
  );
  assert.equal(
    formatLine(a, { name: 'alpha', present: true, version: '1.0.0', satisfies: false }, 9),
    'FAIL alpha      1.0.0       >= 1.2.0 (not satisfied)',
  );
  assert.equal(
    formatLine(a, { name: 'alpha', present: false, version: null, satisfies: false }, 9),
    'FAIL alpha      missing     >= 1.2.0 (required)',
  );
});

test('doctorReport exits 0 when every tool is satisfied', () => {
  const specs = fakeSpecs();
  const { lines, exitCode } = doctorReport(specs, probeAll(specs, fakeProbe(ALL_OK)));
  assert.equal(exitCode, 0);
  assert.equal(lines.length, specs.length + 2);
  assert.ok(lines.slice(0, 3).every((l) => l.startsWith('ok  ')));
  assert.equal(lines.at(-1), 'All required tools are present.');
});

test('doctorReport exits 1 and lists the install command of each failing tool', () => {
  const specs = fakeSpecs();
  const statuses = probeAll(specs, fakeProbe({ alpha: 'alpha 1.3.0', beta: 'beta 2.1.0' }));
  const { lines, exitCode } = doctorReport(specs, statuses);
  assert.equal(exitCode, 1);
  const text = lines.join('\n');
  assert.match(lines[1], /^FAIL beta-tool +2\.1\.0 +pinned 2\.0\.0 \(not satisfied\)$/);
  assert.match(lines[2], /^FAIL gamma +missing +present \(required\)$/);
  assert.ok(text.includes('  beta-tool: (cd sub && get-beta install)'));
  assert.ok(text.includes('  gamma: Install gamma by hand.'));
  assert.ok(!text.includes('get-alpha'), 'satisfied tool is not listed');
  assert.ok(text.includes('npm run toolchain:install'));
});

test('runDoctor runs only probe commands and returns the report exit code', () => {
  const specs = fakeSpecs();
  const calls = [];
  const logged = [];
  const env = { PATH: '', CARGO_HOME: join(tmpdir(), 'qas-no-such-cargo') };
  const code = runDoctor({
    specs,
    probe: fakeProbe({ alpha: 'alpha 1.0.0' }, calls),
    log: (l) => logged.push(l),
    env,
  });
  assert.equal(code, 1);
  assert.deepEqual(
    calls,
    specs.map((s) => s.probe),
  );
  assert.ok(logged.some((l) => l.startsWith('FAIL alpha')));

  const ok = runDoctor({ specs, probe: fakeProbe(ALL_OK), log: () => {}, env });
  assert.equal(ok, 0);
});

test('doctor module never spawns processes or installs on its own', () => {
  const src = readFileSync(new URL('./doctor.js', import.meta.url), 'utf8');
  assert.ok(!/child_process/.test(src), 'doctor.js must not import child_process');
  assert.ok(!/runStep|runSteps|spawnSync/.test(src));
});

test('pathHint prints the cargo PATH line only when rustup is found solely in cargo bin', () => {
  const home = mkdtempSync(join(tmpdir(), 'qas-cargo-'));
  try {
    const bin = join(home, 'bin');
    mkdirSync(bin);
    const rustup = join(bin, 'rustup');
    writeFileSync(rustup, '#!/bin/sh\nexit 0\n');
    chmodSync(rustup, 0o755);

    const hint = pathHint({ CARGO_HOME: home, PATH: '/nonexistent-dir' });
    assert.ok(hint);
    assert.ok(hint.includes(bin));
    assert.ok(hint.includes('export PATH="$HOME/.cargo/bin:$PATH"'));

    assert.equal(
      pathHint({ CARGO_HOME: home, PATH: `/nonexistent-dir:${bin}` }),
      null,
      'already on PATH',
    );
    rmSync(rustup);
    assert.equal(pathHint({ CARGO_HOME: home, PATH: '/nonexistent-dir' }), null, 'rustup absent');
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
