// The clearing: sky, sunlight, mossy meadow, wildflowers, stones, trees and drifting motes.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { NOISE_GLSL, rng, clamp, lerp, smoothstep, TAU, pick } from './util.js';
import { createStoneMaterial } from './stone.js';
import { VILLAGE, onVillageDirt, villageTreeBlocked, villageFloraSkip, villageGroundTint } from './village.js';

export const SUN_DIR = new THREE.Vector3(-0.60, 0.50, 0.62).normalize(); // points towards the sun
export const FOG_COLOR = new THREE.Color('#f0d4ae');
export const FOG_DENSITY = 0.0115;

// --------------------------------------------------------------------------
//  The river: a stream that curves through the forest behind the clearing and
//  down its right-hand side. Sampled once into a polyline; groundHeight()
//  carves its bed and banks, and the water mesh reads the same samples.
// --------------------------------------------------------------------------
const RIVER_CTRL = [
  // upper reaches: out of the north-west hills, past the far side of the valley
  [-140, -64], [-120, -51], [-100, -43], [-82, -33], [-66, -24], [-52, -17], [-39, -8], [-30, -1.5],
  // the bend that cradles the clearing
  [-21, -8.2], [-13.2, -12.6], [-6.0, -13.2], [1.2, -14.1], [8.2, -13.0],
  [13.2, -8.3], [15.2, -1.6], [15.0, 5.4], [17.0, 11.2], [22.5, 16.0], [31.5, 20.5],
  // lower reaches: off to the south-east
  [44, 27.5], [60, 31], [80, 41], [100, 56], [120, 67], [140, 80],
];
const RIVER = [];
(function sampleRiver() {
  const pts = RIVER_CTRL, SUB = 20;
  let s = 0, px = 0, pz = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    for (let k = 0; k < SUB; k++) {
      const t = k / SUB, t2 = t * t, t3 = t2 * t;
      const x = 0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const z = 0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      if (RIVER.length) s += Math.hypot(x - px, z - pz);
      px = x; pz = z;
      RIVER.push({ x, z, s });
    }
  }
  const last = pts[pts.length - 1];
  s += Math.hypot(last[0] - px, last[1] - pz);
  RIVER.push({ x: last[0], z: last[1], s });
  const total = s;
  for (const p of RIVER) {
    const t = p.s / total;
    p.t = t;
    p.hw = 2.9 + 0.42 * Math.sin(t * 8.2 + 0.6) + 0.14 * Math.sin(t * 21.0 + 1.7); // half-width
    p.wy = 0.06 + 0.30 * Math.sin(t * 4.6 + 0.9); // water level
  }
})();
const RIVER_N = RIVER.length;

const _rq = { d: 0, t: 0, hw: 0, wy: 0, cx: 0, cz: 0, nx: 0, nz: 0 };
/** Nearest point on the river centreline. Writes into `out` and returns it. */
function riverQuery(x, z, out = _rq) {
  let bi = 0, bd = Infinity;
  for (let i = 0; i < RIVER_N; i += 10) {
    const p = RIVER[i]; const dx = p.x - x, dz = p.z - z; const d2 = dx * dx + dz * dz;
    if (d2 < bd) { bd = d2; bi = i; }
  }
  const i0 = Math.max(0, bi - 10), i1 = Math.min(RIVER_N - 1, bi + 10);
  bd = Infinity;
  for (let i = i0; i <= i1; i++) {
    const p = RIVER[i]; const dx = p.x - x, dz = p.z - z; const d2 = dx * dx + dz * dz;
    if (d2 < bd) { bd = d2; bi = i; }
  }
  let best = Infinity, cx = 0, cz = 0, ct = 0, chw = 2.5, cwy = 0;
  for (let j = Math.max(0, bi - 1); j <= Math.min(RIVER_N - 2, bi); j++) {
    const a = RIVER[j], b = RIVER[j + 1];
    const vx = b.x - a.x, vz = b.z - a.z; const l2 = vx * vx + vz * vz || 1e-9;
    let u = ((x - a.x) * vx + (z - a.z) * vz) / l2;
    u = u < 0 ? 0 : (u > 1 ? 1 : u);
    const px = a.x + vx * u, pz = a.z + vz * u;
    const dx = x - px, dz = z - pz; const d2 = dx * dx + dz * dz;
    if (d2 < best) {
      best = d2; cx = px; cz = pz;
      ct = a.t + (b.t - a.t) * u; chw = a.hw + (b.hw - a.hw) * u; cwy = a.wy + (b.wy - a.wy) * u;
    }
  }
  const d = Math.sqrt(best);
  out.d = d; out.t = ct; out.hw = chw; out.wy = cwy; out.cx = cx; out.cz = cz;
  if (d > 1e-4) { out.nx = (x - cx) / d; out.nz = (z - cz) / d; } else { out.nx = 0; out.nz = 1; }
  return out;
}

// radius (from the idol) at which the water begins along each 0.5° ray — used by
// the god's hand to know how far out over the river a follower may be dropped
const R_IN = new Float32Array(720);
{
  const q = { d: 0, t: 0, hw: 0, wy: 0, cx: 0, cz: 0, nx: 0, nz: 0 };
  for (let k = 0; k < 720; k++) {
    const a = (k / 720) * TAU, ca = Math.cos(a), sa = Math.sin(a);
    let hit = 99;
    for (let r = 8.0; r <= 20; r += 0.05) {
      riverQuery(ca * r, sa * r, q);
      if (q.d < q.hw + 0.1) { hit = r; break; }
    }
    R_IN[k] = hit;
  }
  const src = R_IN.slice();
  for (let k = 0; k < 720; k++) {
    let m = src[k];
    for (let j = -3; j <= 3; j++) m = Math.min(m, src[(k + j + 720) % 720]);
    R_IN[k] = m;
  }
}
function riverInnerEdge(x, z) {
  const a = Math.atan2(z, x);
  const k = Math.round(((a < 0 ? a + TAU : a) / TAU) * 720) % 720;
  return R_IN[k];
}

// --------------------------------------------------------------------------
//  Terrain height: a flat clearing in a shallow, softly rolling valley, with
//  the river's bed and banks carved into it
// --------------------------------------------------------------------------
function baseHeight(x, z) {
  const r = Math.hypot(x, z);
  const flat = smoothstep(2.7, 8.5, r);
  let h =
    (0.40 * Math.sin(x * 0.085 + 1.3) * Math.cos(z * 0.075 + 0.4) +
      0.19 * Math.sin(x * 0.19 + 0.5) * Math.sin(z * 0.17 + 1.1)) *
    flat;
  const ang = Math.atan2(z, x);
  // rolling rim hills: a broad gentle valley floor around the clearing, the long
  // forest walk and the far village (r < 84), climbing to a wooded ridge at the
  // edge of the world (r 84 → 134)
  const hill = smoothstep(84, 134, r);
  h += hill * (3.0 + 1.7 * Math.sin(ang * 2.0 + 0.6) + 0.9 * Math.sin(ang * 5.0 + 1.1)) + hill * hill * 4.2;
  return h;
}

function carveRiver(x, z, base) {
  const q = riverQuery(x, z);
  const d = q.d, hw = q.hw, wy = q.wy;
  const edge = hw, bank = edge + 2.9;
  if (d >= bank) return base;
  if (d <= edge) {
    const u = d / edge;
    return wy - 0.04 - 0.5 * (1 - smoothstep(0.1, 1.0, u));
  }
  const lip = Math.max(base, wy + 0.32);
  if (d <= edge + 1.25) {
    return lerp(wy - 0.04, lip, smoothstep(edge, edge + 1.25, d));
  }
  return lerp(lip, base, smoothstep(edge + 1.25, bank, d));
}

export function groundHeight(x, z) {
  return carveRiver(x, z, baseHeight(x, z));
}

/** River helpers for the rest of the game (water mask, bank points for wading out…). */
export const river = {
  samples: RIVER,
  query(x, z, out) { return riverQuery(x, z, out); },
  /** Within `pad` metres of the water's edge (pad 0 = the waterline). */
  isNear(x, z, pad = 0) { const q = riverQuery(x, z); return q.d < q.hw + pad; },
  innerEdge: riverInnerEdge,
  /** Water state at a point: in the stream? how deep? where is the nearest bank on this side? */
  at(x, z) {
    const q = riverQuery(x, z);
    const d = q.d, hw = q.hw, wy = q.wy, cx = q.cx, cz = q.cz, nx = q.nx, nz = q.nz;
    const water = d < hw + 0.02;
    const out = { water, wy, hw, d, depth: 0, bank: null };
    if (!water) return out;
    out.depth = Math.max(0, wy - groundHeight(x, z));
    out.bank = { x: cx + nx * (hw + 1.15), z: cz + nz * (hw + 1.15) };
    return out;
  },
};

// --------------------------------------------------------------------------
//  Sky dome with gradient, sun glow and slow painterly clouds
// --------------------------------------------------------------------------
export function createSky() {
  const uniforms = {
    uTime: { value: 0 },
    uSunDir: { value: SUN_DIR.clone() },
    uMoonDir: { value: new THREE.Vector3(0.2, 0.8, 0.5).normalize() },
    uMoonVis: { value: 0 },
    uStars: { value: 0 },
    uFlash: { value: 0 },
    uHorizon: { value: new THREE.Color('#fad5ae') },
    uMid: { value: new THREE.Color('#a6c8e8') },
    uZenith: { value: new THREE.Color('#5b8ac8') },
    uSunColor: { value: new THREE.Color('#ffd8a2') },
    uCloudLight: { value: new THREE.Color('#fff3e2') },
    uCloudShade: { value: new THREE.Color('#c9b6c4') },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: true,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 mv = viewMatrix * vec4(position + cameraPosition * 0.0, 1.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uHorizon;
      uniform vec3 uMid;
      uniform vec3 uZenith;
      uniform vec3 uSunColor;
      uniform vec3 uCloudLight;
      uniform vec3 uCloudShade;
      uniform vec3 uMoonDir;
      uniform float uMoonVis;
      uniform float uStars;
      uniform float uFlash;
      ${NOISE_GLSL}
      float hash12(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }
      void main() {
        vec3 d = normalize(vDir);
        float y = d.y;
        vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.26, y));
        col = mix(col, uZenith, smoothstep(0.14, 0.82, y));

        // warm haze sitting on the horizon, stronger towards the sun
        float sd = max(dot(d, uSunDir), 0.0);
        col = mix(col, uHorizon * 1.05, (1.0 - smoothstep(-0.02, 0.14, y)) * 0.42);
        col += uSunColor * pow(sd, 5.0) * 0.22;
        col += uSunColor * pow(sd, 40.0) * 0.55;
        float disc = smoothstep(0.99935, 0.99986, sd);
        col += uSunColor * disc * 16.0;

        // stars + a faint river of starlight, only once the sky is dark
        if (uStars > 0.001 && y > 0.02) {
          vec2 suv = d.xz / (y + 0.24) * 19.0;
          float st = 0.0;
          for (int k = 0; k < 2; k++) {
            vec2 uv2 = suv * (k == 0 ? 1.0 : 2.37) + vec2(13.1, 7.7) * float(k + 1);
            vec2 g = floor(uv2);
            vec2 f = fract(uv2);
            float hsh = hash12(g + float(k) * 17.0);
            vec2 c = vec2(fract(hsh * 17.31), fract(hsh * 91.73));
            float dist = length(f - c);
            float sz = 0.035 + 0.05 * fract(hsh * 53.17);
            float core = smoothstep(sz, 0.0, dist);
            float tw = 0.62 + 0.38 * sin(uTime * (1.4 + hsh * 3.0) + hsh * 40.0);
            st += core * tw * step(0.42, fract(hsh * 7.77)) * (k == 0 ? 1.0 : 0.6);
          }
          float mw = fbm3(vec3(d.xz * 2.3 + d.y, 4.1)) - 0.52; // faint milky band
          vec3 starCol = mix(vec3(0.78, 0.84, 1.0), vec3(1.0, 0.92, 0.80), fract(d.x * 13.0 + d.z * 7.0));
          col += (starCol * st * 1.7 + vec3(0.05, 0.07, 0.12) * max(mw, 0.0) * 1.2) * uStars * smoothstep(0.03, 0.28, y);
        }
        // the moon: soft halo, pale disc with a little mottling
        if (uMoonVis > 0.001) {
          float md = max(dot(d, uMoonDir), 0.0);
          float halo = pow(md, 240.0) * 0.5 + pow(md, 20.0) * 0.06;
          col += vec3(0.55, 0.68, 1.0) * halo * uMoonVis;
          float mdisc = smoothstep(0.99945, 0.99978, md);
          float limb = smoothstep(0.99945, 0.99992, md);
          float mott = 0.86 + 0.14 * vnoise(d * 620.0) + 0.06 * vnoise(d * 1500.0);
          vec3 mcol = vec3(0.93, 0.95, 1.06) * mott * (0.72 + 0.34 * limb);
          col = mix(col, mcol * 2.05, mdisc * uMoonVis);
        }

        // painterly cloud banks
        vec2 cuv = d.xz / (max(y, 0.0) + 0.17);
        cuv = cuv * 0.85 + vec2(uTime * 0.006, uTime * 0.0025);
        float n = fbm3(vec3(cuv * 0.9, 1.7)) + 0.5 * fbm3(vec3(cuv * 2.3 + 5.0, 3.1));
        float cloudMask = smoothstep(0.82, 1.20, n) * smoothstep(0.015, 0.20, y);
        vec2 sOff = uSunDir.xz * 0.28;
        float nSun = fbm3(vec3((cuv + sOff) * 0.9, 1.7)) + 0.5 * fbm3(vec3((cuv + sOff) * 2.3 + 5.0, 3.1));
        float lit = clamp((n - nSun) * 3.2 + 0.55, 0.0, 1.0);
        vec3 cloudCol = mix(uCloudShade, uCloudLight, lit) + uSunColor * pow(sd, 3.0) * 0.5;
        cloudCol = mix(cloudCol, cloudCol * vec3(0.82, 0.86, 0.95), smoothstep(0.35, 0.8, y) * 0.5);
        col = mix(col, cloudCol, cloudMask * 0.86);
        // lightning lights up the cloud deck from inside
        col += vec3(0.62, 0.70, 0.92) * uFlash * (0.10 + 0.62 * cloudMask);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(320, 48, 32), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  mesh.name = 'Sky';
  return { mesh, uniforms };
}

// --------------------------------------------------------------------------
//  Terrain mesh (vertex-coloured, receives shadows; mostly hidden by grass)
// --------------------------------------------------------------------------
function buildTerrain() {
  const SIZE = 280;
  const SEG = 300;
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cGrassA = new THREE.Color('#4c7a30');
  const cGrassB = new THREE.Color('#7ea34a');
  const cGrassC = new THREE.Color('#a3b661');
  const cSoil = new THREE.Color('#7d6a4a');
  const cMoss = new THREE.Color('#5f7f38');
  const cSand = new THREE.Color('#988c70');
  const cBed = new THREE.Color('#4c4a42');
  const tmp = new THREE.Color();
  const rq = { d: 0, t: 0, hw: 0, wy: 0, cx: 0, cz: 0, nx: 0, nz: 0 };
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = groundHeight(x, z);
    pos.setY(i, y);
    const r = Math.hypot(x, z);
    const n = 0.5 + 0.5 * Math.sin(x * 0.31 + 1.2) * Math.cos(z * 0.27 + 0.4);
    const n2 = 0.5 + 0.5 * Math.sin(x * 0.9 + z * 0.7 + 2.0);
    tmp.copy(cGrassA).lerp(cGrassB, clamp(n * 0.8 + n2 * 0.2));
    tmp.lerp(cGrassC, smoothstep(30, 100, r) * 0.45 * n2);
    // trampled soil / moss apron around the idol's plinth
    const apron = 1.0 - smoothstep(2.5, 4.6, r + (n2 - 0.5) * 1.2);
    tmp.lerp(n > 0.5 ? cMoss : cSoil, apron * 0.85);
    // the worn footpath heading out to the front
    const px = 0.9 * Math.sin((z - 3.2) * 0.33) + 0.2 * (z - 3.2) * 0.3;
    const onPath = smoothstep(1.25, 0.2, Math.abs(x - px)) * smoothstep(12.5, 9.5, z) * smoothstep(2.8, 3.4, z);
    tmp.lerp(cSoil, onPath * 0.65);
    // the river: sandy/pebbly banks, darker wet bed under the water
    riverQuery(x, z, rq);
    if (rq.d < rq.hw + 1.6) {
      const bankK = 1 - smoothstep(rq.hw + 0.05, rq.hw + 1.35, rq.d);
      if (bankK > 0.001) tmp.lerp(cSand, bankK * 0.74);
      const wetK = 1 - smoothstep(rq.hw * 0.5, rq.hw + 0.2, rq.d);
      if (wetK > 0.001) tmp.lerp(cBed, wetK * 0.9);
    }
    // the village: worn earth on its green, around the cottages and along the trail
    const vk = villageGroundTint(x, z, n2);
    if (vk > 0.001) tmp.lerp(cSoil, vk);
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1.0,
    metalness: 0.0,
    envMapIntensity: 0.35,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'Terrain';
  return mesh;
}

// --------------------------------------------------------------------------
//  Grass: one instanced draw call of wind-blown blades
// --------------------------------------------------------------------------
function buildGrass(rand, avoided) {
  const MAX = 118000;
  const offsets = [];
  const data = [];
  let tries = 0;
  while (offsets.length / 3 < MAX && tries < MAX * 8) {
    tries++;
    const r = Math.sqrt(rand()) * 73.0;
    const a = rand() * TAU;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (r < 2.72) continue;
    if (river.isNear(x, z, 0.12)) continue; // the river & its wet edge stay bare
    if (villageFloraSkip(x, z)) continue; // trodden earth on the village green and trail
    // thinner far out, but keep the village glade and the forest trail lush
    const nearVillage = Math.hypot(x - VILLAGE.center.x, z - VILLAGE.center.z) < 21;
    if (r > 34 && !nearVillage && rand() < 0.4) continue;
    let blocked = false;
    for (let i = 0; i < avoided.length; i++) {
      const o = avoided[i];
      const dx = x - o.x;
      const dz = z - o.z;
      if (dx * dx + dz * dz < o.r * o.r) { blocked = true; break; }
    }
    if (blocked) continue;
    const y = groundHeight(x, z) - 0.03;
    const tall = rand() < 0.06 ? 0.2 : 0;
    const h = 0.2 + Math.pow(rand(), 1.7) * 0.3 + tall;
    offsets.push(x, y, z);
    data.push(h, rand() * TAU, rand() * TAU, rand());
  }
  const count = offsets.length / 3;

  const ts = [0.0, 0.34, 0.68, 1.0];
  const pos = [];
  const idx = [];
  for (let i = 0; i < ts.length; i++) {
    const t = ts[i];
    const hw = lerp(0.034, 0.0035, Math.pow(t, 1.15));
    const zb = 0.34 * t * t;
    pos.push(-hw, t, zb, hw, t, zb);
    if (i < ts.length - 1) {
      const a = i * 2;
      idx.push(a, a + 1, a + 3, a, a + 3, a + 2);
    }
  }
  const base = new THREE.BufferGeometry();
  base.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  base.setIndex(idx);

  const geo = new THREE.InstancedBufferGeometry();
  geo.index = base.index;
  geo.setAttribute('position', base.attributes.position);
  geo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(new Float32Array(offsets), 3));
  geo.setAttribute('aData', new THREE.InstancedBufferAttribute(new Float32Array(data), 4));
  geo.instanceCount = count;

  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uFogColor: { value: FOG_COLOR.clone() },
      uFogDensity: { value: FOG_DENSITY },
      uCamPos: { value: new THREE.Vector3() },
      uTint: { value: new THREE.Color(1, 1, 1) },
      uWind: { value: 1 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aOffset;
      attribute vec4 aData;
      uniform float uTime;
      uniform float uWind;
      varying float vT;
      varying float vTone;
      varying vec3 vWPos;
      void main() {
        float t = position.y;
        float h = aData.x;
        vec3 p = vec3(position.x * (0.8 + 0.55 * aData.w), t * h, position.z * h);
        float c = cos(aData.y), s = sin(aData.y);
        p.xz = mat2(c, -s, s, c) * p.xz;
        vec3 wp = aOffset + p;
        float gust = sin(uTime * 0.85 + wp.x * 0.14 + wp.z * 0.10) * 0.5 + 0.5;
        gust = gust * gust;
        float sway = sin(uTime * 1.9 + aData.z + wp.x * 0.33 + wp.z * 0.25) * 0.6
                   + sin(uTime * 3.3 + aData.z * 1.7 + wp.x * 0.95 - wp.z * 0.8) * 0.22;
        vec2 windDir = vec2(0.78, 0.62);
        float push = sway * (0.38 + 0.62 * gust);
        float k = t * t * h;
        wp.xz += windDir * push * k * 0.9 * uWind;
        wp.y -= push * abs(push) * t * h * 0.16;
        vWPos = wp;
        vT = t;
        vTone = aData.w;
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform vec3 uCamPos;
      uniform vec3 uTint;
      varying float vT;
      varying float vTone;
      varying vec3 vWPos;
      void main() {
        vec3 deep = vec3(0.035, 0.080, 0.022);
        vec3 mid = vec3(0.115, 0.235, 0.050);
        vec3 tip = vec3(0.38, 0.52, 0.125);
        vec3 col = mix(deep, mid, smoothstep(0.0, 0.52, vT));
        col = mix(col, tip, smoothstep(0.42, 1.0, vT) * (0.5 + 0.5 * vTone));
        // a few blades catch golden light along their tips
        col = mix(col, col * vec3(1.5, 1.18, 0.55), smoothstep(0.80, 1.0, vTone) * smoothstep(0.5, 1.0, vT) * 0.75);
        col += vec3(0.10, 0.070, 0.020) * smoothstep(0.55, 1.0, vT);
        col *= uTint; // time-of-day tint
        float d = distance(vWPos, uCamPos);
        float f = 1.0 - exp(-uFogDensity * uFogDensity * d * d);
        col = mix(col, uFogColor, f);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  mat.name = 'Grass';
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.name = 'Grass';
  return mesh;
}

// --------------------------------------------------------------------------
//  Wildflowers: instanced stems + petals, clustered in little drifts
// --------------------------------------------------------------------------
function buildFlowers(rand, avoided) {
  const PALETTE = ['#fff3d6', '#fffaf0', '#ffe27a', '#ffc0cf', '#cdb9f2', '#b9d8ff', '#ff9d7e', '#ffffff'];
  const offsets = [];
  const data = [];
  const tints = [];
  const place = (x, z) => {
    const r = Math.hypot(x, z);
    if (r < 3.05 || r > 60) return;
    if (river.isNear(x, z, 0.15)) return;
    if (villageFloraSkip(x, z)) return;
    for (const o of avoided) {
      const dx = x - o.x, dz = z - o.z;
      if (dx * dx + dz * dz < o.r * o.r) return;
    }
    const y = groundHeight(x, z) - 0.015;
    offsets.push(x, y, z);
    data.push(0.2 + rand() * 0.2, rand() * TAU, rand() * TAU, rand());
    tints.push(pick(rand, PALETTE));
  };
  // drifts
  for (let c = 0; c < 108; c++) {
    const a = rand() * TAU;
    const rr = 3.6 + Math.pow(rand(), 0.78) * 51;
    const cx = Math.cos(a) * rr;
    const cz = Math.sin(a) * rr;
    const color = pick(rand, PALETTE);
    const n = 14 + Math.floor(rand() * 26);
    for (let i = 0; i < n; i++) {
      const rad = Math.pow(rand(), 0.7) * 1.15;
      const th = rand() * TAU;
      const x = cx + Math.cos(th) * rad;
      const z = cz + Math.sin(th) * rad;
      const before = tints.length;
      place(x, z);
      if (tints.length > before) tints[tints.length - 1] = rand() < 0.82 ? color : pick(rand, PALETTE);
    }
  }
  // scattered singles
  for (let i = 0; i < 880; i++) {
    const a = rand() * TAU;
    const rr = 3.2 + Math.pow(rand(), 0.82) * 55;
    place(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  const count = offsets.length / 3;

  // ---- geometry: two crossed stem quads + a 6-petal blossom + centre ----
  const pos = [];
  const col = [];
  const petal = [];
  const idx = [];
  const push = (x, y, z, r, g, b, p) => { pos.push(x, y, z); col.push(r, g, b); petal.push(p); return pos.length / 3 - 1; };
  const stemCol = [0.12, 0.24, 0.06];
  for (let k = 0; k < 2; k++) {
    const c = Math.cos(k * Math.PI * 0.5), s = Math.sin(k * Math.PI * 0.5);
    const w = 0.012;
    const a = push(-w * c, 0, -w * s, ...stemCol, 0);
    const b = push(w * c, 0, w * s, ...stemCol, 0);
    const d = push(-w * 0.6 * c, 1, -w * 0.6 * s, ...stemCol, 0);
    const e = push(w * 0.6 * c, 1, w * 0.6 * s, ...stemCol, 0);
    idx.push(a, b, e, a, e, d);
  }
  const NP = 6;
  for (let k = 0; k < NP; k++) {
    const a = (k / NP) * TAU;
    const ca = Math.cos(a), sa = Math.sin(a);
    const inner = 0.014, mid = 0.042, outer = 0.072, wv = 0.036, lift = 0.016, tilt = 0.22;
    const P = (r, t, y) => [ca * r - sa * t, 1.0 + y, sa * r + ca * t];
    const i0 = push(...P(inner, 0, 0.0), 1, 1, 1, 1);
    const l = push(...P(mid, -wv, lift), 1, 1, 1, 1);
    const tip = push(...P(outer, 0, tilt), 1, 1, 1, 1);
    const r = push(...P(mid, wv, lift), 1, 1, 1, 1);
    idx.push(i0, l, tip, i0, tip, r);
  }
  // centre
  const cc = push(0, 1.015, 0, 1.0, 0.82, 0.35, 2);
  const ring = [];
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * TAU;
    ring.push(push(Math.cos(a) * 0.02, 1.015, Math.sin(a) * 0.02, 1.0, 0.82, 0.35, 2));
  }
  for (let k = 0; k < 5; k++) idx.push(cc, ring[k], ring[(k + 1) % 5]);

  const base = new THREE.BufferGeometry();
  base.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  base.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  base.setAttribute('aPetal', new THREE.Float32BufferAttribute(petal, 1));
  base.setIndex(idx);

  const tintArr = new Float32Array(count * 3);
  const tc = new THREE.Color();
  for (let i = 0; i < count; i++) { tc.set(tints[i]); tintArr[i * 3] = tc.r; tintArr[i * 3 + 1] = tc.g; tintArr[i * 3 + 2] = tc.b; }

  const geo = new THREE.InstancedBufferGeometry();
  geo.index = base.index;
  geo.setAttribute('position', base.attributes.position);
  geo.setAttribute('color', base.attributes.color);
  geo.setAttribute('aPetal', base.attributes.aPetal);
  geo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(new Float32Array(offsets), 3));
  geo.setAttribute('aData', new THREE.InstancedBufferAttribute(new Float32Array(data), 4));
  geo.setAttribute('aTint', new THREE.InstancedBufferAttribute(tintArr, 3));
  geo.instanceCount = count;

  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uFogColor: { value: FOG_COLOR.clone() },
      uFogDensity: { value: FOG_DENSITY },
      uCamPos: { value: new THREE.Vector3() },
      uTint: { value: new THREE.Color(1, 1, 1) },
      uWind: { value: 1 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aOffset;
      attribute vec4 aData;
      attribute vec3 aTint;
      attribute vec3 color;
      attribute float aPetal;
      uniform float uTime;
      uniform float uWind;
      varying vec3 vCol;
      varying vec3 vTint;
      varying float vPetal;
      varying float vT;
      varying vec3 vWPos;
      void main() {
        float h = aData.x * 1.3;
        vec3 p = vec3(position.x, position.y * h, position.z);
        float c = cos(aData.y), s = sin(aData.y);
        p.xz = mat2(c, -s, s, c) * p.xz;
        vec3 wp = aOffset + p;
        float gust = sin(uTime * 0.85 + wp.x * 0.14 + wp.z * 0.10) * 0.5 + 0.5;
        float sway = sin(uTime * 1.9 + aData.z + wp.x * 0.33 + wp.z * 0.25) * 0.6
                   + sin(uTime * 3.0 + aData.z * 1.7 + wp.x * 0.9 - wp.z * 0.8) * 0.22;
        vec2 windDir = vec2(0.78, 0.62);
        float t = clamp(position.y, 0.0, 1.15);
        wp.xz += windDir * sway * (0.35 + 0.65 * gust) * t * t * 0.26 * uWind;
        vCol = color;
        vTint = aTint;
        vPetal = aPetal;
        vT = t;
        vWPos = wp;
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform vec3 uCamPos;
      uniform vec3 uTint;
      varying vec3 vCol;
      varying vec3 vTint;
      varying float vPetal;
      varying float vT;
      varying vec3 vWPos;
      void main() {
        vec3 col = vCol;
        if (vPetal > 1.5) {
          col = vec3(1.0, 0.74, 0.28);
        } else if (vPetal > 0.5) {
          // petals: instance tint, a touch brighter towards the curled tips
          col = vTint * mix(0.68, 1.14, smoothstep(0.99, 1.13, vT));
        } else {
          col = vCol * 0.8;
        }
        // warm sunlight wash
        col *= vec3(1.12, 1.02, 0.86);
        col *= uTint; // time-of-day tint
        float d = distance(vWPos, uCamPos);
        float f = 1.0 - exp(-uFogDensity * uFogDensity * d * d);
        col = mix(col, uFogColor, f);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  mat.name = 'Flowers';
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.name = 'Flowers';
  return mesh;
}

// --------------------------------------------------------------------------
//  Geometry helpers for stones, tubes and trees
// --------------------------------------------------------------------------
function smoothNoise3(x, y, z) {
  return (
    Math.sin(x * 1.7 + Math.cos(y * 2.1 + 1.3)) * 0.5 +
    Math.sin(y * 2.3 + Math.cos(z * 1.9 + 0.4)) * 0.3 +
    Math.sin(z * 2.9 + Math.cos(x * 2.7 + 2.2)) * 0.2
  );
}

function makeRockGeometry(radius, detail, seed, squash = 0.72) {
  let geo = new THREE.IcosahedronGeometry(1, detail);
  geo = mergeVertices(geo, 1e-4);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = smoothNoise3(v.x * 1.6 + seed, v.y * 1.6 + seed * 0.7, v.z * 1.6 - seed);
    const n2 = smoothNoise3(v.x * 3.4 - seed, v.y * 3.1 + seed, v.z * 3.6 + seed * 1.3);
    const k = radius * (1.0 + 0.24 * n + 0.09 * n2);
    v.multiplyScalar(k);
    v.y *= squash;
    // flatten the underside so rocks sit grounded
    if (v.y < -radius * squash * 0.35) v.y = -radius * squash * 0.35 - (v.y + radius * squash * 0.35) * 0.25;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/** Irregular flat stepping-stone slab, top a little domed. */
function makeSlabGeometry(radius, seed, thickness = 0.11, seg = 22) {
  const rand = rng(seed);
  const phase = rand() * TAU;
  const positions = [];
  const indices = [];
  const rings = 4;
  // centre top
  positions.push(0, thickness, 0);
  for (let ri = 1; ri <= rings; ri++) {
    const f = ri / rings;
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * TAU;
      const edge = 1.0 + 0.13 * Math.sin(a * 3 + phase) + 0.08 * Math.sin(a * 5 + phase * 2.1) + 0.05 * Math.sin(a * 7 + 1.0);
      const r = radius * f * edge;
      const dome = thickness * (1.0 - f * f * 0.45) + (f < 1 ? 0.012 * smoothNoise3(Math.cos(a) * 2 + seed, Math.sin(a) * 2, f * 2) : 0);
      positions.push(Math.cos(a) * r, dome, Math.sin(a) * r);
    }
  }
  // top fan + quads
  for (let j = 0; j < seg; j++) indices.push(0, 1 + ((j + 1) % seg), 1 + j);
  for (let ri = 1; ri < rings; ri++) {
    const a0 = 1 + (ri - 1) * seg;
    const b0 = 1 + ri * seg;
    for (let j = 0; j < seg; j++) {
      const j1 = (j + 1) % seg;
      indices.push(a0 + j, a0 + j1, b0 + j1, a0 + j, b0 + j1, b0 + j);
    }
  }
  // outer skirt down to the ground
  const skirtTop = 1 + (rings - 1) * seg;
  const skirtBottom = positions.length / 3;
  for (let j = 0; j < seg; j++) {
    const a = (j / seg) * TAU;
    const topIdx = skirtTop + j;
    const x = positions[topIdx * 3], z = positions[topIdx * 3 + 2];
    positions.push(x * 1.03, -thickness * 0.65, z * 1.03);
  }
  for (let j = 0; j < seg; j++) {
    const j1 = (j + 1) % seg;
    indices.push(skirtTop + j, skirtTop + j1, skirtBottom + j1, skirtTop + j, skirtBottom + j1, skirtBottom + j);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function makeTubeGeometry(points, r0, r1, radial = 8, capStart = false) {
  // Gentle Catmull-Rom resample for smooth bends
  const curvePts = [];
  const SAMPLES = Math.max(6, points.length * 4);
  for (let s = 0; s < SAMPLES; s++) {
    const t = (s / (SAMPLES - 1)) * (points.length - 1);
    const k = Math.min(Math.floor(t), points.length - 2);
    const f = t - k;
    const p0 = points[Math.max(k - 1, 0)], p1 = points[k], p2 = points[k + 1], p3 = points[Math.min(k + 2, points.length - 1)];
    const out = new THREE.Vector3();
    for (const key of ['x', 'y', 'z']) {
      const a = p0[key], b = p1[key], c = p2[key], d = p3[key];
      out[key] = 0.5 * (2 * b + (-a + c) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (-a + 3 * b - 3 * c + d) * f * f * f);
    }
    curvePts.push(out);
  }
  const pos = [];
  const cols = [];
  const idx = [];
  const tangents = [];
  for (let i = 0; i < SAMPLES; i++) {
    const a = curvePts[Math.max(i - 1, 0)], b = curvePts[Math.min(i + 1, SAMPLES - 1)];
    tangents.push(new THREE.Vector3().subVectors(b, a).normalize());
  }
  let nrm = new THREE.Vector3(1, 0, 0);
  const t0 = tangents[0];
  nrm.sub(t0.clone().multiplyScalar(nrm.dot(t0))).normalize();
  for (let i = 0; i < SAMPLES; i++) {
    const t = tangents[i];
    if (i > 0) {
      const prev = tangents[i - 1];
      const axis = new THREE.Vector3().crossVectors(prev, t);
      const l = axis.length();
      if (l > 1e-6) {
        nrm.applyAxisAngle(axis.normalize(), Math.asin(Math.min(1, l)));
      }
      nrm.sub(t.clone().multiplyScalar(nrm.dot(t))).normalize();
    }
    const bin = new THREE.Vector3().crossVectors(t, nrm).normalize();
    const f = i / (SAMPLES - 1);
    const rad = lerp(r0, r1, Math.pow(f, 0.85)) * (1.0 + 0.05 * Math.sin(i * 1.7));
    for (let j = 0; j < radial; j++) {
      const a = (j / radial) * TAU;
      const px = curvePts[i].x + (Math.cos(a) * nrm.x + Math.sin(a) * bin.x) * rad;
      const py = curvePts[i].y + (Math.cos(a) * nrm.y + Math.sin(a) * bin.y) * rad;
      const pz = curvePts[i].z + (Math.cos(a) * nrm.z + Math.sin(a) * bin.z) * rad;
      pos.push(px, py, pz);
      const shade = 0.72 + 0.28 * Math.sin(px * 3.1 + py * 2.3 + pz * 1.7);
      cols.push(shade, shade * 0.94, shade * 0.86);
    }
  }
  for (let i = 0; i < SAMPLES - 1; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * radial + j, b = i * radial + ((j + 1) % radial), c = (i + 1) * radial + ((j + 1) % radial), d = (i + 1) * radial + j;
      idx.push(a, b, c, a, c, d);
    }
  }
  if (capStart) {
    const ci = pos.length / 3;
    pos.push(curvePts[0].x, curvePts[0].y, curvePts[0].z);
    cols.push(0.7, 0.66, 0.6);
    for (let j = 0; j < radial; j++) idx.push(ci, j, (j + 1) % radial);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// --------------------------------------------------------------------------
//  Trees & bushes with instanced leaves (one draw call for all foliage)
// --------------------------------------------------------------------------
const LEAF_PALETTES = [
  ['#4f8430', '#6b9c3b', '#84b145', '#44752c', '#97ba51'], // fresh summer green
  ['#457731', '#62913a', '#78a443', '#38642a', '#8cac4e'], // deep green
  ['#598432', '#789f3c', '#93b148', '#50752e', '#a8b753'], // sunlit olive
  ['#82933b', '#9da247', '#6d8435', '#b0a64e', '#627a39'], // golden-green
];

function buildTreesAndBushes(rand) {
  // x, z are world positions. Canopy blobs are offsets from the tree base.
  const BASE_TREES = [
    { x: -8.7, z: -5.9, lean: [-0.4, -0.5], h: 5.4, r: 0.36, palette: 0, blobs: [
      [0.2, 5.9, 0.1, 2.55], [-1.5, 5.1, 0.6, 1.85], [1.8, 5.2, -0.3, 1.95], [0.3, 6.9, -0.9, 1.7], [-0.2, 5.4, 1.5, 1.5], [0.9, 6.2, 1.0, 1.5],
    ], leaves: 2500 },
    { x: 9.6, z: -5.2, lean: [0.5, -0.3], h: 5.0, r: 0.32, palette: 1, blobs: [
      [-0.1, 5.3, 0.2, 2.2], [-1.5, 4.9, -0.3, 1.55], [1.3, 4.8, 0.4, 1.65], [0.2, 6.3, -0.4, 1.45], [0.6, 4.9, -1.3, 1.4],
    ], leaves: 1900 },
    { x: -10.6, z: 2.6, lean: [-0.3, 0.3], h: 5.6, r: 0.38, palette: 2, blobs: [
      [0.2, 6.2, 0.0, 2.5], [-1.6, 5.6, 0.7, 1.75], [1.6, 5.5, 0.5, 1.8], [0.0, 7.2, -0.8, 1.65], [-0.6, 5.6, -1.4, 1.5],
    ], leaves: 2300 },
    { x: 11.0, z: 4.4, lean: [0.3, 0.2], h: 4.6, r: 0.28, palette: 0, blobs: [
      [0.0, 5.0, 0.1, 2.05], [1.4, 4.6, 0.3, 1.5], [-1.3, 4.6, -0.2, 1.55], [0.1, 5.9, -0.5, 1.4],
    ], leaves: 1500 },
    { x: 2.2, z: -13.2, lean: [0.2, -0.2], h: 6.0, r: 0.4, palette: 1, blobs: [
      [0.0, 6.6, 0.0, 2.8], [-1.9, 5.9, 0.4, 1.9], [1.8, 6.0, -0.4, 2.0], [0.3, 7.7, -0.8, 1.8], [0.0, 6.2, 1.7, 1.6],
    ], leaves: 2200 },
    { x: -15.5, z: -11.5, lean: [-0.3, -0.3], h: 6.4, r: 0.4, palette: 0, blobs: [
      [0.0, 7.0, 0.0, 3.0], [-2.0, 6.3, 0.5, 2.0], [2.1, 6.4, -0.2, 2.1], [0.2, 8.3, -0.7, 1.9],
    ], leaves: 2300 },
    { x: 15.8, z: -10.5, lean: [0.3, -0.2], h: 6.2, r: 0.4, palette: 2, blobs: [
      [0.0, 6.8, 0.0, 2.9], [2.0, 6.2, 0.4, 2.0], [-2.0, 6.2, -0.3, 1.9], [-0.2, 8.1, 0.6, 1.8],
    ], leaves: 2100 },
    { x: -14.0, z: 12.0, lean: [-0.2, 0.2], h: 5.6, r: 0.34, palette: 1, blobs: [
      [0.0, 6.2, 0.0, 2.5], [-1.6, 5.6, 0.5, 1.7], [1.6, 5.5, -0.3, 1.7], [0.2, 7.2, -0.3, 1.5],
    ], leaves: 1700 },
    { x: 14.6, z: 13.0, lean: [0.2, 0.2], h: 5.4, r: 0.34, palette: 0, blobs: [
      [0.0, 5.9, 0.0, 2.4], [1.5, 5.4, 0.5, 1.6], [-1.5, 5.4, -0.2, 1.65], [0.0, 6.8, 0.4, 1.45],
    ], leaves: 1600 },
    // one small ornamental tree just off the clearing's front-left, for foreground framing
    { x: -6.4, z: 6.7, lean: [-0.15, 0.15], h: 3.3, r: 0.2, palette: 3, blobs: [
      [0.0, 3.7, 0.0, 1.45], [-0.9, 3.4, 0.3, 1.05], [0.9, 3.45, 0.1, 1.0], [0.1, 4.4, -0.3, 0.95],
    ], leaves: 1050 },
  ];
  // hand-placed trees that would stand in the river are left out; the forest
  // generator below fills the ring in around them instead
  const trees = BASE_TREES.filter((t) => !river.isNear(t.x, t.z, 1.9) && !villageTreeBlocked(t.x, t.z));

  // ---- young forest: more broadleaf trees between the clearing and the backdrop ----
  {
    const fr = rng(9071);
    // sightlines to keep open: the home god camera, the cutscene's opening cameras
    const CAM_HOME = { x: 5.1, y: 7.1, z: 16.8, dx: -5.1, dy: -5.05, dz: -14.5 };
    { const l = Math.hypot(CAM_HOME.dx, CAM_HOME.dy, CAM_HOME.dz); CAM_HOME.dx /= l; CAM_HOME.dy /= l; CAM_HOME.dz /= l; }
    const CLEAR_CAMS = [{ x: 5.3, z: 13.3, r: 5.0 }, { x: 3.8, z: 11.5, r: 4.0 }];
    const taken = trees.map((t) => ({ x: t.x, z: t.z, rad: Math.max(2.4, t.h * 0.34 + 1.2) }));
    let made = 0, tries = 0;
    while (made < 235 && tries < 30000) {
      tries++;
      const a = fr() * TAU;
      const rr = 12.3 + Math.pow(fr(), 1.06) * 58.0;
      const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      if (river.isNear(x, z, 2.3)) continue;
      if (villageTreeBlocked(x, z)) continue; // keep the village glade and its footpath open
      const h = 3.5 + fr() * 3.2;
      // keep clear of the home camera (nothing in front of the lens or right beside it)
      if (Math.hypot(x - CAM_HOME.x, z - CAM_HOME.z) < 6.8) continue;
      {
        const vx = x - CAM_HOME.x, vy = h * 0.95 - CAM_HOME.y, vz = z - CAM_HOME.z;
        const vd = Math.hypot(vx, vy, vz);
        if (vd < 21 && (vx * CAM_HOME.dx + vy * CAM_HOME.dy + vz * CAM_HOME.dz) / vd > 0.80) continue;
      }
      if (CLEAR_CAMS.some((c) => Math.hypot(x - c.x, z - c.z) < c.r)) continue;
      if (taken.some((o) => Math.hypot(o.x - x, o.z - z) < o.rad + 0.95)) continue;
      const tr = 0.2 + fr() * 0.16;
      const palette = Math.floor(fr() * 4);
      const lean = [(fr() - 0.5) * 0.5, (fr() - 0.5) * 0.5];
      const blobs = [[(fr() - 0.5) * 0.6, h * 1.04, (fr() - 0.5) * 0.6, h * (0.36 + fr() * 0.08)]];
      const nb = 3 + Math.floor(fr() * 3);
      for (let b = 0; b < nb; b++) {
        const ba = (b / nb) * TAU + fr() * 0.8;
        blobs.push([Math.cos(ba) * h * 0.27, h * (0.86 + fr() * 0.34), Math.sin(ba) * h * 0.27, h * (0.21 + fr() * 0.1)]);
      }
      trees.push({ x, z, lean, h, r: tr, palette, blobs, leaves: Math.round(250 + h * 48) });
      taken.push({ x, z, rad: Math.max(2.4, h * 0.34 + 1.2) });
      made++;
    }
  }

  const bushes = [
    { x: -6.9, z: -2.4, palette: 1, blobs: [[0, 0.55, 0, 0.75], [0.6, 0.45, 0.2, 0.5], [-0.5, 0.5, -0.2, 0.55]], leaves: 330 },
    { x: 7.6, z: -2.0, palette: 2, blobs: [[0, 0.5, 0, 0.7], [-0.55, 0.42, 0.15, 0.48], [0.55, 0.46, -0.1, 0.5]], leaves: 300 },
    { x: 8.4, z: 7.4, palette: 0, blobs: [[0, 0.55, 0, 0.8], [0.65, 0.45, 0.25, 0.5], [-0.5, 0.48, 0.1, 0.55]], leaves: 330 },
    { x: -3.6, z: 8.6, palette: 3, blobs: [[0, 0.5, 0, 0.72], [0.55, 0.42, -0.2, 0.48]], leaves: 270 },
    { x: 4.6, z: -8.2, palette: 1, blobs: [[0, 0.55, 0, 0.8], [-0.65, 0.45, 0.2, 0.5], [0.5, 0.48, 0.3, 0.52]], leaves: 300 },
    { x: -12.2, z: -1.2, palette: 2, blobs: [[0, 0.55, 0, 0.8], [0.6, 0.45, 0.2, 0.5], [-0.5, 0.5, -0.2, 0.5]], leaves: 280 },
    // the wider meadow along the forest trail & the far village edge
    { x: -15.6, z: 10.4, palette: 1, blobs: [[0, 0.55, 0, 0.78], [0.6, 0.46, 0.2, 0.5], [-0.5, 0.5, -0.2, 0.52]], leaves: 300 },
    { x: -20.6, z: 4.0, palette: 3, blobs: [[0, 0.5, 0, 0.74], [0.55, 0.44, 0.2, 0.5]], leaves: 270 },
    { x: -30.0, z: 14.6, palette: 2, blobs: [[0, 0.52, 0, 0.76], [0.58, 0.44, 0.2, 0.5], [-0.5, 0.5, -0.2, 0.5]], leaves: 280 },
    { x: -36.6, z: 7.4, palette: 0, blobs: [[0, 0.55, 0, 0.78], [0.6, 0.46, 0.2, 0.5], [-0.5, 0.5, -0.2, 0.52]], leaves: 290 },
    { x: -61.4, z: 22.2, palette: 0, blobs: [[0, 0.55, 0, 0.8], [0.62, 0.45, 0.22, 0.5], [-0.5, 0.48, -0.15, 0.52]], leaves: 300 },
    { x: -50.0, z: 32.2, palette: 2, blobs: [[0, 0.52, 0, 0.76], [0.58, 0.44, 0.2, 0.5], [-0.5, 0.5, -0.2, 0.5]], leaves: 280 },
    { x: -43.2, z: 27.4, palette: 1, blobs: [[0, 0.5, 0, 0.72], [0.5, 0.42, -0.2, 0.48], [-0.52, 0.46, 0.2, 0.5]], leaves: 280 },
    { x: 5.8, z: 16.6, palette: 0, blobs: [[0, 0.55, 0, 0.78], [0.6, 0.46, 0.2, 0.5], [-0.5, 0.5, -0.2, 0.52]], leaves: 300 },
  ];

  const obstacles = []; // {x, z, r} to steer villagers / block stones
  const barkGeos = [];
  const barkTreeIds = []; // per-vertex tree index for the cuttable trees (-1 = bushes / far ring)
  const pushBark = (geo, id) => {
    barkGeos.push(geo);
    const n = geo.attributes.position.count;
    for (let i = 0; i < n; i++) barkTreeIds.push(id);
  };
  const leafMatrices = [];
  const leafColors = [];
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0);

  const addLeaves = (wx, wy, wz, blobs, count, palette) => {
    const pal = LEAF_PALETTES[palette % LEAF_PALETTES.length];
    const weights = blobs.map((b) => b[3] * b[3]);
    const totalW = weights.reduce((a, b) => a + b, 0);
    for (let i = 0; i < count; i++) {
      let pickW = rand() * totalW;
      let bi = 0;
      for (; bi < blobs.length - 1; bi++) { pickW -= weights[bi]; if (pickW <= 0) break; }
      const b = blobs[bi];
      // random direction, pushed towards the outer shell of the blob
      const u = rand() * 2 - 1;
      const th = rand() * TAU;
      const sq = Math.sqrt(Math.max(0, 1 - u * u));
      const dx = sq * Math.cos(th), dy = u, dz = sq * Math.sin(th);
      const rr = b[3] * (0.42 + 0.58 * Math.cbrt(rand()));
      const x = wx + b[0] + dx * rr;
      const y = wy + b[1] + dy * rr * 0.88;
      const z = wz + b[2] + dz * rr;
      // leaf faces mostly outwards & up, with some randomness
      const n = new THREE.Vector3(dx + (rand() - 0.5) * 1.1, dy * 0.6 + 0.55 + (rand() - 0.5) * 0.7, dz + (rand() - 0.5) * 1.1).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
      const spin = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), rand() * TAU);
      q.multiply(spin);
      const sc = 0.72 + rand() * 0.66;
      dummy.position.set(x, y, z);
      dummy.quaternion.copy(q);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      leafMatrices.push(dummy.matrix.clone());
      // palette mixing: mostly mid-tones, some deep, a few bright sunlit leaves
      const pi = Math.floor(rand() * pal.length);
      color.set(pal[pi]);
      const shade = 0.78 + rand() * 0.38;
      color.multiplyScalar(shade);
      // leaf-age blessing: darken those deep inside the blob
      const inner = rr / b[3];
      color.multiplyScalar(0.72 + 0.34 * inner);
      leafColors.push(color.r, color.g, color.b);
    }
  };

  let treeSerial = 0;
  for (const t of trees) {
    const gy = groundHeight(t.x, t.z);
    // per-tree identity + chopping state (axe hits blink the whole tree, 0 hp fells it)
    t.id = treeSerial++;
    t.maxHp = t.h >= 5.2 ? 4 : 3;
    t.hp = t.maxHp; t.alive = true; t.hitT = 0; t.reservedBy = null;
    // collision circle matches the visible trunk (makeTubeGeometry base radius t.r * 1.15),
    // not an inflated keep-away ring around the foliage
    const treeObstacle = { x: t.x, z: t.z, r: t.r * 1.15, tree: true };
    obstacles.push(treeObstacle);
    t._obstacle = treeObstacle;
    t.leafStart = leafMatrices.length;
    // trunk + branches
    const topX = t.x + t.lean[0] * 0.9, topZ = t.z + t.lean[1] * 0.9;
    const trunkPts = [
      new THREE.Vector3(t.x, gy - 0.25, t.z),
      new THREE.Vector3(t.x + t.lean[0] * 0.25, gy + t.h * 0.3, t.z + t.lean[1] * 0.25),
      new THREE.Vector3(t.x + t.lean[0] * 0.6, gy + t.h * 0.62, t.z + t.lean[1] * 0.6),
      new THREE.Vector3(topX, gy + t.h, topZ),
    ];
    const trunkGeo = makeTubeGeometry(trunkPts, t.r * 1.15, t.r * 0.42, 9, false);
    // brown vertex colours (the tube builder writes grayscale; tint via colour attribute)
    const tc = trunkGeo.attributes.color;
    for (let i = 0; i < tc.count; i++) {
      const s = tc.getX(i);
      tc.setXYZ(i, 0.21 * s + 0.04, 0.155 * s + 0.03, 0.105 * s + 0.02);
    }
    pushBark(trunkGeo, t.id);
    // branches to the lower canopy blobs
    for (let bi = 1; bi < Math.min(t.blobs.length, 4); bi++) {
      const b = t.blobs[bi];
      const startY = gy + t.h * (0.55 + bi * 0.07);
      const start = new THREE.Vector3(t.x + t.lean[0] * 0.6, startY, t.z + t.lean[1] * 0.6);
      const end = new THREE.Vector3(t.x + b[0] * 0.82, gy + b[1] - b[3] * 0.15, t.z + b[2] * 0.82);
      const mid = start.clone().lerp(end, 0.5).add(new THREE.Vector3(0, 0.35, 0));
      const bGeo = makeTubeGeometry([start, mid, end], t.r * 0.5, t.r * 0.16, 7, false);
      const bc = bGeo.attributes.color;
      for (let i = 0; i < bc.count; i++) {
        const s = bc.getX(i);
        bc.setXYZ(i, 0.20 * s + 0.04, 0.15 * s + 0.03, 0.10 * s + 0.02);
      }
      pushBark(bGeo, t.id);
    }
    addLeaves(t.x, gy, t.z, t.blobs, t.leaves, t.palette);
    t.leafCount = leafMatrices.length - t.leafStart;
  }

  for (const b of bushes) {
    const gy = groundHeight(b.x, b.z);
    // bushes are soft foliage with no hit box — people and goats walk straight through them
    if (river.isNear(b.x, b.z, 0.6)) continue;
    if (onVillageDirt(b.x, b.z)) continue; // not on the trodden green, trail or cottage floors
    addLeaves(b.x, gy - 0.12, b.z, b.blobs, b.leaves, b.palette);
    // a couple of little twigs poking out
    for (let k = 0; k < 2; k++) {
      const a = rand() * TAU;
      const s = new THREE.Vector3(b.x + Math.cos(a) * 0.1, gy - 0.05, b.z + Math.sin(a) * 0.1);
      const e = new THREE.Vector3(b.x + Math.cos(a) * 0.35, gy + 0.55, b.z + Math.sin(a) * 0.35);
      const g = makeTubeGeometry([s, s.clone().lerp(e, 0.5).add(new THREE.Vector3(0.06, 0.05, 0)), e], 0.045, 0.015, 6, false);
      const bc = g.attributes.color;
      for (let i = 0; i < bc.count; i++) {
        const sh = bc.getX(i);
        bc.setXYZ(i, 0.22 * sh + 0.03, 0.16 * sh + 0.025, 0.10 * sh + 0.02);
      }
      pushBark(g, -1);
    }
  }

  // ---- distant tree line ringing the meadow (depth + softened by fog) ----
  const farRand = rng(4242);
  const FAR_N = 190;
  for (let i = 0; i < FAR_N; i++) {
    const a = (i / FAR_N) * TAU + (farRand() - 0.5) * 0.2;
    const rr = 70 + Math.pow(farRand(), 0.9) * 48.0;
    const x = Math.cos(a) * rr;
    const z = Math.sin(a) * rr;
    if (river.isNear(x, z, 2.8)) continue; // the river slips between the far trees
    if (villageTreeBlocked(x, z)) continue;
    const gy = groundHeight(x, z);
    const h = 6.2 + farRand() * 4.2;
    const r = 0.32 + farRand() * 0.2;
    const spread = 0.9 + farRand() * 0.55;
    const blobs = [
      [0, h * 1.1, 0, h * 0.42 * spread],
      [h * 0.24, h * 0.96, h * 0.1, h * 0.3 * spread],
      [-h * 0.25, h * 0.98, -h * 0.08, h * 0.31 * spread],
      [h * 0.03, h * 1.36, -h * 0.08, h * 0.27 * spread],
      [-h * 0.05, h * 0.9, h * 0.26, h * 0.26 * spread],
    ];
    const lean = (farRand() - 0.5) * 0.7;
    const trunkPts = [
      new THREE.Vector3(x, gy - 0.4, z),
      new THREE.Vector3(x + lean * 0.3, gy + h * 0.4, z + lean * 0.2),
      new THREE.Vector3(x + lean, gy + h * 0.92, z + lean * 0.4),
    ];
    const trunkGeo = makeTubeGeometry(trunkPts, r * 1.2, r * 0.42, 7, false);
    const tc = trunkGeo.attributes.color;
    for (let k = 0; k < tc.count; k++) {
      const s = tc.getX(k);
      tc.setXYZ(k, 0.21 * s + 0.04, 0.155 * s + 0.03, 0.105 * s + 0.02);
    }
    pushBark(trunkGeo, -1);
    addLeaves(x, gy, z, blobs, 380 + Math.floor(h * 36), i % 4);
  }

  // ---- bark mesh ----
  const barkGeo = mergeGeometries(barkGeos, false);
  barkGeo.setAttribute('aTreeId', new THREE.BufferAttribute(new Float32Array(barkTreeIds), 1));
  // per-tree state texture sampled in the bark shader: R = alive, G = hit flash
  const TREE_TEX_W = 1024;
  const treeStateData = new Uint8Array(TREE_TEX_W * 4);
  for (let i = 0; i < TREE_TEX_W; i++) { treeStateData[i * 4] = 255; treeStateData[i * 4 + 3] = 255; }
  const treeStateTex = new THREE.DataTexture(treeStateData, TREE_TEX_W, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
  treeStateTex.magFilter = THREE.NearestFilter; treeStateTex.minFilter = THREE.NearestFilter;
  treeStateTex.generateMipmaps = false; treeStateTex.needsUpdate = true;
  const treeUniforms = {
    uTreeState: { value: treeStateTex },
    uTreeTexW: { value: TREE_TEX_W },
    uTreeTime: { value: 0 },
  };
  const barkMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0.0, envMapIntensity: 0.3 });
  barkMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTreeState = treeUniforms.uTreeState;
    shader.uniforms.uTreeTexW = treeUniforms.uTreeTexW;
    shader.uniforms.uTreeTime = treeUniforms.uTreeTime;
    shader.vertexShader = 'attribute float aTreeId;\nuniform sampler2D uTreeState;\nuniform float uTreeTexW;\nuniform float uTreeTime;\nvarying float vTreeHit;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float tAlive = 1.0;
        float tHit = 0.0;
        if (aTreeId >= 0.0) {
          vec4 ts = texture2D(uTreeState, vec2((aTreeId + 0.5) / uTreeTexW, 0.5));
          tAlive = ts.r;
          tHit = ts.g;
        }
        vTreeHit = tHit;
        if (tAlive > 0.5 && tHit > 0.004) {
          // hit blink: the whole tree shudders and flashes
          float hh = max(0.0, transformed.y);
          float sway = sin(uTreeTime * 52.0 + transformed.x * 3.3 + transformed.z * 2.9) * tHit * 0.34 * (0.22 + hh * 0.06);
          transformed.x += sway;
          transformed.z += sway * 0.6;
        }`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        if (tAlive < 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);`);
    shader.fragmentShader = 'varying float vTreeHit;\n' + shader.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.9, 0.6), clamp(vTreeHit * 1.05, 0.0, 1.0));`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += vec3(1.0, 0.74, 0.32) * vTreeHit * 1.45;`);
  };
  barkMat.customProgramCacheKey = () => 'sg-tree-bark-v1';
  const bark = new THREE.Mesh(barkGeo, barkMat);
  bark.castShadow = true;
  bark.receiveShadow = true;
  bark.name = 'TreeBark';
  // the same collapse for the shadow pass, so felled trunks don't cast ghost shadows
  const barkDepthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  barkDepthMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTreeState = treeUniforms.uTreeState;
    shader.uniforms.uTreeTexW = treeUniforms.uTreeTexW;
    shader.vertexShader = 'attribute float aTreeId;\nuniform sampler2D uTreeState;\nuniform float uTreeTexW;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float tdAlive = 1.0;
        if (aTreeId >= 0.0) tdAlive = texture2D(uTreeState, vec2((aTreeId + 0.5) / uTreeTexW, 0.5)).r;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        if (tdAlive < 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);`);
  };
  barkDepthMat.customProgramCacheKey = () => 'sg-tree-bark-depth-v1';
  bark.customDepthMaterial = barkDepthMat;

  // ---- leaf geometry: a slightly folded diamond, length along X, width along Y, normal +Z ----
  const leafPos = [
    -0.5, 0, 0, // 0 base
    0.0, 0.30, 0.05, // 1 upper side
    0.5, 0, 0, // 2 tip
    0.0, -0.30, 0.05, // 3 lower side
    0.02, 0, 0.10, // 4 ridge (slightly raised)
  ];
  const leafUv = [-0.5, 0, 0, 0.3, 0.5, 0, 0, -0.3, 0.02, 0];
  const leafIdx = [0, 4, 1, 1, 4, 2, 2, 4, 3, 3, 4, 0];
  const leafGeo = new THREE.BufferGeometry();
  leafGeo.setAttribute('position', new THREE.Float32BufferAttribute(leafPos, 3));
  leafGeo.setAttribute('aUv', new THREE.Float32BufferAttribute(leafUv, 2));
  leafGeo.setIndex(leafIdx);

  const nLeaves = leafMatrices.length;
  const leafMat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: SUN_DIR.clone() },
      uFogColor: { value: FOG_COLOR.clone() },
      uFogDensity: { value: FOG_DENSITY },
      uCamPos: { value: new THREE.Vector3() },
      uTint: { value: new THREE.Color(1, 1, 1) },
      uWind: { value: 1 },
    },
    vertexShader: /* glsl */ `
      attribute vec2 aUv;
      uniform float uTime;
      uniform float uWind;
      varying vec2 vUv;
      varying vec3 vWPos;
      varying vec3 vN;
      varying vec3 vLeafPos;
      varying vec3 vInstCol;
      void main() {
        vec3 p = position;
        vec3 instCol = vec3(1.0);
        #ifdef USE_INSTANCING_COLOR
          instCol = instanceColor;
        #endif
        float phase = instanceMatrix[3].x * 1.9 + instanceMatrix[3].y * 1.3 + instanceMatrix[3].z * 1.6;
        // leaves flutter along their normal, tips moving most
        p.z += 0.16 * sin(uTime * 2.7 + phase + p.x * 4.0) * (p.x + 0.5);
        vec4 wp = modelMatrix * instanceMatrix * vec4(p, 1.0);
        // slow canopy sway
        float sway = sin(uTime * 0.8 + instanceMatrix[3].x * 0.33 + instanceMatrix[3].z * 0.27);
        wp.xz += vec2(0.78, 0.62) * sway * 0.055 * (wp.y * 0.25) * uWind;
        wp.y += sin(uTime * 1.7 + phase) * 0.012;
        vUv = aUv;
        vWPos = wp.xyz;
        vLeafPos = p;
        vInstCol = instCol;
        vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * vec3(0.0, 0.0, 1.0));
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform vec3 uCamPos;
      uniform vec3 uTint;
      varying vec2 vUv;
      varying vec3 vWPos;
      varying vec3 vN;
      varying vec3 vLeafPos;
      varying vec3 vInstCol;
      void main() {
        vec3 N = normalize(vN);
        if (!gl_FrontFacing) N = -N;
        vec3 base = vInstCol;
        // simple leaf vein & edge shading
        float vein = 1.0 - smoothstep(0.0, 0.11, abs(vLeafPos.y));
        float edge = smoothstep(-0.5, 0.5, vLeafPos.x);
        vec3 col = base * mix(0.80, 1.08, edge);
        col = mix(col, col * 1.12 + vec3(0.015, 0.02, 0.0), vein * 0.35);
        // sunlight: wrap diffuse + translucent back-light
        float ndl = dot(N, uSunDir);
        float diff = clamp(ndl * 0.55 + 0.45, 0.0, 1.0);
        float back = clamp(-ndl * 0.5 + 0.5, 0.0, 1.0);
        col *= vec3(0.31, 0.41, 0.35) + vec3(1.0, 0.93, 0.72) * (diff * 0.66 + back * back * 0.26);
        // warmer leaves higher / nearer the sun
        col += vec3(0.035, 0.022, 0.0) * clamp(N.y * 0.5 + 0.5, 0.0, 1.0);
        col *= uTint; // time-of-day tint
        float d = distance(vWPos, uCamPos);
        float f = 1.0 - exp(-uFogDensity * uFogDensity * d * d);
        col = mix(col, uFogColor, f);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  leafMat.name = 'Leaves';
  const leaves = new THREE.InstancedMesh(leafGeo, leafMat, nLeaves);
  for (let i = 0; i < nLeaves; i++) leaves.setMatrixAt(i, leafMatrices[i]);
  leaves.instanceMatrix.needsUpdate = true;
  leaves.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(leafColors), 3);
  leaves.castShadow = true;
  leaves.receiveShadow = true;
  leaves.frustumCulled = false;
  leaves.name = 'Leaves';

  return { bark, leaves, obstacles, trees, leafBaseMats: leafMatrices, treeStateData, treeStateTex, treeUniforms };
}

// --------------------------------------------------------------------------
//  Drifting pollen / dust motes catching the low sun
// --------------------------------------------------------------------------
function buildMotes(rand) {
  const N = 320;
  const pos = [];
  const seed = [];
  for (let i = 0; i < N; i++) {
    const r = Math.sqrt(rand()) * 36;
    const a = rand() * TAU;
    pos.push(Math.cos(a) * r, 0.35 + rand() * 7.5, Math.sin(a) * r);
    seed.push(rand(), rand(), 0.5 + rand());
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 3));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: 1 },
      uSunDir: { value: SUN_DIR.clone() },
      uNight: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aSeed;
      uniform float uTime;
      uniform float uPixelRatio;
      uniform float uNight;
      varying float vAlpha;
      void main() {
        vec3 p = position;
        float t = uTime;
        p.x += sin(t * 0.19 + aSeed.x * 6.28) * 0.9 + sin(t * 0.41 + aSeed.y * 6.28) * 0.25;
        p.z += cos(t * 0.16 + aSeed.y * 6.28) * 0.9;
        p.y += sin(t * 0.23 + aSeed.x * 6.28) * 0.55;
        vec4 mv = viewMatrix * modelMatrix * vec4(p, 1.0);
        float twinkle = 0.55 + 0.45 * sin(t * (0.8 + aSeed.y) + aSeed.x * 20.0);
        vAlpha = twinkle * smoothstep(0.5, 2.4, -mv.z) * (0.5 + 0.5 * aSeed.z) * (1.0 - 0.88 * uNight);
        gl_PointSize = aSeed.z * uPixelRatio * 26.0 / max(1.0, -mv.z);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c);
        float a = smoothstep(0.5, 0.05, d);
        vec3 col = vec3(1.0, 0.78, 0.45) * a * vAlpha * 0.75;
        gl_FragColor = vec4(col, a * vAlpha);
      }
    `,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.name = 'PollenMotes';
  return pts;
}

// --------------------------------------------------------------------------
//  Fireflies: warm drifting sparks low over the meadow after dark
// --------------------------------------------------------------------------
function buildFireflies(rand) {
  const N = 110;
  const pos = [];
  const seed = [];
  for (let i = 0; i < N; i++) {
    const r = 3.4 + Math.sqrt(rand()) * 27;
    const a = rand() * TAU;
    pos.push(Math.cos(a) * r, 0.35 + Math.pow(rand(), 1.4) * 1.9, Math.sin(a) * r);
    seed.push(rand(), rand(), 0.35 + rand() * 0.65);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 3));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: 1 },
      uNight: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aSeed;
      uniform float uTime;
      uniform float uPixelRatio;
      uniform float uNight;
      varying float vAlpha;
      void main() {
        vec3 p = position;
        float t = uTime;
        p.x += sin(t * (0.17 + aSeed.x * 0.2) + aSeed.y * 6.28) * 0.9 + sin(t * 0.9 + aSeed.y * 21.0) * 0.12;
        p.z += cos(t * (0.14 + aSeed.y * 0.16) + aSeed.x * 6.28) * 0.9;
        p.y += sin(t * (0.32 + aSeed.z * 0.3) + aSeed.x * 12.0) * 0.32;
        vec4 mv = viewMatrix * modelMatrix * vec4(p, 1.0);
        float pulse = sin(t * (1.1 + aSeed.y * 1.7) + aSeed.x * 37.0) * 0.5 + 0.5;
        float blink = smoothstep(0.15, 0.95, pulse);
        vAlpha = blink * uNight * smoothstep(0.35, 2.6, -mv.z) * (0.5 + 0.6 * aSeed.z);
        gl_PointSize = uPixelRatio * (64.0 + 62.0 * aSeed.z) / max(1.0, -mv.z);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c);
        float a = smoothstep(0.5, 0.0, d);
        a *= a;
        vec3 col = mix(vec3(2.3, 1.85, 0.45), vec3(1.4, 2.2, 0.55), smoothstep(0.35, 0.0, d));
        gl_FragColor = vec4(col * a * vAlpha * 1.25, a * vAlpha);
      }
    `,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.name = 'Fireflies';
  return pts;
}

// --------------------------------------------------------------------------
//  Weather: rain streaks and sunbeam shafts
// --------------------------------------------------------------------------
function buildRain() {
  const N = 3400;
  const pos = new Float32Array(N * 2 * 3); // positions are computed in the shader
  const seed = new Float32Array(N * 2 * 4);
  const tip = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) {
    const sx = Math.random() * 2 - 1;
    const sz = Math.random() * 2 - 1;
    const ph = Math.random();
    for (let k = 0; k < 2; k++) {
      const j = i * 2 + k;
      seed[j * 4] = sx; seed[j * 4 + 1] = sz; seed[j * 4 + 2] = ph; seed[j * 4 + 3] = k;
      tip[j] = k;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  geo.setAttribute('aTip', new THREE.BufferAttribute(tip, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTime: { value: 0 },
      uAmount: { value: 0 },
      uStorm: { value: 0 },
      uCam: { value: new THREE.Vector3() },
    },
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;
      attribute float aTip;
      uniform float uTime;
      uniform float uAmount;
      uniform float uStorm;
      uniform vec3 uCam;
      varying float vA;
      void main() {
        const float BOX = 20.0;   // half-width of the rain curtain around the camera
        const float H = 16.0;     // vertical wrap height
        float speed = mix(10.5, 17.0, uStorm) * (0.85 + 0.3 * fract(aSeed.z * 7.0));
        float fall = fract(aSeed.z + uTime * speed / H);
        float y = H * (1.0 - fall);                 // 0..H above the curtain base
        float slant = mix(0.14, 0.55, uStorm);
        float len = mix(0.62, 1.1, uStorm) * (0.8 + 0.4 * fract(aSeed.z * 13.0));
        vec2 base = uCam.xz + aSeed.xy * BOX;
        float sway = sin(uTime * 0.7 + aSeed.z * 21.0) * 0.35 * uStorm;
        float hgt = (uCam.y - 5.5) + y;             // world height of the drop's lower end
        vec3 p;
        p.x = base.x + slant * (H - y) * 0.42 + sway + aTip * slant * len * 0.9;
        p.z = base.y + slant * (H - y) * 0.2;
        p.y = hgt + aTip * len;
        // fade drops very close to the lens; brighter at the head of the streak
        float dist = distance(p, uCam);
        vA = uAmount * (0.42 + 0.58 * aTip) * smoothstep(0.6, 2.2, dist);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uAmount;
      varying float vA;
      void main() {
        float a = clamp(vA * 0.72, 0.0, 0.85);
        gl_FragColor = vec4(vec3(0.86, 0.92, 1.0) * (0.82 + 0.25 * uAmount), a);
      }
    `,
  });
  const mesh = new THREE.LineSegments(geo, mat);
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.name = 'Rain';
  mesh.renderOrder = 4;
  return mesh;
}

function buildBeams() {
  // two parallel shafts of warm light (they share one material and orientation)
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    fog: false,
    uniforms: {
      uBeam: { value: 0 },
      uTime: { value: 0 },
      uColor: { value: new THREE.Color('#ffc66e') },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWPos;
      varying vec3 vN;
      varying float vH;
      varying float vAng;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWPos = wp.xyz;
        vN = normalize(mat3(modelMatrix) * normal);
        vH = position.y;
        vAng = atan(position.x, position.z);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uBeam;
      uniform float uTime;
      uniform vec3 uColor;
      varying vec3 vWPos;
      varying vec3 vN;
      varying float vH;
      varying float vAng;
      void main() {
        vec3 V = normalize(cameraPosition - vWPos);
        // soft body: brightest through the middle of the shaft, fading to nothing at its edges
        float facing = abs(dot(normalize(vN), V));
        float body = pow(facing, 1.35);
        float rim = pow(1.0 - facing, 3.5);
        float vert = smoothstep(0.0, 1.5, vH) * (1.0 - smoothstep(5.5, 15.0, vH));
        float motes = 0.76 + 0.24 * sin(vWPos.y * 1.1 - uTime * 0.45 + vAng * 3.0 + vWPos.x * 1.7);
        float a = (body * 0.85 + rim * 0.20) * vert * motes * uBeam * 0.52;
        gl_FragColor = vec4(uColor * (0.88 + 0.3 * facing) * a, a);
      }
    `,
  });
  const group = new THREE.Group();
  group.name = 'Sunbeams';
  const mk = (rTop, rBot, x, z) => {
    const g = new THREE.CylinderGeometry(rTop, rBot, 18, 30, 6, true);
    g.translate(0, 9, 0);
    const m = new THREE.Mesh(g, mat);
    m.position.set(x, 0, z);
    m.frustumCulled = false;
    m.renderOrder = 6;
    group.add(m);
    return m;
  };
  mk(4.6, 2.0, 0, 0);       // over the idol
  mk(2.9, 1.1, 2.9, 1.3);   // a second, narrower shaft off to one side
  group.visible = false;
  return { group, mat };
}

// --------------------------------------------------------------------------
//  River water: a ribbon mesh along the sampled centreline with a flowing,
//  stylised water shader (sky sheen, drifting ripples, soft foam at the banks)
// --------------------------------------------------------------------------
function buildRiverWater() {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i < RIVER_N; i++) {
    const p = RIVER[i];
    const a = RIVER[Math.max(0, i - 1)], b = RIVER[Math.min(RIVER_N - 1, i + 1)];
    let tx = b.x - a.x, tz = b.z - a.z;
    const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
    const nx = -tz, nz = tx;
    const w = p.hw + 0.55; // tuck the water slightly under the rising bank
    pos.push(p.x + nx * w, p.wy, p.z + nz * w, p.x - nx * w, p.wy, p.z - nz * w);
    uv.push(p.s / 8, 1, p.s / 8, -1);
    if (i < RIVER_N - 1) {
      const k = i * 2;
      // wound counter-clockwise when seen from above (+Y), so the surface faces the sky
      idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uFogColor: { value: FOG_COLOR.clone() },
      uFogDensity: { value: FOG_DENSITY },
      uCamPos: { value: new THREE.Vector3() },
      uTint: { value: new THREE.Color(1, 1, 1) },
      uGlint: { value: new THREE.Color('#cfe2f2') },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vWPos;
      void main() {
        vUv = uv;
        vec3 p = position;
        p.y += sin(uv.x * 9.0 - uTime * 1.5 + uv.y * 2.0) * 0.015; // tiny breathing swell
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform vec3 uCamPos;
      uniform vec3 uTint;
      uniform vec3 uGlint;
      varying vec2 vUv;
      varying vec3 vWPos;
      ${NOISE_GLSL}
      void main() {
        vec2 uv = vUv;                          // x: along the stream (m / 8), y: across (-1..1)
        float across = abs(uv.y);
        // two layers of value noise drifting downstream
        float n1 = vnoise(vec3(uv.x * 2.6 - uTime * 0.33, uv.y * 1.8, 1.3));
        float n2 = vnoise(vec3(uv.x * 6.8 - uTime * 0.62, uv.y * 4.4 + 3.1, 7.7));
        float ripple = n1 * 0.65 + n2 * 0.35;

        vec3 deep = vec3(0.022, 0.105, 0.205);
        vec3 shallow = vec3(0.085, 0.300, 0.375);
        vec3 col = mix(deep, shallow, smoothstep(0.1, 0.95, across) * 0.60 + (ripple - 0.5) * 0.36 + 0.10);

        // sky sheen at grazing angles
        vec3 V = normalize(uCamPos - vWPos);
        float graze = pow(1.0 - clamp(abs(V.y), 0.0, 1.0), 2.4);
        col = mix(col, uGlint, graze * mix(0.20, 0.58, smoothstep(0.32, 0.82, ripple)));

        // drifting glints and little rushing streaks
        float glint = smoothstep(0.68, 0.88, n2 * 0.6 + n1 * 0.55) * 0.5;
        col += uGlint * glint * (0.22 + 0.42 * graze);
        float streak = smoothstep(0.56, 0.82, vnoise(vec3(uv.x * 3.1 - uTime * 0.5, uv.y * 7.0 + 5.0, 2.2))) * 0.22;
        col += shallow * streak;

        // soft foam where the current meets the banks
        float foamEdge = smoothstep(0.83, 0.98, across + (n2 - 0.5) * 0.14 + (n1 - 0.5) * 0.1);
        col = mix(col, vec3(0.78, 0.89, 0.92), foamEdge * 0.55);

        col *= uTint;                            // time of day + weather tint
        float dist = distance(vWPos, uCamPos);
        float f = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
        col = mix(col, uFogColor, f);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'River';
  mesh.frustumCulled = false;
  mesh.receiveShadow = false;
  mesh.renderOrder = 1;
  return { mesh, mat };
}

// --------------------------------------------------------------------------
//  Assemble the world
// --------------------------------------------------------------------------
export function createWorld(scene, renderer, stoneMaps) {
  scene.fog = new THREE.FogExp2(FOG_COLOR.getHex(), FOG_DENSITY);
  scene.background = FOG_COLOR.clone();

  const rand = rng(20261230);

  // ---- sky & environment ----
  const sky = createSky();
  scene.add(sky.mesh);

  // soft image-based lighting baked from the sky dome itself
  try {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    envScene.add(sky.mesh);
    const envRT = pmrem.fromScene(envScene, 0.02, 0.1, 500);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.5;
    scene.add(sky.mesh);
    pmrem.dispose();
  } catch (err) {
    console.warn('PMREM environment failed', err);
  }

  // ---- lights ----
  const sun = new THREE.DirectionalLight('#ffd3a0', 3.35);
  const sunFocus = { x: -9, y: 0, z: 3 }; // shadow frustum follows whatever the camera looks at
  sun.target.position.set(sunFocus.x, sunFocus.y, sunFocus.z);
  sun.position.copy(SUN_DIR).multiplyScalar(62).add(sun.target.position);
  sun.castShadow = true;
  // one big, soft shadow box that follows the camera's view: covers the whole visible
  // valley (clearing, long forest walk & far village) with no shadow-map seam
  const SHADOW_HALF = 108;
  sun.shadow.mapSize.set(4096, 4096);
  sun.shadow.camera.left = -SHADOW_HALF;
  sun.shadow.camera.right = SHADOW_HALF;
  sun.shadow.camera.top = SHADOW_HALF;
  sun.shadow.camera.bottom = -SHADOW_HALF;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 220;
  sun.shadow.bias = -0.00035;
  sun.shadow.normalBias = 0.035;
  sun.shadow.radius = 3.5;
  scene.add(sun);
  scene.add(sun.target);

  const hemi = new THREE.HemisphereLight('#bdd7ff', '#5d6b3d', 0.82);
  scene.add(hemi);

  // cool sky fill from the opposite side keeps shadows painterly rather than black
  const fill = new THREE.DirectionalLight('#a9c2ee', 0.55);
  fill.position.set(12, 9, -10);
  scene.add(fill);

  // warm bounce from the sunlit ground
  const bounce = new THREE.DirectionalLight('#ffc890', 0.42);
  bounce.position.set(-6, 1.2, 10);
  scene.add(bounce);

  // ---- stone materials ----
  const idolStoneMat = createStoneMaterial(stoneMaps, {
    name: 'IdolStone',
    tint: new THREE.Color('#d9c9ad'),
    moss: 1.0,
    mossBias: 0.02,
    scale: 0.42,
    normalStrength: 1.15,
  });
  const pathStoneMat = createStoneMaterial(stoneMaps, {
    name: 'PathStone',
    tint: new THREE.Color('#c9b99d'),
    moss: 1.0,
    mossBias: 0.08,
    scale: 0.55,
    normalStrength: 1.05,
  });
  const boulderMat = createStoneMaterial(stoneMaps, {
    name: 'Boulder',
    tint: new THREE.Color('#cdbc9f'),
    moss: 1.0,
    mossBias: 0.10,
    scale: 0.40,
    normalStrength: 1.25,
  });

  // ---- terrain, path, boulders ----
  const terrain = buildTerrain();
  scene.add(terrain);

  const avoided = [];
  // path stones
  const slabGeos = [];
  const PATH_START = 3.55, PATH_END = 11.6;
  const N_SLABS = 13;
  for (let i = 0; i < N_SLABS; i++) {
    const f = (i + 0.5) / N_SLABS;
    const z = lerp(PATH_START, PATH_END, f) + (rand() - 0.5) * 0.22;
    const x = 0.9 * Math.sin((z - 3.2) * 0.33) + 0.3 * (z - 3.2) * 0.3 + (rand() - 0.5) * 0.38;
    const radius = 0.44 + rand() * 0.2 + (i < 2 ? 0.1 : 0);
    const gy = groundHeight(x, z);
    const g = makeSlabGeometry(radius, 100 + i, 0.10 + rand() * 0.03, 22);
    g.rotateY(rand() * TAU);
    g.translate(x, gy - 0.015, z);
    slabGeos.push(g);
    avoided.push({ x, z, r: radius * 0.88, slab: true }); // flat: people may step on it
  }
  const pathGeo = mergeGeometries(slabGeos, false);
  const pathMesh = new THREE.Mesh(pathGeo, pathStoneMat);
  pathMesh.receiveShadow = true;
  pathMesh.castShadow = true;
  pathMesh.name = 'PathStones';
  scene.add(pathMesh);

  // boulders around the edge of the clearing
  const rockGeo = [];
  const rockSpecs = [
    [-3.4, 9.8, 0.85, 0.78], [5.2, 6.2, 0.62, 0.72], [-7.9, 7.6, 0.55, 0.65], [8.1, -1.2, 0.7, 0.74],
    [-4.2, -8.3, 0.95, 0.7], [4.8, -7.2, 0.5, 0.62], [-12.8, 6.9, 0.8, 0.75], [13.4, 1.8, 0.7, 0.7],
    [0.6, -10.4, 0.9, 0.72], [-15.6, -6.3, 0.85, 0.7], [9.4, 10.2, 0.66, 0.68],
    [-24.5, 14.2, 0.85, 0.72], [-36.8, 8.2, 0.7, 0.7], [-48.5, 34.0, 0.8, 0.74], [-62.5, 32.8, 0.75, 0.7],
  ];
  for (let i = 0; i < rockSpecs.length; i++) {
    const [x, z, radius, squash] = rockSpecs[i];
    if (river.isNear(x, z, 1.6)) continue; // that one would sit in the river
    const gy = groundHeight(x, z);
    const g = makeRockGeometry(radius, 3, 3.1 + i * 1.7, squash);
    g.computeBoundingBox();
    const rockTop = gy + radius * squash * 0.28 + g.boundingBox.max.y; // the stone's real top, nothing more
    g.rotateY(rand() * TAU);
    g.translate(x, gy + radius * squash * 0.28, z);
    rockGeo.push(g);
    // `top` lets the pilgrim hop low boulders: the hit box is only as tall as the stone
    avoided.push({ x, z, r: radius * 0.9, rock: true, top: rockTop });
  }
  const rocks = new THREE.Mesh(mergeGeometries(rockGeo, false), boulderMat);
  rocks.castShadow = true;
  rocks.receiveShadow = true;
  rocks.name = 'Boulders';
  scene.add(rocks);

  // ---- river water ----
  const water = buildRiverWater();
  scene.add(water.mesh);

  // ---- trees & bushes ----
  const { bark, leaves, obstacles, trees, leafBaseMats, treeStateData, treeStateTex, treeUniforms } = buildTreesAndBushes(rand);
  scene.add(bark);
  scene.add(leaves);
  for (const o of obstacles) avoided.push({ x: o.x, z: o.z, r: o.r * 0.7 });

  // ---- grass, flowers, motes ----
  const grass = buildGrass(rand, avoided);
  scene.add(grass);
  const flowers = buildFlowers(rand, avoided);
  scene.add(flowers);
  const motes = buildMotes(rand);
  scene.add(motes);
  const fireflies = buildFireflies(rand);
  scene.add(fireflies);
  // weather pieces (hidden until a miracle calls for them)
  const rain = buildRain();
  scene.add(rain);
  const beams = buildBeams();
  scene.add(beams.group);
  const flashLight = new THREE.DirectionalLight('#cdd8ff', 0); // lightning, no shadows
  flashLight.position.set(20, 30, 14);
  scene.add(flashLight);
  scene.add(flashLight.target);

  const allObstacles = avoided.concat(obstacles);
  // worn resting spots where the two sitters settle (kept short so they stay visible)
  for (const [x, z] of [[-4.6, 3.3], [4.9, 2.7]]) {
    avoided.push({ x, z, r: 0.62 });
    allObstacles.push({ x, z, r: 0.45, rest: true });
  }
  // The first N_SLABS entries are the flat stepping stones: villagers and grass
  // step around them, but a person can simply walk over them. Legacy rest spots
  // (no visible object) and reserved shed plots (not built yet) never block a walker.
  const walkObstacles = allObstacles.slice(N_SLABS).filter((o) => !o.slab && !o.rest && !o.shedReserved);

  // ---------------- trees: axe hits, whole-tree blink & felling ----------------
  const TREE_HIT_FLASH = 0.4; // seconds of blink/shudder after an axe hit
  const leafBaseColors = leaves.instanceColor ? new Float32Array(leaves.instanceColor.array) : null;
  const zeroLeafMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
  const blinkingTrees = new Set();

  function writeTreeState(t) {
    const i = (t.id | 0) * 4;
    if (i < 0 || i + 3 >= treeStateData.length) return;
    treeStateData[i] = t.alive ? 255 : 0;
    treeStateData[i + 1] = t.hitT > 0 ? Math.max(0, Math.min(255, Math.round(Math.min(1, t.hitT / TREE_HIT_FLASH) * 255))) : 0;
    treeStateData[i + 2] = 0;
    treeStateData[i + 3] = 255;
    treeStateTex.needsUpdate = true;
  }
  function paintTreeLeaves(t, k, dead) {
    if (!leaves || !leaves.instanceColor || !leafBaseColors) return;
    const arr = leaves.instanceColor.array;
    const s = t.leafStart | 0, n = t.leafCount | 0;
    if (dead) {
      for (let i = s; i < s + n; i++) leaves.setMatrixAt(i, zeroLeafMatrix);
      leaves.instanceMatrix.needsUpdate = true;
      return;
    }
    if (k > 0) {
      for (let i = s; i < s + n; i++) {
        const j = i * 3;
        const br = leafBaseColors[j], bg = leafBaseColors[j + 1], bb = leafBaseColors[j + 2];
        arr[j] = br + (1.35 - br) * k;
        arr[j + 1] = bg + (1.10 - bg) * k;
        arr[j + 2] = bb + (0.55 - bb) * k;
      }
    } else {
      for (let i = s; i < s + n; i++) {
        const j = i * 3;
        arr[j] = leafBaseColors[j]; arr[j + 1] = leafBaseColors[j + 1]; arr[j + 2] = leafBaseColors[j + 2];
      }
    }
    leaves.instanceColor.needsUpdate = true;
  }
  function restoreTreeLeaves(t) {
    if (!leaves || !leafBaseMats) return;
    const s = t.leafStart | 0, n = t.leafCount | 0;
    for (let i = s; i < s + n; i++) leaves.setMatrixAt(i, leafBaseMats[i]);
    leaves.instanceMatrix.needsUpdate = true;
    paintTreeLeaves(t, 0, false);
  }
  function removeTreeObstacle(t) {
    const o = t._obstacle; if (!o) return;
    let i = allObstacles.indexOf(o); if (i >= 0) allObstacles.splice(i, 1);
    i = walkObstacles.indexOf(o); if (i >= 0) walkObstacles.splice(i, 1);
  }
  function addTreeObstacle(t) {
    const o = t._obstacle; if (!o) return;
    if (allObstacles.indexOf(o) < 0) allObstacles.push(o);
    if (walkObstacles.indexOf(o) < 0) walkObstacles.push(o);
  }
  function updateTreeFx(dt) {
    if (!blinkingTrees.size) return;
    for (const t of Array.from(blinkingTrees)) {
      t.hitT = Math.max(0, t.hitT - dt);
      const k = Math.min(1, t.hitT / TREE_HIT_FLASH);
      writeTreeState(t);
      if (k > 0) paintTreeLeaves(t, k, false);
      else { paintTreeLeaves(t, 0, false); blinkingTrees.delete(t); }
    }
  }
  function cutTree(tree) {
    if (!tree || !tree.alive) return false;
    tree.alive = false; tree.hp = 0; tree.hitT = 0; tree.reservedBy = null;
    blinkingTrees.delete(tree);
    writeTreeState(tree);
    paintTreeLeaves(tree, 0, true);
    removeTreeObstacle(tree);
    return true;
  }
  function reviveTree(tree, hp = tree.maxHp) {
    if (!tree) return;
    tree.alive = true; tree.hp = Math.max(1, Math.min(tree.maxHp, hp)); tree.hitT = 0; tree.reservedBy = null;
    writeTreeState(tree);
    restoreTreeLeaves(tree);
    addTreeObstacle(tree);
    blinkingTrees.delete(tree);
  }
  /** An axe hit: blink + shudder the whole tree; at 0 hp it is felled and its obstacle is removed. */
  function hitTree(treeOrId, dmg = 1) {
    const tree = typeof treeOrId === 'object' ? treeOrId : trees.find((t) => t.id === treeOrId);
    if (!tree || !tree.alive) return { hit: false, cut: false, hp: 0, maxHp: tree ? tree.maxHp : 0, tree: tree || null };
    const d = Math.max(1, Math.floor(Number(dmg) || 1));
    tree.hp = Math.max(0, tree.hp - d);
    if (tree.hp <= 0) {
      cutTree(tree);
      return { hit: true, cut: true, hp: 0, maxHp: tree.maxHp, tree };
    }
    tree.hitT = TREE_HIT_FLASH;
    blinkingTrees.add(tree);
    writeTreeState(tree);
    paintTreeLeaves(tree, 1, false);
    return { hit: true, cut: false, hp: tree.hp, maxHp: tree.maxHp, tree };
  }
  function nearestTree(x, z, maxR = 60, filter = null) {
    let best = null, bd = maxR;
    for (const t of trees) {
      if (!t.alive) continue;
      if (filter && !filter(t)) continue;
      const d = Math.hypot(t.x - x, t.z - z);
      if (d < bd) { bd = d; best = t; }
    }
    return best;
  }
  function resetTrees() { for (const t of trees) reviveTree(t, t.maxHp); }
  function snapshotTrees() {
    const out = [];
    for (const t of trees) if (!t.alive || t.hp < t.maxHp) out.push({ id: t.id, hp: t.alive ? t.hp : 0 });
    return out;
  }
  function restoreTrees(list = []) {
    resetTrees();
    if (!Array.isArray(list)) return;
    for (const e of list) {
      const t = trees.find((x) => x.id === Number(e && e.id));
      if (!t) continue;
      const hp = Number(e.hp);
      if (!(hp > 0)) cutTree(t);
      else { t.hp = Math.max(1, Math.min(t.maxHp, Math.round(hp))); t.alive = true; }
    }
  }
  for (const t of trees) writeTreeState(t);

  // ---- time of day + weather ----
  // Applies a sample from daylight.js (sky palette, stars + moon, key light —
  // sun by day, moon by night — ambient rig, fog, foliage tint) blended with
  // the weather channels: rain & storm wash the sky grey and dim the sun,
  // a sunbeam warms and brightens everything.
  const tintMats = [grass.material, flowers.material, leaves.material];
  const waterMat = water.mat;
  const upVec = new THREE.Vector3(0, 1, 0);
  const beamDir = new THREE.Vector3(0, 1, 0);
  let nightLevel = 0;
  let sample = null;
  const wx = { rain: 0, storm: 0, beam: 0, flash: 0, flashDir: new THREE.Vector3(0.3, 0.8, 0.5).normalize() };

  const cc = (h) => new THREE.Color(h);
  const PAL = {
    rain: { horizon: cc('#a4b1c0'), mid: cc('#7f8ea3'), zenith: cc('#586780'), sunCol: cc('#c3ccd6'), cloudLight: cc('#d3dae2'), cloudShade: cc('#798595') },
    storm: { horizon: cc('#6c788a'), mid: cc('#536079'), zenith: cc('#38465e'), sunCol: cc('#000000'), cloudLight: cc('#98a3b4'), cloudShade: cc('#48536a') },
    beam: { horizon: cc('#ffe0a8'), mid: cc('#d8c9c0'), zenith: cc('#8aa4cc'), sunCol: cc('#ffd27a'), cloudLight: cc('#fff0d2'), cloudShade: cc('#e0c3b2') },
    rainFog: cc('#98a5b4'), stormFog: cc('#5f6b7c'), beamFog: cc('#f6d6a4'),
    rainTint: cc('#c4ccd6'), stormTint: cc('#9aa2b4'), beamTint: cc('#fff0d8'),
    beamSun: cc('#ffc870'), white: cc('#ffffff'),
  };
  const SKY_UNIFORMS = [
    ['horizon', 'uHorizon'], ['mid', 'uMid'], ['zenith', 'uZenith'],
    ['sunCol', 'uSunColor'], ['cloudLight', 'uCloudLight'], ['cloudShade', 'uCloudShade'],
  ];
  const c1 = new THREE.Color(), c2 = new THREE.Color(), cTint = new THREE.Color();
  const camDir = new THREE.Vector3();

  function applyLook() {
    if (!sample) return;
    const s = sample;
    const overcast = Math.min(1, wx.rain * 0.94 + wx.storm * 0.06);
    const storm = wx.storm, beam = wx.beam, nk = s.night;
    const u = sky.uniforms;

    u.uSunDir.value.copy(s.sunDir);
    u.uMoonDir.value.copy(s.moonDir);
    u.uStars.value = s.stars * (1 - 0.93 * overcast);
    u.uMoonVis.value = s.moonVis * (1 - 0.9 * overcast);

    // --- sky colours (kept dark at night: the rain palette is dimmed by night) ---
    for (const [k, uName] of SKY_UNIFORMS) {
      const out = u[uName].value;
      out.copy(s.sky[k]);
      c1.copy(PAL.rain[k]).multiplyScalar(1 - 0.84 * nk);
      out.lerp(c1, overcast * 0.94);
      c1.copy(PAL.storm[k]).multiplyScalar(1 - 0.80 * nk);
      out.lerp(c1, storm * 0.72);
      c1.copy(PAL.beam[k]).multiplyScalar(1 - 0.55 * nk);
      out.lerp(c1, beam * 0.5);
    }

    // --- fog & background ---
    c2.copy(s.fogColor);
    c1.copy(PAL.rainFog).multiplyScalar(1 - 0.82 * nk); c2.lerp(c1, overcast * 0.94);
    c1.copy(PAL.stormFog).multiplyScalar(1 - 0.78 * nk); c2.lerp(c1, storm * 0.72);
    c1.copy(PAL.beamFog).multiplyScalar(1 - 0.5 * nk); c2.lerp(c1, beam * 0.4);
    scene.fog.color.copy(c2);
    scene.background.copy(c2);
    scene.fog.density = s.fogDensity + overcast * 0.0038 + storm * 0.0036 - beam * 0.0012;

    // --- key light (softened by cloud, warmed by a sunbeam) ---
    const key = s.keyDir;
    const ky = Math.max(key.y, 0.1);
    const hl = Math.hypot(key.x, key.z) || 1e-4;
    const hk = Math.sqrt(Math.max(0.0001, 1 - ky * ky)) / hl;
    sun.position.set(key.x * hk * 62 + sunFocus.x, ky * 62 + sunFocus.y, key.z * hk * 62 + sunFocus.z);
    sun.color.copy(s.keyColor).lerp(PAL.beamSun, beam * 0.32 * (1 - 0.5 * nk));
    sun.intensity = s.keyIntensity * Math.max(0, 1 - 0.68 * overcast - 0.15 * storm) * (1 + 0.18 * beam);

    hemi.color.copy(s.hemiSky);
    hemi.groundColor.copy(s.hemiGround);
    hemi.intensity = s.hemiIntensity * (1 - 0.14 * overcast - 0.12 * storm + 0.05 * beam);
    fill.color.copy(s.fillColor);
    fill.intensity = s.fillIntensity * (1 - 0.22 * overcast + 0.05 * beam);
    bounce.color.copy(s.bounceColor);
    bounce.intensity = s.bounceIntensity * (1 - 0.35 * overcast + 0.12 * beam);
    scene.environmentIntensity = s.envIntensity * (1 - 0.22 * overcast + 0.08 * beam);

    // --- unlit foliage: tint, fog, wind sway ---
    cTint.copy(PAL.white)
      .lerp(PAL.rainTint, overcast * 0.85)
      .lerp(PAL.stormTint, storm * 0.72)
      .lerp(PAL.beamTint, beam * 0.8);
    const wind = 1 + 1.5 * storm + 0.25 * wx.rain + 0.15 * beam;
    for (const m of tintMats) {
      m.uniforms.uTint.value.copy(s.foliage).multiply(cTint);
      m.uniforms.uFogColor.value.copy(scene.fog.color);
      m.uniforms.uFogDensity.value = scene.fog.density;
      m.uniforms.uWind.value = wind;
    }
    // the river shares the foliage's time-of-day / weather tint, with its own sky glint
    waterMat.uniforms.uTint.value.copy(s.foliage).multiply(cTint);
    waterMat.uniforms.uFogColor.value.copy(scene.fog.color);
    waterMat.uniforms.uFogDensity.value = scene.fog.density;
    c1.copy(s.sky.mid).lerp(s.sky.sunCol, 0.45);
    waterMat.uniforms.uGlint.value.copy(c1).multiplyScalar(0.82 * (1 - 0.45 * overcast) * (1 + 0.12 * beam));
    leaves.material.uniforms.uSunDir.value.copy(s.keyDir);
    motes.material.uniforms.uNight.value = Math.max(nk, overcast * 0.9);
    fireflies.material.uniforms.uNight.value = nk * (1 - 0.92 * overcast);

    // --- sunbeam shafts follow the sky's key light at a steep, painterly angle ---
    beamDir.set(key.x, Math.max(key.y, 0.62), key.z).normalize();
    beams.group.quaternion.setFromUnitVectors(upVec, beamDir);
    beams.group.position.set(0, 0.12, 0);

    nightLevel = nk;
  }

  function setDaylight(s) {
    sample = s;
    applyLook();
  }

  /** Push the animated weather channels (rain, storm, beam, flash…) into the world. */
  function setWeather(w) {
    wx.rain = w.rain || 0;
    wx.storm = w.storm || 0;
    wx.beam = w.beam || 0;
    wx.flash = w.flash || 0;
    if (w.flashDir) wx.flashDir.copy(w.flashDir);
    applyLook();
  }

  function update(dt, time, camera) {
    // keep the sun's shadow box centred on the camera's view (the valley is large now):
    // cast the view ray to the ground plane, clamp it inside the playable valley, snap to
    // a fine grid so the shadow map doesn't shimmer while panning
    if (camera) {
      camera.getWorldDirection(camDir);
      const fy = camDir.y;
      const k = fy < -0.06 ? Math.min(52, camera.position.y / -fy) : 14;
      let fx = camera.position.x + camDir.x * k;
      let fz = camera.position.z + camDir.z * k;
      fx = clamp(Math.round(fx * 2) / 2, -36, 36);
      fz = clamp(Math.round(fz * 2) / 2, -36, 36);
      if (fx !== sunFocus.x || fz !== sunFocus.z) {
        sunFocus.x = fx; sunFocus.z = fz;
        sun.target.position.set(fx, 0, fz);
        applyLook();
      }
    }
    sky.uniforms.uTime.value = time;
    grass.material.uniforms.uTime.value = time;
    grass.material.uniforms.uCamPos.value.copy(camera.position);
    flowers.material.uniforms.uTime.value = time;
    flowers.material.uniforms.uCamPos.value.copy(camera.position);
    leaves.material.uniforms.uTime.value = time;
    leaves.material.uniforms.uCamPos.value.copy(camera.position);
    treeUniforms.uTreeTime.value = time;
    updateTreeFx(dt);
    motes.material.uniforms.uTime.value = time;
    motes.material.uniforms.uPixelRatio.value = renderer.getPixelRatio();
    fireflies.material.uniforms.uTime.value = time;
    fireflies.material.uniforms.uPixelRatio.value = renderer.getPixelRatio();
    waterMat.uniforms.uTime.value = time;
    waterMat.uniforms.uCamPos.value.copy(camera.position);
    // the sky follows the camera so the horizon never slides
    sky.mesh.position.copy(camera.position);

    // ---- weather layers ----
    const showRain = wx.rain > 0.012;
    rain.visible = showRain;
    if (showRain) {
      const ru = rain.material.uniforms;
      ru.uTime.value = time;
      ru.uAmount.value = wx.rain * (0.8 + 0.4 * wx.storm);
      ru.uStorm.value = wx.storm;
      ru.uCam.value.copy(camera.position);
    }
    const showBeam = wx.beam > 0.008;
    beams.group.visible = showBeam;
    if (showBeam) {
      beams.mat.uniforms.uBeam.value = wx.beam;
      beams.mat.uniforms.uTime.value = time;
    }
    // lightning flash: a short, bright sky + a shadowless light
    flashLight.intensity = wx.flash * 7.5;
    if (wx.flash > 0.002) flashLight.position.copy(wx.flashDir).multiplyScalar(40);
    sky.uniforms.uFlash.value = wx.flash;
  }

  return {
    update,
    setDaylight,
    setWeather,
    groundHeight,
    obstacles: allObstacles,
    walkObstacles, // solid things only (no stepping stones) — used by the avatar
    trees,
    hitTree, nearestTree, snapshotTrees, restoreTrees, resetTrees,
    river,
    waterMat,
    mats: { idolStoneMat, pathStoneMat, boulderMat },
    sun,
    hemi,
    fill,
    bounce,
    sky,
    grass,
    flowers,
    leaves,
    motes,
    fireflies,
    rain,
    beams,
    flashLight,
    avoided,
    get night() { return nightLevel; },
    get weather() { return wx; },
  };
}
