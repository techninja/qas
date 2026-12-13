//! Unbound_Breakup (subatomic-expansion task 3.19; design Component 14;
//! Req 27.5–27.7, 8.2).
//!
//! * The maintainer's case on atom_builder: ³H + n through the queue gives
//!   ⁴H, which sheds the neutron at the same boundary, back to ³H, at every
//!   Decay_Clock factor.
//! * Single steps on lone atoms (no pair force) set to the parent, half of
//!   them moving: ⁴H → ³H + n, ⁵He → ⁴He + n, ⁵Li → ⁴He + p, ²He → ¹H + p
//!   (liquid-drop mass, Illustrative) and ¹⁴⁸I → ¹⁴⁷I + n (the Q floor).
//!   Each step balances baryons and charge exactly, and energy and momentum
//!   to 10⁻⁹ (a capped recoil's momentum is the medium's), and its nucleon
//!   flies along the key (Decay, frame, 0, slot, 32).
//! * Chains: ⁵H, ⁶Be (the floor's debt repaid by the second proton), ⁸C,
//!   ¹H with ten more neutrons (eight steps through liquid-drop masses) and
//!   ¹²⁷I with 22 more (all on the floor): one Decay_Event per step with the
//!   keys 32 + 2·step, per-step baryon and charge balance, a bound end, the
//!   chain's energy closed and the ledger sum unchanged.
//! * The cap: ¹H with 100 neutrons takes 64 steps, then the rest at the next
//!   boundary.
//!
//! Allocation is in `tests/alloc.rs`; layer-off runs are covered by
//! `tests/subatomic_inactive.rs` (`decay_is_idle` includes the breakup
//! counters). Run with
//! `cargo test --release --features cli --test breakup -- --nocapture`.
use wasm_kernel::physics::breakup::{self, K_BREAKUP, MAX_BREAKUP_STEPS, Q_FLOOR_KEV};
use wasm_kernel::physics::composition::{derive, M_E_U, NO_NUCLIDE};
use wasm_kernel::physics::composition_api::{self as api, Cause, Origin, COMP_EVENT_STRIDE, U_C2_KJ_MOL};
use wasm_kernel::physics::decay::{self, *};
use wasm_kernel::physics::decay_modes::Mode;
use wasm_kernel::physics::decay_products::{p_of, recoil_cap};
use wasm_kernel::physics::ledger;
use wasm_kernel::physics::liquid_drop;
use wasm_kernel::physics::particles::Kind;
use wasm_kernel::physics::rng::{self, Stream};
use wasm_kernel::physics::*;
use wasm_kernel::scenes::{load_scene_by_id_seeded, load_scene_def, Geometry, Ignition, SceneDef, A};

const N: usize = 16;

/// `N` lone atoms 1600 pm apart, the layer on, the Decay_Clock at 0 so that
/// only the breakup runs (it runs at every factor).
fn lone() -> Box<State> {
    const GAP: f64 = 1600.0;
    let side = (N as f64).sqrt().ceil() as usize;
    let atoms: Vec<A> = (0..N).map(|k| A {
        x: 0.5 * GAP + GAP * (k % side) as f64, y: 0.5 * GAP + GAP * (k / side) as f64, z: 0.0, mass: 1.008, charge: 0.0, el: 0,
    }).collect();
    let w = GAP * side as f64;
    let def: &'static SceneDef = Box::leak(Box::new(SceneDef {
        id: "breakup_test", bath_temp: 298.0, gamma: 0.0, morse_scale: 1.0, width_pm: w, height_pm: w, depth_pm: 400.0,
        pad_pm: 75.0, k_iso: 0.0, subatomic: true, ignition: Ignition::None,
        geometry: Geometry::Explicit { atoms: Box::leak(atoms.into_boxed_slice()), bonds: &[], angles: &[] },
    }));
    let mut st = Box::new(State::new());
    st.cfg = find_config("baseline").unwrap();
    load_scene_def(&mut st, def);
    decay::set_scale(&mut st, 0.0);
    st
}

fn dot(a: [f64; 3], b: [f64; 3]) -> f64 { a[0] * b[0] + a[1] * b[1] + a[2] * b[2] }
fn sub(a: [f64; 3], b: [f64; 3]) -> [f64; 3] { [a[0] - b[0], a[1] - b[1], a[2] - b[2]] }
fn scale(a: [f64; 3], k: f64) -> [f64; 3] { [a[0] * k, a[1] * k, a[2] * k] }
fn norm(a: [f64; 3]) -> f64 { dot(a, a).sqrt() }
fn vel(st: &State, s: usize) -> [f64; 3] { let b = s * ATOM_STRIDE; [st.atoms[b + 3], st.atoms[b + 4], st.atoms[b + 5]] }
fn rows(st: &State) -> Vec<Vec<f64>> { decay::events(st).chunks_exact(DECAY_EVENT_STRIDE).map(|r| r.to_vec()).collect() }
fn comp_of(st: &State, s: usize) -> (u8, u16, u8) { (st.comp.z[s], composition::neutrons(st, s), st.comp.ne[s]) }

/// Composition mass (u) of `slot`, as the ledger books it.
fn comp_mass(st: &State, s: usize) -> f64 {
    let (z, n, e) = comp_of(st, s);
    let k = st.comp.nuclide[s];
    let neutral = if k == NO_NUCLIDE { liquid_drop::mass_u(z, n) } else { nuclides::mass_u(k) };
    neutral + (e as f64 - z as f64) * M_E_U
}

/// Make `slot` the (Z, N) with `e` electrons, moving at `v`.
fn set(st: &mut State, s: usize, (z, n, e): (u8, u16, u8), v: [f64; 3]) {
    (st.comp.z[s], st.comp.n[s], st.comp.ne[s]) = (z, n as i16, e);
    st.comp.nuclide[s] = nuclides::find(z, n).unwrap_or(NO_NUCLIDE);
    st.comp.origin[s] = Origin::default();
    derive(st, s);
    for a in 0..3 { st.atoms[s * ATOM_STRIDE + 3 + a] = v[a]; }
}

/// The live record of particle `id`: kind, kinetic energy (keV), direction.
fn particle(st: &State, id: f64) -> (Kind, f64, [f64; 3]) {
    let p = &st.particles;
    let i = (0..p.n).find(|&i| p.id[i] as f64 == id).expect("the step's nucleon is live");
    (Kind::from_code(p.kind[i]).unwrap(), p.ke[i], [p.dir[3 * i], p.dir[3 * i + 1], p.dir[3 * i + 2]])
}

/// A slot before its breakup.
#[derive(Clone, Copy)]
struct Before { m: f64, v: [f64; 3], z: u8, n: u16, e: u8, mass_u: f64 }
fn before(st: &State, s: usize) -> Before {
    let (z, n, e) = comp_of(st, s);
    Before { m: st.atoms[s * ATOM_STRIDE + 9], v: vel(st, s), z, n, e, mass_u: comp_mass(st, s) }
}

/// Check one step's Decay_Event `r` against the slot before it: the row,
/// the nucleon and its key (step `step`), baryons and charge.
fn check_row(st: &State, r: &[f64], b: (u8, u16, u8), step: u32) -> Kind {
    assert!(r[DE_FLAGS] as u16 & DF_BREAKUP != 0, "{r:?}");
    assert_eq!((r[DE_Z0], r[DE_N0], r[DE_PARENT_PARTICLE], r[DE_N_PARTICLES]), (b.0 as f64, b.1 as f64, -1.0, 1.0));
    let (kind, ke, dir) = particle(st, r[DE_FIRST_PARTICLE]);
    let want = if r[DE_MODE] == Mode::Neutron as u8 as f64 { Kind::Neutron } else { Kind::Proton };
    assert_eq!(kind, want);
    assert!(ke > 0.0 && (r[DE_Q_KEV] >= Q_FLOOR_KEV * (1.0 - 1e-12)), "{r:?}");
    let slot = r[DE_SLOT] as u32;
    let d = rng::isotropic(st.rng_seed, Stream::Decay, r[DE_FRAME] as u64, 0, slot, K_BREAKUP + 2 * step);
    assert!(norm(sub(dir, d)) < 1e-12, "step {step}: the nucleon flies along key {}", K_BREAKUP + 2 * step);
    // Baryons and charge: parent = daughter + nucleon (Req 27.7).
    let (z1, n1) = (r[DE_Z1] as i32, r[DE_N1] as i32);
    assert_eq!(b.0 as i32 + b.1 as i32, z1 + n1 + 1, "baryons {r:?}");
    assert_eq!(b.0 as i32 - b.2 as i32, z1 - b.2 as i32 + kind.charge() as i32, "charge {r:?}");
    kind
}

/// Check a one-step breakup of `slot` in full: energy and momentum to 10⁻⁹.
/// Returns (Q keV, the nucleon's kinetic energy keV, capped).
fn check_single(st: &State, b: &Before, slot: usize, r: &[f64]) -> (f64, f64, bool) {
    let kind = check_row(st, r, (b.z, b.n, b.e), 0);
    let (_, ke, dir) = particle(st, r[DE_FIRST_PARTICLE]);
    let (m1, v1) = (st.atoms[slot * ATOM_STRIDE + 9], vel(st, slot));
    assert_eq!(comp_of(st, slot), (r[DE_Z1] as u8, r[DE_N1] as u16, b.e), "the atom keeps its electrons");
    assert!(nuclides::is_bound(r[DE_Z1] as u8, r[DE_N1] as u16));
    // Energy: Q is the masses' release unless the floor raised it.
    let own = (b.mass_u - comp_mass(st, slot) - kind.rest_u()) * U_C2_KJ_MOL;
    let q = r[DE_Q_KEV] * KJ_PER_KEV;
    if r[DE_FLAGS] as u16 & DF_Q_CARRIED == 0 { assert!((q - own).abs() <= 1e-12 * own.abs(), "Q {q} vs {own}"); }
    let medium = r[DE_MEDIUM_KEV] * KJ_PER_KEV;
    let d_ke = 0.5 * m1 * dot(v1, v1) - 0.5 * b.m * dot(b.v, b.v);
    let err = (q - (ke * KJ_PER_KEV + d_ke + medium)).abs() / q;
    assert!(err < 1e-9, "energy {r:?}: Q {q}, nucleon {} + ΔKE {d_ke} + medium {medium}", ke * KJ_PER_KEV);
    // Momentum, with a capped recoil's share in the medium (as tests/decay_products.rs).
    let p_par = scale(b.v, b.m);
    let p_n = scale(dir, p_of(kind.rest_kj(), ke * KJ_PER_KEV));
    let resid = sub(sub(p_par, scale(v1, m1)), p_n);
    let capped = r[DE_FLAGS] as u16 & DF_RECOIL_MEDIUM as u16 != 0;
    let p_med = if capped {
        let dv = sub(v1, scale(p_par, 1.0 / m1));
        assert!((norm(dv) - recoil_cap(m1)).abs() < 1e-9 * recoil_cap(m1), "the recoil sits at the cap");
        let (a, bb, c) = (dot(dv, dv), dot(v1, dv), -2.0 * medium / m1);
        scale(dv, (-bb + (bb * bb - a * c).sqrt()) / a * m1)
    } else { [0.0; 3] };
    let big = norm(p_par).max(norm(p_n)).max(1.0);
    assert!(norm(sub(resid, p_med)) < 1e-9 * big, "momentum {r:?}: residual {resid:?} vs medium {p_med:?}");
    (r[DE_Q_KEV], ke, capped)
}

#[test]
fn tritium_plus_a_neutron_falls_back_to_tritium_at_every_factor() {
    for s in [0.0, 1.0, 1e22] {
        let mut st = Box::new(State::new());
        assert!(load_scene_by_id_seeded(&mut st, "atom_builder", None));
        decay::set_scale(&mut st, s);
        step_frame_inner(&mut st);
        let t = st.slots.iter().copied().find(|&k| st.comp.nuclide[k] == nuclides::find(1, 2).unwrap()).unwrap();
        let s0 = ledger::sum_now(&st);
        assert_eq!(api::tickle(&mut st, t, api::Op::AddN), Ok(()), "⁴H is accepted (task 3.19)");
        step_frame_inner(&mut st);
        let ev = rows(&st);
        let r = ev.iter().find(|r| r[DE_SLOT] == t as f64).expect("a breakup event");
        let (h3, h4) = (nuclides::find(1, 2).unwrap(), nuclides::find(1, 3).unwrap());
        assert_eq!((r[DE_Z0], r[DE_N0], r[DE_Z1], r[DE_N1], r[DE_PARENT], r[DE_DAUGHTER], r[DE_MODE]),
                   (1.0, 3.0, 1.0, 2.0, h4 as f64, h3 as f64, Mode::Neutron as u8 as f64));
        // Q = (M(⁴H) − M(³H) − m_n)·c², AME2020's 1.6 MeV.
        let q = (nuclides::mass_u(h4) - nuclides::mass_u(h3) - Kind::Neutron.rest_u()) * U_C2_KJ_MOL / KJ_PER_KEV;
        assert!((r[DE_Q_KEV] - q).abs() < 1e-9 * q && (q - 1600.0).abs() < 200.0, "{} vs {q}", r[DE_Q_KEV]);
        assert_eq!(r[DE_FLAGS] as u16 & (DF_BREAKUP | DF_ILLUSTRATIVE as u16 | DF_Q_CARRIED), DF_BREAKUP);
        assert_eq!((comp_of(&st, t), st.comp.nuclide[t]), ((1, 2, 1), h3));
        // The MeV neutron leaves the box within its birth frame's transport.
        assert!(r[DE_FIRST_PARTICLE] >= 0.0 && st.particles.stats.spawned >= 1 && st.particles.stats.escaped >= 1);
        // The op's event, then the breakup's (cause decay).
        let ce: Vec<(f64, f64, f64)> = api::events(&st).chunks_exact(COMP_EVENT_STRIDE)
            .filter(|e| e[1] == t as f64).map(|e| (e[6], e[3], e[8])).collect();
        assert_eq!(ce, vec![(3.0, 2.0, Cause::User as u8 as f64), (2.0, 3.0, Cause::Decay as u8 as f64)]);
        assert_eq!((st.decay_stats.breakup, st.decay_stats.breakup_capped), (1, 0));
        // The ledger: the op's −S_n supplied from outside, the breakup's Q to the neutron, the recoil and the medium.
        let s1 = ledger::sum_now(&st);
        eprintln!("decay scale {s:e}: ⁴H → ³H + n, Q {:.3} keV, neutron {:.3} keV, recoil {:.4} keV, medium {:.3} keV; \
                   ledger sum {s0:.6} → {s1:.6}", r[DE_Q_KEV], r[DE_Q_KEV] - r[DE_RECOIL_KEV] - r[DE_MEDIUM_KEV],
                  r[DE_RECOIL_KEV], r[DE_MEDIUM_KEV]);
        assert!((s1 - s0).abs() < 50.0, "only atom_builder's MD drift moves the sum");
    }
}

#[test]
fn single_steps_balance_baryons_charge_energy_and_momentum() {
    // (name, parent (Z, N, e), daughter (Z, N))
    let cases: [(&str, (u8, u16, u8), (u8, u16), u16); 5] = [
        ("4H -> 3H + n", (1, 3, 1), (1, 2), 0),
        ("5He -> 4He + n", (2, 3, 2), (2, 2), 0),
        ("5Li -> 4He + p", (3, 2, 3), (2, 2), 0),
        ("2He -> 1H + p (liquid drop)", (2, 0, 1), (1, 0), DF_ILLUSTRATIVE as u16),
        ("148I -> 147I + n (liquid drop, floor)", (53, 95, 53), (53, 94), DF_ILLUSTRATIVE as u16 | DF_Q_CARRIED),
    ];
    for (name, parent, daughter, flags) in cases {
        let mut st = lone();
        let mut b = Vec::new();
        for (k, &s) in st.slots.clone().iter().enumerate() {
            let v = if k % 2 == 0 { [0.0; 3] } else { scale(rng::isotropic(3, Stream::Particle, 0, 0, k as u32, 0), 2.0) };
            set(&mut st, s, parent, v);
            b.push(before(&st, s));
        }
        let (s0, ext0) = (ledger::sum_now(&st), st.ledger.external(st.ext_work));
        decay::step(&mut st);
        let ev = rows(&st);
        assert_eq!(ev.len(), N, "{name}: one step per atom");
        let (mut q, mut ke, mut capped) = (0.0, 0.0f64, 0);
        for (k, r) in ev.iter().enumerate() {
            assert_eq!((r[DE_SLOT] as usize, r[DE_Z1], r[DE_N1]), (st.slots[k], daughter.0 as f64, daughter.1 as f64));
            assert_eq!(r[DE_FLAGS] as u16 & (DF_ILLUSTRATIVE as u16 | DF_Q_CARRIED), flags, "{name}");
            let (qk, kek, c) = check_single(&st, &b[k], st.slots[k], r);
            (q, ke, capped) = (qk, ke.max(kek), capped + c as usize);
        }
        let s1 = ledger::sum_now(&st);
        let supplied = st.ledger.external(st.ext_work) - ext0;
        assert!((s1 - s0).abs() <= 1e-12 * (q * KJ_PER_KEV * N as f64) + 1e-6, "{name}: ledger sum moved {}", s1 - s0);
        eprintln!("{name}: Q {q:.4} keV, nucleon up to {ke:.4} keV, {capped} of {N} recoils capped, \
                   external supplied {:.4} keV per step", supplied / KJ_PER_KEV / N as f64);
    }
}

/// Break up `parent` on lone atoms; per-step checks, then the chain's.
/// Returns the steps of each atom and the final (Z, N).
fn chain(parent: (u8, u16, u8)) -> (usize, (u8, u16), f64) {
    let mut st = lone();
    let slots = st.slots.clone();
    let mut b = Vec::new();
    for (k, &s) in slots.iter().enumerate() {
        set(&mut st, s, parent, if k % 2 == 0 { [0.0; 3] } else { [1.5, -0.5, 0.25] });
        b.push(before(&st, s));
    }
    let (s0, ext0) = (ledger::sum_now(&st), st.ledger.external(st.ext_work));
    decay::step(&mut st);
    let ev = rows(&st);
    let mut steps = 0;
    for (k, &s) in slots.iter().enumerate() {
        let mine: Vec<&Vec<f64>> = ev.iter().filter(|r| r[DE_SLOT] == s as f64).collect();
        let (mut at, mut ke, mut medium) = ((b[k].z, b[k].n, b[k].e), 0.0, 0.0);
        let mut p_sum = [0.0; 3];
        for (i, r) in mine.iter().enumerate() {
            let kind = check_row(&st, r, at, i as u32);
            let (_, kev, dir) = particle(&st, r[DE_FIRST_PARTICLE]);
            ke += kev * KJ_PER_KEV;
            medium += r[DE_MEDIUM_KEV] * KJ_PER_KEV;
            p_sum = [p_sum[0] + p_of(kind.rest_kj(), kev * KJ_PER_KEV) * dir[0],
                     p_sum[1] + p_of(kind.rest_kj(), kev * KJ_PER_KEV) * dir[1],
                     p_sum[2] + p_of(kind.rest_kj(), kev * KJ_PER_KEV) * dir[2]];
            at = (r[DE_Z1] as u8, r[DE_N1] as u16, at.2);
        }
        assert_eq!(comp_of(&st, s), at);
        assert!(nuclides::is_bound(at.0, at.1), "the chain ends bound");
        steps = mine.len();
        // Energy over the chain: the Q-values went to the nucleons, the atom and the medium.
        let q: f64 = mine.iter().map(|r| r[DE_Q_KEV] * KJ_PER_KEV).sum();
        let (m1, v1) = (st.atoms[s * ATOM_STRIDE + 9], vel(&st, s));
        let d_ke = 0.5 * m1 * dot(v1, v1) - 0.5 * b[k].m * dot(b[k].v, b[k].v);
        assert!((q - (ke + d_ke + medium)).abs() < 1e-9 * q, "chain energy: Q {q} vs {}", ke + d_ke + medium);
        // Momentum closes over the chain when no recoil reached the medium.
        if medium == 0.0 {
            let resid = sub(sub(scale(b[k].v, b[k].m), scale(v1, m1)), p_sum);
            assert!(norm(resid) < 1e-9 * norm(p_sum).max(1.0), "chain momentum {resid:?}");
        }
    }
    let n = slots.len() as f64;
    let q_all: f64 = ev.iter().map(|r| r[DE_Q_KEV] * KJ_PER_KEV).sum();
    let s1 = ledger::sum_now(&st);
    assert!((s1 - s0).abs() <= 1e-12 * q_all + 1e-6, "ledger sum moved {}", s1 - s0);
    let supplied = (st.ledger.external(st.ext_work) - ext0) / n / KJ_PER_KEV;
    // What the outside supplied is the release the masses lacked.
    let own = (b[0].mass_u - comp_mass(&st, slots[0]) - ev.iter().filter(|r| r[DE_SLOT] == slots[0] as f64)
        .map(|r| if r[DE_MODE] == 5.0 { Kind::Neutron.rest_u() } else { Kind::Proton.rest_u() }).sum::<f64>()) * U_C2_KJ_MOL;
    let q0: f64 = ev.iter().filter(|r| r[DE_SLOT] == slots[0] as f64).map(|r| r[DE_Q_KEV] * KJ_PER_KEV).sum();
    assert!((supplied - (q0 - own) / KJ_PER_KEV).abs() < 1e-6 * q0.abs().max(1.0) / KJ_PER_KEV, "{supplied} keV");
    (steps, (comp_of(&st, slots[0]).0, comp_of(&st, slots[0]).1), supplied)
}

#[test]
fn chains_shed_one_nucleon_per_step_until_bound() {
    for (name, parent, want_steps, want_end) in [
        ("5H (2n)", (1u8, 4u16, 1u8), 2, (1u8, 2u16)),
        ("6Be (2p)", (4, 2, 4), 2, (2, 2)),
        ("8C (2p, then p, 2p, p)", (6, 2, 6), 4, (2, 2)),
        ("1H + 10 n (liquid drop)", (1, 10, 1), 8, (1, 2)),
        ("149I (liquid drop, on the floor)", (53, 96, 53), 2, (53, 94)),
    ] {
        let (steps, end, supplied) = chain(parent);
        eprintln!("{name}: {steps} steps to Z {} N {}, external supplied {supplied:.4} keV", end.0, end.1);
        assert_eq!((steps, end), (want_steps, want_end), "{name}");
    }
    // ⁶Be: the first proton's floor is repaid by the second (2p Q-value 1.37 MeV), nothing supplied.
    let (_, _, supplied) = chain((4, 2, 4));
    assert!(supplied.abs() < 1e-6, "{supplied}");
}

#[test]
fn the_cap_leaves_the_rest_to_the_next_boundary() {
    let mut st = lone();
    let s = st.slots[0];
    set(&mut st, s, (1, 100, 1), [0.0; 3]);
    decay::step(&mut st);
    let ev = rows(&st);
    assert_eq!((ev.len(), st.decay_stats.breakup, st.decay_stats.breakup_capped), (MAX_BREAKUP_STEPS as usize, 64, 1));
    assert_eq!(comp_of(&st, s), (1, 36, 1), "still unbound");
    for (i, r) in ev.iter().enumerate() { assert_eq!((r[DE_N0], r[DE_N1]), (100.0 - i as f64, 99.0 - i as f64)); }
    st.frame_count += 1;
    st.particles.n = 0;
    decay::step(&mut st);
    assert_eq!((rows(&st).len(), st.decay_stats.breakup, st.decay_stats.breakup_capped), (34, 98, 1));
    assert_eq!(comp_of(&st, s), (1, 2, 1), "³H at the second boundary");
    // A bound slot is not touched, and neither is the Decay_Log.
    st.frame_count += 1;
    decay::step(&mut st);
    assert_eq!((rows(&st).len(), st.decay_stats.breakup), (0, 98));
}

#[test]
fn a_decay_to_an_unbound_daughter_breaks_up_at_the_same_boundary() {
    // ⁹C β⁺ (or β⁺p) leaves ⁹B, which sheds a proton to ⁸Be at once.
    let mut st = lone();
    decay::set_scale(&mut st, 1e40);
    let slots = st.slots.clone();
    for &s in &slots { set(&mut st, s, (6, 3, 6), [0.0; 3]); }
    decay::step(&mut st);
    let ev = rows(&st);
    let mut breakups = 0;
    for &s in &slots {
        let mine: Vec<&Vec<f64>> = ev.iter().filter(|r| r[DE_SLOT] == s as f64).collect();
        let is_breakup = |r: &&&Vec<f64>| r[DE_FLAGS] as u16 & DF_BREAKUP != 0;
        assert!(!is_breakup(&&mine[0]), "the decay first");
        let last = mine.iter().filter(|r| !is_breakup(r)).last().unwrap();
        let (z, n) = (last[DE_Z1] as u8, last[DE_N1] as u16);
        if let Some(mode) = breakup::sheds(z, n) {
            // ⁹B (β⁺ alone) sheds a proton to ⁸Be; ⁵Li (after β⁺α) to ⁴He.
            let r = mine.iter().find(is_breakup).expect("the unbound daughter breaks up");
            assert_eq!((r[DE_Z0], r[DE_N0], r[DE_MODE]), (z as f64, n as f64, mode as u8 as f64));
            let d = rng::isotropic(st.rng_seed, Stream::Decay, st.frame_count, 0, s as u32, K_BREAKUP);
            assert!(norm(sub(particle(&st, r[DE_FIRST_PARTICLE]).2, d)) < 1e-12, "step 0 of this frame's breakup");
            breakups += 1;
        }
        assert!(nuclides::is_bound(st.comp.z[s], composition::neutrons(&st, s)));
    }
    eprintln!("⁹C: {breakups} of {} decays left ⁹B, broken up at the same boundary", slots.len());
    assert!(breakups > 0);
}
