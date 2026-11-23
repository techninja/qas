/**
 * Property 1: Install plan covers exactly the unsatisfied tools and is idempotent.
 * **Validates: Requirements 1.2, 1.3, 1.7**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { evaluateTool, planInstall, dependencyOrder } from './tools.js';

const REGEX = /(\d+)\.(\d+)\.(\d+)/;
const triple = fc.tuple(fc.nat(30), fc.nat(30), fc.nat(30));

/** Probe outcome on the simulated machine. */
const probeArb = fc.oneof(
  fc.constant({ kind: 'missing' }),
  fc.constant({ kind: 'garbled' }),
  triple.map((v) => ({ kind: 'version', v })),
);

/** One tool: minimum, exact flag, installable flag, dependency picks, probe state. */
const toolArb = fc.record({
  min: fc.option(triple, { nil: null }),
  exact: fc.boolean(),
  installable: fc.boolean(),
  depPicks: fc.array(fc.nat(), { maxLength: 3 }),
  probe: probeArb,
  reported: fc.boolean(),
});

/** Random acyclic tool table (deps point to lower indices), presented in shuffled order. */
const scenarioArb = fc
  .array(toolArb, { minLength: 1, maxLength: 12 })
  .chain((tools) =>
    fc.tuple(
      fc.constant(tools),
      fc.shuffledSubarray(
        tools.map((_, i) => i),
        { minLength: tools.length },
      ),
    ),
  )
  .map(([tools, order]) => {
    const specs = tools.map((t, i) => ({
      name: `t${i}`,
      probe: { bin: `t${i}`, args: ['--version'] },
      regex: REGEX,
      minimum: t.min ? t.min.join('.') : null,
      exact: t.exact,
      install: t.installable ? { bin: 'install', args: [`t${i}`] } : null,
      hint: `install t${i} by hand`,
      deps: i === 0 ? [] : [...new Set(t.depPicks.map((p) => `t${p % i}`))],
    }));
    /** @type {Map<string, {ok: boolean, output: string}>} */
    const machine = new Map();
    tools.forEach((t, i) => {
      if (t.probe.kind === 'garbled') machine.set(`t${i}`, { ok: true, output: 'no version here' });
      if (t.probe.kind === 'version')
        machine.set(`t${i}`, { ok: true, output: `t${i} ${t.probe.v.join('.')}` });
    });
    return { tools, specs: order.map((i) => specs[i]), machine };
  });

/** Independent oracle for "satisfied" on the simulated machine. */
function oracleSatisfied(tool) {
  if (tool.probe.kind !== 'version') return false;
  if (!tool.min) return true;
  const cmp = tool.probe.v.findIndex((x, k) => x !== tool.min[k]);
  const c = cmp === -1 ? 0 : Math.sign(tool.probe.v[cmp] - tool.min[cmp]);
  return tool.exact ? c === 0 : c >= 0;
}

/** Probe every spec; drop statuses for tools the caller chose not to report (counts as missing). */
function statusesFor(specs, machine, keep = () => true) {
  return specs
    .filter(keep)
    .map((s) => evaluateTool(s, machine.get(s.name) ?? { ok: false, output: '' }));
}

test('Property 1: plan covers exactly the unsatisfied tools, in dependency order, and is idempotent', () => {
  fc.assert(
    fc.property(scenarioArb, ({ tools, specs, machine }) => {
      const reported = (s) => tools[Number(s.name.slice(1))].reported || machine.has(s.name);
      const statuses = statusesFor(specs, machine, reported);
      const plan = planInstall(statuses, specs);

      // Exactly the unsatisfied tools, one step each.
      const expected = new Set(tools.flatMap((t, i) => (oracleSatisfied(t) ? [] : [`t${i}`])));
      const names = plan.map((p) => p.tool);
      assert.equal(new Set(names).size, names.length, 'duplicate steps');
      assert.deepEqual(new Set(names), expected);

      // Each step carries the spec's install command, or its hint when there is none.
      const byName = new Map(specs.map((s) => [s.name, s]));
      for (const step of plan) {
        const spec = byName.get(step.tool);
        assert.deepEqual(step.install, spec.install);
        if (!spec.install) assert.equal(step.hint, spec.hint);
      }

      // Every step comes after the steps of the tools it depends on.
      const pos = new Map(names.map((n, i) => [n, i]));
      for (const step of plan) {
        for (const d of byName.get(step.tool).deps) {
          if (pos.has(d))
            assert.ok(pos.get(d) < pos.get(step.tool), `${d} must precede ${step.tool}`);
        }
      }

      // Apply the plan: each step installs the minimum (or any version when unpinned).
      for (const step of plan) {
        const spec = byName.get(step.tool);
        machine.set(step.tool, { ok: true, output: `${step.tool} ${spec.minimum ?? '1.0.0'}` });
      }
      assert.deepEqual(planInstall(statusesFor(specs, machine), specs), []);
    }),
    { numRuns: 300 },
  );
});

test('dependencyOrder keeps every tool after its dependencies', () => {
  fc.assert(
    fc.property(scenarioArb, ({ specs }) => {
      const ordered = dependencyOrder(specs);
      assert.equal(ordered.length, specs.length);
      const pos = new Map(ordered.map((s, i) => [s.name, i]));
      for (const s of ordered) for (const d of s.deps) assert.ok(pos.get(d) < pos.get(s.name));
    }),
    { numRuns: 200 },
  );
});

test('planInstall treats a tool with no status as missing', () => {
  const spec = {
    name: 'a',
    probe: { bin: 'a', args: [] },
    regex: REGEX,
    minimum: '1.0.0',
    install: null,
    hint: 'h',
    deps: [],
  };
  assert.deepEqual(planInstall([], [spec]), [{ tool: 'a', install: null, hint: 'h' }]);
});

test('dependencyOrder rejects cycles and unknown deps', () => {
  const mk = (name, deps) => ({
    name,
    probe: { bin: name, args: [] },
    regex: null,
    minimum: null,
    install: null,
    deps,
  });
  assert.throws(() => dependencyOrder([mk('a', ['b']), mk('b', ['a'])]), /cycle/);
  assert.throws(() => dependencyOrder([mk('a', ['zz'])]), /unknown/);
});
