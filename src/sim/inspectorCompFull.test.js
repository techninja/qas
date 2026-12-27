/**
 * The Nuclide_Page_Data in the Inspector (subatomic-expansion task 11.6, Req
 * 26.7, 26.8, 26.11, 26.12): the loader's index and its one fetch with a
 * stubbed `fetch`, the NUBASE2020 names and values, and the stability line
 * of Full_Tier-only nuclides (¹²⁶I and ¹²⁶Te; ¹²⁸I and ¹²⁸Xe, the examples
 * until task 3.33, are Detailed_Tier rows now). The data is read from disk, as
 * the design says node tests do; the browser side is `inspector-full-tier.test.js`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COMP_FLAG as F } from './simProtocol.js';
import { compositionView } from './inspectorComp.js';
import { fullStability } from './inspectorCompFull.js';
import { decayItems, halfLifeOf, kindName, valueOf } from './inspectorCompFullText.js';
import { unmodelledOf } from './inspectorCompNoDecay.js';
import { FULL_FLAG, FULL_TIER_URL, fullTierEntry, fullTierStatus } from './nuclideFull.js';
import { forgetFullTier, loadFullTier, setFullTier } from './nuclideFull.js';

const TEXT = readFileSync(new URL('../data/nuclidesFull.json', import.meta.url), 'utf8');
const DOC = JSON.parse(TEXT);
const view = (z, n, ne, flags) => compositionView({ z, n, ne, net: z - ne, flags });
const R = F.RADIOACTIVE;

test('the page data is indexed by z-n-iso, with the generator’s flag bits', () => {
  forgetFullTier();
  assert.equal(fullTierEntry(53, 75), undefined, 'undefined until loaded');
  setFullTier(DOC);
  assert.deepEqual(DOC.flags, { ...FULL_FLAG });
  assert.equal(DOC.rows.length, 4378);
  // ¹²⁸I has had a Detailed_Tier entry since task 3.33, so its row carries the DETAILED bit.
  assert.deepEqual(fullTierEntry(53, 75), {
    ...{ z: 53, n: 75, iso: 0, flags: FULL_FLAG.DETAILED, halfLife: '24.99 m' },
    modes: ['B-', '93.1', 'B+', '6.9'],
  });
  assert.equal(fullTierEntry(53, 95), null, '¹⁴⁸I is not listed');
  assert.equal(fullTierEntry(73, 107, 1)?.flags, FULL_FLAG.STABLE, '¹⁸⁰ᵐTa');
  // The Snapshot says only "an isomer": ⁴⁶Sc's first listed isomer is i = 2 (⁴⁶ⁿSc).
  assert.deepEqual([fullTierEntry(21, 25, 1)?.iso, fullTierEntry(21, 25, 2)?.iso], [2, 2]);
  assert.match(FULL_TIER_URL, /\/src\/data\/nuclidesFull\.json$/);
});

test('NUBASE2020 names, branches and half-lives', () => {
  const keys = [
    'B-',
    'B+',
    'e+',
    'EC',
    'A',
    'IT',
    'B-n',
    'B-2n',
    'B+pA',
    '2B-',
    '14C',
    '24Ne+26Ne',
  ];
  assert.deepEqual(keys.map(kindName), [
    'β⁻',
    'β⁺+EC',
    'β⁺',
    'EC',
    'α',
    'IT (γ)',
    'β⁻n',
    'β⁻2n',
    'β⁺pα',
    '2β⁻',
    '¹⁴C',
    '²⁴Ne+²⁶Ne',
  ]);
  const v = (t) => valueOf(t, ' %');
  assert.deepEqual(
    ['93.1', '~100', '<1.5', '>50', '8.3#', '?', '5.5e-5'].map((t) => v(t).text),
    ['93.1 %', '≈ 100 %', '< 1.5 %', '> 50 %', '8.3 % (est.)', '?', '5.5 × 10⁻⁵ %'],
  );
  assert.deepEqual(
    [v('<1.5').limit, v('8.3#').est, v('~100').limit, v('?').est],
    [true, true, false, false],
  );
  const hl = (halfLife, flags = 0) =>
    halfLifeOf({ halfLife, flags, z: 0, n: 0, iso: 0, modes: [] });
  assert.equal(hl('24.99 m').text, '24.99 min');
  assert.equal(hl('5.2 us').text, '5.2 µs');
  assert.deepEqual(
    [hl('2# ms', FULL_FLAG.HL_ESTIMATED).text, hl('2# ms', 8).est],
    ['2 ms (est.)', true],
  );
  assert.deepEqual([hl('>4.6 zs', 16).text, hl('>4.6 zs', 16).limit], ['> 4.6 zs', true]);
  assert.equal(hl(null).text, 'not measured');
  // ²²Na lists B+ as the total of its e+ and EC items; ⁹¹Nb's e+ has no B+ before it.
  assert.deepEqual(
    decayItems(['B+', '100', 'e+', '90.57', 'EC', '9.43']).map((m) => m.part),
    [false, true, true],
  );
  assert.deepEqual(
    decayItems(['EC', '~100', 'e+', '0.0138']).map((m) => m.part),
    [false, false],
  );
});

test('¹²⁷I + p → ¹²⁸Xe stable; ¹²⁷I + n → ¹²⁸I with its β⁻ and β⁺/EC branches (Req 26.11, 26.12)', () => {
  // Since task 3.33 both are Detailed_Tier rows, shown with no page-data fetch.
  forgetFullTier();
  const xe = view(54, 74, 53, F.UNSUPPORTED);
  assert.deepEqual(
    [xe.nuclide, xe.stability, xe.tone, xe.pending],
    ['¹²⁸Xe', 'stable', 'stable', null],
  );
  const i = view(53, 75, 53, R);
  assert.deepEqual(
    [i.nuclide, i.stability, i.pending],
    ['¹²⁸I', 'radioactive · β⁻ / EC · t½ 24.99 min', null],
  );
  assert.equal(
    i.stabilityTitle,
    'Half-life 24.99 min; decay β⁻ 93.1 %, EC 6.897 %, β⁺ 0.002593 % (NUBASE2020).',
  );
  // ¹²⁸Te decays only by 2β⁻, which is not modelled (task 13.7, inspectorCompNoDecay.test.js).
  assert.match(view(52, 76, 53, R).stability, /^radioactive · double β⁻ decay 100 % · t½ 2\.25 Yy · double β decay is not modelled/, '¹²⁸Te'); // prettier-ignore
  // The Full_Tier-only example of the same kind: ¹²⁷I − n → ¹²⁶I, ¹²⁷I − p → ¹²⁶Te.
  setFullTier(DOC);
  const te = view(52, 74, 53, F.UNSUPPORTED);
  assert.deepEqual(
    [te.nuclide, te.stability, te.tone, te.pending],
    ['¹²⁶Te', 'stable', 'stable', null],
  );
  const i126 = view(53, 73, 53, R);
  assert.deepEqual(
    [i126.nuclide, i126.stability],
    ['¹²⁶I', 'radioactive · β⁺+EC / β⁻ · t½ 12.93 d'],
  );
  assert.equal(
    i126.stabilityTitle,
    'Half-life 12.93 d (NUBASE2020). Branches, in % of all decays: β⁺+EC 52.7 % · β⁻ 47.3 %.',
  );
  assert.deepEqual([i126.stabilityIllustrative, i126.massIllustrative], [false, false]);
  assert.equal(view(53, 74, 53, 0).stability, 'stable', '¹²⁷I is still the Detailed_Tier row');
  // Isomers: ¹⁸⁰ᵐTa is stable, its ground state is not; ⁶⁰ᵐCo decays by IT.
  assert.deepEqual(
    [view(73, 107, 73, F.ISOMER).nuclide, view(73, 107, 73, F.ISOMER).stability],
    ['¹⁸⁰ᵐTa', 'stable'],
  );
  assert.match(
    view(73, 107, 73, F.ISOMER).stabilityTitle,
    /No decay has been seen; NUBASE2020 lists β⁻ as possible/,
  );
  assert.equal(view(73, 107, 73, R).stability, 'radioactive · EC / β⁻ · t½ 8.154 h');
  assert.equal(view(27, 33, 27, R | F.ISOMER).stability, 'radioactive · IT (γ) · t½ 10.467 min');
  const li = view(3, 8, 3, R);
  assert.equal(
    li.stability,
    'radioactive · β⁻ · t½ 8.75 ms',
    'β-delayed items stay in the tooltip',
  );
  assert.match(li.stabilityTitle, /β⁻ 100 % · β⁻n 86\.3 % · β⁻2n 4\.1 %.*part of its β branch/);
});

test('estimated and limit values carry the Illustrative_Marker', () => {
  setFullTier(DOC);
  const og = view(118, 175, 118, R | F.UNSUPPORTED | F.ESTIMATED);
  assert.equal(og.stability, 'radioactive · α · t½ 1 ms (est.)');
  assert.equal(
    og.stabilityWhy,
    'NUBASE2020 estimates t½ 1 ms from systematics, so this value is illustrative.',
  );
  assert.deepEqual([og.stabilityIllustrative, og.massIllustrative], [true, true]);
  assert.match(og.massWhy, /^AME2020 estimates this mass from systematics/);
  const b15 = view(5, 10, 5, R);
  assert.match(b15.stabilityWhy, /gives β⁻2n < 1\.5 % only as a limit/);
  assert.match(view(5, 11, 5, R).stabilityWhy, /t½ > 4\.6 zs only as a limit/);
  // Every row: a stability line, no NUBASE key left unnamed, the marker exactly on # < > or a flag.
  const hlMarked = FULL_FLAG.HL_ESTIMATED | FULL_FLAG.HL_LIMIT;
  for (const [z, n, iso, flags, halfLife, modes] of DOC.rows) {
    const e = { z, n, iso, flags, halfLife, modes };
    const s = fullStability(e, !(flags & FULL_FLAG.STABLE));
    const id = `${z}-${n}-${iso}`;
    assert.match(s.stability, flags & FULL_FLAG.STABLE ? /^stable$/ : /^radioactive · .*t½ \S/, id);
    assert.doesNotMatch(s.stabilityTitle, /\bB[-+]|undefined|NaN/, id);
    const branchMarked = modes.some((t, k) => k % 2 === 1 && /[#<>]/.test(t));
    // Task 13.7: a bound nuclide that will not decay here (no channel, no half-life) is marked too.
    const never = !(flags & FULL_FLAG.UNBOUND) && Boolean(flags & (FULL_FLAG.NO_CHANNEL | FULL_FLAG.HL_NONE)); // prettier-ignore
    // Task 15.4: an unmodelled item beside a modelled channel adds the note, marked too.
    const renorm = !(flags & FULL_FLAG.STABLE) && !never && modes.some((t, k) => k % 2 === 0 && unmodelledOf(t)); // prettier-ignore
    assert.equal(/ not modelled here; /.test(s.stability), renorm, id);
    const want =
      !(flags & FULL_FLAG.STABLE) && (Boolean(flags & hlMarked) || branchMarked || never || renorm);
    assert.equal(s.stabilityIllustrative, want, id);
  }
});

test('one fetch per page load; loading, then the data or "unavailable" with a retry for a new composition (Req 26.7, 26.8)', async () => {
  const real = globalThis.fetch;
  const urls = [];
  let answer = () => Promise.resolve(new Response(TEXT));
  globalThis.fetch = (url) => (urls.push(String(url)), answer());
  try {
    forgetFullTier();
    const first = view(53, 73, 53, R);
    assert.deepEqual(
      [first.stability, first.tone],
      ['radioactive · decay data loading…', 'radioactive'],
    );
    assert.ok(first.pending instanceof Promise);
    assert.equal(view(52, 74, 53, F.UNSUPPORTED).stability, 'stable · decay data loading…');
    assert.equal(view(53, 74, 53, 0).pending, null, 'a Detailed_Tier row needs no fetch');
    assert.equal(view(53, 75, 53, R).pending, null, '¹²⁸I neither (task 3.33)');
    await first.pending;
    assert.equal(fullTierStatus(), 'ready');
    assert.equal(view(53, 73, 53, R).stability, 'radioactive · β⁺+EC / β⁻ · t½ 12.93 d');
    await loadFullTier('again');
    assert.deepEqual(urls, [FULL_TIER_URL], 'one fetch');

    forgetFullTier();
    answer = () => Promise.resolve(new Response('', { status: 404 }));
    const a = view(53, 73, 53, R | F.ESTIMATED);
    assert.match(a.stabilityWhy, /mass or half-life from systematics/);
    await a.pending;
    const failed = view(53, 73, 53, R);
    assert.deepEqual(
      [failed.stability, failed.pending],
      ['radioactive · decay data unavailable', null],
    );
    assert.match(
      failed.stabilityTitle,
      /could not be loaded; it is tried again for the next composition/,
    );
    assert.equal(urls.length, 2, 'no retry for the same composition');
    answer = () => Promise.resolve(new Response(TEXT));
    await view(52, 74, 53, F.UNSUPPORTED).pending;
    assert.deepEqual([urls.length, view(52, 74, 53, 0).stability], [3, 'stable']);
  } finally {
    globalThis.fetch = real;
    setFullTier(DOC);
  }
});
