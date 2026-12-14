/**
 * The Particle_Palette (subatomic-expansion task 3.29; Req 35.3, 18.1, 18.2):
 * hc and the energy–wavelength conversion; the Wyman–Sloan–Shirley fit
 * against CIE 1931 table values; the sRGB matrix and curve; the spectral
 * colours of the visible band, with the held tails; the five bands, their
 * edges and line styles; the colour bins in order of energy; and stand-in
 * colours that stay clear of every visible colour. (Property 29's property
 * test is task 3.31.)
 * **Validates: Requirements 35.3, 18.1, 18.2**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as P from './particlePalette.js';

const dist = (/** @type {number[]} */ a, /** @type {number[]} */ b) =>
  Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test('hc = 1239.841984 eV·nm: 511 keV is the 2.426 pm Compton wavelength, and the round trip holds', () => {
  assert.equal(P.HC_EV_NM, 1239.841984);
  assert.ok(Math.abs(P.wavelengthNm(510998.95) * 1e3 - 2.42631) < 1e-5, 'λ in pm');
  assert.ok(Math.abs(P.wavelengthNm(2.1) - 590.401) < 1e-3);
  for (const e of [1e-3, 1.6531, 2.1, 661657, 1e8]) {
    const back = P.energyEv(P.wavelengthNm(e));
    assert.ok(Math.abs(back - e) / e < 1e-12, `${e} eV`);
  }
});

test('the multi-lobe fit follows the CIE 1931 2° table within 0.02', () => {
  // CIE 1931 2° observer: [nm, x̄, ȳ, z̄].
  const table = [
    [445, 0.3482, 0.0298, 1.7826],
    [450, 0.3362, 0.038, 1.7721],
    [500, 0.0049, 0.323, 0.272],
    [555, 0.5121, 1.0002, 0.0057],
    [600, 1.0622, 0.631, 0.0008],
    [650, 0.2835, 0.107, 0],
  ];
  for (const [nm, ...ref] of table) {
    const fit = P.cieXyz(nm);
    for (let k = 0; k < 3; k++)
      assert.ok(Math.abs(fit[k] - ref[k]) < 0.02, `${nm} nm, ${'xyz'[k]}: ${fit[k]} vs ${ref[k]}`);
  }
});

test('XYZ → sRGB (IEC 61966-2-1) and its transfer curve', () => {
  assert.equal(P.encodeSrgb(0), 0);
  assert.ok(Math.abs(P.encodeSrgb(1) - 1) < 1e-12);
  assert.ok(Math.abs(P.encodeSrgb(0.0031308) - 0.04045) < 1e-4, 'the linear toe meets the curve');
  assert.ok(Math.abs(P.encodeSrgb(0.5) - 0.7354) < 1e-4);
});

test('visible light takes its spectral colour; the fit’s far tails hold', () => {
  const at = (/** @type {number} */ nm) => P.spectralRgb(nm);
  const [violet, blue, green, yellow, orange, red] = [430, 470, 530, 570, 589, 640].map(at);
  assert.ok(violet[2] === 255 && violet[0] > 80 && violet[1] === 0, `430 nm violet ${violet}`);
  assert.ok(blue[2] === 255 && blue[0] < 30 && blue[1] > 50, `470 nm blue ${blue}`);
  assert.ok(green[1] === 255 && green[0] < 160 && green[2] < 160, `530 nm green ${green}`);
  assert.ok(yellow[0] > 240 && yellow[1] > 240 && yellow[2] < 30, `570 nm yellow ${yellow}`);
  assert.ok(orange[0] === 255 && orange[1] > 100 && orange[1] < 200 && orange[2] < 30, `589 nm ${orange}`); // prettier-ignore
  assert.ok(red[0] === 255 && red[1] < 40, `640 nm red ${red}`);
  assert.deepEqual([at(380), at(400)], [at(410), at(410)], 'violet held below 410 nm');
  assert.deepEqual([at(700), at(750)], [at(650), at(650)], 'red held above 650 nm');
  assert.deepEqual(P.photonColour(2.1), at(P.wavelengthNm(2.1)), 'a photon’s colour is its λ’s');
});

test('five bands by energy, with their edges, names and line styles', () => {
  const band = (/** @type {number} */ e) => P.photonBand(e).key;
  assert.deepEqual([0.5, 1.65, 2.1, 3.27, 50, 123, 125, 9.9e4, 1e5, 510998.95, 1274537].map(band), [
    ...['ir', 'ir', 'visible', 'uv', 'uv', 'uv', 'x', 'x', 'gamma', 'gamma', 'gamma'],
  ]);
  assert.deepEqual([P.E_RED, P.E_VIOLET, P.E_XRAY, P.E_GAMMA].map(P.energyText), [
    '1.65 eV',
    '3.26 eV',
    '124 eV',
    '100 keV',
  ]);
  assert.deepEqual(
    P.BANDS.map((b) => [b.short, b.style]),
    [
      ...[
        ['IR', 'dash'],
        ['visible', 'solid'],
        ['UV', 'dash'],
        ['X', 'double'],
        ['γ', 'double'],
      ],
    ],
  );
  assert.equal(
    P.BANDS.reduce((n, b) => n + b.bins, 0),
    P.BIN_COUNT,
  );
  assert.deepEqual([P.energyText(1274537), P.energyText(1e-3)], ['1.27 MeV', '1 meV']);
});

test('colour bins and palette position rise with energy; every bin’s centre maps back to it', () => {
  let [bin, pos] = [-1, -1];
  for (let i = 0; i <= 11000; i++) {
    const e = 10 ** (-3 + i / 1000);
    assert.ok(P.photonBin(e) >= bin && P.palettePosition(e) >= pos, `${e} eV`);
    [bin, pos] = [P.photonBin(e), P.palettePosition(e)];
  }
  assert.deepEqual([P.palettePosition(1e-3), P.palettePosition(1e8), bin], [0, 1, P.BIN_COUNT - 1]);
  for (let b = 0; b < P.BIN_COUNT; b++) assert.equal(P.photonBin(P.binEnergy(b)), b, `bin ${b}`);
  assert.notEqual(P.photonBin(510998.95), P.photonBin(1274537), '511 keV and ²²Na’s γ apart');
  assert.equal(P.photonBin(NaN), 0);
});

test('the stand-in colours stay clear of every visible colour', () => {
  const visible = Array.from({ length: 37 }, (_, k) => P.photonColour(P.binEnergy(3 + k)));
  for (const b of P.BANDS.filter((x) => x.key !== 'visible'))
    for (let k = 0; k < b.bins; k++) {
      const c = P.photonColour(P.binEnergy(b.first + k));
      const near = Math.min(...visible.map((v) => dist(v, c)));
      assert.ok(
        near > 60,
        `${b.key} bin ${k} ${c}: ${near.toFixed(0)} from the nearest visible colour`,
      );
    }
  assert.equal(P.photonCss(1e7), 'rgb(255 255 250)', 'γ whitens toward 10 MeV');
  assert.equal(P.rgbCss([0, 100, 200], 0.5), 'rgb(128 178 228)');
});
