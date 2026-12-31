// Coarse 2D navigation grid for the villagers.
//
// Static solids (rocks, trees, the idol's real footprint, the edge of the
// meadow) are baked in once. Dynamic obstacles — in practice just the player's
// pilgrim — are passed to each query: their cells are blocked and the cells
// around them are made more expensive, so walkers route around the pilgrim
// (and around whatever else is in the way) instead of marching into them.
const SQRT2 = Math.SQRT2;
// dx, dz, step cost
const NEIGHBOURS = [
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
  [1, 1, SQRT2], [1, -1, SQRT2], [-1, 1, SQRT2], [-1, -1, SQRT2],
];

/**
 * Build a static nav base grid (1 = blocked): world edge, round obstacles, the
 * idol's footprint and the river. Pass the result as `preset` to createNav() so
 * several villagers can share one build (createNav copies the array).
 */
export function buildNavBase({ half = 10.6, cell = 0.42, obstacles = [], idolField = null, idolBlock = 0.12, river = null, riverPad = 0.3 } = {}) {
  const n = Math.ceil((2 * half) / cell);
  const base = new Uint8Array(n * n);
  const cx = (ix) => -half + (ix + 0.5) * cell;
  const cz = (iz) => -half + (iz + 0.5) * cell;

  // outside the working valley
  for (let iz = 0; iz < n; iz++) {
    for (let ix = 0; ix < n; ix++) {
      if (Math.hypot(cx(ix), cz(iz)) > half - 0.25) base[iz * n + ix] = 1;
    }
  }
  // round obstacles (rocks, trees, bushes, stepping stones, rest spots, buildings)
  for (const o of obstacles) {
    const r = o.r + 0.36;
    const ix0 = Math.max(0, Math.floor((o.x - r + half) / cell));
    const ix1 = Math.min(n - 1, Math.floor((o.x + r + half) / cell));
    const iz0 = Math.max(0, Math.floor((o.z - r + half) / cell));
    const iz1 = Math.min(n - 1, Math.floor((o.z + r + half) / cell));
    for (let iz = iz0; iz <= iz1; iz++) {
      for (let ix = ix0; ix <= ix1; ix++) {
        const dx = cx(ix) - o.x, dz = cz(iz) - o.z;
        if (dx * dx + dz * dz < r * r) base[iz * n + ix] = 1;
      }
    }
  }
  // the idol's physical footprint (body clearance sampled on the height field) —
  // only the few cells around the plinth can possibly be inside it
  if (idolField) {
    const clear = 0.24, R = 4.2;
    const ixA = Math.max(0, Math.floor((-R + half) / cell)), ixB = Math.min(n - 1, Math.ceil((R + half) / cell));
    const izA = Math.max(0, Math.floor((-R + half) / cell)), izB = Math.min(n - 1, Math.ceil((R + half) / cell));
    for (let iz = izA; iz <= izB; iz++) {
      for (let ix = ixA; ix <= ixB; ix++) {
        if (base[iz * n + ix]) continue;
        const x = cx(ix), z = cz(iz);
        if (
          idolField.heightAt(x, z) > idolBlock ||
          idolField.heightAt(x + clear, z) > idolBlock ||
          idolField.heightAt(x - clear, z) > idolBlock ||
          idolField.heightAt(x, z + clear) > idolBlock ||
          idolField.heightAt(x, z - clear) > idolBlock
        ) base[iz * n + ix] = 1;
      }
    }
  }
  // the river is not walkable (its water and a small bank pad)
  if (river) {
    for (let iz = 0; iz < n; iz++) {
      for (let ix = 0; ix < n; ix++) {
        if (base[iz * n + ix]) continue;
        if (river.isNear(cx(ix), cz(iz), riverPad)) base[iz * n + ix] = 1;
      }
    }
  }
  return { n, base };
}

export function createNav({ half = 10.6, cell = 0.42, obstacles = [], idolField = null, idolBlock = 0.12, river = null, preset = null } = {}) {
  const n = Math.ceil((2 * half) / cell);
  const base = preset && preset.n === n ? new Uint8Array(preset.base) : buildNavBase({ half, cell, obstacles, idolField, idolBlock, river }).base; // 1 = statically blocked
  const cx = (ix) => -half + (ix + 0.5) * cell;
  const cz = (iz) => -half + (iz + 0.5) * cell;

  // ---- search scratch (reused across queries) ----
  const N = n * n;
  const gScore = new Float32Array(N);
  const fScore = new Float32Array(N);
  const came = new Int32Array(N);
  const state = new Uint8Array(N); // 0 unseen, 1 open, 2 closed
  const heap = new Int32Array(N * 2);
  let heapLen = 0;

  function heapPush(idx) {
    let i = heapLen++;
    heap[i] = idx;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (fScore[heap[p]] <= fScore[heap[i]]) break;
      const t = heap[p]; heap[p] = heap[i]; heap[i] = t;
      i = p;
    }
  }
  function heapPop() {
    const top = heap[0];
    heapLen--;
    if (heapLen > 0) {
      heap[0] = heap[heapLen];
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i;
        if (l < heapLen && fScore[heap[l]] < fScore[heap[m]]) m = l;
        if (r < heapLen && fScore[heap[r]] < fScore[heap[m]]) m = r;
        if (m === i) break;
        const t = heap[i]; heap[i] = heap[m]; heap[m] = t;
        i = m;
      }
    }
    return top;
  }

  const cellIx = (x) => Math.max(0, Math.min(n - 1, Math.floor((x + half) / cell)));
  const cellIz = (z) => Math.max(0, Math.min(n - 1, Math.floor((z + half) / cell)));

  /**
   * A* from (sx, sz) to (gx, gz) avoiding static solids and dynamic circles
   * (dyn: [{x, z, r}]). Returns { points: [{x,z}, ...], goal: {x,z}, adjusted }.
   * If the goal itself is covered, the nearest free spot is used instead and
   * `adjusted` is true.
   */
  function findPath(sx, sz, gx, gz, dyn = [], dynPad = 0.46, softPad = 0.5) {
    for (let i = 0; i < N; i++) { gScore[i] = Infinity; state[i] = 0; came[i] = -1; }
    heapLen = 0;

    const dynPenalty = (x, z) => {
      let c = 0;
      for (let k = 0; k < dyn.length; k++) {
        const d = dyn[k];
        const rr = d.r + dynPad;
        const dx = x - d.x, dz = z - d.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < rr * rr) return 1e6;
        const sr = rr + softPad;
        if (d2 < sr * sr) {
          const t = 1 - (Math.sqrt(d2) - rr) / softPad; // 1 at the rim → 0 at the far edge
          c += 2.0 * t * t;
        }
      }
      return c;
    };
    const cellOpen = (ix, iz) => !base[iz * n + ix] && dynPenalty(cx(ix), cz(iz)) < 1e5;

    let sIx = cellIx(sx), sIz = cellIz(sz);
    const gIx = cellIx(gx), gIz = cellIz(gz);

    // A walker squeezed right up against the pilgrim may sit in a blocked cell:
    // start from the nearest free neighbour instead.
    if (!cellOpen(sIx, sIz)) {
      let best = -1, bestD = Infinity;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        const ix = sIx + dx, iz = sIz + dz;
        if (!cellOpen(ix, iz)) continue;
        const d = (cx(ix) - sx) ** 2 + (cz(iz) - sz) ** 2;
        if (d < bestD) { bestD = d; best = iz * n + ix; }
      }
      if (best < 0) return { points: [{ x: gx, z: gz }], goal: { x: gx, z: gz }, adjusted: false, blocked: true };
      sIx = best % n; sIz = (best / n) | 0;
    }
    const sNode = sIz * n + sIx;

    // Is the goal cell usable? Otherwise pick the closest free cell to it.
    let adjusted = false;
    let gNode = gIz * n + gIx;
    if (!cellOpen(gIx, gIz)) {
      adjusted = true;
      let best = -1, bestScore = Infinity;
      for (let rad = 1; rad <= 14 && best < 0; rad++) {
        for (let iz = Math.max(0, gIz - rad); iz <= Math.min(n - 1, gIz + rad); iz++) {
          for (let ix = Math.max(0, gIx - rad); ix <= Math.min(n - 1, gIx + rad); ix++) {
            if (Math.max(Math.abs(ix - gIx), Math.abs(iz - gIz)) !== rad) continue;
            if (!cellOpen(ix, iz)) continue;
            const sc = Math.hypot(cx(ix) - gx, cz(iz) - gz) + rad * cell * 0.35 + dynPenalty(cx(ix), cz(iz)) * 0.1;
            if (sc < bestScore) { bestScore = sc; best = iz * n + ix; }
          }
        }
      }
      if (best < 0) return { points: [{ x: gx, z: gz }], goal: { x: gx, z: gz }, adjusted: false, blocked: true };
      gNode = best;
    }
    const goal = adjusted ? { x: cx(gNode % n), z: cz((gNode / n) | 0) } : { x: gx, z: gz };
    if (gNode === sNode) return { points: [{ x: goal.x, z: goal.z }], goal, adjusted };

    const heuristic = (ix, iz) => {
      const dx = Math.abs(ix - gIx), dz = Math.abs(iz - gIz);
      const lo = Math.min(dx, dz), hi = Math.max(dx, dz);
      return (hi - lo) + lo * SQRT2;
    };
    gScore[sNode] = 0;
    fScore[sNode] = heuristic(sIx, sIz);
    state[sNode] = 1;
    heapPush(sNode);
    let found = false;
    while (heapLen > 0) {
      const cur = heapPop();
      if (state[cur] === 2) continue;
      state[cur] = 2;
      if (cur === gNode) { found = true; break; }
      const ix = cur % n, iz = (cur / n) | 0;
      for (let k = 0; k < 8; k++) {
        const nb = NEIGHBOURS[k];
        const nx = ix + nb[0], nz = iz + nb[1];
        if (nx < 0 || nz < 0 || nx >= n || nz >= n) continue;
        const ni = nz * n + nx;
        if (base[ni] || state[ni] === 2) continue;
        const pen = dynPenalty(cx(nx), cz(nz));
        if (pen >= 1e5) continue;
        if (nb[0] !== 0 && nb[1] !== 0) {
          // diagonal: both orthogonal neighbours must be free (no corner cutting)
          if (base[iz * n + nx] || base[nz * n + ix]) continue;
          if (dynPenalty(cx(nx), cz(iz)) >= 1e5 || dynPenalty(cx(ix), cz(nz)) >= 1e5) continue;
        }
        const tentative = gScore[cur] + nb[2] * (1 + pen);
        if (tentative < gScore[ni]) {
          gScore[ni] = tentative;
          came[ni] = cur;
          fScore[ni] = tentative + heuristic(nx, nz) * 1.001;
          state[ni] = 1;
          heapPush(ni);
        }
      }
    }
    if (!found) return { points: [{ x: goal.x, z: goal.z }], goal, adjusted, blocked: true };

    // reconstruct cells from goal back to start (excluding the start cell)
    const cells = [];
    for (let c = gNode; c !== -1 && c !== sNode; c = came[c]) cells.push(c);
    cells.reverse();
    const raw = cells.map((c) => ({ x: cx(c % n), z: cz((c / n) | 0) }));
    raw.push({ x: goal.x, z: goal.z });

    // ---- string-pulling: skip waypoints we can walk straight past ----
    const segClear = (x0, z0, x1, z1) => {
      const len = Math.hypot(x1 - x0, z1 - z0);
      const steps = Math.max(1, Math.ceil(len / 0.14));
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        const x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
        if (base[cellIz(z) * n + cellIx(x)]) return false;
      }
      for (const d of dyn) {
        const rr = d.r + dynPad * 0.85;
        const vx = x1 - x0, vz = z1 - z0;
        const l2 = vx * vx + vz * vz || 1e-6;
        const t = Math.max(0, Math.min(1, ((d.x - x0) * vx + (d.z - z0) * vz) / l2));
        const px = x0 + vx * t, pz = z0 + vz * t;
        if ((px - d.x) ** 2 + (pz - d.z) ** 2 < rr * rr) return false;
      }
      return true;
    };
    const out = [];
    let ax = sx, az = sz;
    let i = 0, guard = 0;
    while (i < raw.length && guard++ < 200) {
      let best = i;
      for (let j = raw.length - 1; j > i; j--) {
        if (segClear(ax, az, raw[j].x, raw[j].z)) { best = j; break; }
      }
      const p = raw[best];
      out.push(p);
      ax = p.x; az = p.z;
      i = best + 1;
    }
    return { points: out, goal, adjusted };
  }

  return { findPath, n, cell, half, base, cellIx, cellIz, cx, cz };
}
