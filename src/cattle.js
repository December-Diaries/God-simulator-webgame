// The animals: Mint's animated goat kid, white leghorn chicken, dairy cow, golden
// retriever (the one dog breed) and bengal cat (the one cat species), plus a little
// procedural duck.
// The god spawns them anywhere in the valley. Whoever is within sight range of the
// drop claims the animal (villagers and Mira); dropped far from everyone it stays a
// stray — shown with a plain label — until someone wanders close enough to find and
// claim it (main.js runs that sight check every moment).
//
// Goats and cows give milk, chickens lay eggs (timers per animal). An owner can
// collect the produce once its shed/coop is built; at night or in rain animals
// sleep inside their own shelter (hidden from view) and wake at dawn.
//
// Every animal carries a round hit box (`blocker`) that the pilgrim collides
// with, that walkers step around and that other animals, the plinth, rocks,
// huts and people push against.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as skeletonClone } from 'three/addons/utils/SkeletonUtils.js';
import { Anim } from './villagers.js';
import { clamp, dampAngle, TAU } from './util.js';
import { makeStarSprite, animateFavouriteStar } from './star.js';

export const HERD_MAX = 9;

// height = metres at the top of the model; radius = hit-box circle
export const SPECIES = {
  // Pets: companions that live in their owner's yard and satisfy "pet" desires.
  // The dog is a single breed (golden retriever) and the cat a single species
  // (bengal) — Mint's animated models; the duck is still a little procedural bird.
  // They give no produce and need no shed.
  dog: {
    key: 'dog', label: 'Dog', url: './models/animals/golden-retriever-dog.glb', breed: 'Golden Retriever',
    height: 0.82, radius: 0.32, walk: 0.82, run: 1.55, readyAfter: 0,
    produce: null, produces: null, noun: '', amount: 0, shed: null, callEvery: [7, 16], roam: 2.2, dropH: 2.1,
    graze: 0.35, call: 0.14, sound: null, pet: true,
  },
  cat: {
    key: 'cat', label: 'Cat', url: './models/animals/bengal-cat.glb', breed: 'Bengal',
    height: 0.58, radius: 0.27, walk: 0.72, run: 1.45, readyAfter: 0,
    produce: null, produces: null, noun: '', amount: 0, shed: null, callEvery: [8, 18], roam: 2.1, dropH: 1.9,
    graze: 0.45, call: 0.16, sound: null, pet: true,
  },
  duck: {
    key: 'duck', label: 'Duck', proc: true,
    height: 0.66, radius: 0.25, walk: 0.55, run: 1.1, readyAfter: 0,
    produce: null, produces: null, noun: '', amount: 0, shed: null, callEvery: [6, 14], roam: 2.3, dropH: 1.7,
    graze: 0.52, call: 0.18, sound: null, pet: true,
  },
  goat: {
    key: 'goat', label: 'Goat', url: './models/animals/brown-goat-kid.glb',
    height: 0.82, radius: 0.40, walk: 0.62, run: 1.3, readyAfter: 36,
    produce: 'milk', produces: 'milk', noun: 'milk', amount: 1, shed: 'shed', callEvery: [9, 21], roam: 3.0, dropH: 2.6,
    graze: 0.30, call: 0.08, sound: 'bleat',
  },
  chicken: {
    key: 'chicken', label: 'Chicken', url: './models/animals/white-leghorn-chicken.glb',
    height: 0.50, radius: 0.24, walk: 0.58, run: 1.6, readyAfter: 28,
    produce: 'egg', produces: 'eggs', noun: 'eggs', amount: 1, shed: 'coop', callEvery: [6, 14], roam: 2.2, dropH: 1.8,
    graze: 0.52, call: 0.16, sound: 'cluck',
  },
  cow: {
    key: 'cow', label: 'Cow', url: './models/animals/dairy-cow.glb',
    height: 1.28, radius: 0.62, walk: 0.5, run: 1.05, readyAfter: 46,
    produce: 'milk', produces: 'milk', noun: 'milk', amount: 2, shed: 'shed', callEvery: [11, 24], roam: 3.2, dropH: 2.6,
    graze: 0.48, call: 0.06, sound: 'moo',
  },
};
export const SPECIES_ORDER = ['dog', 'cat', 'duck', 'goat', 'chicken', 'cow'];
export const GOAT_HEIGHT = SPECIES.goat.height;
export const GOAT_RADIUS = SPECIES.goat.radius;

export async function loadCattle({ world, scene, max = HERD_MAX, stayOutOf = [], onCall = null, onSpawn = null }) {
  const loader = new GLTFLoader();
  const templates = {};
  await Promise.all(SPECIES_ORDER.map(async (kind) => {
    const cfg = SPECIES[kind];
    if (cfg.proc) return; // procedural pet models are built in spawnAt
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
            c.roughness = 1.0;
            c.metalness = 0.0;
            c.envMapIntensity = 0.45;
            matCache.set(m, c);
          }
          return c;
        });
        o.material = Array.isArray(o.material) ? tweaked : tweaked[0];
      });
      templates[kind] = { root, clips: gltf.animations, scale: cfg.height / bindH };
    } catch (err) {
      console.warn('Animal model unavailable:', kind, err);
    }
  }));

  const group = new THREE.Group();
  group.name = 'Herd';
  scene.add(group);
  const goats = [];          // every animal (all species), kept name for compatibility
  const blockerList = [];    // { x, z, r } circles shared with the avatar (and follower avoidance)

  const gy = (x, z) => world.groundHeight(x, z) - 0.015;
  const kindOf = (g) => g.cfg;

  /** Low-poly little duck (the dog and cat are Mint's animated models now). */
  function buildPetModel(kind) {
    const root = new THREE.Group();
    const body = new THREE.Group(); // bobs while walking
    root.add(body);
    const pm = (color, rough = 0.95) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0, flatShading: true });
    const add = (parent, geo, color, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
      const mesh = new THREE.Mesh(geo, pm(color));
      mesh.position.set(x, y, z); mesh.rotation.set(rx, ry, rz); mesh.scale.set(sx, sy, sz);
      mesh.castShadow = true; mesh.receiveShadow = true;
      parent.add(mesh); return mesh;
    };
    let tail = null;
    {
      const feather = '#f0e7d4', featherD = '#dccfb5', beak = '#e3913a', dark = '#2e2520';
      add(body, new THREE.SphereGeometry(0.17, 7, 5), feather, 0, 0.24, -0.02, 0, 0, 0, 0.95, 0.86, 1.55);
      add(body, new THREE.SphereGeometry(0.12, 7, 5), feather, 0, 0.35, 0.14, 0, 0, 0, 0.85, 1.1, 0.85);
      add(body, new THREE.SphereGeometry(0.088, 7, 5), feather, 0, 0.5, 0.2);
      add(body, new THREE.ConeGeometry(0.05, 0.14, 6), beak, 0, 0.475, 0.305, Math.PI / 2, 0, 0, 1, 1, 0.55);
      for (const sx of [-1, 1]) {
        add(body, new THREE.SphereGeometry(0.018, 6, 4), dark, sx * 0.048, 0.525, 0.265);
        add(body, new THREE.SphereGeometry(0.11, 7, 5), featherD, sx * 0.145, 0.26, -0.03, 0, 0, sx * 0.15, 0.38, 0.72, 1.15);
        add(body, new THREE.BoxGeometry(0.07, 0.02, 0.11), beak, sx * 0.065, 0.012, 0.055, 0, sx * 0.22, 0);
      }
      tail = new THREE.Group(); tail.position.set(0, 0.31, -0.23); body.add(tail);
      add(tail, new THREE.ConeGeometry(0.055, 0.13, 5), featherD, 0, 0.035, -0.06, -1.1, 0, 0);
    }
    return { root, body, tail };
  }

  function blockedSpot(x, z, pad = 0.6, g = null) {
    const r = Math.hypot(x, z);
    if (r < 3.45 + pad * 0.5) return true; // the idol's plinth
    if (r > 72) return true;
    if (world.river && world.river.isNear(x, z, 0.5)) return true;
    for (const o of (world.walkObstacles || world.obstacles)) {
      if (Math.hypot(x - o.x, z - o.z) < o.r + pad * (g ? Math.min(1, g.cfg.radius / 0.4) : 1)) return true;
    }
    for (const s of stayOutOf) {
      if (Math.hypot(x - s.x, z - s.z) < (s.r || 1.2) + pad) return true;
    }
    return false;
  }

  function findSpot(kind = 'goat') {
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
      const rr = 0.6 + Math.random() * g.roam;
      const x = g.home.x + Math.cos(a) * rr, z = g.home.z + Math.sin(a) * rr;
      if (Math.hypot(x - g.home.x, z - g.home.z) > g.roam + 0.4) continue;
      if (blockedSpot(x, z, 0.55, g)) continue;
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
      if (blockedSpot(x, z, 0.6, g)) continue;
      if (Math.hypot(x - g.home.x, z - g.home.z) > g.roam + 2.6) continue;
      return { x, z };
    }
    return null;
  }

  function setState(g, state) {
    g.state = state;
    const a = g.anim;
    const C = g.cfg;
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
      a.play(C.run > C.walk * 1.8 ? 'Trot' : 'Run', { fade: 0.18, loop: true, timeScale: 1.12 }) || a.play('Walk', { fade: 0.18, loop: true, timeScale: 1.3 });
      g.stateT = 1.0 + Math.random() * 0.3;
    } else if (state === 'arrive') {
      a.play('Jump', { fade: 0.05, loop: false, clampEnd: true, timeScale: 0.95, restart: true });
    }
  }

  // ---------------- ownership nameplate (canvas sprite) ----------------
  function displayName(g) {
    return g.ownerName ? `${g.ownerName}'s ${g.kindName}` : `stray ${g.kindName}`;
  }
  /** Everything the inspector / favourites card needs to know about one animal. */
  function animalInfo(g) {
    const cfg = g.cfg;
    let status;
    if (g.sleeping) status = 'Asleep in its shelter';
    else if (g.state === 'arrive') status = 'Just arriving';
    else if (cfg.pet) status = 'A content little companion';
    else if (g.ready) status = `${cfg.noun} ready to collect`;
    else if (cfg.shed && !g.hasShed) status = 'No shelter built yet';
    else status = 'Content';
    return {
      isAnimal: true, id: g.name, name: displayName(g),
      role: `${cfg.label}${cfg.pet ? ' · pet' : ' · farm animal'}${cfg.breed ? ` · ${cfg.breed}` : ''}`,
      favourite: !!g.favourite, ownerId: g.ownerId || null, ownerName: g.ownerName || null,
      kind: g.kind, kindName: g.kindName, breed: cfg.breed || '',
      status, sleeping: !!g.sleeping, ready: !!g.ready, pet: !!cfg.pet, produces: cfg.noun || '',
    };
  }
  function makeTag(g) {
    if (g.tag) return;
    const cv = document.createElement('canvas');
    cv.width = 256; cv.height = 80;
    g.tagCanvas = cv;
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: true, opacity: 0.95 }));
    spr.scale.set(1.5, 0.47, 1);
    spr.position.set(0, g.cfg.height + 0.42, 0);
    spr.renderOrder = 5;
    g.root.add(spr);
    g.tag = spr;
    g.tagKey = '';
    // favourite star floating above the nameplate (scale-compensated for the model's own scale)
    if (g.favourite !== undefined) {
      const rs = g.root.scale.x || 1;
      const star = makeStarSprite(0.3 / rs);
      star.userData.baseY = (g.cfg.height + 0.42) + 0.34 / rs;
      star.position.set(0, star.userData.baseY, 0);
      g.root.add(star);
      g.favStar = star;
    }
  }
  function drawTag(g, time = 0) {
    if (!g.tag) return;
    if (g.favStar) {
      g.favStar.visible = !!g.favourite && !g.sleeping;
      if (g.favStar.visible) animateFavouriteStar(g.favStar, time, g.phase || 0);
    }
    // owned: "Garrick's goat [· milk ready]"; unclaimed: a plain "stray goat" pill
    const owned = !!g.ownerName;
    const txt = owned
      ? `${g.ownerName}'s ${g.kindName}${g.sleeping ? ' · sleeping' : g.ready ? ` · ${g.cfg.noun} ready` : ''}`
      : `stray ${g.kindName}`;
    if (txt === g.tagKey) return;
    g.tagKey = txt;
    g.tag.visible = !g.sleeping;
    g.tag.userData.text = txt;
    g.tag.userData.ownerId = g.ownerId || null;
    g.tag.userData.stray = !owned;
    const c = g.tagCanvas.getContext('2d');
    c.clearRect(0, 0, 256, 80);
    c.font = '600 26px "Cormorant Garamond", Georgia, serif';
    const w = Math.min(248, c.measureText(txt).width + 34);
    const x0 = (256 - w) / 2;
    c.fillStyle = owned ? 'rgba(38, 26, 14, 0.72)' : 'rgba(38, 26, 14, 0.56)';
    c.strokeStyle = owned && g.ready ? 'rgba(255, 214, 140, 0.85)' : 'rgba(255, 240, 214, 0.38)';
    c.lineWidth = 2;
    const rr = 17;
    c.beginPath();
    c.moveTo(x0 + rr, 16); c.lineTo(x0 + w - rr, 16); c.quadraticCurveTo(x0 + w, 16, x0 + w, 16 + rr);
    c.lineTo(x0 + w, 64 - rr); c.quadraticCurveTo(x0 + w, 64, x0 + w - rr, 64);
    c.lineTo(x0 + rr, 64); c.quadraticCurveTo(x0, 64, x0, 64 - rr);
    c.lineTo(x0, 16 + rr); c.quadraticCurveTo(x0, 16, x0 + rr, 16); c.closePath();
    c.fill(); c.stroke();
    c.fillStyle = owned && g.ready ? '#ffe9bf' : '#f6ead6';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(txt, 128, 41, 232);
    g.tag.material.map.needsUpdate = true;
  }

  // ---------------- spawning ----------------
  function spawnAt(kind, spot, opts = {}) {
    const cfg = SPECIES[kind] || SPECIES.goat;
    const tpl = templates[cfg.key];
    let root, petModel = null;
    if (cfg.proc) {
      petModel = buildPetModel(cfg.key);
      root = petModel.root;
      root.scale.setScalar(1.12); // a touch bigger so they stand clear of the meadow grass
    } else {
      if (!tpl) return null;
      root = skeletonClone(tpl.root);
      root.scale.setScalar(tpl.scale);
    }
    root.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.receiveShadow = false;
      o.frustumCulled = false;
    });
    const yaw = Math.random() * TAU;
    root.position.set(spot.x, gy(spot.x, spot.z) + cfg.dropH, spot.z);
    root.rotation.y = yaw;
    group.add(root);
    const blocker = { x: spot.x, z: spot.z, r: cfg.radius };
    blockerList.push(blocker);
    const g = {
      root, pos: root.position, blocker, name: `${cfg.label}_${goats.length}`,
      kind: cfg.key, kindName: cfg.label.toLowerCase(), cfg, r: cfg.radius,
      ownerId: null, ownerName: null, hasShed: false, sleeping: false,
      anim: new Anim(new THREE.AnimationMixer(root), tpl ? tpl.clips : []),
      home: { x: spot.x, z: spot.z }, roam: cfg.roam,
      yaw, targetYaw: yaw,
      state: 'arrive', stateT: 0, target: null,
      speed: 0, spawnT: 0, landed: false,
      ready: cfg.produces ? true : false, readyT: 0, callIn: 4 + Math.random() * 8,
      phase: Math.random() * 10, startle: 0, tag: null,
      favourite: false, favStar: null,
      proc: !!cfg.proc, petBody: petModel ? petModel.body : null, petTail: petModel ? petModel.tail : null,
    };
    g.isAnimal = true;
    g.getInfo = () => animalInfo(g);
    g.setFavourite = (v) => { g.favourite = !!v; return g.favourite; };
    g.toggleFavourite = () => { g.favourite = !g.favourite; return g.favourite; };
    goats.push(g);
    makeTag(g);      // every animal carries a label: "stray goat" until someone claims it
    drawTag(g);
    setState(g, 'arrive');
    return g;
  }

  /** Legacy helper: drop `count` goats into the right-hand meadow. */
  function spawn(count = 2, kind = 'goat') {
    const added = [];
    for (let i = 0; i < count; i++) {
      if (goats.length >= max) removeCow(goats[0]);
      const g = spawnAt(kind, findSpot(kind));
      if (g) added.push(g);
    }
    return added;
  }

  /** Spawn one animal of any species at a chosen spot (falling gently from above). */
  function spawnAnimal(kind, x, z) {
    const k = SPECIES[kind] ? kind : 'goat';
    if (goats.length >= max) removeCow(goats[0]);
    return spawnAt(k, { x, z });
  }

  function removeCow(g) {
    const i = goats.indexOf(g);
    if (i >= 0) goats.splice(i, 1);
    const bi = blockerList.indexOf(g.blocker);
    if (bi >= 0) blockerList.splice(bi, 1);
    group.remove(g.root);
  }

  /** The owner's animal: nameplate, home (shed or the owner's yard) and roam range. */
  function setOwner(g, ownerId, ownerName, home = null) {
    g.ownerId = ownerId;
    g.ownerName = ownerName;
    if (home) { g.home = { x: home.x, z: home.z }; if (home.roam) g.roam = home.roam; }
    makeTag(g);
    g.tagKey = '';
    drawTag(g);
  }

  /** Attach every animal of one species-kind to its owner's new shed (or back to the yard). */
  function refreshShelter(ownerId, shedKind, home) {
    for (const g of goats) {
      if (g.ownerId !== ownerId || g.cfg.shed !== shedKind) continue;
      if (home) { g.hasShed = true; g.home = { x: home.x, z: home.z }; g.roam = home.roam || g.cfg.roam * 0.7; }
      else { g.hasShed = false; }
      g.tagKey = '';
    }
  }

  /** Nearest animal that still has produce to give (and has landed). */
  function nearestReady(x, z, maxDist = 40) {
    let best = null, bd = maxDist;
    for (const g of goats) {
      if (!g.ready || g.state === 'arrive' || g.sleeping) continue;
      const d = Math.hypot(g.pos.x - x, g.pos.z - z);
      if (d < bd) { bd = d; best = g; }
    }
    return best;
  }

  /** Nearest animal of one species with produce ready (for its owner to collect). */
  function nearestReadyFor(ownerId, x, z, maxDist = 80) {
    let best = null, bd = maxDist;
    for (const g of goats) {
      if (g.ownerId !== ownerId || !g.ready || g.state === 'arrive') continue;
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
      if (g.state === 'arrive' || g.sleeping || g.pos.y > gy(g.pos.x, g.pos.z) + 0.25) continue;
      const d = Math.hypot(g.pos.x - x, g.pos.z - z);
      if (d < bd) { bd = d; best = g; }
    }
    return best;
  }

  /** The pilgrim strokes an animal: it calls softly and settles, and gives a little sooner. */
  function pet(g) {
    if (!g || g.state === 'arrive' || g.sleeping) return false;
    g.startle = 0.6;
    setState(g, 'call');
    if (!g.ready) g.readyT = Math.max(0, g.readyT - 5);
    return true;
  }

  /** Its produce was taken (milked / eggs collected / shared for a meal): needs time to give again. */
  function tend(g) {
    if (!g || !g.cfg.produces) return;
    g.ready = false;
    g.readyT = g.cfg.readyAfter;
    g.tagKey = '';
    if (onCall && g.cfg.sound) onCall(g, 'tend');
  }

  /** Restore a saved herd: clear the meadow and set each animal down where it was. */
  function restore(list = []) {
    for (const g of goats.slice()) removeCow(g);
    if (!Array.isArray(list)) return;
    for (const s of list.slice(0, max)) {
      const kind = SPECIES[s.kind] ? s.kind : 'goat';
      const x = Number.isFinite(s.x) ? clamp(s.x, -72, 72) : 4;
      const z = Number.isFinite(s.z) ? clamp(s.z, -72, 72) : 5;
      if (Math.hypot(x, z) < 3.4) continue;
      const g = spawnAt(kind, { x, z });
      if (!g) continue;
      g.pos.set(x, gy(x, z), z);
      g.home = { x: Number.isFinite(s.hx) ? s.hx : x, z: Number.isFinite(s.hz) ? s.hz : z };
      g.roam = Number.isFinite(s.roam) ? s.roam : g.cfg.roam;
      g.ready = g.cfg.produces ? s.ready !== false : false;
      g.readyT = Math.max(0, Number(s.readyT) || 0);
      g.hasShed = !!s.hasShed;
      g.state = 'idle'; g.stateT = 1 + Math.random() * 2; g.landed = true;
      setState(g, 'idle');
      g.blocker.x = x; g.blocker.z = z;
      if (s.ownerId && s.ownerName) setOwner(g, s.ownerId, s.ownerName, null);
      g.favourite = !!s.favourite;
    }
  }

  /**
   * advance(dt, time, avoid, env): `avoid` is a list of circles { x, z, r } the herd
   * should keep out of (the pilgrim, the follower, logs…). env = { night, rain, storm }.
   */
  function update(dt, time, avoid = [], env = {}) {
    const night = env.night || 0, rain = env.rain || 0, storm = env.storm || 0;
    const sleepTime = night > 0.55 || rain > 0.62 || storm > 0.28;
    const wakeTime = night < 0.3 && rain < 0.35 && storm < 0.15;
    for (const g of goats) {
      const C0 = g.cfg;
      // ---- produce timer ticks even while asleep (farm animals only) ----
      if (C0.produces && !g.ready) {
        g.readyT -= dt;
        if (g.readyT <= 0) { g.ready = true; g.callIn = Math.min(g.callIn, 1.2 + Math.random() * 2.5); g.tagKey = ''; }
      }

      // ---- sleeping in the shed / coop at night or in bad weather ----
      if (g.sleeping) {
        g.blocker.x = g.home.x; g.blocker.z = g.home.z;
        if (wakeTime) {
          g.sleeping = false;
          g.root.visible = true;
          g.pos.set(g.home.x + Math.sin(g.phase) * 0.6, gy(g.home.x, g.home.z), g.home.z + Math.cos(g.phase) * 0.6);
          g.blocker.x = g.pos.x; g.blocker.z = g.pos.z;
          setState(g, 'idle');
        }
        drawTag(g, time);
        continue;
      }
      if (g.hasShed && sleepTime && g.state !== 'arrive') {
        g.sleeping = true;
        g.root.visible = false;
        g.blocker.x = g.home.x; g.blocker.z = g.home.z;
        drawTag(g, time);
        continue;
      }

      // ---- arrival: drop from the sky, land, call ----
      if (g.state === 'arrive') {
        g.spawnT = Math.min(1, g.spawnT + dt / 0.6);
        const k = g.spawnT;
        g.pos.y = gy(g.pos.x, g.pos.z) + (1 - k * k) * g.cfg.dropH;
        if (k >= 1) {
          g.landed = true;
          g.pos.y = gy(g.pos.x, g.pos.z);
          setState(g, 'call');
          if (onSpawn) onSpawn(g);
        }
        g.anim.update(dt);
        if (g.proc) animatePet(g, time, true);
        g.blocker.x = g.pos.x; g.blocker.z = g.pos.z;
        drawTag(g, time);
        continue;
      }

      const C = g.cfg;
      g.phase += dt;
      g.startle = Math.max(0, g.startle - dt);

      // ---- state machine ----
      g.stateT -= dt;
      let moving = false, wantSpeed = 0;
      if (g.state === 'idle') {
        g.speed = 0;
        if (g.stateT <= 0) {
          const r = Math.random();
          if (r < C.graze) { setState(g, 'graze'); }
          else if (r < C.graze + C.call) { setState(g, 'call'); if (onCall) onCall(g, 'call'); }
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
        wantSpeed = g.state === 'flee' ? C.run : C.walk;
        const tx = g.target ? g.target.x : g.pos.x, tz = g.target ? g.target.z : g.pos.z;
        const dx = tx - g.pos.x, dz = tz - g.pos.z;
        const d = Math.hypot(dx, dz);
        if (!g.target || d < 0.24 || g.stateT <= 0) {
          setState(g, 'idle');
          g.speed = 0; moving = false;
        } else {
          g.targetYaw = Math.atan2(dx, dz); // models face +Z
        }
      }

      // ---- startled by someone stepping too close ----
      if (g.state !== 'flee') {
        for (const b of avoid) {
          const br = b.r || 0.4;
          if (b.person && Math.hypot(g.pos.x - b.x, g.pos.z - b.z) < br + g.r + 0.35) {
            if (g.startle <= 0) {
              g.startle = 1.6;
              const ft = fleeTarget(g, b.x, b.z);
              if (ft) { g.target = ft; setState(g, 'flee'); if (Math.random() < 0.6 && onCall) onCall(g, 'flee'); }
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
        const PLINTH = 3.45 + g.r;
        if (rr < PLINTH) { nx *= PLINTH / rr; nz *= PLINTH / rr; }
        // rocks, trees, huts, sheds, the shop
        for (const o of (world.walkObstacles || world.obstacles)) {
          const ox = nx - o.x, oz = nz - o.z;
          const r = o.r + g.r + 0.08;
          const od = Math.hypot(ox, oz);
          if (od < r && od > 1e-4) { nx = o.x + (ox / od) * r; nz = o.z + (oz / od) * r; }
        }
        // other animals
        for (const other of goats) {
          if (other === g || other.state === 'arrive' || other.sleeping) continue;
          const ox = nx - other.pos.x, oz = nz - other.pos.z;
          const r = g.r + other.r + 0.06;
          const od = Math.hypot(ox, oz);
          if (od < r && od > 1e-4) { nx = other.pos.x + (ox / od) * r; nz = other.pos.z + (oz / od) * r; }
        }
        // people and logs on the grass
        for (const b of avoid) {
          const ox = nx - b.x, oz = nz - b.z;
          const r = (b.r || 0.4) + g.r + 0.1;
          const od = Math.hypot(ox, oz);
          if (od < r && od > 1e-4) { nx = b.x + (ox / od) * r; nz = b.z + (oz / od) * r; }
        }
        // stay inside the valley
        rr = Math.hypot(nx, nz) || 0.001;
        if (rr > 72) { nx *= 72 / rr; nz *= 72 / rr; }
        g.pos.x = nx; g.pos.z = nz;
      }

      // ---- random calls while ambling about ----
      g.callIn -= dt;
      if (g.callIn <= 0) {
        g.callIn = C.callEvery[0] + Math.random() * (C.callEvery[1] - C.callEvery[0]);
        if ((g.state === 'idle' || g.state === 'graze' || g.state === 'walk') && Math.random() < 0.75) {
          setState(g, 'call');
          if (onCall) onCall(g, 'call');
        }
      }

      // ---- pose ----
      g.yaw = dampAngle(g.yaw, g.targetYaw, moving ? 5.5 : 2.2, dt);
      g.root.rotation.y = g.yaw;
      g.pos.y = gy(g.pos.x, g.pos.z);
      g.anim.update(dt);
      if (g.proc) animatePet(g, time, false);
      g.blocker.x = g.pos.x; g.blocker.z = g.pos.z;
      drawTag(g, time);
    }
  }

  /** Little procedural motions for the pet models: walk bob, tail wag, a happy hop when calling. */
  function animatePet(g, time, arriving) {
    if (!g.petBody) return;
    const moving = arriving || g.state === 'walk' || g.state === 'flee';
    const rate = g.state === 'flee' || arriving ? 13 : 8;
    const bob = moving ? 0.04 : 0.007;
    g.petBody.position.y = Math.abs(Math.sin(time * rate + g.phase)) * bob;
    if (g.petTail) g.petTail.rotation.y = Math.sin(time * (g.state === 'call' ? 9 : 5.5) + g.phase) * (g.state === 'call' ? 0.6 : 0.32);
    g.petBody.rotation.x = g.state === 'call' ? Math.sin(time * 7 + g.phase) * 0.035 : 0;
  }

  function snapshot() {
    return goats.map((g) => ({
      kind: g.kind, x: +g.pos.x.toFixed(2), z: +g.pos.z.toFixed(2),
      ready: !!g.ready, readyT: Math.max(0, g.readyT),
      ownerId: g.ownerId, ownerName: g.ownerName,
      hx: +g.home.x.toFixed(2), hz: +g.home.z.toFixed(2), roam: g.roam, hasShed: !!g.hasShed,
      favourite: !!g.favourite,
    }));
  }

  function setFavourite(g, v) { if (!g) return false; g.favourite = !!v; return g.favourite; }

  return {
    group, goats, blockerList, species: SPECIES, spawn, spawnAnimal, restore, snapshot, update,
    nearestReady, nearestReadyFor, nearestAny, pet, anyCow, tend, removeCow, setOwner, refreshShelter,
    setFavourite, displayName, animalInfo,
    get count() { return goats.length; },
  };
}
