//! Decay_Engine and Decay_Clock by example (subatomic-expansion task 3.2;
//! design Component 4, D5, D11; Req 8.1–8.3, 8.8–8.11, 9.1–9.3):
//!
//! * ³H decays β⁻ to ³He⁺ exactly when the keyed draw is below
//!   p = −expm1(−λ·s·Δt_frame), and the survivors follow (1 − p)^F;
//! * ²²Na branches β⁺ / EC by the Detailed_Tier's 90.57 / 9.43 %;
//! * a stable Nuclide never decays, and a Decay_Clock factor of 0 stops every
//!   decay and changes no trajectory;
//! * Decay_Log overflow is counted while every atom still decays;
//! * a Full_Tier-only Nuclide (¹²⁸I, ⁹Li, ²⁵²Cf, ⁷Be) decays ground state to
//!   ground state with the β cache, the β-delayed two steps, the OD9
//!   renormalisation, and no EC without an electron;
//! * an isomer decays by its γ transition to the ground state;
//! * every decay keeps the ledger sum and clears `Composition::origin`.
//!
//! The property tests (Properties 10 and 13) are tasks 3.3 and 3.4. Run:
//! `cargo test --release --features cli --test decay_engine`
use wasm_kernel::layout::el_mass;
use wasm_kernel::physics::composition::{self, derive, net_charge, Origin, M_E_U, N_NATURAL};
use wasm_kernel::physics::composition_api::{CE_CAUSE, COMP_EVENT_STRIDE};
use wasm_kernel::physics::decay::{self, *};
use wasm_kernel::physics::decay_modes::Mode;
use wasm_kernel::physics::ledger::{self, LG_DECAY_OVERFLOW};
use wasm_kernel::physics::nuclides::{self, full};
use wasm_kernel::physics::rng::{self, Stream};
use wasm_kernel::physics::*;
use wasm_kernel::scenes::{find_scene, load_scene_def, Geometry, Ignition, SceneDef, A};

/// `n` lone atoms of element `el` at stored mass `mass`, 1600 pm apart (no
/// pair comes within R_CUT = 800 pm in the frames these tests run, also
/// across the periodic box), the layer on.
fn lone(el: usize, mass: f64, n: usize) -> Box<State> {
    const GAP: f64 = 1600.0;
    let side = (n as f64).sqrt().ceil() as usize;
    let atoms: Vec<A> = (0..n).map(|k| A {
        x: 0.5 * GAP + GAP * (k % side) as f64, y: 0.5 * GAP + GAP * (k / side) as f64, z: 0.0, mass, charge: 0.0, el,
    }).collect();
    let w = GAP * side as f64;
    let def: &'static SceneDef = Box::leak(Box::new(SceneDef {
        id: "decay_engine_test", bath_temp: 298.0, gamma: 0.05, morse_scale: 1.0,
        width_pm: w, height_pm: w, depth_pm: 400.0, pad_pm: 75.0, k_iso: 0.0, subatomic: true,
        ignition: Ignition::None,
        geometry: Geometry::Explicit { atoms: Box::leak(atoms.into_boxed_slice()), bonds: &[], angles: &[] },
    }));
    let mut st = Box::new(State::new());
    st.cfg = find_config("baseline").unwrap();
    load_scene_def(&mut st, def);
    assert!(st.subatomic && st.slots.len() == n && st.decay_scale == 1.0);
    st
}

/// Make every active slot the neutral (Z, N) state `iso` with an explicit N.
fn make(st: &mut State, z: u8, n: u16, iso: u8) {
    for k in 0..st.slots.len() {
        let s = st.slots[k];
        (st.comp.z[s], st.comp.n[s], st.comp.ne[s]) = (z, n as i16, z);
        st.comp.nuclide[s] = full::find_state(z, n, iso).unwrap();
        derive(st, s);
        assert_eq!(st.comp.nuclide[s], full::find_state(z, n, iso).unwrap());
    }
}

/// This frame's Decay_Event rows.
fn rows(st: &State) -> Vec<Vec<f64>> { decay::events(st).chunks_exact(DECAY_EVENT_STRIDE).map(|r| r.to_vec()).collect() }

/// A factor that makes every radioactive atom decay this frame (p = 1).
const ALWAYS: f64 = 1e40;

#[test]
fn tritium_decays_to_helium3_at_the_scaled_rate() {
    let n = 400;
    let mut st = lone(0, 3.016049, n);
    let t = nuclides::find(1, 2).unwrap();
    assert!(st.slots.iter().all(|&s| st.comp.nuclide[s] == t && st.comp.n[s] == N_NATURAL));
    let lam = lambda(t);
    assert_eq!(lam, core::f64::consts::LN_2 / nuclides::detailed(t).unwrap().half_life_s);
    let s = 0.02 / (lam * FRAME_S);
    assert!(set_scale(&mut st, s));
    let p = frame_probability(lam, s);
    assert!((p - 0.0198).abs() < 1e-3, "p {p}");
    let he3 = nuclides::find(2, 1).unwrap();
    let sum0 = { step_frame_inner(&mut st); ledger_sum(&st) };
    let mut alive: Vec<bool> = st.slots.iter().map(|&k| st.comp.z[k] == 1).collect();
    let frames = 60;
    for _ in 0..frames {
        let f = st.frame_count;
        step_frame_inner(&mut st);
        let ev = rows(&st);
        let mut decayed = Vec::new();
        for (k, &slot) in st.slots.clone().iter().enumerate() {
            let u = rng::uniform(st.rng_seed, Stream::Decay, f, 0, slot as u32, 0);
            let now = st.comp.z[slot] == 1;
            assert_eq!(alive[k] && !now, alive[k] && u < p, "slot {slot} frame {f}: decays exactly when u < p");
            if alive[k] && !now { decayed.push(slot); }
            alive[k] = now;
        }
        assert_eq!(ev.len(), decayed.len());
        // Since task 3.9 a slow β electron (the spectrum starts at 0 eV) may
        // be captured by a ³He⁺ it passes, which then holds two electrons.
        let ce_rows = api_events(&st);
        let captured = |slot: usize| ce_rows.iter().filter(|e| e[CE_CAUSE] == 2.0 && e[1] == slot as f64).count() as u8;
        for (r, &slot) in ev.iter().zip(&decayed) {
            assert_eq!(r[DE_FRAME..DE_N1 + 1], [f as f64, 0.0, slot as f64, 1.0, 2.0, 2.0, 1.0]);
            assert_eq!((r[DE_PARENT], r[DE_DAUGHTER], r[DE_MODE]), (t as f64, he3 as f64, Mode::BetaMinus as u8 as f64));
            // Task 3.6: one electron and an antineutrino, no cap.
            assert_eq!((r[DE_Q_KEV], r[DE_LEVEL_KEV], r[DE_FLAGS], r[DE_N_PARTICLES], r[DE_MEDIUM_KEV]),
                       (18.59202, 0.0, 0.0, 1.0, 0.0));
            assert!(r[DE_FIRST_PARTICLE] >= 0.0 && r[DE_NU_KEV] >= 0.0 && r[DE_NU_KEV] < 18.59202);
            // ³He⁺: Z + 1 with the same electron.
            let b = slot * ATOM_STRIDE;
            let c = captured(slot);
            assert_eq!((st.comp.ne[slot] - c, net_charge(&st, slot) + c as i16, st.comp.n[slot], st.comp.nuclide[slot]),
                       (1, 1, 1, he3));
            assert_eq!(st.el_idx[slot], 16);
            if c == 0 { assert_eq!((st.atoms[b + 9], st.atoms[b + 10]), (nuclides::mass_u(he3) - M_E_U, 1.0)); }
        }
        // A decay logs a Composition_Event, cause decay; since task 3.9 a β
        // electron may also ionise an atom it passes (cause ionization) or
        // be captured by a cation (cause capture).
        let ce: Vec<f64> = ce_rows.iter().map(|e| e[CE_CAUSE]).collect();
        assert_eq!(ce.iter().filter(|&&c| c == 3.0).count(), decayed.len());
        assert!(ce.iter().all(|&c| c == 3.0 || c == 1.0 || c == 2.0), "{ce:?}");
    }
    let survivors = alive.iter().filter(|&&a| a).count() as f64;
    let want = n as f64 * (1.0 - p).powi(frames + 1);
    let sd = (n as f64 * (1.0 - p).powi(frames + 1) * (1.0 - (1.0 - p).powi(frames + 1))).sqrt();
    eprintln!("3H: {survivors} of {n} survive {} frames at s = {s:e}, p = {p:.6}: expected {want:.1} ± {sd:.1}", frames + 1);
    assert!((survivors - want).abs() < 4.0 * sd, "{survivors} survivors, expected {want} ± {sd}");
    // Ledger (tasks 3.1, 3.6): the rest-mass column holds the composition
    // change (each electron's rest energy left with it); the electrons and
    // antineutrinos escaped, and the recoils stayed with the atoms.
    let row = ledger::row(&st).unwrap();
    let decays = n as f64 - survivors;
    let u_c2 = wasm_kernel::physics::composition_api::U_C2_KJ_MOL;
    let per = (nuclides::mass_u(he3) - M_E_U - nuclides::mass_u(t)) * u_c2;
    // Since task 3.9 a captured electron's rest energy stays (it joined an
    // atom) and an ionisation's δ electron took one more away.
    // The column also took the decays' potential-energy jumps (the DSF self
    // term of each ³He⁺, `pe_jump`), with the opposite sign.
    let x = st.interact.stats;
    let jumps = st.ledger.jump.booked[wasm_kernel::physics::pe_jump::Target::RestMass as usize];
    let want = decays * per + (x.captured as f64 - x.ionized as f64) * M_E_U * u_c2 - jumps;
    eprintln!("3H: {} ionised, {} captured", x.ionized, x.captured);
    assert!((row[ledger::LG_REST_MASS] - want).abs() < 1e-3, "{} vs {want}", row[ledger::LG_REST_MASS]);
    assert!(row[ledger::LG_ESCAPED] > (decays - x.captured as f64) * M_E_U * u_c2);
    assert!((ledger_sum(&st) - sum0).abs() < 1e-3, "ledger sum {} vs {sum0}", ledger_sum(&st));
    assert_eq!(st.decay_stats, DecayStats { steps: decays as u64, ..DecayStats::default() });
}

fn api_events(st: &State) -> Vec<Vec<f64>> {
    wasm_kernel::physics::composition_api::events(st).chunks_exact(COMP_EVENT_STRIDE).map(|r| r.to_vec()).collect()
}

/// The charge `slot`'s Particle_Interactions of this frame added (task 3.9),
/// from the Interaction_Events: +1 per ionisation, −1 per electron capture.
/// The decay products of the other atoms may meet it. None when the frame's
/// Interaction_Event log overflowed, so the count is not known.
fn interacted(st: &State, slot: usize, overflow0: u64) -> Option<i16> {
    use wasm_kernel::physics::interact::{self as ix, IX_SLOT, IX_STRIDE, IX_TYPE};
    if st.interact.stats.overflow != overflow0 { return None; }
    Some(ix::events(st).chunks_exact(IX_STRIDE).filter(|e| e[IX_SLOT] == slot as f64)
        .map(|e| match e[IX_TYPE] as u8 { 1 => 1, 2 => -1, _ => 0 }).sum())
}

/// The ledger sum. A charged daughter changes the DSF self energy at the
/// next force call; until task 3.9 the ledger did not book that (task 3.1's
/// "force-field change of an op") and this test summed without the PE.
/// Since task 3.9 the jump is booked into `rest_mass` (`pe_jump`), so the
/// whole sum closes, and every booked move must.
fn ledger_sum(st: &State) -> f64 { ledger::sum_now(st) }

#[test]
fn sodium22_branches_beta_plus_and_capture() {
    let n = 250;
    let mut st = lone(5, el_mass(5), n);
    set_scale(&mut st, ALWAYS);
    let (mut bp, mut ec, mut level) = (0usize, 0usize, 0usize);
    let frames = 80;
    for _ in 0..frames {
        make(&mut st, 11, 11, 0);
        let o0 = st.interact.stats.overflow;
        step_frame_inner(&mut st);
        let ev = rows(&st);
        assert_eq!(ev.len(), n, "p = 1: every ²²Na decays");
        for r in &ev {
            let slot = r[DE_SLOT] as usize;
            // β⁺ leaves ²²Ne⁻, an Unbound_Anion, which sheds its extra
            // electron at the same boundary (task 3.9, `detach`): both
            // modes end neutral, less what the frame's interactions did.
            let neutral = interacted(&st, slot, o0).is_none_or(|d| net_charge(&st, slot) - d == 0);
            match Mode::from_code(r[DE_MODE] as u8).unwrap() {
                Mode::BetaPlus => { bp += 1; assert!(neutral, "²²Ne⁻ → ²²Ne"); }
                Mode::EC => { ec += 1; assert!(neutral, "²²Ne"); }
                m => panic!("{m:?}"),
            }
            level += (r[DE_LEVEL_KEV] == 1274.53) as usize;
            assert_eq!((st.comp.z[slot], st.comp.n[slot], st.el_idx[slot]), (10, 12, 20));
        }
    }
    let total = (n * frames) as f64;
    let f = bp as f64 / total;
    let sd = (0.9057 * 0.0943 / total).sqrt();
    eprintln!("22Na: {bp} beta+ and {ec} EC of {total}: beta+ {:.4} (expected 0.9057 ± {sd:.4}), EC {:.4}",
              f, ec as f64 / total);
    assert!((f - 0.9057).abs() < 4.0 * sd, "β⁺ {f} (EC {}), expected 0.9057 ± {sd}", ec as f64 / total);
    assert_eq!(bp + ec, n * frames);
    assert!(level as f64 / total > 0.995, "the 1274.53 keV level is fed {level} of {total}");
}

#[test]
fn stable_nuclides_never_decay_and_a_zero_clock_stops_every_decay() {
    for (el, mass) in [(0, 1.008), (1, 12.011), (5, 22.990), (15, 126.904)] {
        let mut st = lone(el, mass, 16);
        set_scale(&mut st, 1e300);
        for _ in 0..30 { step_frame_inner(&mut st); assert_eq!(st.n_decay, 0); }
        assert_eq!(st.decay_stats, DecayStats::default(), "element {el}");
    }
    let mut st = lone(0, 3.016049, 64);
    assert!(set_scale(&mut st, 0.0));
    for bad in [-1.0, f64::NAN, f64::INFINITY] { assert!(!set_scale(&mut st, bad) && st.decay_scale == 0.0); }
    for _ in 0..50 { step_frame_inner(&mut st); assert_eq!(st.n_decay, 0); }
    assert!(st.slots.iter().all(|&s| st.comp.z[s] == 1));
    // With nothing decaying, the Decay_Clock changes no trajectory (Req 9.3):
    // atom_builder's ³H keeps its real half-life at s = 1 and 1e10.
    let def = find_scene("atom_builder").unwrap();
    let run = |s: f64| {
        let mut st = Box::new(State::new());
        load_scene_def(&mut st, def);
        set_scale(&mut st, s);
        for _ in 0..120 { step_frame_inner(&mut st); assert_eq!(st.n_decay, 0); }
        st.atoms.iter().map(|x| x.to_bits()).collect::<Vec<u64>>()
    };
    let base = run(1.0);
    assert!(run(0.0) == base && run(1e10) == base);
}

#[test]
fn decay_log_overflow_is_counted_and_every_atom_still_decays() {
    let n = 300;
    let mut st = lone(0, 3.016049, n);
    set_scale(&mut st, ALWAYS);
    step_frame_inner(&mut st);
    assert_eq!((st.n_decay, st.decay_stats.overflow, st.decay_stats.steps), (MAX_DECAY_LOG, 44, 300));
    assert!(st.slots.iter().all(|&s| st.comp.z[s] == 2));
    assert_eq!(st.comp_stats.overflow, (n - 128) as u64, "the Composition_Events overflow too");
    assert_eq!(ledger::row(&st).unwrap()[LG_DECAY_OVERFLOW], 44.0);
    step_frame_inner(&mut st);
    assert_eq!((st.n_decay, st.decay_stats.overflow), (0, 44), "³He is stable; the count is since the load");
}

#[test]
fn a_full_tier_only_nuclide_decays_ground_state_to_ground_state() {
    // ¹⁰⁸Ag (t½ 2.382 min): β⁻ 97.15 % to ¹⁰⁸Cd, B+ 2.85 % to ¹⁰⁸Pd, split by
    // the allowed ratio almost all into capture. (¹²⁸I, the same pattern,
    // was the example until task 3.33 gave it a Detailed_Tier entry.)
    let n = 200;
    let mut st = lone(15, el_mass(15), n);
    make(&mut st, 47, 61, 0);
    let k = nuclides::find(47, 61).unwrap();
    assert!(nuclides::detailed(k).is_none() && st.beta_cache.n == 0);
    decay::prepare(&mut st);
    assert!(st.beta_cache.n >= 2, "the load-time fill: {} rows", st.beta_cache.n);
    let filled = st.beta_cache.n;
    // One frame at s = 1 (p = 7e-19) starts the ledger, then every atom decays.
    step_frame_inner(&mut st);
    assert_eq!(st.n_decay, 0);
    let sum0 = ledger_sum(&st);
    set_scale(&mut st, ALWAYS);
    step_frame_inner(&mut st);
    assert_eq!(st.beta_cache.n, filled, "the decay reuses the cached rows");
    let ev = rows(&st);
    let (xe, te) = (nuclides::find(48, 60).unwrap(), nuclides::find(46, 62).unwrap());
    let mut beta = 0;
    for r in &ev {
        let slot = r[DE_SLOT] as usize;
        assert!(r[DE_FLAGS] as u8 & DF_ILLUSTRATIVE != 0 && r[DE_LEVEL_KEV] == 0.0);
        match Mode::from_code(r[DE_MODE] as u8).unwrap() {
            Mode::BetaMinus => {
                beta += 1;
                assert_eq!((r[DE_DAUGHTER], net_charge(&st, slot)), (xe as f64, 1));
                assert_eq!(r[DE_Q_KEV], full::q_kev(k, full::first_mode(k)).unwrap());
            }
            Mode::EC => {
                assert!(r[DE_FLAGS] as u8 & DF_SPLIT != 0);
                assert_eq!((r[DE_DAUGHTER], net_charge(&st, slot)), (te as f64, 0));
            }
            Mode::BetaPlus => assert_eq!((r[DE_DAUGHTER], net_charge(&st, slot)), (te as f64, -1)),
            m => panic!("{m:?}"),
        }
        assert!(st.comp.unsupported[slot], "Cd and Pd have no Element_Table row");
    }
    let sd = (0.9715 * 0.0285 / n as f64).sqrt();
    eprintln!("108Ag: {beta} beta- of {n} (expected 0.9715 ± {sd:.4})");
    assert!((beta as f64 / n as f64 - 0.9715).abs() < 4.0 * sd, "{beta} β⁻ of {n}");
    assert!(ev.len() == n && st.slots.iter().all(|&s| st.comp.z[s] != 47));
    // The β⁻ step's spectrum for task 3.6: a CDF from 0 to 1.
    let ch = wasm_kernel::physics::decay_modes::channels(&mut st.beta_cache, k);
    let s0 = ch.list[0].steps[0];
    let cdf = decay::beta_cdf(&st.beta_cache, &s0, None).unwrap();
    assert!(s0.mode == Mode::BetaMinus && cdf[0] == 0.0 && cdf[64] == 1.0 && cdf.windows(2).all(|w| w[0] <= w[1]));
    assert!((ledger_sum(&st) - sum0).abs() < 1e-3, "the ledger sum is kept");
}

#[test]
fn beta_delayed_neutrons_fissile_and_capture_modes() {
    // ⁹Li: β⁻ 49.5 % to ⁹Be, β⁻n 50.5 % to ⁹Be* → ⁸Be + n, two steps.
    let mut st = lone(17, el_mass(17), 100);
    set_scale(&mut st, ALWAYS);
    let (mut delayed, mut total) = (0usize, 0usize);
    for _ in 0..5 {
        make(&mut st, 3, 6, 0);
        step_frame_inner(&mut st);
        let ev = rows(&st);
        let mut i = 0;
        while i < ev.len() {
            let r = &ev[i];
            assert_eq!(r[DE_MODE], Mode::BetaMinus as u8 as f64);
            total += 1;
            if ev.get(i + 1).is_some_and(|x| x[DE_SLOT] == r[DE_SLOT]) {
                let d = &ev[i + 1];
                assert_eq!((d[DE_MODE], d[DE_FLAGS] as u8 & DF_DELAYED, d[DE_Q_KEV]), (Mode::Neutron as u8 as f64, DF_DELAYED, r[DE_Q_KEV]));
                assert_eq!((d[DE_Z0], d[DE_N0], d[DE_Z1], d[DE_N1]), (4.0, 5.0, 4.0, 4.0));
                delayed += 1;
                i += 2;
            } else {
                assert_eq!((r[DE_Z1], r[DE_N1]), (4.0, 5.0));
                i += 1;
            }
        }
    }
    let sd = (0.25 / total as f64).sqrt();
    eprintln!("9Li: {delayed} beta-n of {total} (expected 0.505 ± {sd:.4})");
    assert!((delayed as f64 / total as f64 - 0.505).abs() < 4.0 * sd, "{delayed} of {total}");
    // ²⁵²Cf: α 96.9 %, SF 3.1 %: fission is renormalised away (OD9).
    let mut st = lone(10, el_mass(10), 20);
    make(&mut st, 98, 154, 0);
    set_scale(&mut st, ALWAYS);
    let o0 = st.interact.stats.overflow;
    // The Cf atoms; since task 3.27 the medium stops the α particles and
    // they become He²⁺ atoms in new slots.
    let cf = st.slots.clone();
    step_frame_inner(&mut st);
    let ev = rows(&st);
    assert!(ev.len() == 20 && ev.iter().all(|r| r[DE_MODE] == 0.0 && r[DE_FLAGS] as u8 & DF_RENORMALISED != 0));
    // The α leaves ²⁴⁸Cm²⁻, an Unbound_Anion, which sheds electrons at the
    // same boundary (task 3.9) until it is bound: Cm⁻ unless Ning and Lu
    // list Cm's anion unbound, then neutral Cm.
    let unbound = wasm_kernel::physics::ionization::ea(96).1 == wasm_kernel::physics::ionization::EA_UNBOUND;
    let want = if unbound { 0 } else { -1 };
    assert!(cf.iter().all(|&s| (st.comp.z[s], st.comp.n[s], net_charge(&st, s) - interacted(&st, s, o0).unwrap()) == (96, 152, want)));
    // ⁷Be decays only by EC: a bare nucleus cannot, a neutral atom does.
    let mut st = lone(18, el_mass(18), 10);
    make(&mut st, 4, 3, 0);
    for &s in &st.slots.clone() { st.comp.ne[s] = 0; derive(&mut st, s); }
    set_scale(&mut st, ALWAYS);
    for _ in 0..5 { step_frame_inner(&mut st); assert_eq!(st.n_decay, 0); }
    assert_eq!(st.decay_stats.void_ec, 50);
    for &s in &st.slots.clone() { st.comp.ne[s] = 4; derive(&mut st, s); }
    step_frame_inner(&mut st);
    assert_eq!(st.n_decay, 10);
    assert!(st.slots.iter().all(|&s| (st.comp.z[s], st.comp.n[s], st.comp.ne[s]) == (3, 4, 3)));
}

#[test]
fn an_isomer_decays_to_its_ground_state_and_origins_are_cleared() {
    // ²⁴ᵐNa (Detailed_Tier, t½ 20.18 ms): IT 99.95 % to ²⁴Na, β⁻ 0.05 %.
    let mut st = lone(5, el_mass(5), 100);
    make(&mut st, 11, 13, 1);
    let (gs, m) = (full::find_state(11, 13, 0).unwrap(), full::find_state(11, 13, 1).unwrap());
    let s0 = st.slots[0];
    st.comp.origin[s0] = Origin { z: 11, n: 12, natural: true, nuclide: nuclides::find(11, 12).unwrap(), mass: 22.99 };
    set_scale(&mut st, ALWAYS);
    step_frame_inner(&mut st);
    let ev = rows(&st);
    let gammas = ev.iter().filter(|r| r[DE_MODE] == Mode::Gamma as u8 as f64).count();
    assert!(gammas >= 98, "{gammas} IT of 100");
    for r in ev.iter().filter(|r| r[DE_MODE] == Mode::Gamma as u8 as f64) {
        let slot = r[DE_SLOT] as usize;
        assert_eq!((r[DE_PARENT], r[DE_DAUGHTER], r[DE_Q_KEV]), (m as f64, gs as f64, 472.2074));
        assert_eq!((st.comp.nuclide[slot], st.atoms[slot * ATOM_STRIDE + 9]), (gs, nuclides::mass_u(gs)));
        if slot == s0 { assert_eq!(st.comp.origin[s0].z, 11, "an IT keeps (Z, N), so the origin stays"); }
    }
    // The ²⁴Na ground state (15 h) decays β⁻ to ²⁴Mg: (Z, N) changes, the origin goes.
    step_frame_inner(&mut st);
    assert!(rows(&st).iter().all(|r| r[DE_MODE] == Mode::BetaMinus as u8 as f64));
    assert_eq!(st.comp.origin[s0], Origin::default());
    assert!(st.slots.iter().all(|&s| (st.comp.z[s], st.el_idx[s], net_charge(&st, s)) == (12, 6, 1)));
    assert_eq!(composition::nuclide_label(&st, s0), "24Mg");
}
