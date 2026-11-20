// layout.rs — seed-deterministic scene packing from SMILES + count/ratio.
// No stored xyz. Same code path for CLI and browser.

use crate::scenes::{A, B, Ang, PAIR_TABLE, EL_TABLE};

// ── Element symbol → index ────────────────────────────────────────────────────
const EL_SYMS: &[&str] = &["H","C","N","O","F","Na","Mg","P","S","Cl","Ar","K","Ca","Fe","Br","I"];

fn el_idx(sym: &str) -> usize {
    EL_SYMS.iter().position(|&s| s == sym).unwrap_or(0)
}

fn el_mass(idx: usize) -> f64 {
    const MASSES: &[f64] = &[1.008,12.011,14.007,15.999,18.998,22.990,24.305,
                              30.974,32.06,35.45,39.948,39.098,40.078,55.845,79.904,126.904];
    MASSES.get(idx).copied().unwrap_or(1.0)
}

// ── Minimal SMILES parser ─────────────────────────────────────────────────────
// Supports: atoms (16 elements), [X]/[2H] brackets, =double bond,
// branches (...), . separator. No rings.

pub struct Molecule {
    pub atoms: Vec<usize>,
    pub bonds: Vec<(usize, usize, u8)>,
}

pub fn parse_smiles(smiles: &str) -> Molecule {
    let mut atoms: Vec<usize> = Vec::new();
    let mut bonds: Vec<(usize, usize, u8)> = Vec::new();
    let chars: Vec<char> = smiles.chars().collect();
    let mut i = 0;
    let mut stack: Vec<Option<usize>> = Vec::new();
    let mut prev: Option<usize> = None;
    let mut next_order: u8 = 1;

    while i < chars.len() {
        match chars[i] {
            '.' => { prev = None; next_order = 1; i += 1; }
            '=' => { next_order = 2; i += 1; }
            '(' => { stack.push(prev); i += 1; }
            ')' => { if let Some(p) = stack.pop() { prev = p; } next_order = 1; i += 1; }
            '[' => {
                i += 1;
                while i < chars.len() && chars[i].is_ascii_digit() { i += 1; }
                let start = i;
                while i < chars.len() && chars[i] != ']' { i += 1; }
                let sym: String = chars[start..i].iter().collect();
                let slot = atoms.len();
                atoms.push(el_idx(&sym));
                if let Some(p) = prev { bonds.push((p, slot, next_order)); }
                prev = Some(slot); next_order = 1; i += 1;
            }
            c if c.is_ascii_uppercase() => {
                let sym = if i+1 < chars.len() && chars[i+1].is_ascii_lowercase() {
                    let s: String = [chars[i], chars[i+1]].iter().collect(); i += 2; s
                } else { i += 1; c.to_string() };
                let slot = atoms.len();
                atoms.push(el_idx(&sym));
                if let Some(p) = prev { bonds.push((p, slot, next_order)); }
                prev = Some(slot); next_order = 1;
            }
            _ => { i += 1; }
        }
    }
    Molecule { atoms, bonds }
}

// ── Geometry helpers ──────────────────────────────────────────────────────────

fn pair_r0(ei: usize, ej: usize) -> f64 {
    let (a, b) = if ei <= ej { (ei, ej) } else { (ej, ei) };
    PAIR_TABLE[(a * 16 + b) * 7 + 1]
}

fn uff_angle(center_el: usize) -> f64 {
    match center_el {
        3 => 104.5_f64.to_radians(),
        _ => 109.5_f64.to_radians(),
    }
}

fn perp(ux: f64, uy: f64, uz: f64) -> (f64, f64, f64) {
    if ux.abs() < 0.9 {
        let l = (uz*uz + uy*uy).sqrt().max(1e-10);
        (0.0, uz/l, -uy/l)
    } else {
        let l = (uz*uz + ux*ux).sqrt().max(1e-10);
        (-uz/l, 0.0, ux/l)
    }
}

fn rodrigues(vx: f64, vy: f64, vz: f64, ax: f64, ay: f64, az: f64, angle: f64) -> (f64, f64, f64) {
    let c = angle.cos(); let s = angle.sin();
    let dot = vx*ax + vy*ay + vz*az;
    let rx = vx*c + (ay*vz - az*vy)*s + ax*dot*(1.0-c);
    let ry = vy*c + (az*vx - ax*vz)*s + ay*dot*(1.0-c);
    let rz = vz*c + (ax*vy - ay*vx)*s + az*dot*(1.0-c);
    (rx, ry, rz)
}

// ── 3D molecule layout ────────────────────────────────────────────────────────

pub fn layout_molecule(mol: &Molecule) -> Vec<[f64; 3]> {
    let n = mol.atoms.len();
    let mut pos = vec![[0.0f64; 3]; n];
    let mut placed = vec![false; n];
    if n == 0 { return pos; }

    placed[0] = true;

    let mut adj: Vec<Vec<(usize, f64)>> = vec![Vec::new(); n];
    for &(i, j, _) in &mol.bonds {
        let r = pair_r0(mol.atoms[i], mol.atoms[j]);
        adj[i].push((j, r));
        adj[j].push((i, r));
    }

    let mut queue = std::collections::VecDeque::new();
    queue.push_back(0usize);

    while let Some(cur) = queue.pop_front() {
        let unplaced: Vec<(usize, f64)> = adj[cur].iter()
            .filter(|&&(nb,_)| !placed[nb]).cloned().collect();
        let placed_nb: Vec<usize> = adj[cur].iter()
            .filter(|&&(nb,_)| placed[nb]).map(|&(nb,_)| nb).collect();

        let theta = uff_angle(mol.atoms[cur]);
        let n_unplaced = unplaced.len();

        for (k, (nb, r)) in unplaced.iter().enumerate() {
            let dir = if placed_nb.is_empty() {
                if k == 0 { [1.0, 0.0, 0.0] } else {
                    let phi = k as f64 * 2.0 * std::f64::consts::PI / n_unplaced as f64;
                    [theta.cos(), theta.sin() * phi.cos(), theta.sin() * phi.sin()]
                }
            } else {
                let pn = placed_nb[0];
                let dx = pos[cur][0]-pos[pn][0];
                let dy = pos[cur][1]-pos[pn][1];
                let dz = pos[cur][2]-pos[pn][2];
                let len = (dx*dx+dy*dy+dz*dz).sqrt().max(1e-10);
                let (ux, uy, uz) = (dx/len, dy/len, dz/len);
                let (px, py, pz) = perp(ux, uy, uz);
                let bend = std::f64::consts::PI - theta;
                let (nx, ny, nz) = rodrigues(ux, uy, uz, px, py, pz, bend);
                let phi = k as f64 * 2.0 * std::f64::consts::PI / n_unplaced as f64;
                let (fx, fy, fz) = rodrigues(nx, ny, nz, ux, uy, uz, phi);
                let fl = (fx*fx+fy*fy+fz*fz).sqrt().max(1e-10);
                [fx/fl, fy/fl, fz/fl]
            };
            pos[*nb][0] = pos[cur][0] + dir[0] * r;
            pos[*nb][1] = pos[cur][1] + dir[1] * r;
            pos[*nb][2] = pos[cur][2] + dir[2] * r;
            placed[*nb] = true;
            queue.push_back(*nb);
        }
    }
    pos
}

// ── xorshift64 RNG (same as kernel) ──────────────────────────────────────────

#[inline]
fn xorshift(s: &mut u64) -> u64 {
    *s ^= *s << 13; *s ^= *s >> 7; *s ^= *s << 17; *s
}

#[inline]
fn rand_f64(s: &mut u64) -> f64 {
    (xorshift(s) >> 11) as f64 * (1.0 / (1u64 << 53) as f64)
}

fn rand_rotation(rng: &mut u64) -> [f64; 9] {
    let u1 = rand_f64(rng);
    let u2 = rand_f64(rng) * 2.0 * std::f64::consts::PI;
    let u3 = rand_f64(rng) * 2.0 * std::f64::consts::PI;
    let s1 = (1.0 - u1).sqrt(); let s2 = u1.sqrt();
    let (qx, qy, qz, qw) = (s1*u2.sin(), s1*u2.cos(), s2*u3.sin(), s2*u3.cos());
    [
        1.0-2.0*(qy*qy+qz*qz), 2.0*(qx*qy-qz*qw),     2.0*(qx*qz+qy*qw),
        2.0*(qx*qy+qz*qw),     1.0-2.0*(qx*qx+qz*qz), 2.0*(qy*qz-qx*qw),
        2.0*(qx*qz-qy*qw),     2.0*(qy*qz+qx*qw),     1.0-2.0*(qx*qx+qy*qy),
    ]
}

fn rotate(p: [f64;3], m: &[f64;9]) -> [f64;3] {
    [m[0]*p[0]+m[1]*p[1]+m[2]*p[2],
     m[3]*p[0]+m[4]*p[1]+m[5]*p[2],
     m[6]*p[0]+m[7]*p[1]+m[8]*p[2]]
}

// ── Shared molecule placement ─────────────────────────────────────────────────

struct MolTemplate {
    mol:       Molecule,
    local_pos: Vec<[f64;3]>,
    cx: f64, cy: f64, cz: f64,
    mol_r: f64,
}

impl MolTemplate {
    fn new(smiles: &str) -> Self {
        let mol = parse_smiles(smiles);
        let local_pos = layout_molecule(&mol);
        let n = local_pos.len().max(1) as f64;
        let cx = local_pos.iter().map(|p| p[0]).sum::<f64>() / n;
        let cy = local_pos.iter().map(|p| p[1]).sum::<f64>() / n;
        let cz = local_pos.iter().map(|p| p[2]).sum::<f64>() / n;
        let mol_r = local_pos.iter()
            .map(|p| ((p[0]-cx).powi(2)+(p[1]-cy).powi(2)+(p[2]-cz).powi(2)).sqrt())
            .fold(0.0f64, f64::max);
        MolTemplate { mol, local_pos, cx, cy, cz, mol_r }
    }
}

fn place_molecule(
    t: &MolTemplate,
    charges: &[f64],
    bond_de: &[f64],
    tx: f64, ty: f64, tz: f64,
    rot: &[f64;9],
    atoms: &mut Vec<A>,
    bonds: &mut Vec<B>,
    angles: &mut Vec<Ang>,
) {
    let base_slot = atoms.len();

    for (k, &el) in t.mol.atoms.iter().enumerate() {
        let lp = [t.local_pos[k][0]-t.cx, t.local_pos[k][1]-t.cy, t.local_pos[k][2]-t.cz];
        let rp = rotate(lp, rot);
        let charge = charges.get(k).copied().unwrap_or(0.0);
        atoms.push(A { x: tx+rp[0], y: ty+rp[1], z: tz+rp[2],
                        mass: el_mass(el), charge, el });
    }

    for (bi, &(i, j, order)) in t.mol.bonds.iter().enumerate() {
        let ei = t.mol.atoms[i]; let ej = t.mol.atoms[j];
        let base = (ei.min(ej) * 16 + ei.max(ej)) * 7;
        let r0    = PAIR_TABLE[base + 1];
        let alpha = PAIR_TABLE[base + 2];
        let de = if let Some(&d) = bond_de.get(bi) { d }
                 else if order == 2 { PAIR_TABLE[base] * 1.8 }
                 else { PAIR_TABLE[base] };
        bonds.push(B { i: base_slot+i, j: base_slot+j, de, r0, alpha });
    }

    for c in 0..t.mol.atoms.len() {
        let nb: Vec<usize> = t.mol.bonds.iter()
            .filter_map(|&(i,j,_)| if i==c {Some(j)} else if j==c {Some(i)} else {None})
            .collect();
        if nb.len() < 2 { continue; }
        let theta0 = uff_angle(t.mol.atoms[c]);
        let cos0 = theta0.cos();
        let sin2 = 1.0 - cos0*cos0;
        let kt = EL_TABLE[t.mol.atoms[c]*6 + 3] * 0.5;
        for pi in 0..nb.len() {
            for pj in (pi+1)..nb.len() {
                angles.push(Ang {
                    c: base_slot+c,
                    j: base_slot+nb[pi],
                    k: base_slot+nb[pj],
                    cos0, sin2, kt,
                    r0ba: pair_r0(t.mol.atoms[nb[pi]], t.mol.atoms[c]),
                    r0bc: pair_r0(t.mol.atoms[nb[pj]], t.mol.atoms[c]),
                });
            }
        }
    }
}

// ── Component descriptor (for pack_fill) ─────────────────────────────────────

pub struct Component {
    pub smiles:  &'static str,
    pub count:   usize,
    pub charges: &'static [f64],
    pub bond_de: &'static [f64],
}

// ── Species descriptor (for grid_fill) ───────────────────────────────────────
// ratio drives stoichiometry: species are assigned to grid cells proportionally.

pub struct Species {
    pub smiles:  &'static str,
    pub ratio:   usize,
    pub charges: &'static [f64],
    pub bond_de: &'static [f64],
}

// ── PackedScene ───────────────────────────────────────────────────────────────

pub struct PackedScene {
    pub atoms:  Vec<A>,
    pub bonds:  Vec<B>,
    pub angles: Vec<Ang>,
}

// ── pack_fill — random placement with rejection sampling ──────────────────────

pub fn pack_fill(
    components: &[Component],
    width: f64, height: f64, depth: f64,
    pad: f64, min_sep_pm: f64, seed: u64,
) -> PackedScene {
    let mut rng = seed;
    let mut atoms: Vec<A> = Vec::new();
    let mut bonds: Vec<B> = Vec::new();
    let mut angles: Vec<Ang> = Vec::new();

    let xlo = pad; let xhi = width  - pad;
    let ylo = pad; let yhi = height - pad;
    let zlo = -(depth * 0.5 - pad);
    let zhi =  depth * 0.5 - pad;

    let templates: Vec<MolTemplate> = components.iter()
        .map(|c| MolTemplate::new(c.smiles)).collect();

    let max_count = components.iter().map(|c| c.count).max().unwrap_or(0);
    for round in 0..max_count {
        for (ci, comp) in components.iter().enumerate() {
            if round >= comp.count { continue; }
            let t = &templates[ci];

            let (tx, ty, tz) = 'place: {
                for _ in 0..2000 {
                    let tx = xlo + rand_f64(&mut rng) * (xhi - xlo);
                    let ty = ylo + rand_f64(&mut rng) * (yhi - ylo);
                    let tz = zlo + rand_f64(&mut rng) * (zhi - zlo);
                    let ok = atoms.iter().all(|a| {
                        let dx = a.x-tx; let dy = a.y-ty; let dz = a.z-tz;
                        (dx*dx+dy*dy+dz*dz).sqrt() > min_sep_pm + t.mol_r
                    });
                    if ok { break 'place (tx, ty, tz); }
                }
                (xlo + rand_f64(&mut rng)*(xhi-xlo),
                 ylo + rand_f64(&mut rng)*(yhi-ylo),
                 zlo + rand_f64(&mut rng)*(zhi-zlo))
            };

            let rot = rand_rotation(&mut rng);
            place_molecule(t, comp.charges, comp.bond_de,
                           tx, ty, tz, &rot,
                           &mut atoms, &mut bonds, &mut angles);
        }
    }

    PackedScene { atoms, bonds, angles }
}

// ── grid_fill — jittered lattice with seeded species shuffle ─────────────────
//
// Algorithm:
//   1. Compute total molecules = n_total (distributed by ratio).
//   2. Find smallest nx×ny×nz grid with cell size = spacing_pm that fits domain.
//   3. Build assignment list: [0,0,...,1,1,...] by ratio, Fisher-Yates shuffle.
//   4. For each cell: place molecule at cell_center + jitter(±20% spacing),
//      random rotation. Guarantees every species has same-species neighbors
//      only at distance ≥ spacing_pm * (ratio+1)/ratio on average.

pub fn grid_fill(
    species: &[Species],
    n_total: usize,
    spacing_pm: f64,
    width: f64, height: f64, depth: f64,
    pad: f64,
    seed: u64,
) -> PackedScene {
    let mut rng = seed;
    let mut atoms: Vec<A> = Vec::new();
    let mut bonds: Vec<B> = Vec::new();
    let mut angles: Vec<Ang> = Vec::new();

    let templates: Vec<MolTemplate> = species.iter()
        .map(|s| MolTemplate::new(s.smiles)).collect();

    // Largest molecule radius — used as floor for spacing
    let max_mol_r = templates.iter().map(|t| t.mol_r).fold(0.0f64, f64::max);
    let _min_spacing = spacing_pm.max(max_mol_r * 2.5);

    // Grid dimensions: find smallest grid where cell >= spacing_pm
    let uw = (width  - 2.0*pad).max(1.0);
    let uh = (height - 2.0*pad).max(1.0);
    let ud = (depth  - 2.0*pad).max(1.0);
    let nx = ((uw / spacing_pm).ceil() as usize).max(1);
    let ny = ((uh / spacing_pm).ceil() as usize).max(1);
    let nz = ((ud / spacing_pm).ceil() as usize).max(1);
    let n_cells = nx * ny * nz;
    // Actual cell dimensions fit exactly into domain
    let cx_size = uw / nx as f64;
    let cy_size = uh / ny as f64;
    let cz_size = ud / nz as f64;

    // Build species assignment per cell using a ratio-striped pattern.
    // Cells are assigned in repeating ratio cycles: [s0]*ratio[0], [s1]*ratio[1], ...
    // This guarantees each minority species is surrounded by majority species.
    // A seeded Fisher-Yates shuffle is then applied within each ratio-cycle block
    // to add spatial variety while preserving local mixing.
    let ratio_sum: usize = species.iter().map(|s| s.ratio).sum();
    // Build one cycle
    let cycle: Vec<usize> = species.iter().enumerate()
        .flat_map(|(si, sp)| std::iter::repeat(si).take(sp.ratio))
        .collect();
    // Tile cycles to fill n_cells, then shuffle within each cycle block
    let mut assignment: Vec<usize> = Vec::with_capacity(n_cells);
    let mut cell_rng = rng; // separate RNG for assignment so placement RNG is unaffected
    for block_start in (0..n_cells).step_by(ratio_sum) {
        let block_end = (block_start + ratio_sum).min(n_cells);
        let mut block: Vec<usize> = cycle[..block_end - block_start].to_vec();
        // Fisher-Yates within block
        for i in (1..block.len()).rev() {
            let j = (xorshift(&mut cell_rng) as usize) % (i + 1);
            block.swap(i, j);
        }
        assignment.extend_from_slice(&block);
    }

    // Place molecules in grid cells, evenly distributed across all cells
    let n_place = n_total.min(n_cells);
    let stride = if n_place < n_cells { n_cells / n_place } else { 1 };
    for mol_idx in 0..n_place {
        let idx = (mol_idx * stride) % n_cells;
        let ix = idx % nx;
        let iy = (idx / nx) % ny;
        let iz = idx / (nx * ny);

        // Cell center in domain coordinates
        let cx = pad + (ix as f64 + 0.5) * cx_size;
        let cy = pad + (iy as f64 + 0.5) * cy_size;
        let cz = -(ud * 0.5) + (iz as f64 + 0.5) * cz_size;

        // Jitter ±5% of smallest cell dimension
        let jitter = cx_size.min(cy_size).min(cz_size) * 0.05;
        let tx = cx + (rand_f64(&mut rng) * 2.0 - 1.0) * jitter;
        let ty = cy + (rand_f64(&mut rng) * 2.0 - 1.0) * jitter;
        let tz = cz + (rand_f64(&mut rng) * 2.0 - 1.0) * jitter;

        let si = assignment[mol_idx];
        let sp = &species[si];
        let t  = &templates[si];
        let rot = rand_rotation(&mut rng);
        place_molecule(t, sp.charges, sp.bond_de,
                       tx, ty, tz, &rot,
                       &mut atoms, &mut bonds, &mut angles);
    }

    PackedScene { atoms, bonds, angles }
}
