/**
 * Each kind's mode, single voices or one Radiation_Texture
 * (subatomic-expansion task 13.12; Req 37.2, 37.3; design Component 21): the
 * radiation reader's per-kind state between deliveries.
 *
 * - `observe(now, groups)`: one delivery's audible births by kind
 *   (`groupBirths`) update every kind's rate, pitch window and mode
 *   (`audioRadiationTexture.js`). A texture is released over TEXTURE_RELEASE
 *   when its kind leaves texture mode or its pitch window empties (no birth
 *   of the kind for 0.5 s, so a silent texture holds no slot; a birth while
 *   the kind is still in texture mode starts a new one). A texture past its
 *   end (stale) is forgotten.
 * - `candidates(audible, groups, spotOf)`: the Radiation_Budget's
 *   candidates: a single voice per birth of a kind out of texture mode, and
 *   a texture per kind in it with none sounding (a sounding one takes the
 *   delivery's mean Spot and best priority). The texture kinds' births are
 *   absorbed: they start no voice.
 * - `update(now, sk)`: each sounding texture's partials, rate, level and pan.
 * @module utils/audioRadiationModes
 */
import { ME_C2_KEV, radiationNote } from '#utils/audioRadiationMap.js';
import { radiationPriority } from '#utils/audioRadiationBudget.js';
import { createKindRate } from '#utils/audioRadiationTexture.js';

/**
 * The kind whose rate a candidate counts in, and its births' energies (keV):
 * a Bell_Pair is two photons of m_e c².
 * @param {{ kind: string, ke: number }} c
 */
export const birthsOf = (c) =>
  c.kind === 'bell'
    ? { kind: 'photon', list: [ME_C2_KEV, ME_C2_KEV] }
    : { kind: c.kind, list: [c.ke] };

/**
 * One delivery's audible candidates by rate kind: the births' quantised
 * notes and energies, the best priority, the lowest id and the Spots.
 * @template {{ kind: string, id: number, ke: number }} C
 * @param {readonly C[]} audible @param {(c: C) => any} spotOf @param {unknown} [scale] @param {unknown} [key]
 */
export function groupBirths(audible, spotOf, scale, key) {
  /** @type {Map<string, { births: { note: number, keV: number }[], priority: number, id: number, spots: any[] }>} */
  const out = new Map();
  for (const c of audible) {
    const { kind, list } = birthsOf(c);
    const g = out.get(kind) ?? { births: [], priority: -Infinity, id: Infinity, spots: [] };
    out.set(kind, g);
    for (const keV of list) g.births.push({ note: radiationNote(kind, keV, scale, key), keV });
    g.priority = Math.max(g.priority, radiationPriority(c.ke, spotOf(c)));
    g.id = Math.min(g.id, c.id);
    g.spots.push(spotOf(c));
  }
  return out;
}

/**
 * A texture's Spot: the placed Spots' mean pan, and every Spot's mean gain.
 * @param {readonly any[]} spots
 */
export function meanSpot(spots) {
  const placed = spots.filter((s) => s?.placed);
  const mean = (/** @type {any[]} */ l, /** @type {string} */ f, d = 0) =>
    l.length ? l.reduce((a, s) => a + (s?.[f] ?? d), 0) / l.length : d;
  return { placed: placed.length > 0, pan: mean(placed, 'pan'), gain: mean(spots, 'gain', 1) };
}

/**
 * The kinds' rates and textures. A released texture's nodes are let go once
 * the AudioContext's `clock` passes its end, not a delivery's time, which runs
 * ahead of the clock when deliveries are scheduled before an offline render.
 * @param {() => number} [clock]  none: the nodes are kept
 */
export function createRadiationModes(clock = () => -Infinity) {
  /** @type {Map<string, ReturnType<typeof createKindRate>>} */
  const rates = new Map();
  /** @type {Map<string, { voice: any, slot: any, spot: any }>} the sounding textures */
  const textures = new Map();
  /** @type {any[]} the released textures, until their end */
  let closing = [];
  const isOn = (/** @type {string} */ k) => !!rates.get(k)?.on;

  /** Release or fade kind `k`'s texture. @param {string} k @param {number} now @param {'release' | 'fade'} how */
  function close(k, now, how) {
    const t = textures.get(k);
    if (!t) return;
    textures.delete(k);
    t.voice[how](now);
    t.slot.end = t.voice.end;
    closing.push(t.voice);
  }
  /** Forget the textures past their end, and let the nodes go of those the clock passed. @param {number} now */
  function sweep(now) {
    for (const [k, t] of textures) if (t.voice.end <= now) close(k, now, 'fade');
    closing = closing.filter((v) => v.end > clock() || (v.dispose(), false));
  }

  return {
    close,
    /** The kinds with a sounding texture. */
    kinds: () => [...textures.keys()],
    /** Each kind's rate (per s) at its last delivery. */
    rates: () => Object.fromEntries([...rates].map(([k, r]) => [k, r.rate])),
    /** One delivery's births by kind at `now`. @param {number} now @param {Map<string, any>} groups */
    observe(now, groups) {
      sweep(now);
      for (const k of new Set([...rates.keys(), ...groups.keys()])) {
        if (!rates.has(k)) rates.set(k, createKindRate());
        const r = /** @type {ReturnType<typeof createKindRate>} */ (rates.get(k));
        if (!r.add(now, groups.get(k)?.births ?? []) || !r.size) close(k, now, 'release');
      }
    },
    /**
     * The budget's candidates, and the births absorbed into textures.
     * @param {any[]} audible @param {Map<string, any>} groups @param {(c: any) => any} spotOf
     */
    candidates(audible, groups, spotOf) {
      const [list, absorbed] = [/** @type {any[]} */ ([]), { n: 0 }];
      for (const c of audible) {
        const [{ kind, list: e }, spot] = [birthsOf(c), spotOf(c)];
        if (isOn(kind)) absorbed.n += e.length;
        else list.push({ candidate: c, spot, priority: radiationPriority(c.ke, spot), id: c.id });
      }
      for (const [k, g] of groups) {
        if (!isOn(k)) continue;
        const [t, spot, { priority, id }] = [textures.get(k), meanSpot(g.spots), g];
        if (t) [t.spot, t.slot.priority] = [spot, priority];
        else
          list.push({ candidate: { kind: 'texture', of: k, id }, texture: k, spot, priority, id });
      }
      return { list, absorbed: absorbed.n };
    },
    /** Keep kind `k`'s new texture. @param {string} k @param {any} voice @param {any} slot @param {any} spot */
    add: (k, voice, slot, spot) => void textures.set(k, { voice, slot, spot }),
    /** Each sounding texture at `now`. @param {number} now @param {{ scale?: unknown, key?: unknown }} sk */
    update(now, sk) {
      for (const [k, t] of textures) {
        const r = /** @type {ReturnType<typeof createKindRate>} */ (rates.get(k));
        const { gain, pan } = t.spot;
        t.voice.update(now, { partials: r.partials(), rate: r.rate, gain, pan, ...sk });
        t.slot.end = t.voice.end;
      }
    },
    /** Fade every texture and forget the rates. @param {number} now */
    reset(now) {
      for (const k of [...textures.keys()]) close(k, now, 'fade');
      rates.clear();
      sweep(now);
    },
  };
}
