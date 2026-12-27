//! The superheavy_chain scene (subatomic-expansion task 13.7; design
//! Component 25; Req 43.3–43.6, OD23):
//!
//! * The load: 12 neutral ²⁹⁴Og on the inert Unsupported_Fallback, the
//!   Subatomic_Layer on under every preset, Decay_Clock 1.44·10¹¹ and
//!   Range_Scale 10⁷; `decay::shortest` names the twelve ²⁹⁴Og.
//! * Over 1800 frames at both seed axes (313, 314) every Decay_Event is an
//!   α step ground state to ground state with the Full_Tier Q-value of its
//!   parent; each slot runs 118 → 116 → 114 → 112 in order; ²⁸⁶Fl's events
//!   carry `DF_RENORMALISED` (its fission dropped); no ²⁸²Cn decays and no α
//!   stops in the box. Each α leaves with the two-body share of Q within the
//!   parent's thermal and recoil motion (10⁻³); from a parent at rest the
//!   share holds to 10⁻⁹.
//! * Once only ²⁸²Cn is left nothing is a Decaying_Nuclide.
//! * The Nuclide_Page_Data's `NO_CHANNEL` bit is exactly the kernel's
//!   "radioactive with a half-life but not a Decaying_Nuclide" (the
//!   Inspector's note of Req 43.4).
//!
//! Run: `cargo test --release --features cli --test superheavy_chain`
use wasm_kernel::physics::atom_add::{place_z, NewAtomZ};
use wasm_kernel::physics::composition::M_E_U;
use wasm_kernel::physics::composition_api::U_C2_KJ_MOL;
use wasm_kernel::physics::decay::{self, *};
use wasm_kernel::physics::decay_modes::Mode;
use wasm_kernel::physics::nuclides::{self, find, full};
use wasm_kernel::physics::nuclides_full::FULL_KIND_ALPHA;
use wasm_kernel::physics::particles::Kind;
use wasm_kernel::physics::tracks::{births, BIRTH_STRIDE};
use wasm_kernel::physics::*;
use wasm_kernel::scenes::{load_scene_by_id, load_scene_by_id_seeded, scene_layer};

const ID: &str = "superheavy_chain";

fn load(seed: Option<u64>) -> Box<State> {
    let mut st = Box::new(State::new());
    st.set_config("baseline").unwrap();
    assert!(load_scene_by_id_seeded(&mut st, ID, seed), "{ID}");
    st
}

/// The Full_Tier Q-value (keV) of row `k`'s α item.
fn q_alpha(k: u16) -> f64 {
    let first = full::first_mode(k);
    let m = (first..first + full::n_modes(k) as u16).find(|&m| full::kind(m) == FULL_KIND_ALPHA).unwrap();
    full::q_kev(k, m).unwrap()
}

/// The α kinetic energy (keV) of Q from a parent at rest onto a daughter of
/// MD mass `m_d` (u): the relativistic α and Newtonian atom of
/// `decay_products` (T + p²/2M_d = Q, (pc)² = T² + 2T·m_αc²), in the stable
/// root T = 2Q / (B + √(B² + 2Q/M_dc²)), B = 1 + m_αc²/M_dc².
fn two_body_kev(q_kev: f64, m_d: f64) -> f64 {
    let (q, mc2) = (q_kev * KJ_PER_KEV, m_d * U_C2_KJ_MOL);
    let b = 1.0 + Kind::Alpha.rest_kj() / mc2;
    2.0 * q / (b + (b * b + 2.0 * q / mc2).sqrt()) / KJ_PER_KEV
}

/// The MD mass (u) of the α daughter of row `parent` that keeps `ne` electrons.
fn daughter_mass(parent: u16, ne: u8) -> f64 {
    let (z, n) = (full::z(parent) - 2, full::n(parent) as u16 - 2);
    nuclides::mass_u(find(z, n).unwrap()) + (ne as f64 - z as f64) * M_E_U
}

#[test]
fn the_scene_loads_twelve_oganesson_294_with_its_clock_and_range() {
    let k294 = find(118, 176).unwrap();
    for cfg in PRESETS {
        let mut st = Box::new(State::new());
        st.cfg = cfg;
        assert!(load_scene_by_id(&mut st, ID));
        assert!(st.subatomic, "under {}: the scene flag turns the layer on", cfg.name);
        assert_eq!((st.decay_scale, st.range_scale), (1.44e11, 1e7), "under {}", cfg.name);
    }
    let l = scene_layer(ID).unwrap();
    assert_eq!((l.decay_scale, l.range_scale, l.xs_scale), (1.44e11, Some(1e7), None));
    for seed in [None, Some(314)] {
        let st = load(seed);
        assert_eq!(st.slots.len(), 12);
        for &i in &st.slots {
            let c = &st.comp;
            assert_eq!((c.z[i], c.n[i], c.ne[i], c.nuclide[i], c.unsupported[i]), (118, 176, 118, k294, true), "slot {i}");
            assert!(composition::snapshot_flags(&st, i) & composition::SNAP_RADIOACTIVE != 0);
            assert_eq!(st.atoms[i * ATOM_STRIDE + 9], nuclides::mass_u(k294), "slot {i}: the ²⁹⁴Og atomic mass");
        }
        let s = decay::shortest(&st).unwrap();
        assert_eq!((s.row, s.count, s.t_half_s), (k294, 12, full::half_life_s(k294) as f64));
    }
    // ²⁸⁶Fl shows its 130 ms as 10 s at 1× (602 frames of 1.5 fs at 60 frames/s), ²⁹⁰Lv 0.69 s.
    let shown = |z, n| decay::half_life_s(find(z, n).unwrap()) / 1.44e11 / FRAME_S / 60.0;
    assert!((shown(114, 172) - 10.0).abs() < 0.05 && (shown(116, 174) - 0.694).abs() < 0.005);
}

#[test]
fn the_chain_follows_the_full_tier_and_stops_at_copernicium_282() {
    let cn = find(112, 170).unwrap();
    for seed in [None, Some(314)] {
        let mut st = load(seed);
        let mut rows: Vec<Vec<f64>> = Vec::new();
        let mut worst: f64 = 0.0;
        for _ in 0..1800 {
            step_frame_inner(&mut st);
            let ev: Vec<Vec<f64>> = decay::events(&st).chunks(DECAY_EVENT_STRIDE).map(|r| r.to_vec()).collect();
            let alphas: Vec<&[f64]> = births(&st).chunks(BIRTH_STRIDE).filter(|b| b[1] == Kind::Alpha as u8 as f64).collect();
            for r in &ev {
                let parent = r[DE_PARENT] as u16;
                let born = alphas.iter().find(|b| b[0] == r[DE_FIRST_PARTICLE]).expect("the α of the step");
                // The parent held all 118 electrons (an α leaves bare; the daughter sheds after the step).
                let rest = two_body_kev(r[DE_Q_KEV], daughter_mass(parent, 118));
                worst = worst.max((born[2] / rest - 1.0).abs());
            }
            rows.extend(ev);
        }
        assert!(worst < 1e-3, "seed {seed:?}: the α energy is the two-body share within the parent's motion ({worst:e})");
        for r in &rows {
            let parent = r[DE_PARENT] as u16;
            assert_eq!(Mode::from_code(r[DE_MODE] as u8), Some(Mode::Alpha));
            assert_eq!((r[DE_Z1], r[DE_N1]), (r[DE_Z0] - 2.0, r[DE_N0] - 2.0));
            assert_eq!(r[DE_Q_KEV], q_alpha(parent), "the Full_Tier Q_α of {}", full::z(parent));
            assert_eq!(r[DE_LEVEL_KEV], 0.0, "ground state to ground state");
            let f = r[DE_FLAGS] as u32;
            assert!(f & DF_ILLUSTRATIVE as u32 != 0 && f & DF_RECOIL_MEDIUM as u32 != 0);
            // Og and Lv list SF as `?` and Fl at 41 %: each step drops it (OD9).
            assert!(f & DF_RENORMALISED as u32 != 0, "Z {}: fission dropped", r[DE_Z0]);
            assert_ne!(r[DE_Z0], 112.0, "²⁸²Cn never decays");
        }
        // Each slot: 118 → 116 → 114 → 112, in frame order.
        let mut cns = 0;
        for &s in &st.slots {
            let zs: Vec<f64> = rows.iter().filter(|r| r[DE_SLOT] as usize == s).map(|r| r[DE_Z0]).collect();
            assert!((1..=3).contains(&zs.len()) && zs[..] == [118.0, 116.0, 114.0][..zs.len()], "slot {s}: {zs:?}");
            assert_eq!(st.comp.z[s] as usize, 118 - 2 * zs.len(), "slot {s}");
            if zs.len() == 3 { assert_eq!(st.comp.nuclide[s], cn); cns += 1; }
        }
        // ²⁸⁶Fl shows t½ 602 frames: about 11 of the 12 reach ²⁸²Cn by frame 1800.
        assert!(cns >= 6, "seed {seed:?}: {cns} ²⁸²Cn");
        eprintln!("seed {seed:?}: {} α steps, {cns} of 12 at ²⁸²Cn by frame 1800, α energy within {worst:.1e} of the rest share",
                  rows.len());
        assert!(st.slots.iter().all(|&i| st.comp.z[i] != 2), "no α stopped as He²⁺");
        // The rest of the chain at once; then only ²⁸²Cn, and nothing decays.
        assert!(decay::set_scale(&mut st, 1e40));
        for _ in 0..3 { step_frame_inner(&mut st); }
        assert!(st.slots.iter().all(|&i| st.comp.nuclide[i] == cn), "every slot ends as ²⁸²Cn");
        assert_eq!(decay::shortest(&st), None, "²⁸²Cn is not a Decaying_Nuclide");
        let n = st.decay_stats.steps;
        for _ in 0..10 { step_frame_inner(&mut st); }
        assert_eq!(st.decay_stats.steps, n, "no decay at ×10⁴⁰ once only ²⁸²Cn is left");
        for &i in &st.slots {
            let b = i * ATOM_STRIDE;
            assert!(st.atoms[b..b + 11].iter().all(|x| x.is_finite()), "slot {i} is finite");
        }
    }
}

#[test]
fn from_rest_each_alpha_takes_the_two_body_share_of_q() {
    let mut st = Box::new(State::new());
    st.subatomic = true;
    set_gamma(&mut st, 0.0);
    stopping::set_range_scale(&mut st, 1e7);
    let og = NewAtomZ { pos: [1000.0, 600.0, 0.0], vel: [0.0; 3], z: 118, n: 176, q: 0, t_eff: 298.0 };
    let s = place_z(&mut st, &og).unwrap();
    assert!(decay::set_scale(&mut st, 1e40), "each step at the next boundary");
    let mut seen = Vec::new();
    for _ in 0..3 {
        for d in 3..6 { st.atoms[s * ATOM_STRIDE + d] = 0.0; } // the parent at rest
        let (parent, ne) = (st.comp.nuclide[s], st.comp.ne[s]);
        step_frame_inner(&mut st);
        let r = decay::events(&st).to_vec();
        assert_eq!(r.len(), DECAY_EVENT_STRIDE, "one step a frame");
        let born = births(&st).chunks(BIRTH_STRIDE).find(|b| b[0] == r[DE_FIRST_PARTICLE]).unwrap().to_vec();
        let want = two_body_kev(r[DE_Q_KEV], daughter_mass(parent, ne));
        assert!((born[2] / want - 1.0).abs() < 1e-9, "Z {}: T_α {} keV, two-body {want} keV", r[DE_Z0], born[2]);
        seen.push((r[DE_Z0] as u8, (born[2] * 10.0).round() / 10.0));
    }
    // Q_α 11867.3, 10996.8 and 10355.1 keV (AME2020) give α lines near 11706, 10845 and 10210 keV.
    let lines: Vec<u8> = seen.iter().map(|x| x.0).collect();
    assert_eq!(lines, [118, 116, 114]);
    for ((_, t), want) in seen.iter().zip([11706.0, 10845.0, 10210.0]) { assert!((t - want).abs() < 2.0, "{t} keV"); }
    assert_eq!(st.comp.nuclide[s], find(112, 170).unwrap());
}

/// Task 13.7, Req 43.4: the Inspector reads which radioactive nuclides the
/// Decay_Engine cannot decay from the Nuclide_Page_Data's `NO_CHANNEL` bit
/// (`scripts/tables/subatomic/fullChannels.js`), so the bit must be the
/// kernel's own test: a half-life (λ > 0) and no modelled channel.
#[cfg(feature = "cli")]
#[test]
fn the_page_data_marks_exactly_the_radioactive_nuclides_that_cannot_decay() {
    let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../src/data/nuclidesFull.json");
    let doc: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap();
    let bit = doc["flags"]["NO_CHANNEL"].as_u64().expect("the NO_CHANNEL bit in the header") as u32;
    let rows = doc["rows"].as_array().unwrap();
    assert_eq!(rows.len(), nuclides_full::FULL_N_NUCLIDES);
    let mut marked = Vec::new();
    for (k, r) in rows.iter().enumerate() {
        let k = k as u16;
        let key = [r[0].as_u64().unwrap(), r[1].as_u64().unwrap(), r[2].as_u64().unwrap()];
        assert_eq!(key, [full::z(k) as u64, full::n(k) as u64, full::isomer(k) as u64], "row {k}");
        let page = r[3].as_u64().unwrap() as u32 & bit != 0;
        let kernel = decay::lambda(k) > 0.0 && !decay::is_decaying(k);
        assert_eq!(page, kernel, "{}-{}-{}: page {page}, kernel {kernel}", key[0], key[1], key[2]);
        if page { marked.push(k); }
    }
    assert_eq!(marked.len(), 63, "63 rows with a half-life have no modelled channel (task 13.5)");
    assert!(marked.contains(&find(112, 170).unwrap()) && !marked.contains(&find(118, 176).unwrap()));
}
