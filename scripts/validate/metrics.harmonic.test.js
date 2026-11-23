// Feature: physics-platform-buildout, Property 38: Harmonic frequency formula
/**
 * Property test for the Morse harmonic frequency in `metrics.js`:
 * ω = α·√(2·De/μ), μ = m_i·m_j/(m_i + m_j), checked against an independent
 * SI computation, its scaling laws, mass symmetry, and known diatomics.
 * **Validates: Requirements 21.1**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { harmonicOmega, harmonicWavenumber } from './metrics.js';

const RUNS = { numRuns: 200 };
const N_A = 6.02214076e23; // mol⁻¹ (exact, SI 2019)
const AMU_KG = 1.6605390666e-27; // kg (CODATA 2018)
const C_M_PER_S = 299792458; // m/s (exact)

/** Independent SI route: k = 2·De·α², ω = √(k/μ), ν̃ = ω/(2πc) in cm⁻¹. */
function siWavenumber(alpha, De, mi, mj) {
  const deJ = (De * 1000) / N_A;
  const alphaM = alpha * 1e10;
  const muKg = ((mi * mj) / (mi + mj)) * AMU_KG;
  const omega = Math.sqrt((2 * deJ * alphaM * alphaM) / muKg); // rad/s
  return omega / (2 * Math.PI * C_M_PER_S * 100);
}

const relErr = (a, b) => Math.abs(a - b) / Math.abs(b);
const range = (min, max) => fc.double({ min, max, noNaN: true, noDefaultInfinity: true });
const alpha = range(0.5, 3); // Å⁻¹
const De = range(10, 1000); // kJ/mol
const mass = range(1, 240); // amu
const factor = range(0.1, 10);

test('P38: agrees with an independent SI computation to 1e-9', () => {
  fc.assert(
    fc.property(alpha, De, mass, mass, (a, d, mi, mj) => {
      const nu = harmonicWavenumber(a, d, mi, mj);
      assert.ok(relErr(nu, siWavenumber(a, d, mi, mj)) <= 1e-9, `${nu}`);
      const omegaRadFs = siWavenumber(a, d, mi, mj) * 2 * Math.PI * 2.99792458e-5;
      assert.ok(relErr(harmonicOmega(a, d, mi, mj), omegaRadFs) <= 1e-9);
    }),
    RUNS,
  );
});

test('P38: ν̃ ∝ α, ∝ √De, ∝ 1/√μ', () => {
  fc.assert(
    fc.property(alpha, De, mass, mass, factor, (a, d, mi, mj, k) => {
      const base = harmonicWavenumber(a, d, mi, mj);
      assert.ok(relErr(harmonicWavenumber(k * a, d, mi, mj), k * base) <= 1e-12);
      assert.ok(relErr(harmonicWavenumber(a, k * d, mi, mj), Math.sqrt(k) * base) <= 1e-12);
      // Scaling both masses by k scales μ by k.
      assert.ok(relErr(harmonicWavenumber(a, d, k * mi, k * mj), base / Math.sqrt(k)) <= 1e-12);
    }),
    RUNS,
  );
});

test('P38: symmetric in m_i and m_j', () => {
  fc.assert(
    fc.property(alpha, De, mass, mass, (a, d, mi, mj) => {
      assert.ok(relErr(harmonicOmega(a, d, mj, mi), harmonicOmega(a, d, mi, mj)) <= 1e-15);
    }),
    RUNS,
  );
});

test('P38: known diatomics H₂ and HCl', () => {
  const h2 = harmonicWavenumber(1.942, 458, 1.008, 1.008);
  assert.ok(relErr(h2, 4401) <= 0.01, `H2 ${h2}`);
  const hcl = harmonicWavenumber(1.868, 445.6, 1.008, 35.45);
  assert.ok(relErr(hcl, 2991) <= 0.01, `HCl ${hcl}`);
});
