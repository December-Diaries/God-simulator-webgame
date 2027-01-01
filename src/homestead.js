// The follower's little homestead: timber the god fells for them, and the
// shelter they raise from it log by log (frame → walls → thatch roof).
// All shapes are procedural and flat-shaded to sit beside the KayKit cast.
import * as THREE from 'three';

export const SHELTER_SITE = { x: -3.35, z: 2.35, yaw: 2.18 };
export const LOGS_NEEDED = 3;

// Places a felled log may land: the open right-hand meadow, in front of the idol.
const DROP_SPOTS = [
  { x: 2.9, z: 3.9 }, { x: 4.0, z: 4.6 }, { x: 2.4, z: 5.4 }, { x: 4.8, z: 3.0 },
  { x: 1.9, z: 6.3 }, { x: 4.4, z: 6.1 }, { x: 5.3, z: 1.5 }, { x: 2.5, z: 1.9 },
  { x: 5.9, z: 4.4 }, { x: 1.4, z: 4.9 },
];

const mat = (color, rough = 0.95, flat = true) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0, flatShading: flat });
const M = {
  wood: mat('#7b5335'),
  woodDark: mat('#5f3f28'),
  woodLight: mat('#c9a173'),
  bark: mat('#6b4830'),
  logEnd: mat('#d9b784'),
  straw: mat('#cfa45c'),
  strawDark: mat('#b28545'),
  strawLight: mat('#dfba76'),
  stone: mat('#8f8b7c'),
  cloth: mat('#b0573f'),
};

function box(w, h, d, material, x, y, z, rx = 0, ry = 0, rz = 0, parent) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}
function cyl(rt, rb, h, seg, material, x, y, z, rx = 0, ry = 0, rz = 0, parent) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), material);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}
function rock(radius, material, x, y, z, sx = 1, sy = 0.7, sz = 1, parent) {
  const m = new THREE.Mesh(new THREE.DodecahedronGeometry(radius, 0), material);
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  m.rotation.set(Math.random() * 2, Math.random() * 3, Math.random() * 2);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

/** A felled log: bark cylinder lying along X with pale cut ends. */
export function makeLogMesh(length = 0.76, radius = 0.105) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 0.94, length, 9, 1), M.bark);
  body.rotation.z = Math.PI / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);
  for (const sx of [-1, 1]) {
    const cap = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.9, 9), M.logEnd);
    cap.position.set(sx * length * 0.501, 0, 0);
    cap.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
    g.add(cap);
  }
  // a little branch stub
  const stub = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.045, 0.16, 5), M.bark);
  stub.position.set(0.12, radius * 0.8, 0.03);
  stub.rotation.x = 0.5;
  stub.castShadow = true;
  g.add(stub);
  return g;
}

export function createHomestead({ world, scene, site = SHELTER_SITE, onLogLand = null, onBuilt = null }) {
  const root = new THREE.Group();
  root.name = 'Homestead';
  scene.add(root);

  const gy = world.groundHeight(site.x, site.z) - 0.015;
  const hut = new THREE.Group();
  hut.position.set(site.x, gy, site.z);
  hut.rotation.y = site.yaw;
  root.add(hut);

  const cosY = Math.cos(site.yaw), sinY = Math.sin(site.yaw);
  const toWorld = (lx, lz) => ({ x: site.x + lx * cosY + lz * sinY, z: site.z - lx * sinY + lz * cosY });

  // ---------- stage 0: the chosen spot ----------
  const st0 = new THREE.Group();
  hut.add(st0);
  for (const [x, z] of [[-0.85, 0.68], [0.85, 0.68], [-0.85, -0.68], [0.85, -0.68]]) {
    rock(0.12, M.stone, x, 0.055, z, 1.15, 0.55, 1.0, st0);
  }

  // ---------- stage 1: frame ----------
  const st1 = new THREE.Group();
  hut.add(st1);
  const FRONT_Y = 1.86, BACK_Y = 1.34;
  for (const sx of [-0.72, 0.72]) {
    cyl(0.055, 0.07, FRONT_Y, 6, M.wood, sx, FRONT_Y / 2, 0.58, 0, 0, 0, st1);
    cyl(0.05, 0.065, BACK_Y, 6, M.woodDark, sx, BACK_Y / 2, -0.56, 0, 0, 0, st1);
    // slanted top beam from back to front
    const dx = 0, dy = FRONT_Y - BACK_Y, dz = 0.58 + 0.56;
    const len = Math.hypot(dy, dz) + 0.18;
    const ang = Math.atan2(dy, dz);
    box(0.075, 0.09, len, M.wood, sx, (FRONT_Y + BACK_Y) / 2 + 0.03, 0.01, -ang, 0, 0, st1);
  }
  box(1.72, 0.09, 0.08, M.woodDark, 0, FRONT_Y + 0.04, 0.58, 0, 0, 0, st1);
  box(1.66, 0.08, 0.08, M.wood, 0, BACK_Y + 0.03, -0.56, 0, 0, 0, st1);

  // ---------- stage 2: walls ----------
  const st2 = new THREE.Group();
  hut.add(st2);
  // back wall planks
  const backPlankY = [0.2, 0.42, 0.64, 0.86, 1.08];
  backPlankY.forEach((y, i) => {
    box(1.5 - (i % 2) * 0.05, 0.185, 0.055, i % 2 ? M.wood : M.woodDark, (i % 2 ? 0.02 : -0.02), y, -0.6, 0, 0, (i - 1.5) * 0.01, st2);
  });
  // low side walls (wattle of planks), fading toward the open front
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      box(0.055, 0.17, 1.02 - i * 0.08, i % 2 ? M.woodDark : M.wood, sx * 0.755, 0.2 + i * 0.21, -0.06, 0, 0, 0, st2);
    }
  }
  // a low front-left windbreak
  box(0.5, 0.72, 0.055, M.wood, -0.46, 0.36, 0.62, 0, 0, 0, st2);

  // ---------- stage 3: thatch roof + bed ----------
  const st3 = new THREE.Group();
  hut.add(st3);
  // layered straw rows running down the slope
  const slopeAng = Math.atan2(FRONT_Y + 0.14 - (BACK_Y + 0.16), 1.14 + 0.44);
  const rows = 5;
  for (let r = 0; r < rows; r++) {
    const f = r / (rows - 1); // 0 = front (high), 1 = back (low)
    const z = 0.86 - f * 1.78;
    const y = (FRONT_Y + 0.2) - f * (FRONT_Y + 0.2 - (BACK_Y + 0.16)) + 0.02;
    const width = 1.98 + (r % 2) * 0.06;
    const material = r % 3 === 0 ? M.strawLight : r % 3 === 1 ? M.straw : M.strawDark;
    box(width, 0.085, 0.47, material, (r % 2 ? 0.03 : -0.03), y, z, slopeAng, 0, 0, st3);
  }
  // rolled ridge of thatch along the front edge
  cyl(0.085, 0.085, 2.06, 7, M.strawDark, 0, FRONT_Y + 0.3, 0.92, 0, 0, Math.PI / 2, st3);
  // ragged fringe under the front lip
  for (let i = 0; i < 7; i++) {
    const x = -0.86 + i * 0.29 + (i % 2) * 0.05;
    box(0.2, 0.2, 0.06, i % 2 ? M.straw : M.strawDark, x, FRONT_Y + 0.15, 0.99, 0.25, 0, (i - 3) * 0.06, st3);
  }
  // bedroll + straw mat inside
  box(0.92, 0.06, 0.66, M.strawLight, 0.06, 0.045, -0.2, 0, 0, 0, st3);
  cyl(0.095, 0.095, 0.66, 8, M.cloth, 0.3, 0.14, -0.42, 0, 0, Math.PI / 2, st3);
  box(0.6, 0.05, 0.5, M.cloth, 0.06, 0.1, -0.06, 0, 0.06, 0, st3);
  // doorstep + firewood stack
  cyl(0.27, 0.3, 0.07, 8, M.stone, 0.08, 0.035, 0.82, 0, 0, 0, st3);
  const fw = new THREE.Group();
  fw.position.set(1.02, 0, 0.28);
  st3.add(fw);
  for (let i = 0; i < 3; i++) {
    const l = makeLogMesh(0.56, 0.075);
    l.position.set(0, 0.09 + (i === 2 ? 0.13 : 0), i === 2 ? 0 : (i - 0.5) * 0.16);
    l.rotation.y = 0.15 * (i - 1);
    fw.add(l);
  }

  st1.visible = st2.visible = st3.visible = false;

  // ---------- felled logs waiting to be gathered ----------
  const logs = [];
  function spotFree(x, z, pad = 0.55) {
    if (Math.hypot(x, z) < 3.3) return false;
    if (Math.hypot(x - site.x, z - site.z) < 1.9) return false;
    for (const o of (world.walkObstacles || world.obstacles)) {
      if (o.hut) continue;
      if (Math.hypot(x - o.x, z - o.z) < o.r + pad) return false;
    }
    for (const l of logs) if (Math.hypot(x - l.x, z - l.z) < 1.15) return false;
    return true;
  }

  function makeRestingLog(x, z, yaw, groundY) {
    const mesh = makeLogMesh();
    mesh.position.set(x, groundY + 0.115, z);
    mesh.rotation.set(0, yaw, 0);
    root.add(mesh);
    return { mesh, x, z, restY: groundY + 0.115, yaw, spin: 0, state: 'rest', t: 1, landed: true, claimed: false, ownerId: null, ownerName: null };
  }

  function spawnLogs(count = 3, avoid = [], at = null) {
    const added = [];
    const pool = DROP_SPOTS.slice();
    for (let i = 0; i < count; i++) {
      let spot = null;
      if (at && Number.isFinite(at.x) && Number.isFinite(at.z)) {
        // the god chose where the timber falls: scatter a small bundle around that spot
        for (let k = 0; k < 26 && !spot; k++) {
          const a = Math.random() * Math.PI * 2, rr = k === 0 ? 0 : 0.35 + Math.random() * 0.75;
          const x = at.x + Math.cos(a) * rr, z = at.z + Math.sin(a) * rr;
          if (!spotFree(x, z, 0.35)) continue;
          if (avoid.some((a2) => Math.hypot(a2.x - x, a2.z - z) < (a2.r || 0.9) * 0.6)) continue;
          spot = { x, z };
        }
        if (!spot) spot = { x: at.x, z: at.z };
      } else {
        // shuffle until a free candidate is found
        for (let k = pool.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [pool[k], pool[j]] = [pool[j], pool[k]]; }
        for (const s of pool) {
          if (!spotFree(s.x, s.z)) continue;
          if (avoid.some((a2) => Math.hypot(a2.x - s.x, a2.z - s.z) < (a2.r || 0.9))) continue;
          spot = s; break;
        }
        if (!spot) {
          // fall back to a free angle if every candidate is busy
          for (let k = 0; k < 24 && !spot; k++) {
            const a = Math.random() * Math.PI, rr = 3.9 + Math.random() * 2.0;
            const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
            if (spotFree(x, z)) spot = { x, z };
          }
        }
      }
      if (!spot) continue;
      const mesh = makeLogMesh();
      const groundY = world.groundHeight(spot.x, spot.z) - 0.015;
      mesh.position.set(spot.x + (Math.random() - 0.5) * 0.3, groundY + 5.4, spot.z + (Math.random() - 0.5) * 0.3);
      mesh.rotation.set((Math.random() - 0.5) * 0.4, Math.random() * Math.PI, (Math.random() - 0.5) * 0.3);
      root.add(mesh);
      const log = {
        mesh, x: mesh.position.x, z: mesh.position.z,
        restY: groundY + 0.115, yaw: Math.random() * Math.PI,
        spin: (Math.random() - 0.5) * 2.2,
        state: 'falling', t: 0, landed: false, claimed: false, ownerId: null, ownerName: null,
      };
      logs.push(log);
      added.push(log);
    }
    return added;
  }

  /** Logs lying on the grass (for saving); logs mid-air or claimed are skipped. */
  function snapshotLogs() {
    return logs.filter((l) => l.state === 'rest' && !l.claimed).map((l) => ({
      x: +l.x.toFixed(2), z: +l.z.toFixed(2), yaw: +l.yaw.toFixed(3),
      ownerId: l.ownerId || null, ownerName: l.ownerName || null,
      sellBatch: !!l.sellBatch, sellDay: Number.isFinite(Number(l.sellDay)) ? Number(l.sellDay) : -1,
    }));
  }

  function restoreLogs(list = []) {
    for (const l of logs) root.remove(l.mesh);
    logs.length = 0;
    if (!Array.isArray(list)) return;
    for (const s of list) {
      const x = Number(s.x) || 0, z = Number(s.z) || 0;
      if (Math.hypot(x, z) < 3.3) continue;
      const l = makeRestingLog(x, z, Number(s.yaw) || 0, world.groundHeight(x, z) - 0.015);
      if (s.ownerId && s.ownerName) { l.ownerId = s.ownerId; l.ownerName = s.ownerName; }
      l.sellBatch = !!s.sellBatch;
      l.sellDay = Number.isFinite(Number(s.sellDay)) ? Number(s.sellDay) : -1;
      logs.push(l);
    }
  }

  function takeLog(log) {
    const i = logs.indexOf(log);
    if (i < 0) return false;
    logs.splice(i, 1);
    log.claimed = true;
    log.mesh.visible = false;
    return true;
  }

  let stage = 0;      // 0..3
  let delivered = 0;
  let built = false;

  /** Add one delivered log to the shelter. Returns { stage, complete }. */
  function deliverLog() {
    delivered++;
    const next = Math.min(LOGS_NEEDED, delivered);
    if (next > stage) {
      stage = next;
      st1.visible = stage >= 1;
      st2.visible = stage >= 2;
      st3.visible = stage >= 3;
    }
    let complete = false;
    if (stage >= LOGS_NEEDED && !built) {
      built = true;
      complete = true;
      // the finished hut becomes a solid landmark for the pilgrim and the herd
      const arr = world.walkObstacles || world.obstacles;
      arr.push({ x: site.x, z: site.z, r: 0.82, hut: true, miraHut: true });
      if (onBuilt) onBuilt();
    }
    return { stage, complete };
  }

  function update(dt) {
    for (const log of logs) {
      if (log.state !== 'falling') continue;
      log.t += dt;
      const T = 0.6;
      const k = Math.min(1, log.t / T);
      const groundY = log.restY;
      log.mesh.position.y = groundY + (1 - k * k) * 5.4;
      log.mesh.rotation.x = (1 - k) * 0.5;
      log.mesh.rotation.z = (1 - k) * log.spin;
      if (k >= 1) {
        log.state = 'rest';
        log.mesh.position.y = groundY;
        log.mesh.rotation.x = 0; log.mesh.rotation.z = 0;
        log.mesh.rotation.y = log.yaw;
        if (!log.landed) { log.landed = true; if (onLogLand) onLogLand(log); }
      }
    }
  }

  // where the follower stands to hand over a log / rest inside
  const door = toWorld(0.05, 0.98);
  const inside = toWorld(0.05, 0.12);

  /** Restore a saved homestead: clear loose logs, rebuild the right stage, keep the hut solid. */
  function restore(saved = {}) {
    restoreLogs(saved.logs || []);
    delivered = Math.max(0, Math.min(LOGS_NEEDED, Math.floor(Number(saved.delivered) || 0)));
    stage = delivered;
    st1.visible = stage >= 1;
    st2.visible = stage >= 2;
    st3.visible = stage >= 3;
    built = !!saved.built || stage >= LOGS_NEEDED;
    if (built) {
      const arr = world.walkObstacles || world.obstacles;
      if (!arr.some((o) => o.miraHut)) arr.push({ x: site.x, z: site.z, r: 0.82, hut: true, miraHut: true });
    }
  }

  return {
    root, hut, logs, site,
    door, inside, toWorld, spawnLogs, snapshotLogs, restoreLogs, takeLog, deliverLog, update, restore,
    get stage() { return stage; },
    get built() { return built; },
    get delivered() { return delivered; },
  };
}
