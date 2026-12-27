// QAS physics — the track vertices and Photon_Rays of one frame
// (subatomic-expansion task 3.27; design Component 5 "Track vertices",
// "Photon rays", Component 19, D19; Req 34.1, 35.1).
//
// Track vertices (Req 34.1). The transport (`particles::advance`) records
// the path of every charged Radiation_Particle (electron, positron, α,
// proton) as `[id, x, y, z, ke_kev, flags]` (`TRACK_STRIDE` 6, box
// coordinates in pm, the kinetic energy at the vertex): its birth point
// (`TV_START`) on its first walk; a segment end when `TRACK_EVERY` segments
// have passed since the last vertex, or the energy has fallen below
// `TRACK_KE_FRAC` of the last vertex's, or the direction has turned by more
// than acos(`TRACK_COS_TURN`) since it (the decimation, `Walk::segment`);
// each periodic-face crossing as a pair, the crossing point on the face it
// leaves and the same point on the face it enters (`TV_BREAK`: do not join
// it to the previous vertex); and the walk's last point, with `TV_END` when
// the particle is gone or stopped (with `TV_ANNIHILATION` for a positron
// that annihilated, `TV_CAPTURE` for a capture). Every vertex carries the
// particle's kind code in the flags' second byte (`TV_KIND_SHIFT`, task
// 3.28), so the Track_Renderer draws a track born and ended within one
// frame, which the particle block never lists, by its kind. A particle still flying at
// the frame's end leaves its last point without `TV_END`, and the next
// frame's vertices of the same id continue from it, so the Track_Renderer
// joins a track across frames by id. An MeV particle walks its whole
// (Range_Scale-shortened) track in its birth frame, so its vertices usually
// arrive in one Snapshot: an α stopping in 500 pm leaves about 12 vertices
// (more near its end, where the energy falls fastest), an electron
// escaping at one box diagonal about 30. Neutral particles leave none
// (Req 34.8, 34.12).
//
// Photon_Rays (Req 35.1). Every photon walk, which a photon finishes in its
// birth frame, records `[x0, y0, z0, x1, y1, z1, e_ev, flags]`
// (`RAY_STRIDE` 8): its emission point, where it left the box (or, from
// Phase C, was absorbed or scattered), its energy in eV, and `PR_*` flags
// for the end and `PR_ANNIHILATION` for a photon of a positron
// annihilation (`particles::TAG_ANNIHILATION`).
//
// Particle_Births (subatomic task 13.1; design Component 26, D24; Req 44.3,
// 44.5). `particles::spawn` records every accepted Radiation_Particle once,
// after it is appended: `[id, kind, ke_kev, x, y, z]` (`BIRTH_STRIDE` 6, the
// kind code, the kinetic energy at birth and the wrapped birth point in box
// coordinates), so a neutron's or photon's energy reaches the page although
// it leaves no vertex. The record of a frame holds the births since the
// previous frame ended: the spawns of the frame itself and those made
// between two frames (`inject`, the CLI `--particle` and `--beam`, the
// worker's `particle` and `emitNucleon`), which the next frame reports.
// `end_frame` seals the record at the end of the Subatomic_Layer's
// boundary, and the next birth or boundary, whichever comes first, starts a
// new one (`open_births`), so a between-frames spawn is neither lost nor
// reported twice. At most `MAX_BIRTHS` = 1024 a frame; more are dropped and
// counted (`TrackStats::birth_overflow`). One bounds test and six writes per
// spawn, and the births draw nothing and change no atom.
//
// Photolysis_Record (subatomic task 15.8; design Component 29, D28, OD33;
// Req 56.1, 56.2). `bonds::kick_pair`, the one photon-kick path, records
// every pair it kicks: `[i, j, e_kj, source, frame]` (`PHOTOLYSIS_STRIDE`
// 5): the two kernel slots in kick order (the kick is along i → j), the
// photon energy in kJ/mol as kicked (eV = e_kj / `qeq::KJ_PER_EV`), the
// source (`PH_PHOTOLYSIS` from `inject_photolysis`: ozone, knallgas_3d_ign,
// h2_cl2; `PH_PHOTON` from `inject_energy` mode 0: the photon-mode Spark of
// knallgas, knallgas_3d, h2_f2 and `wasm_inject_energy`) and the frame count
// at the kick, the firing frame. A kick is chemistry, so the record is kept
// whether the Subatomic_Layer is on or off: `step_frame_inner` opens it at
// the start of every frame (`begin_photolysis`) and seals it at the end
// (`end_photolysis`), and the births' rule applies: a sealed record restarts
// at the next kick or frame start, whichever comes first. Every kick happens
// between two frames (the ignition, a Spark, an `inject` command), so the
// record read after a step holds the kicks made since the previous frame
// ended, and a switch-off (`clear`) keeps it. At most `MAX_PHOTOLYSIS` a
// frame, one per reported bond; more are dropped and counted
// (`PhotolysisStats`, outside `TrackStats`, so the layer-off checks of
// `TrackStats` still hold). Five writes per kicked pair; nothing is drawn.
//
// Caps. At most `MAX_TRACK_VERTS` = 1024 vertices and `MAX_PHOTON_RAYS` =
// 256 rays per frame, preallocated; more are dropped and counted since the
// load (`TrackStats::vert_overflow`, `ray_overflow`; the ledger row's
// `track_overflow` and `ray_overflow`). A frame's vertices make at most
// 1023 segments of the Track_Renderer's 16 384-segment ring (task 3.28).
// The buffers are cleared at each frame boundary (`begin_frame`, the births
// once sealed) and by a switch-off (`clear`, from `particles::clear`). They
// are not in `state_hash`; the parity legs compare them bit for bit.
// Nothing here allocates.
use super::particles::{Bounds, Kind};
use super::types::{State, MAX_BONDS};

/// Track vertices kept per frame.
pub const MAX_TRACK_VERTS: usize = 1024;
/// f64 per vertex: `[id, x, y, z, ke_kev, flags]`.
pub const TRACK_STRIDE: usize = 6;
/// Photon_Rays kept per frame.
pub const MAX_PHOTON_RAYS: usize = 256;
/// f64 per ray: `[x0, y0, z0, x1, y1, z1, e_ev, flags]`.
pub const RAY_STRIDE: usize = 8;
/// Particle_Births kept per frame (task 13.1).
pub const MAX_BIRTHS: usize = 1024;
/// f64 per Particle_Birth: `[id, kind, ke_kev, x, y, z]`.
pub const BIRTH_STRIDE: usize = 6;
/// Photolysis_Record hits kept per frame (task 15.8): one per reported bond.
pub const MAX_PHOTOLYSIS: usize = MAX_BONDS;
/// f64 per photolysis hit: `[i, j, e_kj, source, frame]`.
pub const PHOTOLYSIS_STRIDE: usize = 5;
/// Photolysis hit sources: a count-limited photolysis (`inject_photolysis`);
/// a photon-mode ignition (`inject_energy` mode 0).
pub const PH_PHOTOLYSIS: u8 = 1;
pub const PH_PHOTON: u8 = 2;
/// The source's name on the `qas_sim --photolysis` PH lines.
pub fn photolysis_source_name(code: u8) -> &'static str {
    match code { PH_PHOTOLYSIS => "photolysis", PH_PHOTON => "photon", _ => "?" }
}
/// Vertex flags: the birth point; the last point of a particle gone or
/// stopped; a vertex not joined to the one before (a periodic face); a
/// positron's annihilation; an electron's or a proton's capture.
pub const TV_START: u32 = 1;
pub const TV_END: u32 = 2;
pub const TV_BREAK: u32 = 4;
pub const TV_ANNIHILATION: u32 = 8;
pub const TV_CAPTURE: u32 = 16;
/// The vertex's particle kind (`Kind` code: 1 e⁻, 2 e⁺, 3 α, 5 p) sits in
/// the flags above the event bits, `(flags >> TV_KIND_SHIFT) & 0xff` (task 3.28).
pub const TV_KIND_SHIFT: u32 = 8;
/// The flag bits that name a vertex's particle kind.
pub fn kind_bits(kind: Kind) -> u32 { (kind as u32) << TV_KIND_SHIFT }
/// Ray flags: the photon left the box; was absorbed; was scattered (Phase
/// C); is one of an annihilation's two 511 keV photons.
pub const PR_ESCAPED: u32 = 1;
pub const PR_ABSORBED: u32 = 2;
pub const PR_SCATTERED: u32 = 4;
pub const PR_ANNIHILATION: u32 = 8;
/// The decimation (see the module comment).
pub const TRACK_EVERY: u32 = 4;
pub const TRACK_KE_FRAC: f64 = 0.8;
pub const TRACK_COS_TURN: f64 = 0.98;

/// Counters since the load (`births`, `birth_overflow`: task 13.1).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct TrackStats {
    pub verts: u64,
    pub rays: u64,
    pub vert_overflow: u64,
    pub ray_overflow: u64,
    pub births: u64,
    pub birth_overflow: u64,
}

/// The Photolysis_Record's counters since the load (task 15.8): the hits
/// recorded and those dropped at `MAX_PHOTOLYSIS`.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct PhotolysisStats {
    pub hits: u64,
    pub overflow: u64,
}

/// This frame's vertices, rays and Particle_Births (`State::tracks`), and
/// the Photolysis_Record (task 15.8), preallocated.
#[derive(Clone, Debug, PartialEq)]
pub struct Tracks {
    pub verts: Vec<f64>,
    pub n_verts: usize,
    pub rays: Vec<f64>,
    pub n_rays: usize,
    pub births: Vec<f64>,
    pub n_births: usize,
    /// The births belong to a frame that has ended (`end_frame`): the next
    /// birth or frame boundary starts a new record.
    pub births_sealed: bool,
    pub stats: TrackStats,
    /// The pairs `bonds::kick_pair` kicked since the last frame ended
    /// (`PHOTOLYSIS_STRIDE` f64 each), kept with the layer on or off.
    pub photolysis: Vec<f64>,
    pub n_photolysis: usize,
    /// The hits belong to a frame that has ended (`end_photolysis`).
    pub photolysis_sealed: bool,
    pub photolysis_stats: PhotolysisStats,
}

impl Default for Tracks {
    fn default() -> Self { Self::new() }
}

impl Tracks {
    pub fn new() -> Self {
        Tracks { verts: vec![0.0; MAX_TRACK_VERTS * TRACK_STRIDE], n_verts: 0, rays: vec![0.0; MAX_PHOTON_RAYS * RAY_STRIDE],
                 n_rays: 0, births: vec![0.0; MAX_BIRTHS * BIRTH_STRIDE], n_births: 0, births_sealed: false,
                 stats: TrackStats::default(), photolysis: vec![0.0; MAX_PHOTOLYSIS * PHOTOLYSIS_STRIDE],
                 n_photolysis: 0, photolysis_sealed: false, photolysis_stats: PhotolysisStats::default() }
    }
}

/// The start of the Subatomic_Layer's frame boundary: the vertices and rays
/// restart, and the births once the last frame's are sealed.
pub fn begin_frame(st: &mut State) {
    (st.tracks.n_verts, st.tracks.n_rays) = (0, 0);
    open_births(&mut st.tracks);
}

/// The end of the Subatomic_Layer's frame boundary: this frame's births are
/// complete (task 13.1).
pub fn end_frame(st: &mut State) { st.tracks.births_sealed = true; }

/// A switch-off: every Subatomic_Layer buffer empties (`particles::clear`).
/// The Photolysis_Record is the chemistry's and is kept (task 15.8).
pub fn clear(st: &mut State) {
    let t = &mut st.tracks;
    (t.n_verts, t.n_rays, t.n_births, t.births_sealed) = (0, 0, 0, false);
}

/// Start a new births record when the last one is sealed.
fn open_births(t: &mut Tracks) {
    if t.births_sealed { (t.n_births, t.births_sealed) = (0, false); }
}

/// This frame's Particle_Births, `BIRTH_STRIDE` f64 each (`get_particle_births`).
pub fn births(st: &State) -> &[f64] { &st.tracks.births[..st.tracks.n_births * BIRTH_STRIDE] }

/// Record the birth of particle `id` of `kind` with `ke_kev` at `p` (box
/// coordinates), or count it dropped (`particles::spawn`, task 13.1).
pub fn birth(st: &mut State, id: u32, kind: Kind, ke_kev: f64, p: [f64; 3]) {
    let t = &mut st.tracks;
    open_births(t);
    if t.n_births >= MAX_BIRTHS { t.stats.birth_overflow += 1; return; }
    let o = t.n_births * BIRTH_STRIDE;
    t.births[o..o + BIRTH_STRIDE].copy_from_slice(&[id as f64, kind as u8 as f64, ke_kev, p[0], p[1], p[2]]);
    t.n_births += 1;
    t.stats.births += 1;
}

/// The start of every frame, the layer on or off (`step_frame_inner`): a
/// sealed Photolysis_Record restarts (task 15.8).
pub fn begin_photolysis(st: &mut State) { open_photolysis(&mut st.tracks); }

/// The end of every frame: this frame's photolysis hits are complete.
pub fn end_photolysis(st: &mut State) { st.tracks.photolysis_sealed = true; }

/// Start a new Photolysis_Record when the last one is sealed.
fn open_photolysis(t: &mut Tracks) {
    if t.photolysis_sealed { (t.n_photolysis, t.photolysis_sealed) = (0, false); }
}

/// This frame's photolysis hits, `PHOTOLYSIS_STRIDE` f64 each (`get_photolysis_hits`).
pub fn photolysis(st: &State) -> &[f64] { &st.tracks.photolysis[..st.tracks.n_photolysis * PHOTOLYSIS_STRIDE] }

/// Record the photon kick of the pair (`i`, `j`) with `e_kj` kJ/mol from
/// `source` at the current frame count, or count it dropped
/// (`bonds::kick_pair`, task 15.8).
pub fn photolysis_hit(st: &mut State, i: usize, j: usize, e_kj: f64, source: u8) {
    let frame = st.frame_count as f64;
    let t = &mut st.tracks;
    open_photolysis(t);
    if t.n_photolysis >= MAX_PHOTOLYSIS { t.photolysis_stats.overflow += 1; return; }
    let o = t.n_photolysis * PHOTOLYSIS_STRIDE;
    t.photolysis[o..o + PHOTOLYSIS_STRIDE].copy_from_slice(&[i as f64, j as f64, e_kj, source as f64, frame]);
    t.n_photolysis += 1;
    t.photolysis_stats.hits += 1;
}

/// This frame's vertices, `TRACK_STRIDE` f64 each (`get_track_verts`).
pub fn verts(st: &State) -> &[f64] { &st.tracks.verts[..st.tracks.n_verts * TRACK_STRIDE] }

/// This frame's Photon_Rays, `RAY_STRIDE` f64 each (`get_photon_rays`).
pub fn rays(st: &State) -> &[f64] { &st.tracks.rays[..st.tracks.n_rays * RAY_STRIDE] }

/// Append a vertex, or count it dropped.
pub fn vertex(st: &mut State, id: u32, p: [f64; 3], ke_kev: f64, flags: u32) {
    let t = &mut st.tracks;
    if t.n_verts >= MAX_TRACK_VERTS { t.stats.vert_overflow += 1; return; }
    let o = t.n_verts * TRACK_STRIDE;
    t.verts[o..o + TRACK_STRIDE].copy_from_slice(&[id as f64, p[0], p[1], p[2], ke_kev, flags as f64]);
    t.n_verts += 1;
    t.stats.verts += 1;
}

/// Append a Photon_Ray, or count it dropped.
pub fn ray(st: &mut State, p0: [f64; 3], p1: [f64; 3], e_ev: f64, flags: u32) {
    let t = &mut st.tracks;
    if t.n_rays >= MAX_PHOTON_RAYS { t.stats.ray_overflow += 1; return; }
    let o = t.n_rays * RAY_STRIDE;
    t.rays[o..o + RAY_STRIDE].copy_from_slice(&[p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], e_ev, flags as f64]);
    t.n_rays += 1;
    t.stats.rays += 1;
}

/// The decimation state of one charged particle's walk.
#[derive(Clone, Copy, Debug)]
pub struct Walk { id: u32, kind: u32, since: u32, ke: f64, dir: [f64; 3] }

impl Walk {
    /// A walk of particle `id` of `kind` starting with `ke_kev` along `dir`.
    pub fn new(id: u32, kind: Kind, ke_kev: f64, dir: [f64; 3]) -> Walk {
        Walk { id, kind: kind_bits(kind), since: 0, ke: ke_kev, dir }
    }
    /// Record a vertex now and restart the decimation from it.
    pub fn mark(&mut self, st: &mut State, p: [f64; 3], ke_kev: f64, dir: [f64; 3], flags: u32) {
        vertex(st, self.id, p, ke_kev, flags | self.kind);
        (self.since, self.ke, self.dir) = (0, ke_kev, dir);
    }
    /// After a segment end at `p` (box coordinates) with `ke_kev` along `dir`:
    /// a vertex when the decimation says so (see the module comment).
    pub fn segment(&mut self, st: &mut State, p: [f64; 3], ke_kev: f64, dir: [f64; 3]) {
        self.since += 1;
        let turn = dir[0] * self.dir[0] + dir[1] * self.dir[1] + dir[2] * self.dir[2];
        if self.since >= TRACK_EVERY || ke_kev < TRACK_KE_FRAC * self.ke || turn < TRACK_COS_TURN {
            self.mark(st, p, ke_kev, dir, 0);
        }
    }
    /// The crossing of periodic axis `a` from image `m0` to `m1` on the line
    /// through `anchor` (unwrapped coordinates) along `u`: the point on the
    /// face it leaves, then the same point on the face it enters
    /// (`TV_BREAK`); the other axes take the crossing point's own image.
    #[allow(clippy::too_many_arguments)]
    pub fn wrap(&mut self, st: &mut State, b: &Bounds, anchor: [f64; 3], u: [f64; 3], a: usize, m0: f64, m1: f64,
                ke_kev: f64) {
        let face = b.lo[a] + b.ext[a] * m0.max(m1);
        let t = if u[a] != 0.0 { (face - anchor[a]) / u[a] } else { 0.0 };
        let c = [0, 1, 2].map(|k| anchor[k] + u[k] * t);
        let image = |k: usize| if b.periodic[k] { ((c[k] - b.lo[k]) / b.ext[k]).floor() } else { 0.0 };
        let at = |m: f64| [0, 1, 2].map(|k| c[k] - b.ext[k] * if k == a { m } else { image(k) });
        vertex(st, self.id, at(m0), ke_kev, self.kind);
        self.mark(st, at(m1), ke_kev, u, TV_BREAK);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_buffers_cap_and_count() {
        let mut st = State::new();
        for k in 0..MAX_TRACK_VERTS + 5 { vertex(&mut st, k as u32, [1.0, 2.0, 3.0], 4.0, TV_START); }
        for _ in 0..MAX_PHOTON_RAYS + 3 { ray(&mut st, [0.0; 3], [1.0; 3], 511e3, PR_ESCAPED); }
        for k in 0..MAX_BIRTHS + 2 { birth(&mut st, k as u32, Kind::Neutron, 2.53e-5, [1.0, 2.0, -3.0]); }
        assert_eq!((st.tracks.n_verts, st.tracks.n_rays), (MAX_TRACK_VERTS, MAX_PHOTON_RAYS));
        assert_eq!(st.tracks.stats, TrackStats { verts: 1024, rays: 256, vert_overflow: 5, ray_overflow: 3, births: 1024,
                                                 birth_overflow: 2 });
        assert_eq!(&verts(&st)[6..12], &[1.0, 1.0, 2.0, 3.0, 4.0, 1.0]);
        assert_eq!(&births(&st)[6..12], &[1.0, 4.0, 2.53e-5, 1.0, 2.0, -3.0]);
        begin_frame(&mut st);
        assert!(verts(&st).is_empty() && rays(&st).is_empty());
        assert_eq!(births(&st).len(), MAX_BIRTHS * BIRTH_STRIDE, "an unsealed record is kept");
        clear(&mut st);
        assert!(births(&st).is_empty() && !st.tracks.births_sealed);
    }

    /// Task 13.1: the births between two frames join the next frame's
    /// record; a sealed record is read until the next birth or boundary.
    #[test]
    fn births_between_frames_join_the_next_frame() {
        let mut st = State::new();
        birth(&mut st, 0, Kind::Alpha, 5000.0, [0.0; 3]);
        begin_frame(&mut st);
        birth(&mut st, 1, Kind::Electron, 2.7, [1.0; 3]);
        end_frame(&mut st);
        assert_eq!(births(&st).chunks_exact(BIRTH_STRIDE).map(|b| b[0]).collect::<Vec<_>>(), [0.0, 1.0]);
        begin_frame(&mut st);
        assert!(births(&st).is_empty(), "the next frame starts empty");
        end_frame(&mut st);
        birth(&mut st, 2, Kind::Photon, 511.0, [2.0; 3]);
        begin_frame(&mut st);
        end_frame(&mut st);
        assert_eq!(births(&st), &[2.0, 0.0, 511.0, 2.0, 2.0, 2.0]);
        assert_eq!((st.tracks.stats.births, st.tracks.stats.birth_overflow), (3, 0));
    }

    /// Task 15.8: a kick between two frames joins the next frame's
    /// Photolysis_Record, a sealed record is read until the next kick or
    /// frame start, a switch-off keeps it, and the cap counts the rest.
    #[test]
    fn photolysis_hits_between_frames_join_the_next_frame() {
        let mut st = State::new();
        st.frame_count = 10;
        photolysis_hit(&mut st, 4, 9, 984.0, PH_PHOTOLYSIS);
        clear(&mut st);
        begin_photolysis(&mut st);
        end_photolysis(&mut st);
        assert_eq!(photolysis(&st), &[4.0, 9.0, 984.0, 1.0, 10.0], "kept across the boundary and a switch-off");
        begin_photolysis(&mut st);
        assert!(photolysis(&st).is_empty(), "the next frame starts empty");
        end_photolysis(&mut st);
        st.frame_count = 12;
        photolysis_hit(&mut st, 1, 2, 600.0, PH_PHOTON);
        photolysis_hit(&mut st, 3, 5, 600.0, PH_PHOTON);
        assert_eq!(photolysis(&st)[5..], [3.0, 5.0, 600.0, 2.0, 12.0], "two kicks, one record, in kick order");
        for k in 0..MAX_PHOTOLYSIS { photolysis_hit(&mut st, k, k + 1, 1.0, PH_PHOTON); }
        assert_eq!(st.tracks.n_photolysis, MAX_PHOTOLYSIS);
        assert_eq!(st.tracks.photolysis_stats, PhotolysisStats { hits: 1025, overflow: 2 });
        assert_eq!((st.tracks.stats, photolysis_source_name(1), photolysis_source_name(2)),
                   (TrackStats::default(), "photolysis", "photon"), "outside the layer's counters");
    }

    #[test]
    fn a_wrap_leaves_on_one_face_and_enters_on_the_other() {
        let mut st = State::new();
        (st.width_pm, st.height_pm, st.depth_pm) = (2000.0, 1200.0, 400.0);
        let b = Bounds::of(&st);
        let mut w = Walk::new(7, Kind::Alpha, 10.0, [1.0, 0.0, 0.0]);
        w.wrap(&mut st, &b, [1990.0, 600.0, 0.0], [0.6, 0.8, 0.0], 0, 0.0, 1.0, 10.0);
        let v = verts(&st);
        let (t, y): (f64, f64) = (10.0 / 0.6, 600.0 + 0.8 * (10.0 / 0.6));
        let x = 1990.0 + 0.6 * t;
        assert!((x - 2000.0).abs() < 1e-9);
        // Both vertices name the α (kind 3) in the flags' second byte (task 3.28).
        assert_eq!(kind_bits(Kind::Alpha), 768);
        assert_eq!(&v[..6], &[7.0, x, y, 0.0, 10.0, 768.0]);
        assert_eq!(&v[6..12], &[7.0, x - 2000.0, y, 0.0, 10.0, (TV_BREAK | 768) as f64]);
    }
}
