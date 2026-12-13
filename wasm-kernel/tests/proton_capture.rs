//! Subatomic-expansion task 3.24: proton capture and the Coulomb barrier
//! (design Component 18, OD15; Req 32.1, 32.2, 32.5).
//!
//! * V_C = 1.44 MeV·fm·Z/R with R = 1.2(1 + A^⅓) fm: 10.553 MeV for ¹²⁷I
//!   (4.1·10⁸ kT at 298 K) and 0.600 MeV for ¹H; E_cm is the invariant
//!   centre-of-mass kinetic energy.
//! * No proton at or below the barrier is captured at any Cross_Section_Scale,
//!   up to 10³⁰⁰ (Req 32.5), and the threshold is sharp.
//! * Above it each decision is the keyed draw (sub 2) below
//!   p = 1 − exp(−σ_pγk/πr²) with σ_pγ = f_γπR²(1 − V_C/E_cm), and the
//!   capture fraction follows σ_pγ at two energies.
//! * ¹²⁷I + p → ¹²⁸Xe sheds S_p = 8.166 MeV plus the centre-of-mass energy as
//!   1–3 photons; ²H + p → ³He and ³H + p → ⁴He as one; ¹²C + p → ¹³N,
//!   which the Decay_Engine takes to ¹³C; ¹H + p → ²He breaks up at once.
//!   Each capture conserves baryons and charge exactly, momentum
//!   to 10⁻⁹ and energy to 10⁻⁹ of E*, and keeps the ledger sum.
//! * Through the transport the capture comes before the segment's
//!   ionisation, logs its NC row and CE line, and its PE jump (the new
//!   element and charge) is booked, so the ledger sum stays put.
//! * With the layer off nothing changes.
//!
//! Run with `cargo test --release --features cli --test proton_capture -- --nocapture`.
use wasm_kernel::physics::capture::{self as cx, *};
use wasm_kernel::physics::composition::{self, derive};
use wasm_kernel::physics::composition_api::{self as api, Cause};
use wasm_kernel::physics::decay;
use wasm_kernel::physics::decay_products::{p_of, recoil_cap};
use wasm_kernel::physics::interact::{self, IX_STRIDE};
use wasm_kernel::physics::ledger;
use wasm_kernel::physics::particles::{self as pt, Kind, Spawn, C_PM_PER_FS};
use wasm_kernel::physics::pe_jump::Target;
use wasm_kernel::physics::rng::{isotropic, uniform, Stream};
use wasm_kernel::physics::*;
use wasm_kernel::scenes::load_scene_by_id_seeded;

const U_KEV: f64 = 931_494.102_42;
const KJ_PER_KEV: f64 = decay::KJ_PER_KEV;
/// k_B (eV/K), CODATA 2018 exact.
const K_B_EV: f64 = 8.617_333_262e-5;

/// atom_builder (slots H, H, H, ²H, ³H, Na⁺, Cl⁻) with the layer on, after a
/// frame for thermal velocities.
fn builder() -> Box<State> {
    let mut st = Box::new(State::new());
    assert!(load_scene_by_id_seeded(&mut st, "atom_builder", None));
    step_frame_inner(&mut st);
    st
}
fn pos(st: &State, slot: usize) -> [f64; 3] { let b = slot * ATOM_STRIDE; [st.atoms[b], st.atoms[b + 1], st.atoms[b + 2]] }
fn vel(st: &State, slot: usize) -> [f64; 3] { let b = slot * ATOM_STRIDE; [st.atoms[b + 3], st.atoms[b + 4], st.atoms[b + 5]] }
fn rest(st: &mut State, slot: usize) { for a in 3..6 { st.atoms[slot * ATOM_STRIDE + a] = 0.0; } }
fn dot(a: [f64; 3], b: [f64; 3]) -> f64 { a[0] * b[0] + a[1] * b[1] + a[2] * b[2] }
fn sub(a: [f64; 3], b: [f64; 3]) -> [f64; 3] { [a[0] - b[0], a[1] - b[1], a[2] - b[2]] }
fn scale(a: [f64; 3], k: f64) -> [f64; 3] { [a[0] * k, a[1] * k, a[2] * k] }
/// Set `slot` to the nuclide (Z, N) with `e` electrons.
fn make(st: &mut State, slot: usize, z: u8, n: u16, e: u8) {
    (st.comp.z[slot], st.comp.n[slot], st.comp.ne[slot]) = (z, n as i16, e);
    st.comp.nuclide[slot] = nuclides::find(z, n).unwrap_or(composition::NO_NUCLIDE);
    derive(st, slot);
}
/// Inject a proton 1 pm before `slot` along `u`, `b` pm off its track; its record index.
fn proton_at(st: &mut State, slot: usize, u: [f64; 3], b: f64, ke_kev: f64) -> usize {
    let a = pos(st, slot);
    let side = if u[2].abs() < 0.9 { [0.0, 0.0, 1.0] } else { [1.0, 0.0, 0.0] };
    let p = [a[0] - u[0] + b * side[0], a[1] - u[1] + b * side[1], a[2] - u[2] + b * side[2]];
    pt::inject(st, &Spawn { kind: Kind::Proton, pos: p, dir: u, ke_kev }).unwrap();
    st.particles.n - 1
}
fn ppos(st: &State, i: usize) -> [f64; 3] { [st.particles.pos[3 * i], st.particles.pos[3 * i + 1], st.particles.pos[3 * i + 2]] }
/// S_p (keV) of (Z + 1, N) from the Nuclide_Table atomic masses: M(Z, N) + M(¹H) − M(Z + 1, N).
fn s_p_kev(z: u8, n: u16) -> f64 {
    let m = |z, n| nuclides::mass_u(nuclides::find(z, n).unwrap());
    (m(z, n) + m(1, 0) - m(z + 1, n)) * U_KEV
}
/// The lab kinetic energy (keV) at which a proton has E_cm = `e` (keV) on `slot` at rest.
fn lab_for(st: &State, slot: usize, e: f64) -> f64 {
    let (m, big) = (Kind::Proton.rest_kev(), st.atoms[slot * ATOM_STRIDE + 9] * U_KEV);
    e * (e + 2.0 * (m + big)) / (2.0 * big)
}
fn encounter(st: &State, i: usize, slot: usize) -> Encounter {
    let u = [st.particles.dir[3 * i], st.particles.dir[3 * i + 1], st.particles.dir[3 * i + 2]];
    let z = st.comp.z[slot];
    let a = z as u32 + composition::neutrons(st, slot) as u32;
    let e = cm_kev(st, i, slot, u);
    Encounter { b_pm: 1.0, e_rel_ev: e * 1e3, sigma_b: sigma_pg_b(z, a, e), row_flags: 0, p: 1.0 }
}

/// A proton capture through `capture::absorb` on record `i` and `slot`,
/// checked: baryons and charge exact, momentum to 10⁻⁹ (the cap's share from
/// `medium_kev`), energy to 10⁻⁹ of E*, the ledger sum kept. Returns the
/// Capture_Event and the photons' (energy keV, direction).
fn proton_checked(st: &mut State, i: usize, slot: usize) -> ([f64; CX_STRIDE], Vec<(f64, [f64; 3])>) {
    let (z0, n0, e0) = (st.comp.z[slot], composition::neutrons(st, slot), st.comp.ne[slot]);
    let b = slot * ATOM_STRIDE;
    let (m0, v0) = (st.atoms[b + 9], vel(st, slot));
    let u = [st.particles.dir[3 * i], st.particles.dir[3 * i + 1], st.particles.dir[3 * i + 2]];
    let t_kev = st.particles.ke[i];
    let p_p = scale(u, p_of(Kind::Proton.rest_kj(), t_kev * KJ_PER_KEV));
    let p_before = [m0 * v0[0] + p_p[0], m0 * v0[1] + p_p[1], m0 * v0[2] + p_p[2]];
    let e_before = t_kev + 0.5 * m0 * dot(v0, v0) / KJ_PER_KEV;
    let (n_before, sum0, id) = (st.particles.n, ledger::sum_now(st), st.particles.id[i]);
    let enc = encounter(st, i, slot);
    assert!(absorb(st, i, slot, &enc), "({z0}, {n0}) captured");
    let row: [f64; CX_STRIDE] = events(st).rchunks_exact(CX_STRIDE).next().unwrap().try_into().unwrap();
    // The proton's keys: the γ count on sub 2, photon j's direction on sub 3, k 2j.
    assert_eq!(row[CX_N_GAMMA] as usize, gamma_count(st, SUB_PROTON, id, z0 as u32 + 1 + n0 as u32));
    for j in 0..row[CX_N_GAMMA] as usize {
        let k = n_before + j;
        let d = isotropic(st.rng_seed, Stream::Capture, st.frame_count, SUB_PROTON_PHOTON, id, 2 * j as u32);
        let dir = [st.particles.dir[3 * k], st.particles.dir[3 * k + 1], st.particles.dir[3 * k + 2]];
        assert!(dot(dir, d) > 1.0 - 1e-12, "photon {j}: {dir:?} vs {d:?} (the spawn normalises it)");
    }
    // Baryons and charge: (Z + 1, N) with the same electrons, so the atom
    // takes the proton's +1; the photons carry neither.
    assert_eq!((st.comp.z[slot], composition::neutrons(st, slot), st.comp.ne[slot]), (z0 + 1, n0, e0));
    assert_eq!((row[CX_KIND], row[CX_Z1], row[CX_N1]), (Kind::Proton as u8 as f64, (z0 + 1) as f64, n0 as f64));
    let photons: Vec<(f64, [f64; 3])> = (n_before..st.particles.n).map(|k| {
        assert_eq!(st.particles.kind[k], Kind::Photon as u8);
        (st.particles.ke[k], [st.particles.dir[3 * k], st.particles.dir[3 * k + 1], st.particles.dir[3 * k + 2]])
    }).collect();
    assert_eq!(photons.len(), row[CX_N_GAMMA] as usize);
    // Momentum: the photons leave the uncapped compound's; the cap moved the
    // velocity along the same line, its excess to `medium`.
    let m1 = st.atoms[b + 9];
    let mut p_left = p_before;
    for &(e, d) in &photons { p_left = sub(p_left, scale(d, e * KJ_PER_KEV / C_PM_PER_FS)); }
    let v_unc = scale(p_left, 1.0 / m1);
    let v1 = vel(st, slot);
    let (dv_unc, dv) = (sub(v_unc, v0), sub(v1, v0));
    let (a, c) = (dot(dv_unc, dv_unc).sqrt(), dot(dv, dv).sqrt());
    assert!((c - a.min(recoil_cap(m1))).abs() <= 1e-9 * a, "capped speed {c} of {a}");
    let cross = [dv[1] * dv_unc[2] - dv[2] * dv_unc[1], dv[2] * dv_unc[0] - dv[0] * dv_unc[2], dv[0] * dv_unc[1] - dv[1] * dv_unc[0]];
    assert!(dot(cross, cross).sqrt() <= 1e-9 * a * a, "the cap keeps the direction");
    let medium = 0.5 * m1 * (dot(v_unc, v_unc) - dot(v1, v1)) / KJ_PER_KEV;
    assert!((medium - row[CX_MEDIUM_KEV]).abs() <= 1e-9 * row[CX_E_STAR_KEV], "medium {medium} vs {}", row[CX_MEDIUM_KEV]);
    // Energy: T_p + KE_atom + S_p = Σ E_γ + KE_atom′ + medium.
    let s = s_p_kev(z0, n0);
    assert!((row[CX_S_KEV] - s).abs() < 1e-6, "S_p {} vs {s}", row[CX_S_KEV]);
    let e_after: f64 = photons.iter().map(|p| p.0).sum::<f64>() + 0.5 * m1 * dot(v1, v1) / KJ_PER_KEV + row[CX_MEDIUM_KEV];
    let err = (e_before + row[CX_S_KEV] - e_after).abs();
    assert!(err <= 1e-9 * row[CX_E_STAR_KEV], "energy error {err} keV of E* {}", row[CX_E_STAR_KEV]);
    let dsum = (ledger::sum_now(st) - sum0).abs();
    assert!(dsum < 1e-6 + 1e-12 * row[CX_E_STAR_KEV] * KJ_PER_KEV, "ledger sum moved {dsum} kJ/mol");
    let ce = api::events(st).chunks_exact(api::COMP_EVENT_STRIDE).last().unwrap().to_vec();
    assert_eq!((ce[api::CE_CAUSE] as u8, ce[api::CE_Z1]), (Cause::NucleonCapture as u8, (z0 + 1) as f64));
    assert!((ce[api::CE_DE] + s * KJ_PER_KEV).abs() < 1e-3, "CE dE {} = −S_p", ce[api::CE_DE]);
    (row, photons)
}

#[test]
fn the_barrier_matches_the_formula_and_e_cm_is_the_invariant() {
    let v_i = proton_barrier_kev(53, 127);
    assert!((v_i - 10_553.34).abs() < 0.01 && (proton_barrier_kev(1, 1) - 600.0).abs() < 1e-9, "{v_i}");
    let ratio = v_i * 1e3 / (K_B_EV * 298.0);
    assert!((ratio - 4.1096e8).abs() < 1e4, "{ratio:e} kT");
    eprintln!("V_C: ¹²⁷I {:.2} keV ({ratio:.3e} kT at 298 K), ¹H {:.2}, ²H {:.2}, ³H {:.2}, ³⁵Cl {:.2}, ²³Na {:.2} keV",
              v_i, proton_barrier_kev(1, 1), proton_barrier_kev(1, 2), proton_barrier_kev(1, 3),
              proton_barrier_kev(17, 35), proton_barrier_kev(11, 23));
    // On an atom at rest E_cm is √((m + M)² + 2MT) − (m + M): here the naive
    // form, good to a few ulp of m + M (3·10⁷ keV), so to 10⁻⁸ keV.
    let mut st = builder();
    rest(&mut st, 6);
    let (m, big) = (Kind::Proton.rest_kev(), st.atoms[6 * ATOM_STRIDE + 9] * U_KEV);
    for t in [1.0, 1e3, 2e4] {
        let i = proton_at(&mut st, 6, [0.0, 0.0, 1.0], 2.0, t);
        let want = ((m + big) * (m + big) + 2.0 * big * t).sqrt() - (m + big);
        let got = cm_kev(&st, i, 6, [0.0, 0.0, 1.0]);
        assert!((got - want).abs() < 1e-14 * (m + big) + 1e-12 * want, "T {t}: E_cm {got} vs {want}");
        assert!(got < t * big / (m + big) && got > 0.99 * t * big / (m + big), "below MT/(m + M)");
        assert!((lab_for(&st, 6, got) - t).abs() < 1e-9 * t, "the inverse");
        st.particles.n = 0;
    }
    // Two thermal bodies: ½μ|v_p − v_atom|² to 10⁻⁶.
    let i = proton_at(&mut st, 4, [0.6, 0.8, 0.0], 2.0, 2.53e-5);
    let v_p = scale([0.6, 0.8, 0.0], pt::frame_reach_pm(Kind::Proton, 2.53e-5) / pt::FRAME_FS);
    let (mp, ma) = (Kind::Proton.rest_u(), st.atoms[4 * ATOM_STRIDE + 9]);
    let dv = sub(v_p, vel(&st, 4));
    let want = 0.5 * mp * ma / (mp + ma) * dot(dv, dv) / KJ_PER_KEV;
    let got = cm_kev(&st, i, 4, [0.6, 0.8, 0.0]);
    assert!((got - want).abs() < 1e-6 * want, "thermal E_cm {got} vs ½μv² {want}");
}

#[test]
fn no_proton_at_or_below_the_barrier_is_captured_at_any_scale() {
    // Through the transport: protons of 1 eV, 1 keV and 100 keV through every
    // atom of atom_builder and an ¹²⁷I, at k up to 10³⁰⁰ (p = 1 for any σ > 0).
    for k in [1.0, 1e12, 1e30, 1e300] {
        let mut st = builder();
        make(&mut st, 6, 53, 74, 53);
        cx::set_scale(&mut st, k);
        // The medium off (task 3.27): it would stop a 1 eV or 1 keV proton
        // within 0.02 pm, before the atom 1 pm ahead.
        st.range_scale = 0.0;
        let slots = st.slots.clone();
        let before: Vec<(u8, u16)> = slots.iter().map(|&s| (st.comp.z[s], composition::neutrons(&st, s))).collect();
        for ke in [1e-3, 1.0, 100.0] {
            for &slot in &slots { let _ = proton_at(&mut st, slot, [0.0, 1.0, 0.0], 0.5, ke); }
            subatomic_frame(&mut st);
            st.particles.n = 0;
        }
        let after: Vec<(u8, u16)> = slots.iter().map(|&s| (st.comp.z[s], composition::neutrons(&st, s))).collect();
        let c = st.capture.stats;
        assert_eq!((c.captured, c.protons, st.capture.n_log), (0, 0, 0), "k {k:e}");
        assert!(c.encounters >= 21 && c.below_barrier == c.encounters, "k {k:e}: {c:?}");
        assert_eq!(before, after, "no nucleus changed");
    }
    // The threshold is sharp: at k = 10³⁰⁰, E_cm = V_C(1 − 10⁻⁹) is never
    // captured and V_C(1 + 10⁻⁹) always is, on ¹H, ³⁵Cl and ¹²⁷I at rest.
    for (slot, z, n, e) in [(2usize, 1u8, 0u16, 1u8), (6, 17, 18, 18), (6, 53, 74, 53)] {
        let v_c = proton_barrier_kev(z, z as u32 + n as u32);
        for (x, want) in [(1.0 - 1e-9, false), (1.0 + 1e-9, true)] {
            let mut st = builder();
            make(&mut st, slot, z, n, e);
            rest(&mut st, slot);
            cx::set_scale(&mut st, 1e300);
            interact::rebuild_cells(&mut st);
            let u = [0.0, 0.0, 1.0];
            let t = lab_for(&st, slot, v_c * x);
            let i = proton_at(&mut st, slot, u, 3.0, t);
            let e_cm = cm_kev(&st, i, slot, u);
            assert!((e_cm / v_c - x).abs() < 1e-12, "E_cm/V_C {}", e_cm / v_c);
            let (mut cand, p0) = (0, ppos(&st, i));
            let got = cx::segment(&mut st, i, p0, u, 0.0, 3.0, true, &mut cand);
            assert_eq!((got, cand, st.capture.stats.below_barrier), (want, 1, !want as u64), "({z}, {n}) at {x} V_C");
        }
    }
}

/// The capture decisions of `n` protons of `ke` keV on a ³⁵Cl⁻ at rest in
/// atom_builder with k: each equals draw (sub 2) < p, and the count.
fn decisions(n: u32, ke: f64, k: f64) -> (u32, f64) {
    let mut st = builder();
    make(&mut st, 6, 17, 18, 18);
    rest(&mut st, 6);
    cx::set_scale(&mut st, k);
    interact::rebuild_cells(&mut st);
    let u = [0.0, 0.0, 1.0];
    let (mut caught, mut p_seen) = (0, 0.0);
    for _ in 0..n {
        let i = proton_at(&mut st, 6, u, 4.0, ke);
        let id = st.particles.id[i];
        let p = proton_probability(sigma_pg_b(17, 35, cm_kev(&st, i, 6, u)), k);
        let want = uniform(st.rng_seed, Stream::Capture, st.frame_count, SUB_PROTON, id, K_CANDIDATE) < p;
        let (mut cand, p0) = (0, ppos(&st, i));
        let got = cx::segment(&mut st, i, p0, u, 0.0, 3.0, true, &mut cand);
        assert_eq!((got, cand), (want, 1), "proton {id}: the decision is the keyed draw below p = {p}");
        if got {
            caught += 1;
            make(&mut st, 6, 17, 18, 18);
            rest(&mut st, 6);
        }
        st.particles.n = 0;
        p_seen = p;
    }
    (caught, p_seen)
}

#[test]
fn the_capture_probability_follows_sigma_pg() {
    // k for p = 1/2 at 20 MeV; at 10 MeV σ_pγ has the smaller (1 − V_C/E_cm).
    let mut st = builder();
    make(&mut st, 6, 17, 18, 18);
    rest(&mut st, 6);
    let e = |t: f64, st: &mut State| {
        let i = proton_at(st, 6, [0.0, 0.0, 1.0], 4.0, t);
        let e = cm_kev(st, i, 6, [0.0, 0.0, 1.0]);
        st.particles.n = 0;
        e
    };
    let (e20, e10) = (e(2e4, &mut st), e(1e4, &mut st));
    let (s20, s10) = (sigma_pg_b(17, 35, e20), sigma_pg_b(17, 35, e10));
    let k = core::f64::consts::LN_2 * core::f64::consts::PI * R_INT_PM * R_INT_PM / (s20 * BARN_PM2);
    let n = 2000;
    for (ke, want_p) in [(2e4, 0.5), (1e4, 1.0 - 0.5f64.powf(s10 / s20))] {
        let (caught, p) = decisions(n, ke, k);
        assert!((p - want_p).abs() < 1e-9, "p {p} vs {want_p}");
        let sd = (n as f64 * p * (1.0 - p)).sqrt();
        let z = (caught as f64 - n as f64 * p) / sd;
        eprintln!("{ke:e} keV on ³⁵Cl (k {k:.4e}): {caught} of {n} captured, expected {:.1} ± {sd:.1} ({z:+.2}σ)",
                  n as f64 * p);
        assert!(z.abs() < 4.0, "{z}σ");
    }
    eprintln!("σ_pγ(³⁵Cl): {s20:.5e} b at E_cm {e20:.2} keV, {s10:.5e} b at {e10:.2} keV (V_C {:.2} keV)",
              proton_barrier_kev(17, 35));
}

#[test]
fn iodine_127_plus_a_proton_makes_xenon_128() {
    let s = s_p_kev(53, 74);
    assert!((s - 8166.0).abs() < 1.0, "S_p(¹²⁸Xe) {s}");
    let mut counts = [0usize; 4];
    for trial in 0..24u32 {
        let mut st = builder();
        make(&mut st, 6, 53, 74, 53);
        st.frame_count += trial as u64; // new keys
        let i = proton_at(&mut st, 6, [0.6, 0.8, 0.0], 3.0, 2e4);
        let (row, photons) = proton_checked(&mut st, i, 6);
        counts[photons.len()] += 1;
        assert_eq!((st.comp.z[6], st.comp.ne[6], st.comp.net[6]), (54, 53, 1), "¹²⁸Xe⁺");
        if photons.len() > 1 { assert!(row[CX_FLAGS] as u32 & CXF_SPLIT != 0); }
        let e_cm = row[CX_E_REL_EV] * 1e-3;
        let sigma = sigma_pg_b(53, 127, e_cm);
        assert!(e_cm > proton_barrier_kev(53, 127) && (row[CX_SIGMA_B] - sigma).abs() < 1e-12 * sigma);
        if trial == 0 {
            eprintln!("¹²⁷I + p (20 MeV): S_p {s:.3} keV, E_cm {e_cm:.3} keV, E* {:.3} keV (E* − S_p − E_cm {:.3} keV), \
                       σ_pγ {:.4e} b, {} γ {:?} keV, recoil kept {:.4} eV, {:.4} keV to medium",
                      row[CX_E_STAR_KEV], row[CX_E_STAR_KEV] - s - e_cm, row[CX_SIGMA_B], photons.len(),
                      photons.iter().map(|p| p.0).collect::<Vec<_>>(), row[CX_RECOIL_KEV] * 1e3, row[CX_MEDIUM_KEV]);
        }
        // ¹²⁸Xe is stable: nothing decays at the next boundary.
        assert!(nuclides::is_stable(st.comp.nuclide[6]));
        st.particles.n = 0;
        decay::set_scale(&mut st, 1e30);
        subatomic_frame(&mut st);
        assert_eq!((st.comp.z[6], composition::neutrons(&st, 6)), (54, 74));
    }
    eprintln!("24 captures on ¹²⁷I: photon counts 1/2/3 = {}/{}/{}", counts[1], counts[2], counts[3]);
    assert!(counts[1] > 0 && counts[2] > 0 && counts[3] > 0, "{counts:?}");
}

#[test]
fn light_targets_conserve_and_an_unbound_product_breaks_up() {
    // ²H + p → ³He and ³H + p → ⁴He, one photon each (no bound excited state).
    for (slot, z, n, want_s) in [(3usize, 1u8, 1u16, 5493.5), (4, 1, 2, 19_813.9)] {
        let mut st = builder();
        let i = proton_at(&mut st, slot, [1.0, 0.0, 0.0], 2.0, 2e4);
        let (row, photons) = proton_checked(&mut st, i, slot);
        assert!((row[CX_S_KEV] - want_s).abs() < 0.1, "S_p {}", row[CX_S_KEV]);
        assert_eq!(photons.len(), 1);
        let e_cm = row[CX_E_REL_EV] * 1e-3;
        eprintln!("({z}, {n}) + p (20 MeV): S_p {:.3} keV, E_cm {e_cm:.3} keV, E* {:.3} keV: E* − S_p is {:.3} keV below \
                   E_cm (the Newtonian merge); γ {:.3} keV", row[CX_S_KEV], row[CX_E_STAR_KEV],
                  e_cm - (row[CX_E_STAR_KEV] - row[CX_S_KEV]), photons[0].0);
    }
    // ¹²C + p → ¹³N, radioactive (β⁺/EC, 9.97 min): the Decay_Engine takes it
    // to ¹³C from the next boundary.
    let mut st = builder();
    make(&mut st, 6, 6, 6, 6);
    let i = proton_at(&mut st, 6, [1.0, 0.0, 0.0], 2.0, 2e4);
    let (row, _) = proton_checked(&mut st, i, 6);
    assert!(!nuclides::is_stable(st.comp.nuclide[6]), "¹³N");
    st.particles.n = 0;
    decay::set_scale(&mut st, 1e30);
    subatomic_frame(&mut st);
    assert_eq!((st.comp.z[6], composition::neutrons(&st, 6)), (6, 7), "¹³N → ¹³C");
    eprintln!("¹²C + p (20 MeV): S_p {:.3} keV, E* {:.3} keV, {} γ; ¹³N decayed to ¹³C at the next boundary",
              row[CX_S_KEV], row[CX_E_STAR_KEV], row[CX_N_GAMMA]);
    // ¹H + p → ²He, unbound: no γ, the breakup sheds a proton at once and the
    // ledger sum is kept.
    let mut st = builder();
    let i = proton_at(&mut st, 2, [1.0, 0.0, 0.0], 2.0, 2e4);
    let (n_before, sum0) = (st.particles.n, ledger::sum_now(&st));
    let enc = encounter(&st, i, 2);
    assert!(absorb(&mut st, i, 2, &enc));
    let r = st.capture.last;
    assert_eq!((r[CX_FLAGS] as u32 & CXF_BREAKUP, r[CX_N_GAMMA], st.capture.stats.breakups), (CXF_BREAKUP, 0.0, 1));
    assert_eq!((st.comp.z[2], composition::neutrons(&st, 2)), (1, 0), "²He → ¹H + p");
    assert_eq!(st.particles.kind[n_before], Kind::Proton as u8, "the shed proton");
    let dsum = (ledger::sum_now(&st) - sum0).abs();
    assert!(dsum < 1e-3, "ledger sum moved {dsum}");
    eprintln!("¹H + p (20 MeV): E* {:.3} keV (S_p {:.3}), the breakup proton takes {:.3} keV", r[CX_E_STAR_KEV], r[CX_S_KEV],
              st.particles.ke[n_before]);
}

#[test]
fn through_the_transport_the_capture_precedes_ionisation_and_its_pe_jump_is_booked() {
    // A 20 MeV proton straight at the lone H (b 0.3 pm, where Bohr's transfer
    // would ionise it): at k = 10³⁰⁰ it is captured first (²He breaks up) and
    // no ionisation is logged; at k = 0 the same proton ionises the H.
    let mut ionised = [0usize; 2];
    for (j, k) in [1e300, 0.0].into_iter().enumerate() {
        let mut st = builder();
        cx::set_scale(&mut st, k);
        let _ = proton_at(&mut st, 2, [0.0, 0.0, 1.0], 0.3, 2e4);
        subatomic_frame(&mut st);
        ionised[j] = interact::events(&st).chunks_exact(IX_STRIDE).filter(|r| r[interact::IX_SLOT] == 2.0).count();
        assert_eq!(st.capture.stats.protons > 0, k > 0.0, "k {k:e}");
    }
    assert_eq!(ionised, [0, 1], "capture first, else the ionisation");
    // A 20 MeV proton along +z at the Cl⁻, γ = 0: ³⁵Cl⁻ + p → ³⁶Ar, an NC row
    // and a CE line; the new element and charge move the PE, which the
    // transport stage's `ionization` target books, so the ledger sum stays put.
    let mut st = Box::new(State::new());
    assert!(load_scene_by_id_seeded(&mut st, "atom_builder", None));
    set_gamma(&mut st, 0.0);
    decay::set_scale(&mut st, 0.0);
    cx::set_scale(&mut st, 1e12);
    let mut sums = Vec::new();
    let mut id = 0;
    for f in 0..12u64 {
        if f == 4 {
            let a = pos(&st, 6);
            id = pt::inject(&mut st, &Spawn { kind: Kind::Proton, pos: [a[0] + 2.0, a[1], a[2] - 150.0],
                                              dir: [0.0, 0.0, 1.0], ke_kev: 2e4 }).unwrap();
        }
        step_frame_inner(&mut st);
        if f == 4 {
            let rows: Vec<&[f64]> = events(&st).chunks_exact(CX_STRIDE).collect();
            assert_eq!(rows.len(), 1);
            let r = rows[0];
            assert_eq!([r[CX_PARTICLE], r[CX_KIND], r[CX_SLOT], r[CX_Z0], r[CX_N0], r[CX_Z1], r[CX_N1]],
                       [id as f64, 5.0, 6.0, 17.0, 18.0, 18.0, 18.0]);
            assert!((r[CX_S_KEV] - s_p_kev(17, 18)).abs() < 1e-6 && r[CX_FLAGS] as u32 & CXF_SCALED != 0);
            assert_eq!((st.comp.ne[6], st.comp.net[6]), (18, 0), "³⁶Ar, neutral");
            let ce = api::events(&st).chunks_exact(api::COMP_EVENT_STRIDE).last().unwrap().to_vec();
            assert_eq!(ce[api::CE_CAUSE] as u8, Cause::NucleonCapture as u8);
            assert!((ce[api::CE_DE] + s_p_kev(17, 18) * KJ_PER_KEV).abs() < 1e-3, "CE dE {}", ce[api::CE_DE]);
            assert!(!(0..st.particles.n).any(|j| st.particles.id[j] == id), "the proton is gone");
            eprintln!("³⁵Cl⁻ + p (20 MeV) in the transport: S_p {:.3} keV, E_cm {:.3} keV, E* {:.3} keV, {} γ {:?} keV",
                      r[CX_S_KEV], r[CX_E_REL_EV] * 1e-3, r[CX_E_STAR_KEV], r[CX_N_GAMMA],
                      &r[CX_E_GAMMA..CX_E_GAMMA + r[CX_N_GAMMA] as usize]);
        }
        sums.push(ledger::row(&st).unwrap()[ledger::LG_SUM]);
    }
    let j = st.ledger.jump;
    let d = (sums[5] - sums[3]).abs();
    let drift = sums.iter().map(|s| (s - sums[0]).abs()).fold(0.0, f64::max);
    eprintln!("PE jump booked to ionization {:.4} kJ/mol (probes {}); the sum moved {d:.3e} across the capture, drift {drift:.3e}",
              j.booked[Target::Ionization as usize], j.probes);
    assert!(j.booked[Target::Ionization as usize].abs() > 50.0, "the Cl⁻ → Ar jump was booked");
    assert!(d < 5e-2 && drift < 0.1, "the sum moved {d} across the capture (drift {drift})");
}

#[test]
fn with_the_layer_off_nothing_changes() {
    let run = |spawn: bool| {
        let mut st = Box::new(State::new());
        assert!(load_scene_by_id_seeded(&mut st, "atom_builder", None));
        api::set_layer(&mut st, false);
        cx::set_scale(&mut st, 1e12);
        for _ in 0..6 {
            if spawn {
                let a = pos(&st, 6);
                let s = Spawn { kind: Kind::Proton, pos: [a[0], a[1], a[2] - 100.0], dir: [0.0, 0.0, 1.0], ke_kev: 2e4 };
                assert_eq!(pt::inject(&mut st, &s), Err(pt::SpawnError::LayerOff));
            }
            step_frame_inner(&mut st);
        }
        st
    };
    let (plain, tried) = (run(false), run(true));
    assert_eq!(plain.atoms, tried.atoms);
    assert_eq!((tried.capture.stats, tried.capture.n_log, tried.particles.n), (CaptureStats::default(), 0, 0));
}
