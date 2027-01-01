// Wild animals — Mint's animated wolves and bears, loose in the valley.
//
// Unlocked as a god power at Faith Tier VI ("Wild Animals"). They are dropped
// into the valley from the sky like any other creature and then live their own
// dangerous lives: they prowl around the place they landed, scent villagers,
// Mira, livestock and pets within their aggro radius, run them down, and attack
// with their Attack clip. Villagers and Mira break off and flee; livestock and
// pets bolt, lose "condition" with each hit and are mauled (removed) when their
// hits run out. They cannot be lifted by the god's hand (only pets can).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as skeletonClone } from 'three/addons/utils/SkeletonUtils.js';
import { Anim } from './villagers.js';
import { clamp, dampAngle, TAU } from './util.js';

export const WILD_MAX = 12;
const RECOVER_TIME = 15;     // seconds spent licking wounds out of the way before hunting again
const DIE_TIME = 4.0;        // seconds a slain wild animal lies before it is removed
const FLEE_RADIUS = 31;      // how far from the village centre a fleeing beast runs to recover

export const WILDS = {
  wolf: {
    key: 'wolf', label: 'Gray Wolf', noun: 'wolf', url: './models/animals/wild/gray-wolf.glb',
    cost: 18, cooldown: 18, height: 0.98, radius: 0.42, ring: 1.15,
    walk: 1.15, run: 3.0, aggro: 20, leash: 52, roam: 11, dropH: 2.3,
    attackDur: 1.15, cool: 1.25, hp: 40, damage: 10, fleeChance: 0.85, fleeAt: 0.5,
  },
  blackBear: {
    key: 'blackBear', label: 'Black Bear', noun: 'black bear', url: './models/animals/wild/black-bear.glb',
    cost: 26, cooldown: 26, height: 1.22, radius: 0.58, ring: 1.35,
    walk: 0.82, run: 2.35, aggro: 15, leash: 44, roam: 9, dropH: 2.7,
    attackDur: 1.3, cool: 1.5, hp: 60, damage: 15, fleeChance: 0.70, fleeAt: 0.35,
  },
  brownBear: {
    key: 'brownBear', label: 'Brown Bear', noun: 'brown bear', url: './models/animals/wild/brown-bear.glb',
    cost: 30, cooldown: 30, height: 1.42, radius: 0.66, ring: 1.45,
    walk: 0.78, run: 2.2, aggro: 15, leash: 44, roam: 9, dropH: 2.9,
    attackDur: 1.35, cool: 1.55, hp: 80, damage: 18, fleeChance: 0.65, fleeAt: 0.3,
  },
  grizzly: {
    key: 'grizzly', label: 'Grizzly Bear', noun: 'grizzly bear', url: './models/animals/wild/grizzly-bear.glb',
    cost: 34, cooldown: 34, height: 1.52, radius: 0.72, ring: 1.5,
    walk: 0.8, run: 2.25, aggro: 16, leash: 46, roam: 9, dropH: 3.0,
    attackDur: 1.35, cool: 1.55, hp: 100, damage: 22, fleeChance: 0.50, fleeAt: 0.25,
  },
  caveBear: {
    key: 'caveBear', label: 'Cave Bear', noun: 'cave bear', url: './models/animals/wild/cave-bear.glb',
    cost: 40, cooldown: 40, height: 1.78, radius: 0.84, ring: 1.65,
    walk: 0.72, run: 2.1, aggro: 17, leash: 48, roam: 9, dropH: 3.2,
    attackDur: 1.45, cool: 1.6, hp: 120, damage: 28, fleeChance: 0.35, fleeAt: 0.2,
  },
};
export const WILD_ORDER = ['wolf', 'blackBear', 'brownBear', 'grizzly', 'caveBear'];

export async function loadWilds({ world, scene }) {
  const loader = new GLTFLoader();
  const templates = {};
  await Promise.all(WILD_ORDER.map(async (kind) => {
    const cfg = WILDS[kind];
    try {
      const gltf = await loader.loadAsync(cfg.url);
      const root = gltf.scene;
      const box = new THREE.Box3().setFromObject(root);
      const bindH = Math.max(0.1, box.max.y - box.min.y);
      const matCache = new Map();
      root.traverse((o) => {
        if (!o.isMesh) return;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        const tweaked = mats.map((m) => {
          let c = matCache.get(m);
          if (!c) {
            c = m.clone();
            c.roughness = 1.0; c.metalness = 0.0; c.envMapIntensity = 0.45;
            matCache.set(m, c);
          }
          return c;
        });
        o.material = Array.isArray(o.material) ? tweaked : tweaked[0];
      });
      templates[kind] = { root, clips: gltf.animations, scale: cfg.height / bindH };
    } catch (err) {
      console.warn('Wild animal model unavailable:', kind, err);
    }
  }));

  const group = new THREE.Group();
  group.name = 'Wilds';
  scene.add(group);
  const wilds = [];
  const blockerList = [];
  let serial = 0;

  const gy = (x, z) => world.groundHeight(x, z) - 0.015;
  const obstacles = () => (world.walkObstacles || world.obstacles);

  function blockedSpot(x, z, pad = 0.5) {
    if (Math.hypot(x, z) < 3.45 + pad * 0.6) return true;
    if (Math.hypot(x, z) > 71.5) return true;
    if (world.river && world.river.isNear(x, z, 0.5)) return true;
    for (const o of obstacles()) {
      if (Math.hypot(x - o.x, z - o.z) < o.r + pad) return true;
    }
    return false;
  }

  // ---------------- name tag ("Wild gray wolf") ----------------
  function makeTag(g) {
    const cv = document.createElement('canvas');
    cv.width = 256; cv.height = 80;
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: true, opacity: 0.95 }));
    spr.scale.set(1.55, 0.48, 1);
    spr.position.set(0, g.cfg.height + 0.42, 0);
    spr.renderOrder = 5;
    g.root.add(spr);
    g.tag = spr; g.tagCanvas = cv; g.tagKey = '';
    g.favStar = null;
  }
  function drawTag(g) {
    if (!g.tag) return;
    if (g.state === 'dying') { g.tag.visible = false; return; }
    const hunting = g.state === 'chase' || g.state === 'attack';
    const hurtTxt = g.state === 'flee' ? ' · fleeing' : g.state === 'recover' ? ' · recovering' : '';
    const txt = `Wild ${g.cfg.noun}${hunting ? ' · hunting' : hurtTxt}`;
    if (txt === g.tagKey) return;
    g.tagKey = txt;
    g.tag.userData.text = txt;
    const c = g.tagCanvas.getContext('2d');
    c.clearRect(0, 0, 256, 80);
    c.font = '600 25px "Cormorant Garamond", Georgia, serif';
    const w = Math.min(248, c.measureText(txt).width + 34);
    const x0 = (256 - w) / 2;
    c.fillStyle = hunting ? 'rgba(58, 22, 14, 0.82)' : 'rgba(38, 26, 14, 0.62)';
    c.strokeStyle = hunting ? 'rgba(255, 150, 110, 0.9)' : 'rgba(255, 226, 196, 0.42)';
    c.lineWidth = 2;
    const rr = 17;
    c.beginPath();
    c.moveTo(x0 + rr, 16); c.lineTo(x0 + w - rr, 16); c.quadraticCurveTo(x0 + w, 16, x0 + w, 16 + rr);
    c.lineTo(x0 + w, 64 - rr); c.quadraticCurveTo(x0 + w, 64, x0 + w - rr, 64);
    c.lineTo(x0 + rr, 64); c.quadraticCurveTo(x0, 64, x0, 64 - rr);
    c.lineTo(x0, 16 + rr); c.quadraticCurveTo(x0, 16, x0 + rr, 16); c.closePath();
    c.fill(); c.stroke();
    c.fillStyle = hunting ? '#ffe0d0' : '#f6ead6';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(txt, 128, 41, 236);
    g.tag.material.map.needsUpdate = true;
  }

  function playLoop(g, clip, timeScale = 1) {
    g.anim.play(clip, { fade: 0.25, loop: true, timeScale });
  }

  function removeWild(g) {
    const i = wilds.indexOf(g);
    if (i >= 0) wilds.splice(i, 1);
    const bi = blockerList.indexOf(g.blocker);
    if (bi >= 0) blockerList.splice(bi, 1);
    group.remove(g.root);
  }

  // ---------------- spawning ----------------
  function spawnAt(kind, x, z) {
    const cfg = WILDS[kind] || WILDS.wolf;
    const tpl = templates[cfg.key];
    if (!tpl) return null;
    if (wilds.length >= WILD_MAX) removeWild(wilds[0]);
    const root = skeletonClone(tpl.root);
    root.scale.setScalar(tpl.scale);
    root.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true; o.receiveShadow = false; o.frustumCulled = false;
    });
    const px = clamp(x, -70, 70), pz = clamp(z, -70, 70);
    const yaw = Math.random() * TAU;
    root.position.set(px, gy(px, pz) + cfg.dropH, pz);
    root.rotation.y = yaw;
    group.add(root);
    const blocker = { x: px, z: pz, r: cfg.radius };
    blockerList.push(blocker);
    const g = {
      root, pos: root.position, blocker, cfg, kind: cfg.key, kindName: cfg.noun,
      name: `wild_${cfg.key}_${serial++}`, r: cfg.radius,
      anim: new Anim(new THREE.AnimationMixer(root), tpl.clips),
      home: { x: px, z: pz }, yaw, targetYaw: yaw,
      state: 'arrive', stateT: 0, spawnT: 0, target: null, speed: 0,
      hunt: null, scanT: Math.random() * 0.3, attackCd: 0, attackDur: cfg.attackDur, struck: false,
      hp: cfg.hp, maxHp: cfg.hp, fleeRolled: false, enraged: false, fleeTarget: null, staggerT: 0,
      favourite: false, favStar: null,
    };
    g.isAnimal = true;
    g.isWild = true;
    g.getInfo = () => wildInfo(g);
    g.setFavourite = (v) => { g.favourite = !!v; return g.favourite; };
    g.toggleFavourite = () => { g.favourite = !g.favourite; return g.favourite; };
    makeTag(g);
    wilds.push(g);
    g.anim.play('Jump', { fade: 0.08, loop: false, clampEnd: true, timeScale: 1.0, restart: true });
    drawTag(g);
    return g;
  }

  // ---------------- prey selection ----------------
  function personOk(p) {
    if (!p || !p.pos || !p.group || p.group.visible === false) return false;
    const S = p.debug || {};
    if (S.dead || S.held || S.falling || S.wading || S.script) return false;
    if (S.act && (S.act.type === 'sleep' || S.act.type === 'shelter' || S.act.type === 'convert')) return false;
    if (S.act && S.act.type === 'hit') return false;
    return true;
  }
  function animalOk(g) {
    if (!g || !g.pos || !g.root || g.root.visible === false) return false;
    if (g.sleeping || g.held || g.falling || g.leaving || g.state === 'arrive') return false;
    return true;
  }
  function gatherPrey(env) {
    const out = [];
    if (env.avatar && !env.avatar.downed) {
      const av = env.avatar;
      out.push({ kind: 'avatar', ref: av, x: av.pos.x, z: av.pos.z, r: 0.32, weight: 1.0, name: 'the pilgrim' });
    }
    for (const p of env.people || []) {
      if (!personOk(p)) continue;
      out.push({ kind: 'person', ref: p, x: p.pos.x, z: p.pos.z, r: 0.3, weight: p.isFollower ? 1.0 : 1.15, name: p.name || 'a villager' });
    }
    for (const g of (env.cattle ? env.cattle.goats : [])) {
      if (!animalOk(g)) continue;
      const weight = g.cfg && g.cfg.pet ? 0.8 : (g.kind === 'chicken' || g.kind === 'duck') ? 0.5 : (g.kind === 'cow' ? 1.25 : 0.9);
      out.push({ kind: 'animal', ref: g, x: g.pos.x, z: g.pos.z, r: g.r, weight, name: g.ownerName ? `${g.ownerName}'s ${g.kindName}` : (g.kindName || 'an animal') });
    }
    return out;
  }
  function findPrey(g, env) {
    let best = null, bestScore = 1e9;
    for (const c of gatherPrey(env)) {
      const d = Math.hypot(c.x - g.pos.x, c.z - g.pos.z);
      if (d > g.cfg.aggro) continue;
      // a cow is a big meal; a chicken or pet is easy prey
      const score = d / (c.weight || 1);
      if (score < bestScore) { bestScore = score; best = c; }
    }
    return best;
  }
  function huntStillValid(g, env) {
    const h = g.hunt;
    if (!h || !h.ref) return false;
    if (h.kind === 'avatar') return !!env.avatar && env.avatar === h.ref && !env.avatar.downed && env.avatar.hp > 0;
    if (h.kind === 'person') return (env.people || []).includes(h.ref) && personOk(h.ref);
    return (env.cattle ? env.cattle.goats.includes(h.ref) : false) && animalOk(h.ref);
  }

  // ---------------- steering & movement ----------------
  function moveStep(g, ux, uz, speed, dt) {
    const cfg = g.cfg;
    // steer around nearby obstacles (keeps chases from ploughing into trees/huts)
    let ax = 0, az = 0;
    for (const o of obstacles()) {
      const ox = o.x - g.pos.x, oz = o.z - g.pos.z;
      const od = Math.hypot(ox, oz);
      const reach = o.r + cfg.radius + 1.0;
      if (od > reach || od < 1e-4) continue;
      const ahead = ox * ux + oz * uz;
      if (ahead < -0.15) continue;
      const cross = ux * oz - uz * ox;
      const side = cross > 0 ? 1 : -1;
      const push = (reach - od) / reach;
      ax += -uz * side * push * 1.5;
      az += ux * side * push * 1.5;
    }
    let vx = ux + ax, vz = uz + az;
    const l = Math.hypot(vx, vz) || 1;
    vx /= l; vz /= l;
    let nx = g.pos.x + vx * speed * dt, nz = g.pos.z + vz * speed * dt;
    // push out of obstacles (hit circle = wild radius)
    for (const o of obstacles()) {
      const ox = nx - o.x, oz = nz - o.z;
      const rr = o.r + cfg.radius * 0.85;
      const od = Math.hypot(ox, oz);
      if (od < rr && od > 1e-4) { nx = o.x + (ox / od) * rr; nz = o.z + (oz / od) * rr; }
    }
    // idol plinth & valley rim
    let rr = Math.hypot(nx, nz) || 0.001;
    const PLINTH = 3.45 + cfg.radius;
    if (rr < PLINTH) { nx *= PLINTH / rr; nz *= PLINTH / rr; rr = PLINTH; }
    if (rr > 71.5) { nx *= 71.5 / rr; nz *= 71.5 / rr; }
    // never wade into the river: try each axis, else stay put
    const wet = (x, z) => world.river && world.river.isNear(x, z, 0.35);
    if (!wet(nx, nz)) { g.pos.x = nx; g.pos.z = nz; }
    else if (!wet(nx, g.pos.z)) g.pos.x = nx;
    else if (!wet(g.pos.x, nz)) g.pos.z = nz;
  }

  function pickRoamPoint(g) {
    for (let k = 0; k < 20; k++) {
      const a = Math.random() * TAU;
      const rr = 1.5 + Math.random() * g.cfg.roam;
      const x = g.home.x + Math.cos(a) * rr, z = g.home.z + Math.sin(a) * rr;
      if (blockedSpot(x, z, g.cfg.radius + 0.35)) continue;
      if (Math.hypot(x - g.pos.x, z - g.pos.z) < 1.2) continue;
      return { x, z };
    }
    return null;
  }

  // ---------------- sword wounds, fleeing & recovery ----------------
  function startFlee(g, awayX, awayZ, env = {}) {
    g.hunt = null; g.state = 'flee'; g.stateT = 16; g.speed = 0;
    g.struck = false;
    // run to a set distance away from the village (outward from the village centre
    // through the beast's position; fall back to away-from-attacker for strays already far out)
    const cx = env.villageCenter ? env.villageCenter.x : 0, cz = env.villageCenter ? env.villageCenter.z : 0;
    let dx = g.pos.x - cx, dz = g.pos.z - cz;
    let d = Math.hypot(dx, dz);
    if (d < 6) {
      dx = g.pos.x - awayX; dz = g.pos.z - awayZ;
      d = Math.hypot(dx, dz) || 1;
      g.fleeTarget = { x: clamp(g.pos.x + (dx / d) * 26, -70, 70), z: clamp(g.pos.z + (dz / d) * 26, -70, 70) };
    } else {
      g.fleeTarget = { x: clamp(cx + (dx / d) * FLEE_RADIUS, -70, 70), z: clamp(cz + (dz / d) * FLEE_RADIUS, -70, 70) };
    }
    // make sure the refuge is on dry, free ground (try a few angles around it)
    if (blockedSpot(g.fleeTarget.x, g.fleeTarget.z, g.cfg.radius + 0.4)) {
      const base = Math.atan2(g.fleeTarget.z - cz, g.fleeTarget.x - cx);
      for (const off of [0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.7, -1.7]) {
        const tx = clamp(cx + Math.cos(base + off) * FLEE_RADIUS, -68, 68);
        const tz = clamp(cz + Math.sin(base + off) * FLEE_RADIUS, -68, 68);
        if (!blockedSpot(tx, tz, g.cfg.radius + 0.4)) { g.fleeTarget = { x: tx, z: tz }; break; }
      }
    }
    g.target = g.fleeTarget;
    g.anim.play('Run', { fade: 0.15, loop: true, restart: true });
  }

  /**
   * A sword blow (or any damage): returns { hit, killed, fled, hp, maxHp }.
   * At <=25% HP the beast rolls its species' flee chance once: usually it runs off to
   * a set distance, recovers and comes back hunting later — sometimes it fights to the death.
   */
  function hurtBySword(g, dmg, attackerX, attackerZ, env = {}) {
    if (!g || g.state === 'dying' || g.state === 'arrive') return { hit: false, killed: false, fled: false, hp: g ? g.hp : 0, maxHp: g ? g.maxHp : 0 };
    g.hp = Math.max(0, g.hp - Math.max(0, Number(dmg) || 0));
    g.startle = 1;
    if (g.hp <= 0) {
      g.state = 'dying'; g.stateT = DIE_TIME; g.speed = 0; g.hunt = null; g.struck = false; g.target = null;
      g.anim.play('Die', { fade: 0.12, loop: false, clampEnd: true, restart: true, timeScale: 1.05 });
      g.tag.visible = false;
      return { hit: true, killed: true, fled: false, hp: 0, maxHp: g.maxHp };
    }
    if (!g.fleeRolled && g.hp <= g.maxHp * (g.cfg.fleeAt || 0.25) && g.state !== 'flee' && g.state !== 'recover') {
      g.fleeRolled = true;
      if (Math.random() < g.cfg.fleeChance) {
        startFlee(g, attackerX, attackerZ, env);
        return { hit: true, killed: false, fled: true, hp: g.hp, maxHp: g.maxHp };
      }
      g.enraged = true;
    }
    if (g.state === 'flee' || g.state === 'recover') {
      g.staggerT = 0.35;
      return { hit: true, killed: false, fled: g.state === 'flee', hp: g.hp, maxHp: g.maxHp };
    }
    // provoked: turn on the attacker (the avatar when active) right away
    g.staggerT = 0.4; g.attackCd = Math.max(g.attackCd, 0.45);
    if (env.avatar && !env.avatar.downed) {
      g.hunt = { kind: 'avatar', ref: env.avatar, x: env.avatar.pos.x, z: env.avatar.pos.z, r: 0.32, weight: 1, name: 'the pilgrim' };
      g.state = 'chase';
      g.anim.play('Run', { fade: 0.12, loop: true, restart: true });
    }
    return { hit: true, killed: false, fled: false, hp: g.hp, maxHp: g.maxHp };
  }

  // ---------------- update ----------------
  /**
   * env = { people: [follower, ...npcs], cattle, avatar, villageCenter, onStrike(preyEntry, wild) }
   * `onStrike` is fired once per bite/claw: main routes it to npc.hitByWild /
   * cattle.hurtByWild, flashes a message and removes mauled animals.
   */
  function update(dt, time, env = {}) {
    if (!(dt > 0)) return;
    const dead = [];
    for (const g of wilds.slice()) {
      const cfg = g.cfg;
      if (g.state === 'dying') {
        g.stateT -= dt;
        g.pos.y = gy(g.pos.x, g.pos.z);
        g.anim.update(dt);
        if (g.stateT <= 0) dead.push(g);
        continue;
      }
      if (g.state === 'arrive') {
        g.spawnT = Math.min(1, g.spawnT + dt / 0.6);
        const k = g.spawnT;
        g.pos.y = gy(g.pos.x, g.pos.z) + (1 - k * k) * cfg.dropH;
        if (k >= 1) {
          g.pos.y = gy(g.pos.x, g.pos.z);
          g.state = 'idle'; g.stateT = 1.2 + Math.random() * 1.4; g.speed = 0;
          g.anim.play('Call', { fade: 0.1, loop: false, clampEnd: true, restart: true });
          g.stateT = 1.9;
        }
        g.root.rotation.y = g.yaw;
        g.anim.update(dt);
        g.blocker.x = g.pos.x; g.blocker.z = g.pos.z;
        drawTag(g);
        continue;
      }

      if (g.staggerT > 0) {
        g.staggerT = Math.max(0, g.staggerT - dt);
        g.speed = 0;
        g.yaw = dampAngle(g.yaw, g.targetYaw, 6, dt);
        g.root.rotation.y = g.yaw;
        g.pos.y = gy(g.pos.x, g.pos.z);
        g.anim.update(dt);
        g.blocker.x = g.pos.x; g.blocker.z = g.pos.z;
        drawTag(g);
        continue;
      }
      // ---- fleeing to a safe distance, recovering, then coming back to hunt later ----
      if (g.state === 'flee') {
        g.attackCd = Math.max(0, g.attackCd - dt);
        g.stateT -= dt;
        const ft = g.fleeTarget || g.home;
        const dx = ft.x - g.pos.x, dz = ft.z - g.pos.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.9 || g.stateT <= 0) {
          g.state = 'recover'; g.stateT = RECOVER_TIME; g.speed = 0;
          g.anim.play('Eat', { fade: 0.25, loop: true, timeScale: 0.85 });
        } else {
          g.speed = cfg.run; g.targetYaw = Math.atan2(dx, dz);
          moveStep(g, dx / d, dz / d, cfg.run, dt);
        }
        g.yaw = dampAngle(g.yaw, g.targetYaw, 7, dt);
        g.root.rotation.y = g.yaw;
        g.pos.y = gy(g.pos.x, g.pos.z);
        g.anim.update(dt);
        g.blocker.x = g.pos.x; g.blocker.z = g.pos.z;
        drawTag(g);
        continue;
      }
      if (g.state === 'recover') {
        g.stateT -= dt; g.speed = 0;
        g.hp = Math.min(g.maxHp, g.hp + (g.maxHp / RECOVER_TIME) * dt);
        if (g.stateT <= 0) {
          g.hp = g.maxHp; g.fleeRolled = false; g.enraged = false;
          g.state = 'idle'; g.stateT = 0.5; g.attackCd = 0.5;
          g.anim.play('Idle', { fade: 0.2, loop: true });
        }
        g.pos.y = gy(g.pos.x, g.pos.z);
        g.anim.update(dt);
        g.blocker.x = g.pos.x; g.blocker.z = g.pos.z;
        drawTag(g);
        continue;
      }

      g.attackCd = Math.max(0, g.attackCd - dt);
      g.scanT -= dt;
      if (g.scanT <= 0) {
        g.scanT = 0.3 + Math.random() * 0.15;
        if (huntStillValid(g, env)) {
          const h = g.hunt; h.x = h.ref.pos.x; h.z = h.ref.pos.z;
        } else {
          g.hunt = findPrey(g, env);
        }
      }
      if (g.hunt) {
        if (!huntStillValid(g, env)) { g.hunt = null; g.state = 'idle'; g.stateT = 0.5; playLoop(g, 'Idle'); }
        else { const h = g.hunt; h.x = h.ref.pos.x; h.z = h.ref.pos.z; }
      }

      const homeD = Math.hypot(g.pos.x - g.home.x, g.pos.z - g.home.z);
      if (g.hunt && homeD <= cfg.leash) {
        const dx = g.hunt.x - g.pos.x, dz = g.hunt.z - g.pos.z;
        const d = Math.hypot(dx, dz) || 1e-4;
        const reach = cfg.radius + g.hunt.r + 0.55;
        g.targetYaw = Math.atan2(dx, dz);
        if (g.state === 'attack') {
          g.speed = 0;
          g.stateT -= dt;
          if (!g.struck && g.stateT <= g.attackDur - 0.42) {
            g.struck = true;
            // the blow only lands if the prey is still in reach — stepping out of range dodges it
            const h = g.hunt;
            const live = h && h.ref ? h.ref : null;
            const lx = live && live.pos ? live.pos.x : (h ? h.x : 0);
            const lz = live && live.pos ? live.pos.z : (h ? h.z : 0);
            const reachNow = cfg.radius + (h ? h.r : 0.3) + 0.55;
            if (h && Math.hypot(lx - g.pos.x, lz - g.pos.z) <= reachNow + 0.95) {
              if (env.onStrike) { try { env.onStrike(h, g); } catch (e) { console.warn('wild strike', e); } }
            }
          }
          if (g.stateT <= 0) {
            g.state = 'chase'; g.attackCd = cfg.cool;
            playLoop(g, 'Run');
          }
        } else if (d <= reach + 0.25) {
          g.speed = 0;
          if (g.attackCd <= 0) {
            g.state = 'attack'; g.struck = false; g.attackDur = cfg.attackDur; g.stateT = g.attackDur;
            g.anim.play('Attack', { fade: 0.12, loop: false, clampEnd: true, restart: true, timeScale: 1.05 });
          } else if (g.state !== 'idle') {
            g.state = 'idle'; g.stateT = 0.3;
            playLoop(g, 'Idle');
          }
        } else {
          if (g.state !== 'chase') { g.state = 'chase'; playLoop(g, 'Run'); }
          g.speed = cfg.run;
          moveStep(g, dx / d, dz / d, cfg.run, dt);
        }
      } else {
        // no prey in reach (or chased too far from home): prowl around the territory
        if (g.state === 'attack' || g.state === 'chase') { g.state = 'idle'; g.stateT = 0.6; g.speed = 0; playLoop(g, 'Idle'); }
        if (g.state === 'idle') {
          g.speed = 0;
          g.stateT -= dt;
          if (g.stateT <= 0) {
            // walk back toward the home range if we strayed, else pick a new roaming spot
            if (homeD > cfg.roam + 2.5) g.target = { x: g.home.x, z: g.home.z };
            else g.target = pickRoamPoint(g);
            if (g.target) { g.state = 'roam'; g.stateT = 9; playLoop(g, 'Walk'); }
            else g.stateT = 1.0;
          }
        } else if (g.state === 'roam') {
          if (!g.target) { g.state = 'idle'; g.stateT = 1; }
          else {
            const dx = g.target.x - g.pos.x, dz = g.target.z - g.pos.z;
            const d = Math.hypot(dx, dz);
            g.stateT -= dt;
            if (d < 0.5 || g.stateT <= 0) {
              g.state = 'idle'; g.stateT = 1.4 + Math.random() * 3.0; g.speed = 0;
              g.anim.play(Math.random() < 0.3 ? 'LookAround' : 'Idle', { fade: 0.25, loop: true });
            } else {
              g.speed = cfg.walk;
              g.targetYaw = Math.atan2(dx, dz);
              moveStep(g, dx / d, dz / d, cfg.walk, dt);
            }
          }
        } else {
          g.state = 'idle'; g.stateT = 0.8; g.speed = 0; playLoop(g, 'Idle');
        }
      }

      g.yaw = dampAngle(g.yaw, g.targetYaw, 7, dt);
      g.root.rotation.y = g.yaw;
      g.pos.y = gy(g.pos.x, g.pos.z);
      g.anim.update(dt);
      g.blocker.x = g.pos.x; g.blocker.z = g.pos.z;
      drawTag(g);
    }

    for (const g of dead) removeWild(g);

    // keep wild animals from stacking on one another or on the herd
    for (let i = 0; i < wilds.length; i++) {
      const a = wilds[i];
      if (a.state === 'arrive') continue;
      for (let j = i + 1; j < wilds.length; j++) {
        const b = wilds[j];
        if (b.state === 'arrive') continue;
        let dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
        const need = a.r + b.r + 0.2;
        let d = Math.hypot(dx, dz);
        if (d >= need) continue;
        if (d < 1e-4) { dx = 1; dz = 0; d = 1; }
        const push = (need - d) * 0.5 + 0.004;
        const nx = dx / d, nz = dz / d;
        const ax = a.pos.x - nx * push, az = a.pos.z - nz * push;
        const bx = b.pos.x + nx * push, bz = b.pos.z + nz * push;
        if (!blockedSpot(ax, az, 0.2)) { a.pos.x = ax; a.pos.z = az; a.blocker.x = ax; a.blocker.z = az; }
        if (!blockedSpot(bx, bz, 0.2)) { b.pos.x = bx; b.pos.z = bz; b.blocker.x = bx; b.blocker.z = bz; }
      }
    }
  }

  /** What the inspector card shows for a wild animal. */
  function wildInfo(g) {
    const cfg = g.cfg;
    let doing = 'prowling the wilds';
    if (g.state === 'arrive') doing = 'dropping in from the sky';
    else if (g.state === 'roam') doing = 'prowling the wilds';
    else if (g.state === 'idle') doing = 'watching for prey';
    else if (g.state === 'chase') doing = `hunting ${g.hunt ? g.hunt.name : 'prey'}`;
    else if (g.state === 'attack') doing = `mauling ${g.hunt ? g.hunt.name : 'prey'}`;
    else if (g.state === 'flee') doing = 'fleeing, badly wounded';
    else if (g.state === 'recover') doing = 'licking its wounds out of the way';
    else if (g.state === 'dying') doing = 'slain';
    return {
      isAnimal: true, wild: true, id: g.name, name: `Wild ${cfg.label}`,
      role: `Wild animal · ${cfg.label}`, favourite: !!g.favourite,
      ownerId: null, ownerName: null, kind: g.kind, kindName: g.kindName, breed: cfg.label,
      doing, status: doing,
      hp: Math.ceil(g.hp), maxHp: g.maxHp,
      note: `Dangerous — hunts villagers, livestock and pets. It cannot be tamed or lifted. Health ${Math.ceil(g.hp)}/${g.maxHp}.`,
      sleeping: false, ready: false, pet: false, produces: '', held: false, falling: false,
      petRange: 0, affection: 0, hasHome: false, atFire: false,
      state: g.state, prey: g.hunt ? g.hunt.name : null, enraged: !!g.enraged,
    };
  }

  function snapshot() {
    return wilds.filter((g) => g.state !== 'dying').map((g) => ({
      kind: g.kind, x: +g.pos.x.toFixed(2), z: +g.pos.z.toFixed(2),
      hx: +g.home.x.toFixed(2), hz: +g.home.z.toFixed(2),
      hp: Math.ceil(g.hp), favourite: !!g.favourite,
    }));
  }
  function restore(list = []) {
    for (const g of wilds.slice()) removeWild(g);
    if (!Array.isArray(list)) return;
    for (const s of list.slice(0, WILD_MAX)) {
      const kind = WILDS[s.kind] ? s.kind : 'wolf';
      const x = Number.isFinite(s.x) ? s.x : 8, z = Number.isFinite(s.z) ? s.z : 8;
      const g = spawnAt(kind, x, z);
      if (!g) continue;
      g.pos.x = x; g.pos.z = z; g.pos.y = gy(x, z);
      g.home = { x: Number.isFinite(s.hx) ? s.hx : x, z: Number.isFinite(s.hz) ? s.hz : z };
      g.blocker.x = x; g.blocker.z = z;
      g.spawnT = 1; g.pos.y = gy(x, z); // restored animals are already on the ground
      g.state = 'idle'; g.stateT = 0.8 + Math.random() * 1.5; g.speed = 0;
      g.anim.play('Idle', { fade: 0.15, loop: true });
      g.favourite = !!s.favourite;
      g.hp = clamp(Number.isFinite(Number(s.hp)) ? Number(s.hp) : g.maxHp, 1, g.maxHp);
    }
  }
  function clear() { for (const g of wilds.slice()) removeWild(g); }

  return { group, wilds, blockerList, species: WILDS, spawnAt, restore, snapshot, update, removeWild, clear, hurtBySword, get count() { return wilds.length; } };
}
