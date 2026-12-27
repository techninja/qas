/**
 * Guard: no shell-string spawn of a Rust/Wasm toolchain binary.
 *
 * A shell resolves `wasm-pack`, `cargo`, `rustc` and `rustup` through PATH,
 * which may lack `$CARGO_HOME/bin`; those binaries must go through
 * `resolveBin` / `childEnv` with `shell: false`. The scanner flags every
 * `exec(`, `execSync(`, Clearstack `runExtCmd(` or `shell: true` call in
 * `scripts/**\/*.js` and `clearstack.spec.js` whose command string invokes one
 * of them by name, i.e. as the command word of a pipeline segment (after
 * `VAR=x` assignments and wrappers such as `env`, or inside `sh -c "…"`).
 *
 * Installer commands: the rustup installer (`scripts/toolchain/tools.js`,
 * run by `bootstrap.js`) is `sh -c "curl … https://sh.rustup.rs | sh -s …"`
 * spawned with `shell: false`. Its command words are `curl` and `sh`, so the
 * precise rule does not flag it and no allowlist is needed: the URL merely
 * contains the text "rustup", it does not invoke the binary.
 *
 * Validates: Requirements 1.2, 1.3, 1.4
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { basename, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT } from './probe.js';

const SELF = fileURLToPath(import.meta.url);
const TOOLS = new Set(['wasm-pack', 'cargo', 'rustc', 'rustup']);
/** Identifier names that hold a toolchain binary path (e.g. `${cargo}`). */
const TOOL_IDENT = /^(?:wasmPack|wasm_pack|cargo|rustc|rustup)\w*$/i;
/** Command prefixes that run the next word as the command. */
const WRAPPERS = new Set([
  'env',
  'exec',
  'command',
  'time',
  'nice',
  'nohup',
  'sudo',
  'xargs',
  'npx',
]);
const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash']);

/**
 * Blank whole-line comments (JSDoc and `//`) so prose is not scanned;
 * newlines are kept so line numbers stay correct.
 * @param {string} src
 */
function blankCommentLines(src) {
  return src
    .split('\n')
    .map((l) => (/^\s*(\/\/|\/\*|\*)/.test(l) ? '' : l))
    .join('\n');
}

/**
 * Index just past the `)` matching the `(` at `open`, skipping string bodies.
 * @param {string} src
 * @param {number} open
 */
function matchParen(src, open) {
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    const c = src[i];
    if (c === "'" || c === '"' || c === '`') {
      for (i++; i < src.length && src[i] !== c; i++) if (src[i] === '\\') i++;
    } else if (c === '(') depth++;
    else if (c === ')' && --depth === 0) return i + 1;
  }
  return src.length;
}

/**
 * Source of the first top-level argument of a call text `(a, b, …)`.
 * @param {string} call
 */
function firstArg(call) {
  let depth = 0;
  for (let i = 1; i < call.length; i++) {
    const c = call[i];
    if (c === "'" || c === '"' || c === '`') {
      for (i++; i < call.length && call[i] !== c; i++) if (call[i] === '\\') i++;
    } else if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) {
      if (depth === 0) return call.slice(1, i);
      depth--;
    } else if (c === ',' && depth === 0) return call.slice(1, i);
  }
  return call.slice(1);
}

/**
 * Command string an argument expression evaluates to, as far as statically
 * known: literal text, same-file `const NAME = '…'` values, and `<expr>` for
 * template substitutions and other identifiers.
 * @param {string} arg
 * @param {Map<string, string>} consts
 */
function commandText(arg, consts) {
  let out = '';
  const re = /'((?:\\.|[^'\\])*)'|"((?:\\.|[^"\\])*)"|`((?:\\.|[^`\\])*)`|([A-Za-z_$][\w$.]*)/g;
  for (const m of arg.matchAll(re)) {
    if (m[3] !== undefined) out += m[3].replace(/\$\{([^}]*)\}/g, (_, e) => `<${e.trim()}>`);
    else if (m[4] !== undefined) out += consts.get(m[4]) ?? ` <${m[4]}> `;
    else out += m[1] ?? m[2];
  }
  return out;
}

/**
 * Toolchain binaries a shell command string invokes as a command word.
 * @param {string} cmd
 * @returns {string[]}
 */
export function invokedTools(cmd) {
  const hits = [];
  for (const segment of cmd.split(/\|\||&&|[|;&\n(){}]|\$\(/)) {
    const words = segment.trim().split(/\s+/).filter(Boolean);
    let i = 0;
    while (i < words.length && (/^\w+=/.test(words[i]) || WRAPPERS.has(words[i]))) i++;
    const word = (words[i] ?? '').replace(/^["']+|["']+$/g, '');
    if (!word) continue;
    const expr = /^<(.*)>$/.exec(word)?.[1];
    const name = expr !== undefined ? (expr.split('.').pop() ?? '') : basename(word);
    if (expr !== undefined ? TOOL_IDENT.test(name) : TOOLS.has(name)) hits.push(name);
    else if (SHELLS.has(name) && words[i + 1] === '-c')
      hits.push(
        ...invokedTools(
          words
            .slice(i + 2)
            .join(' ')
            .replace(/^["']|["']$/g, ''),
        ),
      );
  }
  return hits;
}

/**
 * Scan one file's source for shell-string spawns of toolchain binaries.
 * @param {string} file - Path used in the report.
 * @param {string} source
 * @returns {string[]} `file:line: binaries in call` per violation.
 */
export function scanSource(file, source) {
  const src = blankCommentLines(source);
  /** @type {Map<string, string>} */
  const consts = new Map();
  for (const m of src.matchAll(
    /\bconst\s+([A-Za-z_$][\w$]*)\s*=\s*(['"`])((?:\\.|(?!\2)[^\\])*)\2/g,
  ))
    consts.set(m[1], m[3]);
  /** @type {Set<number>} */
  const starts = new Set();
  // Shell-string APIs (not `regex.exec(` member calls, except on child_process).
  for (const m of src.matchAll(
    /(?:^|[^.\w$])(?:exec|execSync|runExtCmd)\s*\(|\b(?:child_process|childProcess|cp)\.(?:exec|execSync)\s*\(/gm,
  ))
    starts.add(m.index + m[0].indexOf('('));
  // `shell: true` inside an options object: attribute it to the enclosing call.
  for (const m of src.matchAll(/\bshell\s*:\s*true\b/g)) {
    const before = src.slice(0, m.index);
    const calls = [...before.matchAll(/\b(?:spawn|spawnSync|execFile|execFileSync|fork)\s*\(/g)];
    const last = calls.at(-1);
    if (last && matchParen(src, last.index + last[0].length - 1) > m.index)
      starts.add(last.index + last[0].length - 1);
  }
  const violations = [];
  for (const open of [...starts].sort((a, b) => a - b)) {
    const call = src.slice(open, matchParen(src, open));
    // runExtCmd(label, command, …) takes the command second.
    const isExt = /runExtCmd\s*$/.test(src.slice(0, open));
    const arg = isExt ? firstArg(`(${call.slice(firstArg(call).length + 2)}`) : firstArg(call);
    const hits = invokedTools(commandText(arg, consts));
    if (hits.length) {
      const line = src.slice(0, open).split('\n').length;
      violations.push(`${file}:${line}: shell spawn invokes ${[...new Set(hits)].join(', ')}`);
    }
  }
  return violations;
}

/** `scripts/**\/*.js` plus `clearstack.spec.js`, minus this file. */
function scannedFiles() {
  const files = [join(ROOT, 'clearstack.spec.js')];
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.name === 'node_modules') continue;
      const full = join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (e.name.endsWith('.js') && full !== SELF) files.push(full);
    }
  };
  walk(join(ROOT, 'scripts'));
  return files;
}

test('scanner flags shell-string spawns that invoke toolchain binaries, with file and line', () => {
  const ex = 'exec' + 'Sync';
  const src = [
    `import { ${ex} } from 'node:child_process';`,
    `${ex}('cargo build --release', { cwd });`,
    `${ex}(\`cd wasm-kernel && wasm-pack build --target web\`);`,
    `spawn('rustup', ['target', 'add', 'x'], { shell: true });`,
    `const RUSTC = 'rustc --version';`,
    `${ex}(RUSTC);`,
    `${ex}(\`\${cargoBin} test\`);`,
    `${ex}('sh -c "CI=1 env cargo test"');`,
    `runExtCmd('Kernel', 'FOO=1 /usr/local/bin/cargo build', { cwd });`,
  ].join('\n');
  assert.deepEqual(scanSource('fixture.js', src), [
    'fixture.js:2: shell spawn invokes cargo',
    'fixture.js:3: shell spawn invokes wasm-pack',
    'fixture.js:4: shell spawn invokes rustup',
    'fixture.js:6: shell spawn invokes rustc',
    'fixture.js:7: shell spawn invokes cargoBin',
    'fixture.js:8: shell spawn invokes cargo',
    'fixture.js:9: shell spawn invokes cargo',
  ]);
});

test('scanner ignores node commands, installers, regex .exec and shell: false spawns', () => {
  const ex = 'exec' + 'Sync';
  const src = [
    `runExtCmd('Rust/Wasm kernel build', \`"\${process.execPath}" scripts/build-wasm.js\`, {});`,
    `${ex}('node scripts/validate.js', { stdio: 'inherit' });`,
    `${ex}('npm run build:wasm');`,
    `const RUSTUP_INSTALL = \`curl --proto '=https' -sSf https://sh.rustup.rs | sh -s -- -y\`;`,
    `${ex}(RUSTUP_INSTALL);`,
    `spawnSync('sh', ['-c', RUSTUP_INSTALL], { shell: false });`,
    `const m = /cargo (\\d+)/m.exec(text);`,
    `spawnSync(cargo, ['build'], { env: childEnv(), shell: false });`,
    `// ${ex}('cargo build') in a comment`,
  ].join('\n');
  assert.deepEqual(scanSource('fixture.js', src), []);
});

test('no exec/execSync/shell:true spawn in scripts/ or clearstack.spec.js invokes wasm-pack, cargo, rustc, or rustup', () => {
  const violations = scannedFiles().flatMap((f) =>
    scanSource(relative(ROOT, f), readFileSync(f, 'utf-8')),
  );
  assert.deepEqual(
    violations,
    [],
    `use resolveBin/childEnv with shell: false instead:\n${violations.join('\n')}`,
  );
});
