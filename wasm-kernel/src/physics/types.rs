// QAS physics — constants, data structures, and pure math helpers.

pub const ATOM_STRIDE:  usize = 14;
pub const BOND_STRIDE:  usize = 7;
pub const PAIR_STRIDE:  usize = 7;
pub const EL_STRIDE:    usize = 6;
pub const REAX_STRIDE:  usize = 3;
pub const ANGLE_STRIDE: usize = 8;
pub const EVENT_STRIDE: usize = 3;

pub const DT:           f64 = 0.25;
pub const N_SUB:        usize = 6;
pub const C1_DEFAULT:   f64 = 0.98757860;
pub const C2_DEFAULT:   f64 = 0.15713108;
pub const R_GAS:        f64 = 0.0083144626;
pub const K_COUL:       f64 = 138_935.458;
pub const C_LIGHT:      f64 = 299.792;
pub const F_MAX:        f64 = 150.0;
pub const ABO:          f64 = 3.5;
pub const BO_ON:        f64 = 0.15;  // physics bond threshold: exclusion, LEPS free-atom check
// BO_OFF removed — no Schmitt trigger. Bond list is computed from BO > BO_REPORT each frame.

pub const MAX_ATOMS:    usize = 512;
pub const MAX_BONDS:    usize = 1024;
pub const MAX_ANGLES:   usize = 2048;
pub const MAX_EVENTS:   usize = 256;
pub const N_ELEMENTS:   usize = 16;
pub const MORSE_SEED_STRIDE: usize = 5; // i, j, de, r0, alpha

// ── Cell list ─────────────────────────────────────────────────────────────────
pub const R_CUT: f64 = 800.0; // pm — global pair cutoff

pub struct CellList {
    pub nx: usize, pub ny: usize, pub nz: usize,
    pub head: Vec<i32>,
    pub next: Vec<i32>,
    pub cell_of: Vec<i32>,
    pub seen: Vec<u64>,
}

impl CellList {
    pub fn new() -> Self {
        CellList {
            nx: 1, ny: 1, nz: 1,
            head: vec![-1i32; 64],
            next: vec![-1i32; MAX_ATOMS],
            cell_of: vec![-1i32; MAX_ATOMS],
            seen: vec![0u64; MAX_ATOMS * (MAX_ATOMS / 64)],
        }
    }

    pub fn rebuild_from(&mut self, atoms: &[f64], slots: &[usize], w: f64, h: f64, depth_pm: f64) {
        let ew = w.max(R_CUT);
        let eh = h.max(R_CUT);
        let d  = if depth_pm > 0.0 { depth_pm.max(R_CUT) } else { R_CUT };
        self.nx = (ew / R_CUT).ceil() as usize;
        self.ny = (eh / R_CUT).ceil() as usize;
        self.nz = (d  / R_CUT).ceil() as usize;
        let ncells = self.nx * self.ny * self.nz;
        if self.head.len() < ncells { self.head.resize(ncells, -1); }
        for c in &mut self.head[..ncells] { *c = -1; }
        for &i in slots {
            let cx = ((atoms[i*ATOM_STRIDE  ].rem_euclid(ew)) / R_CUT) as usize;
            let cy = ((atoms[i*ATOM_STRIDE+1].rem_euclid(eh)) / R_CUT) as usize;
            let cz = if depth_pm > 0.0 {
                (((atoms[i*ATOM_STRIDE+2] + d*0.5).rem_euclid(d)) / R_CUT) as usize
            } else { 0 };
            let cx = cx.min(self.nx - 1);
            let cy = cy.min(self.ny - 1);
            let cz = cz.min(self.nz - 1);
            let cell = cx + cy * self.nx + cz * self.nx * self.ny;
            self.next[i] = self.head[cell];
            self.head[cell] = i as i32;
            self.cell_of[i] = cell as i32;
        }
    }
}

// ── State ─────────────────────────────────────────────────────────────────────
pub struct State {
    pub atoms:        Vec<f64>,
    pub reax:         Vec<f64>,
    pub active:       Vec<bool>,
    pub n_atoms:      usize,
    pub slots:        Vec<usize>,
    pub bonds:        Vec<f64>,
    pub n_bonds:      usize,
    pub angles:       Vec<f64>,
    pub n_angles:     usize,
    pub angles_dirty: bool,
    pub pair_table:   Vec<f64>,
    pub el_table:     Vec<f64>,
    pub el_idx:       Vec<usize>,
    pub cooldowns:    Vec<u32>,
    pub drag_slot:    Option<usize>,
    pub drag_x:       f64,
    pub drag_y:       f64,
    pub width_pm:     f64,
    pub height_pm:    f64,
    pub pad_pm:       f64,
    pub depth_pm:     f64,
    /// Isotropic confinement toward domain center (kJ/mol/pm²). 0 = pure PBC.
    pub k_iso:        f64,
    pub bath_temp:    f64,
    pub morse_scale:  f64,
    pub gamma:        f64,
    pub c1:           f64,
    pub c2:           f64,
    pub frame_count:  u64,
    pub events:       Vec<i32>,
    pub n_events:     usize,
    pub positions:    Vec<f64>,
    pub spark_cooldown:   u32,
    pub spark_ke_thresh:  f64,
    pub cell_list:    CellList,
    /// Per-atom-pair Morse override: [i, j, de, r0, alpha] × n_morse_seed.
    /// Written at scene load; never cleared by compute_bond_list.
    pub morse_seed:   Vec<f64>,
    pub n_morse_seed: usize,
}

impl State {
    pub fn new() -> Self {
        State {
            atoms:      vec![0.0; MAX_ATOMS * ATOM_STRIDE],
            reax:       vec![0.0; MAX_ATOMS * REAX_STRIDE],
            active:     vec![false; MAX_ATOMS],
            n_atoms:    0,
            slots:      Vec::with_capacity(MAX_ATOMS),
            bonds:      vec![0.0; MAX_BONDS * BOND_STRIDE],
            n_bonds:    0,
            angles:     vec![0.0; MAX_ANGLES * ANGLE_STRIDE],
            n_angles:   0,
            angles_dirty: false,
            pair_table: vec![0.0; N_ELEMENTS * N_ELEMENTS * PAIR_STRIDE],
            el_table:   vec![0.0; N_ELEMENTS * EL_STRIDE],
            el_idx:     vec![0usize; MAX_ATOMS],
            cooldowns:  vec![0u32; MAX_ATOMS],
            drag_slot:  None,
            drag_x:     0.0,
            drag_y:     0.0,
            width_pm:   2000.0,
            height_pm:  1200.0,
            pad_pm:     75.0,
            depth_pm:   600.0,
            k_iso:      0.0,
            bath_temp:  298.0,
            morse_scale: 1.0,
            gamma:      0.30,
            c1:         (-0.30_f64 * DT).exp(),
            c2:         { let c1 = (-0.30_f64 * DT).exp(); (1.0 - c1*c1).sqrt() },
            frame_count: 0,
            events:     vec![0i32; MAX_EVENTS * EVENT_STRIDE],
            n_events:   0,
            positions:  vec![0.0; MAX_ATOMS * 3],
            spark_cooldown: 0,
            spark_ke_thresh: 0.0,
            cell_list:  CellList::new(),
            morse_seed:   vec![0.0; MAX_BONDS * MORSE_SEED_STRIDE],
            n_morse_seed: 0,
        }
    }

    pub fn rebuild_slots(&mut self) {
        self.slots.clear();
        for i in 0..MAX_ATOMS {
            if self.active[i] { self.slots.push(i); }
        }
        self.n_atoms = self.slots.len();
    }

    pub fn push_event(&mut self, si: usize, sj: usize, kind: i32) {
        if self.n_events >= MAX_EVENTS { return; }
        let b = self.n_events * EVENT_STRIDE;
        self.events[b]     = si as i32;
        self.events[b + 1] = sj as i32;
        self.events[b + 2] = kind;
        self.n_events += 1;
    }
}

// ── Pure math helpers ─────────────────────────────────────────────────────────

#[inline]
pub fn xorshift64(s: &mut u64) -> u64 {
    *s ^= *s << 13; *s ^= *s >> 7; *s ^= *s << 17; *s
}

#[inline]
pub fn normal(rng: &mut u64) -> f64 {
    let u1 = ((xorshift64(rng) >> 11) as f64 * (1.0 / (1u64 << 53) as f64)).max(1e-300);
    let u2 =  (xorshift64(rng) >> 11) as f64 * (1.0 / (1u64 << 53) as f64);
    (-2.0 * u1.ln()).sqrt() * (2.0 * std::f64::consts::PI * u2).cos()
}

#[inline]
pub fn bond_order_sigma(r: f64, r0: f64) -> f64 {
    if r <= r0 { return 1.0; }
    let cutoff = 2.4 * r0;
    if r >= cutoff { return 0.0; }
    let s = (r - r0) / r0;
    (-ABO * s * s).exp()
}

/// π component: ReaxFF BO_pi = exp(p_bo3 * (r/r_pi)^p_bo4). r_pi=0 → no π.
#[inline]
pub fn bond_order_pi(r: f64, r_pi: f64, p_bo3: f64, p_bo4: f64) -> f64 {
    if r_pi < 1.0 { return 0.0; }
    let x = (r / r_pi).powf(p_bo4);
    (p_bo3 * x).exp()
}

#[inline]
pub fn bond_order_total(r: f64, r0: f64, r_pi: f64, p_bo3: f64, p_bo4: f64) -> f64 {
    bond_order_sigma(r, r0) + bond_order_pi(r, r_pi, p_bo3, p_bo4)
}

/// Returns (de, r0, alpha, noble, r_pi, p_bo3, p_bo4)
pub fn pair_params(st: &State, ei: usize, ej: usize) -> (f64, f64, f64, bool, f64, f64, f64) {
    let (a, b) = if ei <= ej { (ei, ej) } else { (ej, ei) };
    let base  = (a * N_ELEMENTS + b) * PAIR_STRIDE;
    let de    = st.pair_table[base];
    let r0    = st.pair_table[base + 1];
    let alpha = st.pair_table[base + 2];
    let noble = st.pair_table[base + 3] > 0.5;
    let r_pi  = st.pair_table[base + 4];
    let p_bo3 = st.pair_table[base + 5];
    let p_bo4 = st.pair_table[base + 6];
    (de, r0, alpha, noble, r_pi, p_bo3, p_bo4)
}

/// Minimum-image displacement under PBC.
#[inline]
pub fn mic(dx: f64, dy: f64, dz: f64, w: f64, h: f64, d: f64) -> (f64, f64, f64) {
    let dx = dx - w * (dx / w).round();
    let dy = dy - h * (dy / h).round();
    let dz = if d > 0.0 { dz - d * (dz / d).round() } else { dz };
    (dx, dy, dz)
}

/// Look up per-atom-pair Morse override. Returns (de, r0, alpha) or None.
#[inline]
pub fn morse_override(st: &State, i: usize, j: usize) -> Option<(f64, f64, f64)> {
    let (a, b) = if i < j { (i, j) } else { (j, i) };
    for k in 0..st.n_morse_seed {
        let base = k * MORSE_SEED_STRIDE;
        let si = st.morse_seed[base  ] as usize;
        let sj = st.morse_seed[base+1] as usize;
        if si == a && sj == b {
            return Some((st.morse_seed[base+2], st.morse_seed[base+3], st.morse_seed[base+4]));
        }
    }
    None
}
