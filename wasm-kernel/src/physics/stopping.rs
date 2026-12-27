// QAS physics — the continuous slowing-down and the multiple scattering of
// charged Radiation_Particles in the implicit chamber gas
// (subatomic-expansion task 3.27; design Component 5 "Continuous
// slowing-down" and "Multiple scattering", D19; Req 34.2, 13.3).
//
// Table. `stopping.inc` is the dry-air (NIST material 104) Stopping_Table of
// task 3.27, generated from `reference/stopping.subatomic.v1.json`: per row
// the kinetic energy T (MeV), the ionising and total stopping powers
// (MeV cm²/g) and the CSDA range R (g/cm²) of ESTAR (electrons and
// positrons), PSTAR (protons) and ASTAR (alpha particles), plus the air
// density and radiation length. Task 7.2 adds the full ESTAR/ASTAR rows for
// liquid water and argon. Their stopping-power ratio to dry air adjusts an
// electron or positron segment that passes a nearby H/O or Ar atom. The same
// scaled-air areal thickness remains in use so the visible Range_Scale stays
// useful; that atom-to-material assignment is explicitly illustrative.
//
// Slowing (Req 34.2). The medium is air of density ρ·R_s, where R_s is the
// Range_Scale (`State::range_scale`): every range is shortened by the same
// factor R_s, so the ratios of ranges stay physical. A path of Δx pm is
// g = Δx·10⁻¹⁰ cm·ρ·R_s of air (`grams`). The particle's energy after it is
// the inverse of the range table, T' = R⁻¹(R(T) − g), with R(T) interpolated
// linearly in (ln T, ln R) (`range_g_cm2`, `energy_of_range`) and extended
// past the first and the last row by the power law of the end interval, so
// R(0) = 0. Walking the range table is the exact integral of the table's
// 1/S_total between the two energies, so a particle that walks its whole
// path in the medium travels R(T₀)/(ρ·R_s), its CSDA range divided by R_s,
// whatever the segment lengths. A particle stops where its residual range
// above its stop threshold E_stop is spent (`slow`, `residual_pm`); the
// caller books every segment's T − T' from `particle_ke` to the ledger's
// `medium` column, the implicit gas (Component 6). The losses include the
// electron's radiative stopping (ESTAR total), deposited in the medium too.
//
// Scattering (Req 34.2). After each segment the direction turns by the
// polar angle θ = θ₀·√(−2 ln(1 − u₁)) about a uniform azimuth φ = 2π·u₂
// (`deflect`): the space angle of a 2-D Gaussian whose projected width is
// Highland's (PDG 2024 eq. 34.15, the design's form)
//
//   θ₀ = 13.6 MeV/(βcp) · z · √(x/X₀) · (1 + 0.038·ln(x z²/(X₀ β²))),
//
// with x = g, the segment's air (`highland_theta0`; the bracket floored at
// 0). Applied per 25 pm segment the log term takes the segment's thickness,
// so the rms angle after N segments is √N·θ₀(segment), up to ~20 % below
// Highland's θ₀ of the whole path (the log term is not additive; G. R. Lynch
// and O. I. Dahl, NIM B 58, 6 (1991)). Electrons scatter visibly and α
// particles barely, which gives the thin wiggly β track and the straight α
// track. Both magnitudes are Illustrative_Marker quantities. The draws are
// keyed (seed, `Particle`, frame, 1 + the segment index, the particle's id,
// k 8 and 9) (`K_SCATTER`, rng.rs), so CLI, Wasm and Worker agree.
//
// R_s = 0 is the medium off: no slowing and no scattering, the walk of tasks
// 3.5–3.24 bit for bit. Nothing here allocates; the log table is filled once
// per process (`OnceLock`, an inline array).
use std::sync::OnceLock;

use super::particles::Kind;
use super::rng::{self, Stream};
use super::types::State;

include!("../tables/stopping.inc");

/// Centimetres per picometre.
pub const CM_PER_PM: f64 = 1e-10;
/// Highland's constant (MeV) and log coefficient (the design's form).
pub const HIGHLAND_MEV: f64 = 13.6;
pub const HIGHLAND_LOG: f64 = 0.038;
/// Draw k of the scattering's radial and azimuthal uniforms (k, k + 1) on
/// the `Particle` stream, with sub = 1 + the segment index.
pub const K_SCATTER: u32 = 8;

/// Material row used for a charged segment. Dry air is task 3.27's exact
/// path; Water and Argon are task 7.2's illustrative nearby-atom choices.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Material {
    DryAir,
    Water,
    Argon,
}

/// Illustrative atom-to-material assignment: H/O use liquid water, Ar uses
/// argon, and every other element retains dry air.
pub fn material_for_z(z: u8) -> Material {
    match z {
        1 | 8 => Material::Water,
        18 => Material::Argon,
        _ => Material::DryAir,
    }
}

const ROWS: usize = if STAR_PROTON_ROWS > STAR_ALPHA_ROWS {
    STAR_PROTON_ROWS
} else {
    STAR_ALPHA_ROWS
};
const _: () = assert!(STAR_ELECTRON_ROWS <= ROWS);

/// ln T (MeV) and ln R (g/cm²) of one kind's rows.
struct Ln { t: [f64; ROWS], r: [f64; ROWS], n: usize }

static LN: OnceLock<[Ln; 3]> = OnceLock::new();

fn rows_of(kind: Kind) -> Option<(usize, &'static [(f64, f64, f64, f64)])> {
    match kind {
        Kind::Electron | Kind::Positron => Some((0, &STAR_ELECTRON)),
        Kind::Proton => Some((1, &STAR_PROTON)),
        Kind::Alpha => Some((2, &STAR_ALPHA)),
        _ => None,
    }
}

fn material_rows(material: Material, kind: Kind) -> Option<&'static [(f64, f64, f64, f64)]> {
    match (material, kind) {
        (Material::Water, Kind::Electron | Kind::Positron) => Some(&STAR_WATER_ELECTRON),
        (Material::Water, Kind::Alpha) => Some(&STAR_WATER_ALPHA),
        (Material::Argon, Kind::Electron | Kind::Positron) => Some(&STAR_ARGON_ELECTRON),
        (Material::Argon, Kind::Alpha) => Some(&STAR_ARGON_ALPHA),
        _ => rows_of(kind).map(|(_, rows)| rows),
    }
}

fn ln_of(kind: Kind) -> Option<&'static Ln> {
    let (k, _) = rows_of(kind)?;
    let all = LN.get_or_init(|| {
        let fill = |rows: &[(f64, f64, f64, f64)]| {
            let mut l = Ln { t: [0.0; ROWS], r: [0.0; ROWS], n: rows.len() };
            for (i, r) in rows.iter().enumerate() { (l.t[i], l.r[i]) = (libm::log(r.0), libm::log(r.3)); }
            l
        };
        [fill(&STAR_ELECTRON), fill(&STAR_PROTON), fill(&STAR_ALPHA)]
    });
    Some(&all[k])
}

/// y(x) on the polyline (xs, ys), xs rising, with the end intervals extended.
fn interp(xs: &[f64], ys: &[f64], x: f64) -> f64 {
    let n = xs.len();
    let i = xs.partition_point(|&v| v <= x).saturating_sub(1).min(n - 2);
    ys[i] + (ys[i + 1] - ys[i]) * ((x - xs[i]) / (xs[i + 1] - xs[i]))
}

/// CSDA range (g/cm²) of a `kind` of kinetic energy `t_kev` in dry air; 0
/// at 0, ∞ for a neutral kind.
pub fn range_g_cm2(kind: Kind, t_kev: f64) -> f64 {
    let Some(l) = ln_of(kind) else { return f64::INFINITY };
    libm::exp(interp(&l.t[..l.n], &l.r[..l.n], libm::log(t_kev * 1e-3)))
}

/// The kinetic energy (keV) whose CSDA range is `r` g/cm²: the inverse of
/// `range_g_cm2` on the same polyline. 0 for a neutral kind.
pub fn energy_of_range(kind: Kind, r: f64) -> f64 {
    let Some(l) = ln_of(kind) else { return 0.0 };
    1e3 * libm::exp(interp(&l.r[..l.n], &l.t[..l.n], libm::log(r)))
}

/// Material stopping-power column at `t_kev`, log-log between rows. Column
/// 1 is ionising and column 2 total in the generated tuple.
pub fn material_stopping_power(material: Material, kind: Kind, t_kev: f64, col: usize) -> f64 {
    let Some(rows) = material_rows(material, kind) else {
        return 0.0;
    };
    let x = libm::log(t_kev * 1e-3);
    let s = |r: &(f64, f64, f64, f64)| if col == 1 { r.1 } else { r.2 };
    let i = rows.partition_point(|r| libm::log(r.0) <= x).saturating_sub(1).min(rows.len() - 2);
    let (a, b) = (&rows[i], &rows[i + 1]);
    let f = (x - libm::log(a.0)) / (libm::log(b.0) - libm::log(a.0));
    libm::exp(libm::log(s(a)) + f * (libm::log(s(b)) - libm::log(s(a))))
}

/// Dry-air stopping power, retained as task 3.27's public reader.
pub fn stopping_power(kind: Kind, t_kev: f64, col: usize) -> f64 {
    material_stopping_power(Material::DryAir, kind, t_kev, col)
}

/// Air (g/cm²) in `pm` of path at Range_Scale `rs`.
pub fn grams(pm: f64, rs: f64) -> f64 { pm * CM_PER_PM * AIR_DENSITY_G_CM3 * rs }

/// Path (pm) holding `g` g/cm² of air at Range_Scale `rs` > 0.
pub fn path_pm(g: f64, rs: f64) -> f64 { g / (CM_PER_PM * AIR_DENSITY_G_CM3 * rs) }

/// The path (pm) a `kind` of `t_kev` walks before its energy falls to
/// `e_stop`, at Range_Scale `rs` > 0: its residual range.
pub fn residual_pm(kind: Kind, t_kev: f64, rs: f64, e_stop: f64) -> f64 {
    path_pm((range_g_cm2(kind, t_kev) - range_g_cm2(kind, e_stop)).max(0.0), rs)
}

/// One segment of `dx_pm` of the slowing (see the module comment): (the
/// path walked, the energy after, stopped). It stops, at `e_stop`, where the
/// residual range is spent, so the path walked can be shorter than `dx_pm`.
pub fn slow(kind: Kind, t_kev: f64, dx_pm: f64, rs: f64, e_stop: f64) -> (f64, f64, bool) {
    let (r, r_stop) = (range_g_cm2(kind, t_kev), range_g_cm2(kind, e_stop));
    let g = grams(dx_pm, rs);
    if r - g <= r_stop { return (path_pm(r - r_stop, rs).clamp(0.0, dx_pm), e_stop, true); }
    let t = energy_of_range(kind, r - g).min(t_kev);
    if t <= e_stop { (dx_pm, e_stop, true) } else { (dx_pm, t, false) }
}

/// Total stopping-power ratio of `material` to dry air. The mass thickness
/// remains task 3.27's scaled air, so this changes only relative loss.
pub fn material_ratio(material: Material, kind: Kind, t_kev: f64) -> f64 {
    if material == Material::DryAir {
        return 1.0;
    }
    let air = stopping_power(kind, t_kev, 2);
    let local = material_stopping_power(material, kind, t_kev, 2);
    if air > 0.0 && local > 0.0 {
        local / air
    } else {
        1.0
    }
}

/// Residual path with the illustrative material stopping ratio.
pub fn residual_pm_material(
    kind: Kind,
    t_kev: f64,
    rs: f64,
    e_stop: f64,
    material: Material,
) -> f64 {
    residual_pm(
        kind,
        t_kev,
        rs * material_ratio(material, kind, t_kev),
        e_stop,
    )
}

/// One segment with task 7.2's material ratio. DryAir calls `slow` directly,
/// preserving task 3.27's result bits.
pub fn slow_material(
    kind: Kind,
    t_kev: f64,
    dx_pm: f64,
    rs: f64,
    e_stop: f64,
    material: Material,
) -> (f64, f64, bool) {
    if material == Material::DryAir {
        return slow(kind, t_kev, dx_pm, rs, e_stop);
    }
    slow(
        kind,
        t_kev,
        dx_pm,
        rs * material_ratio(material, kind, t_kev),
        e_stop,
    )
}

/// Highland's projected rms angle θ₀ (rad) for a `kind` of `t_kev` over
/// `dx_pm` of air at Range_Scale `rs` (see the module comment); 0 for a
/// neutral kind, no path or no medium.
pub fn highland_theta0(kind: Kind, t_kev: f64, dx_pm: f64, rs: f64) -> f64 {
    let z = kind.charge().unsigned_abs() as f64;
    if z == 0.0 || !(dx_pm > 0.0 && rs > 0.0 && t_kev > 0.0) { return 0.0; }
    let (t, e0) = (t_kev * 1e-3, kind.rest_kev() * 1e-3);
    let pc = libm::sqrt(t * (t + 2.0 * e0));
    let beta = pc / (t + e0);
    let x = grams(dx_pm, rs) / AIR_X0_G_CM2;
    let f = (1.0 + HIGHLAND_LOG * libm::log(x * z * z / (beta * beta))).max(0.0);
    HIGHLAND_MEV / (beta * pc) * z * libm::sqrt(x) * f
}

/// The scattering uniforms (u₁, u₂) of particle `id`'s segment `seg` of
/// this frame (see the module comment).
pub fn scatter_draws(st: &State, id: u32, seg: u64) -> (f64, f64) {
    let sub = 1u32.wrapping_add(seg as u32);
    (rng::uniform(st.rng_seed, Stream::Particle, st.frame_count, sub, id, K_SCATTER),
     rng::uniform(st.rng_seed, Stream::Particle, st.frame_count, sub, id, K_SCATTER + 1))
}

/// Unit `u` turned by θ = θ₀·√(−2 ln(1 − u₁)) about the azimuth φ = 2π·u₂
/// from a fixed perpendicular of `u` (see the module comment).
pub fn deflect(u: [f64; 3], theta0: f64, u1: f64, u2: f64) -> [f64; 3] {
    let theta = theta0 * libm::sqrt(-2.0 * libm::log(1.0 - u1));
    let phi = 2.0 * core::f64::consts::PI * u2;
    let e1 = super::interact::perpendicular(u);
    let e2 = [u[1] * e1[2] - u[2] * e1[1], u[2] * e1[0] - u[0] * e1[2], u[0] * e1[1] - u[1] * e1[0]];
    let (ct, st_) = (libm::cos(theta), libm::sin(theta));
    let (cp, sp) = (libm::cos(phi), libm::sin(phi));
    let v = [0, 1, 2].map(|a| ct * u[a] + st_ * (cp * e1[a] + sp * e2[a]));
    let n = libm::sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
    v.map(|x| x / n)
}

/// Set the Range_Scale (`wasm_set_range_scale`, the CLI `--range-scale`, the
/// Commands_File and worker `rangeScale`): true for a finite r ≥ 0, false,
/// changing nothing, otherwise. `RANGE_SCALE_DEFAULT` after every load; 0
/// turns the medium off.
pub fn set_range_scale(st: &mut State, r: f64) -> bool {
    if !(r >= 0.0 && r.is_finite()) { return false; }
    st.range_scale = r;
    true
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_range_table_inverts_and_matches_the_printed_rows() {
        // ASTAR 5 MeV 4.368E-03, PSTAR 1 MeV 2.867E-03, ESTAR 100 keV 1.623E-02 g/cm².
        for (kind, t, r) in [(Kind::Alpha, 5000.0, 4.368e-3), (Kind::Proton, 1000.0, 2.867e-3),
                             (Kind::Electron, 100.0, 1.623e-2), (Kind::Positron, 100.0, 1.623e-2)] {
            assert!((range_g_cm2(kind, t) / r - 1.0).abs() < 1e-12, "{kind:?}");
        }
        for kind in [Kind::Electron, Kind::Proton, Kind::Alpha] {
            for t in [1e-6, 3.85e-5, 0.5, 7.3, 140.0, 5000.0, 2e4, 1e7] {
                let back = energy_of_range(kind, range_g_cm2(kind, t));
                assert!((back / t - 1.0).abs() < 1e-12, "{kind:?} {t}: {back}");
            }
            assert_eq!(range_g_cm2(kind, 0.0), 0.0);
            assert_eq!(energy_of_range(kind, 0.0), 0.0);
        }
        assert_eq!(
            (
                range_g_cm2(Kind::Neutron, 1.0),
                range_g_cm2(Kind::Photon, 1.0)
            ),
            (f64::INFINITY, f64::INFINITY)
        );
        // Task 7.2: NIST 100 keV ESTAR and 5 MeV ASTAR values, and the
        // atom-to-material assignment. The dry-air reader is unchanged.
        assert_eq!(material_for_z(8), Material::Water);
        assert_eq!(material_for_z(18), Material::Argon);
        assert_eq!(material_for_z(6), Material::DryAir);
        assert!(
            (material_stopping_power(Material::Water, Kind::Electron, 100.0, 2) - 4.119).abs()
                < 1e-12
        );
        assert!(
            (material_stopping_power(Material::Argon, Kind::Electron, 100.0, 2) - 2.927).abs()
                < 1e-12
        );
        assert!(
            (material_stopping_power(Material::Argon, Kind::Alpha, 5000.0, 2) - 533.1).abs()
                < 1e-12
        );
        assert_eq!(
            material_stopping_power(Material::Water, Kind::Positron, 100.0, 2),
            material_stopping_power(Material::Water, Kind::Electron, 100.0, 2)
        );
        // The CSDA range is ∫ dT/S_total: between rows the log-log range's
        // slope is 1/S_total within 3 % (the interpolation's own error).
        for kind in [Kind::Electron, Kind::Proton, Kind::Alpha] {
            for t in [33.0, 1100.0, 4300.0] {
                let h = 1e-3 * t;
                let slope = (range_g_cm2(kind, t + h) - range_g_cm2(kind, t - h)) / (2.0 * h * 1e-3);
                let s = stopping_power(kind, t, 2);
                assert!((slope * s - 1.0).abs() < 0.03, "{kind:?} {t}: dR/dT·S = {}", slope * s);
            }
        }
    }

    #[test]
    fn a_segment_slows_by_the_table_and_stops_at_the_residual_range() {
        let rs = RANGE_SCALE_DEFAULT;
        // The 5 MeV α's CSDA range at the default Range_Scale: 500.07 pm.
        let path = residual_pm(Kind::Alpha, 5000.0, rs, 0.0);
        assert!((path - 500.07).abs() < 0.01, "{path}");
        let (mut t, mut walked) = (5000.0, 0.0);
        loop {
            let (w, t2, stopped) = slow(Kind::Alpha, t, 25.0, rs, 0.0);
            assert!(t2 < t && w <= 25.0);
            (t, walked) = (t2, walked + w);
            if stopped { break; }
        }
        assert!((walked - path).abs() < 1e-9 * path, "{walked} vs {path}");
        assert_eq!(t, 0.0);
        // Off: Range_Scale 0 takes no air.
        assert_eq!(grams(25.0, 0.0), 0.0);
        // Water loses more and argon less than dry air at 100 keV, by the
        // total-stopping ratios, while DryAir retains the exact old tuple.
        let air = slow(Kind::Electron, 100.0, 25.0, rs, 0.0);
        assert_eq!(
            slow_material(Kind::Electron, 100.0, 25.0, rs, 0.0, Material::DryAir),
            air
        );
        let water = slow_material(Kind::Electron, 100.0, 25.0, rs, 0.0, Material::Water);
        let argon = slow_material(Kind::Electron, 100.0, 25.0, rs, 0.0, Material::Argon);
        assert!(
            water.1 < air.1 && argon.1 > air.1,
            "water {water:?}, air {air:?}, argon {argon:?}"
        );
    }

    #[test]
    fn highland_follows_the_formula_and_deflect_keeps_unit_length() {
        let rs = RANGE_SCALE_DEFAULT;
        // 1 MeV electron over 25 pm: x/X₀ = 25e-10·1.2048e-3·7.25e7/36.62.
        let x: f64 = 25e-10 * 1.2048e-3 * 7.25e7 / 36.62;
        let (t, e0) = (1.0f64, 0.510_998_95);
        let pc = (t * (t + 2.0 * e0)).sqrt();
        let b = pc / (t + e0);
        let want = 13.6 / (b * pc) * x.sqrt() * (1.0 + 0.038 * (x / (b * b)).ln());
        assert!((highland_theta0(Kind::Electron, 1000.0, 25.0, rs) / want - 1.0).abs() < 1e-6);
        assert!(highland_theta0(Kind::Alpha, 5000.0, 25.0, rs) < 0.01, "an α barely scatters");
        assert_eq!(highland_theta0(Kind::Neutron, 1000.0, 25.0, rs), 0.0);
        assert_eq!(highland_theta0(Kind::Electron, 1000.0, 25.0, 0.0), 0.0);
        let u = [0.6, 0.0, 0.8];
        let v = deflect(u, 0.1, 0.3, 0.7);
        assert!(((v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) - 1.0).abs() < 1e-15);
        let cos = u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
        assert!((cos.acos() - 0.1 * (-2.0 * (0.7f64).ln()).sqrt()).abs() < 1e-12);
        assert_eq!(deflect(u, 0.0, 0.3, 0.7).map(|x: f64| (x * 1e12).round()), u.map(|x| (x * 1e12).round()));
    }
}
