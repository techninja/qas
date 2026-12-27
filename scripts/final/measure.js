import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, extname, join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { ROOT } from './runner.js';

export const CHECKPOINTS = Object.freeze({ checkpoint8: '1d78adb', checkpoint12: 'a84ac77' });
export const CEILING = 2 * 1024 * 1024;
export const SIZE_PATHS = Object.freeze([
  'src/vendor/wasm-kernel/wasm_kernel_bg.wasm',
  'src/vendor/wasm-kernel/wasm_kernel.js',
  'wasm-kernel/src/tables/nuclides_full.bin',
  'wasm-kernel/src/tables/nuclides_full.inc',
  'wasm-kernel/src/tables/nuclides.inc',
  'wasm-kernel/src/tables/ionization.inc',
  'wasm-kernel/src/tables/capture.inc',
  'wasm-kernel/src/tables/stopping.inc',
  'wasm-kernel/src/tables/spectra.inc',
  'wasm-kernel/src/tables/xray.inc',
  'src/data/nuclidesFull.json',
  'src/data/nuclides.js',
  'src/data/ionization.js',
  'src/data/ionizationZ1to59.js',
  'src/data/ionizationZ60to118.js',
  'src/data/stopping.js',
  'src/data/elementsAll.js',
  'src/data/elementsAllP1to5.js',
  'src/data/elementsAllP6to7.js',
  'reference/nuclides.full.v1.json',
  'reference/nuclides.subatomic.v1.json',
  'reference/ionization.subatomic.v1.json',
  'reference/capture.subatomic.v1.json',
  'reference/stopping.subatomic.v1.json',
  'reference/spectra.subatomic.v1.json',
  'reference/xray.subatomic.v1.json',
]);

function git(args, encoding = 'utf8') {
  const result = spawnSync('git', args, { cwd: ROOT, encoding, maxBuffer: 32 << 20 });
  if (result.status !== 0)
    throw new Error(`git ${args.join(' ')}: ${String(result.stderr).trim()}`);
  return result.stdout;
}

export function bytesAt(path, ref = null) {
  if (!ref) return readFileSync(join(ROOT, path));
  const result = spawnSync('git', ['show', `${ref}:${path}`], {
    cwd: ROOT,
    encoding: null,
    maxBuffer: 32 << 20,
  });
  return result.status === 0 ? result.stdout : null;
}

export function measureBytes(bytes, level) {
  if (!bytes) return null;
  if (level === 9) {
    const compressed = spawnSync('gzip', ['-9', '-c'], { input: bytes, encoding: null });
    if (compressed.status !== 0) throw new Error(`gzip -9: ${String(compressed.stderr).trim()}`);
    // Existing records gzip a file named `wasm_kernel_bg.wasm`; stdin omits
    // that 19-byte basename and its NUL terminator from the gzip header.
    return { bytes: bytes.length, gzip: compressed.stdout.length + 20 };
  }
  return { bytes: bytes.length, gzip: gzipSync(bytes).length };
}

export function delta(current, baseline) {
  return baseline
    ? { bytes: current.bytes - baseline.bytes, gzip: current.gzip - baseline.gzip }
    : null;
}

export function lineCount(text) {
  const trimmed = text.replace(/\s+$/u, '');
  return trimmed ? trimmed.split(/\r?\n/u).length : 0;
}

export function gateKind(path) {
  if (path.startsWith('.kiro/') || path.startsWith('.check/') || path.startsWith('src/vendor/'))
    return null;
  if (path.endsWith('.test.js')) return { kind: 'test', limit: 300 };
  if (path.endsWith('.js') || path.endsWith('.css')) return { kind: 'code', limit: 150 };
  if (extname(path) === '.md') return { kind: 'doc', limit: 500 };
  return null;
}

export function changedFiles(ref = CHECKPOINTS.checkpoint8) {
  const changed = git(['diff', '--name-only', '--diff-filter=ACMR', ref, '--']).trim().split('\n');
  const untracked = git(['ls-files', '--others', '--exclude-standard']).trim().split('\n');
  return [...new Set([...changed, ...untracked].filter(Boolean))].sort();
}

export function buildReport() {
  for (const ref of Object.values(CHECKPOINTS)) git(['rev-parse', '--verify', `${ref}^{commit}`]);
  const records = SIZE_PATHS.map((path) => {
    const level = path.endsWith('.wasm') ? 9 : null;
    const current = measureBytes(bytesAt(path), level);
    const checkpoint8 = measureBytes(bytesAt(path, CHECKPOINTS.checkpoint8), level);
    const checkpoint12 = measureBytes(bytesAt(path, CHECKPOINTS.checkpoint12), level);
    return {
      path,
      current,
      checkpoint8,
      checkpoint12,
      sinceCheckpoint8: delta(current, checkpoint8),
      sinceCheckpoint12: delta(current, checkpoint12),
    };
  });
  const files = changedFiles().flatMap((path) => {
    const gate = gateKind(path);
    const absolute = join(ROOT, path);
    if (!gate || !existsSync(absolute)) return [];
    const lines = lineCount(readFileSync(absolute, 'utf8'));
    return [{ path, ...gate, lines, ok: lines <= gate.limit }];
  });
  const lazy = records.find((row) => row.path === 'src/data/nuclidesFull.json').current.gzip;
  const wasm = records.find((row) => row.path.endsWith('.wasm')).current.gzip;
  return {
    checkpoints: CHECKPOINTS,
    gzip: 'gzip -9 for Wasm; Node zlib default for tables/pages',
    records,
    ceilings: {
      bytes: CEILING,
      wasm,
      lazyPageData: lazy,
      flags: [
        ...(wasm > CEILING ? ['Wasm_Build'] : []),
        ...(lazy > CEILING ? ['Lazy_Page_Data'] : []),
      ],
    },
    fileGate: {
      since: CHECKPOINTS.checkpoint8,
      files,
      violations: files.filter((file) => !file.ok),
    },
  };
}

export function writeReport(report) {
  const path = join(ROOT, '.check/final/size-file-gate.json');
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(report, null, 2)}\n`);
  return path;
}
