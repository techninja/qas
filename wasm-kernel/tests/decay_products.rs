//! Decay products and conservation by mode (subatomic-expansion task 3.6;
//! design Components 4–6, OD5, R10; Req 8.4–8.7, 10.1–10.5).
//!
//! Each case makes 48 lone atoms (no pair force, half of them moving at
//! 2 pm/fs) the parent Nuclide, calls the Decay_Engine directly at p = 1 for
//! eight rounds, and checks every channel against the state before it:
//!
//! * baryon number and charge: the daughter plus the spawned
//!   Radiation_Particles equal the parent (Req 10.1, 10.2);
//! * momentum (Req 10.3): the parent's equals the daughter's plus the
//!   particles' to 10⁻⁹ of the largest momentum, apart from the neutrino,
//!   whose missing momentum is exactly E_ν/c, and from a capped recoil,
//!   whose missing momentum is the medium's, consistent with `medium_kev`;
//! * energy (Req 10.4, 10.5): (M_parent − M_daughter − Σ m)·c² equals the
//!   particles' kinetic energy plus the neutrino, the atom's ΔKE and the
//!   medium to 10⁻⁹ relative, and the ledger sum is unchanged by the call;
//! * the γ cascades follow the Detailed_Tier level scheme, and the ³H β
//!   spectrum has the mean of its CDF.
//!
//! An α decay in atom_builder then shows the recoil cap at work: finite, the
//! recoil capped at 2000 kJ/mol with the rest in `medium`, and the run's
//! ledger drift after it at the no-decay run's level. The full Property 11
//! test is task 3.7. Run with
//! `cargo test --release --features cli --test decay_products -- --nocapture`.
use wasm_kernel::physics::composition::{derive, M_E_U};
use wasm_kernel::physics::composition_api::{self as api, U_C2_KJ_MOL};
use wasm_kernel::physics::decay::{self, *};
use wasm_kernel::physics::decay_modes::Mode;
use wasm_kernel::physics::decay_products::{p_of, recoil_cap, RECOIL_KE_CAP};
use wasm_kernel::physics::ledger;
use wasm_kernel::physics::nuclides::{self, full};
use wasm_kernel::physics::particles::{Kind, C_PM_PER_FS};
use wasm_kernel::physics::rng::{self, Stream};
use wasm_kernel::physics::*;
use wasm_kernel::scenes::{find_scene, load_scene_def, Geometry, Ignition, SceneDef, A};

const ALWAYS: f64 = 1e40;
const N: usize = 48;

/// `N` lone atoms 1600 pm apart (no pair within R_CUT), the layer on.
fn lone() -> Box<State> {
    const GAP: f64 = 1600.0;
    let side = (N as f64).sqrt().ceil() as usize;
    let atoms: Vec<A> = (0..N).map(|k| A {
        x: 0.5 * GAP + GAP * (k % side) as f64, y: 0.5 * GAP + GAP * (k / side) as f64, z: 0.0, mass: 1.008, charge: 0.0, el: 0,
    }).collect();
    let w = GAP * side as f64;
    let def: &'static SceneDef = Box::leak(Box::new(SceneDef {
        id: "decay_products_test", bath_temp: 298.0, gamma: 0.0, morse_scale: 1.0,
        width_pm: w, height_pm: w, depth_pm: 400.0, pad_pm: 75.0, k_iso: 0.0, subatomic: true,
        ignition: Ignition::None,
        geometry: Geometry::Explicit { atoms: Box::leak(atoms.into_boxed_slice()), bonds: &[], angles: &[] },
    }));
    let mut st = Box::new(State::new());
    st.cfg = find_config("baseline").unwrap();
    load_scene_def(&mut st, def);
    decay::set_scale(&mut st, ALWAYS);
    st
}

fn dot(a: [f64; 3], b: [f64; 3]) -> f64 { a[0] * b[0] + a[1] * b[1] + a[2] * b[2] }
fn sub(a: [f64; 3], b: [f64; 3]) -> [f64; 3] { [a[0] - b[0], a[1] - b[1], a[2] - b[2]] }
fn scale(a: [f64; 3], k: f64) -> [f64; 3] { [a[0] * k, a[1] * k, a[2] * k] }
fn norm(a: [f64; 3]) -> f64 { dot(a, a).sqrt() }
fn vel(st: &State, s: usize) -> [f64; 3] { let b = s * ATOM_STRIDE; [st.atoms[b + 3], st.atoms[b + 4], st.atoms[b + 5]] }

/// Composition mass (u) of `slot` now, as the ledger books it.
fn comp_mass(st: &State, s: usize) -> f64 {
    nuclides::mass_u(st.comp.nuclide[s]) + (st.comp.ne[s] as f64 - st.comp.z[s] as f64) * M_E_U
}

fn baryons(k: Kind) -> i32 { match k { Kind::Alpha => 4, Kind::Neutron | Kind::Proton => 1, _ => 0 } }

/// What one case found.
#[derive(Default, Debug)]
struct Found {
    channels: usize, by_mode: [usize; 16], capped: usize, e_rel: f64, p_rel: f64, photons: usize, gamma_dev: f64,
    t_e: Vec<f64>,
}

/// The state of a slot before the decay.
#[derive(Clone, Copy)]
struct Before { m: f64, v: [f64; 3], z: u8, n: i16, e: u8, mass_u: f64 }

/// Eight rounds of `N` decays of the (Z, N) state `iso`; checks every channel.
fn run_case(z: u8, n: u16, iso: u8) -> Found { run_rounds(z, n, iso, 8, ALWAYS) }

/// `rounds` rounds at Decay_Clock factor `factor` (`ALWAYS`: p = 1; 0: only
/// Unbound_Breakup runs, task 3.19).
fn run_rounds(z: u8, n: u16, iso: u8, rounds: u64, factor: f64) -> Found {
    let mut st = lone();
    decay::set_scale(&mut st, factor);
    let parent = full::find_state(z, n, iso).unwrap();
    assert!(decay::lambda(parent) > 0.0, "{z} {n} {iso} is radioactive");
    let mut f = Found::default();
    for round in 0..rounds {
        wasm_kernel::physics::particles::clear(&mut st);
        st.frame_count = 100 + round;
        let mut before = Vec::new();
        for (k, &s) in st.slots.clone().iter().enumerate() {
            (st.comp.z[s], st.comp.n[s], st.comp.ne[s], st.comp.nuclide[s]) = (z, n as i16, z, parent);
            derive(&mut st, s);
            let u = rng::isotropic(7, Stream::Particle, round, 0, s as u32, 0);
            let v = if k % 2 == 0 { [0.0; 3] } else { scale(u, 2.0) };
            for a in 0..3 { st.atoms[s * ATOM_STRIDE + 3 + a] = v[a]; }
            before.push(Before { m: st.atoms[s * ATOM_STRIDE + 9], v, z, n: n as i16, e: z, mass_u: comp_mass(&st, s) });
        }
        api::drain(&mut st);
        let s0 = ledger::sum_now(&st);
        decay::step(&mut st);
        let s1 = ledger::sum_now(&st);
        let ev: Vec<Vec<f64>> = decay::events(&st).chunks_exact(DECAY_EVENT_STRIDE).map(|r| r.to_vec()).collect();
        assert!(st.decay_stats.overflow == 0 && st.decay_stats.unspawned == 0 && st.decay_stats.void_ec == 0,
                "{:?}", st.decay_stats);
        let mut q_sum = 0.0;
        let mut i = 0;
        while i < ev.len() {
            let slot = ev[i][DE_SLOT] as usize;
            let j = ev[i..].iter().take_while(|r| r[DE_SLOT] as usize == slot).count() + i;
            let rows = &ev[i..j];
            let k = st.slots.iter().position(|&x| x == slot).unwrap();
            q_sum += check_channel(&st, &before[k], slot, rows, &mut f);
            i = j;
        }
        assert_eq!(f.channels, N * (round as usize + 1), "every atom decays at p = 1");
        // The ledger books the round's decays closed to rounding.
        assert!((s1 - s0).abs() <= 1e-12 * q_sum + 1e-6, "ledger sum moved {} kJ/mol over {q_sum:e}", s1 - s0);
    }
    f
}

/// Check one channel (one or two Decay_Events of `slot`); returns its kinetic release (kJ/mol).
fn check_channel(st: &State, b: &Before, slot: usize, rows: &[Vec<f64>], f: &mut Found) -> f64 {
    f.channels += 1;
    for r in rows { f.by_mode[r[DE_MODE] as usize] += 1; }
    let p = &st.particles;
    let mut kinds = Vec::new();
    let (mut p_sum, mut ke_sum) = ([0.0; 3], 0.0);
    for r in rows {
        let first = r[DE_FIRST_PARTICLE];
        assert_eq!(first < 0.0, r[DE_N_PARTICLES] == 0.0);
        for id in 0..r[DE_N_PARTICLES] as u32 {
            let rec = (0..p.n).find(|&q| p.id[q] as f64 == first + id as f64).expect("the step's particles are live");
            let kind = Kind::from_code(p.kind[rec]).unwrap();
            let ke_kj = p.ke[rec] * KJ_PER_KEV;
            let pm = p_of(kind.rest_kj(), ke_kj);
            p_sum = [p_sum[0] + pm * p.dir[3 * rec], p_sum[1] + pm * p.dir[3 * rec + 1], p_sum[2] + pm * p.dir[3 * rec + 2]];
            ke_sum += ke_kj;
            kinds.push((kind, p.ke[rec]));
        }
    }
    // Baryons and charge (Req 10.1, 10.2).
    let (z1, n1, e1) = (st.comp.z[slot] as i32, st.comp.n[slot] as i32, st.comp.ne[slot] as i32);
    let emitted_b: i32 = kinds.iter().map(|&(k, _)| baryons(k)).sum();
    let emitted_q: i32 = kinds.iter().map(|&(k, _)| k.charge() as i32).sum();
    assert_eq!(b.z as i32 + b.n as i32, z1 + n1 + emitted_b, "baryons {rows:?}");
    assert_eq!(b.z as i32 - b.e as i32, z1 - e1 + emitted_q, "charge {rows:?}");
    // Energy (Req 10.4): the masses' release against the products, the atom and the medium.
    let rest_u: f64 = kinds.iter().map(|&(k, _)| k.rest_u()).sum();
    let t = (b.mass_u - comp_mass(st, slot) - rest_u) * U_C2_KJ_MOL;
    let (m1, v1) = (st.atoms[slot * ATOM_STRIDE + 9], vel(st, slot));
    let d_ke = 0.5 * m1 * dot(v1, v1) - 0.5 * b.m * dot(b.v, b.v);
    let nu: f64 = rows.iter().map(|r| r[DE_NU_KEV]).sum::<f64>() * KJ_PER_KEV;
    let medium: f64 = rows.iter().map(|r| r[DE_MEDIUM_KEV]).sum::<f64>() * KJ_PER_KEV;
    let e_err = (t - (ke_sum + nu + d_ke + medium)).abs() / t;
    assert!(e_err < 1e-9, "energy {rows:?}: release {t}, products {ke_sum} + ν {nu} + ΔKE {d_ke} + medium {medium}");
    f.e_rel = f.e_rel.max(e_err);
    // Momentum (Req 10.3), for one-step channels; a two-step channel's
    // intermediate velocity, which a capped second step needs, is internal.
    let p_par = scale(b.v, b.m);
    let resid = sub(sub(p_par, scale(v1, m1)), p_sum);
    let big = norm(p_par).max(norm(p_sum)).max(nu / C_PM_PER_FS).max(1.0);
    let capped = rows.iter().any(|r| r[DE_FLAGS] as u8 & DF_RECOIL_MEDIUM != 0);
    f.capped += capped as usize;
    if rows.len() == 1 {
        let v_c = scale(p_par, 1.0 / m1);
        let dv = sub(v1, v_c);
        assert!((rows[0][DE_RECOIL_KEV] * KJ_PER_KEV - 0.5 * m1 * dot(dv, dv)).abs() <= 1e-9 * t, "recoil_kev");
        let p_med = if capped {
            // The atom keeps the capped recoil; the medium took μ·M_d·Δv
            // with ½M_d(|v + μΔv|² − |v|²) = medium.
            assert!((norm(dv) - recoil_cap(m1)).abs() < 1e-9 * recoil_cap(m1), "the recoil sits at the cap");
            let (a, bb, c) = (dot(dv, dv), dot(v1, dv), -2.0 * medium / m1);
            let mu = (-bb + (bb * bb - a * c).sqrt()) / a;
            scale(dv, mu * m1)
        } else { [0.0; 3] };
        let miss = norm(sub(resid, p_med));
        let p_err = (miss - nu / C_PM_PER_FS).abs() / big;
        assert!(p_err < 1e-9, "momentum {rows:?}: missing {miss} vs ν {}", nu / C_PM_PER_FS);
        f.p_rel = f.p_rel.max(p_err);
    }
    // The γ cascade of a Detailed_Tier level (Component 4): every photon at
    // its tabulated energy to the Doppler shift of the emitting atom, which
    // moves at most at the parent's speed plus (Q + m_ec²)/M_d c from the
    // primary emission, and the last within 0.2 keV more (it closes the
    // level, whose tabulated energy differs from the γ sum by up to 0.06 keV).
    let r = &rows[0];
    let photons: Vec<f64> = kinds.iter().filter(|(k, _)| *k == Kind::Photon).map(|&(_, e)| e).collect();
    f.photons += photons.len();
    if let Some(level) = detailed_level(r) {
        let listed = level.gammas_kev();
        let want = if listed.is_empty() { 1 } else { listed.len() };
        assert_eq!(photons.len(), if r[DE_MODE] as u8 == Mode::Gamma as u8 || level.e_kev > 0.0 { want } else { 0 });
        let v_max = norm(b.v) + (t + 511.0 * KJ_PER_KEV) / (C_PM_PER_FS * m1);
        for (j, &e) in photons.iter().enumerate() {
            let tol = e * v_max / C_PM_PER_FS + if j + 1 < photons.len() { 1e-3 } else { 0.2 };
            if let Some(&g) = listed.get(j) { assert!((e - g).abs() < tol, "photon {j}: {e} keV vs {g} ± {tol}"); }
            f.gamma_dev = f.gamma_dev.max((e - listed.get(j).copied().unwrap_or(e)).abs());
        }
    }
    if r[DE_MODE] as u8 == Mode::BetaMinus as u8 && b.z == 1 { f.t_e.push(kinds[0].1); }
    t
}

/// The Detailed_Tier level a channel's first event fed, if the parent has an entry.
fn detailed_level(r: &[f64]) -> Option<&'static nuclides::DecayLevel> {
    let e = nuclides::detailed(r[DE_PARENT] as u16)?;
    let mode = Mode::from_code(r[DE_MODE] as u8)?;
    e.modes().iter().filter(|m| {
        use nuclides::DecayKind::*;
        matches!((m.kind, mode), (BetaMinus, Mode::BetaMinus) | (BetaPlus, Mode::BetaPlus) | (ElectronCapture, Mode::EC)
                                 | (Alpha, Mode::Alpha) | (Isomeric, Mode::Gamma))
    }).flat_map(|m| m.levels()).find(|l| l.e_kev == r[DE_LEVEL_KEV])
}

#[test]
fn every_mode_conserves_baryons_charge_momentum_and_energy() {
    let cases: [(&str, u8, u16, u8); 14] = [
        ("3H beta-", 1, 2, 0), ("14C beta-", 6, 8, 0), ("24Na beta- + 2 gamma", 11, 13, 0), ("24mNa IT", 11, 13, 1),
        ("22Na beta+/EC + gamma", 11, 11, 0), ("40K beta-/EC/beta+", 19, 21, 0), ("210Po alpha", 84, 126, 0),
        ("8Be 2 alpha", 4, 4, 0), ("128I beta- + gamma/beta+/EC", 53, 75, 0), ("108Ag beta-/EC (Full_Tier)", 47, 61, 0),
        ("7Be EC (Full_Tier)", 4, 3, 0),
        ("9Li beta-n (two steps)", 3, 6, 0), ("252Cf alpha (Full_Tier)", 98, 154, 0), ("8B beta+ alpha (two steps)", 5, 3, 0),
    ];
    for (name, z, n, iso) in cases {
        let f = run_case(z, n, iso);
        let modes: Vec<String> = Mode::ALL.iter().filter(|m| f.by_mode[**m as usize] > 0)
            .map(|m| format!("{} {}", m.name(), f.by_mode[*m as usize])).collect();
        eprintln!("{name}: {} channels ({}), {} photons (largest offset from the table {:.4} keV), {} recoils capped; \
                   max energy error {:.1e}, momentum {:.1e}",
                  f.channels, modes.join(", "), f.photons, f.gamma_dev, f.capped, f.e_rel, f.p_rel);
    }
}

#[test]
fn direct_nucleon_emitters_conserve_too() {
    // Unbound ground states the Full_Tier lists with a half-life: ⁵He (n),
    // ⁵Li (p), ⁶Be (2p), ¹⁰He (2n) where present. From task 3.19 they fall
    // apart by Unbound_Breakup, one nucleon per step, before any decay
    // decision; at factor 0 their bound products (⁸He) wait, so a channel
    // is the breakup alone (tests/breakup.rs has the per-step checks).
    for (name, z, n) in [("5He n", 2u8, 3u16), ("5Li p", 3, 2), ("6Be 2p", 4, 2), ("10He 2n", 2, 8)] {
        let Some(k) = full::find(z, n) else { eprintln!("{name}: not listed"); continue };
        if decay::lambda(k) == 0.0 { eprintln!("{name}: no half-life"); continue; }
        let f = run_rounds(z, n, 0, 8, 0.0);
        let modes: Vec<String> = Mode::ALL.iter().filter(|m| f.by_mode[**m as usize] > 0)
            .map(|m| format!("{} {}", m.name(), f.by_mode[*m as usize])).collect();
        eprintln!("{name}: {} channels ({}), {} capped; max energy error {:.1e}, momentum {:.1e}", f.channels,
                  modes.join(", "), f.capped, f.e_rel, f.p_rel);
    }
}

#[test]
fn the_tritium_beta_spectrum_follows_its_cdf() {
    let f = run_rounds(1, 2, 0, 40, ALWAYS);
    let t = nuclides::find(1, 2).unwrap();
    let cdf = nuclides::detailed(t).unwrap().modes()[0].levels()[0].cdf().unwrap();
    let mean_x: f64 = (0..64).map(|k| (cdf[k + 1] - cdf[k]) * (k as f64 + 0.5) / 64.0).sum();
    // The kinematic endpoint is Q less the largest recoil, 3.4 eV.
    let want = mean_x * (18.59202 - 0.0034);
    let n = f.t_e.len() as f64;
    let mean = f.t_e.iter().sum::<f64>() / n;
    let sd = (f.t_e.iter().map(|x| (x - mean) * (x - mean)).sum::<f64>() / n).sqrt();
    eprintln!("3H: mean beta energy {mean:.4} keV of {n} (CDF mean {want:.4}, sd {sd:.3}); max {:.4}",
              f.t_e.iter().cloned().fold(0.0, f64::max));
    assert!((mean - want).abs() < 4.0 * sd / n.sqrt(), "{mean} vs {want}");
    assert!(f.t_e.iter().all(|&x| x > 0.0 && x < 18.5887) && f.capped == 0, "every ³H recoil stays in full");
}

#[test]
fn a_product_the_full_buffer_drops_is_booked_as_escaped() {
    use wasm_kernel::physics::particles::{self as pt, Spawn, MAX_PARTICLES};
    // A full buffer: every ³H electron is dropped (Req 11.3), and its kinetic
    // and rest energy are booked as escaped (`DF_UNSPAWNED`), as a d, t or
    // ³He nucleus, which has no particle kind, always is.
    let mut st = lone();
    // Photons, so the filling supplies no rest energy (no transport runs here).
    let n = Spawn { kind: Kind::Photon, pos: [10.0, 10.0, 0.0], dir: [1.0, 0.0, 0.0], ke_kev: 1.0 };
    for _ in 0..MAX_PARTICLES { pt::inject(&mut st, &n).unwrap(); }
    let t = nuclides::find(1, 2).unwrap();
    for &s in &st.slots.clone() {
        (st.comp.z[s], st.comp.n[s], st.comp.ne[s], st.comp.nuclide[s]) = (1, 2, 1, t);
        derive(&mut st, s);
    }
    api::drain(&mut st);
    let (s0, esc0) = (ledger::sum_now(&st), st.ledger.col(ledger::Col::Escaped));
    decay::step(&mut st);
    let (s1, esc1) = (ledger::sum_now(&st), st.ledger.col(ledger::Col::Escaped));
    let ev: Vec<&[f64]> = decay::events(&st).chunks_exact(DECAY_EVENT_STRIDE).collect();
    assert!(ev.len() == N && ev.iter().all(|r| r[DE_N_PARTICLES] == 0.0 && r[DE_FIRST_PARTICLE] == -1.0
                                            && r[DE_FLAGS] as u8 & DF_UNSPAWNED != 0));
    assert_eq!((st.decay_stats.unspawned, st.particles.stats.dropped), (N as u64, N as u64));
    let me = N as f64 * Kind::Electron.rest_kj();
    let q = N as f64 * 18.59202 * KJ_PER_KEV;
    assert!(esc1 - esc0 > me && esc1 - esc0 < me + q, "the electrons' rest and kinetic energy and the ν escaped");
    assert!((s1 - s0).abs() < 1e-6, "ledger sum moved {}", s1 - s0);
}

#[test]
fn an_alpha_recoil_in_atom_builder_is_capped_and_the_run_stays_finite() {
    // atom_builder's lone H (slot 2) becomes ²¹⁰Po at frame 1 and decays at
    // the frame-2 boundary; the next frame's PE takes the Pb²⁻ charge (the
    // task 3.1 force-field gap), after which the drift is the integrator's.
    // The ³H (slot 4) is made ²H first: a ³He⁺ in this scene drifts by
    // 10³ kJ/mol with no product and no recoil at all (a kernel force-field
    // property, `diag-po210.out`), which would hide the recoil's share.
    // The medium is off (task 3.27), so `medium` holds the recoil's share alone.
    let def = find_scene("atom_builder").unwrap();
    let run = |decays: bool| {
        let mut st = Box::new(State::new());
        load_scene_def(&mut st, def);
        st.range_scale = 0.0;
        decay::set_scale(&mut st, 0.0);
        step_frame_inner(&mut st);
        let (s, t) = (st.slots[2], st.slots[4]);
        (st.comp.z[s], st.comp.n[s], st.comp.ne[s], st.comp.nuclide[s]) = (84, 126, 84, nuclides::find(84, 126).unwrap());
        (st.comp.z[t], st.comp.n[t], st.comp.ne[t], st.comp.nuclide[t]) = (1, 1, 1, nuclides::find(1, 1).unwrap());
        derive(&mut st, s);
        derive(&mut st, t);
        step_frame_inner(&mut st);
        if decays { decay::set_scale(&mut st, ALWAYS); }
        step_frame_inner(&mut st);
        let ev = decay::events(&st).to_vec();
        decay::set_scale(&mut st, 0.0);
        step_frame_inner(&mut st);
        let s0 = ledger::sum_now(&st);
        let mut drift = 0.0f64;
        for _ in 0..120 {
            step_frame_inner(&mut st);
            let x = ledger::sum_now(&st);
            assert!(x.is_finite() && st.atoms.iter().all(|a| a.is_finite()));
            drift = drift.max((x - s0).abs());
        }
        (ev, drift, st)
    };
    let (ev, drift, st) = run(true);
    let (none, base, _) = run(false);
    assert!(none.is_empty() && ev.len() == DECAY_EVENT_STRIDE, "one α decay");
    let s = st.slots[2];
    // ²⁰⁶Pb²⁻, an Unbound_Anion, sheds its second extra electron at the
    // decay's boundary (task 3.9, `detach`): Pb⁻ is bound.
    assert_eq!((st.comp.z[s], st.comp.n[s], st.comp.ne[s]), (82, 124, 83), "²⁰⁶Pb²⁻ → ²⁰⁶Pb⁻");
    let (recoil, medium) = (ev[DE_RECOIL_KEV], ev[DE_MEDIUM_KEV]);
    assert!(ev[DE_FLAGS] as u8 & DF_RECOIL_MEDIUM != 0 && (recoil * KJ_PER_KEV - RECOIL_KE_CAP).abs() < 1e-6);
    // Q_α 5407.53 keV: the α takes 5304.4 keV and the ~103 keV recoil goes to the medium but 20.7 eV.
    let row = ledger::row(&st).unwrap();
    eprintln!("210Po in atom_builder: recoil kept {recoil:.5} keV, medium {medium:.4} keV, ledger medium {:.6e} kJ/mol; \
               drift over 120 frames {drift:.3e} kJ/mol (no decay {base:.3e})", row[ledger::LG_MEDIUM]);
    assert!((medium - 103.1).abs() < 0.2, "{medium}");
    assert!((row[ledger::LG_MEDIUM] - medium * KJ_PER_KEV).abs() < 1e-6 * medium * KJ_PER_KEV);
    assert!(drift < base + 1.0, "drift {drift} vs {base}");
}
