
/**
 * A lightweight CPU-based 2D Fluid Solver (Stable Fluids)
 * Optimized for architectural wind simulation around buildings.
 * Based on Jos Stam's "Stable Fluids".
 */
export class WindSolver {
    size: number;
    dt: number;
    n: number;

    // Velocity fields
    u: Float32Array;
    v: Float32Array;
    uPrev: Float32Array;
    vPrev: Float32Array;

    // Boundary/Obstacle mask (1.0 for solid, 0.0 for fluid)
    mask: Float32Array;

    constructor(n: number = 64, dt: number = 0.1) {
        this.n = n;
        this.size = (n + 2) * (n + 2);
        this.dt = dt;

        this.u = new Float32Array(this.size);
        this.v = new Float32Array(this.size);
        this.uPrev = new Float32Array(this.size);
        this.vPrev = new Float32Array(this.size);
        this.mask = new Float32Array(this.size);
    }

    reset() {
        this.u.fill(0);
        this.v.fill(0);
        this.uPrev.fill(0);
        this.vPrev.fill(0);
        this.mask.fill(0);
    }

    clearMask() {
        this.mask.fill(0);
    }

    applyGlobalForce(du: number, dv: number) {
        // We add to uPrev/vPrev which are sources
        const jitter = 0.05;
        for (let i = 0; i < this.size; i++) {
            if (this.mask[i] < 0.5) {
                // Add a tiny bit of random variation to prevent "perfect" line clumping
                const j = (Math.random() - 0.5) * jitter;
                this.uPrev[i] += du * (1 + j);
                this.vPrev[i] += dv * (1 + j);
            }
        }
    }

    setMask(x: number, y: number, isSolid: boolean) {
        const i = this.getIndex(x, y);
        this.mask[i] = isSolid ? 1.0 : 0.0;
    }

    addVelocity(x: number, y: number, du: number, dv: number) {
        const i = this.getIndex(x, y);
        this.u[i] += du;
        this.v[i] += dv;
    }

    step() {
        // 1. Add sources (forces)
        this.addSource(this.u, this.uPrev, this.dt);
        this.addSource(this.v, this.vPrev, this.dt);

        // 2. Advection
        // Swap to use uPrev/vPrev as source for advection
        let temp = this.u; this.u = this.uPrev; this.uPrev = temp;
        this.advect(1, this.u, this.uPrev, this.uPrev, this.vPrev, this.dt);

        temp = this.v; this.v = this.vPrev; this.vPrev = temp;
        this.advect(2, this.v, this.vPrev, this.uPrev, this.vPrev, this.dt);

        // 3. Pressure Projection (Incompressibility)
        this.project(this.u, this.v, this.uPrev, this.vPrev);

        // 4. Damping (simulates air resistance)
        for (let i = 0; i < this.size; i++) {
            this.u[i] *= 0.98;
            this.v[i] *= 0.98;
        }

        // 5. Reset source buffers for next frame
        this.uPrev.fill(0);
        this.vPrev.fill(0);
    }

    private addSource(x: Float32Array, s: Float32Array, dt: number) {
        for (let i = 0; i < this.size; i++) x[i] += dt * s[i];
    }

    private advect(b: number, d: Float32Array, d0: Float32Array, u: Float32Array, v: Float32Array, dt: number) {
        const n = this.n;
        const dt0 = dt * n;
        for (let i = 1; i <= n; i++) {
            for (let j = 1; j <= n; j++) {
                let x = i - dt0 * u[this.getIndex(i, j)];
                let y = j - dt0 * v[this.getIndex(i, j)];

                if (x < 0.5) x = 0.5; if (x > n + 0.5) x = n + 0.5;
                const i0 = Math.floor(x); const i1 = i0 + 1;
                if (y < 0.5) y = 0.5; if (y > n + 0.5) y = n + 0.5;
                const j0 = Math.floor(y); const j1 = j0 + 1;

                const s1 = x - i0; const s0 = 1 - s1;
                const t1 = y - j0; const t0 = 1 - t1;

                d[this.getIndex(i, j)] = s0 * (t0 * d0[this.getIndex(i0, j0)] + t1 * d0[this.getIndex(i0, j1)]) +
                    s1 * (t0 * d0[this.getIndex(i1, j0)] + t1 * d0[this.getIndex(i1, j1)]);
            }
        }
        this.setBoundary(b, d);
    }

    private project(u: Float32Array, v: Float32Array, p: Float32Array, div: Float32Array) {
        const n = this.n;
        const h = 1.0 / n;
        for (let i = 1; i <= n; i++) {
            for (let j = 1; j <= n; j++) {
                div[this.getIndex(i, j)] = -0.5 * h * (u[this.getIndex(i + 1, j)] - u[this.getIndex(i - 1, j)] +
                    v[this.getIndex(i, j + 1)] - v[this.getIndex(i, j - 1)]);
                p[this.getIndex(i, j)] = 0;
            }
        }
        this.setBoundary(0, div);
        this.setBoundary(0, p);

        // Linear solver for pressure
        for (let k = 0; k < 20; k++) {
            for (let i = 1; i <= n; i++) {
                for (let j = 1; j <= n; j++) {
                    // Inject obstacle constraint: solid cells have zero pressure gradient?
                    // Actually, if mask[i,j] is 1, we can skip or fix values.
                    if (this.mask[this.getIndex(i, j)] > 0.5) {
                        p[this.getIndex(i, j)] = 0;
                        continue;
                    }

                    p[this.getIndex(i, j)] = (div[this.getIndex(i, j)] + p[this.getIndex(i - 1, j)] + p[this.getIndex(i + 1, j)] +
                        p[this.getIndex(i, j - 1)] + p[this.getIndex(i, j + 1)]) / 4;
                }
            }
            this.setBoundary(0, p);
        }

        for (let i = 1; i <= n; i++) {
            for (let j = 1; j <= n; j++) {
                // If cell is solid, velocity is zero
                if (this.mask[this.getIndex(i, j)] > 0.5) {
                    u[this.getIndex(i, j)] = 0;
                    v[this.getIndex(i, j)] = 0;
                    continue;
                }

                u[this.getIndex(i, j)] -= 0.5 * (p[this.getIndex(i + 1, j)] - p[this.getIndex(i - 1, j)]) / h;
                v[this.getIndex(i, j)] -= 0.5 * (p[this.getIndex(i, j + 1)] - p[this.getIndex(i, j - 1)]) / h;
            }
        }
        this.setBoundary(1, u);
        this.setBoundary(2, v);
    }

    private setBoundary(_b: number, x: Float32Array) {
        const n = this.n;

        // Periodic boundaries: wrap around
        for (let i = 1; i <= n; i++) {
            // Left/Right wrap
            x[this.getIndex(0, i)] = x[this.getIndex(n, i)];
            x[this.getIndex(n + 1, i)] = x[this.getIndex(1, i)];

            // Top/Bottom wrap
            x[this.getIndex(i, 0)] = x[this.getIndex(i, n)];
            x[this.getIndex(i, n + 1)] = x[this.getIndex(i, 1)];
        }

        // Corners
        x[this.getIndex(0, 0)] = 0.5 * (x[this.getIndex(1, 0)] + x[this.getIndex(0, 1)]);
        x[this.getIndex(0, n + 1)] = 0.5 * (x[this.getIndex(1, n + 1)] + x[this.getIndex(0, n)]);
        x[this.getIndex(n + 1, 0)] = 0.5 * (x[this.getIndex(n, 0)] + x[this.getIndex(n + 1, 1)]);
        x[this.getIndex(n + 1, n + 1)] = 0.5 * (x[this.getIndex(n, n + 1)] + x[this.getIndex(n + 1, n)]);

        // Special handling for velocities: If we are advecting U or V, we might want to preserve the flow
        // But for periodic, simple wrap is usually enough.
    }

    private getIndex(x: number, y: number) {
        return Math.floor(x) + (this.n + 2) * Math.floor(y);
    }

    public getVelocity(x: number, y: number) {
        // x, y are normalized 0-1
        const n = this.n;
        let ix = x * n + 0.5;
        let iy = y * n + 0.5;

        if (ix < 0.5) ix = 0.5; if (ix > n + 0.5) ix = n + 0.5;
        const i0 = Math.floor(ix); const i1 = i0 + 1;
        if (iy < 0.5) iy = 0.5; if (iy > n + 0.5) iy = n + 0.5;
        const j0 = Math.floor(iy); const j1 = j0 + 1;

        const s1 = ix - i0; const s0 = 1 - s1;
        const t1 = iy - j0; const t0 = 1 - t1;

        const getSample = (f: Float32Array, i: number, j: number) => f[i + (n + 2) * j];

        const u = s0 * (t0 * getSample(this.u, i0, j0) + t1 * getSample(this.u, i0, j1)) +
            s1 * (t0 * getSample(this.u, i1, j0) + t1 * getSample(this.u, i1, j1));

        const v = s0 * (t0 * getSample(this.v, i0, j0) + t1 * getSample(this.v, i0, j1)) +
            s1 * (t0 * getSample(this.v, i1, j0) + t1 * getSample(this.v, i1, j1));

        return { u, v };
    }
}
