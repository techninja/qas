//! The Beam_Target scene (subatomic-expansion task 15.14; design Component
//! 30, OD35, OD36; Req 57.1, 57.4, 20.1, 20.3).
//!
//! * It loads with the layer on and no atom, at the real half-lives (factor
//!   1: the page's Auto sets the clock), Range_Scale 0 and Cross_Section_Scale
//!   10⁸, with a collimated thermal-neutron beam along +x, 200 pm wide, which
//!   the scene meta gives the page (`radius` only for a beam with a width).
//! * With no atom the frame still runs: a neutron every 15 frames from frame
//!   0, each from its own point on the beam's disc, flying along +x through
//!   the right face; the frame count advances and the state hash is the
//!   empty one. A stopped beam emits no more while the neutrons in flight
//!   leave. An empty box with no beam, or with the layer off, does nothing.
//! * An ¹²⁷I and an ¹⁹⁷Au placed on the axis (Z_Placement) capture within
//!   seconds; under each one's Auto_Clock ¹²⁸I decays to ¹²⁸Xe⁺ or ¹²⁸Te and
//!   ¹⁹⁸Au to ¹⁹⁸Hg⁺ within seconds.
//!
//! Run: `cargo test --release --test beam_target -- --nocapture`
//! (the scene's numbers: `-- --ignored diag_beam_target --nocapture`).
use wasm_kernel::physics::atom_add::{place_z, NewAtomZ};
use wasm_kernel::physics::beam::{self, SceneBeam};
use wasm_kernel::physics::nuclides::full;
use wasm_kernel::physics::particles::Kind;
use wasm_kernel::physics::*;
use wasm_kernel::scenes::{load_scene_by_id_seeded, scene_layer, scene_meta_json, BEAM_TARGET_BEAM};

const ID: &str = "beam_target";
/// The Auto_Clocks the page sends (`decaySpeed.js::autoClock`, t½ / 90 fs to
/// two digits): ¹²⁸I's 24.99 min and ¹⁹⁸Au's 2.6943 d.
const AUTO_I128: f64 = 1.7e16;
const AUTO_AU198: f64 = 2.6e18;

fn load(seed: Option<u64>) -> Box<State> {
    let mut st = Box::new(State::new());
    st.set_config("baseline").unwrap();
    assert!(load_scene_by_id_seeded(&mut st, ID, seed));
    st
}

/// The live neutrons' records `[x, y, z, dx, dy, dz, len]`.
fn neutrons(st: &State) -> Vec<[f64; 7]> {
    let p = &st.particles;
    (0..p.n).filter(|&i| p.kind[i] == Kind::Neutron as u8).map(|i| {
        let (a, d) = (&p.pos[3 * i..3 * i + 3], &p.dir[3 * i..3 * i + 3]);
        [a[0], a[1], a[2], d[0], d[1], d[2], p.len[i]]
    }).collect()
}

/// The `qas_sim --state-hash` value over no atom (FNV-1a's offset basis).
const EMPTY_HASH: u64 = 0xcbf2_9ce4_8422_2325;
fn state_hash(st: &State) -> u64 {
    let mut h: u64 = EMPTY_HASH;
    let mut eat = |bytes: [u8; 8]| for b in bytes { h ^= b as u64; h = h.wrapping_mul(0x0000_0100_0000_01b3); };
    for off in [0usize, 3] {
        for &i in &st.slots { for d in 0..3 { eat(st.atoms[i * ATOM_STRIDE + off + d].to_le_bytes()); } }
    }
    for &i in &st.slots { eat((st.el_idx[i] as u64).to_le_bytes()); }
    h
}

/// (Z, N) of slot `s`'s nuclide (a Natural_Mode atom's N is −1 in `comp.n`).
fn zn(st: &State, s: usize) -> (u8, i16) {
    let k = st.comp.nuclide[s];
    (full::z(k), full::n(k) as i16)
}

/// Place a natural atom of `z` at rest at `pos`; its slot.
fn put(st: &mut State, z: u32, pos: [f64; 3]) -> usize {
    place_z(st, &NewAtomZ { pos, vel: [0.0; 3], z, n: -1, q: 0, t_eff: 298.0 }).expect("placed")
}

#[test]
fn loads_empty_with_the_layer_on_and_its_beam() {
    for seed in [None, Some(1515)] {
        let st = load(seed);
        assert!(st.subatomic && st.n_atoms == 0, "the layer on, no atom");
        assert_eq!((st.decay_scale, st.range_scale, st.xs_scale), (1.0, 0.0, 1e8));
        assert_eq!(st.scene_beam, Some(BEAM_TARGET_BEAM));
    }
    let l = scene_layer(ID).unwrap();
    assert_eq!((l.decay_scale, l.range_scale, l.xs_scale), (1.0, Some(0.0), Some(1e8)));
    let SceneBeam { beam: b, every, radius_pm } = BEAM_TARGET_BEAM;
    assert_eq!((b.kind, b.spectrum, b.count, every, radius_pm), (Kind::Neutron, beam::Spectrum::Thermal, 1, 15, 100.0));
    let meta = scene_meta_json(ID);
    assert!(meta.contains(r#""n_atoms":0,"#) && meta.contains(r#""type":"beam""#), "{meta}");
    assert!(meta.contains(r#""mode":"thermal""#) && meta.contains(r#""frames":15"#), "{meta}");
    assert!(meta.contains(r#""pos":[60,600,0],"dir":[1,0,0],"radius":100}"#), "{meta}");
    // A point source keeps its meta as it was (no radius key).
    assert!(scene_meta_json("neutron_activation").contains(r#""dir":[0,0,0]}"#));
}

#[test]
fn the_beam_crosses_the_empty_box() {
    let mut st = load(None);
    let mut born = 0;
    for f in 0..900u64 {
        let before = st.particles.stats.spawned;
        step_frame_inner(&mut st);
        assert_eq!(st.frame_count, f + 1, "the empty frame runs");
        let new = st.particles.stats.spawned - before;
        assert_eq!(new, u64::from(f % 15 == 0), "frame {f}: a neutron every 15 frames from frame 0");
        born += new;
        for n in neutrons(&st) {
            let r2 = (n[1] - 600.0).powi(2) + n[2] * n[2];
            assert!(r2 <= 1e4 + 1e-6, "frame {f}: a neutron {:.1} pm off the axis", r2.sqrt());
            assert_eq!([n[3], n[4], n[5]], [1.0, 0.0, 0.0], "along +x");
        }
        assert_eq!(state_hash(&st), EMPTY_HASH);
    }
    let live = neutrons(&st);
    let s = st.particles.stats;
    eprintln!("{ID}: 900 frames, {born} born, {} in flight, {} wraps, {} escaped, {} free decays",
              live.len(), s.wraps, s.escaped, st.decay_stats.free);
    assert_eq!(born, 60);
    // Through the right face and out after one box diagonal; none decays at factor 1.
    assert!(s.wraps > 0 && s.escaped > 0 && st.decay_stats.free == 0);
    assert!(live.len() >= 20 && live.iter().any(|n| n[6] > 1000.0), "a steady beam across the box");
    // A stopped beam emits no more; the neutrons in flight fly on and leave.
    assert!(beam::set_scene_beam(&mut st, false));
    let mut left = live.len();
    for _ in 0..600 {
        step_frame_inner(&mut st);
        let now = neutrons(&st).len();
        assert!(now <= left, "no neutron after the stop");
        left = now;
    }
    assert_eq!(st.particles.stats.spawned, 60);
    assert!(left < live.len() / 2, "{left} of {} still in flight 10 s after the stop", live.len());
    // No beam, or the layer off: an empty box does nothing, as before.
    let mut off = load(None);
    off.subatomic = false;
    step_frame_inner(&mut off);
    let mut none = Box::new(State::new());
    none.subatomic = true;
    step_frame_inner(&mut none);
    assert_eq!((off.frame_count, off.particles.stats.spawned, none.frame_count), (0, 0, 0));
}

#[test]
fn iodine_and_gold_on_the_axis_capture_and_decay() {
    for seed in [None, Some(1515)] {
        let mut st = load(seed);
        for _ in 0..600 { step_frame_inner(&mut st); } // the beam across the box
        let (i, au) = (put(&mut st, 53, [700.0, 600.0, 0.0]), put(&mut st, 79, [1300.0, 600.0, 0.0]));
        assert_eq!((zn(&st, i), zn(&st, au)), ((53, 74), (79, 118)), "¹²⁷I and ¹⁹⁷Au, natural");
        let t0 = st.frame_count;
        let mut at = [None; 2];
        while at.iter().any(Option::is_none) && st.frame_count < t0 + 600 {
            step_frame_inner(&mut st);
            for (k, (s, after)) in [(i, (53, 75)), (au, (79, 119))].into_iter().enumerate() {
                if at[k].is_none() && zn(&st, s) == after { at[k] = Some(st.frame_count - t0); }
            }
        }
        eprintln!("{ID} seed {seed:?}: ¹²⁸I after {:?} frames, ¹⁹⁸Au after {:?}", at[0], at[1]);
        assert!(at.iter().all(|f| f.is_some_and(|f| f <= 300)), "both captured within 5 s at 1×: {at:?}");
        // Each under its Auto_Clock (shortest first, as Auto does): a shown t½ of about 1 s.
        for (s, clock, ends) in [(i, AUTO_I128, &[(54, 74), (52, 76)][..]), (au, AUTO_AU198, &[(80, 118)][..])] {
            assert!(decay::set_scale(&mut st, clock));
            let t1 = st.frame_count;
            while !ends.contains(&zn(&st, s)) && st.frame_count < t1 + 1200 { step_frame_inner(&mut st); }
            eprintln!("  slot {s} → {:?} after {} frames at ×{clock:e}", zn(&st, s), st.frame_count - t1);
            assert!(ends.contains(&zn(&st, s)), "slot {s}: {:?} within 20 s (20 shown half-lives)", zn(&st, s));
        }
        for &s in &st.slots {
            let b = s * ATOM_STRIDE;
            assert!(st.atoms[b..b + 14].iter().all(|x| x.is_finite()), "slot {s} is finite");
        }
    }
}

/// The scene's numbers for the design note: the beam in flight at each
/// clock the page sets, the drain after a stop, and the capture times over
/// seeds.
#[test]
#[ignore]
fn diag_beam_target() {
    for clock in [1.0, AUTO_I128, AUTO_AU198] {
        let mut st = load(None);
        decay::set_scale(&mut st, clock);
        let (mut live, mut sum, mut far) = (0usize, 0.0, 0.0f64);
        for f in 0..1800 {
            step_frame_inner(&mut st);
            if f >= 900 {
                let n = neutrons(&st);
                live += n.len();
                sum += n.iter().map(|x| x[6]).sum::<f64>();
                far = n.iter().map(|x| x[6]).fold(far, f64::max);
            }
        }
        let born = st.particles.stats.spawned;
        eprintln!("×{clock:e}: {:.1} neutrons in flight, mean path {:.0} pm, longest {far:.0} pm; {born} born, {} free decays, {} escaped",
                  live as f64 / 900.0, sum / live.max(1) as f64, st.decay_stats.free, st.particles.stats.escaped);
    }
    for clock in [1.0, AUTO_I128] {
        let mut st = load(None);
        decay::set_scale(&mut st, clock);
        for _ in 0..900 { step_frame_inner(&mut st); }
        beam::set_scene_beam(&mut st, false);
        let (n0, mut last, mut past_mid) = (neutrons(&st).len(), 0, 0);
        let ids: Vec<u32> = (0..st.particles.n).map(|i| st.particles.id[i]).collect();
        let mut crossed = std::collections::BTreeSet::new();
        for f in 1..=7200 {
            step_frame_inner(&mut st);
            for i in 0..st.particles.n {
                let (id, x) = (st.particles.id[i], st.particles.pos[3 * i]);
                if ids.contains(&id) && x > 1000.0 && crossed.insert(id) { past_mid += 1; }
            }
            if !neutrons(&st).is_empty() { last = f; }
        }
        eprintln!("×{clock:e}, stopped after 900 frames: {n0} in flight, {past_mid} of them past x = 1000 pm after the stop, the last gone {last} frames after it");
    }
    let mut firsts = Vec::new();
    for seed in 1514..1534u64 {
        let mut st = load(Some(seed));
        for _ in 0..600 { step_frame_inner(&mut st); }
        let s = put(&mut st, 53, [1000.0, 600.0, 0.0]);
        let t0 = st.frame_count;
        while zn(&st, s) != (53, 75) && st.frame_count < t0 + 3600 { step_frame_inner(&mut st); }
        firsts.push(st.frame_count - t0);
    }
    firsts.sort();
    eprintln!("¹²⁷I on the axis at x = 1000 pm, 20 seeds: captured after {firsts:?} frames");
}
