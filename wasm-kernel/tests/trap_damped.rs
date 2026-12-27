//! The damped Trap channel and the Force_Hand spring (canvas-first-ui task
//! 19.17; design §18 and "Force_Cap values"; Req 12.7, 27.4–27.8).
//!
//! - With c = 0 (any target velocity) the damped trap is the undamped capped
//!   spring bit for bit: force, trajectory, External_Work, Observables.
//! - Below the cap the force is exactly −k·(x − target) − c·(v − v_target)
//!   (the atom velocity, or the centre-of-mass velocity of a group); above
//!   it the magnitude is the cap along the same direction.
//! - External_Work counts the damping work: with only the trap acting it is
//!   the kinetic energy change.
//! - The Force_Hand spring (k = 0.16 kJ/mol/pm², ω·DT ≈ 0.1 for ¹H; c = 2√(k·m);
//!   cap 30 kJ/mol/pm ≈ 50 nN) dragging ¹H, O and Xe along a zigzag at the
//!   Speed_Cap stays finite and bounded, and ¹H follows the pointer path.
//!
//! Run: `cargo test --release --features cli --test trap_damped`
use wasm_kernel::physics::traps::{capped_damped, capped_spring};
use wasm_kernel::physics::*;
use wasm_kernel::scenes::load_scene_by_id;

/// The Force_Hand spring (src/sim/trapToolHand.js): k, Force_Cap.
const K: f64 = 0.16;
const CAP: f64 = 30.0;
/// Speed_Cap, pm/fs (`SPEED_CAP_PM_FS`).
const SPEED_CAP: f64 = 62.0;
/// Simulated fs per frame.
const FRAME_FS: f64 = N_SUB as f64 * DT;

/// Critical damping 2√(k·m) for the integrator mass max(m, 1).
fn crit(m: f64) -> f64 { 2.0 * (K * m.max(1.0)).sqrt() }
fn bits(v: &[f64]) -> Vec<u64> { v.iter().map(|x| x.to_bits()).collect() }

/// Empty State with atoms (x, y, mass, vx, vy) in slots 0..n at `t_k` kelvin and friction `gamma`.
fn atoms_state(atoms: &[(f64, f64, f64, f64, f64)], t_k: f64, gamma: f64) -> State {
    let mut st = State::new();
    for (i, &(x, y, m, vx, vy)) in atoms.iter().enumerate() {
        let b = i * ATOM_STRIDE;
        st.atoms[b] = x;
        st.atoms[b + 1] = y;
        st.atoms[b + 3] = vx;
        st.atoms[b + 4] = vy;
        st.atoms[b + 9] = m;
        st.atoms[b + 13] = t_k;
        st.active[i] = true;
    }
    st.rebuild_slots();
    set_gamma(&mut st, gamma);
    st
}
fn force(st: &State, i: usize) -> (f64, f64) { (st.atoms[i * ATOM_STRIDE + 6], st.atoms[i * ATOM_STRIDE + 7]) }
fn pos(st: &State, i: usize) -> (f64, f64) { (st.atoms[i * ATOM_STRIDE], st.atoms[i * ATOM_STRIDE + 1]) }
fn loaded(id: &str) -> State {
    let mut st = State::new();
    assert!(load_scene_by_id(&mut st, id), "scene {id}");
    st
}

#[test]
fn c_zero_is_the_undamped_trap_bit_for_bit() {
    // The force function: any velocity difference is ignored at c = 0.
    for &(k, cap, dx, dy) in &[(0.5, 10.0, -6.0, 8.0), (0.5, 0.03, 900.0, -500.0), (0.16, 30.0, 1950.0, 3.0),
                               (0.0, 1.5, 4.0, 4.0), (1e-4, 0.0, -1.0, 2.0)] {
        let plain = capped_spring(k, cap, dx, dy, 2000.0, 1200.0);
        for dv in [(0.0, 0.0), (7.0, -3.0), (-1e6, 1e-9)] {
            let damped = capped_damped(k, cap, 0.0, (dx, dy), dv, 2000.0, 1200.0);
            assert_eq!(bits(&[damped.0, damped.1]), bits(&[plain.0, plain.1]), "k {k} cap {cap} d ({dx}, {dy}) dv {dv:?}");
        }
    }
    // A run: the same moving single and group traps, undamped vs c = 0 with
    // and without a target velocity.
    let run = |damp: Option<Damping>| {
        let mut st = loaded("knallgas");
        let (w, h) = (st.width_pm, st.height_pm);
        let (s0, group) = (st.slots[0], st.slots[1..4].iter().map(|&s| s as u32).collect::<Vec<_>>());
        for f in 0..40 {
            let d = 3.0 * f as f64;
            let (a, b) = ((0.2 * w + d, 0.3 * h), (0.8 * w - d, 0.7 * h));
            match damp {
                None => {
                    assert!(set_trap(&mut st, 1, s0, 0.16, 1.5, a.0, a.1));
                    assert!(set_group_trap(&mut st, 4, &group, 0.05, 30.0, b.0, b.1));
                }
                Some(dm) => {
                    assert!(set_trap_damped(&mut st, 1, s0, 0.16, 1.5, a.0, a.1, dm));
                    assert!(set_group_trap_damped(&mut st, 4, &group, 0.05, 30.0, b.0, b.1, dm));
                }
            }
            step_frame_inner(&mut st);
        }
        (bits(&st.atoms), st.ext_work.to_bits(), bits(&st.obs))
    };
    let plain = run(None);
    assert!(f64::from_bits(plain.1) != 0.0);
    for dm in [Damping::NONE, Damping { c: 0.0, vtx: 4.0, vty: -2.0 }, Damping { c: -0.0, vtx: 0.0, vty: 1.0 }] {
        assert!(run(Some(dm)) == plain, "{dm:?}");
    }
    assert!(run(Some(Damping { c: 0.5, vtx: 0.0, vty: 0.0 })).0 != plain.0, "a damped trap changes the run");
}

#[test]
fn damped_force_is_the_formula_below_the_cap_and_capped_above() {
    let (k, c, (vtx, vty)) = (0.16, 0.8, (1.0, 1.0));
    // Single: atom velocity (3, −2).
    let mut st = atoms_state(&[(1000.0, 600.0, 1.008, 3.0, -2.0)], 0.0, 0.0);
    assert!(set_trap_damped(&mut st, 0, 0, k, CAP, 1006.0, 592.0, Damping { c, vtx, vty }));
    apply_traps(&mut st);
    let want = (-k * (1000.0 - 1006.0) - c * (3.0 - vtx), -k * (600.0 - 592.0) - c * (-2.0 - vty));
    assert_eq!(force(&st, 0), want);
    // A pure damper (k = 0) pulls the velocity toward v_target.
    let mut st = atoms_state(&[(1000.0, 600.0, 1.008, 3.0, -2.0)], 0.0, 0.0);
    assert!(set_trap_damped(&mut st, 0, 0, 0.0, CAP, 0.0, 0.0, Damping { c, vtx: 5.0, vty: -2.0 }));
    apply_traps(&mut st);
    assert_eq!(force(&st, 0), (-c * (3.0 - 5.0), -c * (-2.0 - -2.0)));
    // Above the cap: magnitude cap, along the uncapped damped force.
    for &(vx, vy, cap) in &[(200.0, 0.0, CAP), (-40.0, 90.0, CAP), (3.0, -2.0, 0.5)] {
        let mut st = atoms_state(&[(1000.0, 600.0, 1.008, vx, vy)], 0.0, 0.0);
        assert!(set_trap_damped(&mut st, 0, 0, k, cap, 1006.0, 592.0, Damping { c, vtx, vty }));
        apply_traps(&mut st);
        let (fx, fy) = force(&st, 0);
        let (gx, gy) = (-k * -6.0 - c * (vx - vtx), -k * 8.0 - c * (vy - vty));
        let (f, g) = ((fx * fx + fy * fy).sqrt(), (gx * gx + gy * gy).sqrt());
        assert!(g > cap && (f - cap).abs() <= 1e-12 * cap, "|F| {f} cap {cap}");
        assert!((fx * gy - fy * gx).abs() <= 1e-12 * f * g && fx * gx + fy * gy > 0.0, "F along G");
    }
    // Group: the centre-of-mass velocity Σm·v/M, the force shared by mass.
    let pos = [(1000.0, 600.0, 1.008, 4.0, 0.0), (1050.0, 610.0, 15.999, -1.0, 2.0), (2500.0, 0.0, 39.9, 9.0, 9.0)];
    let mut st = atoms_state(&pos, 0.0, 0.0);
    assert!(set_group_trap_damped(&mut st, 3, &[0, 1], k, CAP, 1100.0, 650.0, Damping { c: 3.4, vtx: -0.5, vty: 0.25 }));
    apply_traps(&mut st);
    let m = 1.008 + 15.999;
    let (cx, cy) = (1000.0 + 15.999 * 50.0 / m, 600.0 + 15.999 * 10.0 / m);
    let (vx, vy) = ((1.008 * 4.0 + 15.999 * -1.0) / m, (15.999 * 2.0) / m);
    let (gx, gy) = (-k * (cx - 1100.0) - 3.4 * (vx + 0.5), -k * (cy - 650.0) - 3.4 * (vy - 0.25));
    let (sx, sy) = (force(&st, 0).0 + force(&st, 1).0, force(&st, 0).1 + force(&st, 1).1);
    assert!((sx - gx).abs() <= 1e-12 && (sy - gy).abs() <= 1e-12, "ΣF ({sx}, {sy}) vs ({gx}, {gy})");
    assert!((force(&st, 0).0 / 1.008 - force(&st, 1).0 / 15.999).abs() <= 1e-14, "same acceleration");
    assert_eq!(force(&st, 2), (0.0, 0.0), "non-member untouched");
    // Invalid damping is rejected and changes nothing.
    let mut st = atoms_state(&pos, 0.0, 0.0);
    for dm in [Damping { c: -0.1, vtx: 0.0, vty: 0.0 }, Damping { c: f64::NAN, vtx: 0.0, vty: 0.0 },
               Damping { c: 1.0, vtx: f64::INFINITY, vty: 0.0 }, Damping { c: 1.0, vtx: 0.0, vty: f64::NAN }] {
        assert!(!set_trap_damped(&mut st, 0, 0, k, CAP, 0.0, 0.0, dm), "{dm:?}");
        assert!(!set_group_trap_damped(&mut st, 0, &[0, 1], k, CAP, 0.0, 0.0, dm), "{dm:?}");
    }
    assert!(st.n_traps == 0 && st.traps.iter().all(|&x| x == 0.0));
}

#[test]
fn ext_work_counts_the_damping_work() {
    // The increment between two applications is ½(F₁ + F₂)·Δx with the full
    // damped force at each point (Req 27.8).
    let (k, dm) = (K, Damping { c: 0.8, vtx: 1.0, vty: 1.0 });
    let mut st = atoms_state(&[(1000.0, 600.0, 1.008, 3.0, -2.0)], 0.0, 0.0);
    assert!(set_trap_damped(&mut st, 0, 0, k, CAP, 1006.0, 592.0, dm));
    apply_traps(&mut st);
    assert_eq!(st.ext_work, 0.0, "no work before a second point");
    st.atoms[..6].copy_from_slice(&[1004.0, 599.0, 0.0, 5.0, 0.5, 0.0]);
    apply_traps(&mut st);
    let f1 = capped_damped(k, CAP, dm.c, (-6.0, 8.0), (3.0 - 1.0, -2.0 - 1.0), 2000.0, 1200.0);
    let f2 = capped_damped(k, CAP, dm.c, (-2.0, 7.0), (5.0 - 1.0, 0.5 - 1.0), 2000.0, 1200.0);
    let want = 0.5 * ((f1.0 + f2.0) * 4.0 + (f1.1 + f2.1) * -1.0);
    let spring_only = 0.5 * ((-k * -6.0 + -k * -2.0) * 4.0 + (-k * 8.0 + -k * 7.0) * -1.0);
    assert!((st.ext_work - want).abs() <= 1e-12, "W {} want {want}", st.ext_work);
    assert!((want - spring_only).abs() > 1.0, "the damping work is counted");
    // Over a run where only the trap acts (one atom, γ = 0, 0 K), W ≈ ΔKE.
    // The trapezoid of a velocity-dependent force is O(DT²): about 1–2 % of
    // the gross work at the Force_Hand's strongest damping (c/m = 2ω, ¹H).
    let cases = [
        // (mass, v0, k, damping, target): a pure damper, a damped spring, a capped pull.
        (1.008, (5.0, -1.0), 0.0, Damping { c: 0.8, vtx: 0.0, vty: 0.0 }, (1000.0, 600.0)),
        (15.999, (0.0, 2.0), K, Damping { c: crit(15.999), vtx: 6.0, vty: 0.0 }, (1060.0, 600.0)),
        (1.008, (0.0, 0.0), K, Damping { c: crit(1.008), vtx: 20.0, vty: -10.0 }, (1500.0, 300.0)),
    ];
    for (m, (vx, vy), k, dm, (tx, ty)) in cases {
        let mut st = atoms_state(&[(1000.0, 600.0, m, vx, vy)], 0.0, 0.0);
        let ke0 = total_ke(&st);
        assert!(set_trap_damped(&mut st, 0, 0, k, CAP, tx, ty, dm));
        let mut gross = 0.0;
        for _ in 0..30 {
            let w0 = st.ext_work;
            step_frame_inner(&mut st);
            gross += (st.ext_work - w0).abs();
        }
        let (w, dke) = (st.ext_work, total_ke(&st) - ke0);
        eprintln!("m {m} k {k} {dm:?}: W {w:.4} ΔKE {dke:.4} gross {gross:.4}");
        assert!((w - dke).abs() <= 0.03 * gross, "W {w} ΔKE {dke} gross {gross}");
    }
    // The pure damper only removes energy.
    let mut st = atoms_state(&[(1000.0, 600.0, 1.008, 5.0, -1.0)], 0.0, 0.0);
    assert!(set_trap_damped(&mut st, 0, 0, 0.0, CAP, 0.0, 0.0, Damping { c: 0.8, vtx: 0.0, vty: 0.0 }));
    for _ in 0..10 { step_frame_inner(&mut st); }
    assert!(st.ext_work < 0.0 && st.obs[OBS_EXT_WORK] == st.ext_work);
}

/// Drag atom `slot` of `st` with the Force_Hand along a zigzag at `speed`
/// pm/fs (direction turning 135° every `seg` frames) for `frames` frames, the
/// target and its velocity sent once per frame as the page does. Returns
/// (max |x − mid|, RMS |x − mid|, max |x − target|) over the frames at least
/// `settle` frames into a segment, where `mid` is the midpoint of this and
/// the next pointer sample (the path half a frame back), and the max speed.
fn drag(st: &mut State, slot: usize, m: f64, speed: f64, frames: usize, seg: usize, settle: usize)
        -> (f64, f64, f64, f64) {
    let (w, h) = (st.width_pm, st.height_pm);
    let mut p = pos(st, slot);
    let (mut e_mid, mut e2, mut n, mut e_tgt, mut vmax) = (0.0f64, 0.0, 0.0, 0.0f64, 0.0f64);
    for f in 0..frames {
        let a = (f / seg) as f64 * 2.356_194_490_192_345;
        let (vx, vy) = (speed * a.cos(), speed * a.sin());
        assert!(set_trap_damped(st, 0, slot, K, CAP, p.0, p.1, Damping { c: crit(m), vtx: vx, vty: vy }));
        step_frame_inner(st);
        let next = (p.0 + vx * FRAME_FS, p.1 + vy * FRAME_FS);
        let (x, y) = pos(st, slot);
        let b = slot * ATOM_STRIDE;
        for v in &st.atoms[..] { assert!(v.is_finite(), "frame {f}: non-finite state"); }
        vmax = vmax.max((st.atoms[b + 3].powi(2) + st.atoms[b + 4].powi(2) + st.atoms[b + 5].powi(2)).sqrt());
        if f % seg >= settle {
            let (dx, dy, _) = mic(x - 0.5 * (p.0 + next.0), y - 0.5 * (p.1 + next.1), 0.0, w, h, 0.0);
            let d = (dx * dx + dy * dy).sqrt();
            let (tx, ty, _) = mic(x - p.0, y - p.1, 0.0, w, h, 0.0);
            e_mid = e_mid.max(d);
            e_tgt = e_tgt.max((tx * tx + ty * ty).sqrt());
            e2 += d * d;
            n += 1.0;
        }
        p = next;
    }
    (e_mid, (e2 / n).sqrt(), e_tgt, vmax)
}

#[test]
fn force_hand_is_stable_and_follows_the_pointer() {
    // ω·DT for ¹H (the integrator mass is 1.008 u).
    let omega_dt = (K / 1.008f64).sqrt() * DT;
    assert!(omega_dt <= 0.1, "ω·DT {omega_dt}");
    // Without the thermostat the spring alone keeps ¹H on the pointer path
    // (half a frame back) at the Speed_Cap.
    let mut st = atoms_state(&[(1000.0, 600.0, 1.008, 0.0, 0.0)], 0.0, 0.0);
    let (e_mid, _, _, _) = drag(&mut st, 0, 1.008, SPEED_CAP, 400, 40, 20);
    eprintln!("H at {SPEED_CAP} pm/fs, γ = 0: |x − mid| max {e_mid:.3} pm");
    assert!(e_mid <= 3.0, "γ = 0: {e_mid} pm");
    // At 298 K and γ = 0.05 fs⁻¹ the spring also carries the Langevin drag
    // m·γ·v, a steady lag m·γ·v/k, while that drag is below the cap; above it
    // the atom moves at most at v_target + cap/c. The state stays finite.
    let gamma = 0.05;
    for &(name, m) in &[("H", 1.008), ("O", 15.999), ("Xe", 131.29)] {
        for &speed in &[10.0, SPEED_CAP] {
            let mut st = atoms_state(&[(1000.0, 600.0, m, 0.0, 0.0)], 298.0, gamma);
            let (e_mid, rms, e_tgt, vmax) = drag(&mut st, 0, m, speed, 400, 40, 20);
            let drag_f = m * gamma * speed;
            eprintln!("{name} at {speed} pm/fs: |x − mid| max {e_mid:.2} rms {rms:.2} pm; \
                       |x − target| max {e_tgt:.2} pm; v max {vmax:.2}; drag {drag_f:.1} kJ/mol/pm");
            assert!(vmax <= speed + CAP / crit(m) + 5.0, "{name} {speed}: v max {vmax}");
            if drag_f < CAP {
                let lag = drag_f / K;
                assert!(e_mid <= lag + 10.0, "{name} {speed}: {e_mid} pm, drag lag {lag} pm");
            }
        }
    }
}

#[test]
fn force_hand_tears_a_water_apart_and_stays_finite() {
    // mol_h2o: drag one H at the Speed_Cap; the O–H bond breaks.
    let mut st = loaded("mol_h2o");
    let (w, h) = (st.width_pm, st.height_pm);
    let mass = |st: &State, s: usize| st.atoms[s * ATOM_STRIDE + 9];
    let hs: Vec<usize> = st.slots.iter().copied().filter(|&s| mass(&st, s) < 2.0).collect();
    let o = st.slots.iter().copied().find(|&s| mass(&st, s) > 15.0).unwrap();
    assert_eq!(hs.len(), 2);
    let bonds0 = count_bonds(&st);
    let ke_bound = |st: &State| total_ke(st) < 0.5 * 18.0 * (2.0 * SPEED_CAP).powi(2);
    drag(&mut st, hs[0], 1.008, SPEED_CAP, 120, 40, 39);
    let (ho, hh) = (pos(&st, hs[0]), pos(&st, o));
    let (dx, dy, _) = mic(ho.0 - hh.0, ho.1 - hh.1, 0.0, w, h, 0.0);
    let r = (dx * dx + dy * dy).sqrt();
    eprintln!("mol_h2o: O–H {r:.0} pm after the drag, bonds {bonds0} → {}, KE {:.0}", count_bonds(&st), total_ke(&st));
    assert!(r > 300.0 && count_bonds(&st) < bonds0, "O–H {r} pm, bonds {}", count_bonds(&st));
    assert!(ke_bound(&st));
    // The whole molecule on a group trap at the Speed_Cap: finite, bounded.
    let mut st = loaded("mol_h2o");
    let group: Vec<u32> = st.slots.iter().map(|&s| s as u32).collect();
    let m = 18.015;
    let mut p = (0.5 * w, 0.5 * h);
    for f in 0..300 {
        let a = (f / 40) as f64 * 2.356_194_490_192_345;
        let (vx, vy) = (SPEED_CAP * a.cos(), SPEED_CAP * a.sin());
        assert!(set_group_trap_damped(&mut st, 1, &group, K, CAP, p.0, p.1, Damping { c: crit(m), vtx: vx, vty: vy }));
        step_frame_inner(&mut st);
        p = (p.0 + vx * FRAME_FS, p.1 + vy * FRAME_FS);
        assert!(st.atoms.iter().all(|v| v.is_finite()) && ke_bound(&st), "frame {f}");
    }
    // A heavy atom in a cluster (argon_cluster): finite, bounded.
    let mut st = loaded("argon_cluster");
    let s = st.slots[0];
    let (_, _, _, vmax) = drag(&mut st, s, 39.948, SPEED_CAP, 300, 40, 20);
    eprintln!("argon_cluster Ar at {SPEED_CAP} pm/fs: v max {vmax:.2}");
    assert!(vmax <= SPEED_CAP + CAP / crit(39.948) + 5.0, "Ar v max {vmax}");
}
