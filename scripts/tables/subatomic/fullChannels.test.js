/**
 * The Inspector's unmodelled-branch note against the build's mirror of the
 * kernel's channel rule (subatomic-expansion task 15.4; design Component 27,
 * OD9, OD29). For every Full_Tier-only row with a half-life that lists
 * fission, double β or cluster emission, the page's shares (`renormalised`,
 * from the branches alone) equal the shares of the channel weights
 * `itemWeights` builds with the AME2020 Q-values, and the line shows the
 * note exactly when the row keeps a modelled channel (no `NO_CHANNEL` bit),
 * else the "will not decay" note.
 * **Validates: Requirements 51.1, 51.4**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { itemWeights, qOf } from './fullChannels.js';
import { rowHalfLife } from './emitFullBin.js';
import { decayItems } from '#sim/inspectorCompFullText.js';
import { fullStability } from '#sim/inspectorCompFull.js';
import { renormalised, renormNote, unmodelledOf } from '#sim/inspectorCompNoDecay.js';
import { indexFullTier } from '#sim/nuclideFull.js';

const read = (/** @type {string} */ p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8')); // prettier-ignore
const DOC = read('../../../reference/nuclides.full.v1.json');
const PAGE = read('../../../src/data/nuclidesFull.json');
/** The β items a part (β-delayed item, or e+ / EC under a B+ total) belongs to. */
const MAIN = { '-': ['B-', 'B'], '+': ['B+', 'EC+B+'] };

test('the page’s renormalised shares are the kernel channel shares on every row (Req 51.1)', () => {
  const q = qOf(DOC.nuclides);
  const entries = indexFullTier(PAGE);
  const seen = { note: 0, none: 0 };
  for (const r of DOC.nuclides) {
    const t = Math.fround(rowHalfLife(r));
    if (r[10] !== null || !(t > 0) || !Number.isFinite(t)) continue; // a Detailed_Tier row, or no λ
    const items = decayItems(r[9].flatMap((/** @type {any[]} */ m) => [m[0], m[1]]));
    if (!items.some((m) => unmodelledOf(m.key))) continue;
    // The kernel's weight of each item, a part's given to its β item, then summed by name.
    const w = itemWeights(r, q);
    const kernel = new Map();
    items.forEach((m, i) => {
      const sign = m.key[0] === 'B' ? m.key[1] : '+';
      const j = m.part ? items.findIndex((x) => !x.part && MAIN[sign]?.includes(x.key)) : i;
      const name = items[j < 0 ? i : j].name;
      if (w[i] > 0) kernel.set(name, (kernel.get(name) ?? 0) + w[i]);
    });
    const total = [...kernel.values()].reduce((s, v) => s + v, 0);
    const id = r[3];
    const e = entries.get(`${r[0]}-${r[1]}-${r[2]}`);
    assert.equal((e.flags & 128) !== 0, total === 0, `${id}: the NO_CHANNEL bit`);
    // The line: the note exactly when a channel is left; else the "will not decay" note.
    const line = fullStability(e, true).stability;
    assert.equal(line.includes(' not modelled here; '), total > 0, `${id}: ${line}`);
    if (!(total > 0)) {
      assert.match(line, /will not decay here$/, id);
      seen.none++;
      continue;
    }
    seen.note++;
    const page = renormalised(items);
    assert.ok(page, id);
    assert.deepEqual(page.runs.map((x) => x.name).sort(), [...kernel.keys()].sort(), id);
    for (const x of page.runs)
      assert.ok(Math.abs(x.share - kernel.get(x.name) / total) < 1e-6, `${id} ${x.name}`);
    assert.match(renormNote(items), /^\S.* not modelled here; .* runs as [\d.]+ %(,| and|$)/, id);
    assert.doesNotMatch(renormNote(items), /\de[-+]?\d|NaN|undefined/, id);
  }
  assert.deepEqual(seen, { note: 278, none: 57 });
});
