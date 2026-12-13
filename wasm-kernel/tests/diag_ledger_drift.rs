//! Diagnostic for subatomic-expansion task 3.9: the long-run ledger drift
//! with the Particle_Interactions and the PE-jump booking, against the task
//! 3.1 baselines (atom_builder at γ = 0: 9.2·10⁻³ kJ/mol over 3000 frames).
//! "Unbooked" drops the waiting jump before every frame (`ledger.jump.n = 0`),
//! which is the ledger as it was before task 3.9 for the same trajectory:
//! the booking changes no trajectory (`tests/particle_interact.rs`). Not part
//! of the suite; the task 3.9 notes cite its output (`.check/subatomic-3.9/`).
//! Run: `cargo test --release --features cli --test diag_ledger_drift -- --ignored --nocapture`.
use wasm_kernel::physics::composition_api::{self, tickle, Op};
use wasm_kernel::physics::ledger::{self, LG_SUM};
use wasm_kernel::physics::particles::{self as pt, Kind, Spawn};
use wasm_kernel::physics::*;
use wasm_kernel::scenes::load_scene_by_id_seeded;

/// The parity scripts' ops (scripts/parity/opScript.js) at 300 frames.
const OPS: &[(u64, usize, Op)] = &[(9, 4, Op::AddN), (18, 5, Op::AddN), (28, 4, Op::AddN), (28, 4, Op::AddN),
    (37, 3, Op::AddP), (46, 2, Op::AddP), (65, 6, Op::RemoveP), (75, 0, Op::AddN), (112, 5, Op::AddE),
    (150, 6, Op::RemoveE), (187, 4, Op::AddP), (225, 1, Op::RemoveE), (262, 0, Op::RemoveN), (262, 2, Op::RemoveP)];

/// (frame, spawn): the parity scripts' spawns (scripts/parity/particles.js) at 300 frames.
fn spawns() -> Vec<(u64, Spawn)> {
    let s = |kind, pos, dir, ke_kev| Spawn { kind, pos, dir, ke_kev };
    vec![(0, s(Kind::Alpha, [600.0, 380.0, 0.0], [1.0, 0.0, 0.0], 5000.0)),
         (18, s(Kind::Neutron, [400.0, 1000.0, 0.0], [1.0, 0.2, 0.0], 2.53e-5)),
         (56, s(Kind::Photon, [700.0, 450.0, 0.0], [1.0, -1.0, 0.3], 661.657)),
         (93, s(Kind::Alpha, [836.08, 780.0, 0.0], [0.2, 0.1, 1.0], 5000.0)),
         (131, s(Kind::Electron, [1500.0, 300.0, 50.0], [-1.0, 0.4, 0.0], 100.0)),
         (168, s(Kind::Proton, [1990.0, 600.0, 0.0], [1.0, 0.0, 0.1], 1e-3)),
         (206, s(Kind::Positron, [10.0, 10.0, 10.0], [1.0, 1.0, 1.0], 250.0)),
         (243, s(Kind::Proton, [1700.0, 200.0, 0.0], [0.6, 0.8, 0.0], 2.53e-5)),
         (244, s(Kind::Electron, [1650.0, 200.0, 0.0], [1.0, 0.0, 0.0], 1e-3))]
}

/// Max |ledger sum − its first value| over `frames` frames of atom_builder
/// under `baseline` at γ (`gamma`), the Decay_Clock `scale`, with the ops
/// and spawns given (the spawn list repeated every `every` frames when set),
/// booked or not. Returns (drift, the frame of the largest step, that step,
/// interactions, probes).
fn drift(frames: u64, gamma: f64, scale: f64, ops: &[(u64, usize, Op)], sp: &[(u64, Spawn)], every: Option<u64>,
         book: bool) -> (f64, u64, f64, u64, u64) {
    let mut st = Box::new(State::new());
    assert!(load_scene_by_id_seeded(&mut st, "atom_builder", None));
    set_gamma(&mut st, gamma);
    decay::set_scale(&mut st, scale);
    let mut sums: Vec<f64> = Vec::new();
    let mut events: Vec<bool> = Vec::new();
    let mut inside: Vec<bool> = Vec::new();
    for f in 0..frames {
        for &(at, slot, op) in ops { if at == f { let _ = tickle(&mut st, slot, op); } }
        for (at, s) in sp {
            let due = match every { Some(e) => f % e == *at % e, None => f == *at };
            if due { let _ = pt::inject(&mut st, s); }
        }
        if !book { st.ledger.jump.n = 0; }
        step_frame_inner(&mut st);
        sums.push(ledger::row(&st).unwrap()[LG_SUM]);
        events.push(st.n_comp > 0);
        if st.n_comp > 0 && book && std::env::args().any(|a| a == "--nocapture") {
            let causes: Vec<u8> = composition_api::events(&st).chunks_exact(composition_api::COMP_EVENT_STRIDE)
                .map(|e| e[composition_api::CE_CAUSE] as u8).collect();
            let r = ledger::row(&st).unwrap();
            eprintln!("    frame {}: causes {causes:?}, atom_ke {:.1}, medium {:.1}", f + 1, r[ledger::LG_ATOM_KE], r[ledger::LG_MEDIUM]);
        }
        // A pair inside the hard-core backstop's r_min = 0.325(σ_i + σ_j) after the frame.
        let close = st.slots.iter().any(|&i| st.slots.iter().any(|&j| {
            if j <= i { return false; }
            let (bi, bj) = (i * ATOM_STRIDE, j * ATOM_STRIDE);
            let (dx, dy, dz) = mic(st.atoms[bj] - st.atoms[bi], st.atoms[bj + 1] - st.atoms[bi + 1],
                                   st.atoms[bj + 2] - st.atoms[bi + 2], st.width_pm, st.height_pm, st.depth_pm);
            (dx * dx + dy * dy + dz * dz).sqrt() < 0.33 * (st.atoms[bi + 12] + st.atoms[bj + 12])
        }));
        inside.push(close);
    }
    if std::env::args().any(|a| a == "--nocapture") && book {
        let mut steps: Vec<(usize, f64)> = sums.windows(2).enumerate().map(|(k, w)| (k + 1, w[1] - w[0])).collect();
        steps.sort_by(|a, b| b.1.abs().total_cmp(&a.1.abs()));
        for &(k, s) in steps.iter().take(4) {
            eprintln!("    step {s:.4e} at frame {k}: event at frame {} {}, {} {}, pair near the backstop {} {}", k - 1,
                      events[k - 1], k, events[k], inside[k - 1], inside[k]);
        }
    }
    let d = sums.iter().map(|s| (s - sums[0]).abs()).fold(0.0, f64::max);
    let (k, step) = sums.windows(2).enumerate().map(|(k, w)| (k as u64 + 1, w[1] - w[0]))
        .max_by(|a, b| a.1.abs().total_cmp(&b.1.abs())).unwrap_or((0, 0.0));
    // The largest step across an event (the event's frame and the next,
    // whose first force call books it), and across the other frames.
    let around = |k: usize| events[k - 1] || (k >= 2 && events[k - 2]);
    let (mut ev_max, mut other_max, mut ev_at) = (0.0f64, 0.0f64, 0);
    for k in 1..sums.len() {
        let s = (sums[k] - sums[k - 1]).abs();
        if around(k) { if s > ev_max { (ev_max, ev_at) = (s, k + 1) } } else { other_max = other_max.max(s) }
    }
    if book { eprintln!("    the largest step across an event ends frame {ev_at}"); }
    eprintln!("    event frames {}: largest step across an event {ev_max:.4e}, elsewhere {other_max:.4e} kJ/mol",
              events.iter().filter(|&&e| e).count());
    let x = st.interact.stats;
    (d, k, step, x.ionized + x.captured + x.detached, st.ledger.jump.probes)
}

#[test]
#[ignore]
fn ledger_drift_against_the_task_3_1_baselines() {
    let print = |name: &str, r: (f64, u64, f64, u64, u64)| eprintln!(
        "{name}: drift {:.4e} kJ/mol, largest step {:.4e} at frame {}, {} interactions, {} probes", r.0, r.2, r.1, r.3, r.4);
    // The task 3.1 row: atom_builder, γ = 0, 3000 frames, no event.
    print("atom_builder γ 0, 3000 frames, no event", drift(3000, 0.0, 0.0, &[], &[], None, true));
    // The parity scripts at the parity Decay_Clock (³H and ²⁴Na decay).
    for gamma in [0.0, 0.05] {
        for book in [true, false] {
            let name = format!("atom_builder γ {gamma}, 300 frames, parity ops + spawns, Decay_Clock 1e22, {}",
                               if book { "booked" } else { "unbooked" });
            print(&name, drift(300, gamma, 1e22, OPS, &spawns(), None, book));
        }
    }
    // A proton beam: a 2 MeV proton every 4 frames through the H₂ molecule,
    // and a 5 MeV α every 4 frames through the Na⁺–Cl⁻ pair.
    let beam = vec![(0, Spawn { kind: Kind::Proton, pos: [600.0, 451.0, 0.0], dir: [1.0, 0.0, 0.0], ke_kev: 2000.0 }),
                    (2, Spawn { kind: Kind::Alpha, pos: [500.0, 781.0, 0.0], dir: [1.0, 0.0, 0.0], ke_kev: 5000.0 })];
    for book in [true, false] {
        let name = format!("atom_builder γ 0, 400 frames, proton and α beams, {}", if book { "booked" } else { "unbooked" });
        print(&name, drift(400, 0.0, 0.0, &[], &beam, Some(4), book));
    }
}
