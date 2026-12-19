//! The neutron-activation scene `neutron_activation` (subatomic-expansion
//! task 3.33; design Components 12 and 18; Req 33.4, 33.5, 20.1, 20.3, 31.6).
//!
//! * It opts in to the Subatomic_Layer, loads with it on under every preset,
//!   and loads its designed atoms: `NA_I2` I₂ of ¹²⁷I, one bond each.
//! * It sets its own Decay_Clock (¹²⁸I shows t½ 300 frames, 5 s at 1×) and
//!   Cross_Section_Scale at load (`scenes::SCENE_LAYERS`), and its thermal
//!   neutron source is a scene input (`Ignition::Beam`), emitted with no
//!   Command from frame 0.
//! * Over 3600 frames (60 s at the worker's 60 frames/s) thermal neutrons
//!   are captured on ¹²⁷I with a γ cascade, ¹²⁸I appears, the recoil
//!   knocks it out of its I₂ (Szilard–Chalmers), and ¹²⁸I decays to ¹²⁸Xe
//!   by β⁻ at the scene clock; free neutrons decay in flight and, with the
//!   medium off, leave no H⁺ behind; the run stays finite and warm.
//! * `diag_neutron_activation` (ignored) is the sweep behind the scene's γ,
//!   k and source rate: `cargo test --release --features cli --test
//!   neutron_activation -- --ignored --nocapture`.
//!
//! Run: `cargo test --release --test neutron_activation`
use wasm_kernel::layout::Component;
use wasm_kernel::physics::beam::SceneBeam;
use wasm_kernel::physics::capture::{self as cx, *};
use wasm_kernel::physics::decay::{self, *};
use wasm_kernel::physics::decay_modes::Mode;
use wasm_kernel::physics::nuclides;
use wasm_kernel::physics::*;
use wasm_kernel::scenes::{self, find_scene, scene_layer, Geometry, Ignition, SceneDef, NA_GAMMA, NA_I2};
use wasm_kernel::scenes::{NEUTRON_ACTIVATION_BEAM as BEAM, SCENES};

const ID: &str = "neutron_activation";
/// ½ m v² (kJ/mol, m in u, v in pm/fs) of the bath's mean 3/2 kT at 298 K.
const KT32: f64 = 1.5 * 8.314462618e-3 * 298.0;

fn load(def: &SceneDef, seed: Option<u64>) -> Box<State> {
    let mut st = Box::new(State::new());
    st.set_config("baseline").unwrap();
    scenes::load_scene_def_seeded(&mut st, def, seed);
    st
}
fn pos(st: &State, s: usize) -> [f64; 3] { let b = s * ATOM_STRIDE; [st.atoms[b], st.atoms[b + 1], st.atoms[b + 2]] }
/// Minimum-image distance (pm) of slots `a` and `b` in the periodic box.
fn dist(st: &State, a: usize, b: usize) -> f64 {
    let (p, q) = (pos(st, a), pos(st, b));
    let ext = [st.width_pm, st.height_pm, st.depth_pm];
    (0..3).map(|k| { let d = q[k] - p[k]; let d = d - ext[k] * (d / ext[k]).round(); d * d }).sum::<f64>().sqrt()
}
/// The slots bonded to `s` now.
fn partners(st: &State, s: usize) -> Vec<usize> {
    (0..st.n_bonds).filter_map(|k| {
        let b = &st.bonds[k * BOND_STRIDE..(k + 1) * BOND_STRIDE];
        if b[6] < 0.5 { return None; }
        let (i, j) = (b[0] as usize, b[1] as usize);
        if i == s { Some(j) } else if j == s { Some(i) } else { None }
    }).collect()
}
/// The mean KE (kJ/mol) of all atoms, and of all but the `skip` hottest.
fn mean_ke(st: &State, skip: usize) -> f64 {
    let mut ke: Vec<f64> = st.slots.iter().map(|&s| {
        let b = s * ATOM_STRIDE;
        0.5 * st.atoms[b + 9] * (st.atoms[b + 3].powi(2) + st.atoms[b + 4].powi(2) + st.atoms[b + 5].powi(2))
    }).collect();
    ke.sort_by(|a, b| a.total_cmp(b));
    let n = ke.len().saturating_sub(skip).max(1);
    ke[..n.min(ke.len())].iter().sum::<f64>() / n as f64
}

/// What one run showed.
#[derive(Debug, Default)]
struct Run {
    emitted: u64,
    captured: usize,
    /// Captures on an iodine bonded at the capture, and how many of those
    /// left it unbonded from its partner and > 2 r₀ away within 200 frames.
    on_bonded: usize,
    broke: usize,
    first_capture: Option<u64>,
    free_decays: u64,
    beta_minus: usize,
    to_te: usize,
    first_xe: Option<u64>,
    born: u64,
    /// I₂ of two never-captured ¹²⁷I that are no longer bonded at the end.
    thermal_breaks: usize,
    ke_mean: f64,
    /// The mean KE without the two hottest atoms (the recoils), over the last two thirds.
    ke_rest: f64,
    ke_peak: f64,
    finite: bool,
    census: Vec<((u8, i16), usize)>,
}

/// Run `frames` frames of `def` at `seed`; `k` and the Range_Scale `rs` override the scene's.
fn run(def: &SceneDef, seed: Option<u64>, frames: u64, k: Option<f64>, rs: Option<f64>) -> Run {
    let mut st = load(def, seed);
    if let Some(k) = k { cx::set_scale(&mut st, k); }
    if let Some(r) = rs { wasm_kernel::physics::stopping::set_range_scale(&mut st, r); }
    let mut r = Run { finite: true, ..Run::default() };
    // (slot, partner, frame) of each capture on a bonded iodine, watched for 200 frames.
    let mut watch: Vec<(usize, usize, u64, bool)> = Vec::new();
    let pairs: Vec<(usize, usize)> = st.slots.iter().filter_map(|&s| partners(&st, s).first().filter(|&&p| p > s).map(|&p| (s, p))).collect();
    let mut hit = vec![false; MAX_ATOMS];
    let (mut ke_sum, mut rest_sum, mut ke_n) = (0.0, 0.0, 0);
    for f in 0..frames {
        let before: Vec<Vec<usize>> = (0..MAX_ATOMS).map(|s| if st.active[s] { partners(&st, s) } else { vec![] }).collect();
        step_frame_inner(&mut st);
        for row in cx::events(&st).chunks_exact(CX_STRIDE) {
            r.captured += 1;
            r.first_capture.get_or_insert(f);
            let s = row[CX_SLOT] as usize;
            hit[s] = true;
            if let Some(&p) = before[s].first() { r.on_bonded += 1; watch.push((s, p, f, false)); }
        }
        for row in decay::events(&st).chunks_exact(DECAY_EVENT_STRIDE) {
            if (row[DE_Z0], row[DE_N0]) != (53.0, 75.0) { continue; }
            match Mode::from_code(row[DE_MODE] as u8).unwrap() {
                Mode::BetaMinus => { r.beta_minus += 1; r.first_xe.get_or_insert(f); }
                _ => r.to_te += 1,
            }
        }
        for w in watch.iter_mut().filter(|w| !w.3 && f <= w.2 + 200) {
            if !partners(&st, w.0).contains(&w.1) && dist(&st, w.0, w.1) > 2.0 * 267.0 { w.3 = true; }
        }
        let ke = mean_ke(&st, 0) / KT32;
        if f >= frames / 3 { ke_sum += ke; rest_sum += mean_ke(&st, 2) / KT32; ke_n += 1; }
        r.ke_peak = r.ke_peak.max(ke);
        r.finite &= st.slots.iter().all(|&s| st.atoms[s * ATOM_STRIDE..s * ATOM_STRIDE + 11].iter().all(|x| x.is_finite()));
    }
    r.broke = watch.iter().filter(|w| w.3).count();
    r.thermal_breaks = pairs.iter().filter(|&&(a, b)| !hit[a] && !hit[b] && !partners(&st, a).contains(&b)).count();
    r.ke_mean = ke_sum / ke_n.max(1) as f64;
    r.ke_rest = rest_sum / ke_n.max(1) as f64;
    r.emitted = st.particles.stats.spawned;
    r.free_decays = st.decay_stats.free;
    r.born = st.particles.stats.settled;
    for &s in &st.slots {
        let key = (st.comp.z[s], st.comp.n[s]);
        match r.census.iter_mut().find(|(c, _)| *c == key) { Some(e) => e.1 += 1, None => r.census.push((key, 1)) }
    }
    r.census.sort();
    r
}

#[test]
fn the_scene_loads_its_iodine_its_clocks_and_its_neutron_source() {
    let def = find_scene(ID).unwrap();
    assert!(def.subatomic && matches!(def.ignition, Ignition::Beam(b) if b == BEAM));
    let l = scene_layer(ID).unwrap();
    for cfg in PRESETS {
        let mut st = State::new();
        st.cfg = cfg;
        scenes::load_scene_def(&mut st, def);
        assert!(st.subatomic, "{ID} under {}: the scene flag turns the layer on", cfg.name);
        assert_eq!((st.decay_scale, st.xs_scale, st.range_scale, st.scene_beam),
                   (l.decay_scale, l.xs_scale.unwrap(), 0.0, Some(BEAM)), "{}: the medium off", cfg.name);
    }
    // ¹²⁸I shows t½ 300 frames: 5 s at 1×; the free neutron 122 frames.
    let shown = |k: u16| core::f64::consts::LN_2 / -(-frame_probability(lambda(k), l.decay_scale)).ln_1p();
    let (i128, n) = (nuclides::find(53, 75).unwrap(), nuclides::find(0, 1).unwrap());
    assert!((shown(i128) - 300.0).abs() < 1.0 && (shown(n) - 122.1).abs() < 0.5, "{} {}", shown(i128), shown(n));
    let i127 = nuclides::find(53, 74).unwrap();
    for seed in [None, Some(326)] {
        let st = load(def, seed);
        assert_eq!(st.slots.len(), 2 * NA_I2);
        assert_eq!(st.n_bonds, NA_I2, "one I–I bond per molecule");
        for &s in &st.slots {
            assert_eq!((st.comp.z[s], st.comp.n[s], st.comp.ne[s], st.comp.nuclide[s], st.el_idx[s]), (53, 74, 53, i127, 15));
            let p = partners(&st, s);
            assert_eq!(p.len(), 1, "slot {s} is in an I₂");
            // Molecules apart: the Fill placed every one (no overlap fallback),
            // so no other iodine is within min_sep (150 pm).
            for &o in &st.slots {
                if o != s && o != p[0] { assert!(dist(&st, s, o) > 150.0, "slots {s} {o}: {:.0} pm", dist(&st, s, o)); }
            }
        }
    }
    // Every other scene keeps the tabulated cross sections, but beam_target
    // (task 15.14), which sets the same 10⁸ (tests/beam_target.rs).
    for d in SCENES.iter().filter(|d| ![ID, "beam_target"].contains(&d.id)) { assert_eq!(load(d, None).xs_scale, 1.0, "{}", d.id); }
}

#[test]
fn neutrons_activate_iodine_and_iodine_128_decays_to_xenon() {
    let def = find_scene(ID).unwrap();
    // The two Start_Hash_Manifest seed axes: the catalog seed and the next one.
    for seed in [None, Some(326)] {
        let r = run(def, seed, 3600, None, None);
        eprintln!("{ID} seed {seed:?}, 3600 frames: {r:?}");
        assert!(r.finite, "finite");
        assert!(r.first_capture.is_some_and(|f| f < 600), "a capture within 10 s");
        assert!(r.captured >= 6, "{} captures", r.captured);
        assert!(r.broke >= 1, "a recoil knocked a ¹²⁸I out of its I₂ ({} of {})", r.broke, r.on_bonded);
        assert!(r.beta_minus >= 3 && r.first_xe.is_some_and(|f| f < 1800), "¹²⁸I β⁻ → ¹²⁸Xe");
        assert!(r.census.iter().any(|&((z, n), _)| (z, n) == (54, 74)), "¹²⁸Xe in the box");
        // The medium is off: every free-neutron decay's proton leaves the box.
        assert!(r.free_decays > 0 && r.born == 0, "{} free decays, {} H⁺ born", r.free_decays, r.born);
        // Warm, not running away: the gas without the two recoiling atoms.
        assert!(r.ke_rest < 6.0, "KE {:.2}× the bath's without the two hottest", r.ke_rest);
    }
}

/// The sweep behind the scene's γ, Cross_Section_Scale and source rate.
#[test]
#[ignore]
fn diag_neutron_activation() {
    let def = find_scene(ID).unwrap();
    let leak = |n: usize, every: u64, gamma: f64| -> &'static SceneDef {
        let comps: &'static [Component] = Box::leak(Box::new([Component { smiles: "[127I][127I]", count: n, charges: &[], bond_de: &[151.0] }]));
        let Geometry::Fill { min_sep_pm, seed, .. } = def.geometry else { unreachable!() };
        Box::leak(Box::new(SceneDef {
            id: ID, bath_temp: 298.0, gamma, morse_scale: 1.0, width_pm: def.width_pm, height_pm: def.height_pm,
            depth_pm: def.depth_pm, pad_pm: def.pad_pm, k_iso: 0.0, subatomic: true,
            ignition: Ignition::Beam(SceneBeam { every, ..BEAM }),
            geometry: Geometry::Fill { components: comps, min_sep_pm, seed },
        }))
    };
    let l = scene_layer(ID).unwrap();
    eprintln!("scene: {NA_I2} I₂, γ {NA_GAMMA}, k {:e}, Range_Scale {:?}, every {}", l.xs_scale.unwrap(), l.range_scale, BEAM.every);
    let rs0 = wasm_kernel::physics::stopping::RANGE_SCALE_DEFAULT;
    // (I₂ count, frames between neutrons, γ, k, Range_Scale): the scene first.
    let configs = [
        (NA_I2, BEAM.every, NA_GAMMA, l.xs_scale.unwrap(), l.range_scale.unwrap_or(rs0)),
        (8, 45, 0.05, 1e8, 0.0), (8, 45, 0.02, 1e8, 0.0), (8, 45, 0.01, 1e8, 0.0), (8, 45, 0.005, 5e7, 0.0),
        (8, 45, 0.005, 1e8, rs0), (12, 90, 0.05, 1e8, rs0), (12, 90, 0.01, 1e8, rs0), (12, 90, 0.005, 1e8, rs0),
        (12, 60, 0.01, 1e8, 0.0), (12, 60, 0.005, 1e8, 0.0), (10, 45, 0.005, 1e8, 0.0), (12, 60, 0.002, 1e8, 0.0),
    ];
    // Layout seeds 313–333 (325 is the catalog's, the one the gallery card loads, for its early
    // first capture), each 3600 frames of the scene as it is.
    let (mut sum_bonded, mut sum_broke, mut sum_cap) = (0, 0, 0);
    for seed in 313..334 {
        let r = run(def, Some(seed), 3600, None, None);
        (sum_bonded, sum_broke, sum_cap) = (sum_bonded + r.on_bonded, sum_broke + r.broke, sum_cap + r.captured);
        eprintln!("seed {seed}: first capture {:?}, {} captured ({} on bonded I, {} broke), first Xe {:?}, β⁻ {}, Te {}; \
                   {} H⁺ born; KE {:.2}× ({:.2}× without the 2 hottest)", r.first_capture, r.captured, r.on_bonded,
                  r.broke, r.first_xe, r.beta_minus, r.to_te, r.born, r.ke_mean, r.ke_rest);
    }
    eprintln!("seeds 313–333: {sum_cap} captures, {sum_bonded} on a bonded iodine, {sum_broke} broke the bond");
    for (n, every, gamma, k, rs) in configs {
        let (mut cap, mut bonded, mut broke, mut bm, mut te, mut fd, mut born, mut em, mut th) = (0, 0, 0, 0, 0, 0, 0, 0, 0);
        let (mut ke, mut rest, mut peak, mut fin, mut first) = (0.0f64, 0.0f64, 0.0f64, true, Vec::new());
        for seed in [Some(313), Some(312), Some(1), Some(2)] {
            let r = run(leak(n, every, gamma), seed, 3600, Some(k), Some(rs));
            cap += r.captured; bonded += r.on_bonded; broke += r.broke; bm += r.beta_minus; te += r.to_te;
            fd += r.free_decays; born += r.born; em += r.emitted; th += r.thermal_breaks;
            ke += r.ke_mean / 4.0; rest += r.ke_rest / 4.0; peak = peak.max(r.ke_peak); fin &= r.finite;
            first.push(r.first_capture.map_or(-1, |f| f as i64));
        }
        eprintln!("I₂ {n:2} every {every:3} γ {gamma:6} k {k:e} Range_Scale {rs:e}: 4 seeds × 3600 frames: {em} particles, \
                   {cap} captured ({bonded} on bonded I, {broke} broke the bond; first at {first:?}), {fd} free n decays, \
                   {born} H⁺ born, ¹²⁸I → Xe {bm}, → Te {te}; {th} uncaptured I₂ broke; KE {ke:.2}× bath, {rest:.2}× \
                   without the 2 hottest (peak {peak:.1}); finite {fin}");
    }
}
