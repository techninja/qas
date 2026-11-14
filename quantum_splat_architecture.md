# Architecture Specification: Quantum Splat Sandbox

This document serves as the master blueprint and context file for generating the Atomic Sandbox PoC. It is structured specifically to be ingested by LLM-assisted coding workflows, breaking the system down into discrete, implementable modules.

The architecture is designed as a local-first, browser-based application. It prioritizes a lightweight frontend footprint—leaning on native ES modules and standard web APIs rather than heavy bundlers—while isolating the intensive matrix math in a Rust/WebAssembly module and offloading rendering to WebGPU.

## 1. High-Level Architecture

The system consists of three distinct loops running locally in the browser:

1. **The Interaction Loop (JavaScript/DOM):** Captures mouse/touch events, translates screen coordinates to 3D space, and applies external forces to atoms.
2. **The Physics Engine (Rust/Wasm):** Runs a Velocity Verlet kinematics loop alongside an Extended Hückel Theory (EHT) semi-empirical quantum solver to compute forces and orbital coefficients.
3. **The Rendering Engine (WebGPU):** Maps the physical coordinates and quantum coefficients to a deterministic Gaussian Splatting pipeline to visualize the electron probability clouds.

---

## 2. Data Structures & Memory Bridge

To avoid serialization overhead and garbage collection stutter, the Rust engine and JavaScript/WebGPU renderer must communicate via a single contiguous block of memory (`SharedArrayBuffer`).

### The Atomic Buffer (Float32Array)

For a hardcoded maximum of $N$ atoms (e.g., $N=20$), allocate a fixed-size buffer.
Each atom requires:

* `x, y, z` (Position)
* `vx, vy, vz` (Velocity)
* `mass` (Derived from the chosen Isotope)
* `radius` (Base atomic radius for splat covariance)
* `q_c[0..N]` (Quantum coefficients / Splat opacities)

*Total size per atom: $8 + N$ floats.*

---

## 3. Module 1: The Rust Physics & Quantum Engine

The physics engine is compiled to Wasm. It handles both macro-kinematics and micro-quantum states.

### 3.1 Kinematics (Velocity Verlet)

* **Goal:** Move atoms based on forces and mass.
* **Isotope Handling:** While isotopes share identical electron clouds, their masses differ (e.g., Hydrogen-1 vs. Deuterium-2). The integrator applies $a = F / m$. Heavier isotopes will exhibit higher inertia when dragged or snapping into bonds.
* **Friction/Damping:** Implement a slight damping factor to simulate energy dissipation so atoms eventually settle into stable bond distances rather than vibrating infinitely.

### 3.2 The Quantum Solver (Extended Hückel Theory)

Instead of deep Density Functional Theory, EHT provides a fast, semi-empirical matrix approach.

1. **Construct the Overlap Matrix ($S$):** Calculate the spatial overlap between the basis functions (Gaussian orbitals) of every atom pair based on distance.
2. **Construct the Hamiltonian Matrix ($H$):** Define the energy of the system. Diagonal elements are the ionization energies of the isolated atoms. Off-diagonal elements are proportional to the overlap matrix.
3. **Diagonalization:** Use a Rust linear algebra crate (like `nalgebra`) to solve the secular equation: $H C = E S C$.
4. **Output:** The resulting eigenvectors ($C$) represent the molecular orbitals. These coefficients dictate the density and shape of the electron clouds between the atoms.

---

## 4. Module 2: WebGPU Gaussian Splat Renderer

This is a deterministic, compute-free splatting pipeline. There is no machine learning or gradient descent training. The splats *are* the atomic orbitals.

### 4.1 Splat Mapping

* **Positions:** Mapped directly from the Rust Atomic Buffer `(x, y, z)`.
* **Covariance (Shape):** Driven by the atomic identity ($s$-orbitals map to spherical covariance matrices, $p$-orbitals to elongated ellipsoids).
* **Opacity & Color:** The most critical visual component. The eigenvectors output by the Rust EHT solver are mapped to the splat alpha channels.

### 4.2 WebGPU Pipeline Execution

1. **Buffer Upload:** JavaScript passes the `SharedArrayBuffer` reference to the WebGPU device.
2. **Vertex Shader:** Discards standard geometry. Uses point topology or instanced quads to project the 3D covariances into 2D screen space splats.
3. **Fragment Shader:** Computes the Gaussian falloff for each pixel within the splat quad. Accumulates color based on the quantum coefficients to visualize the density of the electron cloud.

---

## 5. Module 3: Interactivity & State Management (JavaScript)

The JS layer acts as the orchestrator, keeping build requirements strictly zero-to-minimal by utilizing native ES modules (`<script type="module">`).

### 5.1 Initialization

* Fetch and instantiate the Wasm binary.
* Request WebGPU adapter and initialize the rendering pipeline.
* Allocate the `SharedArrayBuffer` and pass pointers to both Wasm and WebGPU.

### 5.2 Mouse/Touch Interaction

* **Raycasting:** Map 2D screen clicks to the 3D world space.
* **Spring Forces:** When a user drags an atom, do not instantly update its position. Instead, apply a temporary "spring" force toward the cursor. This allows the Rust physics engine to handle the acceleration, letting the user intuitively "feel" the inertia of different isotopes.

### 5.3 The Render Loop (`requestAnimationFrame`)

1. Call Wasm `step_physics(delta_time)`.
2. Wasm updates the `SharedArrayBuffer` with new positions and orbital coefficients.
3. Trigger WebGPU command encoder to draw the updated splats based on the buffer.

---

## 6. Implementation Roadmap

To build this using an LLM-assisted workflow, pass this document as context and tackle the implementation in the following sequence:

* **Prompt 1 (Scaffolding):** "Generate the project structure. Set up an HTML file with native ES modules, a basic WebGPU canvas initialization, and a placeholder Rust/Wasm compilation pipeline using `wasm-pack`."
* **Prompt 2 (Rust Math):** "Write the Rust module using `nalgebra`. Implement a basic 2D Velocity Verlet particle system and define the $H$ and $S$ matrix structures for the Extended Hückel method."
* **Prompt 3 (The Bridge):** "Update the Rust Wasm module to expose a memory pointer to a Float32Array. Write the JavaScript to read this buffer and pass it into a WebGPU Uniform or Storage Buffer."
* **Prompt 4 (WebGPU Splatting):** "Write the WGSL shaders. Take the positions and opacities from the Storage Buffer and render them as instanced bill-boarded Gaussians, accumulating density."
* **Prompt 5 (Interactivity):** "Implement mouse dragging in the JS layer. Add raycasting to select a particle and apply a directional force to it in the Wasm engine."
