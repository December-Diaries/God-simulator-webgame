// The herd: animated brown goat kids ("Brown Goat Kid" by Mint — Idle, LookAround,
// Walk, Trot, Eat, Call, Jump…). The god can send a pair of them into the meadow;
// they amble around their corner of the clearing, graze, call now and then, and the
// follower can go to a ready one to share its milk (after which it needs a while).
//
// Every goat carries a round hit box (`blocker`) that the pilgrim collides with,
// that the follower steps around, and that other goats, the idol's plinth, rocks,
// the hut and the people all push against — so nothing walks through anything.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as skeletonClone } from 'three/addons/utils/SkeletonUtils.js';
import { Anim } from './villagers.js';
import { clamp, dampAngle, TAU } from './util.js';

export const HERD_MAX = 6;
const MODEL_URL = './models/animals/brown-goat-kid.glb';
export const GOAT_HEIGHT = 0.82;   // metres at the shoulder-tip of the horns (bind height 0.503)
export const GOAT_RADIUS = 0.4;    // hit box radius used for collisions
const READY_AFTER = 36;            // seconds before a tended goat can give again
const WALK_SPEED = 0.62;
const TROT_SPEED = 1.3;
const SPOT_FREE_PAD = 0.55;

export async function loadCattle({ world, scene, max = HERD_MAX, stayOutOf = [], onBleat = null, onSpawn = null }) {
  const gltf = await new GLTFLoader().loadAsync(MODEL_URL);
  const template = gltf.scene;
  const box = new THREE.Box3().setFromObject(template);
  const bindH = Math.max(0.1, box.max.y - box.min.y);
  const scale = GOAT_HEIGHT / bindH;
  const clips = gltf.animations;

  // one shared material tuned for the clearing (the GLB has a single skinned mesh)
  const matCache = new Map();
  template.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const tweaked = mats.map((m) => {
      let c = matCache.get(m);
      if (!c) {
        c = m.clone();
        c.roughness = 1.0;
        c.metalness = 0.0;
        c.envMapIntensity = 0.45;
        matCache.set(m, c);
      }
      return c;
    });
    o.material = Array.isArray(o.material) ? tweaked : tweaked[0];
  });

  const group = new THREE.Group();
  group.name = 'Herd';
  scene.add(group);
  const goats = [];
  const blockerList = []; // { x, z, r } circles shared with the avatar (and follower avoidance)

  const gy = (x, z) => world.groundHeight(x, z) - 0.015;

  function blockedSpot(x, z, pad = 0.6) {
    const r = Math.hypot(x, z);
    if (r < 3.45 + pad * 0.5) return true; // the idol's plinth
    if (r > 9.2) return true;
    for (const o of (world.walkObstacles || world.obstacles)) {
      if (Math.hypot(x - o.x, z - o.z) < o.r + pad) return true;
    }
    for (const s of stayOutOf) {
      if (Math.hypot(x - s.x, z - s.z) < (s.r || 1.2) + pad) return true;
    }
    return false;
  }

  function findSpot() {
    for (let k = 0; k < 80; k++) {
      // the open right-hand meadow, in front of the idol
      const a = -0.35 + Math.random() * 1.4;
      const rr = 4.2 + Math.random() * 2.4;
      const x = Math.sin(a) * rr + 0.6, z = Math.cos(a) * rr;
      if (blockedSpot(x, z, 0.75)) continue;
      if (goats.some((g) => Math.hypot(g.pos.x - x, g.pos.z - z) < 1.5)) continue;
      return { x, z };
    }
    return { x: 4.4, z: 5.6 };
  }

  function pickTarget(g) {
    for (let k = 0; k < 18; k++) {
      const a = Math.random() * TAU;
      const rr = 0.7 + Math.random() * 2.4;
      const x = g.home.x + Math.cos(a) * rr, z = g.home.z + Math.sin(a) * rr;
      if (blockedSpot(x, z, 0.6)) continue;
      if (goats.some((o) => o !== g && Math.hypot(o.pos.x - x, o.pos.z - z) < 0.9)) continue;
      return { x, z };
    }
    return null;
  }

  /** Flee target: a free spot roughly away from (fx, fz). */
  function fleeTarget(g, fx, fz) {
    const ax = g.pos.x - fx, az = g.pos.z - fz;
    const d = Math.hypot(ax, az) || 1;
    const dx = ax / d, dz = az / d;
    for (const [turn, dist] of [[0, 2.0], [0.5, 2.0], [-0.5, 2.0], [0.9, 1.8], [-0.9, 1.8], [0, 1.2]]) {
      const c = Math.cos(turn), s = Math.sin(turn);
      const x = g.pos.x + (dx * c - dz * s) * dist, z = g.pos.z + (dx * s + dz * c) * dist;
      if (!blockedSpot(x, z, 0.65) && Math.hypot(x - (stayOutOf[0] ? stayOutOf[0].x : 0), z - (stayOutOf[0] ? stayOutOf[0].z : 0)) > 1.0) return { x, z };
    }
    return null;
  }

  function setState(g, state) {
    g.state = state;
    const a = g.anim;
    if (state === 'idle') {
      if (Math.random() < 0.35) a.play('LookAround', { fade: 0.25, loop: true, timeScale: 0.9 + Math.random() * 0.25 });
      else a.play('Idle', { fade: 0.25, loop: true, timeScale: 0.92 + Math.random() * 0.2 });
      g.stateT = 1.2 + Math.random() * 2.4;
    } else if (state === 'walk') {
      a.play('Walk', { fade: 0.25, loop: true, timeScale: 1.0 + Math.random() * 0.12 });
      g.stateT = 4 + Math.random() * 5;
    } else if (state === 'graze') {
      a.play('Eat', { fade: 0.3, loop: true, timeScale: 0.85 + Math.random() * 0.2 });
      g.stateT = 2.2 + Math.random() * 2.4;
    } else if (state === 'call') {
      a.play('Call', { fade: 0.2, loop: false, clampEnd: true, timeScale: 1.0, restart: true });
      g.stateT = 2.1;
    } else if (state === 'flee') {
      a.play('Trot', { fade: 0.18, loop: true, timeScale: 1.12 });
      g.stateT = 1.0 + Math.random() * 0.3;
    } else if (state === 'arrive') {
      a.play('Jump', { fade: 0.05, loop: false, clampEnd: true, timeScale: 0.95, restart: true });
    }
  }

  function spawnAt(spot) {
    const root = skeletonClone(template);
    root.scale.setScalar(scale);
    root.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.receiveShadow = false;
      o.frustumCulled = false;
    });
    const yaw = Math.random() * TAU;
    root.position.set(spot.x, gy(spot.x, spot.z) + 2.6, spot.z);
    root.rotation.y = yaw;
    group.add(root);
    const blocker = { x: spot.x, z: spot.z, r: GOAT_RADIUS };
    blockerList.push(blocker);
    const g = {
      root, pos: root.position, blocker, name: `Goat_${goats.length}`, kind: 'goat', kindName: 'goat', ownerId: null,
      anim: new Anim(new THREE.AnimationMixer(root), clips),
      home: { x: spot.x, z: spot.z },
      yaw, targetYaw: yaw,
      state: 'arrive', stateT: 0, target: null,
      speed: 0, spawnT: 0, landed: false,
      ready: true, readyT: 0, bleatIn: 4 + Math.random() * 8,
      phase: Math.random() * 10, startle: 0,
    };
    goats.push(g);
    setState(g, 'arrive');
    return g;
  }

  function spawn(count = 2) {
    const added = [];
    for (let i = 0; i < count; i++) {
      if (goats.length >= max) removeCow(goats[0]);
      added.push(spawnAt(findSpot()));
    }
    return added;
  }

  /** Restore a saved herd: clear the meadow and set each goat down where it was. */
  function restore(list = []) {
    for (const g of goats.slice()) removeCow(g);
    if (!Array.isArray(list)) return;
    for (const s of list.slice(0, max)) {
      const x = Math.max(-9.2, Math.min(9.2, Number(s.x) || 0));
      const z = Math.max(-9.2, Math.min(9.2, Number(s.z) || 0));
      if (Math.hypot(x, z) < 3.4) continue;
      const g = spawnAt({ x, z });
      g.pos.set(x, gy(x, z), z);
      g.home = { x, z };
      g.ready = s.ready !== false;
      g.readyT = Math.max(0, Number(s.readyT) || 0);
      g.state = 'idle'; g.stateT = 1 + Math.random() * 2; g.landed = true;
      setState(g, 'idle');
      g.blocker.x = x; g.blocker.z = z;
    }
  }

  function removeCow(g) {
    const i = goats.indexOf(g);
    if (i >= 0) goats.splice(i, 1);
    const bi = blockerList.indexOf(g.blocker);
    if (bi >= 0) blockerList.splice(bi, 1);
    group.remove(g.root);
  }

  /** Nearest goat that still has milk to share (and has landed). */
  function nearestReady(x, z, maxDist = 40) {
    let best = null, bd = maxDist;
    for (const g of goats) {
      if (!g.ready || g.state === 'arrive') continue;
      const d = Math.hypot(g.pos.x - x, g.pos.z - z);
      if (d < bd) { bd = d; best = g; }
    }
    return best;
  }

  function anyCow() { return goats[0] || null; }

  /** Nearest animal (any species) that is up and about — for petting on foot. */
  function nearestAny(x, z, maxDist = 2.2) {
    let best = null, bd = maxDist;
    for (const g of goats) {
      if (g.state === 'arrive' || g.pos.y > gy(g.pos.x, g.pos.z) + 0.25) continue;
      const d = Math.hypot(g.pos.x - x, g.pos.z - z);
      if (d < bd) { bd = d; best = g; }
    }
    return best;
  }

  /** The pilgrim strokes an animal: it calls softly and settles, and gives a little sooner. */
  function pet(g) {
    if (!g || g.state === 'arrive') return false;
    g.startle = 0.6;
    setState(g, 'call');
    if (!g.ready) g.readyT = Math.max(0, g.readyT - 5);
    return true;
  }

  /** The follower shared a goat's milk: it needs a while before it can give again. */
  function tend(g) {
    g.ready = false;
    g.readyT = READY_AFTER;
  }

  /**
   * advance(dt, time, avoid): `avoid` is a list of circles { x, z, r } the herd
   * should keep out of (the pilgrim, the follower, logs lying on the grass…).
   */
  function update(dt, time, avoid = []) {
    for (const g of goats) {
      // ---- arrival: drop from the sky, land, bleat ----
      if (g.state === 'arrive') {
        g.spawnT = Math.min(1, g.spawnT + dt / 0.6);
        const k = g.spawnT;
        g.pos.y = gy(g.pos.x, g.pos.z) + (1 - k * k) * 2.6;
        if (k >= 1) {
          g.landed = true;
          g.pos.y = gy(g.pos.x, g.pos.z);
          setState(g, 'call');
          if (onSpawn) onSpawn(g);
        }
        g.anim.update(dt);
        g.blocker.x = g.pos.x; g.blocker.z = g.pos.z;
        continue;
      }

      // ---- milk timer ----
      if (!g.ready) {
        g.readyT -= dt;
        if (g.readyT <= 0) { g.ready = true; g.bleatIn = Math.min(g.bleatIn, 1.5 + Math.random() * 2.5); }
      }
      g.phase += dt;
      g.startle = Math.max(0, g.startle - dt);

      // ---- state machine ----
      g.stateT -= dt;
      let moving = false, wantSpeed = 0;
      if (g.state === 'idle') {
        g.speed = 0;
        if (g.stateT <= 0) {
          const r = Math.random();
          if (r < 0.3) { setState(g, 'graze'); }
          else if (r < 0.38) { setState(g, 'call'); if (onBleat) onBleat(g); }
          else {
            const t = pickTarget(g);
            if (t) { g.target = t; setState(g, 'walk'); } else setState(g, 'graze');
          }
        }
      } else if (g.state === 'graze' || g.state === 'call') {
        g.speed = 0;
        if (g.stateT <= 0) setState(g, 'idle');
      } else if (g.state === 'walk' || g.state === 'flee') {
        moving = true;
        wantSpeed = g.state === 'flee' ? TROT_SPEED : WALK_SPEED;
        const tx = g.target ? g.target.x : g.pos.x, tz = g.target ? g.target.z : g.pos.z;
        const dx = tx - g.pos.x, dz = tz - g.pos.z;
        const d = Math.hypot(dx, dz);
        if (!g.target || d < 0.24 || g.stateT <= 0) {
          setState(g, 'idle');
          g.speed = 0; moving = false;
        } else {
          g.targetYaw = Math.atan2(dx, dz); // the goat model faces +Z
        }
      }

      // ---- startled by someone stepping too close ----
      if (g.state !== 'flee') {
        for (const b of avoid) {
          const br = b.r || 0.4;
          if (b.person && Math.hypot(g.pos.x - b.x, g.pos.z - b.z) < br + GOAT_RADIUS + 0.35) {
            if (g.startle <= 0) {
              g.startle = 1.6;
              const ft = fleeTarget(g, b.x, b.z);
              if (ft) { g.target = ft; setState(g, 'flee'); if (Math.random() < 0.6 && onBleat) onBleat(g); }
            }
            break;
          }
        }
      }

      // ---- amble ----
      if (moving) {
        g.speed += (wantSpeed - g.speed) * Math.min(1, dt * (wantSpeed > g.speed ? 5 : 7));
        const tx = g.target.x, tz = g.target.z;
        const dx = tx - g.pos.x, dz = tz - g.pos.z;
        const d = Math.hypot(dx, dz) || 1e-4;
        const step = Math.min(d, g.speed * dt);
        let nx = g.pos.x + (dx / d) * step, nz = g.pos.z + (dz / d) * step;

        // hit boxes: idol plinth
        let rr = Math.hypot(nx, nz) || 0.001;
        const PLINTH = 3.45 + GOAT_RADIUS;
        if (rr < PLINTH) { nx *= PLINTH / rr; nz *= PLINTH / rr; }
        // rocks, trees, bushes, the finished hut
        for (const o of (world.walkObstacles || world.obstacles)) {
          const ox = nx - o.x, oz = nz - o.z;
          const r = o.r + GOAT_RADIUS + 0.08;
          const od = Math.hypot(ox, oz);
          if (od < r && od > 1e-4) { nx = o.x + (ox / od) * r; nz = o.z + (oz / od) * r; }
        }
        // other goats
        for (const other of goats) {
          if (other === g || other.state === 'arrive') continue;
          const ox = nx - other.pos.x, oz = nz - other.pos.z;
          const r = GOAT_RADIUS * 2 + 0.06;
          const od = Math.hypot(ox, oz);
          if (od < r && od > 1e-4) { nx = other.pos.x + (ox / od) * r; nz = other.pos.z + (oz / od) * r; }
        }
        // people and logs on the grass
        for (const b of avoid) {
          const ox = nx - b.x, oz = nz - b.z;
          const r = (b.r || 0.4) + GOAT_RADIUS + 0.1;
          const od = Math.hypot(ox, oz);
          if (od < r && od > 1e-4) { nx = b.x + (ox / od) * r; nz = b.z + (oz / od) * r; }
        }
        // stay inside the working meadow
        rr = Math.hypot(nx, nz) || 0.001;
        if (rr > 9.4) { nx *= 9.4 / rr; nz *= 9.4 / rr; }
        g.pos.x = nx; g.pos.z = nz;
      }

      // ---- random bleat while ambling about ----
      g.bleatIn -= dt;
      if (g.bleatIn <= 0) {
        g.bleatIn = 9 + Math.random() * 12;
        if ((g.state === 'idle' || g.state === 'graze' || g.state === 'walk') && Math.random() < 0.75) {
          setState(g, 'call');
          if (onBleat) onBleat(g);
        }
      }

      // ---- pose ----
      g.yaw = dampAngle(g.yaw, g.targetYaw, moving ? 5.5 : 2.2, dt);
      g.root.rotation.y = g.yaw;
      g.pos.y = gy(g.pos.x, g.pos.z);
      g.anim.update(dt);
      g.blocker.x = g.pos.x; g.blocker.z = g.pos.z;
    }
  }

  return {
    group, goats, blockerList, spawn, restore, update, nearestReady, nearestAny, pet, anyCow, tend, removeCow,
    get count() { return goats.length; },
  };
}
