// Cattle: gentle low-poly cows the god can send to the meadow. They graze and
// amble around their corner of the clearing; the follower can go to a cow that
// is ready and share its milk, after which the cow needs a little while to
// recover.
import * as THREE from 'three';
import { clamp, dampAngle, TAU } from './util.js';

export const COW_MAX = 6;
const READY_AFTER = 36;      // seconds before a tended cow can give again
const WALK_SPEED = 0.42;

const M = {
  cream: new THREE.MeshStandardMaterial({ color: '#efe2cb', roughness: 1, metalness: 0, flatShading: true }),
  brown: new THREE.MeshStandardMaterial({ color: '#8a6244', roughness: 1, metalness: 0, flatShading: true }),
  dark: new THREE.MeshStandardMaterial({ color: '#43362c', roughness: 1, metalness: 0, flatShading: true }),
  horn: new THREE.MeshStandardMaterial({ color: '#e6d8bc', roughness: 0.9, metalness: 0, flatShading: true }),
  snout: new THREE.MeshStandardMaterial({ color: '#e7a99c', roughness: 0.95, metalness: 0, flatShading: true }),
  eye: new THREE.MeshStandardMaterial({ color: '#241c16', roughness: 0.5, metalness: 0 }),
};

function part(geo, mat, parent, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  parent.add(m);
  return m;
}

/** Build one stylised cow. Faces +Z. About 1.05 m long, 0.95 m at the horn tips. */
export function makeCow() {
  const g = new THREE.Group();
  const body = new THREE.Group(); // bobs while walking
  g.add(body);

  const blob = new THREE.SphereGeometry(1, 9, 7);
  // torso
  part(blob, M.cream, body, 0, 0.66, 0, 0.34, 0.33, 0.55);
  // brown patches
  part(blob, M.brown, body, 0.12, 0.76, -0.18, 0.26, 0.22, 0.3);
  part(blob, M.brown, body, -0.2, 0.62, 0.14, 0.2, 0.22, 0.28);
  part(blob, M.brown, body, 0.05, 0.52, -0.38, 0.18, 0.16, 0.18);

  // head group (lowers to graze)
  const head = new THREE.Group();
  head.position.set(0, 0.86, 0.5);
  body.add(head);
  part(blob, M.cream, head, 0, 0.02, 0.12, 0.21, 0.21, 0.24);
  part(blob, M.brown, head, 0.12, 0.12, 0.06, 0.12, 0.12, 0.14);
  part(blob, M.snout, head, 0, -0.06, 0.32, 0.135, 0.11, 0.12);
  part(blob, M.eye, head, 0.125, 0.07, 0.24, 0.032, 0.04, 0.03);
  part(blob, M.eye, head, -0.125, 0.07, 0.24, 0.032, 0.04, 0.03);
  // ears
  part(new THREE.ConeGeometry(0.07, 0.17, 5), M.cream, head, 0.24, 0.04, 0.06, 1, 1, 1, 0, 0, -1.25);
  part(new THREE.ConeGeometry(0.07, 0.17, 5), M.cream, head, -0.24, 0.04, 0.06, 1, 1, 1, 0, 0, 1.25);
  // little horns
  part(new THREE.ConeGeometry(0.04, 0.15, 5), M.horn, head, 0.12, 0.23, 0.05, 1, 1, 1, -0.2, 0, -0.35);
  part(new THREE.ConeGeometry(0.04, 0.15, 5), M.horn, head, -0.12, 0.23, 0.05, 1, 1, 1, -0.2, 0, 0.35);

  // legs
  const legGeo = new THREE.CylinderGeometry(0.062, 0.052, 0.4, 6);
  const hoofGeo = new THREE.CylinderGeometry(0.066, 0.07, 0.07, 6);
  const legs = [];
  for (const [lx, lz] of [[0.2, 0.32], [-0.2, 0.32], [0.2, -0.32], [-0.2, -0.32]]) {
    const leg = new THREE.Group();
    leg.position.set(lx, 0.44, lz);
    part(legGeo, M.cream, leg, 0, -0.2, 0);
    part(hoofGeo, M.dark, leg, 0, -0.4, 0);
    body.add(leg);
    legs.push(leg);
  }
  // udder + tail
  part(blob, M.snout, body, 0, 0.42, -0.22, 0.12, 0.1, 0.14);
  const tail = new THREE.Group();
  tail.position.set(0, 0.82, -0.5);
  part(new THREE.CylinderGeometry(0.018, 0.024, 0.36, 5), M.brown, tail, 0, -0.18, -0.04, 1, 1, 1, 0.25, 0, 0);
  part(blob, M.dark, tail, 0, -0.38, -0.07, 0.05, 0.07, 0.05);
  body.add(tail);

  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });
  g.userData = { body, head, legs, tail };
  return g;
}

export function createCattle({ world, scene, max = COW_MAX, onMoo = null, onSpawn = null, stayOutOf = [] }) {
  const group = new THREE.Group();
  group.name = 'Cattle';
  scene.add(group);
  const cows = [];

  const blocked = (x, z, pad = 0.55) => {
    const r = Math.hypot(x, z);
    if (r < 3.25 + pad * 0.5) return true; // the idol's plinth
    if (r > 9.2) return true;
    for (const o of world.walkObstacles || world.obstacles) {
      const dx = x - o.x, dz = z - o.z;
      const rr = o.r + pad;
      if (dx * dx + dz * dz < rr * rr) return true;
    }
    for (const s of stayOutOf) {
      const dx = x - s.x, dz = z - s.z;
      const rr = (s.r || 1.2) + pad;
      if (dx * dx + dz * dz < rr * rr) return true;
    }
    return false;
  };

  function findSpot() {
    for (let k = 0; k < 60; k++) {
      // the open right-hand side of the meadow, in front of the idol
      const a = -0.3 + Math.random() * 1.35; // radians, roughly +x..+z/+x
      const rr = 4.1 + Math.random() * 2.6;
      const x = Math.sin(a) * rr + 0.6, z = Math.cos(a) * rr;
      if (blocked(x, z, 0.9)) continue;
      if (cows.some((c) => Math.hypot(c.pos.x - x, c.pos.z - z) < 1.6)) continue;
      return { x, z };
    }
    return { x: 4.2 + Math.random(), z: 5.4 + Math.random() };
  }

  function spawn(count = 2) {
    const added = [];
    for (let i = 0; i < count; i++) {
      // when full, the oldest cow wanders off to make room
      if (cows.length >= max) removeCow(cows[0]);
      const spot = findSpot();
      const obj = makeCow();
      const y = world.groundHeight(spot.x, spot.z) - 0.015;
      obj.position.set(spot.x, y + 3.4, spot.z);
      group.add(obj);
      const yaw = Math.random() * TAU;
      obj.rotation.y = yaw;
      const cow = {
        obj, pos: obj.position, home: { x: spot.x, z: spot.z },
        yaw, targetYaw: yaw, speed: 0,
        state: 'idle', t: 0.8 + Math.random() * 2.5, target: null,
        ready: true, readyT: 0, mooIn: 5 + Math.random() * 12,
        phase: Math.random() * 10, spawnT: 0, graze: 0,
      };
      cows.push(cow);
      added.push(cow);
      if (onSpawn) onSpawn(cow);
    }
    return added;
  }

  function removeCow(cow) {
    const i = cows.indexOf(cow);
    if (i >= 0) cows.splice(i, 1);
    group.remove(cow.obj);
  }

  function pickTarget(cow) {
    for (let k = 0; k < 16; k++) {
      const a = Math.random() * TAU;
      const rr = Math.random() * 2.8;
      const x = cow.home.x + Math.cos(a) * rr, z = cow.home.z + Math.sin(a) * rr;
      if (!blocked(x, z, 0.6)) return { x, z };
    }
    return { x: cow.home.x, z: cow.home.z };
  }

  /** Nearest cow that still has milk to share. */
  function nearestReady(x, z, maxDist = 40) {
    let best = null, bd = maxDist;
    for (const c of cows) {
      if (!c.ready || c.spawnT < 1) continue;
      const d = Math.hypot(c.pos.x - x, c.pos.z - z);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }

  function anyCow() { return cows[0] || null; }

  /** The follower shared a cow's milk: it needs a while before it can give again. */
  function tend(cow) {
    cow.ready = false;
    cow.readyT = READY_AFTER;
  }

  function update(dt, time, blockers = []) {
    for (const c of cows) {
      const u = c.obj.userData;
      // ---- arrival pop ----
      if (c.spawnT < 1) {
        c.spawnT = Math.min(1, c.spawnT + dt / 0.55);
        const k = c.spawnT;
        // drop from the sky with a tiny squash on landing
        const fall = 1 - (1 - k) * (1 - k);
        c.pos.y = world.groundHeight(c.pos.x, c.pos.z) - 0.015 + (1 - fall) * 3.4 - Math.sin(k * Math.PI) * 0.05;
        const sq = k < 0.86 ? 1 : 1 + Math.sin((k - 0.86) / 0.14 * Math.PI) * 0.1;
        u.body.scale.set(1 / Math.sqrt(sq) * (0.82 + 0.18 * k), sq * (0.82 + 0.18 * k), 1 / Math.sqrt(sq) * (0.82 + 0.18 * k));
        u.body.rotation.x = (1 - k) * 0.25;
        if (c.spawnT >= 1) { u.body.scale.set(1, 1, 1); u.body.rotation.x = 0; c.pos.y = world.groundHeight(c.pos.x, c.pos.z) - 0.015; }
        continue;
      }
      // ---- milk timer ----
      if (!c.ready) {
        c.readyT -= dt;
        if (c.readyT <= 0) { c.ready = true; c.mooIn = Math.min(c.mooIn, 2 + Math.random() * 3); }
      }
      c.phase += dt;
      // ---- moo now and then ----
      c.mooIn -= dt;
      if (c.mooIn <= 0) {
        c.mooIn = 9 + Math.random() * 14;
        if (onMoo) onMoo(c);
      }
      // ---- grazing / ambling ----
      let walking = false;
      if (c.state === 'idle') {
        c.t -= dt;
        c.speed *= Math.max(0, 1 - dt * 6);
        if (c.t <= 0) {
          c.state = 'walk';
          c.target = pickTarget(c);
          c.t = 8 + Math.random() * 6;
        }
      } else {
        c.t -= dt;
        const dx = c.target.x - c.pos.x, dz = c.target.z - c.pos.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.25 || c.t <= 0) {
          c.state = 'idle';
          c.t = 1.5 + Math.random() * 3.5;
        } else {
          walking = true;
          c.targetYaw = Math.atan2(dx, dz);
          c.speed += (WALK_SPEED - c.speed) * Math.min(1, dt * 3);
          const step = c.speed * dt;
          let nx = c.pos.x + (dx / d) * step, nz = c.pos.z + (dz / d) * step;
          // gentle keep-out: plinth, rocks, other cows, and the pilgrim
          const rr0 = Math.hypot(nx, nz) || 0.001;
          if (rr0 < 3.3) { const k = 3.3 / rr0; nx *= k; nz *= k; }
          for (const o of (world.walkObstacles || world.obstacles)) {
            const ox = nx - o.x, oz = nz - o.z;
            const rr = o.r + 0.45;
            const od = Math.hypot(ox, oz);
            if (od < rr && od > 1e-4) { nx = o.x + (ox / od) * rr; nz = o.z + (oz / od) * rr; }
          }
          for (const other of cows) {
            if (other === c || other.spawnT < 1) continue;
            const ox = nx - other.pos.x, oz = nz - other.pos.z;
            const od = Math.hypot(ox, oz);
            if (od < 1.0 && od > 1e-4) { nx = other.pos.x + (ox / od) * 1.0; nz = other.pos.z + (oz / od) * 1.0; }
          }
          for (const b of blockers) {
            const ox = nx - b.x, oz = nz - b.z;
            const od = Math.hypot(ox, oz);
            if (od < 1.2 && od > 1e-4) { nx = b.x + (ox / od) * 1.2; nz = b.z + (oz / od) * 1.2; }
          }
          // stay in the meadow
          const rr = Math.hypot(nx, nz);
          if (rr > 9.4) { nx *= 9.4 / rr; nz *= 9.4 / rr; }
          c.pos.x = nx; c.pos.z = nz;
        }
      }
      c.yaw = dampAngle(c.yaw, c.targetYaw, walking ? 4.5 : 1.5, dt);
      c.obj.rotation.y = c.yaw;
      c.pos.y = world.groundHeight(c.pos.x, c.pos.z) - 0.015;

      // ---- little body animation: legs, head, tail ----
      const swing = walking ? Math.sin(c.phase * 7.5) : 0;
      const legAmp = walking ? 0.42 : 0;
      u.legs[0].rotation.x = swing * legAmp;
      u.legs[3].rotation.x = swing * legAmp;
      u.legs[1].rotation.x = -swing * legAmp;
      u.legs[2].rotation.x = -swing * legAmp;
      if (walking) {
        u.body.position.y = Math.abs(Math.sin(c.phase * 7.5)) * 0.025;
        u.head.rotation.x = -0.06 + Math.sin(c.phase * 7.5) * 0.04;
        u.tail.rotation.z = Math.sin(c.phase * 5.0) * 0.35;
      } else {
        // grazing: head sinks toward the grass and sways a little
        c.graze += ((c.t > 0.6 ? 1 : 0) - c.graze) * Math.min(1, dt * 1.6);
        u.body.position.y *= Math.max(0, 1 - dt * 6);
        u.head.rotation.x = 0.05 + c.graze * 0.72 + Math.sin(c.phase * 1.3) * 0.03 * c.graze;
        u.head.rotation.z = Math.sin(c.phase * 0.9) * 0.07 * c.graze;
        u.tail.rotation.z = Math.sin(c.phase * 1.6) * 0.28 + Math.sin(c.phase * 4.3) * 0.08;
      }
    }
  }

  return {
    group, cows, spawn, update, nearestReady, anyCow, tend, removeCow,
    get count() { return cows.length; },
  };
}
