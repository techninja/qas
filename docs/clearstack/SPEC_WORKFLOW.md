# Spec Workflow: LLM Sessions, Watch Mode & Extensions

## The Problem

LLM coding sessions move fast. Features emerge through rapid iteration,
and stopping to run `npm run spec` after every file edit creates friction
that kills creative velocity. But ignoring the spec entirely leads to
a costly batch refactor at the end — splitting files, fixing lint, and
chasing type errors across dozens of changes.

## The Balance: Feature Checkpoints

Don't run spec after every change. Don't ignore it until deploy. Instead,
run spec at **natural feature boundaries**:

```
Feature unit complete → npm run spec code
Section complete → npm run spec all
Pre-deploy → npm run spec all + types
```

A "feature unit" is a logical chunk: "media grid view works," "portfolio
section complete," "name correction system done." Not every file save.

## Project Rules for LLM Context

The biggest spec compliance gap is **the LLM not knowing the rules exist.**
Spec docs live in `docs/` but aren't automatically loaded into session
context. Fix this with a project-level rules file:

```
.amazonq/rules/clearstack.md   # Loaded every session automatically
```

This file should state:

- The 150-line limit and what to do at 120 lines
- Decomposition patterns (what to extract when)
- Code style enforcement (so the LLM writes compliant code from the start)
- The assumption that spec watch may be running

When an LLM knows the constraint exists, it naturally writes smaller
files, adds `SPLIT CANDIDATE` comments, and avoids patterns that will
need refactoring later.

## The SPLIT CANDIDATE Pattern

When a file passes ~120 lines during development:

```javascript
// SPLIT CANDIDATE: keyboard handler → utils/mediaKeys.js
// SPLIT CANDIDATE: carousel template → utils/mediaCarousel.js
```

These comments serve two purposes:

1. Signal to the current session where to split if the file goes over
2. Signal to a future session exactly how to decompose without re-reading

## Spec Watch Mode

A live dashboard that runs continuously during development:

```bash
npm run watch
```

Displays a compact status board that updates as files change:

```
  ✅ ESLint          (67 files, 1.2s)
  ✅ Stylelint        (12 files, 0.8s)
  ✅ Code ≤150 lines  (67 files, 0.1s)
  ❌ Prettier         src/sim/physics.js needs formatting
  ✅ Import aliases   (67 files, 0.1s)
```

When a violation occurs, it shows the error inline. Press `f` to auto-fix
lint and formatting violations without leaving the dashboard.

The watcher maps file extensions to checks — editing a `.js` file triggers
ESLint, line count, import alias, and Prettier checks. Editing a `.css`
file triggers Stylelint and line count. This mapping is configurable via
extensions (see below).

## Automated Ignore Configuration

Control ignored paths centrally via `.env`:

```bash
SPEC_IGNORE_DIRS=node_modules,src/vendor,.git,.configs,wasm-kernel/pkg
```

This propagates to all tools — ESLint, Stylelint, Prettier, line counts,
import checks. Adding a new ignored directory requires editing one file.

---

## Extension API: `clearstack.spec.js`

Projects can add custom checks — linters for new languages, sub-build
steps, asset validation — by creating `clearstack.spec.js` at the project
root. The file's default export is an array of check objects.

```javascript
// clearstack.spec.js
export default [
  {
    key: 'rust',
    name: 'Rust (cargo check)',
    parent: 'lint',          // groups under 'lint' in the dashboard
    watchExts: ['.rs'],      // re-run when .rs files change
    watchPaths: ['wasm-kernel/src'],  // only trigger for this path prefix
    run: (opts) => runExtCmd('Rust lint', 'cargo check --manifest-path wasm-kernel/Cargo.toml', opts),
  },
  {
    key: 'wasm',
    name: 'Wasm build',
    watchExts: ['.rs', '.toml'],
    watchPaths: ['wasm-kernel'],
    keyBinding: 'w',         // press 'w' in watch dashboard to run manually
    run: (opts) => runExtCmd('Wasm build', 'node scripts/build-wasm.js', { ...opts, cwd: process.cwd() }),
  },
];
```

### Check Object Fields

| Field | Type | Required | Description |
|---|---|---|---|
| `key` | `string` | ✅ | Unique identifier. Matches a built-in key to **replace** it; new key **appends**. |
| `name` | `string` | ✅ | Display name shown in dashboard and CLI output. |
| `run` | `function` | ✅ | Called to execute the check. Returns `boolean` or `CheckResult`. |
| `parent` | `string` | — | Groups this check under a parent key (e.g. `'lint'`, `'code'`). |
| `watchExts` | `string[]` | — | File extensions that trigger this check in watch mode (e.g. `['.rs', '.toml']`). |
| `watchPaths` | `string[]` | — | Path prefixes that scope the `watchExts` trigger (e.g. `['wasm-kernel/src']`). |
| `keyBinding` | `string` | — | Single character keyboard shortcut in the watch dashboard. |

### The `run` Function

```javascript
/**
 * @param {{ quiet?: boolean }} opts
 * @returns {boolean | CheckResult | Promise<CheckResult>}
 */
run(opts) { ... }
```

Return `true` for pass, `false` for fail, or a full `CheckResult`:

```javascript
{ pass: boolean, label: string, time: string, errors?: string[] }
```

### `runExtCmd` Helper

Use `runExtCmd` from `@techninja/clearstack/lib/spec-utils-ext.js` instead
of calling `execSync` directly. It handles timing, output filtering,
consistent ✅/❌ printing, and streaming progress for long-running builds.

```javascript
import { runExtCmd } from '@techninja/clearstack/lib/spec-utils-ext.js';

// Synchronous (fast checks, linters)
run: (opts) => runExtCmd('Cargo check', 'cargo check', { cwd: 'wasm-kernel', ...opts })

// Streaming (long builds — shows progress lines as they arrive)
run: (opts) => runExtCmd('Wasm build', 'wasm-pack build --target web', {
  cwd: 'wasm-kernel',
  onProgress: (line) => { /* optional: update external state */ },
  ...opts,
})
```

`runExtCmd` options:

| Option | Type | Description |
|---|---|---|
| `cwd` | `string` | Working directory for the command. Defaults to `process.cwd()`. |
| `quiet` | `boolean` | Suppress ✅/❌ output (the check runner prints it instead). |
| `ignorePaths` | `string[]` | Additional path patterns to filter from error output. |
| `onProgress` | `function` | Called with each output line — enables streaming mode (async). |
| `lineFilter` | `function` | Custom filter for output lines before they're counted as errors. |

### Replacing a Built-in Check

Use the same `key` as a built-in to replace it entirely:

```javascript
export default [
  // Replace the built-in security audit with a custom one
  { key: 'audit', name: 'Custom audit', run: () => runExtCmd('audit', 'my-audit-tool') },
];
```

Built-in keys: `es`, `css`, `md`, `prettier`, `lines`, `i18n`, `tests`,
`docs`, `imports`, `audit`.

### Sub-build Pattern (e.g. Rust/Wasm)

The canonical pattern for a compiled sub-project that lives alongside
the no-build JS frontend:

```javascript
// clearstack.spec.js
import { runExtCmd } from '@techninja/clearstack/lib/spec-utils-ext.js';

export default [
  {
    key: 'rust-check',
    name: 'Rust (cargo check)',
    parent: 'lint',
    watchExts: ['.rs', '.toml'],
    watchPaths: ['wasm-kernel'],
    run: (opts) => runExtCmd('Rust lint', 'cargo check', { cwd: 'wasm-kernel', ...opts }),
  },
  {
    key: 'wasm-build',
    name: 'Wasm build → src/vendor/wasm-kernel/',
    watchExts: ['.rs', '.toml'],
    watchPaths: ['wasm-kernel/src'],
    keyBinding: 'w',
    run: (opts) => runExtCmd('Wasm build', 'node scripts/build-wasm.js', opts),
  },
];
```

Add `wasm-kernel/pkg` to `SPEC_IGNORE_DIRS` in `.env` so the generated
output doesn't trigger JS lint checks:

```bash
SPEC_IGNORE_DIRS=node_modules,src/vendor,.git,.configs,wasm-kernel/pkg
```

---

## Decomposition Patterns for Views

View components (page-level) are the most common files to exceed 150
lines because they combine: imports, data loading, state management,
keyboard handlers, and large template literals.

Extraction priority (most reusable → most specific):

| What to extract | Where to put it | When |
|---|---|---|
| Data loading/caching | `src/utils/{feature}Loader.js` | >20 lines of fetch/transform |
| Keyboard/event handlers | `src/utils/{feature}Keys.js` | >10 lines of handler logic |
| Repeated template fragments | `src/utils/{feature}Template.js` | Used in 2+ views |
| Render sub-sections | `src/utils/{feature}Render.js` | Single view, but >30 lines |
| Shared UI (header, breadcrumb) | `src/components/` | Used site-wide |

The goal isn't to have zero logic in view files — it's to keep each
file answerable with "what does this do?" in one pass.
