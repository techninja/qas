/**
 * The Inspector's neutron-capture line (subatomic-expansion task 3.23, Req
 * 31.7): the text of a `captureInfo` record for each kind of Capture_Table
 * row, the Cross_Section_Scale with its Illustrative_Marker, and the last
 * capture of the shown atom.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { barnText, captureView, lastText, scaleText, SCALE_WHY } from './inspectorCompCapture.js';

const row = (sigma, channel = 'ng', limit = false) => ({ sigma, channel, limit });

test('the line names σ, the scale and the channel', () => {
  assert.deepEqual([scaleText(1), scaleText(250), scaleText(5e6), scaleText(1e12)], ['1', '250', '5×10⁶', '10¹²']);
  assert.deepEqual([barnText(0.3326), barnText(6.15), barnText(259000)], ['0.333 b', '6.15 b', '2.6×10⁵ b']);
  assert.equal(captureView(null).text, 'n capture: —');
  assert.equal(captureView([]).text, 'n capture: —', 'not a record');
  const real = captureView({ scale: 1, captured: 0, row: row(6.15), last: null });
  assert.deepEqual([real.text, real.illustrative], ['n capture: σ 6.15 b', false]);
  assert.match(real.title, /Sears.*1\/v.*tabulated cross sections\.$/);
  const scaled = captureView({ scale: 5e6, captured: 1, row: row(6.15), last: null });
  assert.deepEqual([scaled.text, scaled.illustrative, scaled.why], ['n capture: σ 6.15 b × 5×10⁶ · 1 capture', true, SCALE_WHY]);
  assert.match(scaled.title, /cross sections ×5×10⁶\.$/);
  const text = (r) => captureView({ scale: 1, captured: 0, row: r, last: null }).text;
  assert.equal(text(null), 'n capture: no thermal data, not captured');
  assert.equal(text(row(8, 'ng', true)), 'n capture: σ < 8 b (upper limit), not captured');
  assert.equal(text(row(3835, 'na')), 'absorbs neutrons by (n,α), not simulated yet');
  assert.equal(text(row(5333, 'np')), 'absorbs neutrons by (n,p), not simulated yet');
  assert.equal(text(row(680.9, 'nf')), 'absorbs neutrons by fission, not simulated yet');
}); // prettier-ignore

test('a proton capture names the proton (task 3.24)', () => {
  const l = { kind: 5, z0: 17, n0: 18, z1: 18, n1: 18, n_gamma: 1, e_star_kev: 27940.9 };
  assert.equal(lastText(l), '³⁵Cl + p → ³⁶Ar, 27.94 MeV in 1 γ');
  assert.equal(
    lastText({ ...l, z0: 1, n0: 0, z1: 2, n1: 0, n_gamma: 0 }),
    '¹H + p → ²He, breaks up',
  );
});

test('the last capture shows when it changed the shown atom', () => {
  const last = { z0: 53, n0: 74, z1: 53, n1: 75, n_gamma: 2, e_star_kev: 6826.13, here: true };
  assert.equal(lastText(last), '¹²⁷I + n → ¹²⁸I, 6.83 MeV in 2 γ');
  assert.equal(
    lastText({ ...last, z0: 2, n0: 2, z1: 2, n1: 3, n_gamma: 0 }),
    '⁴He + n → ⁵He, breaks up',
  );
  const v = captureView({ scale: 5e6, captured: 3, row: row(6.15), last });
  assert.equal(
    v.text,
    'n capture: σ 6.15 b × 5×10⁶ · 3 captures; last ¹²⁷I + n → ¹²⁸I, 6.83 MeV in 2 γ',
  );
  const elsewhere = captureView({
    scale: 5e6,
    captured: 3,
    row: row(6.15),
    last: { ...last, here: false },
  });
  assert.equal(elsewhere.text, 'n capture: σ 6.15 b × 5×10⁶ · 3 captures');
});
