/**
 * The Particle_Palette (subatomic-expansion task 3.29; Req 35.3, 35.7, 18.1,
 * 18.2; design Component 19 "Particle_Palette"). Pure: a photon's colour from
 * its energy, which is one property with its wavelength.
 *
 * - hc = 1239.841984 eV·nm (h, c and e are exact in the SI): λ [nm] = hc / E [eV].
 * - Visible, 380–750 nm (1.65–3.26 eV): the true spectral colour of λ. The CIE
 *   1931 2° colour-matching functions in the multi-lobe form of C. Wyman,
 *   P.-P. Sloan and P. Shirley, JCGT 2(2), 1–11 (2013); XYZ → linear sRGB
 *   (IEC 61966-2-1); a colour outside the gamut mixed toward the white of
 *   its own luminance until no channel is negative; scaled so its brightest
 *   channel is 1 (brightness is the ray's intensity channel, not its colour);
 *   then the sRGB transfer curve.
 * - Outside it, stand-in palettes that are paler or non-spectral, each with a
 *   line style as a second cue: infrared maroon to crimson, dashed;
 *   ultraviolet violet to magenta, dashed; X-ray pale cyan to cyan-white,
 *   double; γ gold to white (100 keV–10 MeV, white above), double. The bands
 *   go by energy; physicists name an X or γ ray by its source (a shell or a
 *   nucleus), which a colour cannot know.
 * - Palette position (Property 29): log₁₀ E from 1 meV (0) to 100 MeV (1).
 *   Colour bins (`photonBin`, 54, in order of energy): visible 37 of 10 nm,
 *   IR 3, UV 4, X 4 and γ 6 by log E.
 * @module sim/particlePalette
 */

/** hc, eV·nm. */
export const HC_EV_NM = 1239.841984;
/** λ (nm) of a photon of `eV`, and the energy (eV) of `nm`. */
export const wavelengthNm = (/** @type {number} */ eV) => HC_EV_NM / eV;
export const energyEv = (/** @type {number} */ nm) => HC_EV_NM / nm;
/** The band edges, eV: 750 nm, 380 nm, 10 nm, 100 keV; and the palette's ends. */
export const [E_RED, E_VIOLET, E_XRAY] = [750, 380, 10].map((nm) => HC_EV_NM / nm);
export const [E_GAMMA, E_MIN, E_MAX] = [1e5, 1e-3, 1e8];

/**
 * @typedef {{ key: string, name: string, short: string, lo: number, hi: number,
 *   style: 'solid' | 'dash' | 'double', bins: number, first: number }} Band
 */
/** The bands in order of energy (`first` is the band's first colour bin). @type {readonly Band[]} */
// prettier-ignore
export const BANDS = Object.freeze([
  { key: 'ir', name: 'Infrared', short: 'IR', lo: E_MIN, hi: E_RED, style: 'dash', bins: 3, first: 0 },
  { key: 'visible', name: 'Visible', short: 'visible', lo: E_RED, hi: E_VIOLET, style: 'solid', bins: 37, first: 3 },
  { key: 'uv', name: 'Ultraviolet', short: 'UV', lo: E_VIOLET, hi: E_XRAY, style: 'dash', bins: 4, first: 40 },
  { key: 'x', name: 'X-ray', short: 'X', lo: E_XRAY, hi: E_GAMMA, style: 'double', bins: 4, first: 44 },
  { key: 'gamma', name: 'Gamma', short: 'γ', lo: E_GAMMA, hi: E_MAX, style: 'double', bins: 6, first: 48 },
].map((b) => Object.freeze(b)));
/** Colour bins in all. */
export const BIN_COUNT = 54;

/** The stand-in palettes' stops (sRGB 0–255), low to high energy; γ's run to 10 MeV. */
const STOPS = Object.freeze({
  ir: [[96, 16, 40], [168, 32, 56]], // prettier-ignore
  uv: [[167, 139, 250], [217, 70, 239]], // prettier-ignore
  x: [[125, 232, 246], [190, 246, 252], [236, 254, 255]], // prettier-ignore
  gamma: [[250, 200, 90], [255, 222, 140], [255, 255, 250]], // prettier-ignore
});
/** The fit's far tails drift in hue where the true spectral locus barely moves: held here, nm. */
export const FIT_NM = Object.freeze([410, 650]);
const clamp01 = (/** @type {number} */ t) => Math.min(1, Math.max(0, t));
/** Position of `e` between `lo` and `hi` on a log scale, clamped to [0, 1]. */
const logPos = (/** @type {number} */ e, /** @type {number} */ lo, /** @type {number} */ hi) =>
  clamp01(Math.log(e / lo) / Math.log(hi / lo));

/** The palette position of `eV`: log₁₀ E from 1 meV (0) to 100 MeV (1). @param {number} eV */
export const palettePosition = (eV) => (eV > 0 ? logPos(eV, E_MIN, E_MAX) : 0);

/**
 * One lobe of the fit: a·exp(−½((λ − μ)/σ)²), σ = σ₁ below μ and σ₂ above.
 * @param {number} x @param {number} a @param {number} mu @param {number} s1 @param {number} s2
 */
const lobe = (x, a, mu, s1, s2) => a * Math.exp(-0.5 * ((x - mu) / (x < mu ? s1 : s2)) ** 2);
/** The CIE 1931 2° x̄, ȳ, z̄ at `nm` (Wyman–Sloan–Shirley multi-lobe fit). @param {number} nm */
export function cieXyz(nm) {
  return [
    lobe(nm, 1.056, 599.8, 37.9, 31.0) + lobe(nm, 0.362, 442.0, 16.0, 26.7) + lobe(nm, -0.065, 501.1, 20.4, 26.2), // prettier-ignore
    lobe(nm, 0.821, 568.8, 46.9, 40.5) + lobe(nm, 0.286, 530.9, 16.3, 31.1),
    lobe(nm, 1.217, 437.0, 11.8, 36.0) + lobe(nm, 0.681, 459.0, 26.0, 13.8),
  ];
}
/** XYZ → linear sRGB (IEC 61966-2-1, D65). */
const XYZ_TO_RGB = [[3.2406, -1.5372, -0.4986], [-0.9689, 1.8758, 0.0415], [0.0557, -0.204, 1.057]]; // prettier-ignore
/** The sRGB transfer curve of a linear channel in [0, 1]. @param {number} c */
export const encodeSrgb = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
/**
 * The spectral colour of `nm` as sRGB 0–255: out-of-gamut mixed toward the
 * white of the same luminance, then scaled to a brightest channel of 1. Below
 * 410 nm and above 650 nm the colour holds (FIT_NM): there the true locus
 * moves by under 0.01 in x and y, while the fit's x̄/ȳ ratio falls off (at
 * 750 nm it would turn green).
 * @param {number} nm @returns {number[]}
 */
export function spectralRgb(nm) {
  const xyz = cieXyz(Math.min(FIT_NM[1], Math.max(FIT_NM[0], nm)));
  const lin = XYZ_TO_RGB.map((r) => r[0] * xyz[0] + r[1] * xyz[1] + r[2] * xyz[2]);
  const y = Math.max(xyz[1], 1e-12);
  const t = Math.max(0, ...lin.map((c) => (c < 0 ? -c / (y - c) : 0)));
  const mixed = lin.map((c) => Math.max(0, (1 - t) * c + t * y));
  const top = Math.max(...mixed);
  return mixed.map((c) => Math.round(255 * encodeSrgb(c / top)));
}
/** The stops `s` at `u` in [0, 1], linear between equally spaced stops. */
function ramp(/** @type {number[][]} */ s, /** @type {number} */ u) {
  const x = clamp01(u) * (s.length - 1);
  const i = Math.min(s.length - 2, Math.floor(x));
  return s[i].map((c, k) => Math.round(c + (s[i + 1][k] - c) * (x - i)));
}

/** The bin of `eV` in band `b`, by log E. @param {Band} b @param {number} eV */
const logBin = (b, eV) =>
  b.first + Math.min(b.bins - 1, Math.floor(b.bins * logPos(eV, b.lo, b.hi)));
/** The colour bin of `eV` (0 … BIN_COUNT − 1), non-decreasing in energy. @param {number} eV */
export function photonBin(eV) {
  if (!(eV > E_MIN)) return 0;
  if (eV < E_RED) return logBin(BANDS[0], eV);
  if (eV <= E_VIOLET) return 3 + Math.min(36, Math.max(0, Math.floor((750 - HC_EV_NM / eV) / 10)));
  return logBin(BANDS[eV < E_XRAY ? 2 : eV < E_GAMMA ? 3 : 4], eV);
}
/** The band of colour bin `bin`. @param {number} bin */
export const bandOfBin = (bin) => /** @type {Band} */ (BANDS.findLast((b) => bin >= b.first));
/** The band of `eV`. @param {number} eV */
export const photonBand = (eV) => bandOfBin(photonBin(eV));

/** The colour of a photon of `eV`, sRGB 0–255. @param {number} eV @returns {number[]} */
export function photonColour(eV) {
  const b = photonBand(eV);
  if (b.key === 'visible') return spectralRgb(wavelengthNm(eV));
  const top = b.key === 'gamma' ? 1e7 : b.hi;
  return ramp(STOPS[/** @type {'ir'} */ (b.key)], logPos(eV > E_MIN ? eV : E_MIN, b.lo, top));
}
/** The energy (eV) at the centre of colour bin `bin`: 10 nm steps in the visible, log E elsewhere. */
export function binEnergy(/** @type {number} */ bin) {
  const b = bandOfBin(bin);
  const k = bin - b.first + 0.5;
  if (b.key === 'visible') return energyEv(750 - 10 * k);
  return b.lo * (b.hi / b.lo) ** (k / b.bins);
}
/** `rgb` (0–255) as a CSS colour, mixed `white` (0–1) toward white. */
export const rgbCss = (/** @type {number[]} */ rgb, white = 0) =>
  `rgb(${rgb.map((c) => Math.round(c + (255 - c) * white)).join(' ')})`;
/** The CSS colour of a photon of `eV` (the γ source's toggle, the legends). @param {number} eV */
export const photonCss = (eV) => rgbCss(photonColour(eV));

/** `eV` as text with 3 significant digits: "1.65 eV", "124 eV", "100 keV", "1.27 MeV". */
export function energyText(/** @type {number} */ eV) {
  const [v, u] = eV >= 1e6 ? [eV / 1e6, 'MeV'] : eV >= 1e3 ? [eV / 1e3, 'keV'] : eV >= 1 ? [eV, 'eV'] : [eV * 1e3, 'meV']; // prettier-ignore
  return `${Number(v.toPrecision(3))} ${u}`;
}
