/** Cross-platform assertions for generated orbital-fit coefficients. */
import assert from 'node:assert/strict';

/**
 * Binaryen/libm differences can move a seeded optimizer's rounded output by a
 * few last-place decimal units across architectures. The fit-error and
 * physical-bound assertions remain the scientific acceptance criteria.
 */
export const FIT_COEFFICIENT_TOLERANCE = 1e-3;

/** Compare generated numeric coefficients without changing their shape. */
export function assertFitCoefficients(actual, expected, label = 'fit coefficients') {
  assert.equal(actual.length, expected.length, `${label}: coefficient count`);
  actual.forEach((value, index) => {
    const delta = Math.abs(value - expected[index]);
    assert.ok(
      delta <= FIT_COEFFICIENT_TOLERANCE,
      `${label}[${index}]: ${value} vs ${expected[index]} (Δ ${delta})`,
    );
  });
}
