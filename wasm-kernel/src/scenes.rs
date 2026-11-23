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
            _ => (10, 1, 255, 255, 0.0),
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
    pub ignition:    Ignition,
    pub geometry:    Geometry,
}

// ── Element table (16 elements × 8 floats: lj_eps, lj_sig, reaxV, reaxKover, reaxCsat, maxBonds,
//    uffX1 (pm), uffD1 (kJ/mol)). The UFF columns are x_i (Å ×100) and D_i (kcal/mol ×4.184) from
//    Rappé et al., JACS 114, 10024 (1992), Table 1, and equal `uffX1`/`uffD1` in src/data/elements.js.
pub const EL_TABLE: [f64; 128] = [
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
];

/// Copy an element table into `dst` (stride `EL_STRIDE`). A table with the
/// pre-G1 stride of 6 (`N_ELEMENTS·6` values: legacy JSON scenes and fixtures)
/// is widened row by row, with the UFF columns taken from `EL_TABLE`; any
/// other length is copied as-is, truncated to `dst`.
pub fn copy_el_table(dst: &mut [f64], src: &[f64]) {
    if src.len() == N_ELEMENTS * EL_STRIDE_LEGACY {
        for e in 0..N_ELEMENTS.min(dst.len() / EL_STRIDE) {
            let (d, s) = (e * EL_STRIDE, e * EL_STRIDE_LEGACY);
            dst[d..d + EL_STRIDE_LEGACY].copy_from_slice(&src[s..s + EL_STRIDE_LEGACY]);
            dst[d + EL_STRIDE_LEGACY..d + EL_STRIDE]
                .copy_from_slice(&EL_TABLE[d + EL_STRIDE_LEGACY..d + EL_STRIDE]);
        }
        return;
    }
    let n = src.len().min(dst.len());
    dst[..n].copy_from_slice(&src[..n]);
}
// ── Pair table (16×16×7: De, r0, alpha, noble, r_pi, p_bo3, p_bo4)
// Generated from BOND_TABLE + PI_PARAMS in gen_scene.js — identical values.
pub const PAIR_TABLE: [f64; 1792] = include!("pair_table.inc");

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
// ── Catalog ───────────────────────────────────────────────────────────────────

pub static SCENES: &[SceneDef] = &[
    SceneDef{id:"water_sphere",bath_temp:200.0,gamma:0.30,morse_scale:1.0,
        width_pm:2000.0,height_pm:1200.0,depth_pm:800.0,pad_pm:75.0,k_iso:0.00005,
        ignition:Ignition::None,
        geometry:Geometry::Fill{components:WATER_SPHERE_COMPONENTS,min_sep_pm:200.0,seed:4}},
    SceneDef{id:"water_cluster",bath_temp:298.0,gamma:0.30,morse_scale:1.0,
        width_pm:2000.0,height_pm:1200.0,depth_pm:600.0,pad_pm:75.0,k_iso:0.0,
        ignition:Ignition::None,
        geometry:Geometry::Fill{components:WATER_CLUSTER_COMPONENTS,min_sep_pm:200.0,seed:4}},
    SceneDef{id:"hf_water",bath_temp:298.0,gamma:0.05,morse_scale:1.0,
        width_pm:2000.0,height_pm:1200.0,depth_pm:400.0,pad_pm:75.0,k_iso:0.0,
        ignition:Ignition::None,
        geometry:Geometry::Explicit{atoms:HF_WATER_ATOMS,bonds:HF_WATER_BONDS,angles:HF_WATER_ANGLES}},
    SceneDef{id:"h2_f2",bath_temp:298.0,gamma:0.05,morse_scale:1.0,
        width_pm:1400.0,height_pm:900.0,depth_pm:600.0,pad_pm:75.0,k_iso:0.0,
        ignition:Ignition::Spark{frame:40,mode:InjMode::Photon,el_a:4,el_b:4,energy_kj:250.0},
        geometry:Geometry::Grid{species:H2F2_SPECIES,n_total:8,spacing_pm:350.0,seed:11}},
    SceneDef{id:"nacl_water",bath_temp:298.0,gamma:0.05,morse_scale:1.0,
        width_pm:2000.0,height_pm:1200.0,depth_pm:400.0,pad_pm:75.0,k_iso:0.0,
        ignition:Ignition::None,
        geometry:Geometry::Explicit{atoms:NACL_WATER_ATOMS,bonds:NACL_WATER_BONDS,angles:NACL_WATER_ANGLES}},
    SceneDef{id:"isotope_ch4",bath_temp:298.0,gamma:0.05,morse_scale:1.0,
        width_pm:2000.0,height_pm:1200.0,depth_pm:400.0,pad_pm:75.0,k_iso:0.0,
        ignition:Ignition::None,
        geometry:Geometry::Explicit{atoms:ISOTOPE_CH4_ATOMS,bonds:ISOTOPE_CH4_BONDS,angles:ISOTOPE_CH4_ANGLES}},
    SceneDef{id:"knallgas",bath_temp:298.0,gamma:0.005,morse_scale:1.0,
        width_pm:1800.0,height_pm:1200.0,depth_pm:800.0,pad_pm:75.0,k_iso:0.0,
        ignition:Ignition::Spark{frame:10,mode:InjMode::Photon,el_a:3,el_b:3,energy_kj:600.0},
        geometry:Geometry::Grid{species:KNALLGAS_SPECIES,n_total:12,spacing_pm:420.0,seed:11}},
    SceneDef{id:"methane_burn",bath_temp:298.0,gamma:0.05,morse_scale:1.0,
        width_pm:2000.0,height_pm:1200.0,depth_pm:600.0,pad_pm:75.0,k_iso:0.0,
        ignition:Ignition::Spark{frame:10,mode:InjMode::Discharge,el_a:255,el_b:255,energy_kj:0.0},
        geometry:Geometry::Grid{species:METHANE_BURN_SPECIES,n_total:12,spacing_pm:400.0,seed:5}},
    SceneDef{id:"neutralization",bath_temp:298.0,gamma:0.05,morse_scale:1.0,
        width_pm:2000.0,height_pm:1200.0,depth_pm:400.0,pad_pm:75.0,k_iso:0.0,
        ignition:Ignition::Spark{frame:10,mode:InjMode::Discharge,el_a:255,el_b:255,energy_kj:0.0},
        geometry:Geometry::Explicit{atoms:NEUTRALIZATION_ATOMS,bonds:NEUTRALIZATION_BONDS,angles:NEUTRALIZATION_ANGLES}},
    SceneDef{id:"sodium_water",bath_temp:298.0,gamma:0.05,morse_scale:1.0,
        width_pm:2000.0,height_pm:1200.0,depth_pm:400.0,pad_pm:75.0,k_iso:0.0,
        ignition:Ignition::Spark{frame:10,mode:InjMode::Discharge,el_a:255,el_b:255,energy_kj:0.0},
        geometry:Geometry::Explicit{atoms:SODIUM_WATER_ATOMS,bonds:SODIUM_WATER_BONDS,angles:SODIUM_WATER_ANGLES}},
    SceneDef{id:"peroxide_decomp",bath_temp:220.0,gamma:0.05,morse_scale:1.0,
        width_pm:2000.0,height_pm:1200.0,depth_pm:600.0,pad_pm:75.0,k_iso:0.0,
        ignition:Ignition::Thermal{temp_k:450.0},
        geometry:Geometry::Fill{components:PEROXIDE_COMPONENTS,min_sep_pm:150.0,seed:6}},
    // water_cluster layout (same box, components, seed) plus 8 Ar (T6 gate).
    SceneDef{id:"argon_water",bath_temp:298.0,gamma:0.30,morse_scale:1.0,
        width_pm:2000.0,height_pm:1200.0,depth_pm:600.0,pad_pm:75.0,k_iso:0.0,
        ignition:Ignition::None,
        geometry:Geometry::FillPlusFree{components:WATER_CLUSTER_COMPONENTS,min_sep_pm:200.0,seed:4,
            extra:ARGON_SPECIES,extra_n:8,spacing_pm:400.0}},
    // 64 Ar in a 3200 pm cube (4 cells/axis, a multiple of R_CUT): ≈ 512 Å³
    // per atom, a dilute gas at 298 K (T14 runs it at 77 K).
    SceneDef{id:"argon_cluster",bath_temp:298.0,gamma:0.05,morse_scale:1.0,
        width_pm:3200.0,height_pm:3200.0,depth_pm:3200.0,pad_pm:150.0,k_iso:0.0,
        ignition:Ignition::None,
        geometry:Geometry::Fill{components:ARGON_CLUSTER_COMPONENTS,min_sep_pm:300.0,seed:7}},
    // 128 H₂O in a 1564 pm periodic cube (≈ 1 g/cm³), 2 cells/axis.
    SceneDef{id:"water_liquid",bath_temp:298.0,gamma:0.05,morse_scale:1.0,
        width_pm:1564.0,height_pm:1564.0,depth_pm:1564.0,pad_pm:0.0,k_iso:0.0,
        ignition:Ignition::None,
        geometry:Geometry::Bcc{species:WATER_LIQUID_SPECIES,cells:4,seed:8}},
    // 64 H₂ + 32 O₂ in a 2400 pm periodic cube (3 cells/axis, a multiple of
    // 800 pm, avoids G18). Same number density as knallgas (13.9 atoms/nm³):
    // a real stoichiometric gas at 298 K (≈ 0.025 molecules/nm³) is far too
    // sparse to react in feasible frames. γ = 0.02 fs⁻¹ to a 298 K bath
    // removes the heat of reaction (24.2 findings); same photon O–O spark.
    SceneDef{id:"knallgas_3d",bath_temp:298.0,gamma:0.02,morse_scale:1.0,
        width_pm:2400.0,height_pm:2400.0,depth_pm:2400.0,pad_pm:100.0,k_iso:0.0,
        ignition:Ignition::Spark{frame:10,mode:InjMode::Photon,el_a:3,el_b:3,energy_kj:600.0},
        geometry:Geometry::Fill{components:KNALLGAS_3D_COMPONENTS,min_sep_pm:200.0,seed:24}},
];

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

/// The catalog layout seed of a scene; `None` for explicit geometry.
pub fn layout_seed(def: &SceneDef) -> Option<u64> {
    match &def.geometry {
        Geometry::Explicit{..} => None,
        Geometry::Fill{seed,..} | Geometry::Grid{seed,..}
        | Geometry::FillPlusFree{seed,..} | Geometry::Bcc{seed,..} => Some(*seed),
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
    let (atoms, bonds, angles): (&[A], &[B], &[Ang]) = match &def.geometry {
        Geometry::Explicit{atoms,bonds,angles} => (atoms, bonds, angles),
        Geometry::Fill{components,min_sep_pm,seed} => {
            packed = crate::layout::pack_fill(
                components,
                def.width_pm, def.height_pm, def.depth_pm,
                def.pad_pm, *min_sep_pm, seed_override.unwrap_or(*seed),
            );
            (&packed.atoms, &packed.bonds, &packed.angles)
        }
        Geometry::Grid{species,n_total,spacing_pm,seed} => {
            packed = crate::layout::grid_fill(
                species, *n_total, *spacing_pm,
                def.width_pm, def.height_pm, def.depth_pm,
                def.pad_pm, seed_override.unwrap_or(*seed),
            );
            (&packed.atoms, &packed.bonds, &packed.angles)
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
            (&packed.atoms, &packed.bonds, &packed.angles)
        }
        Geometry::Bcc{species,cells,seed} => {
            packed = crate::layout::bcc_fill(
                species, *cells,
                def.width_pm, def.height_pm, def.depth_pm,
                def.pad_pm, seed_override.unwrap_or(*seed),
            );
            (&packed.atoms, &packed.bonds, &packed.angles)
        }
    };

    // Atoms
    for a in atoms {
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
        };
    format!(
        r#"{{"id":"{id}","bath_temp":{bt},"gamma":{g},"morse_scale":{ms},"width_pm":{w},"height_pm":{h},"depth_pm":{d},"pad_pm":{p},"k_iso":{ki},"n_atoms":{na},"ignition":{{"type":"{it}","frame":{ifr},"temp_k":{itk},"mode":"{im}","el_a":{iea},"el_b":{ieb},"energy_kj":{ienk}}}}}"#,
        id=def.id, bt=def.bath_temp, g=def.gamma, ms=def.morse_scale,
        w=def.width_pm, h=def.height_pm, d=def.depth_pm, p=def.pad_pm,
        ki=def.k_iso, na=n_atoms_hint(def),
        it=ign_type, ifr=ign_frame, itk=ign_temp_k, im=ign_mode,
        iea=ign_el_a, ieb=ign_el_b, ienk=ign_energy,
    )
}
