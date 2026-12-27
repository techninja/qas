// β spectra of the Decay_Engine (subatomic-expansion task 3.2; design
// Component 4 revision, "Full_Tier-only Nuclides"; Req 8.11, 10.5).
//
// The allowed shape with the non-relativistic Fermi function, the same one
// `scripts/tables/subatomic/betaSpectrum.js` tabulates into the
// Detailed_Tier's `BETA_CDF` rows (task 1.4):
//
//   N(T) dT ∝ F(Z, W)·p·W·(W₀ − W)² dT,  W = 1 + T/m_ec², p = √(W² − 1),
//   F = 2πη/(1 − e^{−2πη}),  η = ±αZW/p (+ β⁻, − β⁺; Z of the daughter),
//
// integrated by composite Simpson over 64 × 16 steps in kinetic energy and
// tabulated at T = k·T_max/64 (`BETA_CDF_POINTS` = 65 values, [0] = 0, [64] = 1,
// rounded to 1e-9 like the JS table). A Full_Tier-only Nuclide decays ground
// state to ground state (Req 8.11), so its β endpoint is the channel's
// Q-value and its spectrum is this shape: an Illustrative_Marker quantity.
//
// The integral is also the phase-space factor f = ∫F·p·W·(W₀ − W)² dW
// (natural units). The Decay_Engine uses it to split a NUBASE2020 `B+` item,
// which counts β⁺ and electron capture together, by the allowed-approximation
// ratio λ_EC/λ_β⁺ = f_K/f_β⁺ with the hydrogenic K-capture factor
// f_K = (π/2)·q²·4(αZ)³ (q = Q_EC/m_ec², Z of the parent; K shell only, the
// binding energy neglected). For ²²Na's main branch it gives EC/β⁺ = 0.112
// where ENSDF has 0.104 (the design's task 3.2 note), so it is an
// Illustrative_Marker split.
//
// Cache. `BetaCache` holds the CDF and f of each Full_Tier β step the
// Decay_Engine has met, one row per Full_Tier mode index, preallocated by
// `State::new` (`BETA_CACHE_CAP` rows plus one scratch row). `decay::prepare`
// fills it at scene load for the Nuclides present, and a Nuclide that appears
// later (an op, a decay daughter) gets its row at its first decay, at the
// frame boundary. A full cache computes into the scratch row instead and
// counts a miss. The values are a pure function of the mode, so the cache
// never changes a result, only the work. Nothing here allocates after
// `BetaCache::new`.

/// Electron rest energy (keV) and fine-structure constant (CODATA 2018), as
/// `betaSpectrum.js` and `nuclides_full.rs` use them.
pub const ME_KEV: f64 = 510.998_95;
pub const ALPHA_FS: f64 = 7.297_352_5693e-3;
/// 2·m_ec² (keV): the Q_EC a β⁺ needs.
pub const TWO_ME_KEV: f64 = 2.0 * ME_KEV;
/// CDF samples per β step (64 equal intervals in kinetic energy).
pub const CDF_POINTS: usize = super::nuclides::BETA_CDF_POINTS;
const SUB: usize = 16;
/// Cached β steps; one more row is the scratch row of a full cache.
pub const BETA_CACHE_CAP: usize = 256;
/// `BetaCache::row_of` of a mode with no row yet.
pub const NO_ROW: u16 = u16::MAX;

/// Unnormalised allowed-shape density F·p·W·(W₀ − W)² at kinetic energy `t`
/// (keV) for endpoint `t0` (keV), daughter `z` and `sign` +1 (β⁻) or −1 (β⁺).
/// F·p stays finite as p → 0 for β⁻ and is 0 there for β⁺.
pub fn density(t: f64, t0: f64, z: f64, sign: f64) -> f64 {
    if t <= 0.0 && sign < 0.0 { return 0.0; }
    let (w, w0) = (1.0 + t / ME_KEV, 1.0 + t0 / ME_KEV);
    let p = libm::sqrt((w * w - 1.0).max(0.0));
    let g = 2.0 * core::f64::consts::PI * sign * ALPHA_FS * z * w; // 2πη·p
    let fp = if p == 0.0 { g } else { g / -libm::expm1(-g / p) };
    fp * w * (w0 - w) * (w0 - w)
}

/// Write the CDF of endpoint `t0` (keV) into `out` and return the phase-space
/// factor f (natural units). An endpoint ≤ 0 gives f = 0 and the step CDF
/// `[0, 1, …, 1]`.
pub fn cdf_into(t0: f64, z: u8, sign: f64, out: &mut [f64]) -> f64 {
    debug_assert_eq!(out.len(), CDF_POINTS);
    if !(t0 > 0.0) || !t0.is_finite() {
        out.fill(1.0);
        out[0] = 0.0;
        return 0.0;
    }
    let n = (CDF_POINTS - 1) * SUB;
    let h = t0 / n as f64;
    let f = |i: usize| density(i as f64 * h, t0, z as f64, sign);
    out[0] = 0.0;
    let mut acc = 0.0;
    for k in 0..CDF_POINTS - 1 {
        let mut s = 0.0;
        for j in (0..SUB).step_by(2) {
            let i = k * SUB + j;
            s += f(i) + 4.0 * f(i + 1) + f(i + 2);
        }
        acc += s * h / 3.0;
        out[k + 1] = acc;
    }
    let total = acc;
    if !(total > 0.0) {
        out.fill(1.0);
        out[0] = 0.0;
        return 0.0;
    }
    for v in out[1..CDF_POINTS - 1].iter_mut() { *v = libm::round(*v / total * 1e9) / 1e9; }
    out[CDF_POINTS - 1] = 1.0;
    total / ME_KEV
}

/// K-capture phase-space factor (π/2)·q²·4(αZ)³ of a parent of charge `z`
/// with Q_EC = `q_ec_kev` (natural units, the binding energy neglected).
pub fn capture_f(z: u8, q_ec_kev: f64) -> f64 {
    if !(q_ec_kev > 0.0) { return 0.0; }
    let q = q_ec_kev / ME_KEV;
    let az = ALPHA_FS * z as f64;
    0.5 * core::f64::consts::PI * q * q * 4.0 * az * az * az
}

/// Electron-capture share of a β⁺/EC branch with no measured split: f_K /
/// (f_K + f_β⁺), 1 when Q_EC ≤ 2m_ec² (no β⁺ possible).
pub fn ec_share(z_parent: u8, q_ec_kev: f64, f_beta_plus: f64) -> f64 {
    let fk = capture_f(z_parent, q_ec_kev);
    if !(q_ec_kev > TWO_ME_KEV) || !(f_beta_plus > 0.0) { return 1.0; }
    if !(fk > 0.0) { return 0.0; }
    fk / (fk + f_beta_plus)
}

/// The β-step cache (`State::beta_cache`), see the module comment.
#[derive(Clone, Debug, PartialEq)]
pub struct BetaCache {
    /// Cache row of each Full_Tier mode index, or `NO_ROW`.
    pub row_of: Vec<u16>,
    /// Mode index of each filled row.
    pub mode_of: Vec<u16>,
    /// Phase-space factor f of each row (`BETA_CACHE_CAP` + the scratch row).
    pub f: Vec<f64>,
    /// CDF rows, `CDF_POINTS` each.
    pub cdf: Vec<f64>,
    /// Filled rows.
    pub n: usize,
    /// Steps computed into the scratch row because the cache was full.
    pub misses: u64,
}

impl BetaCache {
    pub fn new() -> Self {
        BetaCache {
            row_of: vec![NO_ROW; super::nuclides_full::FULL_N_MODES],
            mode_of: vec![NO_ROW; BETA_CACHE_CAP],
            f: vec![0.0; BETA_CACHE_CAP + 1],
            cdf: vec![0.0; (BETA_CACHE_CAP + 1) * CDF_POINTS],
            n: 0,
            misses: 0,
        }
    }

    /// The row of Full_Tier mode `m`'s β step (endpoint `t0` keV, daughter
    /// `z`, `sign` +1 β⁻ / −1 β⁺), computed on first use. A full cache
    /// returns the scratch row, recomputed. Allocates nothing.
    pub fn row(&mut self, m: u16, t0: f64, z: u8, sign: f64) -> usize {
        let r = self.row_of.get(m as usize).copied().unwrap_or(NO_ROW);
        if r != NO_ROW { return r as usize; }
        let r = if self.n < BETA_CACHE_CAP {
            let r = self.n;
            self.n += 1;
            self.row_of[m as usize] = r as u16;
            self.mode_of[r] = m;
            r
        } else {
            self.misses += 1;
            BETA_CACHE_CAP
        };
        self.f[r] = cdf_into(t0, z, sign, &mut self.cdf[r * CDF_POINTS..(r + 1) * CDF_POINTS]);
        r
    }

    /// The CDF of row `r`.
    pub fn cdf_row(&self, r: usize) -> &[f64] { &self.cdf[r * CDF_POINTS..(r + 1) * CDF_POINTS] }
}

impl Default for BetaCache {
    fn default() -> Self { Self::new() }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::physics::nuclides::{detailed, find, BETA_CDF};

    #[test]
    fn the_shape_matches_the_detailed_tier_tables() {
        // ³H β⁻ (Q 18.59202 keV, ³He) and ¹⁴C β⁻ (156.4765 keV, ¹⁴N): the
        // Detailed_Tier rows were tabulated by betaSpectrum.js with this shape.
        for (z, n, zd) in [(1u8, 2u16, 2u8), (6, 8, 7)] {
            let e = detailed(find(z, n).unwrap()).unwrap();
            let (m, l) = (e.modes()[0], e.modes()[0].levels()[0]);
            let mut out = [0.0; CDF_POINTS];
            let f = cdf_into(l.particle_kev, zd, 1.0, &mut out);
            assert!(f > 0.0 && m.q_kev == l.particle_kev);
            let want = &BETA_CDF[l.cdf as usize];
            for k in 0..CDF_POINTS { assert!((out[k] - want[k]).abs() <= 2e-9, "Z {z} point {k}: {} vs {}", out[k], want[k]); }
        }
    }

    #[test]
    fn capture_and_positron_split_by_the_allowed_ratio() {
        // ²²Na β⁺ to the 1274.53 keV level of ²²Ne (Q_EC 2843.3243 keV):
        // EC/β⁺ near the measured 9.43/90.57 = 0.104.
        let q_ec = 2843.3243 - 1274.53;
        let mut out = [0.0; CDF_POINTS];
        let f = cdf_into(q_ec - TWO_ME_KEV, 10, -1.0, &mut out);
        let ec = ec_share(11, q_ec, f);
        eprintln!("22Na 1274.53 keV branch: EC/beta+ {:.4}", ec / (1.0 - ec));
        assert!((ec / (1.0 - ec) - 0.104).abs() < 0.02, "EC/β⁺ {}", ec / (1.0 - ec));
        // Below 2m_ec² only capture is possible; a heavy parent with a small Q
        // captures almost always (¹²⁸I's B+ item, Q_EC 1255.76 keV).
        assert_eq!(ec_share(11, 1000.0, 0.0), 1.0);
        let f128 = cdf_into(1255.7634 - TWO_ME_KEV, 52, -1.0, &mut out);
        eprintln!("128I B+ item: EC share {:.6}", ec_share(53, 1255.7634, f128));
        assert!(ec_share(53, 1255.7634, f128) > 0.999);
        assert_eq!(cdf_into(-1.0, 10, -1.0, &mut out), 0.0);
        assert_eq!((out[0], out[1], out[CDF_POINTS - 1]), (0.0, 1.0, 1.0));
    }

    #[test]
    fn the_cache_fills_once_and_overflows_into_the_scratch_row() {
        let mut c = BetaCache::new();
        let r = c.row(7, 500.0, 20, 1.0);
        assert_eq!((r, c.n, c.row(7, 999.0, 99, -1.0)), (0, 1, 0), "a row is computed once per mode");
        let cdf = c.cdf_row(r);
        assert!(cdf[0] == 0.0 && cdf[CDF_POINTS - 1] == 1.0 && cdf.windows(2).all(|w| w[0] <= w[1]));
        for m in 0..BETA_CACHE_CAP as u16 + 3 { c.row(100 + m, 300.0, 30, -1.0); }
        assert_eq!((c.n, c.misses), (BETA_CACHE_CAP, 4));
        let s = c.row(9000 % super::super::nuclides_full::FULL_N_MODES as u16, 300.0, 30, -1.0);
        assert_eq!(s, BETA_CACHE_CAP);
    }
}
