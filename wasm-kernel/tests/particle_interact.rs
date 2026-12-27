//! Subatomic-expansion task 3.9: radiation coupled to the molecular dynamics
//! (design Components 5, 6, D7; Req 12.1, 12.5, 12.6, 13.1–13.5). A charged
//! particle ionises an atom it passes closer than Bohr's impact parameter for
//! the atom's ionization energy, and a slow electron is captured by a cation,
//! each closing momentum and energy exactly in the simulation's mechanics;
//! an Unbound_Anion sheds its extra electron; the ion's kick is capped with
//! the excess in `medium`; the guard restores a non-finite atom; the PE jump
//! of every frame-boundary event is booked, so the ledger sum stays at the
//! integrator's drift; an injected particle's rest energy never rounds the
//! sum; and the booking changes no trajectory.
//!
//! Run with `cargo test --release --features cli --test particle_interact -- --nocapture`.
use wasm_kernel::physics::composition_api::{self as api, set_layer, Cause, Op};
use wasm_kernel::physics::decay_products::p_of;
use wasm_kernel::physics::interact::{self as ix, Hit, IX_STRIDE};
use wasm_kernel::physics::ledger::{self, Col};
use wasm_kernel::physics::particles::{self as pt, Kind, Spawn};
use wasm_kernel::physics::pe_jump::Target;
use wasm_kernel::physics::*;
use wasm_kernel::scenes::load_scene_by_id_seeded;

const KJ: f64 = decay::KJ_PER_KEV;

/// atom_builder (slots H, H, H, ²H, ³H, Na⁺, Cl⁻), layer on, γ = 0, no decay.
fn builder() -> Box<State> {
    let mut st = Box::new(State::new());
    assert!(load_scene_by_id_seeded(&mut st, "atom_builder", None));
    set_gamma(&mut st, 0.0);
    decay::set_scale(&mut st, 0.0);
    st
}
fn at(st: &State, s: usize) -> [f64; 3] { let b = s * ATOM_STRIDE; [st.atoms[b], st.atoms[b + 1], st.atoms[b + 2]] }
fn mom(st: &State, s: usize) -> [f64; 3] { let b = s * ATOM_STRIDE; [3, 4, 5].map(|d| st.atoms[b + 9] * st.atoms[b + d]) }
fn ke(st: &State, s: usize) -> f64 { let b = s * ATOM_STRIDE; 0.5 * st.atoms[b + 9] * (3..6).map(|d| st.atoms[b + d].powi(2)).sum::<f64>() }
/// Momentum (u·pm/fs) and kinetic energy (kJ/mol) of live record `i`.
fn particle(st: &State, i: usize) -> ([f64; 3], f64) {
    let p = &st.particles;
    let kind = Kind::from_code(p.kind[i]).unwrap();
    let t = p.ke[i] * KJ;
    let m = p_of(kind.rest_kj(), t);
    ([0, 1, 2].map(|a| m * p.dir[3 * i + a]), t)
}
fn add(a: [f64; 3], b: [f64; 3]) -> [f64; 3] { [a[0] + b[0], a[1] + b[1], a[2] + b[2]] }
fn norm(a: [f64; 3]) -> f64 { a.iter().map(|x| x * x).sum::<f64>().sqrt() }
fn ix_rows(st: &State) -> Vec<Vec<f64>> { ix::events(st).chunks_exact(IX_STRIDE).map(|r| r.to_vec()).collect() }

/// Inject `kind` on a +x track that passes `slot` at impact parameter `b`
/// (pm), and walk the one segment holding the atom's foot.
fn pass(st: &mut State, kind: Kind, ke_kev: f64, slot: usize, b: f64) -> Hit {
    let a = at(st, slot);
    let p0 = [a[0] - 50.0, a[1] - b, a[2]];
    pt::inject(st, &Spawn { kind, pos: p0, dir: [1.0, 0.0, 0.0], ke_kev }).unwrap();
    assert!(ix::begin(st));
    ix::segment(st, 0, p0, [1.0, 0.0, 0.0], 25.0, 75.0, true)
}

fn photon_pass(st: &mut State, ke_kev: f64, slot: usize, b: f64) -> Hit {
    let a = at(st, slot);
    let p0 = [a[0] - 50.0, a[1] - b, a[2]];
    pt::inject(st, &Spawn { kind: Kind::Photon, pos: p0, dir: [1.0, 0.0, 0.0], ke_kev }).unwrap();
    ix::rebuild_cells(st);
    ix::segment(st, 0, p0, [1.0, 0.0, 0.0], 25.0, 75.0, true)
}

#[test]
fn photoelectric_threshold_emits_exact_excess_energy_and_closes_the_ledger() {
    let mut st = builder();
    step_frame_inner(&mut st);
    let slot = 2;
    let bind_kev = ionization::ie(1, 0).unwrap().0 * 1e-3;
    let ne = st.comp.ne[slot];
    assert_eq!(photon_pass(&mut st, bind_kev, slot, 10.0), Hit::Scattered, "at threshold: no photoelectric effect");
    assert_eq!(st.comp.ne[slot], ne);
    st.particles.n = 0;
    let photon_kev = bind_kev + 0.0064;
    let sum0 = ledger::sum_now(&st);
    assert_eq!(photon_pass(&mut st, photon_kev, slot, 10.0), Hit::Absorbed);
    assert_eq!(st.comp.ne[slot], ne - 1);
    assert_eq!(st.particles.kind[1], Kind::Electron as u8);
    assert!((st.particles.ke[1] - (photon_kev - bind_kev)).abs() < 1e-15);
    assert!((ledger::sum_now(&st) - sum0).abs() < 1e-6);
    let row = ix_rows(&st).pop().unwrap();
    assert_eq!((row[ix::IX_TYPE], row[ix::IX_BIND_KEV]), (ix::Ix::Photoelectric as u8 as f64, bind_kev));
}

#[test]
fn compton_scattering_uses_the_sampled_wavelength_shift() {
    let mut st = builder();
    st.rng_seed = 404;
    st.frame_count = 12;
    let e0 = 100.0;
    assert_eq!(photon_pass(&mut st, e0, 2, 30.0), Hit::Scattered);
    let e1 = st.particles.ke[0];
    let cos = st.particles.dir[0];
    let shift = ix::HC_KEV_PM / e1 - ix::HC_KEV_PM / e0;
    assert!((shift - ix::COMPTON_PM * (1.0 - cos)).abs() < 1e-12, "{shift} {cos}");
    assert_eq!(st.particles.kind[1], Kind::Electron as u8);
    assert!((st.particles.ke[1] - (e0 - e1)).abs() < 1e-12);
    assert_eq!(ix_rows(&st)[0][ix::IX_TYPE], ix::Ix::Compton as u8 as f64);
}

#[test]
fn phase_b_photons_stay_ballistic_while_injected_photons_interact() {
    let mut legacy = builder();
    legacy.range_scale = 0.0;
    let slot = 2;
    let a = at(&legacy, slot);
    let p0 = [a[0] - 50.0, a[1] - 10.0, a[2]];
    let before = legacy.atoms.clone();
    pt::spawn(&mut legacy, Kind::Photon, p0, [1.0, 0.0, 0.0], 0.020).unwrap();
    assert!(!ix::photon_live(&legacy));
    pt::transport(&mut legacy);
    assert_eq!(legacy.atoms, before, "a kernel-born Phase B photon changed the trajectory");
    assert_eq!((legacy.interact.stats.photoelectric, legacy.interact.stats.compton), (0, 0));

    let mut external = builder();
    external.range_scale = 0.0;
    let ne = external.comp.ne[slot];
    pt::inject(
        &mut external,
        &Spawn { kind: Kind::Photon, pos: p0, dir: [1.0, 0.0, 0.0], ke_kev: 0.020 },
    )
    .unwrap();
    assert!(ix::photon_live(&external));
    pt::transport(&mut external);
    assert_eq!(external.comp.ne[slot], ne - 1, "the injected photon missed photoabsorption");
    assert_eq!(external.interact.stats.photoelectric, 1);
}

#[test]
fn ionisation_closes_momentum_and_energy_exactly() {
    // (kind, keV, slot, b): an α and a 2 MeV proton past H and Cl⁻, a
    // 100 keV electron and a 50 keV positron close to an H.
    for (kind, t_kev, slot, b) in [(Kind::Alpha, 5000.0, 2, 10.0), (Kind::Alpha, 5000.0, 6, 40.0),
                                   (Kind::Proton, 2000.0, 2, 5.0), (Kind::Electron, 100.0, 2, 0.5),
                                   (Kind::Positron, 50.0, 2, 0.8)] {
        let mut st = builder();
        step_frame_inner(&mut st);
        let (z, ne) = (st.comp.z[slot], st.comp.ne[slot]);
        let ie = ionization::ie(z, z as i16 - ne as i16).unwrap().0 * qeq::KJ_PER_EV;
        let t_in = t_kev * KJ;
        let p_in = [p_of(kind.rest_kj(), t_in), 0.0, 0.0];
        let (p0, e0) = (add(mom(&st, slot), p_in), ke(&st, slot) + t_in);
        let (ion0, pk0) = (st.ledger.col(Col::Ionization), st.ledger.col(Col::ParticleKe));
        assert_eq!(pass(&mut st, kind, t_kev, slot, b), Hit::Slowed, "{kind:?} on slot {slot}");
        let rows = ix_rows(&st);
        assert_eq!(rows.len(), 1);
        let r = &rows[0];
        assert_eq!((r[ix::IX_TYPE], r[ix::IX_SLOT], r[ix::IX_FLAGS]), (1.0, slot as f64, 0.0), "uncapped");
        assert_eq!(st.comp.ne[slot], ne - 1);
        let (pf, tf) = particle(&st, 0);
        let (pe, te) = particle(&st, 1);
        assert_eq!(st.particles.kind[1], Kind::Electron as u8, "the δ electron");
        let p1 = add(add(mom(&st, slot), pf), pe);
        let e1 = ke(&st, slot) + tf + te + ie;
        let dp = norm([p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]]) / norm(p0);
        let de = (e1 - e0).abs() / e0;
        assert!(dp < 1e-9 && de < 1e-12, "{kind:?}: momentum {dp:e}, energy {de:e}");
        // The ledger: the injection supplied T, the encounter booked −W + T_e
        // in particle_ke, +IE in ionization; the CE dE is IE.
        assert!(((st.ledger.col(Col::ParticleKe) - pk0) - (tf + te)).abs() < 1e-9 * t_in);
        assert_eq!(st.ledger.col(Col::Ionization) - ion0, ie);
        let ce = api::events(&st);
        assert_eq!((ce[api::CE_CAUSE], ce[api::CE_DE]), (Cause::Ionization as u8 as f64, ie));
        eprintln!("{kind:?} {t_kev} keV past slot {slot} at {b} pm: W {:.4e} keV, IE {:.4} eV, δ {:.4e} keV, recoil {:.3e} keV",
                  r[ix::IX_DEPOSIT_KEV], r[ix::IX_BIND_KEV] * 1e3, r[ix::IX_SECONDARY_KEV], r[ix::IX_RECOIL_KEV]);
    }
}

#[test]
fn below_the_ionization_energy_nothing_happens() {
    // A 100 keV electron at 5 pm gives an H 1.08 eV < 13.6 eV; a bare H⁺ has no electron.
    let mut st = builder();
    let before = st.atoms.clone();
    assert_eq!(pass(&mut st, Kind::Electron, 100.0, 2, 5.0), Hit::None);
    assert_eq!((st.atoms == before, ix::events(&st).len(), st.particles.ke[0]), (true, 0, 100.0));
    st.comp.ne[2] = 0;
    composition::derive(&mut st, 2);
    st.particles.n = 0;
    assert_eq!(pass(&mut st, Kind::Alpha, 5000.0, 2, 1.0), Hit::None);
    assert!(st.interact.stats.encounters >= 2 && st.interact.stats.ionized == 0);
}

#[test]
fn a_slow_electron_is_captured_by_a_cation_with_a_recombination_photon() {
    let mut st = builder();
    step_frame_inner(&mut st);
    let na = 5;
    let bind = ionization::ie(11, 0).unwrap().0 * qeq::KJ_PER_EV;
    let t_in = 1e-3 * KJ;
    let (p0, e0) = (add(mom(&st, na), [p_of(Kind::Electron.rest_kj(), t_in), 0.0, 0.0]), ke(&st, na) + t_in + bind);
    assert_eq!(pass(&mut st, Kind::Electron, 1e-3, na, 20.0), Hit::Absorbed);
    assert_eq!((st.comp.ne[na], st.comp.net[na]), (11, 0), "Na⁺ + e⁻ → Na");
    assert_eq!(st.particles.kind[1], Kind::Photon as u8);
    let (pg, eg) = particle(&st, 1);
    let p1 = add(mom(&st, na), pg);
    let dp = norm([p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]]) / norm(p0);
    let de = (ke(&st, na) + eg - e0).abs() / e0;
    assert!(dp < 1e-9 && de < 1e-12, "momentum {dp:e}, energy {de:e}");
    // The Na recoil takes v·p_e + p_e²/2M, a few 10⁻³ kJ/mol.
    assert!((eg - (t_in + bind)).abs() < 1e-5 * eg, "the photon takes T + IE(Na) less a recoil of {}", t_in + bind - eg);
    let ce = api::events(&st);
    assert_eq!((ce[api::CE_CAUSE], ce[api::CE_DE]), (Cause::Capture as u8 as f64, 0.0 - bind));
    // A fast electron is never captured: only below q Hartree energies.
    let mut st = builder();
    assert_eq!(pass(&mut st, Kind::Electron, 0.03, na, 0.01), Hit::None, "30 eV > 27.2 eV");
    // And a neutral atom captures nothing.
    let mut st = builder();
    assert_eq!(pass(&mut st, Kind::Electron, 1e-3, 2, 20.0), Hit::None);
}

#[test]
fn a_hard_kick_is_capped_and_the_excess_goes_to_the_medium() {
    // A 100 keV electron at 0.05 pm gives an H 10.8 keV: the ion would
    // recoil at ~30 pm/fs, above the 15 pm/fs cap.
    let mut st = builder();
    step_frame_inner(&mut st);
    let v0: Vec<f64> = (3..6).map(|d| st.atoms[2 * ATOM_STRIDE + d]).collect();
    let m0 = st.ledger.col(Col::Medium);
    assert_eq!(pass(&mut st, Kind::Electron, 100.0, 2, 0.05), Hit::Slowed);
    let r = &ix_rows(&st)[0];
    assert_eq!(r[ix::IX_FLAGS] as u32 & ix::IXF_CAPPED, ix::IXF_CAPPED);
    let dv: f64 = (3..6).map(|d| (st.atoms[2 * ATOM_STRIDE + d] - v0[d - 3]).powi(2)).sum::<f64>().sqrt();
    assert!((dv - decay_products::recoil_cap(st.atoms[2 * ATOM_STRIDE + 9])).abs() < 1e-9, "Δv {dv}");
    let medium = st.ledger.col(Col::Medium) - m0;
    assert!(medium > 0.0 && (medium - r[ix::IX_MEDIUM_KEV] * KJ).abs() < 1e-9 * medium);
    assert_eq!(st.interact.stats.capped, 1);
}

#[test]
fn an_unbound_anion_sheds_its_electron_at_the_boundary() {
    // Cl⁻ − p is S²⁻ (Z 16, e 18): unbound, so the boundary sheds one
    // electron, which leaves with the atom's velocity, and S⁻ is bound. The
    // medium is off (task 3.27), else the slow electron stops at once and
    // joins the medium (`tests/stopping.rs`).
    let mut st = builder();
    st.range_scale = 0.0;
    for _ in 0..3 { step_frame_inner(&mut st); }
    api::tickle(&mut st, 6, Op::RemoveP).unwrap();
    step_frame_inner(&mut st);
    // Nothing moves the atom between the shed and the end of the frame.
    let v: Vec<f64> = (3..6).map(|d| st.atoms[6 * ATOM_STRIDE + d]).collect();
    assert_eq!((st.comp.z[6], st.comp.ne[6], st.comp.net[6]), (16, 17, -1), "S⁻");
    let ce: Vec<&[f64]> = api::events(&st).chunks_exact(api::COMP_EVENT_STRIDE).collect();
    assert_eq!(ce.len(), 2);
    assert_eq!((ce[1][api::CE_CAUSE], ce[1][api::CE_DE].to_bits()), (Cause::Detachment as u8 as f64, 0f64.to_bits()));
    let r = &ix_rows(&st)[0];
    assert_eq!((r[ix::IX_TYPE], r[ix::IX_SECONDARY]), (3.0, 0.0));
    // The electron took ½m_e|v|² of the atom's kinetic energy, and the atom
    // kept its velocity.
    let v2: f64 = v.iter().map(|x| x * x).sum();
    let want = 0.5 * composition::M_E_U * v2;
    assert!(v2 > 0.0 && (r[ix::IX_SECONDARY_KEV] * KJ - want).abs() < 1e-9 * want, "{} vs {want}", r[ix::IX_SECONDARY_KEV] * KJ);
    let k = (0..st.particles.n).find(|&i| st.particles.id[i] as f64 == r[ix::IX_SECONDARY]).unwrap();
    let vn = v2.sqrt();
    for a in 0..3 { assert!((st.particles.dir[3 * k + a] - v[a] / vn).abs() < 1e-12, "along the atom's velocity"); }
    assert_eq!(st.interact.stats.detached, 1);
}

#[test]
fn the_pe_jump_of_every_event_is_booked_and_the_sum_stays_put() {
    // γ = 0: the sum's drift is the integrator's (≈10⁻⁵ kJ/mol over these
    // frames, the task 3.1 table). Before task 3.9 each of these moved it by
    // 10²–10³ kJ/mol (Na⁺ − e alone by −819).
    let script: &[(u64, usize, Op)] = &[(2, 5, Op::RemoveE), (12, 6, Op::RemoveE), (22, 3, Op::AddP), (32, 0, Op::RemoveE),
                                        (42, 6, Op::RemoveP)];
    let mut st = builder();
    let mut sums = Vec::new();
    // 70 frames: by frame 73 the ions this script makes have collapsed onto
    // each other into the hard-core backstop, which moves the sum by 2·10²
    // kJ/mol at a frame with no event (a force-field property, not booked).
    for f in 0..70u64 {
        for &(at_f, s, op) in script { if at_f == f { api::tickle(&mut st, s, op).unwrap(); } }
        if f == 50 { pt::inject(&mut st, &Spawn { kind: Kind::Proton, pos: [1700.0, 200.0, 0.0], dir: [1.0, 0.0, 0.0], ke_kev: 2.53e-5 }).unwrap(); }
        if f == 60 { pt::inject(&mut st, &Spawn { kind: Kind::Alpha, pos: [600.0, 0.0, 0.0], dir: [0.0, 1.0, 0.0], ke_kev: 5000.0 }).unwrap(); }
        step_frame_inner(&mut st);
        sums.push(ledger::row(&st).unwrap()[ledger::LG_SUM]);
    }
    let drift = sums.iter().map(|s| (s - sums[0]).abs()).fold(0.0, f64::max);
    let j = st.ledger.jump;
    eprintln!("booked external {:.4e}, rest_mass {:.4e}, ionization {:.4e} kJ/mol; probes {}; drift {drift:.3e}; ionised {}",
              j.booked[Target::External as usize], j.booked[Target::RestMass as usize], j.booked[Target::Ionization as usize],
              j.probes, st.interact.stats.ionized);
    assert!(j.booked[Target::External as usize].abs() > 100.0, "the ops' jumps went to external");
    assert!(j.booked[Target::Ionization as usize].abs() > 100.0, "the born H⁺'s to ionization");
    // Each event (applied at frame f's boundary, booked at f + 1's first
    // force call) moves the sum by no more than a frame of integration does.
    for f in script.iter().map(|s| s.0 as usize).chain([50]) {
        let d = (sums[f + 1] - sums[f - 1]).abs();
        assert!(d < 5e-3, "event at frame {f}: the sum moved {d}");
    }
    assert_eq!(j.probes, 0, "no stage of another target followed an op");
    assert!(drift < 0.1, "ledger drift {drift} kJ/mol");
}

#[test]
fn the_booking_changes_no_trajectory() {
    // The same run with the waiting jump dropped before every frame (so no
    // force call sums its PE) has bit-identical atoms.
    let run = |book: bool| {
        let mut st = builder();
        for f in 0..30u64 {
            if f == 3 { api::tickle(&mut st, 5, Op::RemoveE).unwrap(); }
            if f == 9 { pt::inject(&mut st, &Spawn { kind: Kind::Alpha, pos: [600.0, 0.0, 0.0], dir: [0.0, 1.0, 0.0], ke_kev: 5000.0 }).unwrap(); }
            if !book { st.ledger.jump.n = 0; }
            step_frame_inner(&mut st);
        }
        st
    };
    let (a, b) = (run(true), run(false));
    assert_eq!(a.atoms, b.atoms);
    assert!(a.ledger.jump.booked[Target::External as usize] != 0.0 && b.ledger.jump.booked == [0.0; 3]);
}

#[test]
fn a_decay_with_its_products_splits_the_jump_with_a_probe() {
    // The lone H made ²¹⁰Po: the α decay (rest_mass) leaves Pb²⁻, which
    // sheds an electron (ionization): two targets, so the boundary probes
    // the PE between them, and the sum stays at the integrator's drift. The
    // medium is off (task 3.27), so the α leaves at its diagonal: stopped in
    // the box (500 pm away) it adds a bare He²⁺ ion to the 7-atom scene, and
    // the sum then drifts by 1.0·10³ kJ/mol over the 40 frames (measured),
    // the fixed-charge force field's ion encounters of the task 3.9 notes.
    let mut st = builder();
    st.range_scale = 0.0;
    step_frame_inner(&mut st);
    let (s, t) = (2, 4);
    (st.comp.z[s], st.comp.n[s], st.comp.ne[s], st.comp.nuclide[s]) = (84, 126, 84, nuclides::find(84, 126).unwrap());
    // The ³H made ²H, so it does not decay at the same factor.
    (st.comp.z[t], st.comp.n[t], st.comp.ne[t], st.comp.nuclide[t]) = (1, 1, 1, nuclides::find(1, 1).unwrap());
    composition::derive(&mut st, s);
    composition::derive(&mut st, t);
    step_frame_inner(&mut st);
    step_frame_inner(&mut st);
    let s0 = ledger::row(&st).unwrap()[ledger::LG_SUM];
    decay::set_scale(&mut st, 1e40);
    step_frame_inner(&mut st);
    decay::set_scale(&mut st, 0.0);
    assert_eq!((st.comp.z[s], st.comp.ne[s]), (82, 83), "²⁰⁶Pb⁻: the second extra electron shed");
    assert_eq!(st.interact.stats.detached, 1);
    let mut drift = 0.0f64;
    for _ in 0..40 {
        step_frame_inner(&mut st);
        drift = drift.max((ledger::row(&st).unwrap()[ledger::LG_SUM] - s0).abs());
    }
    let j = st.ledger.jump;
    eprintln!("α decay: booked rest_mass {:.4e}, ionization {:.4e} kJ/mol; probes {}; drift {drift:.3e}",
              j.booked[Target::RestMass as usize], j.booked[Target::Ionization as usize], j.probes);
    assert!(j.probes >= 1 && j.booked[Target::RestMass as usize] != 0.0 && j.booked[Target::Ionization as usize] != 0.0);
    assert!(drift < 0.05, "drift {drift}");
}

#[test]
fn injected_rest_energy_never_rounds_the_sum() {
    let mut st = builder();
    step_frame_inner(&mut st);
    let rest0 = st.ledger.cols[Col::RestMass as usize];
    for k in 0..64 {
        let s0 = ledger::sum_now(&st);
        pt::inject(&mut st, &Spawn { kind: Kind::Alpha, pos: [5.0 * k as f64, 1199.0, 0.0], dir: [0.0, 0.0, 1.0], ke_kev: 1.0 }).unwrap();
        assert_eq!(ledger::sum_now(&st).to_bits(), s0.to_bits(), "inject {k}");
    }
    assert_eq!(st.ledger.cols[Col::RestMass as usize].to_bits(), rest0.to_bits(), "the summed column never moved");
    assert!((st.ledger.col(Col::RestMass) - 64.0 * Kind::Alpha.rest_kj()).abs() < 1.0, "the row still shows it");
}

#[test]
fn the_guard_restores_a_non_finite_atom_and_the_run_goes_on() {
    let mut st = builder();
    step_frame_inner(&mut st);
    let v = ix::touch(&mut st, 2);
    st.atoms[2 * ATOM_STRIDE + 4] = f64::NAN;
    ix::guard(&mut st);
    assert_eq!([3, 4, 5].map(|d| st.atoms[2 * ATOM_STRIDE + d]), v);
    assert_eq!((st.interact.stats.nonfinite, ix_rows(&st)[0][ix::IX_TYPE]), (1, 4.0));
    for _ in 0..5 { step_frame_inner(&mut st); }
    assert!(st.atoms.iter().all(|x| x.is_finite()));
    set_layer(&mut st, false);
    assert_eq!(ix::events(&st).len(), 0);
}
