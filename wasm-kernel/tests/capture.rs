//! Subatomic-expansion task 3.23: neutron capture (design Component 18,
//! OD11, OD15; Req 31.4–31.7, 6.1, 6.2).
//!
//! * ¹H(n,γ)²H sheds S_n = 2224.566 keV from the AME2020 masses as one
//!   photon of 2223.25 keV (the rest is the deuteron's recoil), and
//!   ¹²⁷I(n,γ)¹²⁸I sheds S_n = 6826.1 keV as 1–3 photons; ¹²⁸I then decays
//!   through the Decay_Engine to ¹²⁸Xe or ¹²⁸Te.
//! * Each capture conserves baryons and charge exactly, momentum to 10⁻⁹
//!   (with the cap's share rebuilt from `medium_kev`) and energy to 10⁻⁹ of
//!   E*, and keeps the ledger sum.
//! * Each decision is the keyed draw below p = 1 − exp(−σ_th√(E_th/E)k/πr²),
//!   and the capture fraction follows σ ∝ 1/v at two energies.
//! * k = 0 captures nothing; `np`, `na`, `nf` and `LIMIT` rows and nuclides
//!   without a row never capture.
//! * An unbound Compound_Nucleus breaks up at the same boundary, continuing
//!   the slot's breakup keys.
//! * The recoil of a capture γ on an I₂ molecule (Szilard–Chalmers) breaks
//!   the I–I bond (`iodine_recoil_breaks_the_i2_bond`, which prints it).
//!
//! Run with `cargo test --release --features cli --test capture -- --nocapture`.
use wasm_kernel::physics::breakup;
use wasm_kernel::physics::capture::{self as cx, *};
use wasm_kernel::physics::composition::{self, derive};
use wasm_kernel::physics::composition_api::{self as api, Cause};
use wasm_kernel::physics::decay::{self, DE_FLAGS, DF_BREAKUP};
use wasm_kernel::physics::decay_products::recoil_cap;
use wasm_kernel::physics::interact;
use wasm_kernel::physics::ledger;
use wasm_kernel::physics::particles::{self as pt, Kind, Spawn, C_PM_PER_FS};
use wasm_kernel::physics::rng::{isotropic, uniform, Stream};
use wasm_kernel::physics::*;
use wasm_kernel::scenes::{self, load_scene_by_id_seeded, Geometry, Ignition, SceneDef, A, B};

const THERMAL_KEV: f64 = 2.53e-5;
const U_KEV: f64 = 931_494.102_42;
const KJ_PER_KEV: f64 = decay::KJ_PER_KEV;

fn builder() -> Box<State> {
    let mut st = Box::new(State::new());
    assert!(load_scene_by_id_seeded(&mut st, "atom_builder", None));
    step_frame_inner(&mut st); // thermal velocities
    st
}
fn pos(st: &State, slot: usize) -> [f64; 3] { let b = slot * ATOM_STRIDE; [st.atoms[b], st.atoms[b + 1], st.atoms[b + 2]] }
fn vel(st: &State, slot: usize) -> [f64; 3] { let b = slot * ATOM_STRIDE; [st.atoms[b + 3], st.atoms[b + 4], st.atoms[b + 5]] }
fn dot(a: [f64; 3], b: [f64; 3]) -> f64 { a[0] * b[0] + a[1] * b[1] + a[2] * b[2] }
fn sub(a: [f64; 3], b: [f64; 3]) -> [f64; 3] { [a[0] - b[0], a[1] - b[1], a[2] - b[2]] }
fn scale(a: [f64; 3], k: f64) -> [f64; 3] { [a[0] * k, a[1] * k, a[2] * k] }
/// Set `slot` to the nuclide (Z, N) with `e` electrons.
fn make(st: &mut State, slot: usize, z: u8, n: u16, e: u8) {
    (st.comp.z[slot], st.comp.n[slot], st.comp.ne[slot]) = (z, n as i16, e);
    st.comp.nuclide[slot] = nuclides::find(z, n).unwrap_or(composition::NO_NUCLIDE);
    derive(st, slot);
}
/// Inject a neutron 1 pm before `slot` along `u`, `b` pm off its track; its record index.
fn neutron_at(st: &mut State, slot: usize, u: [f64; 3], b: f64, ke_kev: f64) -> usize {
    let a = pos(st, slot);
    let side = if u[2].abs() < 0.9 { [0.0, 0.0, 1.0] } else { [1.0, 0.0, 0.0] };
    let p = [a[0] - u[0] + b * side[0], a[1] - u[1] + b * side[1], a[2] - u[2] + b * side[2]];
    pt::inject(st, &Spawn { kind: Kind::Neutron, pos: p, dir: u, ke_kev }).unwrap();
    st.particles.n - 1
}
/// S (keV) of a neutron capture on (Z, N), from the Nuclide_Table masses.
fn s_n_kev(z: u8, n: u16) -> f64 {
    let m = |z, n| nuclides::mass_u(nuclides::find(z, n).unwrap());
    (m(z, n) + Kind::Neutron.rest_u() - m(z, n + 1)) * U_KEV
}

/// A capture through `capture::absorb` on record `i` and `slot`, checked:
/// baryons and charge exact, momentum to 10⁻⁹ (the cap's share from
/// `medium_kev`), energy to 10⁻⁹ of E*, the ledger sum kept. Returns the
/// Capture_Event and the photons' (energy keV, direction).
fn capture_checked(st: &mut State, i: usize, slot: usize) -> ([f64; CX_STRIDE], Vec<(f64, [f64; 3])>) {
    let (z0, n0, e0) = (st.comp.z[slot], composition::neutrons(st, slot), st.comp.ne[slot]);
    let b = slot * ATOM_STRIDE;
    let (m0, v0) = (st.atoms[b + 9], vel(st, slot));
    let u = [st.particles.dir[3 * i], st.particles.dir[3 * i + 1], st.particles.dir[3 * i + 2]];
    let t_kev = st.particles.ke[i];
    let p_n = scale(u, decay_products_p(Kind::Neutron.rest_kj(), t_kev * KJ_PER_KEV));
    let p_before = [m0 * v0[0] + p_n[0], m0 * v0[1] + p_n[1], m0 * v0[2] + p_n[2]];
    let e_before = t_kev + 0.5 * m0 * dot(v0, v0) / KJ_PER_KEV;
    let (n_before, sum0) = (st.particles.n, ledger::sum_now(st));
    let Lookup::Sigma(sigma_b, row_flags) = lookup(z0, n0) else { panic!("({z0}, {n0}) has no capture row") };
    let enc = Encounter { b_pm: 1.0, e_rel_ev: relative_ev(st, i, slot, u), sigma_b, row_flags, p: 1.0 };
    assert!(absorb(st, i, slot, &enc), "({z0}, {n0}) captured");
    let row: [f64; CX_STRIDE] = events(st).rchunks_exact(CX_STRIDE).next().unwrap().try_into().unwrap();
    // Baryons and charge: the photons carry neither.
    assert_eq!((st.comp.z[slot], composition::neutrons(st, slot), st.comp.ne[slot]), (z0, n0 + 1, e0));
    let photons: Vec<(f64, [f64; 3])> = (n_before..st.particles.n).map(|k| {
        assert_eq!(st.particles.kind[k], Kind::Photon as u8);
        (st.particles.ke[k], [st.particles.dir[3 * k], st.particles.dir[3 * k + 1], st.particles.dir[3 * k + 2]])
    }).collect();
    assert_eq!(photons.len(), row[CX_N_GAMMA] as usize);
    for (j, &(e, _)) in photons.iter().enumerate() { assert_eq!(e, row[CX_E_GAMMA + j]); }
    // Momentum: what the photons leave is the uncapped compound's, and the
    // cap moved the velocity along the same line, its excess to `medium`.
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
    // Energy: T_n + KE_atom + S_n = Σ E_γ + KE_atom′ + medium.
    let s = s_n_kev(z0, n0);
    assert!((row[CX_S_KEV] - s).abs() < 1e-6, "S {} vs {s}", row[CX_S_KEV]);
    let e_after: f64 = photons.iter().map(|p| p.0).sum::<f64>() + 0.5 * m1 * dot(v1, v1) / KJ_PER_KEV + row[CX_MEDIUM_KEV];
    let err = (e_before + row[CX_S_KEV] - e_after).abs();
    assert!(err <= 1e-9 * row[CX_E_STAR_KEV], "energy error {err} keV of E* {}", row[CX_E_STAR_KEV]);
    let dsum = (ledger::sum_now(st) - sum0).abs();
    assert!(dsum < 1e-6 + 1e-12 * row[CX_E_STAR_KEV] * KJ_PER_KEV, "ledger sum moved {dsum} kJ/mol");
    (row, photons)
}
/// The momentum (u·pm/fs) of a body of rest energy `m` and kinetic energy `t` (kJ/mol).
fn decay_products_p(m: f64, t: f64) -> f64 { wasm_kernel::physics::decay_products::p_of(m, t) }

#[test]
fn hydrogen_capture_gives_deuterium_and_one_2224_kev_photon() {
    let s = s_n_kev(1, 0);
    assert!((s - 2224.566).abs() < 2e-3, "S_n(²H) {s}");
    for (ke, moving) in [(THERMAL_KEV, false), (THERMAL_KEV, true), (1e-3, true), (1.0, true), (1000.0, true)] {
        let mut st = builder();
        if !moving { for a in 3..6 { st.atoms[2 * ATOM_STRIDE + a] = 0.0; } }
        let i = neutron_at(&mut st, 2, [1.0, 0.0, 0.0], 2.0, ke);
        let (row, photons) = capture_checked(&mut st, i, 2);
        assert_eq!(photons.len(), 1, "²H has no bound excited state");
        let e_star = row[CX_E_STAR_KEV];
        // The photon takes E* less the deuteron's recoil E²/2Mc², 1.32 keV.
        let m_d = st.atoms[2 * ATOM_STRIDE + 9] * U_KEV;
        if !moving && ke == THERMAL_KEV {
            // To the neutron's 6.9 keV/c of momentum, which shifts E_γ by < 0.01 keV.
            assert!((photons[0].0 - (e_star - photons[0].0 * photons[0].0 / (2.0 * m_d))).abs() < 0.01, "{photons:?}");
            assert!((photons[0].0 - 2223.25).abs() < 0.02, "E_γ {}", photons[0].0);
        }
        assert!(e_star >= s && e_star - s < 1.01 * ke, "E* {e_star} = S {s} + the centre-of-mass energy");
        let ce = api::events(&st).chunks_exact(api::COMP_EVENT_STRIDE).last().unwrap().to_vec();
        assert_eq!((ce[api::CE_CAUSE] as u8, ce[api::CE_N1]), (Cause::NucleonCapture as u8, 1.0));
        assert!((ce[api::CE_DE] + s * KJ_PER_KEV).abs() < 1e-3, "CE dE {} = −S_n", ce[api::CE_DE]);
        eprintln!("¹H + n ({ke:e} keV{}): E* {e_star:.6} keV, γ {:.6} keV, recoil {:.3e} keV kept, {:.6} keV to medium",
                  if moving { ", moving H" } else { "" }, photons[0].0, row[CX_RECOIL_KEV], row[CX_MEDIUM_KEV]);
    }
}

#[test]
fn iodine_127_capture_makes_radioactive_iodine_128() {
    let s = s_n_kev(53, 74);
    assert!((s - 6826.13).abs() < 0.05, "S_n(¹²⁸I) {s}");
    let mut counts = [0usize; 4];
    let mut daughters = (0, 0);
    for trial in 0..24u32 {
        let mut st = builder();
        make(&mut st, 6, 53, 74, 53);
        st.frame_count += trial as u64; // new keys
        let i = neutron_at(&mut st, 6, [0.6, 0.8, 0.0], 3.0, THERMAL_KEV);
        let (row, photons) = capture_checked(&mut st, i, 6);
        counts[photons.len()] += 1;
        assert!(row[CX_FLAGS] as u32 & CXF_ELEMENT_ROW != 0 && row[CX_SIGMA_B] == 6.15);
        if photons.len() > 1 { assert!(row[CX_FLAGS] as u32 & CXF_SPLIT != 0); }
        // One 6.8 MeV photon would give ¹²⁸I 195 eV; the cap keeps 2000 kJ/mol.
        assert!(row[CX_RECOIL_KEV] <= 2000.0 / KJ_PER_KEV * (1.0 + 1e-9), "recoil {}", row[CX_RECOIL_KEV]);
        if trial == 0 {
            eprintln!("¹²⁷I + n: S_n {s:.3} keV, E* {:.3} keV, {} γ {:?} keV, recoil kept {:.4} eV, {:.4} keV to medium",
                      row[CX_E_STAR_KEV], photons.len(), photons.iter().map(|p| p.0).collect::<Vec<_>>(),
                      row[CX_RECOIL_KEV] * 1e3, row[CX_MEDIUM_KEV]);
        }
        // ¹²⁸I decays from the next boundary through the Nuclide_Table.
        assert!(!nuclides::is_stable(st.comp.nuclide[6]));
        st.particles.n = 0;
        decay::set_scale(&mut st, 1e30);
        subatomic_frame(&mut st);
        match (st.comp.z[6], composition::neutrons(&st, 6)) {
            (54, 74) => daughters.0 += 1,
            (52, 76) => daughters.1 += 1,
            other => panic!("¹²⁸I decayed to {other:?}"),
        }
    }
    eprintln!("24 captures on ¹²⁷I: photon counts 1/2/3 = {}/{}/{}; daughters ¹²⁸Xe {} and ¹²⁸Te {}", counts[1], counts[2],
              counts[3], daughters.0, daughters.1);
    assert!(counts[1] > 0 && counts[2] > 0 && counts[3] > 0, "{counts:?}");
}

/// The capture decisions of `n` neutrons of `ke` keV on ¹H at rest in
/// atom_builder with k: each equals draw < p, and the count.
fn decisions(n: u32, ke: f64, k: f64) -> (u32, f64) {
    let mut st = builder();
    for a in 3..6 { st.atoms[2 * ATOM_STRIDE + a] = 0.0; }
    cx::set_scale(&mut st, k);
    interact::rebuild_cells(&mut st);
    let u = [1.0, 0.0, 0.0];
    let mut caught = 0;
    let mut p_seen = 0.0;
    for _ in 0..n {
        let i = neutron_at(&mut st, 2, u, 4.0, ke);
        let id = st.particles.id[i];
        let p0 = [st.particles.pos[3 * i], st.particles.pos[3 * i + 1], st.particles.pos[3 * i + 2]];
        let e = relative_ev(&st, i, 2, u);
        let p = probability(0.3326, e, k);
        let want = uniform(st.rng_seed, Stream::Capture, st.frame_count, 0, id, K_CANDIDATE) < p;
        let mut cand = 0;
        let got = cx::segment(&mut st, i, p0, u, 0.0, 3.0, true, &mut cand);
        assert_eq!((got, cand), (want, 1), "neutron {id}: the decision is the keyed draw below p = {p}");
        if got {
            caught += 1;
            make(&mut st, 2, 1, 0, 1);
            for a in 3..6 { st.atoms[2 * ATOM_STRIDE + a] = 0.0; }
        }
        st.particles.n = 0;
        p_seen = p;
    }
    (caught, p_seen)
}

#[test]
fn capture_probability_follows_one_over_v() {
    // p = 1/2 at 25.3 meV; at 100× the energy σ is 10× smaller, p = 0.0670.
    let k = core::f64::consts::LN_2 * core::f64::consts::PI * R_INT_PM * R_INT_PM / (0.3326 * BARN_PM2);
    let n = 2000;
    for (ke, want_p) in [(THERMAL_KEV, 0.5), (100.0 * THERMAL_KEV, 1.0 - 0.5f64.powf(0.1))] {
        let (caught, p) = decisions(n, ke, k);
        assert!((p - want_p).abs() < 1e-6, "p {p} vs {want_p}");
        let sd = (n as f64 * p * (1.0 - p)).sqrt();
        let z = (caught as f64 - n as f64 * p) / sd;
        eprintln!("{ke:e} keV: {caught} of {n} captured, expected {:.1} ± {sd:.1} ({z:+.2}σ)", n as f64 * p);
        assert!(z.abs() < 4.0, "{z}σ");
    }
}

#[test]
fn zero_scale_and_other_channels_capture_nothing() {
    // k = 0: neutrons through every atom of atom_builder change nothing and draw nothing.
    let run = |k: f64, with: bool| {
        let mut st = builder();
        cx::set_scale(&mut st, k);
        if with {
            for slot in st.slots.clone() { let _ = neutron_at(&mut st, slot, [0.0, 1.0, 0.0], 0.5, THERMAL_KEV); }
        }
        for _ in 0..5 { step_frame_inner(&mut st); }
        st
    };
    let (plain, zero) = (run(0.0, false), run(0.0, true));
    assert_eq!(plain.atoms, zero.atoms);
    assert_eq!((zero.capture.stats, zero.capture.n_log), (CaptureStats::default(), 0));
    // The charged-particle and fission channels, an upper limit, and no row, at k = 10³⁰.
    for (z, n, e, what) in [(2, 1, 2, "³He np"), (3, 3, 3, "⁶Li na"), (5, 5, 5, "¹⁰B na"), (7, 7, 7, "¹⁴N np"),
                            (8, 9, 8, "¹⁷O na"), (92, 143, 92, "²³⁵U nf"), (54, 74, 54, "¹²⁸Xe < 8 b"),
                            (53, 75, 53, "¹²⁸I, no row")] {
        let mut st = builder();
        make(&mut st, 6, z, n, e);
        cx::set_scale(&mut st, 1e30);
        let _ = neutron_at(&mut st, 6, [1.0, 0.0, 0.0], 1.0, THERMAL_KEV);
        subatomic_frame(&mut st);
        let c = st.capture.stats;
        assert_eq!((c.captured, st.comp.z[6], composition::neutrons(&st, 6)), (0, z, n), "{what}");
        assert_eq!((c.encounters, c.other_channel + c.limit), (1, if what.contains("no row") { 0 } else { 1 }), "{what}");
        assert!(st.particles.n == 1 && st.particles.kind[0] == Kind::Neutron as u8, "{what}: the neutron flies on");
    }
}

#[test]
fn a_capture_through_the_transport_logs_its_event_and_keys() {
    let mut st = builder();
    cx::set_scale(&mut st, 1e12);
    let i = neutron_at(&mut st, 2, [1.0, 0.0, 0.0], 3.0, THERMAL_KEV);
    let id = st.particles.id[i];
    subatomic_frame(&mut st);
    let rows: Vec<&[f64]> = events(&st).chunks_exact(CX_STRIDE).collect();
    assert_eq!(rows.len(), 1);
    let r = rows[0];
    assert_eq!([r[CX_PARTICLE], r[CX_KIND], r[CX_SLOT], r[CX_Z1], r[CX_N1], r[CX_N_GAMMA]], [id as f64, 4.0, 2.0, 1.0, 1.0, 1.0]);
    assert_eq!(r[CX_FLAGS] as u32 & (CXF_SCALED | CXF_CAPPED), CXF_SCALED | CXF_CAPPED);
    assert_eq!(st.capture.last, *<&[f64; CX_STRIDE]>::try_from(r).unwrap());
    // The photon left by its keyed direction (Capture, sub 1, the neutron's id, k 0).
    let d = isotropic(st.rng_seed, Stream::Capture, st.frame_count, SUB_PHOTON, id, 0);
    assert!(d.iter().all(|x| x.is_finite()));
    assert_eq!((st.capture.stats.captured, st.particles.n), (1, 0), "the neutron is gone and the photon escaped");
    assert_eq!(st.comp.n[2], 1);
}

#[test]
fn an_unbound_compound_nucleus_breaks_up_with_fresh_keys() {
    // ⁴He + n → ⁵He, which sheds the neutron at once; the slot already had a
    // breakup step this frame (⁴H → ³H + n), so the capture's continues at step 1.
    let mut st = builder();
    make(&mut st, 4, 1, 3, 1);
    assert_eq!(breakup::run(&mut st, 4, 0), 1);
    assert_eq!(breakup::steps_taken(&st, 4), 1);
    make(&mut st, 4, 2, 2, 2);
    st.particles.n = 0;
    let i = neutron_at(&mut st, 4, [0.0, 1.0, 0.0], 1.0, THERMAL_KEV);
    let (n_before, sum0, steps0) = (st.particles.n, ledger::sum_now(&st), st.decay_stats.breakup);
    let enc = Encounter { b_pm: 1.0, e_rel_ev: relative_ev(&st, i, 4, [0.0, 1.0, 0.0]), sigma_b: 0.0, row_flags: 0, p: 1.0 };
    assert!(absorb(&mut st, i, 4, &enc));
    let r = st.capture.last;
    assert_eq!((r[CX_FLAGS] as u32 & CXF_BREAKUP, r[CX_N_GAMMA], st.capture.stats.breakups), (CXF_BREAKUP, 0.0, 1));
    assert_eq!((st.comp.z[4], composition::neutrons(&st, 4)), (2, 2), "⁵He → ⁴He + n");
    assert_eq!(st.decay_stats.breakup, steps0 + 1);
    let de = decay::events(&st).chunks_exact(decay::DECAY_EVENT_STRIDE).last().unwrap();
    assert!(de[DE_FLAGS] as u16 & DF_BREAKUP != 0);
    // Step 1's keys: k = 32 + 2.
    let k = breakup::K_BREAKUP + 2;
    let d = isotropic(st.rng_seed, Stream::Decay, st.frame_count, 0, 4, k);
    let j = n_before;
    assert_eq!(st.particles.kind[j], Kind::Neutron as u8);
    let dir = [st.particles.dir[3 * j], st.particles.dir[3 * j + 1], st.particles.dir[3 * j + 2]];
    assert!(dot(dir, d) > 0.9, "the shed neutron's direction is step 1's key, {dir:?} ≈ {d:?} in the centre-of-mass frame");
    assert_eq!(breakup::steps_taken(&st, 4), 2);
    let dsum = (ledger::sum_now(&st) - sum0).abs();
    assert!(dsum < 1e-3, "ledger sum moved {dsum}");
    eprintln!("⁴He + n: E* {:.4} keV (S_n {:.4}), the breakup neutron takes {:.4} keV (the 1 keV floor)",
              r[CX_E_STAR_KEV], r[CX_S_KEV], st.particles.ke[j]);
}

static I2_ATOMS: &[A] = &[
    A { x: 1000.0, y: 1000.0, z: 0.0, mass: 126.904, charge: 0.0, el: 15 },
    A { x: 1266.6, y: 1000.0, z: 0.0, mass: 126.904, charge: 0.0, el: 15 },
];
/// I₂: D_e 148.9 kJ/mol, r₀ 266.6 pm, α from ω_e = 214.5 cm⁻¹ (NIST WebBook).
static I2_BONDS: &[B] = &[B { i: 0, j: 1, de: 148.9, r0: 266.6, alpha: 1.865 }];

/// One I₂ in a 2400 pm box at Langevin γ (fs⁻¹): its first iodine captures a
/// thermal neutron after 20 frames; the I–I distance (pm) and the bond count
/// every 20 frames for `frames` frames after, and the Capture_Event.
fn i2_after_capture(gamma: f64, frames: u32) -> (f64, Vec<(u32, f64, usize)>, [f64; CX_STRIDE]) {
    i2_capture_at(gamma, 20, frames)
}

/// `i2_after_capture` with the capture after `pre` frames (new keys).
fn i2_capture_at(gamma: f64, pre: u32, frames: u32) -> (f64, Vec<(u32, f64, usize)>, [f64; CX_STRIDE]) {
    let def = SceneDef {
        id: "i2_spot", bath_temp: 298.0, gamma, morse_scale: 1.0, width_pm: 2400.0, height_pm: 2400.0,
        depth_pm: 2400.0, pad_pm: 0.0, k_iso: 0.0, subatomic: true, ignition: Ignition::None,
        geometry: Geometry::Explicit { atoms: I2_ATOMS, bonds: I2_BONDS, angles: &[] },
    };
    let mut st = Box::new(State::new());
    scenes::load_scene_def_seeded(&mut st, &def, None);
    for _ in 0..pre { step_frame_inner(&mut st); }
    let d = |st: &State| {
        let (a, b) = (pos(st, 0), pos(st, 1));
        let (dx, dy, dz) = mic(b[0] - a[0], b[1] - a[1], b[2] - a[2], st.width_pm, st.height_pm, st.depth_pm);
        (dx * dx + dy * dy + dz * dz).sqrt()
    };
    let before = d(&st);
    cx::set_scale(&mut st, 1e12);
    let _ = neutron_at(&mut st, 0, [0.0, 0.0, 1.0], 2.0, THERMAL_KEV);
    subatomic_frame(&mut st);
    assert_eq!((st.capture.stats.captured, st.comp.n[0]), (1, 75), "¹²⁸I");
    let mut track = Vec::new();
    for f in 1..=frames {
        step_frame_inner(&mut st);
        if f % 20 == 0 { track.push((f, d(&st), count_bonds(&st))); }
    }
    (before, track, st.capture.last)
}

#[test]
fn iodine_recoil_breaks_the_i2_bond() {
    // Gas phase (γ = 0): the 20.7 eV the cap leaves the ¹²⁸I is ~1000
    // kJ/mol of relative motion against a 149 kJ/mol bond.
    let (before, track, r) = i2_after_capture(0.0, 80);
    let n = r[CX_N_GAMMA] as usize;
    eprintln!("I₂ ({before:.1} pm, γ 0): ¹²⁷I + n, {n} γ {:?} keV, the ¹²⁸I keeps {:.2} eV of the recoil ({:.1} eV to \
               medium); (frame, I–I pm, bonds): {track:?}", &r[CX_E_GAMMA..CX_E_GAMMA + n], r[CX_RECOIL_KEV] * 1e3,
              r[CX_MEDIUM_KEV] * 1e3);
    let (_, last_d, last_bonds) = *track.last().unwrap();
    assert!(last_d > 2.0 * 266.6 && last_bonds == 0, "the I–I bond broke: {track:?}");
    // The scenes' Langevin friction (γ = 0.05 fs⁻¹, τ = 20 fs), a dense cage: reported, not asserted.
    let (before, track, _) = i2_after_capture(0.05, 200);
    eprintln!("I₂ ({before:.1} pm, γ 0.05): (frame, I–I pm, bonds): {track:?}");
}

/// Diagnostic: how often the capture recoil breaks I₂ with and without the
/// scenes' Langevin friction, over 16 capture frames (16 photon draws).
/// `cargo test --release --features cli --test capture -- --ignored --nocapture`.
#[test]
#[ignore]
fn diag_i2_break_fraction() {
    for gamma in [0.0, 0.01, 0.05] {
        let mut broken = 0;
        for pre in 20..36 {
            let (_, track, _) = i2_capture_at(gamma, pre, 200);
            if track.iter().any(|&(_, d, b)| b == 0 && d > 2.0 * 266.6) { broken += 1; }
        }
        eprintln!("γ {gamma}: the I–I bond broke (> 533 pm, unbonded within 200 frames) in {broken} of 16 captures");
    }
}
