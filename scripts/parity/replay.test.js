/**
 * Replay test (canvas-first-ui task 5.4, Req 13.6): one recorded session of
 * Trap and Impulse Commands replays bit for bit in the CLI_Harness and gives
 * the same final state hash in the Sim_Worker (and the raw Wasm_Build).
 *
 * The session is `replaySession.commands.json`, a `qas_sim --commands`
 * Commands_File on knallgas (catalog seed, default preset, no spark) that
 * addresses atoms by kernel slot: a tweezer grab of one atom with two target
 * moves and a release, an AFM group trap on one molecule moved once and
 * released, Slingshot impulses on one atom and on a molecule, a clear of a
 * trap id never set, and an AFM trap left set to the end with an impulse on
 * its atom. The CLI replays the file itself, twice. The Sim_Worker gets the
 * same session by atom id through `caseLegs.js`: each slot becomes its
 * load-order index (`sceneAtoms`), the worker id `idBase + index`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BIN, childLeg } from './caseLegs.js';
import { cliCommand, expectsApplied } from './caseCommands.js';
import { run } from './cli.js';
import { sceneAtoms } from './trapArb.js';
import { loadWasm } from '../validate/tests/parityWasm.js';

const SESSION = fileURLToPath(new URL('./replaySession.commands.json', import.meta.url));
const SCENE = 'knallgas';
const FRAMES = 300;
const w = existsSync(BIN) ? await loadWasm() : null;
const skip = !existsSync(BIN)
  ? 'qas_sim not built (cargo build --release --features cli --bin qas_sim)'
  : !w
    ? 'Wasm_Build missing: run `npm run build:wasm`'
    : false;

/** Case command (`caseCommands.js`) of Commands_File entry `e`: slots plus load indices, target x, y. */
function caseCommand(e, index) {
  const at = (slot) => {
    if (!index.has(slot)) throw new Error(`slot ${slot} not active at load`);
    return index.get(slot);
  };
  const { tx, ty, ...rest } = e;
  if (e.type === 'trap' && e.slot === -1) return { ...rest, atom: -1 };
  const who = e.slots ? { atoms: e.slots.map(at) } : { atom: at(e.slot) };
  return e.type === 'trap' ? { ...rest, ...who, x: tx, y: ty } : { ...rest, ...who };
}

/** `qas_sim` on the scene, with the session file or without commands. */
async function cli(withSession) {
  const args = [SCENE, String(FRAMES), '--state-hash', '--molecules', '--no-timing'];
  if (withSession) args.push('--commands', SESSION);
  const { code, out } = await run(BIN, args);
  assert.equal(code, 0, out.slice(-400));
  const hash = out.match(/HASH\t(\w+)/)?.[1];
  assert.ok(hash, out.slice(-400));
  return { hash, out };
}

test(
  'recorded trap + impulse session: CLI replays bit for bit, Sim_Worker and Wasm_Build agree',
  { skip, timeout: 300000 },
  async () => {
    const file = JSON.parse(readFileSync(SESSION, 'utf8'));
    const types = new Set(
      file.map((e) => (e.slots ? `${e.type}:group` : e.slot === -1 ? 'clear' : e.type)),
    );
    for (const t of ['trap', 'trap:group', 'clear', 'impulse', 'impulse:group'])
      assert.ok(types.has(t), `session lacks ${t}`);

    const { slots } = sceneAtoms(w, SCENE);
    const index = new Map(slots.map((s, i) => [s, i]));
    const commands = file.map((e) => caseCommand(e, index));
    // The case form names the same session: it writes back to the recorded entries.
    assert.deepEqual(commands.map(cliCommand), file);

    const c = {
      scene: SCENE,
      seed: null,
      preset: null,
      frames: FRAMES,
      autoTrigger: false,
      sparkAt: null,
      commands,
    };
    const [a, b, none, wasm, worker] = await Promise.all([
      cli(true),
      cli(true),
      cli(false),
      childLeg('wasm', c),
      childLeg('worker', c),
    ]);
    assert.equal(b.out, a.out, 'two CLI replays of the session differ');
    assert.notEqual(a.hash, none.hash, 'the session does not change the trajectory');
    assert.equal(wasm.hash, a.hash, `Wasm_Build ${wasm.hash} ≠ CLI ${a.hash}`);
    assert.equal(worker.hash, a.hash, `Sim_Worker ${worker.hash} ≠ CLI ${a.hash}`);
    commands.forEach(
      (m, i) =>
        expectsApplied(m) &&
        assert.equal(worker.applied[i], true, `reply ${i}: ${JSON.stringify(m)}`),
    );
    assert.deepEqual(worker.late, [], 'a command applied off its frame');
  },
);
