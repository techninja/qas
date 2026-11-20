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

// ── Element table (16 elements × 6 floats: lj_eps, lj_sig, reaxV, reaxKover, reaxCsat, maxBonds)
pub const EL_TABLE: [f64; 96] = [
    0.3,1.2e2,1.0,506.8,0.0634,1.0,   // H
    0.36,1.7e2,4.0,332.9,0.345,4.0,   // C
    0.5,1.55e2,3.0,418.4,0.2441,3.0,  // N
    0.65,1.52e2,2.0,485.7,0.278,2.0,  // O
    0.55,1.47e2,1.0,520.0,0.0833,1.0, // F
    0.5,2.27e2,1.0,140.0,0.3333,1.0,  // Na
    0.6,1.73e2,2.0,188.3,0.25,2.0,    // Mg
    0.8,1.8e2,3.0,439.3,0.2222,5.0,   // P
    0.9,1.8e2,2.0,469.2,0.0992,6.0,   // S
    1.06,1.75e2,1.0,380.0,0.1176,1.0, // Cl
    1.0,1.88e2,0.0,836.8,0.05,0.0,    // Ar
    0.55,2.75e2,1.0,125.5,0.3333,1.0, // K
    0.6,2.31e2,2.0,175.7,0.2857,2.0,  // Ca
    1.2,1.94e2,3.0,272.0,0.25,6.0,    // Fe
    1.3,1.85e2,1.0,380.0,0.1176,1.0,  // Br
    1.5,1.98e2,1.0,350.0,0.125,1.0,   // I
];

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
];

// ── Public API ────────────────────────────────────────────────────────────────

pub fn find_scene(id: &str) -> Option<&'static SceneDef> {
    SCENES.iter().find(|s| s.id == id)
}

/// Load a scene by id into State. Returns false if id unknown.
pub fn load_scene_by_id(st: &mut State, id: &str) -> bool {
    let def = match find_scene(id) { Some(d) => d, None => return false };
    load_scene_def(st, def);
    true
}

pub fn load_scene_def(st: &mut State, def: &SceneDef) {
    // Reset
    *st = State::new();

    // Tables
    let el_len = EL_TABLE.len().min(st.el_table.len());
    st.el_table[..el_len].copy_from_slice(&EL_TABLE[..el_len]);
    let pt_len = PAIR_TABLE.len().min(st.pair_table.len());
    st.pair_table[..pt_len].copy_from_slice(&PAIR_TABLE[..pt_len]);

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
                def.pad_pm, *min_sep_pm, *seed,
            );
            (&packed.atoms, &packed.bonds, &packed.angles)
        }
        Geometry::Grid{species,n_total,spacing_pm,seed} => {
            packed = crate::layout::grid_fill(
                species, *n_total, *spacing_pm,
                def.width_pm, def.height_pm, def.depth_pm,
                def.pad_pm, *seed,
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
        let b = (0..MAX_BONDS).find(|&k| k >= st.n_bonds || st.bonds[k*BOND_STRIDE+6] < 0.5).unwrap_or(0);
        st.bonds[b*BOND_STRIDE  ] = bd.i as f64;
        st.bonds[b*BOND_STRIDE+1] = bd.j as f64;
        st.bonds[b*BOND_STRIDE+2] = bd.de;
        st.bonds[b*BOND_STRIDE+3] = bd.r0;
        st.bonds[b*BOND_STRIDE+4] = bd.alpha;
        st.bonds[b*BOND_STRIDE+5] = 1.0;
        st.bonds[b*BOND_STRIDE+6] = 1.0;
        if b >= st.n_bonds { st.n_bonds = b + 1; }
        // Morse override if params differ from pair_table
        let ei = st.el_idx[bd.i]; let ej = st.el_idx[bd.j];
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
    }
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
