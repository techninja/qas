//! Subatomic-expansion task 3.27: charged particles slow and scatter in the
//! implicit chamber gas, stop, and publish their tracks and Photon_Rays
//! (design Component 5 "Continuous slowing-down", "Multiple scattering",
//! "Track vertices", "Photon rays", Component 19; Req 34.1, 34.2, 35.1, 13.3).
//! An α and an electron walk their CSDA range over the Range_Scale; the
//! scattering angle has Highland's width; a stopped positron annihilates
//! into two collinear 511 keV photons; every segment's loss is booked to the
//! medium; a stopped electron joins the nearest cation, but not the ion it
//! left; the vertex and ray buffers cap and count; and with the medium off
//! the walk is the one before the task (`tests/particles.rs`).
//!
//! Run with `cargo test --release --features cli --test stopping -- --nocapture`.
use wasm_kernel::physics::composition_api::Cause;
use wasm_kernel::physics::interact::{self as ix, IX_STRIDE};
use wasm_kernel::physics::ledger::{self, Col, LG_RAY_OVERFLOW, LG_TRACK_OVERFLOW};
use wasm_kernel::physics::particles::{self as pt, Kind, Spawn};
use wasm_kernel::physics::rng::{self, Stream};
use wasm_kernel::physics::stopping::{self, RANGE_SCALE_DEFAULT};
use wasm_kernel::physics::tracks::{self, *};
use wasm_kernel::physics::*;
use wasm_kernel::scenes::load_scene_by_id_seeded;

const KJ: f64 = decay::KJ_PER_KEV;
/// Dry-air density (g/cm³) and pm in cm.
const RHO: f64 = 1.2048e-3;
const CM: f64 = 1e-10;

/// An empty cube of side `l` pm with the layer on and the bath at 298 K.
fn bare(l: f64) -> Box<State> {
    let mut st = Box::new(State::new());
    st.subatomic = true;
    (st.width_pm, st.height_pm, st.depth_pm, st.bath_temp) = (l, l, l, 298.0);
    ix::rebuild_cells(&mut st);
    st
}
fn spawn(kind: Kind, pos: [f64; 3], dir: [f64; 3], ke_kev: f64) -> Spawn { Spawn { kind, pos, dir, ke_kev } }
fn dist(a: [f64; 3], b: [f64; 3]) -> f64 { ((a[0] - b[0]).powi(2) + (a[1] - b[1]).powi(2) + (a[2] - b[2]).powi(2)).sqrt() }
fn atom(st: &State, s: usize) -> [f64; 3] { let b = s * ATOM_STRIDE; [st.atoms[b], st.atoms[b + 1], st.atoms[b + 2]] }
fn vert_rows(st: &State) -> Vec<Vec<f64>> { tracks::verts(st).chunks_exact(TRACK_STRIDE).map(|r| r.to_vec()).collect() }
fn ray_rows(st: &State) -> Vec<Vec<f64>> { tracks::rays(st).chunks_exact(RAY_STRIDE).map(|r| r.to_vec()).collect() }

#[test]
fn an_alpha_and_an_electron_travel_their_csda_range_over_the_range_scale() {
    let rs = RANGE_SCALE_DEFAULT;
    // α of 5 MeV: ASTAR's CSDA range 4.368E-03 g/cm² becomes 500.07 pm. It
    // goes nearly straight and becomes a He²⁺ atom where it stops.
    let mut st = bare(3000.0);
    let start = [500.0, 1500.0, 0.0];
    pt::inject(&mut st, &spawn(Kind::Alpha, start, [1.0, 0.0, 0.0], 5000.0)).unwrap();
    pt::transport(&mut st);
    let csda = 4.368e-3 / RHO / rs / CM;
    assert!((csda - 500.07).abs() < 0.01, "{csda}");
    assert_eq!((st.particles.n, st.particles.stats.settled, st.n_atoms), (0, 1, 1));
    let d = dist(atom(&st, st.slots[0]), start);
    eprintln!("α 5 MeV: stopped {d:.3} pm from its start (CSDA/R_s {csda:.3} pm), {} segments", st.particles.stats.segments);
    assert!((d / csda - 1.0).abs() < 2e-3, "the α's range {d} vs {csda}");
    assert_eq!(st.particles.stats.segments, (csda / pt::SEGMENT_PM).ceil() as u64);
    let v = vert_rows(&st);
    let a = kind_bits(Kind::Alpha); // every vertex names its kind (task 3.28)
    assert_eq!((v[0][5] as u32, v.last().unwrap()[5] as u32), (TV_START | a, TV_END | a));
    assert!(v.iter().all(|r| (r[5] as u32) >> TV_KIND_SHIFT == Kind::Alpha as u32));
    assert!(v.windows(2).all(|w| w[1][4] < w[0][4]), "the energy falls along the track");
    // The Bragg region: the last fifth of the energy (below 1 MeV, ASTAR
    // range 6.698E-04 g/cm²) is spent in the last 15.3 % of the path.
    let fifth = v.iter().find(|r| r[4] < 1000.0).unwrap();
    assert!(dist([fifth[1], fifth[2], fifth[3]], start) > 0.84 * csda);
    // Electron of 100 keV: ESTAR's 1.623E-02 g/cm² becomes 1858 pm of path,
    // a wiggly one that ends much closer, and the medium takes it all.
    let mut st = bare(3000.0);
    pt::inject(&mut st, &spawn(Kind::Electron, start, [1.0, 0.0, 0.0], 100.0)).unwrap();
    pt::transport(&mut st);
    let path = 1.623e-2 / RHO / rs / CM;
    let segs = st.particles.stats.segments as f64;
    let end = vert_rows(&st).last().unwrap().clone();
    let r = dist([end[1], end[2], end[3]], start);
    eprintln!("e⁻ 100 keV: path {path:.2} pm in {segs} segments, ends {r:.1} pm from its start");
    assert!(path > 25.0 * (segs - 1.0) && path <= 25.0 * segs, "{path} pm in {segs} segments");
    assert!(r < 0.9 * path, "an electron's track wiggles: {r} of {path}");
    let e = TV_END | kind_bits(Kind::Electron);
    assert_eq!((st.particles.n, st.particles.stats.thermalised, end[5] as u32), (0, 1, e));
    assert!((st.ledger.col(Col::Medium) / (100.0 * KJ) - 1.0).abs() < 1e-12, "the medium took the 100 keV");
}

#[test]
fn electrons_and_positrons_deposit_near_water_and_argon_and_delta_electrons_track() {
    for (scene, z, kind) in [
        ("water_cluster", 8, Kind::Electron),
        ("argon_liquid", 18, Kind::Positron),
    ] {
        let mut st = Box::new(State::new());
        assert!(load_scene_by_id_seeded(&mut st, scene, None));
        st.subatomic = true;
        set_gamma(&mut st, 0.0);
        decay::set_scale(&mut st, 0.0);
        let slot = st
            .slots
            .iter()
            .copied()
            .find(|&s| st.comp.z[s] == z)
            .unwrap();
        let a = atom(&st, slot);
        let id = pt::inject(
            &mut st,
            &spawn(
                kind,
                [a[0] - 50.0, a[1] - 50.0, a[2]],
                [1.0, 0.0, 0.0],
                100.0,
            ),
        )
        .unwrap();
        let sum0 = ledger::sum_now(&st);
        tracks::begin_frame(&mut st);
        pt::transport(&mut st);
        let rows: Vec<&[f64]> = ix::events(&st)
            .chunks_exact(IX_STRIDE)
            .filter(|r| {
                r[ix::IX_TYPE] == ix::Ix::Ionization as u8 as f64 && r[ix::IX_PARTICLE] == id as f64
            })
            .collect();
        assert!(!rows.is_empty(), "{scene} {kind:?}: no nearby-atom deposit");
        assert!(composition_api::events(&st)
            .chunks_exact(composition_api::COMP_EVENT_STRIDE)
            .any(|r| r[composition_api::CE_CAUSE] == Cause::Deposition as u8 as f64));
        let delta = rows[0][ix::IX_SECONDARY] as u32;
        assert!(rows[0][ix::IX_DEPOSIT_KEV] > rows[0][ix::IX_BIND_KEV]);
        let dv: Vec<&[f64]> = tracks::verts(&st)
            .chunks_exact(TRACK_STRIDE)
            .filter(|r| r[0] == delta as f64)
            .collect();
        assert!(
            !dv.is_empty(),
            "{scene}: delta electron {delta} left no track"
        );
        assert_eq!((dv[0][5] as u32) & TV_START, TV_START);
        assert_eq!((dv[0][5] as u32) >> TV_KIND_SHIFT, Kind::Electron as u32);
        let sum1 = ledger::sum_now(&st);
        assert!(
            (sum1 - sum0).abs() < 1e-6,
            "{scene}: ledger {sum0:e} -> {sum1:e}"
        );
    }
}

#[test]
fn the_scattering_angle_has_highland_s_width() {
    let st = bare(2000.0);
    let rs = st.range_scale;
    // PDG 2024 eq. 34.15 by hand: a 1 MeV electron over 25 pm of the scaled air.
    let x = 25.0 * CM * RHO * rs / 36.62;
    let (t, e0) = (1.0f64, Kind::Electron.rest_kev() * 1e-3);
    let pc = (t * (t + 2.0 * e0)).sqrt();
    let beta = pc / (t + e0);
    let want = 13.6 / (beta * pc) * x.sqrt() * (1.0 + 0.038 * (x / (beta * beta)).ln());
    let th0 = stopping::highland_theta0(Kind::Electron, 1000.0, 25.0, rs);
    assert!((th0 / want - 1.0).abs() < 1e-12, "{th0} vs {want}");
    // The keyed deflections of 40 000 segments: projected rms θ₀, mean 0.
    let u = [0.0, 0.0, 1.0];
    let n = 40_000u32;
    let (mut sx, mut sy, mut mx, mut my) = (0.0, 0.0, 0.0, 0.0);
    for k in 0..n {
        let (u1, u2) = stopping::scatter_draws(&st, k / 100, (k % 100) as u64);
        assert_eq!((u1, u2), stopping::scatter_draws(&st, k / 100, (k % 100) as u64), "keyed");
        let v = stopping::deflect(u, th0, u1, u2);
        let (ax, ay) = (v[0].atan2(v[2]), v[1].atan2(v[2]));
        (sx, sy, mx, my) = (sx + ax * ax, sy + ay * ay, mx + ax, my + ay);
    }
    let (rx, ry) = ((sx / n as f64).sqrt(), (sy / n as f64).sqrt());
    eprintln!("1 MeV e⁻, 25 pm: θ₀ {th0:.5} rad; projected rms {rx:.5}, {ry:.5}; means {:.2e}, {:.2e}", mx / n as f64, my / n as f64);
    for r in [rx, ry] { assert!((r / th0 - 1.0).abs() < 0.02, "rms {r} vs θ₀ {th0}"); }
    for m in [mx, my] { assert!((m / n as f64).abs() < 4.0 * th0 / (n as f64).sqrt()); }
    // The draws are the Particle stream's (sub 1 + segment, k 8 and 9).
    assert_eq!(stopping::scatter_draws(&st, 5, 3).0, rng::uniform(st.rng_seed, Stream::Particle, st.frame_count, 4, 5, 8));
    // An α barely scatters; a slower electron scatters more.
    let th = |k, e| stopping::highland_theta0(k, e, 25.0, rs);
    assert!(th(Kind::Alpha, 5000.0) < 0.5 * th0 && th(Kind::Electron, 100.0) > 3.0 * th0);
    assert_eq!((th(Kind::Neutron, 1000.0), stopping::highland_theta0(Kind::Electron, 1000.0, 25.0, 0.0)), (0.0, 0.0));
}

#[test]
fn a_stopped_positron_annihilates_into_two_collinear_511_kev_photons() {
    let mut st = bare(2000.0);
    st.frame_count = 7;
    let id = pt::inject(&mut st, &spawn(Kind::Positron, [1000.0, 1000.0, 0.0], [0.0, 1.0, 0.0], 10.0)).unwrap();
    let sum0 = st.ledger.sum(0.0, 0.0, 0.0);
    pt::transport(&mut st);
    let me = Kind::Electron.rest_kev();
    let (v, r) = (vert_rows(&st), ray_rows(&st));
    let end = v.last().unwrap();
    assert_eq!(end[5] as u32, TV_END | TV_ANNIHILATION | kind_bits(Kind::Positron));
    assert_eq!(r.len(), 2);
    let d = rng::isotropic(st.rng_seed, Stream::Particle, 7, 0, id, 2);
    for (ray, sign) in r.iter().zip([1.0, -1.0]) {
        assert!(dist([ray[0], ray[1], ray[2]], [end[1], end[2], end[3]]) < 1e-9, "both photons start where the positron stopped");
        assert_eq!((ray[6], ray[7] as u32), (me * 1e3, PR_ESCAPED | PR_ANNIHILATION));
        let len = dist([ray[3], ray[4], ray[5]], [ray[0], ray[1], ray[2]]);
        for a in 0..3 { assert!(((ray[3 + a] - ray[a]) / len - sign * d[a]).abs() < 1e-12, "the keyed direction"); }
    }
    // Back to back: in the pair's rest frame (the positron thermalised, the
    // gas electron at rest) the two momenta cancel exactly.
    let dir = |ray: &Vec<f64>| { let l = dist([ray[3], ray[4], ray[5]], [ray[0], ray[1], ray[2]]); [0, 1, 2].map(|a| (ray[3 + a] - ray[a]) / l) };
    let (a, b) = (dir(&r[0]), dir(&r[1]));
    assert!((0..3).all(|k| (a[k] + b[k]).abs() < 1e-12), "collinear: {a:?} {b:?}");
    assert_eq!((st.particles.n, st.particles.stats.annihilated), (0, 1));
    // The ledger: 10 keV to the medium, 2 m_e c² escaped, the gas electron's
    // rest energy supplied from outside; the sum is unchanged.
    assert!((st.ledger.col(Col::Medium) / (10.0 * KJ) - 1.0).abs() < 1e-12);
    assert!((st.ledger.col(Col::Escaped) / (2.0 * me * KJ) - 1.0).abs() < 1e-12);
    let sum1 = st.ledger.sum(0.0, 0.0, 0.0);
    eprintln!("e⁺ 10 keV: two {me:.6} keV photons along ±{d:?}; ledger sum {sum0:e} → {sum1:e} kJ/mol");
    assert!((sum1 - sum0).abs() < 1e-6, "sum {sum0} → {sum1}");
}

#[test]
fn every_segment_s_loss_is_booked_to_the_medium() {
    // A 1 keV α at R_s = 10⁵ (a 446 pm range) walks three frames: after each
    // the particle's energy and the medium add up to its 1 keV, and the
    // vertices' energies fall.
    let mut st = bare(2000.0);
    stopping::set_range_scale(&mut st, 1e5);
    pt::inject(&mut st, &spawn(Kind::Alpha, [100.0, 1000.0, 0.0], [1.0, 0.0, 0.0], 1.0)).unwrap();
    let mut frames = 0;
    let mut kes = Vec::new();
    while st.particles.n > 0 {
        tracks::begin_frame(&mut st);
        pt::transport(&mut st);
        frames += 1;
        kes.extend(vert_rows(&st).iter().map(|r| r[4]));
        let (pk, med) = (st.ledger.col(Col::ParticleKe), st.ledger.col(Col::Medium));
        if st.particles.n > 0 {
            assert!(((pk + med) / KJ - 1.0).abs() < 1e-12, "frame {frames}: {pk} + {med}");
            assert!((st.particles.ke[0] * KJ - pk).abs() < 1e-12 * KJ);
        }
        assert!(frames < 20);
    }
    let b = st.slots[0] * ATOM_STRIDE;
    let atom_ke = 0.5 * st.atoms[b + 9] * (3..6).map(|d| st.atoms[b + d].powi(2)).sum::<f64>();
    let med = st.ledger.col(Col::Medium);
    eprintln!("α 1 keV at R_s 1e5: {frames} frames, {} vertices, medium {:.9} keV, atom {:.3e} keV", kes.len(), med / KJ, atom_ke / KJ);
    assert!(frames >= 2, "it walks more than one frame");
    assert!(kes.windows(2).all(|w| w[1] < w[0]));
    assert!(((med + atom_ke) / KJ - 1.0).abs() < 1e-12, "the medium and the atom hold the 1 keV");
}

#[test]
fn a_stopped_electron_joins_the_nearest_cation_but_not_the_ion_it_left() {
    // atom_builder (H, H, H, ²H, ³H, Na⁺, Cl⁻), γ 0, no decay.
    let mut st = Box::new(State::new());
    assert!(load_scene_by_id_seeded(&mut st, "atom_builder", None));
    set_gamma(&mut st, 0.0);
    decay::set_scale(&mut st, 0.0);
    step_frame_inner(&mut st);
    // A 1 eV electron 20 pm from the Na⁺ stops within its first segment
    // and the Na⁺ takes it (radiative recombination).
    let na = 5;
    let p = atom(&st, na);
    pt::inject(&mut st, &spawn(Kind::Electron, [p[0] + 20.0, p[1], p[2]], [1.0, 0.0, 0.0], 1e-3)).unwrap();
    step_frame_inner(&mut st);
    assert_eq!((st.comp.z[na], st.comp.ne[na]), (11, 11), "Na");
    let rows: Vec<Vec<f64>> = ix::events(&st).chunks_exact(IX_STRIDE).map(|r| r.to_vec()).collect();
    assert_eq!((rows.len(), rows[0][ix::IX_TYPE], rows[0][ix::IX_SLOT]), (1, 2.0, na as f64));
    assert!((rows[0][ix::IX_B_PM] - 20.0).abs() < 0.5, "b {}", rows[0][ix::IX_B_PM]);
    let e = kind_bits(Kind::Electron);
    assert_eq!(vert_rows(&st).last().unwrap()[5] as u32, TV_END | TV_CAPTURE | e);
    // A 5 MeV α through the lone H (slot 2) at 0.43 pm ionises it; the δ
    // electron stops at its birth point, and the H⁺ it left does not take it.
    let h = atom(&st, 2);
    pt::inject(&mut st, &spawn(Kind::Alpha, [h[0] - 100.0, h[1] + 0.43, h[2]], [1.0, 0.0, 0.0], 5000.0)).unwrap();
    let th0 = st.particles.stats.thermalised;
    step_frame_inner(&mut st);
    let rows: Vec<Vec<f64>> = ix::events(&st).chunks_exact(IX_STRIDE).map(|r| r.to_vec()).collect();
    assert_eq!((rows[0][ix::IX_TYPE], rows[0][ix::IX_SLOT]), (1.0, 2.0), "the ionisation");
    assert!(rows.iter().all(|r| !(r[ix::IX_TYPE] == 2.0 && r[ix::IX_SLOT] == 2.0)), "no capture by its own ion");
    assert_eq!(st.comp.ne[2], 0, "H⁺ stays ionised");
    assert!(st.particles.stats.thermalised > th0, "the δ electron joined the medium");
}

#[test]
fn the_vertex_and_ray_buffers_cap_and_count() {
    let mut st = bare(2000.0);
    for k in 0..300u32 {
        let a = k as f64 * 0.1;
        pt::inject(&mut st, &spawn(Kind::Photon, [1000.0, 1000.0, 0.0], [a.cos(), a.sin(), 0.3], 1.0)).unwrap();
    }
    for k in 0..200u32 {
        let a = k as f64 * 0.37;
        pt::inject(&mut st, &spawn(Kind::Electron, [1000.0, 1000.0, 0.0], [a.cos(), a.sin(), 0.1], 1000.0)).unwrap();
    }
    tracks::begin_frame(&mut st);
    pt::transport(&mut st);
    ledger::end_frame(&mut st);
    let s = st.tracks.stats;
    eprintln!("200 electrons of 1 MeV and 300 photons: {s:?}");
    assert_eq!((st.tracks.n_verts, st.tracks.n_rays, s.verts, s.rays), (MAX_TRACK_VERTS, MAX_PHOTON_RAYS, 1024, 256));
    assert_eq!(s.ray_overflow, 44);
    assert!(s.vert_overflow > 1000, "every electron walks its diagonal: {}", s.vert_overflow);
    let row = ledger::row(&st).unwrap();
    assert_eq!((row[LG_TRACK_OVERFLOW], row[LG_RAY_OVERFLOW]), (s.vert_overflow as f64, 44.0));
    // A frame starts empty; the counters are since the load.
    tracks::begin_frame(&mut st);
    assert!(tracks::verts(&st).is_empty() && tracks::rays(&st).is_empty());
    assert_eq!(st.tracks.stats, s);
}

#[test]
fn neutral_particles_leave_no_track_and_charged_ones_no_ray() {
    let mut st = bare(2000.0);
    for kind in [Kind::Neutron, Kind::Photon, Kind::Proton, Kind::Alpha] {
        pt::inject(&mut st, &spawn(kind, [1000.0, 1000.0, 0.0], [1.0, 0.0, 0.0], 2000.0)).unwrap();
    }
    pt::transport(&mut st);
    let ids: Vec<u32> = vert_rows(&st).iter().map(|r| r[0] as u32).collect();
    assert!(ids.iter().all(|&i| i == 2 || i == 3) && ids.contains(&2) && ids.contains(&3), "{ids:?}");
    assert_eq!(ray_rows(&st).len(), 1, "the photon's ray only");
}
