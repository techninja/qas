/**
 * The absorption channel of each Capture_Table nuclide (subatomic-expansion
 * task 3.22, Req 31.3; design Component 18, OD11). NCNR lists the total
 * absorption σ_a, which is radiative capture (n,γ) for almost every nuclide.
 * The nuclides below absorb thermal neutrons mainly through another channel,
 * so their σ_a is not an (n,γ) cross section and the kernel does not capture
 * them in v1 (OD11). Every other row is `ng`.
 *
 * The shares are rounded thermal values from the evaluated libraries
 * (ENDF/B-VIII.0), given for orientation only; the build reads no number from
 * here. Rows with a smaller charged-particle share, such as ³⁵Cl(n,p) and
 * ⁴⁰K(n,p), stay `ng` because radiative capture dominates.
 * @module scripts/tables/subatomic/captureChannels
 */

/** Channel codes, in the kernel's order (`CAPTURE_NG` = 0 …). */
export const CHANNELS = Object.freeze({
  ng: 'radiative capture (n,γ): the nucleus keeps the neutron and emits γ rays',
  np: '(n,p): the nucleus emits a proton; not captured in v1 (OD11)',
  na: '(n,α) or (n,t)α: the nucleus emits an α particle; not captured in v1 (OD11)',
  nf: 'fission (n,f): the nucleus splits; not captured in v1 (OD11)',
});
export const CHANNEL_CODES = Object.freeze(Object.keys(CHANNELS));

/**
 * @typedef {{ z: number, a: number, channel: 'np' | 'na' | 'nf', reaction: string,
 *   share: string }} Marked
 */
/** @type {readonly Marked[]} */
export const MARKED = Object.freeze([
  { z: 2, a: 3, channel: 'np', reaction: '³He(n,p)³H', share: '(n,p) ≈ 100 %; (n,γ) ≈ 0.03 mb' },
  { z: 3, a: 6, channel: 'na', reaction: '⁶Li(n,t)⁴He', share: '(n,t) > 99.9 %; (n,γ) ≈ 0.04 b' },
  { z: 5, a: 10, channel: 'na', reaction: '¹⁰B(n,α)⁷Li', share: '(n,α) > 99.9 %; (n,γ) < 1 b' },
  { z: 7, a: 14, channel: 'np', reaction: '¹⁴N(n,p)¹⁴C', share: '(n,p) ≈ 96 %; (n,γ) ≈ 0.08 b' },
  { z: 8, a: 17, channel: 'na', reaction: '¹⁷O(n,α)¹⁴C', share: '(n,α) ≈ 99.8 %; (n,γ) ≈ 0.5 mb' },
  { z: 92, a: 233, channel: 'nf', reaction: '²³³U(n,f)', share: 'fission ≈ 92 %' },
  { z: 92, a: 235, channel: 'nf', reaction: '²³⁵U(n,f)', share: 'fission ≈ 86 %' },
  { z: 94, a: 239, channel: 'nf', reaction: '²³⁹Pu(n,f)', share: 'fission ≈ 74 %' },
]);

/** The channel of (z, a): its mark, or `ng`. @param {number} z @param {number} a */
export const channelOf = (z, a) => MARKED.find((m) => m.z === z && m.a === a)?.channel ?? 'ng';
