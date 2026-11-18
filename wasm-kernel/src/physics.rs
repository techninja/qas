// QAS physics core — shared between Wasm API and CLI binary.

pub const ATOM_STRIDE:  usize = 14;
pub const BOND_STRIDE:  usize = 7;
pub const PAIR_STRIDE:  usize = 4;
pub const EL_STRIDE:    usize = 6;
pub const REAX_STRIDE:  usize = 3;
pub const ANGLE_STRIDE: usize = 6;
pub const EVENT_STRIDE: usize = 3;

pub const DT:      f64 = 0.25;
pub const N_SUB:   usize = 6;
// C1/C2 are now per-State (runtime γ). These defaults match γ=0.05 fs⁻¹.
pub const C1_DEFAULT: f64 = 0.98757860;
pub const C2_DEFAULT: f64 = 0.15713108;
pub const R_GAS:   f64 = 0.0083144626;
pub const K_COUL:  f64 = 138_935.458;
pub const C_LIGHT: f64 = 299.792;
pub const F_MAX:   f64 = 150.0;
pub const ABO:     f64 = 3.5;
pub const BO_ON:   f64 = 0.15;
pub const BO_OFF:  f64 = 0.005; // bonds break at r>2.23*r0 — prevents premature thermal dissociation

pub const MAX_ATOMS:  usize = 512;
pub const MAX_BONDS:  usize = 1024;
pub const MAX_ANGLES: usize = 2048;
pub const MAX_EVENTS: usize = 256;
pub const N_ELEMENTS: usize = 16;

// ── Cell list ─────────────────────────────────────────────────────────────────
// Linked-list cell decomposition. R_CUT covers LJ (sig*3.5 ≤ 794pm) and
// Morse (2.4*r0 ≤ 480pm). Cells are R_CUT-sized cubes; each atom lives in
// exactly one cell. Neighbor search visits the 3³=27 surrounding cells.
// For N=500 in a 2000×1200×600 domain: ~3×2×1 = 6 cells → ~83 atoms/cell.
// Rebuild is O(N); pair search is O(N × avg_neighbors) ≈ O(N) for sparse.
pub const R_CUT: f64 = 800.0; // pm — global pair cutoff

pub struct CellList {
    pub nx: usize, pub ny: usize, pub nz: usize,
    pub head: Vec<i32>,
    pub next: Vec<i32>,
    pub cell_of: Vec<i32>,
    seen: Vec<u64>,  // dedup bitset for cell_pair_list, reused across calls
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

    /// Rebuild from current atom positions. Called once per frame via rebuild_from.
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

/// 3D harmonic trap — optical tweezer / magnetic trap analog.
/// Confines atoms near (cx, cy, cz) with independent xy and z stiffness.
/// k_xy/k_z in kJ/mol/pm². g_xy/g_z are velocity damping coefficients.
/// Period for H at k=0.001: T = 2π/√(k/m) = 2π/√(0.001) ≈ 199 fs.
/// Period for H at k=0.02 (z): T ≈ 44 fs.
#[derive(Clone, Copy)]
pub struct Trap {
    pub cx:   f64,  // pm
    pub cy:   f64,
    pub cz:   f64,
    pub k_xy: f64,  // kJ/mol/pm² — xy stiffness (soft: 0.001, off: 0.0)
    pub k_z:  f64,  // kJ/mol/pm² — z stiffness (keep near plane: 0.02)
    pub g_xy: f64,  // velocity damping in xy (usually 0 — thermostat handles it)
    pub g_z:  f64,  // velocity damping in z (light: 0.03)
}

impl Trap {
    pub fn default_for(width: f64, height: f64) -> Self {
        Trap { cx: width*0.5, cy: height*0.5, cz: 0.0,
               k_xy: 0.0, k_z: 0.02, g_xy: 0.0, g_z: 0.03 }
    }
}

pub struct State {
    pub atoms:      Vec<f64>,
    pub reax:       Vec<f64>,
    pub active:     Vec<bool>,
    pub n_atoms:    usize,
    pub slots:      Vec<usize>,
    pub bonds:      Vec<f64>,
    pub n_bonds:    usize,
    pub angles:     Vec<f64>,
    pub n_angles:   usize,
    pub angles_dirty: bool,
    pub pair_table: Vec<f64>,
    pub el_table:   Vec<f64>,
    pub el_idx:     Vec<usize>,
    pub cooldowns:  Vec<u32>,
    pub drag_slot:  Option<usize>,
    pub drag_x:     f64,
    pub drag_y:     f64,
    pub width_pm:   f64,
    pub height_pm:  f64,
    pub pad_pm:     f64,
    pub depth_pm:   f64,
    pub trap:        Trap,
    pub bath_temp:  f64,
    pub morse_scale: f64,
    pub gamma:       f64,
    pub c1:          f64,
    pub c2:          f64,
    pub frame_count: u64,
    pub events:     Vec<i32>,
    pub n_events:   usize,
    pub positions:  Vec<f64>,
    pub spark_cooldown: u32,
    pub spark_ke_thresh: f64,
    pub cell_list:  CellList,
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
            trap:        Trap::default_for(2000.0, 1200.0),  // default z-domain: 600pm ≈ 3× O-H bond length
            bath_temp:  298.0,
            morse_scale: 1.0,
            gamma:       0.30,
            c1:          (-0.30_f64 * DT).exp(),
            c2:          { let c1 = (-0.30_f64 * DT).exp(); (1.0 - c1*c1).sqrt() },
            frame_count: 0,
            events:     vec![0i32; MAX_EVENTS * EVENT_STRIDE],
            n_events:   0,
            positions:  vec![0.0; MAX_ATOMS * 3],
            spark_cooldown: 0,
            spark_ke_thresh: 0.0,
            cell_list: CellList::new(),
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
pub fn bond_order(r: f64, r0: f64) -> f64 {
    if r <= r0 { return 1.0; }
    let cutoff = 2.4 * r0;
    if r >= cutoff { return 0.0; }
    let s = (r - r0) / r0;
    (-ABO * s * s).exp()
}

pub fn pair_params(st: &State, ei: usize, ej: usize) -> (f64, f64, f64, bool) {
    let (a, b) = if ei <= ej { (ei, ej) } else { (ej, ei) };
    let base = (a * N_ELEMENTS + b) * PAIR_STRIDE;
    let de    = st.pair_table[base];
    let r0    = st.pair_table[base + 1];
    let alpha = st.pair_table[base + 2];
    let noble = st.pair_table[base + 3] > 0.5;
    (de, r0, alpha, noble)
}

/// Minimum-image displacement under PBC: returns (dx, dy, dz) using nearest periodic image.
#[inline]
fn mic(dx: f64, dy: f64, dz: f64, w: f64, h: f64, d: f64) -> (f64, f64, f64) {
    let dx = dx - w * (dx / w).round();
    let dy = dy - h * (dy / h).round();
    let dz = if d > 0.0 { dz - d * (dz / d).round() } else { dz };
    (dx, dy, dz)
}

pub fn accumulate_forces(st: &mut State) {
    let n = st.n_atoms;
    let slots = st.slots.clone();

    // 3D harmonic trap — optical tweezer analog.
    // F = -k*(r - r_center) - g*v  per axis, independently tunable.
    // k_xy=0 = free in xy (PBC handles confinement); k_z=0.02 keeps atoms near viewing plane.
    // g_z damps z drift without the thermostat fighting it.
    let trap = st.trap;
    for &i in &slots {
        let m  = st.atoms[i*ATOM_STRIDE+9];
        let dx = st.atoms[i*ATOM_STRIDE  ] - trap.cx;
        let dy = st.atoms[i*ATOM_STRIDE+1] - trap.cy;
        let z  = st.atoms[i*ATOM_STRIDE+2] - trap.cz;
        let vx = st.atoms[i*ATOM_STRIDE+3];
        let vy = st.atoms[i*ATOM_STRIDE+4];
        let vz = st.atoms[i*ATOM_STRIDE+5];
        st.atoms[i*ATOM_STRIDE+6] += m * (-(trap.k_xy * dx + trap.g_xy * vx));
        st.atoms[i*ATOM_STRIDE+7] += m * (-(trap.k_xy * dy + trap.g_xy * vy));
        st.atoms[i*ATOM_STRIDE+8] += m * (-(trap.k_z  * z  + trap.g_z  * vz));
    }

    let mut bo_sum = vec![0.0f64; MAX_ATOMS];

    // ── Special-bonds exclusion list (LAMMPS principle) ───────────────────────
    // 1-2: latched bonded pairs → zero LJ + zero Coulomb (handled by Morse).
    // 1-3: pairs sharing a common bonded neighbor → zero LJ (angle geometry).
    // Stored as a flat bitset: excl[i] has bit j set if (i,j) is excluded.
    // MAX_ATOMS=512 → 512/64 = 8 u64 words per atom → 512*8 = 4096 u64 total.
    const WORDS: usize = MAX_ATOMS / 64;
    let mut excl = vec![0u64; MAX_ATOMS * WORDS];
    let excl_set   = |excl: &mut Vec<u64>, a: usize, b: usize| {
        excl[a * WORDS + b/64] |= 1u64 << (b & 63);
        excl[b * WORDS + a/64] |= 1u64 << (a & 63);
    };
    let excl_test  = |excl: &Vec<u64>, a: usize, b: usize| -> bool {
        excl[a * WORDS + b/64] & (1u64 << (b & 63)) != 0
    };
    for b in 0..st.n_bonds {
        if st.bonds[b*BOND_STRIDE+6] < 0.5 || st.bonds[b*BOND_STRIDE+5] < 0.5 { continue; }
        let bi = st.bonds[b*BOND_STRIDE  ] as usize;
        let bj = st.bonds[b*BOND_STRIDE+1] as usize;
        excl_set(&mut excl, bi, bj); // 1-2
        // 1-3: all other bonds sharing bi or bj
        for c in 0..st.n_bonds {
            if c == b { continue; }
            if st.bonds[c*BOND_STRIDE+6] < 0.5 || st.bonds[c*BOND_STRIDE+5] < 0.5 { continue; }
            let ci = st.bonds[c*BOND_STRIDE  ] as usize;
            let cj = st.bonds[c*BOND_STRIDE+1] as usize;
            if ci == bi { excl_set(&mut excl, cj, bj); }
            else if cj == bi { excl_set(&mut excl, ci, bj); }
            if ci == bj { excl_set(&mut excl, cj, bi); }
            else if cj == bj { excl_set(&mut excl, ci, bi); }
        }
    }

    // Pair list from cell list — rebuilt here since accumulate_forces is called
    // 12× per frame (2× per BAOAB substep × 6 substeps) and positions change each call.
    let pair_list = {
        let (w, h, d) = (st.width_pm, st.height_pm, st.depth_pm);
        st.cell_list.rebuild_from(&st.atoms, &st.slots, w, h, d);
        cell_pair_list(st)
    };

    for &(i, j) in &pair_list {
        let ei = st.el_idx[i]; let ej = st.el_idx[j];
        let (de, r0, al, noble) = pair_params(st, ei, ej);

        let dx_raw = st.atoms[j*ATOM_STRIDE  ] - st.atoms[i*ATOM_STRIDE  ];
        let dy_raw = st.atoms[j*ATOM_STRIDE+1] - st.atoms[i*ATOM_STRIDE+1];
        let dz = st.atoms[j*ATOM_STRIDE+2] - st.atoms[i*ATOM_STRIDE+2];
        let (dx, dy, dz) = mic(dx_raw, dy_raw, dz, st.width_pm, st.height_pm, st.depth_pm);
        let r2 = (dx*dx + dy*dy + dz*dz).max(1.0);
        let r  = r2.sqrt();
        let nx = dx/r; let ny = dy/r; let nz = dz/r;

        let bo = if noble { 0.0 } else { bond_order(r, r0) };
        bo_sum[i] += bo; bo_sum[j] += bo;

        let excluded = excl_test(&excl, i, j);

        let al_pm = al / 100.0;
        let f_morse = if bo > 1e-6 {
            let u  = (al_pm * (r - r0)).max(-1.15);
            let eu = (-u).exp();
            (2.0 * al_pm * de * st.morse_scale * eu * (eu - bo)).clamp(-F_MAX, F_MAX)
        } else { 0.0 };

        let lj_w = if excluded || bo >= BO_ON { 0.0 } else { 1.0 - bo };
        let eps_i = st.atoms[i*ATOM_STRIDE+11]; let eps_j = st.atoms[j*ATOM_STRIDE+11];
        let sig_i = st.atoms[i*ATOM_STRIDE+12]; let sig_j = st.atoms[j*ATOM_STRIDE+12];
        let sig_ij = (sig_i + sig_j) * 0.5;
        let eps_ij = (eps_i * eps_j).sqrt();
        let f_lj = if lj_w > 0.0 && r < sig_ij * 3.5 {
            let safe = r.max(sig_ij * 0.7);
            let sr = sig_ij / safe; let sr6 = sr.powi(6);
            ((4.0 * eps_ij / safe) * (12.0*sr6*sr6 - 6.0*sr6) * lj_w).clamp(-F_MAX, F_MAX)
        } else { 0.0 };

        let f_pair = (-f_morse + f_lj).clamp(-F_MAX, F_MAX);
        st.atoms[i*ATOM_STRIDE+6] += nx*f_pair; st.atoms[i*ATOM_STRIDE+7] += ny*f_pair; st.atoms[i*ATOM_STRIDE+8] += nz*f_pair;
        st.atoms[j*ATOM_STRIDE+6] -= nx*f_pair; st.atoms[j*ATOM_STRIDE+7] -= ny*f_pair; st.atoms[j*ATOM_STRIDE+8] -= nz*f_pair;

        let qi = st.atoms[i*ATOM_STRIDE+10]; let qj = st.atoms[j*ATOM_STRIDE+10];
        let is_12 = (0..st.n_bonds).any(|b| {
            st.bonds[b*BOND_STRIDE+6] > 0.5 && st.bonds[b*BOND_STRIDE+5] > 0.5 && {
                let bi = st.bonds[b*BOND_STRIDE  ] as usize;
                let bj = st.bonds[b*BOND_STRIDE+1] as usize;
                (bi==i && bj==j) || (bi==j && bj==i)
            }
        });
        if qi != 0.0 && qj != 0.0 && !is_12 {
            let f_c = (-(K_COUL * qi * qj) / ((r2 + 400.0) * r)).clamp(-F_MAX, F_MAX);
            st.atoms[i*ATOM_STRIDE+6] += nx*f_c; st.atoms[i*ATOM_STRIDE+7] += ny*f_c; st.atoms[i*ATOM_STRIDE+8] += nz*f_c;
            st.atoms[j*ATOM_STRIDE+6] -= nx*f_c; st.atoms[j*ATOM_STRIDE+7] -= ny*f_c; st.atoms[j*ATOM_STRIDE+8] -= nz*f_c;
        }
    }

    for &(i, j) in &pair_list {
        let ei = st.el_idx[i]; let ej = st.el_idx[j];
        let (_, r0, _, noble) = pair_params(st, ei, ej);
        if noble { continue; }

        let dx_raw = st.atoms[j*ATOM_STRIDE  ] - st.atoms[i*ATOM_STRIDE  ];
        let dy_raw = st.atoms[j*ATOM_STRIDE+1] - st.atoms[i*ATOM_STRIDE+1];
        let dz = st.atoms[j*ATOM_STRIDE+2] - st.atoms[i*ATOM_STRIDE+2];
        let (dx, dy, dz) = mic(dx_raw, dy_raw, dz, st.width_pm, st.height_pm, st.depth_pm);
        let r  = (dx*dx + dy*dy + dz*dz).sqrt().max(1.0);
        let nx = dx/r; let ny = dy/r; let nz = dz/r;

        let bo = bond_order(r, r0);
        if bo < 1e-4 { continue; }

        let dbo_dr = if r <= r0 { 0.0 } else {
            let s = (r - r0) / r0;
            -2.0 * ABO * s / r0 * bo
        };

        let vi_i  = st.reax[i*REAX_STRIDE  ]; let ko_i = st.reax[i*REAX_STRIDE+1]; let cs_i = st.reax[i*REAX_STRIDE+2];
        let vi_j  = st.reax[j*REAX_STRIDE  ]; let ko_j = st.reax[j*REAX_STRIDE+1]; let cs_j = st.reax[j*REAX_STRIDE+2];
        let di = (bo_sum[i] - vi_i).max(0.0);
        let dj = (bo_sum[j] - vi_j).max(0.0);
        let dv_i = if di > 1e-6 { ko_i * di * (2.0 + cs_i*di) / (1.0 + cs_i*di).powi(2) } else { 0.0 };
        let dv_j = if dj > 1e-6 { ko_j * dj * (2.0 + cs_j*dj) / (1.0 + cs_j*dj).powi(2) } else { 0.0 };

        let f_over = ((dv_i + dv_j) * dbo_dr).clamp(-F_MAX, F_MAX);
        st.atoms[i*ATOM_STRIDE+6] += nx*f_over; st.atoms[i*ATOM_STRIDE+7] += ny*f_over; st.atoms[i*ATOM_STRIDE+8] += nz*f_over;
        st.atoms[j*ATOM_STRIDE+6] -= nx*f_over; st.atoms[j*ATOM_STRIDE+7] -= ny*f_over; st.atoms[j*ATOM_STRIDE+8] -= nz*f_over;
    }

    // ── 3D-LEPS exchange surface (Sato 1955 + angle-dependent Ks) ─────────────────────
    // For each triplet (A, B-C) where B-C is a latched bond and A is a free
    // radical within Morse range of B: compute the LEPS 3-body perturbation
    // and add gradient forces. Enables H·+O=O→HO·+O·, O·+H-H→OH·+H·, etc.
    // Doc ref: docs/physics-engine.md “3D-LEPS Exchange Surface”
    {
        // Sato parameters keyed by central-atom element index (EL_ORDER)
        // (Ks0, Ks_ang, cos_ts) from physics-engine.md table
        let sato = |el: usize| -> (f64, f64, f64) {
            match el {
                0 => (0.15, 0.08, -1.0000),  // H  back-attack 180°
                1 => (0.18, 0.25, -0.3333),  // C  sp3 109.5°
                2 => (0.18, 0.25, -0.2870),  // N  sp3 107°
                3 => (0.18, 0.25, -0.2505),  // O  sp3 104.5°
                _ => (0.00, 0.00,  0.0000),  // no LEPS
            }
        };

        // Q and J integrals + dJ/dr for one pair, given Ks
        let qj = |de: f64, al_pm: f64, r: f64, r0: f64, ks: f64| -> (f64, f64, f64) {
            let u  = (al_pm * (r - r0)).max(-1.15);
            let x  = (-u).exp();
            let vm = de * (x*x - 2.0*x);
            let vt = 0.5 * de * (x*x + 2.0*x);
            let d  = 2.0 * (1.0 + ks);
            let q  = ((1.0+ks)*vm + (1.0-ks)*vt) / d;
            let j  = ((1.0+ks)*vm - (1.0-ks)*vt) / d;
            let dvm_dx = de * (2.0*x - 2.0);
            let dvt_dx = 0.5 * de * (2.0*x + 2.0);
            let dj_dr  = ((1.0+ks)*dvm_dx - (1.0-ks)*dvt_dx) / d * (-al_pm * x);
            (q, j, dj_dr)
        };

        let dq_dr = |de: f64, al_pm: f64, r: f64, r0: f64, ks: f64| -> f64 {
            let u  = (al_pm * (r - r0)).max(-1.15);
            let x  = (-u).exp();
            let dvm_dx = de * (2.0*x - 2.0);
            let dvt_dx = 0.5 * de * (2.0*x + 2.0);
            ((1.0+ks)*dvm_dx + (1.0-ks)*dvt_dx) / (2.0*(1.0+ks)) * (-al_pm * x)
        };

        for si in 0..n {
            let a  = slots[si];
            let ea = st.el_idx[a];
            if st.el_table[ea * EL_STRIDE + 5] == 0.0 { continue; } // noble

            // A must be a free radical: zero latched bonds.
            // Bonded atoms in stable molecules should not trigger LEPS.
            let a_is_free = (0..st.n_bonds).all(|k| {
                st.bonds[k*BOND_STRIDE+6] < 0.5 || st.bonds[k*BOND_STRIDE+5] < 0.5 || {
                    let ki = st.bonds[k*BOND_STRIDE  ] as usize;
                    let kj = st.bonds[k*BOND_STRIDE+1] as usize;
                    ki != a && kj != a
                }
            });
            if !a_is_free { continue; }

            for b in 0..st.n_bonds {
                if st.bonds[b*BOND_STRIDE+6] < 0.5 || st.bonds[b*BOND_STRIDE+5] < 0.5 { continue; }
                let bi = st.bonds[b*BOND_STRIDE  ] as usize;
                let bj = st.bonds[b*BOND_STRIDE+1] as usize;
                if bi == a || bj == a { continue; } // A is part of this bond

                    // Try both orientations: attack at bi (B=bi,C=bj) and at bj (B=bj,C=bi)
                    for &(bb, bc) in &[(bi, bj), (bj, bi)] {
                        let eb = st.el_idx[bb];
                        let (ks0_b, ks_ang_b, cos_ts_b) = sato(eb);
                        if ks0_b == 0.0 { continue; }

                        let (de_ab, r0_ab, al_ab, noble_ab) = pair_params(st, ea, eb);
                        if noble_ab { continue; }
                        let dxab_raw = st.atoms[bb*ATOM_STRIDE  ] - st.atoms[a*ATOM_STRIDE  ];
                        let dyab_raw = st.atoms[bb*ATOM_STRIDE+1] - st.atoms[a*ATOM_STRIDE+1];
                        let dzab = st.atoms[bb*ATOM_STRIDE+2] - st.atoms[a*ATOM_STRIDE+2];
                        let (dxab, dyab, dzab) = mic(dxab_raw, dyab_raw, dzab, st.width_pm, st.height_pm, st.depth_pm);
                        let r_ab = (dxab*dxab + dyab*dyab + dzab*dzab).sqrt().max(1.0);
                        if r_ab >= 1.8 * r0_ab { continue; } // distance cutoff — 1.8×r0 keeps LEPS inside Morse well

                    let ec = st.el_idx[bc];
                    let (de_bc, r0_bc, al_bc, _) = pair_params(st, eb, ec);
                    let (de_ca, r0_ca, al_ca, noble_ca) = pair_params(st, ec, ea);
                    if noble_ca { continue; }

                    let dxbc_raw = st.atoms[bc*ATOM_STRIDE  ] - st.atoms[bb*ATOM_STRIDE  ];
                    let dybc_raw = st.atoms[bc*ATOM_STRIDE+1] - st.atoms[bb*ATOM_STRIDE+1];
                    let dzbc = st.atoms[bc*ATOM_STRIDE+2] - st.atoms[bb*ATOM_STRIDE+2];
                    let (dxbc, dybc, dzbc) = mic(dxbc_raw, dybc_raw, dzbc, st.width_pm, st.height_pm, st.depth_pm);
                    let r_bc = (dxbc*dxbc + dybc*dybc + dzbc*dzbc).sqrt().max(1.0);

                    let dxca_raw = st.atoms[a*ATOM_STRIDE  ] - st.atoms[bc*ATOM_STRIDE  ];
                    let dyca_raw = st.atoms[a*ATOM_STRIDE+1] - st.atoms[bc*ATOM_STRIDE+1];
                    let dzca = st.atoms[a*ATOM_STRIDE+2] - st.atoms[bc*ATOM_STRIDE+2];
                    let (dxca, dyca, dzca) = mic(dxca_raw, dyca_raw, dzca, st.width_pm, st.height_pm, st.depth_pm);
                    let r_ca = (dxca*dxca + dyca*dyca + dzca*dzca).sqrt().max(1.0);

                    // Attack angle at B: cos(theta_ABC) = (-n_AB) · n_BC
                    let nab_x = dxab/r_ab; let nab_y = dyab/r_ab; let nab_z = dzab/r_ab;
                    let nbc_x = dxbc/r_bc; let nbc_y = dybc/r_bc; let nbc_z = dzbc/r_bc;
                    let nca_x = dxca/r_ca; let nca_y = dyca/r_ca; let nca_z = dzca/r_ca;
                    let cos_t = ((-nab_x)*nbc_x + (-nab_y)*nbc_y + (-nab_z)*nbc_z)
                        .max(-0.9999).min(0.9999);

                    let dcos = cos_t - cos_ts_b;
                    let ks   = (ks0_b - ks_ang_b * dcos * dcos).max(0.0);

                    let al_ab_pm = al_ab / 100.0;
                    let al_bc_pm = al_bc / 100.0;
                    let al_ca_pm = al_ca / 100.0;

                    let (q_ab, j_ab, dj_ab) = qj(de_ab, al_ab_pm, r_ab, r0_ab, ks);
                    let (q_bc, j_bc, dj_bc) = qj(de_bc, al_bc_pm, r_bc, r0_bc, ks);
                    let (q_ca, j_ca, dj_ca) = qj(de_ca, al_ca_pm, r_ca, r0_ca, ks);

                    let w2 = 0.5 * ((j_ab-j_bc).powi(2)
                                  + (j_bc-j_ca).powi(2)
                                  + (j_ca-j_ab).powi(2));
                    let w  = (w2 + 1e-12).sqrt();
                    let wi = 1.0 / (2.0 * w);

                    // Subtract two-body Morse of B-C (already in pair loop) to get pure 3-body
                    let u_bc = (al_bc_pm * (r_bc - r0_bc)).max(-1.15);
                    let x_bc = (-u_bc).exp();
                    let v_morse_bc = de_bc * (x_bc*x_bc - 2.0*x_bc);
                    let v_leps = q_ab + q_bc + q_ca - w;
                    if (v_leps - v_morse_bc).abs() < 1e-8 { continue; }

                    // Scalar force magnitudes along each pair axis: F = -dV/dr
                    let f_ab = -(dq_dr(de_ab, al_ab_pm, r_ab, r0_ab, ks)
                        - (2.0*j_ab - j_bc - j_ca) * wi * dj_ab).clamp(-F_MAX, F_MAX);
                    let f_bc = -(dq_dr(de_bc, al_bc_pm, r_bc, r0_bc, ks)
                        - (2.0*j_bc - j_ca - j_ab) * wi * dj_bc).clamp(-F_MAX, F_MAX);
                    let f_ca = -(dq_dr(de_ca, al_ca_pm, r_ca, r0_ca, ks)
                        - (2.0*j_ca - j_ab - j_bc) * wi * dj_ca).clamp(-F_MAX, F_MAX);

                    // Apply: f_ab along A→B, f_bc along B→C, f_ca along C→A
                    st.atoms[a*ATOM_STRIDE+6]  += nab_x*f_ab - nca_x*f_ca;
                    st.atoms[a*ATOM_STRIDE+7]  += nab_y*f_ab - nca_y*f_ca;
                    st.atoms[a*ATOM_STRIDE+8]  += nab_z*f_ab - nca_z*f_ca;
                    st.atoms[bb*ATOM_STRIDE+6] -= nab_x*f_ab - nbc_x*f_bc;
                    st.atoms[bb*ATOM_STRIDE+7] -= nab_y*f_ab - nbc_y*f_bc;
                    st.atoms[bb*ATOM_STRIDE+8] -= nab_z*f_ab - nbc_z*f_bc;
                    st.atoms[bc*ATOM_STRIDE+6] += nca_x*f_ca - nbc_x*f_bc;
                    st.atoms[bc*ATOM_STRIDE+7] += nca_y*f_ca - nbc_y*f_bc;
                    st.atoms[bc*ATOM_STRIDE+8] += nca_z*f_ca - nbc_z*f_bc;
                }
            }
        }
    }

    for a in 0..st.n_angles {
        let ci = st.angles[a*ANGLE_STRIDE  ] as usize;
        let ji = st.angles[a*ANGLE_STRIDE+1] as usize;
        let ki = st.angles[a*ANGLE_STRIDE+2] as usize;
        let cos0 = st.angles[a*ANGLE_STRIDE+3];
        let sin2 = st.angles[a*ANGLE_STRIDE+4];
        let kth  = st.angles[a*ANGLE_STRIDE+5];
        if !st.active[ci] || !st.active[ji] || !st.active[ki] { continue; }

        let jx = st.atoms[ji*ATOM_STRIDE  ] - st.atoms[ci*ATOM_STRIDE  ];
        let jy = st.atoms[ji*ATOM_STRIDE+1] - st.atoms[ci*ATOM_STRIDE+1];
        let jz = st.atoms[ji*ATOM_STRIDE+2] - st.atoms[ci*ATOM_STRIDE+2];
        let kx = st.atoms[ki*ATOM_STRIDE  ] - st.atoms[ci*ATOM_STRIDE  ];
        let ky = st.atoms[ki*ATOM_STRIDE+1] - st.atoms[ci*ATOM_STRIDE+1];
        let kz = st.atoms[ki*ATOM_STRIDE+2] - st.atoms[ci*ATOM_STRIDE+2];
        let rj = (jx*jx+jy*jy+jz*jz).sqrt().max(20.0);
        let rk = (kx*kx+ky*ky+kz*kz).sqrt().max(20.0);
        let ux = jx/rj; let uy = jy/rj; let uz = jz/rj;
        let vx = kx/rk; let vy = ky/rk; let vz = kz/rk;
        let cos_t = (ux*vx+uy*vy+uz*vz).max(-0.9999).min(0.9999);

        let k_eff = if sin2 < 1e-6 { kth } else { kth / sin2 * (cos_t - cos0) };

        let fjx = -k_eff*(vx-cos_t*ux)/rj; let fjy = -k_eff*(vy-cos_t*uy)/rj; let fjz = -k_eff*(vz-cos_t*uz)/rj;
        let fkx = -k_eff*(ux-cos_t*vx)/rk; let fky = -k_eff*(uy-cos_t*vy)/rk; let fkz = -k_eff*(uz-cos_t*vz)/rk;
        st.atoms[ji*ATOM_STRIDE+6] += fjx; st.atoms[ji*ATOM_STRIDE+7] += fjy; st.atoms[ji*ATOM_STRIDE+8] += fjz;
        st.atoms[ki*ATOM_STRIDE+6] += fkx; st.atoms[ki*ATOM_STRIDE+7] += fky; st.atoms[ki*ATOM_STRIDE+8] += fkz;
        st.atoms[ci*ATOM_STRIDE+6] -= fjx+fkx;
        st.atoms[ci*ATOM_STRIDE+7] -= fjy+fky;
        st.atoms[ci*ATOM_STRIDE+8] -= fjz+fkz;
    }
}

pub fn baoab_substeps(st: &mut State) {
    let slots = st.slots.clone();
    for &i in &slots {
        st.atoms[i*ATOM_STRIDE+6] = 0.0;
        st.atoms[i*ATOM_STRIDE+7] = 0.0;
        st.atoms[i*ATOM_STRIDE+8] = 0.0;
    }
    accumulate_forces(st);

    for sub in 0..N_SUB {
        for &i in &slots {
            if Some(i) == st.drag_slot { continue; }
            let m = st.atoms[i*ATOM_STRIDE+9].max(1.0);
            let hdt = 0.5 * DT / m;
            st.atoms[i*ATOM_STRIDE+3] += hdt * st.atoms[i*ATOM_STRIDE+6];
            st.atoms[i*ATOM_STRIDE+4] += hdt * st.atoms[i*ATOM_STRIDE+7];
            st.atoms[i*ATOM_STRIDE+5] += hdt * st.atoms[i*ATOM_STRIDE+8];
            let v2 = st.atoms[i*ATOM_STRIDE+3].powi(2)
                   + st.atoms[i*ATOM_STRIDE+4].powi(2)
                   + st.atoms[i*ATOM_STRIDE+5].powi(2);
            if v2 > C_LIGHT*C_LIGHT {
                let sc = C_LIGHT / v2.sqrt();
                st.atoms[i*ATOM_STRIDE+3] *= sc;
                st.atoms[i*ATOM_STRIDE+4] *= sc;
                st.atoms[i*ATOM_STRIDE+5] *= sc;
            }
        }
        for &i in &slots {
            if Some(i) == st.drag_slot { continue; }
            st.atoms[i*ATOM_STRIDE  ] += 0.5 * DT * st.atoms[i*ATOM_STRIDE+3];
            st.atoms[i*ATOM_STRIDE+1] += 0.5 * DT * st.atoms[i*ATOM_STRIDE+4];
            st.atoms[i*ATOM_STRIDE+2] += 0.5 * DT * st.atoms[i*ATOM_STRIDE+5];
        }
        for (si, &i) in slots.iter().enumerate() {
            if Some(i) == st.drag_slot { continue; }
            let m     = st.atoms[i*ATOM_STRIDE+9].max(1.0);
            let t_eff = st.atoms[i*ATOM_STRIDE+13].max(0.0);
            let sv    = (R_GAS * t_eff / m).sqrt();
            let seed  = st.frame_count
                .wrapping_add(1)
                .wrapping_add((si as u64).wrapping_mul(6364136223846793005))
                .wrapping_add((sub as u64).wrapping_mul(1442695040888963407));
            let mut rng = seed ^ (seed >> 30);
            rng = rng.wrapping_mul(0xbf58476d1ce4e5b9);
            rng ^= rng >> 27;
            rng = rng.wrapping_mul(0x94d049bb133111eb);
            rng ^= rng >> 31;
            st.atoms[i*ATOM_STRIDE+3] = st.c1*st.atoms[i*ATOM_STRIDE+3] + st.c2*sv*normal(&mut rng);
            st.atoms[i*ATOM_STRIDE+4] = st.c1*st.atoms[i*ATOM_STRIDE+4] + st.c2*sv*normal(&mut rng);
            st.atoms[i*ATOM_STRIDE+5] = st.c1*st.atoms[i*ATOM_STRIDE+5] + st.c2*sv*normal(&mut rng);
        }
        for &i in &slots {
            if Some(i) == st.drag_slot { continue; }
            st.atoms[i*ATOM_STRIDE  ] += 0.5 * DT * st.atoms[i*ATOM_STRIDE+3];
            st.atoms[i*ATOM_STRIDE+1] += 0.5 * DT * st.atoms[i*ATOM_STRIDE+4];
            st.atoms[i*ATOM_STRIDE+2] += 0.5 * DT * st.atoms[i*ATOM_STRIDE+5];
        }
        for &i in &slots {
            st.atoms[i*ATOM_STRIDE+6] = 0.0;
            st.atoms[i*ATOM_STRIDE+7] = 0.0;
            st.atoms[i*ATOM_STRIDE+8] = 0.0;
        }
        accumulate_forces(st);
        for &i in &slots {
            if Some(i) == st.drag_slot { continue; }
            let m = st.atoms[i*ATOM_STRIDE+9].max(1.0);
            let hdt = 0.5 * DT / m;
            st.atoms[i*ATOM_STRIDE+3] += hdt * st.atoms[i*ATOM_STRIDE+6];
            st.atoms[i*ATOM_STRIDE+4] += hdt * st.atoms[i*ATOM_STRIDE+7];
            st.atoms[i*ATOM_STRIDE+5] += hdt * st.atoms[i*ATOM_STRIDE+8];
        }
    }
}

pub fn schmitt_sync(st: &mut State) {
    // Use cell list pair list — same R_CUT=800pm covers all Morse bonding ranges.
    let pair_list = cell_pair_list(st);

    for &(i, j) in &pair_list {
        let ei = st.el_idx[i]; let ej = st.el_idx[j];
        let (_, r0, _, noble) = pair_params(st, ei, ej);
        if noble { continue; }

        let dx_raw = st.atoms[j*ATOM_STRIDE  ] - st.atoms[i*ATOM_STRIDE  ];
        let dy_raw = st.atoms[j*ATOM_STRIDE+1] - st.atoms[i*ATOM_STRIDE+1];
        let dz = st.atoms[j*ATOM_STRIDE+2] - st.atoms[i*ATOM_STRIDE+2];
        let (dx, dy, dz) = mic(dx_raw, dy_raw, dz, st.width_pm, st.height_pm, st.depth_pm);
            let r  = (dx*dx+dy*dy+dz*dz).sqrt().max(1.0);
            let bo = bond_order(r, r0);

            let mut bond_idx: Option<usize> = None;
            for b in 0..st.n_bonds {
                let bi = st.bonds[b*BOND_STRIDE  ] as usize;
                let bj = st.bonds[b*BOND_STRIDE+1] as usize;
                if st.bonds[b*BOND_STRIDE+6] < 0.5 { continue; }
                if (bi==i && bj==j) || (bi==j && bj==i) { bond_idx = Some(b); break; }
            }

            let latched = bond_idx.map(|b| st.bonds[b*BOND_STRIDE+5] > 0.5).unwrap_or(false);

            if !latched && bo >= BO_ON && st.cooldowns[i] == 0 && st.cooldowns[j] == 0 {
                // O-O re-bond guard: block same-element bonding during spark_cooldown
                // (O atoms must reach H₂ before they can re-bond as O-O), and also
                // when either O already has a foreign bond (O-H forming).
                if ei == ej && ei == 3 {
                    if st.spark_cooldown > 0 { continue; }
                    let has_foreign_bond = |atom: usize| (0..st.n_bonds).any(|b| {
                        st.bonds[b*BOND_STRIDE+6] > 0.5 && st.bonds[b*BOND_STRIDE+5] > 0.5 && {
                            let bi = st.bonds[b*BOND_STRIDE  ] as usize;
                            let bj = st.bonds[b*BOND_STRIDE+1] as usize;
                            (bi == atom || bj == atom) && st.el_idx[bi] != st.el_idx[bj]
                        }
                    });
                    if has_foreign_bond(i) || has_foreign_bond(j) { continue; }
                }
                let max_i = st.el_table[st.el_idx[i] * EL_STRIDE + 5] as usize;
                let max_j = st.el_table[st.el_idx[j] * EL_STRIDE + 5] as usize;
                let bonds_i = (0..st.n_bonds).filter(|&b| {
                    st.bonds[b*BOND_STRIDE+6] > 0.5 && st.bonds[b*BOND_STRIDE+5] > 0.5 &&
                    (st.bonds[b*BOND_STRIDE] as usize == i || st.bonds[b*BOND_STRIDE+1] as usize == i)
                }).count();
                let bonds_j = (0..st.n_bonds).filter(|&b| {
                    st.bonds[b*BOND_STRIDE+6] > 0.5 && st.bonds[b*BOND_STRIDE+5] > 0.5 &&
                    (st.bonds[b*BOND_STRIDE] as usize == j || st.bonds[b*BOND_STRIDE+1] as usize == j)
                }).count();
                if max_i > 0 && bonds_i >= max_i { continue; }
                if max_j > 0 && bonds_j >= max_j { continue; }
                let mut free: Option<usize> = None;
                for b in 0..MAX_BONDS {
                    if b >= st.n_bonds || st.bonds[b*BOND_STRIDE+6] < 0.5 { free = Some(b); break; }
                }
                if let Some(b) = free {
                    let (de, r0b, alpha, _) = pair_params(st, ei, ej);
                    st.bonds[b*BOND_STRIDE  ] = i as f64;
                    st.bonds[b*BOND_STRIDE+1] = j as f64;
                    st.bonds[b*BOND_STRIDE+2] = de;
                    st.bonds[b*BOND_STRIDE+3] = r0b;
                    st.bonds[b*BOND_STRIDE+4] = alpha;
                    st.bonds[b*BOND_STRIDE+5] = 1.0;
                    st.bonds[b*BOND_STRIDE+6] = 1.0;
                    if b >= st.n_bonds { st.n_bonds = b + 1; }
                    st.push_event(i, j, 1);
                    st.angles_dirty = true;
                }
            } else if latched && bo < BO_OFF {
                if let Some(b) = bond_idx {
                    let de = st.bonds[b*BOND_STRIDE+2];
                    // KE gate: only break if relative KE exceeds De*0.15.
                    // Prevents thermal oscillations at 1500K from triggering
                    // permanent dissociation. At 298K rel_ke~0.5 kJ/mol << 69 kJ/mol.
                    // At 2800K (literature O-H homolysis) rel_ke~24 kJ/mol < 69 kJ/mol
                    // but repeated collisions accumulate enough to break.
                    // The 0.15 factor keeps bonds stable below ~2000K.
                    let vxi = st.atoms[i*ATOM_STRIDE+3]; let vyi = st.atoms[i*ATOM_STRIDE+4];
                    let vxj = st.atoms[j*ATOM_STRIDE+3]; let vyj = st.atoms[j*ATOM_STRIDE+4];
                    let rel_ke = {
                        let mi = st.atoms[i*ATOM_STRIDE+9].max(1.0);
                        let mj = st.atoms[j*ATOM_STRIDE+9].max(1.0);
                        let mu = mi*mj/(mi+mj);
                        let dvx = vxj-vxi; let dvy = vyj-vyi;
                        0.5*mu*(dvx*dvx+dvy*dvy)
                    };
                    let high_ke = rel_ke > de * 0.15;
                    if !high_ke { continue; } // thermal oscillation — don't break
                    st.bonds[b*BOND_STRIDE+5] = 0.0;
                    st.bonds[b*BOND_STRIDE+6] = 0.0;
                    // High-KE break: zero cooldown (spark-driven, atoms escape fast).
                    // Thermal break: 25-frame cooldown.
                    let cd = if rel_ke > de * 0.5 { 0u32 } else { 25u32 };
                    st.cooldowns[i] = cd;
                    st.cooldowns[j] = cd;
                    st.push_event(i, j, -1);
                    st.angles_dirty = true;
                }
            }
    }
}

pub fn apply_boundary(st: &mut State) {
    // Periodic boundary conditions — atoms that exit one side re-enter the other.
    // No energy artifact: position wraps, velocity is unchanged.
    // The thermostat sees all KE correctly; no discontinuous impulse outside BAOAB.
    // pad_pm is repurposed as the domain half-width for the overlap resolver only.
    let (w, h) = (st.width_pm, st.height_pm);
    for &i in &st.slots.clone() {
        let b = i * ATOM_STRIDE;
        st.atoms[b  ] = st.atoms[b  ].rem_euclid(w);
        st.atoms[b+1] = st.atoms[b+1].rem_euclid(h);
        // z-PBC: wrap within [-depth/2, depth/2] if depth_pm > 0
        if st.depth_pm > 0.0 {
            let d = st.depth_pm;
            st.atoms[b+2] = ((st.atoms[b+2] + d * 0.5).rem_euclid(d)) - d * 0.5;
        }
    }

    // Hard-core overlap resolution: non-bonded atom pairs that penetrate
    // inside sig_ij*0.65 get pushed apart and velocities reflected.
    // Prevents Morse inner-wall hits when molecules collide faster than F_MAX can deflect.
    let pair_list = cell_pair_list(st);
    for &(i, j) in &pair_list {
        let bonded = (0..st.n_bonds).any(|b| {
            st.bonds[b*BOND_STRIDE+6] > 0.5 && st.bonds[b*BOND_STRIDE+5] > 0.5 && {
                let bi = st.bonds[b*BOND_STRIDE  ] as usize;
                let bj = st.bonds[b*BOND_STRIDE+1] as usize;
                (bi==i && bj==j) || (bi==j && bj==i)
            }
        });
        if bonded { continue; }

        let dx_raw = st.atoms[j*ATOM_STRIDE  ] - st.atoms[i*ATOM_STRIDE  ];
        let dy_raw = st.atoms[j*ATOM_STRIDE+1] - st.atoms[i*ATOM_STRIDE+1];
        let dz = st.atoms[j*ATOM_STRIDE+2] - st.atoms[i*ATOM_STRIDE+2];
        let (dx, dy, dz) = mic(dx_raw, dy_raw, dz, st.width_pm, st.height_pm, st.depth_pm);
        let r2 = dx*dx + dy*dy + dz*dz;
        let sig_i = st.atoms[i*ATOM_STRIDE+12];
        let sig_j = st.atoms[j*ATOM_STRIDE+12];
        let r_min = (sig_i + sig_j) * 0.325;
        let r_min2 = r_min * r_min;
        if r2 < r_min2 && r2 > 0.01 {
            let r = r2.sqrt();
            let nx = dx/r; let ny = dy/r; let nz = dz/r;
            let push = (r_min - r) * 0.5;
            st.atoms[i*ATOM_STRIDE  ] -= nx*push; st.atoms[i*ATOM_STRIDE+1] -= ny*push; st.atoms[i*ATOM_STRIDE+2] -= nz*push;
            st.atoms[j*ATOM_STRIDE  ] += nx*push; st.atoms[j*ATOM_STRIDE+1] += ny*push; st.atoms[j*ATOM_STRIDE+2] += nz*push;
            let dvx = st.atoms[j*ATOM_STRIDE+3] - st.atoms[i*ATOM_STRIDE+3];
            let dvy = st.atoms[j*ATOM_STRIDE+4] - st.atoms[i*ATOM_STRIDE+4];
            let dvz = st.atoms[j*ATOM_STRIDE+5] - st.atoms[i*ATOM_STRIDE+5];
            let vn = dvx*nx + dvy*ny + dvz*nz;
            if vn < 0.0 {
                let mi = st.atoms[i*ATOM_STRIDE+9].max(1.0);
                let mj = st.atoms[j*ATOM_STRIDE+9].max(1.0);
                let j_imp = -2.0 * vn / (1.0/mi + 1.0/mj);
                st.atoms[i*ATOM_STRIDE+3] -= j_imp/mi * nx; st.atoms[i*ATOM_STRIDE+4] -= j_imp/mi * ny; st.atoms[i*ATOM_STRIDE+5] -= j_imp/mi * nz;
                st.atoms[j*ATOM_STRIDE+3] += j_imp/mj * nx; st.atoms[j*ATOM_STRIDE+4] += j_imp/mj * ny; st.atoms[j*ATOM_STRIDE+5] += j_imp/mj * nz;
            }
        }
    }
}

pub fn apply_plasma_break(st: &mut State) {
    if st.bath_temp <= 3800.0 { return; }
    let mut rng = st.frame_count.wrapping_mul(0x9e3779b97f4a7c15);
    rng ^= rng >> 30; rng = rng.wrapping_mul(0xbf58476d1ce4e5b9);
    rng ^= rng >> 27; rng = rng.wrapping_mul(0x94d049bb133111eb);
    rng ^= rng >> 31;
    for b in 0..st.n_bonds {
        if st.bonds[b*BOND_STRIDE+6] < 0.5 { continue; }
        xorshift64(&mut rng);
        let r = (rng >> 11) as f64 * (1.0 / (1u64 << 53) as f64);
        if r < 0.35 {
            let i = st.bonds[b*BOND_STRIDE  ] as usize;
            let j = st.bonds[b*BOND_STRIDE+1] as usize;
            st.bonds[b*BOND_STRIDE+5] = 0.0;
            st.bonds[b*BOND_STRIDE+6] = 0.0;
            st.cooldowns[i] = 8;
            st.cooldowns[j] = 8;
            st.push_event(i, j, -1);
            st.angles_dirty = true;
        }
    }
}

pub fn decrement_cooldowns(st: &mut State) {
    for &i in &st.slots { if st.cooldowns[i] > 0 { st.cooldowns[i] -= 1; } }
    if st.spark_cooldown > 0 {
        // Clear early if KE has dropped below threshold (system has cooled enough
        // that O-H bonds can survive; O-O re-bonding is now less likely to win).
        if st.spark_ke_thresh > 0.0 && total_ke(st) < st.spark_ke_thresh {
            st.spark_cooldown = 0;
        } else {
            st.spark_cooldown -= 1;
        }
    }
}

pub fn update_positions_cache(st: &mut State) {
    for (si, &i) in st.slots.iter().enumerate() {
        st.positions[si*3  ] = st.atoms[i*ATOM_STRIDE  ];
        st.positions[si*3+1] = st.atoms[i*ATOM_STRIDE+1];
        st.positions[si*3+2] = st.atoms[i*ATOM_STRIDE+2];
    }
}

/// Build a unique (i,j) pair list from the cell list.
pub fn cell_pair_list(st: &mut State) -> Vec<(usize, usize)> {
    let w = st.width_pm; let h = st.height_pm; let d_pm = st.depth_pm;
    let d = if d_pm > 0.0 { d_pm } else { R_CUT };
    const WORDS: usize = MAX_ATOMS / 64;
    const OFFSETS: [(i32,i32,i32); 27] = [
        (-1,-1,-1),(0,-1,-1),(1,-1,-1),
        (-1, 0,-1),(0, 0,-1),(1, 0,-1),
        (-1, 1,-1),(0, 1,-1),(1, 1,-1),
        (-1,-1, 0),(0,-1, 0),(1,-1, 0),
        (-1, 0, 0),(0, 0, 0),(1, 0, 0),
        (-1, 1, 0),(0, 1, 0),(1, 1, 0),
        (-1,-1, 1),(0,-1, 1),(1,-1, 1),
        (-1, 0, 1),(0, 0, 1),(1, 0, 1),
        (-1, 1, 1),(0, 1, 1),(1, 1, 1),
    ];
    let mut pairs: Vec<(usize,usize)> = Vec::with_capacity(st.n_atoms * 8);
    let (nx, ny, nz) = (st.cell_list.nx as i32, st.cell_list.ny as i32, st.cell_list.nz as i32);
    // Clear only the rows used by active slots
    for &i in &st.slots { for w in 0..WORDS { st.cell_list.seen[i*WORDS+w] = 0; } }
    for cz in 0..nz { for cy in 0..ny { for cx in 0..nx {
        let cell_a = (cx + cy*nx + cz*nx*ny) as usize;
        for &(ox,oy,oz) in &OFFSETS {
            let bx = ((cx+ox).rem_euclid(nx)) as usize;
            let by = ((cy+oy).rem_euclid(ny)) as usize;
            let bz = ((cz+oz).rem_euclid(nz)) as usize;
            let cell_b = bx + by*st.cell_list.nx + bz*st.cell_list.nx*st.cell_list.ny;
            let mut ii = st.cell_list.head[cell_a];
            while ii >= 0 {
                let i = ii as usize;
                let mut jj = st.cell_list.head[cell_b];
                while jj >= 0 {
                    let j = jj as usize;
                    if i != j {
                        let (a, b) = if i < j { (i, j) } else { (j, i) };
                        let word = a * WORDS + b / 64;
                        let bit  = 1u64 << (b & 63);
                        if st.cell_list.seen[word] & bit == 0 {
                            st.cell_list.seen[word] |= bit;
                            let dx_raw = st.atoms[b*ATOM_STRIDE  ] - st.atoms[a*ATOM_STRIDE  ];
                            let dy_raw = st.atoms[b*ATOM_STRIDE+1] - st.atoms[a*ATOM_STRIDE+1];
                            let dz_raw = st.atoms[b*ATOM_STRIDE+2] - st.atoms[a*ATOM_STRIDE+2];
                            let dx = dx_raw - w*(dx_raw/w).round();
                            let dy = dy_raw - h*(dy_raw/h).round();
                            let dz = if d_pm > 0.0 { dz_raw - d*(dz_raw/d).round() } else { dz_raw };
                            if dx*dx + dy*dy + dz*dz < R_CUT*R_CUT {
                                pairs.push((a, b));
                            }
                        }
                    }
                    jj = st.cell_list.next[j];
                }
                ii = st.cell_list.next[i];
            }
        }
    }}}
    pairs
}

pub fn add_impulse(st: &mut State, slot: usize, dvx: f64, dvy: f64) {
    if slot >= MAX_ATOMS || !st.active[slot] { return; }
    st.atoms[slot*ATOM_STRIDE+3] += dvx;
    st.atoms[slot*ATOM_STRIDE+4] += dvy;
}

/// Spark ignition: stretch all bonds past Morse inflection, kick free atoms toward cx/cy.
/// Equivalent to the JS spark button but operating on Wasm-owned velocities.
pub fn spark(st: &mut State, cx: f64, cy: f64) {
    let slots = st.slots.clone();
    let mut bonded = vec![false; MAX_ATOMS];

    for b in 0..st.n_bonds {
        if st.bonds[b*BOND_STRIDE+6] < 0.5 || st.bonds[b*BOND_STRIDE+5] < 0.5 { continue; }
        let i = st.bonds[b*BOND_STRIDE  ] as usize;
        let j = st.bonds[b*BOND_STRIDE+1] as usize;
        if !st.active[i] || !st.active[j] { continue; }
        // Skip noble gas atoms
        if st.el_table[st.el_idx[i]*EL_STRIDE+5] == 0.0 { continue; }
        if st.el_table[st.el_idx[j]*EL_STRIDE+5] == 0.0 { continue; }
        // Only spark bonds where both atoms can form multiple bonds (O, N, C etc.)
        // H-H and F-F should break via LEPS chain propagation, not direct spark.
        // maxBonds is at EL_STRIDE+5 in el_table.
        let max_i = st.el_table[st.el_idx[i] * EL_STRIDE + 5] as usize;
        let max_j = st.el_table[st.el_idx[j] * EL_STRIDE + 5] as usize;
        if max_i <= 1 || max_j <= 1 { continue; }

        let dx = st.atoms[j*ATOM_STRIDE  ] - st.atoms[i*ATOM_STRIDE  ];
        let dy = st.atoms[j*ATOM_STRIDE+1] - st.atoms[i*ATOM_STRIDE+1];
        let dz = st.atoms[j*ATOM_STRIDE+2] - st.atoms[i*ATOM_STRIDE+2];
        let r  = (dx*dx + dy*dy + dz*dz).sqrt().max(1.0);
        let nx = dx/r; let ny = dy/r;

        let de = st.bonds[b*BOND_STRIDE+2];
        let r0b = st.bonds[b*BOND_STRIDE+3];
        let al  = st.bonds[b*BOND_STRIDE+4];
        let mi = st.atoms[i*ATOM_STRIDE+9].max(1.0);
        let mj = st.atoms[j*ATOM_STRIDE+9].max(1.0);
        let mu = mi * mj / (mi + mj);
        // Target: reach Morse inflection (De/4) with 1.5× margin.
        // This starts dissociation; Morse repulsion carries atoms past BO_OFF.
        // Targeting BO_OFF directly injects too much KE, preventing recombination.
        let al_pm = al / 100.0;
        let r_inflect = r0b + (2.0_f64.ln()) / al_pm;
        let u_inf = al_pm * (r_inflect - r0b);
        let pe_inflect = de * (1.0 - (-u_inf).exp()).powi(2);  // = De/4
        // 0.6×: just enough to cross the Morse inflection point and dissociate.
        // 1.5× was injecting 176× ke_target, preventing O-H recombination.
        // The Morse repulsive wall carries atoms past BO_OFF once they cross r_inflect.
        let v_rel = (2.0 * pe_inflect / mu).sqrt() * 0.6;
        let va = v_rel * mj / (mi + mj);
        let vb = v_rel * mi / (mi + mj);
        st.atoms[i*ATOM_STRIDE+3] -= nx * va;
        st.atoms[i*ATOM_STRIDE+4] -= ny * va;
        st.atoms[j*ATOM_STRIDE+3] += nx * vb;
        st.atoms[j*ATOM_STRIDE+4] += ny * vb;
        bonded[i] = true; bonded[j] = true;
    }

    // Free (unbonded) atoms: random kick toward center
    let mut rng = st.frame_count.wrapping_add(0xdeadbeef);
    for &i in &slots {
        if bonded[i] { continue; }
        if st.el_table[st.el_idx[i]*EL_STRIDE+5] == 0.0 { continue; } // noble
        let m = st.atoms[i*ATOM_STRIDE+9].max(1.0);
        let rand = 15.0 / m.sqrt();
        let ax = st.atoms[i*ATOM_STRIDE  ]; let ay = st.atoms[i*ATOM_STRIDE+1];
        let n1 = normal(&mut rng); let n2 = normal(&mut rng);
        st.atoms[i*ATOM_STRIDE+3] += (cx - ax) * 0.05 + n1 * rand;
        st.atoms[i*ATOM_STRIDE+4] += (cy - ay) * 0.05 + n2 * rand;
    }
    // Suppress same-element re-bonding until system KE drops below 3× target
    // AND at least 3000 frames have elapsed (gives O atoms time to reach H₂).
    // Hard cap: 6000 frames maximum.
    st.spark_ke_thresh = R_GAS * st.bath_temp * st.n_atoms as f64 * 3.0;
    st.spark_cooldown = 6000;
}

/// Update Langevin friction coefficient at runtime. Recomputes c1/c2.
pub fn set_gamma(st: &mut State, gamma: f64) {
    st.gamma = gamma;
    st.c1 = (-gamma * DT).exp();
    st.c2 = (1.0 - st.c1 * st.c1).sqrt();
}

/// Update trap parameters at runtime.
pub fn set_trap(st: &mut State, trap: Trap) {
    st.trap = trap;
}

/// Run one full frame. Returns number of bond events.
pub fn step_frame_inner(st: &mut State) -> u32 {
    if st.n_atoms == 0 { return 0; }
    st.n_events = 0;
    // Rebuild cell list once — reused by accumulate_forces, schmitt_sync, apply_boundary.
    // Split borrow: extract fields needed by rebuild, then call.
    let (w, h, d) = (st.width_pm, st.height_pm, st.depth_pm);
    st.cell_list.rebuild_from(&st.atoms, &st.slots, w, h, d);
    baoab_substeps(st);
    apply_boundary(st);
    apply_plasma_break(st);
    schmitt_sync(st);
    decrement_cooldowns(st);
    update_positions_cache(st);
    st.frame_count += 1;
    st.n_events as u32
}

/// Count active latched bonds.
pub fn count_bonds(st: &State) -> usize {
    (0..st.n_bonds).filter(|&b|
        st.bonds[b*BOND_STRIDE+6] > 0.5 && st.bonds[b*BOND_STRIDE+5] > 0.5
    ).count()
}

/// Total 3D kinetic energy in kJ/mol.
pub fn total_ke(st: &State) -> f64 {
    st.slots.iter().map(|&i| {
        let m = st.atoms[i*ATOM_STRIDE+9];
        let vx = st.atoms[i*ATOM_STRIDE+3];
        let vy = st.atoms[i*ATOM_STRIDE+4];
        let vz = st.atoms[i*ATOM_STRIDE+5];
        0.5 * m * (vx*vx + vy*vy + vz*vz)
    }).sum()
}

/// Mean absolute z displacement (pm).
pub fn mean_z(st: &State) -> f64 {
    if st.n_atoms == 0 { return 0.0; }
    st.slots.iter().map(|&i| st.atoms[i*ATOM_STRIDE+2].abs()).sum::<f64>() / st.n_atoms as f64
}

/// Max absolute z displacement across all atoms (pm).
pub fn max_z(st: &State) -> f64 {
    st.slots.iter().map(|&i| st.atoms[i*ATOM_STRIDE+2].abs())
        .fold(0.0f64, f64::max)
}
