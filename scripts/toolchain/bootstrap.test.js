/**
 * Unit tests for the Toolchain_Bootstrap with injected probe and spawn.
 * Nothing is installed: every install command goes to a fake spawn.
 * Validates: Requirements 1.1, 1.4, 1.5, 1.6
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PATH_LINE, finalTable, runBootstrap, runStep, runSteps } from './bootstrap.js';
import { probeAll } from './doctor.js';
import { KERNEL_DIR, parseChannel, readChannel, requiredTools } from './tools.js';
import { ROOT } from './probe.js';

/** Absolute, executable binary used as the install command; the fake spawn never runs it. */
const BIN = process.execPath;
const ENV = { PATH: '', CARGO_HOME: '/nonexistent-cargo-home', CI: '1' };

/** @returns {import('./plan.js').ToolSpec[]} */
function fakeSpecs() {
  return [
    {
      name: 'rustup',
      probe: { bin: 'rustup', args: ['--version'] },
      regex: /rustup (\d+)\.(\d+)\.(\d+)/,
      minimum: '1.28.0',
      install: { bin: BIN, args: ['install-rustup'] },
      deps: [],
    },
    {
      name: 'wasm-pack',
      probe: { bin: 'wasm-pack', args: ['--version'] },
      regex: /wasm-pack (\d+)\.(\d+)\.(\d+)/,
      minimum: '0.13.1',
      install: { bin: BIN, args: ['install-wasm-pack'] },
      deps: ['rustup'],
    },
  ];
}

/** Simulated machine: probes read `state`; successful installs add to it. */
function fakeMachine(state, { failOn = null, status = 2 } = {}) {
  const spawned = [];
  const versions = {
    'install-rustup': ['rustup', 'rustup 1.28.2'],
    'install-wasm-pack': ['wasm-pack', 'wasm-pack 0.13.1'],
  };
  const probe = (cmd) =>
    cmd.bin in state ? { ok: true, output: state[cmd.bin] } : { ok: false, output: 'not found' };
  const spawn = (bin, args, opts) => {
    spawned.push({ bin, args, opts });
    if (args[0] === failOn) return { status, signal: null };
    const [name, out] = versions[args[0]];
    state[name] = out;
    return { status: 0, signal: null };
  };
  return { probe, spawn, spawned };
}

test('finalTable lists every tool with its version and exits 0 when all satisfied', () => {
  const specs = fakeSpecs();
  const statuses = probeAll(
    specs,
    fakeMachine({ rustup: 'rustup 1.28.2', 'wasm-pack': 'wasm-pack 0.13.1' }).probe,
  );
  const { lines, exitCode } = finalTable(specs, statuses);
  assert.equal(exitCode, 0);
  assert.deepEqual(lines, [
    '',
    'Toolchain:',
    'ok   rustup     1.28.2      >= 1.28.0 (satisfied)',
    'ok   wasm-pack  0.13.1      >= 0.13.1 (satisfied)',
    '',
    'All required tools are present.',
  ]);
});

test('finalTable exits 1 and names tools still unsatisfied', () => {
  const specs = fakeSpecs();
  const statuses = probeAll(specs, fakeMachine({ rustup: 'rustup 1.28.2' }).probe);
  const { lines, exitCode } = finalTable(specs, statuses);
  assert.equal(exitCode, 1);
  assert.equal(lines.at(-1), 'Still unsatisfied after install: wasm-pack');
});

test('runStep runs non-interactively and reports exit code on failure', () => {
  const step = {
    tool: 'wasm-pack',
    install: { bin: BIN, args: ['install-wasm-pack'], cwd: 'sub' },
  };
  const m = fakeMachine({}, { failOn: 'install-wasm-pack', status: 101 });
  const r = runStep(step, { spawn: m.spawn, env: ENV, root: '/repo' });
  assert.deepEqual(r, {
    ok: false,
    command: `(cd sub && ${BIN} install-wasm-pack)`,
    reason: 'exit code 101',
  });
  const { opts } = m.spawned[0];
  assert.equal(opts.stdio[0], 'ignore', 'stdin is closed so no prompt can block');
  assert.equal(opts.cwd, '/repo/sub');
  assert.equal(opts.env.RUSTUP_INIT_SKIP_PATH_CHECK, 'yes');
});

test('runStep reports a missing install binary and a manual-only tool', () => {
  const spawn = () => assert.fail('must not spawn');
  const missing = runStep(
    { tool: 'x', install: { bin: 'qas-no-such-bin', args: [] } },
    { spawn, env: ENV },
  );
  assert.equal(missing.ok, false);
  assert.equal(missing.reason, 'qas-no-such-bin: not found');
  const manual = runStep(
    { tool: 'node', install: null, hint: 'Install Node.js' },
    { spawn, env: ENV },
  );
  assert.deepEqual(manual, {
    ok: false,
    command: '(manual install required)',
    reason: 'Install Node.js',
  });
});

test('runSteps stops at the first failing step with exit code 1 and the failing command', () => {
  const specs = fakeSpecs();
  const steps = specs.map((s) => ({ tool: s.name, install: s.install }));
  const m = fakeMachine({}, { failOn: 'install-rustup', status: 7 });
  const logged = [];
  const r = runSteps(steps, { spawn: m.spawn, env: ENV, log: (l) => logged.push(l) });
  assert.equal(r.exitCode, 1);
  assert.deepEqual(r.installed, []);
  assert.deepEqual(r.failed, {
    tool: 'rustup',
    command: `${BIN} install-rustup`,
    reason: 'exit code 7',
  });
  assert.equal(m.spawned.length, 1, 'later steps are not attempted');
  assert.ok(logged.includes('FAILED to install rustup'));
  assert.ok(logged.includes(`  command: ${BIN} install-rustup`));
  assert.ok(logged.includes('  reason:  exit code 7'));
});

test('runSteps prints the cargo PATH line after installing rustup', () => {
  const [rustup] = fakeSpecs();
  const logged = [];
  const r = runSteps([{ tool: 'rustup', install: rustup.install }], {
    spawn: fakeMachine({}).spawn,
    env: ENV,
    log: (l) => logged.push(l),
  });
  assert.equal(r.exitCode, 0);
  assert.equal(PATH_LINE, 'export PATH="$HOME/.cargo/bin:$PATH"');
  assert.ok(logged.some((l) => l.includes(PATH_LINE)));
});

test('runBootstrap installs missing tools in order, re-probes and prints the table', () => {
  const m = fakeMachine({});
  const logged = [];
  const code = runBootstrap({
    specs: fakeSpecs(),
    probe: m.probe,
    spawn: m.spawn,
    env: ENV,
    log: (l) => logged.push(l),
  });
  assert.equal(code, 0);
  assert.deepEqual(
    m.spawned.map((s) => s.args[0]),
    ['install-rustup', 'install-wasm-pack'],
  );
  assert.ok(logged.includes('ok   rustup     1.28.2      >= 1.28.0 (satisfied)'));
  assert.ok(logged.includes('ok   wasm-pack  0.13.1      >= 0.13.1 (satisfied)'));
  assert.ok(logged.at(-1).includes(PATH_LINE));

  const again = fakeMachine({ rustup: 'rustup 1.28.2', 'wasm-pack': 'wasm-pack 0.13.1' });
  assert.equal(
    runBootstrap({
      specs: fakeSpecs(),
      probe: again.probe,
      spawn: again.spawn,
      env: ENV,
      log: () => {},
    }),
    0,
  );
  assert.equal(again.spawned.length, 0, 'second run installs nothing');
});

test('runBootstrap exits 1 when an install step fails', () => {
  const m = fakeMachine({}, { failOn: 'install-wasm-pack' });
  const logged = [];
  const code = runBootstrap({
    specs: fakeSpecs(),
    probe: m.probe,
    spawn: m.spawn,
    env: ENV,
    log: (l) => logged.push(l),
  });
  assert.equal(code, 1);
  assert.ok(logged.includes('FAILED to install wasm-pack'));
  assert.ok(!logged.includes('Toolchain:'), 'no final table after a failure');
});

test('rust-toolchain.toml pins a channel and names the wasm32 target', () => {
  const text = readFileSync(join(ROOT, KERNEL_DIR, 'rust-toolchain.toml'), 'utf8');
  const channel = parseChannel(text);
  assert.match(channel ?? '', /^\d+\.\d+(\.\d+)?$/);
  assert.equal(readChannel(ROOT), channel);
  assert.match(text, /^\s*targets\s*=\s*\[[^\]]*"wasm32-unknown-unknown"[^\]]*\]/m);

  const tools = requiredTools({ root: ROOT });
  const rust = tools.find((t) => t.name === 'rust toolchain');
  assert.equal(rust?.minimum, channel);
  assert.equal(rust?.exact, true);
  const wasm = tools.find((t) => t.name === 'wasm32 target');
  assert.deepEqual(wasm?.install?.args, ['target', 'add', 'wasm32-unknown-unknown']);
});

test('parseChannel returns null when no channel is set', () => {
  assert.equal(parseChannel('[toolchain]\nprofile = "minimal"\n'), null);
  assert.equal(parseChannel('[toolchain]\n  channel = "stable"\n'), 'stable');
});
