// Top-down solid height field rasterised from real triangle meshes.
//
// Each cell stores the height of the highest solid surface above it (or
// -Infinity where there is nothing). It is the idol's hitbox: collision hugs
// the actual sculpture — plinth tiers you can climb, the robe, offering bowls —
// instead of an invisible cylinder drawn around it.
//
// Only geometry whose lowest vertex sits below `below` is rasterised, so
// overhanging parts the characters can never touch (arms at 2.7 m, the halo at
// 3.3–5.5 m) do not turn into phantom columns of air at ground level.
import * as THREE from 'three';

const EPS = 1e-3; // closes hairline cracks between adjacent triangles

export function buildHeightField(meshes, { half = 2.75, cell = 0.035, below = Infinity } = {}) {
  const n = Math.ceil((2 * half) / cell);
  const data = new Float32Array(n * n).fill(-Infinity);
  const v = new THREE.Vector3();

  for (const mesh of meshes) {
    if (!mesh || !mesh.isMesh || !mesh.geometry) continue;
    mesh.updateWorldMatrix(true, false);
    const m = mesh.matrixWorld;
    const geo = mesh.geometry;
    const pos = geo.attributes.position;
    if (!pos) continue;
    const index = geo.index;
    const count = pos.count;

    // world-space vertex positions once per mesh
    const wx = new Float32Array(count);
    const wy = new Float32Array(count);
    const wz = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m);
      wx[i] = v.x; wy[i] = v.y; wz[i] = v.z;
    }

    const triCount = index ? index.count / 3 : count / 3;
    for (let t = 0; t < triCount; t++) {
      const i0 = index ? index.getX(t * 3) : t * 3;
      const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;
      const ay = wy[i0], by = wy[i1], cy = wy[i2];
      // skip anything that lives entirely above the reachable height
      if (below !== Infinity && Math.min(ay, by, cy) >= below) continue;

      const ax = wx[i0], az = wz[i0];
      const bx = wx[i1], bz = wz[i1];
      const cx = wx[i2], cz = wz[i2];

      const den = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(den) < 1e-12) continue; // vertical sliver: zero footprint
      const inv = 1 / den;

      let ix0 = Math.floor((Math.min(ax, bx, cx) + half) / cell);
      let ix1 = Math.floor((Math.max(ax, bx, cx) + half) / cell);
      let iz0 = Math.floor((Math.min(az, bz, cz) + half) / cell);
      let iz1 = Math.floor((Math.max(az, bz, cz) + half) / cell);
      if (ix0 < 0) ix0 = 0;
      if (iz0 < 0) iz0 = 0;
      if (ix1 > n - 1) ix1 = n - 1;
      if (iz1 > n - 1) iz1 = n - 1;
      if (ix0 > ix1 || iz0 > iz1) continue;

      for (let iz = iz0; iz <= iz1; iz++) {
        const pz = -half + (iz + 0.5) * cell;
        const row = iz * n;
        for (let ix = ix0; ix <= ix1; ix++) {
          const px = -half + (ix + 0.5) * cell;
          const w0 = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) * inv;
          const w1 = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) * inv;
          const w2 = 1 - w0 - w1;
          if (w0 < -EPS || w1 < -EPS || w2 < -EPS) continue;
          const h = w0 * ay + w1 * by + w2 * cy;
          const k = row + ix;
          if (h > data[k]) data[k] = h;
        }
      }
    }
  }

  const NONE = -Infinity;

  /** Top of the solid at (x, z), or -Infinity where there is none. */
  function heightAt(x, z) {
    const ix = Math.floor((x + half) / cell);
    const iz = Math.floor((z + half) / cell);
    if (ix < 0 || iz < 0 || ix >= n || iz >= n) return NONE;
    return data[iz * n + ix];
  }

  // the outer footprint of anything standing proud of the ground (the plinth's
  // bevelled rim drops below 0.3 m, so count every raised cell)
  let footprint = 0;
  let top = 0;
  for (let iz = 0; iz < n; iz++) {
    const z = -half + (iz + 0.5) * cell;
    for (let ix = 0; ix < n; ix++) {
      const h = data[iz * n + ix];
      if (h === NONE) continue;
      if (h > 0.08) {
        const x = -half + (ix + 0.5) * cell;
        footprint = Math.max(footprint, Math.hypot(x, z));
      }
      if (h > top) top = h;
    }
  }

  /** Debug: a coloured overlay of the field for `?hitbox=1`. */
  function debugMesh(offset = 0.015) {
    const positions = [];
    const colors = [];
    const c = new THREE.Color();
    const steps = 0.7;
    for (let iz = 0; iz < n; iz++) {
      for (let ix = 0; ix < n; ix++) {
        const h = data[iz * n + ix];
        if (h === NONE || h < 0.05) continue;
        const x0 = -half + ix * cell, x1 = x0 + cell;
        const z0 = -half + iz * cell, z1 = z0 + cell;
        const y = h + offset;
        // warm for low steps, green-gold for the high robe
        const f = Math.min(1, Math.max(0, (h - 0.2) / 2.0));
        c.setRGB(1.0 - 0.55 * f, 0.62 + 0.25 * f, 0.22 + 0.3 * f);
        positions.push(x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z0, x1, y, z1, x0, y, z1);
        for (let k = 0; k < 6; k++) colors.push(c.r, c.g, c.b);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const mat = new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, opacity: 0.62, side: THREE.DoubleSide,
      depthWrite: false, fog: false, toneMapped: false,
    });
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = 'HitboxDebug';
    mesh.renderOrder = 5;
    return mesh;
  }

  return {
    heightAt, n, cell, half, data, footprint, top, below, debugMesh,
    get isField() { return true; },
  };
}
