// QAS scene catalog — all experiment geometry baked in.
// Both wasm (browser) and CLI use load_scene_by_id() from here.
// No JSON files, no JS geometry generation.

use crate::physics::*;
use crate::layout::{Component, Species};

pub struct A { pub x:f64, pub y:f64, pub z:f64, pub mass:f64, pub charge:f64, pub el:usize }
pub struct B { pub i:usize, pub j:usize, pub de:f64, pub r0:f64, pub alpha:f64 }
pub struct Ang { pub c:usize, pub j:usize, pub k:usize, pub cos0:f64, pub sin2:f64, pub kt:f64, pub r0ba:f64, pub r0bc:f64 }

pub enum Ignition {
    None,
    Thermal { temp_k: f64 },
    Spark { frame: u64, mode: InjMode, el_a: usize, el_b: usize, energy_kj: f64 },
    /// At `frame`, the photon kick of `energy_kj` to exactly `count` reported
    /// `el_a`–`el_b` pairs drawn with the `Ignition` Random_Stream
    /// (`physics::inject_photolysis`; design Component 5).
    Photolysis { frame: u64, el_a: usize, el_b: usize, count: usize, energy_kj: f64 },
    /// The bath target is `temp_k` from frame `start` to `start + frames`,
    /// then the scene bath (`physics::start_thermal_pulse`).
    ThermalPulse {
        start: u64,
        frames: u64,
        temp_k: f64,
    },
    /// A steady scene beam from the load on (`physics::beam`): its burst at
    /// every `every`-th frame boundary while the Subatomic_Layer is on; the
    /// Spark button fires one burst more. Nucleon scenes use a neutron or
    /// proton, and `xray_tube` uses a monoenergetic electron.
    Beam(crate::physics::beam::SceneBeam),
}

impl SceneDef {
    /// Ignition as `(frame, mode, el_a, el_b, energy_kj)` for `inject_energy`
    /// (mode 0 photon, 1 discharge, 2 collision). Scenes without a spark
    /// default to frame 10, discharge, any element: the CLI `--spark` default.
    pub fn ignition_spec(&self) -> (u64, u8, usize, usize, f64) {
        match &self.ignition {
            Ignition::Spark { frame, mode, el_a, el_b, energy_kj } => {
                let m = match mode { InjMode::Photon => 0, InjMode::Collision => 2, _ => 1 };
                (*frame, m, *el_a, *el_b, *energy_kj)
            }
            // Fired by `fire_ignition`; only the frame is used.
            Ignition::Photolysis { frame, el_a, el_b, energy_kj, .. } => (*frame, 0, *el_a, *el_b, *energy_kj),
            Ignition::ThermalPulse { start, .. } => (*start, 1, 255, 255, 0.0),
            _ => (10, 1, 255, 255, 0.0),
        }
    }
    /// Fire this scene's ignition now: the single kernel entry point behind
    /// `wasm_fire_ignition`, the CLI `--spark`/`--spark-at`, and the matrix
    /// `spark` axis. `photon` is the CLI `--photon` override: a Spark becomes
    /// a photon spark of that energy, a Photolysis uses that energy, and a
    /// ThermalPulse ignores it. Spark, Thermal, and None scenes call
    /// `inject_energy` with `ignition_spec` exactly as before; a Beam emits
    /// one burst of its beam (task 3.32).
    pub fn fire_ignition(&self, st: &mut State, photon: Option<f64>) {
        match &self.ignition {
            Ignition::Photolysis { el_a, el_b, count, energy_kj, .. } => {
                inject_photolysis(st, *el_a, *el_b, *count, photon.unwrap_or(*energy_kj));
            }
            Ignition::ThermalPulse { frames, temp_k, .. } => start_thermal_pulse(st, *temp_k, *frames),
            Ignition::Beam(b) => { let _ = crate::physics::beam::scene_burst(st, b); }
            _ => {
                let (_, mut mode, a, b, mut e) = self.ignition_spec();
                if let Some(p) = photon { mode = 0; e = p; }
                inject_energy(st, mode, a, b, e);
            }
        }
    }
}

pub enum InjMode { Photon, Discharge, Collision }

pub enum Geometry {
    Explicit {
        atoms:  &'static [A],
        bonds:  &'static [B],
        angles: &'static [Ang],
    },
    Fill {
        components:  &'static [Component],
        min_sep_pm:  f64,
        seed:        u64,
    },
    /// Jittered lattice — guarantees local species mixing.
    /// species ratios drive stoichiometry; spacing_pm sets cell size.
    Grid {
        species:     &'static [Species],
        n_total:     usize,
        spacing_pm:  f64,
        seed:        u64,
    },
    /// `Fill` layout, then `extra_n` molecules of `extra` placed by
    /// `grid_fill_free` in the cells farthest from the filled atoms. The
    /// filled part is identical to a `Fill` scene with the same arguments.
    FillPlusFree {
        components:  &'static [Component],
        min_sep_pm:  f64,
        seed:        u64,
        extra:       &'static [Species],
        extra_n:     usize,
        spacing_pm:  f64,
    },
    /// Body-centred cubic lattice: 2·cells³ molecules, species by ratio.
    Bcc {
        species:     &'static [Species],
        cells:       usize,
        seed:        u64,
    },
    /// `layout::slab_fill`: an `nx`×`ny` rock-salt sheet of `ions` (two
    /// single-atom species, nearest-neighbour `spacing_pm`) in z = 0, then
    /// `n_solvent` molecules of `solvent` packed around it with atom
    /// separations `min_sep_pm` (solvent–solvent) and `ion_sep_pm`
    /// (solvent–ion). The seed moves only the solvent.
    Slab {
        ions:        &'static [Species],
        nx:          usize,
        ny:          usize,
        spacing_pm:  f64,
        solvent:     &'static [Species],
        n_solvent:   usize,
        min_sep_pm:  f64,
        ion_sep_pm:  f64,
        seed:        u64,
    },
    /// `layout::rock_salt_fill`: a perfect rock-salt crystal of `cells`³
    /// conventional cells of two single-atom `ions` filling the box, so the
    /// lattice constant is the box edge over `cells`. No seed.
    RockSalt {
        ions:        &'static [Species],
        cells:       usize,
    },
}

pub struct SceneDef {
    pub id:          &'static str,
    pub bath_temp:   f64,
    pub gamma:       f64,
    pub morse_scale: f64,
    pub width_pm:    f64,
    pub height_pm:   f64,
    pub depth_pm:    f64,
    pub pad_pm:      f64,
    pub k_iso:       f64,
    /// Subatomic_Layer opt-in (subatomic-expansion D1, Req 1.1): `false` for
    /// every scene that predates the feature. At load, `State.subatomic =
    /// subatomic || cfg.subatomic`.
    pub subatomic:   bool,
    pub ignition:    Ignition,
    pub geometry:    Geometry,
}

// ── Element table (N_ELEMENTS elements × 8 floats: lj_eps, lj_sig, reaxV, reaxKover, reaxCsat,
//    maxBonds, uffX1 (pm), uffD1 (kJ/mol)). The UFF columns are x_i (Å ×100) and D_i (kcal/mol
//    ×4.184) from Rappé et al., JACS 114, 10024 (1992), Table 1, and equal `uffX1`/`uffD1` in
//    src/data/elements.js for the first 16 rows.
//    Rows 16–20 (He Li Be B Ne, subatomic task 1.4, D23) are non-bonding: every pair with them is
//    `PAIR_NONBONDING`. Their columns: lj_sig = the van der Waals radius in pm, the convention of
//    the 16 rows above (Bondi, J. Phys. Chem. 68, 441 (1964), doi:10.1021/j100785a001, for He Li
//    Ne; Mantina et al., J. Phys. Chem. A 113, 5806 (2009), doi:10.1021/jp8111556, for Be B);
//    lj_eps = uffD1 (the rows above carry no recorded source for lj_eps); uffX1/uffD1 from UFF
//    Table 1 (He4+4, Li, Be3+2, B_3, Ne4+4 as tabulated in Open Babel data/UFF.prm); maxBonds =
//    reaxV = the common valence (0 for the noble gases, which also selects the Noble_Wall); reaxKover
//    = reaxCsat = 0, since with non-bonding pairs ΣBO = 0 and the overcoordination Δ is always 0.
pub const EL_TABLE: [f64; N_ELEMENTS * EL_STRIDE] = [
    0.3,1.2e2,1.0,506.8,0.0634,1.0,288.6,0.1841, // H
    0.36,1.7e2,4.0,332.9,0.345,4.0,385.1,0.4393, // C
    0.5,1.55e2,3.0,418.4,0.2441,3.0,366.0,0.2887, // N
    0.65,1.52e2,2.0,485.7,0.278,2.0,350.0,0.251, // O
    0.55,1.47e2,1.0,520.0,0.0833,1.0,336.4,0.2092, // F
    0.5,2.27e2,1.0,140.0,0.3333,1.0,298.3,0.1255, // Na
    0.6,1.73e2,2.0,188.3,0.25,2.0,302.1,0.4644, // Mg
    0.8,1.8e2,3.0,439.3,0.2222,5.0,414.7,1.2761, // P
    0.9,1.8e2,2.0,469.2,0.0992,6.0,403.5,1.1464, // S
    1.06,1.75e2,1.0,380.0,0.1176,1.0,394.7,0.9498, // Cl
    1.0,1.88e2,0.0,836.8,0.05,0.0,386.8,0.774, // Ar
    0.55,2.75e2,1.0,125.5,0.3333,1.0,381.2,0.1464, // K
    0.6,2.31e2,2.0,175.7,0.2857,2.0,339.9,0.9958, // Ca
    1.2,1.94e2,3.0,272.0,0.25,6.0,291.2,0.0544, // Fe
    1.3,1.85e2,1.0,380.0,0.1176,1.0,418.9,1.0502, // Br
    1.5,1.98e2,1.0,350.0,0.125,1.0,450.0,1.4184, // I
    0.2343,1.4e2,0.0,0.0,0.0,0.0,236.2,0.2343, // He
    0.1046,1.82e2,1.0,0.0,0.0,1.0,245.1,0.1046, // Li
    0.3556,1.53e2,2.0,0.0,0.0,2.0,274.5,0.3556, // Be
    0.7531,1.92e2,3.0,0.0,0.0,3.0,408.3,0.7531, // B
    0.1757,1.54e2,0.0,0.0,0.0,0.0,324.3,0.1757, // Ne
];

/// Copy an element table into `dst` (stride `EL_STRIDE`).
/// - `N_ELEMENTS·EL_STRIDE` values: the current layout, copied as-is.
/// - Any other length is a 16-element table (legacy JSON scenes and fixtures,
///   the browser's `buildElementTable`), read exactly as before the element
///   expansion: the pre-G1 stride of 6 (16·6 values) is widened row by row
///   with the UFF columns from `EL_TABLE`, and any other length is copied
///   as-is, truncated to 16 rows. Rows 16 and up then take their `EL_TABLE`
///   rows, since a 16-element table has none for them.
pub fn copy_el_table(dst: &mut [f64], src: &[f64]) {
    if src.len() == N_ELEMENTS * EL_STRIDE {
        let n = src.len().min(dst.len());
        dst[..n].copy_from_slice(&src[..n]);
        return;
    }
    if src.len() == N_ELEMENTS_V1 * EL_STRIDE_LEGACY {
        for e in 0..N_ELEMENTS_V1.min(dst.len() / EL_STRIDE) {
            let (d, s) = (e * EL_STRIDE, e * EL_STRIDE_LEGACY);
            dst[d..d + EL_STRIDE_LEGACY].copy_from_slice(&src[s..s + EL_STRIDE_LEGACY]);
            dst[d + EL_STRIDE_LEGACY..d + EL_STRIDE]
                .copy_from_slice(&EL_TABLE[d + EL_STRIDE_LEGACY..d + EL_STRIDE]);
        }
    } else {
        let n = src.len().min(dst.len()).min(N_ELEMENTS_V1 * EL_STRIDE);
        dst[..n].copy_from_slice(&src[..n]);
    }
    let (tail, end) = (N_ELEMENTS_V1 * EL_STRIDE, dst.len().min(EL_TABLE.len()));
    if end > tail { dst[tail..end].copy_from_slice(&EL_TABLE[tail..end]); }
}
// ── Pair table (N_ELEMENTS² × 7: De, r0, alpha, noble, r_pi, p_bo3, p_bo4).
// `PAIR_TABLE_V1` is the 16-element table (16×16×7), generated from BOND_TABLE + PI_PARAMS in
// gen_scene.js — identical values — and read by scripts/golden/legacyTables.js. `PAIR_TABLE` is
// the same table in the `N_ELEMENTS` layout, with every pair of an appended element non-bonding
// (`PAIR_NONBONDING`, D23).
pub const PAIR_TABLE_V1: [f64; PAIR_TABLE_LEN_V1] = include!("pair_table.inc");
pub const PAIR_TABLE: [f64; PAIR_TABLE_LEN] = widen_pair_table(&PAIR_TABLE_V1);

// ── Scene data ────────────────────────────────────────────────────────────────

static HF_WATER_ATOMS: &[A] = &[
    A{x:800.0,y:520.0,z:0.0,mass:19.0,charge:0.0,el:4},
    A{x:892.0,y:520.0,z:0.0,mass:1.0,charge:0.0,el:0},
    A{x:1080.0,y:540.0,z:0.0,mass:16.0,charge:-0.66,el:3},
    A{x:1155.906,y:598.773,z:0.0,mass:1.0,charge:0.33,el:0},
    A{x:1004.094,y:598.773,z:0.0,mass:1.0,charge:0.33,el:0},
    A{x:1080.0,y:750.0,z:0.0,mass:16.0,charge:-0.66,el:3},
    A{x:1155.906,y:808.773,z:0.0,mass:1.0,charge:0.33,el:0},
    A{x:1004.094,y:808.773,z:0.0,mass:1.0,charge:0.33,el:0},
    A{x:1280.0,y:580.0,z:0.0,mass:40.0,charge:0.0,el:10},
];
static HF_WATER_BONDS: &[B] = &[
    B{i:0,j:1,de:565.0,r0:92.0,alpha:2.219},
    B{i:2,j:3,de:459.0,r0:96.0,alpha:2.203},
    B{i:2,j:4,de:459.0,r0:96.0,alpha:2.203},
    B{i:5,j:6,de:459.0,r0:96.0,alpha:2.203},
    B{i:5,j:7,de:459.0,r0:96.0,alpha:2.203},
];
static HF_WATER_ANGLES: &[Ang] = &[
    Ang{c:2,j:3,k:4,cos0:-0.250549,sin2:0.937225,kt:600.499,r0ba:96.0,r0bc:96.0},
    Ang{c:5,j:6,k:7,cos0:-0.250549,sin2:0.937225,kt:600.499,r0ba:96.0,r0bc:96.0},
];

static NACL_WATER_ATOMS: &[A] = &[
    A{x:920.0,y:590.0,z:10.0,mass:23.0,charge:0.0,el:5},
    A{x:1020.0,y:590.0,z:-10.0,mass:35.0,charge:0.0,el:9},
    A{x:860.0,y:695.0,z:0.0,mass:16.0,charge:-0.66,el:3},
    A{x:784.094,y:753.773,z:10.0,mass:1.0,charge:0.33,el:0},
    A{x:935.906,y:753.773,z:-10.0,mass:1.0,charge:0.33,el:0},
    A{x:1145.0,y:675.0,z:0.0,mass:40.0,charge:0.0,el:10},
];
static NACL_WATER_BONDS: &[B] = &[
    B{i:0,j:1,de:412.0,r0:200.0,alpha:1.1},
    B{i:2,j:3,de:459.0,r0:96.0,alpha:2.203},
    B{i:2,j:4,de:459.0,r0:96.0,alpha:2.203},
];
static NACL_WATER_ANGLES: &[Ang] = &[
    Ang{c:2,j:3,k:4,cos0:-0.250549,sin2:0.937225,kt:600.499,r0ba:96.0,r0bc:96.0},
];

static ISOTOPE_CH4_ATOMS: &[A] = &[
    A{x:1000.0,y:600.0,z:0.0,mass:12.0,charge:0.0,el:1},
    A{x:1062.931,y:662.931,z:62.931,mass:1.0,charge:0.0,el:0},
    A{x:937.069,y:537.069,z:62.931,mass:1.0,charge:0.0,el:0},
    A{x:937.069,y:662.931,z:-62.931,mass:2.0,charge:0.0,el:0},
    A{x:1062.931,y:537.069,z:-62.931,mass:2.0,charge:0.0,el:0},
    A{x:1180.0,y:600.0,z:0.0,mass:40.0,charge:0.0,el:10},
];
static ISOTOPE_CH4_BONDS: &[B] = &[
    B{i:0,j:1,de:411.0,r0:109.0,alpha:1.774},
    B{i:0,j:2,de:411.0,r0:109.0,alpha:1.774},
    B{i:0,j:3,de:411.0,r0:109.0,alpha:1.774},
    B{i:0,j:4,de:411.0,r0:109.0,alpha:1.774},
];
static ISOTOPE_CH4_ANGLES: &[Ang] = &[
    Ang{c:0,j:1,k:2,cos0:-0.333313,sin2:0.888902,kt:280.3592,r0ba:109.0,r0bc:109.0},
    Ang{c:0,j:1,k:3,cos0:-0.333313,sin2:0.888902,kt:280.3592,r0ba:109.0,r0bc:109.0},
    Ang{c:0,j:1,k:4,cos0:-0.333313,sin2:0.888902,kt:280.3592,r0ba:109.0,r0bc:109.0},
    Ang{c:0,j:2,k:3,cos0:-0.333313,sin2:0.888902,kt:280.3592,r0ba:109.0,r0bc:109.0},
    Ang{c:0,j:2,k:4,cos0:-0.333313,sin2:0.888902,kt:280.3592,r0ba:109.0,r0bc:109.0},
    Ang{c:0,j:3,k:4,cos0:-0.333313,sin2:0.888902,kt:280.3592,r0ba:109.0,r0bc:109.0},
];

static NEUTRALIZATION_ATOMS: &[A] = &[
    A{x:845.0,y:600.0,z:10.0,mass:35.0,charge:0.0,el:9},
    A{x:902.0,y:600.0,z:-10.0,mass:1.0,charge:0.0,el:0},
    A{x:1075.0,y:600.0,z:10.0,mass:23.0,charge:0.0,el:5},
    A{x:1135.0,y:600.0,z:0.0,mass:16.0,charge:0.0,el:3},
    A{x:1185.0,y:600.0,z:-10.0,mass:1.0,charge:0.0,el:0},
];
static NEUTRALIZATION_BONDS: &[B] = &[
    B{i:0,j:1,de:428.0,r0:127.0,alpha:1.869},
    B{i:2,j:3,de:310.0,r0:135.0,alpha:1.8},
    B{i:3,j:4,de:459.0,r0:96.0,alpha:2.203},
];
static NEUTRALIZATION_ANGLES: &[Ang] = &[];

static SODIUM_WATER_ATOMS: &[A] = &[
    A{x:825.0,y:518.0,z:15.0,mass:23.0,charge:0.0,el:5},
    A{x:825.0,y:682.0,z:-15.0,mass:23.0,charge:0.0,el:5},
    A{x:1065.0,y:545.0,z:0.0,mass:16.0,charge:-0.66,el:3},
    A{x:989.094,y:603.773,z:10.0,mass:1.0,charge:0.33,el:0},
    A{x:1140.906,y:603.773,z:-10.0,mass:1.0,charge:0.33,el:0},
    A{x:1065.0,y:665.0,z:0.0,mass:16.0,charge:-0.66,el:3},
    A{x:989.094,y:723.773,z:10.0,mass:1.0,charge:0.33,el:0},
    A{x:1140.906,y:723.773,z:-10.0,mass:1.0,charge:0.33,el:0},
    A{x:1195.0,y:600.0,z:0.0,mass:40.0,charge:0.0,el:10},
];
static SODIUM_WATER_BONDS: &[B] = &[
    B{i:2,j:3,de:459.0,r0:96.0,alpha:2.203},
    B{i:2,j:4,de:459.0,r0:96.0,alpha:2.203},
    B{i:5,j:6,de:459.0,r0:96.0,alpha:2.203},
    B{i:5,j:7,de:459.0,r0:96.0,alpha:2.203},
];
static SODIUM_WATER_ANGLES: &[Ang] = &[
    Ang{c:2,j:3,k:4,cos0:-0.250549,sin2:0.937225,kt:600.499,r0ba:96.0,r0bc:96.0},
    Ang{c:5,j:6,k:7,cos0:-0.250549,sin2:0.937225,kt:600.499,r0ba:96.0,r0bc:96.0},
];

static KNALLGAS_SPECIES: &[Species] = &[
    Species{smiles:"O=O",ratio:1,charges:&[],bond_de:&[498.0]},
    Species{smiles:"[H][H]",ratio:2,charges:&[],bond_de:&[432.0]},
];

static H2F2_SPECIES: &[Species] = &[
    Species{smiles:"[H][H]",ratio:1,charges:&[],bond_de:&[432.0]},
    Species{smiles:"FF",ratio:1,charges:&[],bond_de:&[155.0]},
];

// H2O2: [H]OO[H] — O-O weak bond (146 kJ/mol), O-H strong (459 kJ/mol)
static PEROXIDE_COMPONENTS: &[Component] = &[
    Component{smiles:"[H]OO[H]",count:6,charges:&[0.33,0.0,0.0,0.33],bond_de:&[459.0,146.0,459.0]},
];

// 32 H₂O₂ for peroxide_hot_3d (128 atoms), same molecule model as
// PEROXIDE_COMPONENTS.
static PEROXIDE_HOT_3D_COMPONENTS: &[Component] = &[
    Component{smiles:"[H]OO[H]",count:32,charges:&[0.33,0.0,0.0,0.33],bond_de:&[459.0,146.0,459.0]},
];
// 64 O₂ for ozone (128 atoms), same O=O model as KNALLGAS_3D_COMPONENTS.
static OZONE_COMPONENTS: &[Component] = &[
    Component{smiles:"O=O",count:64,charges:&[],bond_de:&[498.0]},
];
// 32 NH₃ for ammonia_gas (128 atoms). Pair-table N–H (391 kJ/mol, r0 101
// pm); the SMILES seeding gives each N three H–N–H angle terms at the
// `uff_angle` 109.5° (only O has 104.5°); no partial charges (as CH₄).
static AMMONIA_GAS_COMPONENTS: &[Component] = &[
    Component{smiles:"N([H])([H])[H]",count:32,charges:&[],bond_de:&[391.0,391.0,391.0]},
];
// 16 N₂ + 48 H₂ for n2_h2 (128 atoms). `parse_smiles` has no `#`, so N₂ is
// a seeded single N–N with the triple-bond well depth: D_e 941.2 kJ/mol =
// D_0(N₂) = 2·ΔfH0(N) = 2·470.612 (ATcT 0 K), at the pair-table r0 145 pm
// and α 2.1 (the N–N row is the hydrazine single bond, 163 kJ/mol).
static N2_H2_COMPONENTS: &[Component] = &[
    Component{smiles:"NN",count:16,charges:&[],bond_de:&[941.2]},
    Component{smiles:"[H][H]",count:48,charges:&[],bond_de:&[432.0]},
];
static WATER_SPHERE_COMPONENTS: &[Component] = &[
    Component{smiles:"[H]O[H]",count:12,charges:&[0.33,-0.66,0.33],bond_de:&[459.0,459.0]},
];

static WATER_CLUSTER_COMPONENTS: &[Component] = &[
    Component{smiles:"[H]O[H]",count:15,charges:&[0.33,-0.66,0.33],bond_de:&[459.0,459.0]},
];

static METHANE_BURN_SPECIES: &[Species] = &[
    Species{smiles:"C([H])([H])([H])[H]",ratio:1,charges:&[],bond_de:&[411.0,411.0,411.0,411.0]},
    Species{smiles:"O=O",ratio:2,charges:&[],bond_de:&[498.0]},
];

static ARGON_SPECIES: &[Species] = &[
    Species{smiles:"[Ar]",ratio:1,charges:&[],bond_de:&[]},
];

static ARGON_CLUSTER_COMPONENTS: &[Component] = &[
    Component{smiles:"[Ar]",count:64,charges:&[],bond_de:&[]},
];

// 128 H₂O as a 4×4×4 BCC lattice; nearest-neighbour O–O ≈ 339 pm.
static WATER_LIQUID_SPECIES: &[Species] = &[
    Species{smiles:"[H]O[H]",ratio:1,charges:&[0.33,-0.66,0.33],bond_de:&[459.0,459.0]},
];

// 64 H₂ + 32 O₂ for knallgas_3d (192 atoms).
static KNALLGAS_3D_COMPONENTS: &[Component] = &[
    Component{smiles:"O=O",count:32,charges:&[],bond_de:&[498.0]},
    Component{smiles:"[H][H]",count:64,charges:&[],bond_de:&[432.0]},
];
// 24 CH₄ + 48 O₂ for methane_burn_3d (216 atoms), CH₄ : O₂ = 1 : 2.
static METHANE_BURN_3D_COMPONENTS: &[Component] = &[
    Component{smiles:"O=O",count:48,charges:&[],bond_de:&[498.0]},
    Component{smiles:"C([H])([H])([H])[H]",count:24,charges:&[],bond_de:&[411.0,411.0,411.0,411.0]},
];
// 32 H₂ + 32 Cl₂ for h2_cl2 (128 atoms), H₂ : Cl₂ = 1 : 1. Cl–Cl D_e and
// r0 are the pair-table values (240 kJ/mol, 199 pm).
static H2_CL2_COMPONENTS: &[Component] = &[
    Component{smiles:"ClCl",count:32,charges:&[],bond_de:&[240.0]},
    Component{smiles:"[H][H]",count:32,charges:&[],bond_de:&[432.0]},
];
// 4 H₃O⁺ + 4 OH⁻ + 120 H₂O for neutralization_3d (384 atoms, 128 molecules
// on the water_liquid BCC lattice; ratio 30:1:1 tiles to exactly 120/4/4).
// Charges per design D9: fixed partial charges whose fragment sums are the
// formal charges (round(Σq) = +1, −1, 0). Water is the existing 0.33/−0.66
// model. H₃O⁺ keeps the water O (−0.66) and spreads +1.66 over its three H
// (+0.5533 each); OH⁻ keeps the water H (+0.33) with O at −1.33. A proton
// moved from H₃O⁺ to OH⁻ leaves two fragments of ±0.447, both formal 0.
const H3O_H: f64 = 1.66 / 3.0;
static NEUTRALIZATION_3D_SPECIES: &[Species] = &[
    Species{smiles:"[H]O[H]",ratio:30,charges:&[0.33,-0.66,0.33],bond_de:&[459.0,459.0]},
    Species{smiles:"O([H])([H])[H]",ratio:1,charges:&[-0.66,H3O_H,H3O_H,H3O_H],bond_de:&[459.0,459.0,459.0]},
    Species{smiles:"O[H]",ratio:1,charges:&[-1.33,0.33],bond_de:&[459.0]},
];
// Rock-salt NaCl sheet ions for nacl_dissolve_3d. Charges per design D9:
// fixed and formal charge are the same, Na⁺ +1 and Cl⁻ −1 (a bare
// `[Na]`/`[Cl]` bracket, written before `parse_smiles` read `[Na+]`
// (subatomic task 1.6); kept so the start-of-feature layout is unchanged,
// see the catalog_smiles test). No bonds are seeded; the sheet is held by
// Coulomb and the pair potentials.
static NACL_SHEET_IONS: &[Species] = &[
    Species{smiles:"[Na]",ratio:1,charges:&[1.0],bond_de:&[]},
    Species{smiles:"[Cl]",ratio:1,charges:&[-1.0],bond_de:&[]},
];
// Dispersed ions in water for caf2_precipitate / caf2_control (task 3.10,
// T32). Charges per design D9: fixed = formal, Ca²⁺ +2, F⁻ −1, Na⁺ +1,
// Cl⁻ −1 (bare `[Ca]`/`[Na]`/`[Cl]` brackets, as NACL_SHEET_IONS); water is
// the water_liquid model. Ratios tile the molecule counts exactly:
// 15:1:2 over 144 = 120 H₂O + 8 Ca²⁺ + 16 F⁻ (net 0), and 15:1:1 over 136 =
// 120 H₂O + 8 Na⁺ + 8 Cl⁻, the same ion-site concentration of cations.
static CAF2_PRECIPITATE_SPECIES: &[Species] = &[
    Species{smiles:"[H]O[H]",ratio:15,charges:&[0.33,-0.66,0.33],bond_de:&[459.0,459.0]},
    Species{smiles:"[Ca]",ratio:1,charges:&[2.0],bond_de:&[]},
    Species{smiles:"[F]",ratio:2,charges:&[-1.0],bond_de:&[]},
];
static CAF2_CONTROL_SPECIES: &[Species] = &[
    Species{smiles:"[H]O[H]",ratio:15,charges:&[0.33,-0.66,0.33],bond_de:&[459.0,459.0]},
    Species{smiles:"[Na]",ratio:1,charges:&[1.0],bond_de:&[]},
    Species{smiles:"[Cl]",ratio:1,charges:&[-1.0],bond_de:&[]},
];
// ── Phase B molecule scenes (task 5.22, T42/T44) ──────────────────────────────
// One molecule (two for water_dimer) centred in a 4000 pm periodic cube
// (5 cells/axis, G18-safe), for `--relax` at 0 K. Explicit geometry with the
// bonds and angles that the SMILES layout of `layout::place_molecule` gives
// (pair-table r0/α, `bond_de` of the catalog water/HF/HCl/NH₃ models; angle
// terms with θ₀ = `uff_angle` (O 104.5°, else 109.5°), kt = ½·EL_TABLE
// column 3, r0 = pair-table r0), so the molecule model is the one of
// water_liquid, hf_water, h2_cl2 and ammonia_gas. Starting geometry at the
// pair-table r0 and θ₀; `--relax` moves it to the kernel minimum. Fixed
// charges are the catalog models: water 0.33/−0.66, HF, HCl and NH₃ 0 (as in
// hf_water, neutralization and ammonia_gas), NaCl ±1 (D9, as nacl_dissolve_3d).
const MOL_C: f64 = 2000.0;
const ANG_O_COS0: f64 = -0.2503800040544414;   // cos 104.5°
const ANG_O_SIN2: f64 = 0.9373098535696979;
const ANG_O_KT: f64 = 242.85;                  // ½ · 485.7
const ANG_N_COS0: f64 = -0.333806859233771;    // cos 109.5°
const ANG_N_SIN2: f64 = 0.8885729807284853;
const ANG_N_KT: f64 = 209.2;                   // ½ · 418.4
static MOL_H2O_ATOMS: &[A] = &[
    A{x:MOL_C,y:MOL_C,z:0.0,mass:15.999,charge:-0.66,el:3},
    A{x:2075.906199,y:2058.772859,z:0.0,mass:1.008,charge:0.33,el:0},
    A{x:1924.093801,y:2058.772859,z:0.0,mass:1.008,charge:0.33,el:0},
];
static MOL_H2O_BONDS: &[B] = &[
    B{i:0,j:1,de:459.0,r0:96.0,alpha:2.203},
    B{i:0,j:2,de:459.0,r0:96.0,alpha:2.203},
];
static MOL_H2O_ANGLES: &[Ang] = &[
    Ang{c:0,j:1,k:2,cos0:ANG_O_COS0,sin2:ANG_O_SIN2,kt:ANG_O_KT,r0ba:96.0,r0bc:96.0},
];
static MOL_HF_ATOMS: &[A] = &[
    A{x:MOL_C,y:MOL_C,z:0.0,mass:18.998,charge:0.0,el:4},
    A{x:2092.0,y:MOL_C,z:0.0,mass:1.008,charge:0.0,el:0},
];
static MOL_HF_BONDS: &[B] = &[B{i:0,j:1,de:565.0,r0:92.0,alpha:2.219}];
static MOL_HCL_ATOMS: &[A] = &[
    A{x:MOL_C,y:MOL_C,z:0.0,mass:35.45,charge:0.0,el:9},
    A{x:2127.0,y:MOL_C,z:0.0,mass:1.008,charge:0.0,el:0},
];
static MOL_HCL_BONDS: &[B] = &[B{i:0,j:1,de:428.0,r0:127.0,alpha:1.869}];
static MOL_NH3_ATOMS: &[A] = &[
    A{x:MOL_C,y:MOL_C,z:0.0,mass:14.007,charge:0.0,el:2},
    A{x:2095.240621,y:MOL_C,z:-33.618807,mass:1.008,charge:0.0,el:0},
    A{x:1952.37969,y:2082.480797,z:-33.618807,mass:1.008,charge:0.0,el:0},
    A{x:1952.37969,y:1917.519203,z:-33.618807,mass:1.008,charge:0.0,el:0},
];
static MOL_NH3_BONDS: &[B] = &[
    B{i:0,j:1,de:391.0,r0:101.0,alpha:1.948},
    B{i:0,j:2,de:391.0,r0:101.0,alpha:1.948},
    B{i:0,j:3,de:391.0,r0:101.0,alpha:1.948},
];
static MOL_NH3_ANGLES: &[Ang] = &[
    Ang{c:0,j:1,k:2,cos0:ANG_N_COS0,sin2:ANG_N_SIN2,kt:ANG_N_KT,r0ba:101.0,r0bc:101.0},
    Ang{c:0,j:1,k:3,cos0:ANG_N_COS0,sin2:ANG_N_SIN2,kt:ANG_N_KT,r0ba:101.0,r0bc:101.0},
    Ang{c:0,j:2,k:3,cos0:ANG_N_COS0,sin2:ANG_N_SIN2,kt:ANG_N_KT,r0ba:101.0,r0bc:101.0},
];
// Na–Cl seeded at the pair-table bond (412 kJ/mol, 236.08 pm, α 0.8969), so
// the ion pair is one reported molecule.
static MOL_NACL_ATOMS: &[A] = &[
    A{x:MOL_C,y:MOL_C,z:0.0,mass:22.990,charge:1.0,el:5},
    A{x:2236.08,y:MOL_C,z:0.0,mass:35.45,charge:-1.0,el:9},
];
static MOL_NACL_BONDS: &[B] = &[B{i:0,j:1,de:412.0,r0:236.08,alpha:0.8969}];
// Linear water dimer start: donor O at the centre with its bonded H on the
// O···O axis (+x), acceptor O 291 pm away, acceptor plane ⟂ donor plane and
// its bisector 123° from the O···O axis. `--relax` finds the kernel minimum.
static WATER_DIMER_ATOMS: &[A] = &[
    A{x:MOL_C,y:MOL_C,z:0.0,mass:15.999,charge:-0.66,el:3},
    A{x:2096.0,y:MOL_C,z:0.0,mass:1.008,charge:0.33,el:0},
    A{x:1975.96352,y:2092.942173,z:0.0,mass:1.008,charge:0.33,el:0},
    A{x:2291.0,y:MOL_C,z:0.0,mass:15.999,charge:-0.66,el:3},
    A{x:2323.009993,y:1950.708933,z:75.906199,mass:1.008,charge:0.33,el:0},
    A{x:2323.009993,y:1950.708933,z:-75.906199,mass:1.008,charge:0.33,el:0},
];
static WATER_DIMER_BONDS: &[B] = &[
    B{i:0,j:1,de:459.0,r0:96.0,alpha:2.203},
    B{i:0,j:2,de:459.0,r0:96.0,alpha:2.203},
    B{i:3,j:4,de:459.0,r0:96.0,alpha:2.203},
    B{i:3,j:5,de:459.0,r0:96.0,alpha:2.203},
];
static WATER_DIMER_ANGLES: &[Ang] = &[
    Ang{c:0,j:1,k:2,cos0:ANG_O_COS0,sin2:ANG_O_SIN2,kt:ANG_O_KT,r0ba:96.0,r0bc:96.0},
    Ang{c:3,j:4,k:5,cos0:ANG_O_COS0,sin2:ANG_O_SIN2,kt:ANG_O_KT,r0ba:96.0,r0bc:96.0},
];
// ── Phase B polar/non-polar scenes (task 5.24, T46/T47) ───────────────────────
// oil_water: 32 CH₄ + 112 H₂O (ratio 2:7 tiles 144 molecules exactly), the
// methane_burn CH₄ model (no partial charges) and the water_liquid water
// model (0.33/−0.66).
static OIL_WATER_SPECIES: &[Species] = &[
    Species{smiles:"C([H])([H])([H])[H]",ratio:2,charges:&[],bond_de:&[411.0,411.0,411.0,411.0]},
    Species{smiles:"[H]O[H]",ratio:7,charges:&[0.33,-0.66,0.33],bond_de:&[459.0,459.0]},
];
// nh3_hcl: 32 NH₃ + 32 HCl (ratio 1:1 over 64 molecules), the ammonia_gas
// NH₃ model and the mol_hcl / h2_cl2 H–Cl bond (428 kJ/mol); no partial
// charges, as in those scenes.
static NH3_HCL_SPECIES: &[Species] = &[
    Species{smiles:"N([H])([H])[H]",ratio:1,charges:&[],bond_de:&[391.0,391.0,391.0]},
    Species{smiles:"Cl[H]",ratio:1,charges:&[],bond_de:&[428.0]},
];
// ── Subatomic_Layer scenes (subatomic-expansion) ──────────────────────────────
// atom_builder (task 1.14): the composition demo. An H₂ molecule, a lone H, a
// deuterium, a tritium and a Na⁺–Cl⁻ ion pair in the nacl_water box (walls,
// pad 75 pm). D and T are H stored at their AME2020 atomic masses (to 1e-6
// u: 2.01410178 and 3.01604928 u), so
// `init_natural` resolves them to ²H and ³H (Natural_Mode, stored mass
// kept); Na⁺ (e = 10) and Cl⁻ (e = 18) keep their integer charges
// (`load_nets`). The bonds are seeded at the pair-table values (H–H 432
// kJ/mol, 74 pm, α 1.942; Na–Cl as mol_nacl), so no Morse override is
// stored. With the Subatomic_Layer on, ²H + p gives ³He and ³H + p gives ⁴He.
static ATOM_BUILDER_ATOMS: &[A] = &[
    A{x:650.0,y:450.0,z:0.0,mass:1.008,charge:0.0,el:0},
    A{x:724.0,y:450.0,z:0.0,mass:1.008,charge:0.0,el:0},
    A{x:1000.0,y:380.0,z:0.0,mass:1.008,charge:0.0,el:0},
    A{x:1350.0,y:450.0,z:0.0,mass:2.014102,charge:0.0,el:0},
    A{x:1300.0,y:800.0,z:0.0,mass:3.016049,charge:0.0,el:0},
    A{x:600.0,y:780.0,z:0.0,mass:22.990,charge:1.0,el:5},
    A{x:836.08,y:780.0,z:0.0,mass:35.45,charge:-1.0,el:9},
];
static ATOM_BUILDER_BONDS: &[B] = &[
    B{i:0,j:1,de:432.0,r0:74.0,alpha:1.942},
    B{i:5,j:6,de:412.0,r0:236.08,alpha:0.8969},
];
// tritium_decay (task 3.11, Req 20.2, OD8): 24 T₂ molecules (48 ³H) as a gas
// in a 1600 pm periodic cube, 11.7 atoms/nm³ (knallgas_3d has 13.9). The
// `[3H]` label gives each atom Z 1, N 2, e 1 and the ³H atomic mass; the T–T
// bond is the knallgas_3d H–H bond (432 kJ/mol). T → ³He⁺ + e⁻ + ν̄: the
// daughter is He, which pairs with nothing (D23), so its T₂ comes apart.
static TRITIUM_DECAY_COMPONENTS: &[Component] = &[
    Component{smiles:"[3H][3H]",count:24,charges:&[],bond_de:&[432.0]},
];
// decay_chain (task 3.11, Req 20.2): 16 ²¹⁰Bi and 24 ²²Na atoms as a gas in
// a 1600 pm periodic cube. ²¹⁰Bi (5.012 d, Full_Tier only: β⁻ 100 %,
// ground state to ground state) → ²¹⁰Po (138.376 d, Detailed_Tier: α) →
// ²⁰⁶Pb (stable) is the chain, the end of the uranium series; ²²Na (2.6019
// y, Detailed_Tier: β⁺ 90.57 %, EC 9.43 %, both to the 1274.5 keV level) is
// the positron emitter. Bi, Po and Pb have no Element_Table row: they load
// and stay on the inert Unsupported_Fallback and draw by Z.
static DECAY_CHAIN_COMPONENTS: &[Component] = &[
    Component{smiles:"[210Bi]",count:16,charges:&[],bond_de:&[]},
    Component{smiles:"[22Na]",count:24,charges:&[],bond_de:&[]},
];
// neutron_activation (task 3.33, Req 33.4): NA_I2 I₂ molecules as a gas in
// the nacl_water box. `[127I]` gives each atom Z 53, N 74, e 53 (the ¹²⁷I
// atomic mass); the I–I bond is the pair-table one (151 kJ/mol, 267 pm).
// ¹²⁷I + n → ¹²⁸I (6.15 b × the scene's Cross_Section_Scale) → ¹²⁸Xe⁺ by
// β⁻ (93.1 %) or ¹²⁸Te by EC/β⁺ (6.9 %); Xe and Te have no Element_Table
// row and take the inert Unsupported_Fallback. Eight, not the design's
// "about 24": the 0.96 nm³ box holds about 11 I₂ at solid-iodine density,
// and in a dilute gas the capture recoil carries the ¹²⁸I out of its
// molecule instead of into a neighbour (tests/neutron_activation.rs).
pub const NA_I2: usize = 8;
static NEUTRON_ACTIVATION_COMPONENTS: &[Component] = &[
    Component{smiles:"[127I][127I]",count:NA_I2,charges:&[],bond_de:&[151.0]},
];
// superheavy_chain (task 13.7, Req 43.5, OD23): 12 ²⁹⁴Og atoms as a gas in a
// 1600 pm periodic cube. ²⁹⁴Og (0.7 ms, α) → ²⁹⁰Lv (9 ms, α) → ²⁸⁶Fl (130
// ms; α 59 %, its 41 % fission dropped, `DF_RENORMALISED`) → ²⁸²Cn, which
// never decays here: its one measured mode is fission (OD9). All four are
// Full_Tier only (ground state to ground state, `DF_ILLUSTRATIVE`) and have
// no Element_Table row, so they stay on the inert Unsupported_Fallback.
static SUPERHEAVY_CHAIN_COMPONENTS: &[Component] = &[
    Component{smiles:"[294Og]",count:12,charges:&[],bond_de:&[]},
];
// flame_sodium (task 5.10, Req 15.3): 64 neutral ²³Na atoms in a hot gas.
// At the 3000 K Bath_Target the illustrative collisional-excitation rate is
// 0.002 per atom and frame; relaxations emit only the sourced 588.9950 and
// 589.5924 nm sodium D lines. No ignition or accelerated clock is involved.
static FLAME_SODIUM_COMPONENTS: &[Component] = &[Component {
    smiles: "[23Na]",
    count: 64,
    charges: &[],
    bond_de: &[],
}];
// xray_tube (task 7.6, Req 16.4): a 5 × 5 copper-63 target sheet. `Slab`
// centres the sheet in x-y at z = 0. The diagonal beam below starts left of
// and behind it and meets the central Cu atom at (1000, 600, 0), while its
// 60 pm radius spreads later electrons across the target. Copper uses the
// inert Unsupported_Fallback for molecular forces but keeps Z = 29 for the
// Xray_Table and the sourced Kα/Kβ lines.
static XRAY_TUBE_TARGET: &[Species] = &[Species {
    smiles: "[63Cu]",
    ratio: 1,
    charges: &[],
    bond_de: &[],
}];
/// The X-ray tube's steady electron beam: one 100 keV electron every frame
/// (60 s⁻¹ at 1×), from an electron-gun marker just before the copper
/// target. `beam::scene_burst` routes it through `emit_electron`, so nearby
/// stopping produces the Xray_Engine's continuum and inner-shell vacancies
/// produce Cu Kα/Kβ photons.
pub const XRAY_TUBE_BEAM: crate::physics::beam::SceneBeam = crate::physics::beam::SceneBeam {
    beam: crate::physics::beam::Beam {
        kind: crate::physics::particles::Kind::Electron,
        pos: [850.0, 600.0, -45.0],
        dir: [10.0, 0.0, 3.0],
        spectrum: crate::physics::beam::Spectrum::Mono,
        ke_kev: 100.0,
        count: 1,
    },
    every: 1,
    radius_pm: 60.0,
};
/// The neutron_activation scene's moderated source (task 3.33): one thermal
/// neutron (a Maxwellian flux at the bath temperature, `beam::Spectrum`)
/// every `every` frames (1.33 a second at 1×) from a point in the left pad,
/// isotropic (a zero direction), so that over the run its neutrons cross
/// every part of the periodic box; a collimated beam would keep meeting the
/// same few molecules. The page draws its marker from the scene meta.
pub const NEUTRON_ACTIVATION_BEAM: crate::physics::beam::SceneBeam = crate::physics::beam::SceneBeam {
    beam: crate::physics::beam::Beam {
        kind: crate::physics::particles::Kind::Neutron, pos: [60.0, 600.0, 0.0], dir: [0.0, 0.0, 0.0],
        spectrum: crate::physics::beam::Spectrum::Thermal, ke_kev: 0.0, count: 1,
    },
    every: 45,
    radius_pm: 0.0,
};
// beam_target (task 15.14, Req 57.1, OD35): no atom at load. The user places
// the target (Z_Placement, the Place tool) in the beam.
static BEAM_TARGET_COMPONENTS: &[Component] = &[];
/// The beam_target scene's beam (task 15.14, Req 57.1, 57.4; OD35, OD36): a
/// steady collimated thermal-neutron beam (the Maxwellian flux at the bath
/// temperature, as neutron_activation's source) from the left pad at the
/// box's mid-height and mid-depth, straight along +x across the box, 200 pm
/// wide (`radius_pm`, each neutron's start drawn over the disc across the
/// beam), one neutron every 15 frames (4 a second at 1×). A thermal neutron
/// (3.3 pm a frame at kT) crosses the 2000 pm box in about 8 s at 1× and,
/// with the free neutron's 609.8 s half-life at the load's factor 1, flies
/// its one box diagonal of path (2366 pm, `particles::Bounds::max_path`):
/// through the right face and on to about x = 430 pm. An atom on the axis
/// meets every neutron within r_int (100 pm, `capture::R_INT_PM`), one off
/// it by 100 pm 39 % of them. The page draws its marker from the scene meta.
pub const BEAM_TARGET_BEAM: crate::physics::beam::SceneBeam = crate::physics::beam::SceneBeam {
    beam: crate::physics::beam::Beam {
        kind: crate::physics::particles::Kind::Neutron, pos: [60.0, 600.0, 0.0], dir: [1.0, 0.0, 0.0],
        spectrum: crate::physics::beam::Spectrum::Thermal, ke_kev: 0.0, count: 1,
    },
    every: 15,
    radius_pm: 100.0,
};

/// Subatomic_Layer parameters a Scene_Catalog scene sets at load (task
/// 3.11): its Decay_Clock factor, so that its half-lives show within
/// seconds, and a Range_Scale when it needs another than the default. A
/// scene not listed keeps the values every load sets (factor 1, the real
/// half-lives; `RANGE_SCALE_DEFAULT`). Kept beside the catalog rather than
/// as a `SceneDef` field, which every scene literal would have to spell (the
/// task 3.27 Range_Scale reason); `tests/decay_scenes.rs` checks that each
/// id is an opted-in scene. Later layer parameters of a scene (task 3.33's
/// Cross_Section_Scale) belong here too.
pub struct SceneLayer {
    pub id:          &'static str,
    /// Decay_Clock factor s (`decay::set_scale`).
    pub decay_scale: f64,
    /// Range_Scale (`stopping::set_range_scale`); `None` keeps the default.
    pub range_scale: Option<f64>,
    /// Cross_Section_Scale k (`capture::set_scale`, task 3.33); `None` keeps
    /// the load value 1 (the tabulated cross sections).
    pub xs_scale:    Option<f64>,
}

/// The shown half-lives assume the Sim_Worker's 60 frames per second at
/// speed 1× (`simWorkerLoop.js::BASE_RATE`; 1 frame = 1.5 fs).
pub static SCENE_LAYERS: &[SceneLayer] = &[
    // ³H t½ 12.32 y = 3.888·10⁸ s ÷ 4.32·10²⁰ = 9.0·10⁻¹³ s, 600 frames:
    // about 10 s at 1×, 24 of the 48 ³H gone by then. The default
    // Range_Scale stops a tritium β within 100 pm (6 mm of air).
    SceneLayer{id:"tritium_decay",decay_scale:4.32e20,range_scale:None,xs_scale:None},
    // ²¹⁰Po t½ 138.376 d ÷ 1.33·10¹⁹ = 599 frames (about 10 s at 1×);
    // ²¹⁰Bi 21.7 frames (0.36 s) and ²²Na 4116 frames (69 s), the ratios of
    // the real half-lives. Range_Scale 10⁷: the ²¹⁰Po α's 3.88 cm of air
    // become 3.9 nm, past the 2771 pm box diagonal, so it leaves the box (as
    // it would leave a real sample) instead of stopping as a bare He²⁺,
    // which the force field cannot hold off the Pb⁻ it left behind.
    SceneLayer{id:"decay_chain",decay_scale:1.33e19,range_scale:Some(1e7),xs_scale:None},
    // ¹²⁸I t½ 24.99 min = 1499.4 s ÷ 3.33·10¹⁵ = 300 frames: 5.0 s at 1×.
    // The free neutron's 609.8 s shows as 122 frames (2.0 s), so most of the
    // source's neutrons decay in flight. Range_Scale 0, the medium off: a
    // charged particle loses energy only on the atoms it meets, so each
    // free decay's proton and electron leave the box, as every β does,
    // instead of the protons stopping as H⁺ ions (about one a second) whose
    // Coulomb energy heats the gas at this scene's low γ. k = 10⁸ gives a
    // thermal neutron passing within 100 pm of an ¹²⁷I p = 0.86 at 25.3 meV
    // (0.75 at the flux mean 2kT): a capture every few seconds.
    SceneLayer{id:"neutron_activation",decay_scale:3.33e15,range_scale:Some(0.0),xs_scale:Some(1e8)},
    // ²⁸⁶Fl t½ 130 ms ÷ 1.44·10¹¹ = 602 frames: 10.0 s at 1×; ²⁹⁰Lv 41.7
    // frames (0.69 s) and ²⁹⁴Og 3.24 frames (0.054 s, a decay chance of 0.19
    // a frame). Range_Scale 10⁷, as decay_chain: the 10–12 MeV α ranges run
    // past the 2771 pm box diagonal, so each α leaves the box instead of
    // stopping as a He²⁺ atom that heats the gas.
    SceneLayer {
        id: "superheavy_chain",
        decay_scale: 1.44e11,
        range_scale: Some(1e7),
        xs_scale: None,
    },
    // The X-ray tube's dense illustrative target path: a 100 keV electron
    // reaches the copper sheet, then loses enough energy per nearby-atom
    // segment to open a K-shell vacancy or join the bremsstrahlung continuum.
    // The panel and track legend label this Range_Scale illustrative.
    SceneLayer {
        id: "xray_tube",
        decay_scale: 1.0,
        range_scale: Some(5e8),
        xs_scale: None,
    },
    // Task 15.14 (OD35): factor 1 at load, the real half-lives; its catalog
    // entry has no `decayClock`, so the page's Decay_Speed_Control selects
    // Auto (OD19) and sets the clock of the shortest-lived nuclide the beam
    // makes. Range_Scale 0, the medium off, as neutron_activation: every β
    // and free-decay proton flies straight out of the box and still draws
    // its track. k = 10⁸, as neutron_activation: p = 0.86 for a thermal
    // neutron passing within 100 pm of an ¹²⁷I, 1 − 2·10⁻¹⁴ of an ¹⁹⁷Au (98.65 b).
    SceneLayer{id:"beam_target",decay_scale:1.0,range_scale:Some(0.0),xs_scale:Some(1e8)},
];

/// The load-time Subatomic_Layer parameters of scene `id`, if it has any.
pub fn scene_layer(id: &str) -> Option<&'static SceneLayer> {
    SCENE_LAYERS.iter().find(|l| l.id == id)
}

/// Apply scene `id`'s `SCENE_LAYERS` entry (the end of a load).
fn apply_scene_layer(st: &mut State, id: &str) {
    let Some(l) = scene_layer(id) else { return };
    crate::physics::decay::set_scale(st, l.decay_scale);
    if let Some(r) = l.range_scale { crate::physics::stopping::set_range_scale(st, r); }
    if let Some(k) = l.xs_scale { crate::physics::capture::set_scale(st, k); }
}
// ── Catalog ───────────────────────────────────────────────────────────────────

pub static SCENES: &[SceneDef] = &[
    SceneDef{id:"water_sphere",bath_temp:200.0,gamma:0.30,morse_scale:1.0,
        width_pm:2000.0,height_pm:1200.0,depth_pm:800.0,pad_pm:75.0,k_iso:0.00005,subatomic:false,
        ignition:Ignition::None,
        geometry:Geometry::Fill{components:WATER_SPHERE_COMPONENTS,min_sep_pm:200.0,seed:4}},
    SceneDef{id:"water_cluster",bath_temp:298.0,gamma:0.30,morse_scale:1.0,
        width_pm:2000.0,height_pm:1200.0,depth_pm:600.0,pad_pm:75.0,k_iso:0.0,subatomic:false,
        ignition:Ignition::None,
        geometry:Geometry::Fill{components:WATER_CLUSTER_COMPONENTS,min_sep_pm:200.0,seed:4}},
    SceneDef{id:"hf_water",bath_temp:298.0,gamma:0.05,morse_scale:1.0,
        width_pm:2000.0,height_pm:1200.0,depth_pm:400.0,pad_pm:75.0,k_iso:0.0,subatomic:false,
        ignition:Ignition::None,
        geometry:Geometry::Explicit{atoms:HF_WATER_ATOMS,bonds:HF_WATER_BONDS,angles:HF_WATER_ANGLES}},
    SceneDef{id:"h2_f2",bath_temp:298.0,gamma:0.05,morse_scale:1.0,
        width_pm:1400.0,height_pm:900.0,depth_pm:600.0,pad_pm:75.0,k_iso:0.0,subatomic:false,
        ignition:Ignition::Spark{frame:40,mode:InjMode::Photon,el_a:4,el_b:4,energy_kj:250.0},
        geometry:Geometry::Grid{species:H2F2_SPECIES,n_total:8,spacing_pm:350.0,seed:11}},
    SceneDef{id:"nacl_water",bath_temp:298.0,gamma:0.05,morse_scale:1.0,
        width_pm:2000.0,height_pm:1200.0,depth_pm:400.0,pad_pm:75.0,k_iso:0.0,subatomic:false,
        ignition:Ignition::None,
        geometry:Geometry::Explicit{atoms:NACL_WATER_ATOMS,bonds:NACL_WATER_BONDS,angles:NACL_WATER_ANGLES}},
    SceneDef{id:"isotope_ch4",bath_temp:298.0,gamma:0.05,morse_scale:1.0,
        width_pm:2000.0,height_pm:1200.0,depth_pm:400.0,pad_pm:75.0,k_iso:0.0,subatomic:false,
        ignition:Ignition::None,
        geometry:Geometry::Explicit{atoms:ISOTOPE_CH4_ATOMS,bonds:ISOTOPE_CH4_BONDS,angles:ISOTOPE_CH4_ANGLES}},
    SceneDef{id:"knallgas",bath_temp:298.0,gamma:0.005,morse_scale:1.0,
        width_pm:1800.0,height_pm:1200.0,depth_pm:800.0,pad_pm:75.0,k_iso:0.0,subatomic:false,
        ignition:Ignition::Spark{frame:10,mode:InjMode::Photon,el_a:3,el_b:3,energy_kj:600.0},
        geometry:Geometry::Grid{species:KNALLGAS_SPECIES,n_total:12,spacing_pm:420.0,seed:11}},
    SceneDef{id:"methane_burn",bath_temp:298.0,gamma:0.05,morse_scale:1.0,
        width_pm:2000.0,height_pm:1200.0,depth_pm:600.0,pad_pm:75.0,k_iso:0.0,subatomic:false,
        ignition:Ignition::Spark{frame:10,mode:InjMode::Discharge,el_a:255,el_b:255,energy_kj:0.0},
        geometry:Geometry::Grid{species:METHANE_BURN_SPECIES,n_total:12,spacing_pm:400.0,seed:5}},
    SceneDef{id:"neutralization",bath_temp:298.0,gamma:0.05,morse_scale:1.0,
        width_pm:2000.0,height_pm:1200.0,depth_pm:400.0,pad_pm:75.0,k_iso:0.0,subatomic:false,
        ignition:Ignition::Spark{frame:10,mode:InjMode::Discharge,el_a:255,el_b:255,energy_kj:0.0},
        geometry:Geometry::Explicit{atoms:NEUTRALIZATION_ATOMS,bonds:NEUTRALIZATION_BONDS,angles:NEUTRALIZATION_ANGLES}},
    SceneDef{id:"sodium_water",bath_temp:298.0,gamma:0.05,morse_scale:1.0,
        width_pm:2000.0,height_pm:1200.0,depth_pm:400.0,pad_pm:75.0,k_iso:0.0,subatomic:false,
        ignition:Ignition::Spark{frame:10,mode:InjMode::Discharge,el_a:255,el_b:255,energy_kj:0.0},
        geometry:Geometry::Explicit{atoms:SODIUM_WATER_ATOMS,bonds:SODIUM_WATER_BONDS,angles:SODIUM_WATER_ANGLES}},
    SceneDef{id:"peroxide_decomp",bath_temp:220.0,gamma:0.05,morse_scale:1.0,
        width_pm:2000.0,height_pm:1200.0,depth_pm:600.0,pad_pm:75.0,k_iso:0.0,subatomic:false,
        ignition:Ignition::Thermal{temp_k:450.0},
        geometry:Geometry::Fill{components:PEROXIDE_COMPONENTS,min_sep_pm:150.0,seed:6}},
    // water_cluster layout (same box, components, seed) plus 8 Ar (T6 gate).
    SceneDef{id:"argon_water",bath_temp:298.0,gamma:0.30,morse_scale:1.0,
        width_pm:2000.0,height_pm:1200.0,depth_pm:600.0,pad_pm:75.0,k_iso:0.0,subatomic:false,
        ignition:Ignition::None,
        geometry:Geometry::FillPlusFree{components:WATER_CLUSTER_COMPONENTS,min_sep_pm:200.0,seed:4,
            extra:ARGON_SPECIES,extra_n:8,spacing_pm:400.0}},
    // 64 Ar in a 3200 pm cube (4 cells/axis, a multiple of R_CUT): ≈ 512 Å³
    // per atom, a dilute gas at 298 K (T14 runs it at 77 K).
    SceneDef{id:"argon_cluster",bath_temp:298.0,gamma:0.05,morse_scale:1.0,
        width_pm:3200.0,height_pm:3200.0,depth_pm:3200.0,pad_pm:150.0,k_iso:0.0,subatomic:false,
        ignition:Ignition::None,
        geometry:Geometry::Fill{components:ARGON_CLUSTER_COMPONENTS,min_sep_pm:300.0,seed:7}},
    // 128 H₂O in a 1564 pm periodic cube (≈ 1 g/cm³), 2 cells/axis.
    SceneDef{id:"water_liquid",bath_temp:298.0,gamma:0.05,morse_scale:1.0,
        width_pm:1564.0,height_pm:1564.0,depth_pm:1564.0,pad_pm:0.0,k_iso:0.0,subatomic:false,
        ignition:Ignition::None,
        geometry:Geometry::Bcc{species:WATER_LIQUID_SPECIES,cells:4,seed:8}},
    // 64 H₂ + 32 O₂ in a 2400 pm periodic cube (3 cells/axis, a multiple of
    // 800 pm, avoids G18). Same number density as knallgas (13.9 atoms/nm³):
    // a real stoichiometric gas at 298 K (≈ 0.025 molecules/nm³) is far too
    // sparse to react in feasible frames. γ = 0.02 fs⁻¹ to a 298 K bath
    // removes the heat of reaction (24.2 findings); same photon O–O spark.
    SceneDef{id:"knallgas_3d",bath_temp:298.0,gamma:0.02,morse_scale:1.0,
        width_pm:2400.0,height_pm:2400.0,depth_pm:2400.0,pad_pm:100.0,k_iso:0.0,subatomic:false,
        ignition:Ignition::Spark{frame:10,mode:InjMode::Photon,el_a:3,el_b:3,energy_kj:600.0},
        geometry:Geometry::Fill{components:KNALLGAS_3D_COMPONENTS,min_sep_pm:200.0,seed:24}},
    // knallgas_3d layout with count-limited photolysis (task 3.4, design D4).
    // One Matrix_Sweep (baseline; leps-oh equals baseline, task 3.3) over
    // Photolysis k ∈ {2,4,8} × γ ∈ {0.02,0.005} and ThermalPulse 1500 K for
    // 500 frames, seeds +0..+5, H₂O at frame 3000 after ignition (T24 needs
    // ≥ 32 on every seed). No candidate passes; the best worst seed is
    // Photolysis k = 4 at γ 0.005: H₂O min 28, mean 30.7 (28,29,33,31,32,31).
    // k = 8/γ 0.005 has min 26 (mean 31.2), k = 2/γ 0.005 min 17; every
    // γ 0.02 candidate gives ≤ 10 and ThermalPulse gives 0 at both γ.
    SceneDef{id:"knallgas_3d_ign",bath_temp:298.0,gamma:0.005,morse_scale:1.0,
        width_pm:2400.0,height_pm:2400.0,depth_pm:2400.0,pad_pm:100.0,k_iso:0.0,subatomic:false,
        ignition:Ignition::Photolysis{frame:10,el_a:3,el_b:3,count:4,energy_kj:600.0},
        geometry:Geometry::Fill{components:KNALLGAS_3D_COMPONENTS,min_sep_pm:200.0,seed:24}},
    // 24 CH₄ + 48 O₂ in a 2400 pm periodic cube (3 cells/axis), task 3.6,
    // T28. ThermalPulse to 3000 K for frames 10–2010, then the 1500 K scene
    // bath (ThermalPulse returns to bath_temp after its window), γ 0.005.
    SceneDef{id:"methane_burn_3d",bath_temp:1500.0,gamma:0.005,morse_scale:1.0,
        width_pm:2400.0,height_pm:2400.0,depth_pm:2400.0,pad_pm:100.0,k_iso:0.0,subatomic:false,
        ignition:Ignition::ThermalPulse{start:10,frames:2000,temp_k:3000.0},
        geometry:Geometry::Fill{components:METHANE_BURN_3D_COMPONENTS,min_sep_pm:200.0,seed:28}},
    // 32 H₂ + 32 Cl₂ in a 1600 pm periodic cube (2 cells/axis, a multiple of
    // R_CUT, G18-safe), task 3.7, T29. 1500 K bath, γ 0.005; at frame 10 a
    // 360 kJ/mol photon (≈ 330 nm, the Cl₂ absorption maximum) breaks
    // exactly 8 Cl₂, giving 16 Cl chain carriers for Cl + H₂ / H + Cl₂.
    SceneDef{id:"h2_cl2",bath_temp:1500.0,gamma:0.005,morse_scale:1.0,
        width_pm:1600.0,height_pm:1600.0,depth_pm:1600.0,pad_pm:100.0,k_iso:0.0,subatomic:false,
        ignition:Ignition::Photolysis{frame:10,el_a:9,el_b:9,count:8,energy_kj:360.0},
        geometry:Geometry::Fill{components:H2_CL2_COMPONENTS,min_sep_pm:200.0,seed:29}},
    // 4 H₃O⁺ + 4 OH⁻ + 120 H₂O in the water_liquid 1564 pm periodic cube
    // (≈ 1 g/cm³, 2 cells/axis, G18-safe), task 3.8, T30. 298 K, γ 0.05;
    // no ignition: proton transfer is thermal.
    SceneDef{id:"neutralization_3d",bath_temp:298.0,gamma:0.05,morse_scale:1.0,
        width_pm:1564.0,height_pm:1564.0,depth_pm:1564.0,pad_pm:0.0,k_iso:0.0,subatomic:false,
        ignition:Ignition::None,
        geometry:Geometry::Bcc{species:NEUTRALIZATION_3D_SPECIES,cells:4,seed:30}},
    // 4×4×1 NaCl sheet (8 Na⁺ + 8 Cl⁻, rock-salt a = 564 pm, so Na–Cl
    // 282 pm, in z = 0, centred) + 120 H₂O (water_liquid charges) in a
    // 1600 pm periodic cube (2 cells/axis, G18-safe), task 3.9, T31. 376
    // atoms; water packed with ≥ 190 pm between water atoms and ≥ 240 pm
    // to an ion. 298 K, γ 0.05, no ignition.
    SceneDef{id:"nacl_dissolve_3d",bath_temp:298.0,gamma:0.05,morse_scale:1.0,
        width_pm:1600.0,height_pm:1600.0,depth_pm:1600.0,pad_pm:0.0,k_iso:0.0,subatomic:false,
        ignition:Ignition::None,
        geometry:Geometry::Slab{ions:NACL_SHEET_IONS,nx:4,ny:4,spacing_pm:282.0,
            solvent:WATER_LIQUID_SPECIES,n_solvent:120,min_sep_pm:190.0,ion_sep_pm:240.0,seed:31}},
    // 8 Ca²⁺ + 16 F⁻ + 120 H₂O randomly dispersed in the water_liquid
    // 1564 pm periodic cube (2 cells/axis, G18-safe), task 3.10, T32. 384
    // atoms. Layout: `slab_fill` with an empty sheet (nx = ny = 0), so every
    // molecule, ion or water, is placed by the same minimum-image random
    // sequential addition with ≥ 190 pm between atoms of different
    // molecules (ion_sep_pm has no sheet ion to apply to). 298 K, γ 0.05.
    SceneDef{id:"caf2_precipitate",bath_temp:298.0,gamma:0.05,morse_scale:1.0,
        width_pm:1564.0,height_pm:1564.0,depth_pm:1564.0,pad_pm:0.0,k_iso:0.0,subatomic:false,
        ignition:Ignition::None,
        geometry:Geometry::Slab{ions:&[],nx:0,ny:0,spacing_pm:0.0,
            solvent:CAF2_PRECIPITATE_SPECIES,n_solvent:144,min_sep_pm:190.0,ion_sep_pm:190.0,seed:32}},
    // T32 control: 8 Na⁺ + 8 Cl⁻ + 120 H₂O, same box, layout rule, and
    // conditions as caf2_precipitate (376 atoms).
    SceneDef{id:"caf2_control",bath_temp:298.0,gamma:0.05,morse_scale:1.0,
        width_pm:1564.0,height_pm:1564.0,depth_pm:1564.0,pad_pm:0.0,k_iso:0.0,subatomic:false,
        ignition:Ignition::None,
        geometry:Geometry::Slab{ions:&[],nx:0,ny:0,spacing_pm:0.0,
            solvent:CAF2_CONTROL_SPECIES,n_solvent:136,min_sep_pm:190.0,ion_sep_pm:190.0,seed:33}},
    // 32 H₂O₂ in a 2400 pm periodic cube (3 cells/axis, G18-safe), task
    // 3.11, T33; γ 0.005, no ignition, 6000 frames (9 ps). Bath from the D5
    // rule with Troe k∞ (`rxn.h2o2.k_inf`): k(T) = 3.36e14 (T/298)^0.90
    // exp(−24534/T) s⁻¹. T33 needs ≥ 1 H₂O₂ loss event, so N_exp =
    // 32·k(T)·9 ps ≥ 10 needs k ≥ 3.5e10 s⁻¹, i.e. T ≥ 2240 K. At 2300 K
    // k = 4.93e10 s⁻¹: N_exp = 14.2 (11.5 with depletion, 32(1 − e^{−kt})).
    // The Troe form is stated for 500–1500 K, where N_exp ≤ 0.033 (1500 K,
    // k = 1.13e8 s⁻¹), so no in-range bath meets D5; T33 compares with the
    // form extrapolated to 2300 K and says so in its report.
    SceneDef{id:"peroxide_hot_3d",bath_temp:2300.0,gamma:0.005,morse_scale:1.0,
        width_pm:2400.0,height_pm:2400.0,depth_pm:2400.0,pad_pm:100.0,k_iso:0.0,subatomic:false,
        ignition:Ignition::None,
        geometry:Geometry::Fill{components:PEROXIDE_HOT_3D_COMPONENTS,min_sep_pm:200.0,seed:34}},
    // 64 O₂ in a 2400 pm periodic cube (3 cells/axis, G18-safe), task 3.12,
    // T34; 298 K, γ 0.05, 6000 frames. At frame 10 a Lyman-α photon
    // (121.57 nm: 119627 kJ·nm/mol / 121.57 nm = 984 kJ/mol, the solar line
    // that photolyses O₂ in the mesosphere; threshold D₀ = 493.6 kJ/mol ↔
    // 242.4 nm) is given to exactly 8 O₂ as bond-stretch kinetic energy.
    // Photon sweep under baseline (seeds +0..+5, O + O at frame 40 / O₃ at
    // frame 6000): 600 kJ/mol (199 nm, Herzberg continuum) breaks no O₂ at
    // γ 0.05 and forms no O₃; 700 (171 nm) 0–4 O, no O₃; 800 (150 nm)
    // 11–16 O, O₃ on 2/6 seeds; 920 (130 nm) O₃ 1–3 on 6/6; 984 O₃ 1–5 on
    // 6/6. The O atoms add to O₂ with the bath as third body.
    SceneDef{id:"ozone",bath_temp:298.0,gamma:0.05,morse_scale:1.0,
        width_pm:2400.0,height_pm:2400.0,depth_pm:2400.0,pad_pm:100.0,k_iso:0.0,subatomic:false,
        ignition:Ignition::Photolysis{frame:10,el_a:3,el_b:3,count:8,energy_kj:984.0},
        geometry:Geometry::Fill{components:OZONE_COMPONENTS,min_sep_pm:200.0,seed:35}},
    // 32 NH₃ in a 2400 pm periodic cube (3 cells/axis, G18-safe), task 3.13,
    // T35; 298 K, γ 0.05, no ignition, 500 frames (geometry, intactness).
    SceneDef{id:"ammonia_gas",bath_temp:298.0,gamma:0.05,morse_scale:1.0,
        width_pm:2400.0,height_pm:2400.0,depth_pm:2400.0,pad_pm:100.0,k_iso:0.0,subatomic:false,
        ignition:Ignition::None,
        geometry:Geometry::Fill{components:AMMONIA_GAS_COMPONENTS,min_sep_pm:200.0,seed:36}},
    // 16 N₂ + 48 H₂ (N₂ : H₂ = 1 : 3) in a 2400 pm periodic cube (3
    // cells/axis, G18-safe), task 3.13, T36; 298 K, γ 0.05, no ignition,
    // 3000 frames: no catalyst, so no N–N break and no N–H formed.
    SceneDef{id:"n2_h2",bath_temp:298.0,gamma:0.05,morse_scale:1.0,
        width_pm:2400.0,height_pm:2400.0,depth_pm:2400.0,pad_pm:100.0,k_iso:0.0,subatomic:false,
        ignition:Ignition::None,
        geometry:Geometry::Fill{components:N2_H2_COMPONENTS,min_sep_pm:200.0,seed:37}},
    // 256 Ar at the Yarnell 85 K saturated-liquid density n = 0.02125 Å⁻³
    // (`ar_l.density`, 1409.6 kg/m³): L = (256/n)^(1/3) = 2292.4 pm, a
    // periodic cube of 2 cells/axis (1146 pm ≥ R_CUT, G18-safe); task 3.14,
    // T37. 85 K, γ 0.01, no ignition; T37 runs 2000 equilibration + 6000
    // window frames. Layout: `slab_fill` with an empty sheet (as
    // caf2_precipitate), random sequential addition with ≥ 300 pm between
    // atoms (packing fraction 0.30, below the 0.38 jamming limit).
    SceneDef{id:"argon_liquid",bath_temp:85.0,gamma:0.01,morse_scale:1.0,
        width_pm:2292.4,height_pm:2292.4,depth_pm:2292.4,pad_pm:0.0,k_iso:0.0,subatomic:false,
        ignition:Ignition::None,
        geometry:Geometry::Slab{ions:&[],nx:0,ny:0,spacing_pm:0.0,
            solvent:ARGON_SPECIES,n_solvent:256,min_sep_pm:300.0,ion_sep_pm:300.0,seed:38}},
    // 256 Ar gas in a 6400 pm periodic cube (8 cells/axis, G18-safe): 0.98
    // nm⁻³ (65 kg/m³); task 3.14, T38 runs the 60 K scene bath and 150 K
    // (bath axis), γ 0.05, 100000 frames. Same layout rule as argon_liquid.
    SceneDef{id:"argon_phase",bath_temp:60.0,gamma:0.05,morse_scale:1.0,
        width_pm:6400.0,height_pm:6400.0,depth_pm:6400.0,pad_pm:0.0,k_iso:0.0,subatomic:false,
        ignition:Ignition::None,
        geometry:Geometry::Slab{ions:&[],nx:0,ny:0,spacing_pm:0.0,
            solvent:ARGON_SPECIES,n_solvent:256,min_sep_pm:300.0,ion_sep_pm:300.0,seed:39}},
    // 64 H₂O (water_liquid charges, 192 atoms) in a 12000 pm periodic cube
    // (15 cells/axis, a multiple of 800 pm, G18-safe; 3375 cells ≤
    // CELL_HEAD_CAP 4096); task 3.16, T40. Gas density 64 · 18.015 g/mol /
    // (N_A · 1.728e-24 m³) = 1.108 kg/m³, 81 % of the IAPWS-95 saturated
    // vapour density at 400 K (1.369 kg/m³, p_sat 245.8 kPa), so the
    // vapour is unsaturated and should not condense. 400 K, γ 0.05, no
    // ignition, 6000 frames. Layout: `slab_fill` with an empty sheet (as
    // caf2_precipitate), ≥ 300 pm between atoms of different molecules.
    SceneDef{id:"water_vapor",bath_temp:400.0,gamma:0.05,morse_scale:1.0,
        width_pm:12000.0,height_pm:12000.0,depth_pm:12000.0,pad_pm:0.0,k_iso:0.0,subatomic:false,
        ignition:Ignition::None,
        geometry:Geometry::Slab{ions:&[],nx:0,ny:0,spacing_pm:0.0,
            solvent:WATER_LIQUID_SPECIES,n_solvent:64,min_sep_pm:300.0,ion_sep_pm:300.0,seed:40}},
    // Phase B molecule scenes (task 5.22): one molecule in a 4000 pm
    // periodic cube for `--relax` (T42 dipoles); 298 K, γ 0.05 when stepped.
    SceneDef{id:"mol_h2o",bath_temp:298.0,gamma:0.05,morse_scale:1.0,
        width_pm:4000.0,height_pm:4000.0,depth_pm:4000.0,pad_pm:0.0,k_iso:0.0,subatomic:false,
        ignition:Ignition::None,
        geometry:Geometry::Explicit{atoms:MOL_H2O_ATOMS,bonds:MOL_H2O_BONDS,angles:MOL_H2O_ANGLES}},
    SceneDef{id:"mol_hf",bath_temp:298.0,gamma:0.05,morse_scale:1.0,
        width_pm:4000.0,height_pm:4000.0,depth_pm:4000.0,pad_pm:0.0,k_iso:0.0,subatomic:false,
        ignition:Ignition::None,
        geometry:Geometry::Explicit{atoms:MOL_HF_ATOMS,bonds:MOL_HF_BONDS,angles:&[]}},
    SceneDef{id:"mol_hcl",bath_temp:298.0,gamma:0.05,morse_scale:1.0,
        width_pm:4000.0,height_pm:4000.0,depth_pm:4000.0,pad_pm:0.0,k_iso:0.0,subatomic:false,
        ignition:Ignition::None,
        geometry:Geometry::Explicit{atoms:MOL_HCL_ATOMS,bonds:MOL_HCL_BONDS,angles:&[]}},
    SceneDef{id:"mol_nh3",bath_temp:298.0,gamma:0.05,morse_scale:1.0,
        width_pm:4000.0,height_pm:4000.0,depth_pm:4000.0,pad_pm:0.0,k_iso:0.0,subatomic:false,
        ignition:Ignition::None,
        geometry:Geometry::Explicit{atoms:MOL_NH3_ATOMS,bonds:MOL_NH3_BONDS,angles:MOL_NH3_ANGLES}},
    SceneDef{id:"mol_nacl",bath_temp:298.0,gamma:0.05,morse_scale:1.0,
        width_pm:4000.0,height_pm:4000.0,depth_pm:4000.0,pad_pm:0.0,k_iso:0.0,subatomic:false,
        ignition:Ignition::None,
        geometry:Geometry::Explicit{atoms:MOL_NACL_ATOMS,bonds:MOL_NACL_BONDS,angles:&[]}},
    // (H₂O)₂ in the same box for `--relax` (T44 binding energy and R_OO).
    SceneDef{id:"water_dimer",bath_temp:298.0,gamma:0.05,morse_scale:1.0,
        width_pm:4000.0,height_pm:4000.0,depth_pm:4000.0,pad_pm:0.0,k_iso:0.0,subatomic:false,
        ignition:Ignition::None,
        geometry:Geometry::Explicit{atoms:WATER_DIMER_ATOMS,bonds:WATER_DIMER_BONDS,angles:WATER_DIMER_ANGLES}},
    // 4×4×4 conventional rock-salt cells, 256 Na⁺ + 256 Cl⁻ (512 ions =
    // MAX_ATOMS), task 5.23, T43. Box 4·564.02 = 2256.08 pm per axis, so the
    // start is the measured lattice constant (`nacl.lattice_constant`); 2
    // cells/axis of 1128 pm (G18-safe). The box is above 2·R_CUT = 1600 pm,
    // so the Ewald real-space term (pair list, R_CUT 800 pm) sees only the
    // nearest image of each ion. Ewald presets need kmax 11 here (α 0.0043
    // /pm), within KMAX_CAP 32. Ions as nacl_dissolve_3d (fixed = formal
    // charge ±1, no bonds). 298 K, γ 0.05 when stepped; T43 relaxes at 0 K.
    // When stepped, the 1536 nearest-neighbour Na–Cl contacts all qualify as
    // reported bonds, more than MAX_BONDS (1024): the Bond_Reporter keeps
    // 1024 and counts the rest as overflow. The pair forces do not read the
    // reported bonds; the hard-core backstop exempts only the kept ones, and
    // is not reached at 282 pm. `--relax` runs no Bond_Reporter.
    SceneDef{id:"nacl_crystal",bath_temp:298.0,gamma:0.05,morse_scale:1.0,
        width_pm:2256.08,height_pm:2256.08,depth_pm:2256.08,pad_pm:0.0,k_iso:0.0,subatomic:false,
        ignition:Ignition::None,
        geometry:Geometry::RockSalt{ions:NACL_SHEET_IONS,cells:4}},
    // 32 CH₄ + 112 H₂O (496 atoms) randomly mixed in a 1750 pm periodic cube
    // (2 cells/axis of 875 pm, G18-safe), task 5.24, T46. Layout: `slab_fill`
    // with an empty sheet (as caf2_precipitate), ≥ 190 pm between atoms of
    // different molecules. 298 K, γ 0.05, no ignition.
    SceneDef{id:"oil_water",bath_temp:298.0,gamma:0.05,morse_scale:1.0,
        width_pm:1750.0,height_pm:1750.0,depth_pm:1750.0,pad_pm:0.0,k_iso:0.0,subatomic:false,
        ignition:Ignition::None,
        geometry:Geometry::Slab{ions:&[],nx:0,ny:0,spacing_pm:0.0,
            solvent:OIL_WATER_SPECIES,n_solvent:144,min_sep_pm:190.0,ion_sep_pm:190.0,seed:46}},
    // 32 NH₃ + 32 HCl (192 atoms) in a 2400 pm periodic cube (3 cells/axis,
    // G18-safe), task 5.24, T47. Density pre-sweep (risk R7): box 1600, 2000,
    // 2400 pm × baseline, sqe-dsf (QEq fallback: no H–Cl row), eeqbc-dsf ×
    // seeds +0..+2, 20000 frames. No box gives more than 2 of 32 NH₄⁺Cl⁻
    // contact pairs at any snapshot (frame 20000: 0–1), so the density does
    // not decide T47 and the design box is kept. Aggregation does depend on
    // it: the largest N/Cl cluster (≤ 400 pm links) at frame 20000 is 57–64
    // of 64 heavy atoms at 1600 pm for every preset; at 2000 pm 11–27
    // (baseline, eeqbc-dsf) and 61–64 (sqe-dsf); at 2400 pm 3–5 (baseline,
    // eeqbc-dsf) and 49–62 (sqe-dsf). Layout: `slab_fill` with an empty
    // sheet, ≥ 300 pm between atoms of different molecules (as water_vapor).
    // 298 K, γ 0.05, no ignition.
    SceneDef{id:"nh3_hcl",bath_temp:298.0,gamma:0.05,morse_scale:1.0,
        width_pm:2400.0,height_pm:2400.0,depth_pm:2400.0,pad_pm:0.0,k_iso:0.0,subatomic:false,
        ignition:Ignition::None,
        geometry:Geometry::Slab{ions:&[],nx:0,ny:0,spacing_pm:0.0,
            solvent:NH3_HCL_SPECIES,n_solvent:64,min_sep_pm:300.0,ion_sep_pm:300.0,seed:47}},
    // The first Subatomic_Layer scene (subatomic-expansion task 1.14, Req
    // 20.1): 7 atoms (ATOM_BUILDER_ATOMS above), 298 K, γ 0.05, no ignition.
    // The flag is on, so its Start_Hash_Manifest cells are new cells (Req 1.7).
    SceneDef{id:"atom_builder",bath_temp:298.0,gamma:0.05,morse_scale:1.0,
        width_pm:2000.0,height_pm:1200.0,depth_pm:400.0,pad_pm:75.0,k_iso:0.0,subatomic:true,
        ignition:Ignition::None,
        geometry:Geometry::Explicit{atoms:ATOM_BUILDER_ATOMS,bonds:ATOM_BUILDER_BONDS,angles:&[]}},
    // The Phase B decay scenes (task 3.11, Req 20.2), tritium first (OD8).
    // Both run their own Decay_Clock (`SCENE_LAYERS`). 1600 pm periodic
    // cubes (2 cells/axis, G18-safe; the Ewald presets accept the box),
    // 298 K, no ignition, ≥ 300 pm between atoms of different molecules.
    // γ 0.05 (τ = 20 fs), as atom_builder: a decay recoil (up to 3.4 eV for
    // ³He⁺, the 20.7 eV cap for ²⁰⁶Pb and ²²Ne) is many times the gas's
    // thermal energy, and at γ 0.05 the KE stays within 2–3.5 times the
    // bath's on average (γ 0.02 doubles that; task 3.11 notes).
    SceneDef{id:"tritium_decay",bath_temp:298.0,gamma:0.05,morse_scale:1.0,
        width_pm:1600.0,height_pm:1600.0,depth_pm:1600.0,pad_pm:100.0,k_iso:0.0,subatomic:true,
        ignition:Ignition::None,
        geometry:Geometry::Fill{components:TRITIUM_DECAY_COMPONENTS,min_sep_pm:300.0,seed:311}},
    SceneDef{id:"decay_chain",bath_temp:298.0,gamma:0.05,morse_scale:1.0,
        width_pm:1600.0,height_pm:1600.0,depth_pm:1600.0,pad_pm:100.0,k_iso:0.0,subatomic:true,
        ignition:Ignition::None,
        geometry:Geometry::Fill{components:DECAY_CHAIN_COMPONENTS,min_sep_pm:300.0,seed:312}},
    // Neutron activation (task 3.33, Req 33.4): NA_I2 I₂ in the nacl_water
    // box (2000 × 1200 × 400 pm, pad 75), 298 K, a thermal neutron source
    // (`NEUTRON_ACTIVATION_BEAM`) and its own Decay_Clock and
    // Cross_Section_Scale (`SCENE_LAYERS`). γ NA_GAMMA: low enough that the
    // capture recoil (20.7 eV after the cap) knocks the ¹²⁸I out of its I₂
    // (Szilard–Chalmers; at the other scenes' 0.05 the friction takes it first).
    SceneDef{id:"neutron_activation",bath_temp:298.0,gamma:NA_GAMMA,morse_scale:1.0,
        width_pm:2000.0,height_pm:1200.0,depth_pm:400.0,pad_pm:75.0,k_iso:0.0,subatomic:true,
        ignition:Ignition::Beam(NEUTRON_ACTIVATION_BEAM),
        geometry:Geometry::Fill{components:NEUTRON_ACTIVATION_COMPONENTS,min_sep_pm:150.0,seed:325}},
    // The superheavy α chain (task 13.7, Req 43.5, OD23): 12 ²⁹⁴Og in the
    // decay scenes' 1600 pm periodic cube (pad 100), 298 K, γ 0.05, no
    // ignition, ≥ 300 pm between atoms, and its own Decay_Clock and
    // Range_Scale (`SCENE_LAYERS`).
    SceneDef{id:"superheavy_chain",bath_temp:298.0,gamma:0.05,morse_scale:1.0,
        width_pm:1600.0,height_pm:1600.0,depth_pm:1600.0,pad_pm:100.0,k_iso:0.0,subatomic:true,
        ignition:Ignition::None,
        geometry:Geometry::Fill{components:SUPERHEAVY_CHAIN_COMPONENTS,min_sep_pm:300.0,seed:313}},
    // The Beam_Target scene (task 15.14, Req 57.1, OD35): an empty target
    // zone in the neutron_activation box (2000 × 1200 × 400 pm, which every
    // Ewald preset accepts once an atom is placed), 298 K, γ 0.05 (a placed
    // atom drifts about 7 pm a second at 1×, so it stays where it is put),
    // the collimated thermal-neutron beam `BEAM_TARGET_BEAM`, and its own
    // Cross_Section_Scale and Range_Scale (`SCENE_LAYERS`). With no atom the
    // frame still runs the Subatomic_Layer (`integrator::step_frame_inner`),
    // so the beam crosses the empty box. The Fill's seed is the Random_Stream
    // seed of the beam's energies and start points.
    SceneDef{id:"beam_target",bath_temp:298.0,gamma:0.05,morse_scale:1.0,
        width_pm:2000.0,height_pm:1200.0,depth_pm:400.0,pad_pm:75.0,k_iso:0.0,subatomic:true,
        ignition:Ignition::Beam(BEAM_TARGET_BEAM),
        geometry:Geometry::Fill{components:BEAM_TARGET_COMPONENTS,min_sep_pm:150.0,seed:1514}},
    // Sodium flame test (task 5.10, Req 15.3): a 3000 K gas in the decay
    // scenes' periodic cube. The hot Bath_Target drives the illustrative
    // thermal excitation, while the emitted wavelengths are the sourced Na D lines.
    SceneDef {
        id: "flame_sodium",
        bath_temp: 3000.0,
        gamma: 0.05,
        morse_scale: 1.0,
        width_pm: 1600.0,
        height_pm: 1600.0,
        depth_pm: 1600.0,
        pad_pm: 100.0,
        k_iso: 0.0,
        subatomic: true,
        ignition: Ignition::None,
        geometry: Geometry::Fill {
            components: FLAME_SODIUM_COMPONENTS,
            min_sep_pm: 250.0,
            seed: 510,
        },
    },
    // X-ray tube (task 7.6, Req 16.4, 20.1): a steady 100 keV electron
    // beam strikes a 5 × 5 ⁶³Cu target. The target and beam geometry are
    // pinned above; the layer is on so the Xray_Engine emits the copper
    // characteristic lines and bremsstrahlung continuum as real photons.
    SceneDef {
        id: "xray_tube",
        bath_temp: 298.0,
        gamma: 0.30,
        morse_scale: 1.0,
        width_pm: 2000.0,
        height_pm: 1200.0,
        depth_pm: 400.0,
        pad_pm: 75.0,
        k_iso: 0.0,
        subatomic: true,
        ignition: Ignition::Beam(XRAY_TUBE_BEAM),
        geometry: Geometry::Slab {
            ions: XRAY_TUBE_TARGET,
            nx: 5,
            ny: 5,
            spacing_pm: 180.0,
            solvent: &[],
            n_solvent: 0,
            min_sep_pm: 0.0,
            ion_sep_pm: 0.0,
            seed: 716,
        },
    },
];
/// The neutron_activation thermostat γ (fs⁻¹; task 3.33). With 8 I₂, a
/// neutron every 45 frames and the medium off, the recoil broke the I–I bond
/// in 20 of 38 captures at 0.005, 6 of 32 at 0.01, 2 of 32 at 0.02 and 0 of
/// 27 at 0.05 (4 seeds × 3600 frames each). The gas runs warm: about 3× the
/// bath's mean KE without the two hottest atoms (the recoils).
pub const NA_GAMMA: f64 = 0.005;

// ── Public API ────────────────────────────────────────────────────────────────

pub fn find_scene(id: &str) -> Option<&'static SceneDef> {
    SCENES.iter().find(|s| s.id == id)
}

/// Load a scene by id into State. Returns false if id unknown.
pub fn load_scene_by_id(st: &mut State, id: &str) -> bool {
    load_scene_by_id_seeded(st, id, None)
}

/// Load a scene by id, overriding the layout seed when `seed` is `Some`.
/// Returns false if id unknown.
pub fn load_scene_by_id_seeded(st: &mut State, id: &str, seed: Option<u64>) -> bool {
    let def = match find_scene(id) { Some(d) => d, None => return false };
    load_scene_def_seeded(st, def, seed);
    true
}

/// `load_scene_by_id_seeded` plus the scene-load check of the active
/// Electrostatics_Solver (`State::elec_box_check`, the wasm load path). On a
/// failed check the state is emptied (active preset and alignment kept), so
/// no run starts, and the message names the box and the needed `kmax`.
pub fn load_scene_checked(st: &mut State, id: &str, seed: Option<u64>) -> Result<(), String> {
    if !load_scene_by_id_seeded(st, id, seed) { return Err(format!("unknown scene '{id}'")); }
    st.elec_box_check().map_err(|e| {
        let (cfg, align) = (st.cfg, st.align);
        *st = State::new();
        st.cfg = cfg;
        st.align = align;
        st.subatomic = cfg.subatomic;
        format!("scene '{id}' with config '{}': {e}", cfg.name)
    })
}
/// The catalog layout seed of a scene; `None` for explicit geometry.
pub fn layout_seed(def: &SceneDef) -> Option<u64> {
    match &def.geometry {
        Geometry::Explicit{..} | Geometry::RockSalt{..} => None,
        Geometry::Fill{seed,..} | Geometry::Grid{seed,..}
        | Geometry::FillPlusFree{seed,..} | Geometry::Bcc{seed,..}
        | Geometry::Slab{seed,..} => Some(*seed),
    }
}

pub fn load_scene_def(st: &mut State, def: &SceneDef) {
    load_scene_def_seeded(st, def, None)
}

/// Load a scene definition. `seed` overrides the catalog layout seed of
/// `Fill` and `Grid` geometry; explicit geometry has no seed and ignores it.
pub fn load_scene_def_seeded(st: &mut State, def: &SceneDef, seed_override: Option<u64>) {
    // Reset, keeping the active KernelConfig_Preset
    let (cfg, align) = (st.cfg, st.align);
    *st = State::new();
    st.cfg = cfg;
    st.align = align;
    st.scene_id = Some(def.id);
    st.rng_seed = seed_override.or_else(|| layout_seed(def)).unwrap_or(0);
    st.subatomic = def.subatomic || cfg.subatomic;
    // The scene's particle beam, emitted from frame 0 by `beam::scene_step`.
    if let Ignition::Beam(b) = &def.ignition {
        st.scene_beam = Some(*b);
    }

    // Tables
    let el_len = EL_TABLE.len().min(st.el_table.len());
    st.el_table[..el_len].copy_from_slice(&EL_TABLE[..el_len]);
    st.load_pair_table(&PAIR_TABLE);

    // Domain + physics
    st.width_pm   = def.width_pm;
    st.height_pm  = def.height_pm;
    st.depth_pm   = def.depth_pm;
    st.pad_pm     = def.pad_pm;
    st.bath_temp  = def.bath_temp;
    st.morse_scale = def.morse_scale;
    st.k_iso      = def.k_iso;
    set_gamma(st, def.gamma);

    // Resolve geometry
    let packed;
    let (atoms, bonds, angles, labels): (&[A], &[B], &[Ang], &[crate::layout::Label]) = match &def.geometry {
        Geometry::Explicit{atoms,bonds,angles} => (atoms, bonds, angles, &[]),
        Geometry::Fill{components,min_sep_pm,seed} => {
            packed = crate::layout::pack_fill(
                components,
                def.width_pm, def.height_pm, def.depth_pm,
                def.pad_pm, *min_sep_pm, seed_override.unwrap_or(*seed),
            );
            (&packed.atoms, &packed.bonds, &packed.angles, &packed.labels)
        }
        Geometry::Grid{species,n_total,spacing_pm,seed} => {
            packed = crate::layout::grid_fill(
                species, *n_total, *spacing_pm,
                def.width_pm, def.height_pm, def.depth_pm,
                def.pad_pm, seed_override.unwrap_or(*seed),
            );
            (&packed.atoms, &packed.bonds, &packed.angles, &packed.labels)
        }
        Geometry::FillPlusFree{components,min_sep_pm,seed,extra,extra_n,spacing_pm} => {
            let s = seed_override.unwrap_or(*seed);
            let mut p = crate::layout::pack_fill(
                components,
                def.width_pm, def.height_pm, def.depth_pm,
                def.pad_pm, *min_sep_pm, s,
            );
            // Distinct stream for the additions; xorshift needs a non-zero state.
            let extra_seed = (s ^ 0x9e37_79b9_7f4a_7c15).max(1);
            crate::layout::grid_fill_free(
                &mut p, extra, *extra_n, *spacing_pm,
                def.width_pm, def.height_pm, def.depth_pm,
                def.pad_pm, extra_seed,
            );
            packed = p;
            (&packed.atoms, &packed.bonds, &packed.angles, &packed.labels)
        }
        Geometry::Bcc{species,cells,seed} => {
            packed = crate::layout::bcc_fill(
                species, *cells,
                def.width_pm, def.height_pm, def.depth_pm,
                def.pad_pm, seed_override.unwrap_or(*seed),
            );
            (&packed.atoms, &packed.bonds, &packed.angles, &packed.labels)
        }
        Geometry::Slab{ions,nx,ny,spacing_pm,solvent,n_solvent,min_sep_pm,ion_sep_pm,seed} => {
            packed = crate::layout::slab_fill(
                ions, *nx, *ny, *spacing_pm, solvent, *n_solvent, *min_sep_pm, *ion_sep_pm,
                def.width_pm, def.height_pm, def.depth_pm,
                def.pad_pm, seed_override.unwrap_or(*seed),
            );
            (&packed.atoms, &packed.bonds, &packed.angles, &packed.labels)
        }
        Geometry::RockSalt{ions,cells} => {
            packed = crate::layout::rock_salt_fill(ions, *cells, def.width_pm, def.height_pm, def.depth_pm);
            (&packed.atoms, &packed.bonds, &packed.angles, &packed.labels)
        }
    };

    // Atoms. `placed[k]` is the slot of atom k (the Atom_Composition pass
    // below reads it); a labelled SMILES atom takes its composition from the
    // label (`[13C]`, `[Na+]`, `[Pb]`) before the bonds and the Formal_Charges
    // see its mass (subatomic task 1.6). No catalog SMILES has such a label.
    let mut placed: Vec<usize> = Vec::with_capacity(atoms.len());
    for (ai, a) in atoms.iter().enumerate() {
        let slot = (0..MAX_ATOMS).find(|&k| !st.active[k]).unwrap_or(0);
        let b = slot * ATOM_STRIDE;
        let el_base = a.el * EL_STRIDE;
        st.atoms[b  ] = a.x;  st.atoms[b+1] = a.y;  st.atoms[b+2] = a.z;
        st.atoms[b+3] = 0.0;  st.atoms[b+4] = 0.0;  st.atoms[b+5] = 0.0;
        st.atoms[b+6] = 0.0;  st.atoms[b+7] = 0.0;  st.atoms[b+8] = 0.0;
        st.atoms[b+9]  = a.mass;
        st.atoms[b+10] = a.charge;
        st.atoms[b+11] = st.el_table[el_base  ];
        st.atoms[b+12] = st.el_table[el_base+1];
        st.atoms[b+13] = def.bath_temp;
        st.reax[slot*REAX_STRIDE  ] = st.el_table[el_base+2];
        st.reax[slot*REAX_STRIDE+1] = st.el_table[el_base+3];
        st.reax[slot*REAX_STRIDE+2] = st.el_table[el_base+4];
        st.el_idx[slot] = a.el;
        st.active[slot] = true;
        st.cooldowns[slot] = 0;
        if let Some(l) = labels.get(ai) { crate::physics::composition::apply_label(st, slot, l); }
        placed.push(slot);
    }
    st.rebuild_slots();

    // Bonds
    for bd in bonds {
        let ei = st.el_idx[bd.i]; let ej = st.el_idx[bd.j];
        let (de, r0, alpha) = st.effective_bond(ei, ej, bd.de, bd.r0, bd.alpha);
        let bd = &B { i: bd.i, j: bd.j, de, r0, alpha };
        report::seed_bond(st, bd.i, bd.j, bd.de, bd.r0, bd.alpha);
        // Morse override if params differ from pair_table
        let (de_pt, r0_pt, al_pt, _, _, _, _) = pair_params(st, ei, ej);
        if (bd.de - de_pt).abs() > 0.5 || (bd.r0 - r0_pt).abs() > 0.5 || (bd.alpha - al_pt).abs() > 0.001 {
            let k = st.n_morse_seed;
            if k < MAX_BONDS {
                let (a, bb) = if bd.i < bd.j { (bd.i, bd.j) } else { (bd.j, bd.i) };
                st.morse_seed[k*MORSE_SEED_STRIDE  ] = a as f64;
                st.morse_seed[k*MORSE_SEED_STRIDE+1] = bb as f64;
                st.morse_seed[k*MORSE_SEED_STRIDE+2] = bd.de;
                st.morse_seed[k*MORSE_SEED_STRIDE+3] = bd.r0;
                st.morse_seed[k*MORSE_SEED_STRIDE+4] = bd.alpha;
                st.n_morse_seed += 1;
            }
        }
    }

    // Angles
    if !angles.is_empty() {
        for (k, ang) in angles.iter().enumerate() {
            if k >= MAX_ANGLES { break; }
            st.angles[k*ANGLE_STRIDE  ] = ang.c as f64;
            st.angles[k*ANGLE_STRIDE+1] = ang.j as f64;
            st.angles[k*ANGLE_STRIDE+2] = ang.k as f64;
            st.angles[k*ANGLE_STRIDE+3] = ang.cos0;
            st.angles[k*ANGLE_STRIDE+4] = ang.sin2;
            st.angles[k*ANGLE_STRIDE+5] = ang.kt;
            st.angles[k*ANGLE_STRIDE+6] = ang.r0ba;
            st.angles[k*ANGLE_STRIDE+7] = ang.r0bc;
        }
        st.n_angles = angles.len().min(MAX_ANGLES);
    }
    // Formal_Charges from the fixed charges and the BO_Graph (D9). Read only
    // by the Charge_Model, so other presets are unchanged.
    crate::physics::qeq::assign_formal(st);
    // Atom_Composition of every atom (subatomic D2, Req 2.1, 2.3): Natural_Mode
    // metadata from `el_idx`, the stored mass and the Formal_Charge fragments
    // just labelled, whether the Subatomic_Layer is on or off. It writes
    // `st.comp` only.
    crate::physics::composition::load_compositions(st, &placed, labels);
    // `sqe-*`: equilibrated split charges before frame 0 (no-op otherwise).
    crate::physics::sqe::initial_solve(st);
    // `eeqbc-*`: equilibrated EEQBC charges before frame 0 (no-op otherwise).
    crate::physics::eeqbc::initial_solve(st);
    // Subatomic_Layer on: the Decay_Engine's load-time β cache (task 3.2).
    if st.subatomic { crate::physics::decay::prepare(st); }
    // The scene's own Decay_Clock and Range_Scale (task 3.11); the CLI
    // `--decay-scale` / `--range-scale`, the Commands_File and the worker
    // commands still override them after the load.
    apply_scene_layer(st, def.id);
}

/// Approximate atom count for metadata (exact for Explicit, estimated for Fill).
fn n_atoms_hint(def: &SceneDef) -> usize {
    match &def.geometry {
        Geometry::Explicit{atoms,..} => atoms.len(),
        Geometry::Fill{components,..} => components.iter()
            .map(|c| crate::layout::parse_smiles(c.smiles).atoms.len() * c.count)
            .sum(),
        Geometry::Grid{species,n_total,..} => {
            let ratio_sum: usize = species.iter().map(|s| s.ratio).sum();
            species.iter().map(|s| {
                let count = (n_total * s.ratio + ratio_sum - 1) / ratio_sum;
                crate::layout::parse_smiles(s.smiles).atoms.len() * count
            }).sum()
        }
        Geometry::FillPlusFree{components,extra,extra_n,..} => {
            let base: usize = components.iter()
                .map(|c| crate::layout::parse_smiles(c.smiles).atoms.len() * c.count)
                .sum();
            base + ratio_atoms(extra, *extra_n)
        }
        Geometry::Bcc{species,cells,..} => ratio_atoms(species, 2 * cells * cells * cells),
        Geometry::Slab{nx,ny,solvent,n_solvent,..} => nx * ny + ratio_atoms(solvent, *n_solvent),
        Geometry::RockSalt{cells,..} => 8 * cells * cells * cells,
    }
}

/// Atoms in `n` molecules drawn from `species` by ratio (exact when every
/// species has the same size, otherwise an estimate).
fn ratio_atoms(species: &[Species], n: usize) -> usize {
    let ratio_sum: usize = species.iter().map(|s| s.ratio.max(1)).sum();
    if ratio_sum == 0 { return 0; }
    species.iter().map(|s| {
        crate::layout::parse_smiles(s.smiles).atoms.len() * n * s.ratio.max(1) / ratio_sum
    }).sum()
}

/// Return scene metadata as a JSON string for JS to read back.
pub fn scene_meta_json(id: &str) -> String {
    let def = match find_scene(id) {
        Some(d) => d,
        None => return "{}".into(),
    };
    let (ign_type, ign_frame, ign_temp_k, ign_mode, ign_el_a, ign_el_b, ign_energy) =
        match &def.ignition {
            Ignition::None => ("none", -1i64, -1.0f64, "", -1i64, -1i64, 0.0f64),
            Ignition::Thermal{temp_k} => ("thermal", -1, *temp_k, "", -1, -1, 0.0),
            Ignition::Spark{frame,mode,el_a,el_b,energy_kj} => {
                let m = match mode { InjMode::Photon=>"photon", InjMode::Discharge=>"discharge", InjMode::Collision=>"collision" };
                ("spark", *frame as i64, -1.0, m, *el_a as i64, *el_b as i64, *energy_kj)
            }
            Ignition::Photolysis{frame,el_a,el_b,energy_kj,..} =>
                ("photolysis", *frame as i64, -1.0, "photon", *el_a as i64, *el_b as i64, *energy_kj),
            Ignition::ThermalPulse{start,temp_k,..} => ("thermal_pulse", *start as i64, *temp_k, "", -1, -1, 0.0),
            // Task 3.32: "mode" is the spectrum, "el_a" the particle kind code,
            // "energy_kj" the mono energy in keV, "count" the burst and
            // "frames" the frames between bursts.
            Ignition::Beam(b) => ("beam", 0, -1.0, b.beam.spectrum.name(), b.beam.kind as i64, -1, b.beam.ke_kev),
        };
    let (ign_count, ign_frames) = match &def.ignition {
        Ignition::Photolysis{count,..} => (*count as i64, -1i64),
        Ignition::ThermalPulse{frames,..} => (-1, *frames as i64),
        Ignition::Beam(b) => (b.beam.count as i64, b.every as i64),
        _ => (-1, -1),
    };
    // A beam's point and direction (pm; zero: isotropic), so the page can
    // draw its emitter (task 3.33), and the radius of a beam with a width
    // (task 15.14; no key for a point source). No other ignition has these keys.
    let at = match &def.ignition {
        Ignition::Beam(b) => {
            let ([x, y, z], [dx, dy, dz]) = (b.beam.pos, b.beam.dir);
            let r = if b.radius_pm > 0.0 { format!(r#","radius":{}"#, b.radius_pm) } else { String::new() };
            format!(r#","pos":[{x},{y},{z}],"dir":[{dx},{dy},{dz}]{r}"#)
        }
        _ => String::new(),
    };
    format!(
        r#"{{"id":"{id}","bath_temp":{bt},"gamma":{g},"morse_scale":{ms},"width_pm":{w},"height_pm":{h},"depth_pm":{d},"pad_pm":{p},"k_iso":{ki},"n_atoms":{na},"ignition":{{"type":"{it}","frame":{ifr},"temp_k":{itk},"mode":"{im}","el_a":{iea},"el_b":{ieb},"energy_kj":{ienk},"count":{icnt},"frames":{ifrs}{at}}}}}"#,
        id=def.id, bt=def.bath_temp, g=def.gamma, ms=def.morse_scale,
        w=def.width_pm, h=def.height_pm, d=def.depth_pm, p=def.pad_pm,
        ki=def.k_iso, na=n_atoms_hint(def),
        it=ign_type, ifr=ign_frame, itk=ign_temp_k, im=ign_mode,
        iea=ign_el_a, ieb=ign_el_b, ienk=ign_energy, icnt=ign_count, ifrs=ign_frames,
    )
}
