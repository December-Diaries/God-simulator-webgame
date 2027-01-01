// The animals: all Mint's animated models — goat kid, white leghorn chicken, dairy
// cow, golden retriever (the one dog breed), bengal cat (the one cat species) and the
// farm duck.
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
import { clamp, damp, dampAngle, TAU } from './util.js';
import { makeStarSprite, animateFavouriteStar } from './star.js';

export const HERD_MAX = 9;

// height = metres at the top of the model; radius = hit-box circle
export const SPECIES = {
  // Pets: companions that follow their owner around and satisfy "pet" desires.
  // The dog is a single breed (golden retriever), the cat a single species (bengal)
  // and the duck is Mint's animated farm duck. They give no produce, need a home
  // (dog & cat a shed, duck a coop) — without one they leave after 1–2 days — and,
  // uniquely among the animals, can be lifted by the god's hand.
  dog: {
    key: 'dog', label: 'Dog', url: './models/animals/golden-retriever-dog.glb', breed: 'Golden Retriever',
    height: 0.82, radius: 0.40, walk: 0.82, run: 1.55, readyAfter: 0,
    produce: null, produces: null, noun: '', amount: 0, shed: 'shed', callEvery: [7, 16], roam: 2.2, dropH: 2.1, range: 7.2,
    graze: 0.35, call: 0.14, sound: null, pet: true,
  },
  cat: {
    key: 'cat', label: 'Cat', url: './models/animals/bengal-cat.glb', breed: 'Bengal',
    height: 0.58, radius: 0.34, walk: 0.72, run: 1.45, readyAfter: 0,
    produce: null, produces: null, noun: '', amount: 0, shed: 'shed', callEvery: [8, 18], roam: 2.1, dropH: 1.9, range: 6.2,
    graze: 0.45, call: 0.16, sound: null, pet: true,
  },
  duck: {
    key: 'duck', label: 'Duck', url: './models/animals/farm-duck.glb', breed: 'Farm Duck',
    height: 0.64, radius: 0.31, walk: 0.55, run: 1.1, readyAfter: 0,
    produce: null, produces: null, noun: '', amount: 0, shed: 'coop', callEvery: [6, 14], roam: 2.3, dropH: 1.7, range: 5.4,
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

export async function loadCattle({ world, scene, max = HERD_MAX, stayOutOf = [], onCall = null, onSpawn = null, ownerOf = null, peopleOf = null, onLeave = null, firepit = null }) {
  const loader = new GLTFLoader();
  const templates = {};
  await Promise.all(SPECIES_ORDER.map(async (kind) => {
    const cfg = SPECIES[kind];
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
  const leavingOut = new Set(); // pets slipping away this frame (no home built in time)
  const blockerList = [];    // { x, z, r } circles shared with the avatar (and follower avoidance)
  const FIRE = firepit ? { x: firepit.x, z: firepit.z } : null; // village campfire — pets without a home gather here at night

  const gy = (x, z) => world.groundHeight(x, z) - 0.015;
  const kindOf = (g) => g.cfg;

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

  /** Who owns this pet? Resolved live through main's accessor (Mira or a villager). */
  function ownerOfPet(g) {
    if (!g.ownerId || !ownerOf) return null;
    try { return ownerOf(g.ownerId) || null; } catch (e) { return null; }
  }

  /** A pet going inside its shelter loses its solid hit box; it gets it back on waking. */
  function hideAnimal(g) {
    g.root.visible = false;
    const i = blockerList.indexOf(g.blocker);
    if (i >= 0) blockerList.splice(i, 1);
  }
  function showAnimal(g) {
    g.root.visible = true;
    if (blockerList.indexOf(g.blocker) < 0) blockerList.push(g.blocker);
  }
  /** A futilely homeless pet finally gives up and runs off into the wilds. */
  function startLeaving(g) {
    const ang = Math.random() * TAU, r = 24 + Math.random() * 8;
    g.leaveTarget = { x: clamp(g.pos.x + Math.cos(ang) * r, -70, 70), z: clamp(g.pos.z + Math.sin(ang) * r, -70, 70) };
    g.leaving = 9; g.visit = null; g.atFire = false; g.target = g.leaveTarget; g.stateT = 9;
    setState(g, 'flee');
  }

  function pickTarget(g) {
    let ax = g.home.x, az = g.home.z;
    const atFire = g.cfg.pet && g.atFire && FIRE;
    if (atFire) { ax = FIRE.x; az = FIRE.z; } // homeless pets potter around the campfire
    else if (g.cfg.pet && g.ownerId && (!g.visit)) {
      const own = ownerOfPet(g);
      if (own && own.pos) { ax = own.pos.x; az = own.pos.z; } // pets potter around their owner
    }
    const owned = g.cfg.pet && g.ownerId;
    const range = atFire ? 2.6 : (owned ? petRange(g) : g.roam);
    for (let k = 0; k < 18; k++) {
      const a = Math.random() * TAU;
      const rr = (owned && !atFire) ? (1.0 + Math.random() * Math.max(0.5, range - 1.0)) : (0.9 + Math.random() * Math.max(0.4, range - 0.9));
      const x = ax + Math.cos(a) * rr, z = az + Math.sin(a) * rr;
      if (Math.hypot(x - ax, z - az) > range + 0.4) continue;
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
  // "Doing" is always a verb phrase — what the creature is actually up to right now.
  const PET_DOING = {
    dog: { idle: 'padding about', walk: 'trotting around', graze: 'sniffing the grass', call: 'wagging their tail', flee: 'scampering off' },
    cat: { idle: 'lounging about', walk: 'prowling around', graze: 'stalking butterflies', call: 'purring softly', flee: 'darting away' },
    duck: { idle: 'bobbing about', walk: 'waddling around', graze: 'dabbling in the grass', call: 'quacking happily', flee: 'flapping about' },
  };
  const FARM_DOING = {
    idle: 'resting in the grass', walk: 'wandering the meadow', graze: 'grazing', call: 'calling out', flee: 'bounding away',
  };
  function animalDoing(g) {
    const cfg = g.cfg;
    if (g.held) return 'suspended in the god\'s hand';
    if (g.sleeping) return cfg.shed === 'coop' ? 'sleeping in the coop' : 'sleeping in the shelter';
    if (g.state === 'arrive') return 'dropping in from the sky';
    if (g.reactT > 0) return 'turning to greet you';
    if (cfg.pet && g.petRest && g.hasShed && !g.sleeping) return 'heading into the ' + (cfg.shed === 'coop' ? 'coop' : 'shelter');
    if (cfg.pet && g.atFire) return g.state === 'walk' ? 'heading for the campfire' : 'warming by the campfire';
    const map = cfg.pet ? PET_DOING[g.kind] : FARM_DOING;
    const verb = map && map[g.state];
    if (verb) return verb;
    return cfg.pet ? 'pottering about' : 'grazing';
  }
  function animalNote(g) {
    const cfg = g.cfg;
    if (g.sleeping || g.state === 'arrive' || g.held) return '';
    if (cfg.pet) return g.ownerName ? 'a beloved companion' : 'looking for someone to take them in';
    if (g.ready) return `${cfg.noun} ready to collect`;
    if (cfg.shed && !g.hasShed) return 'no shelter built yet';
    return '';
  }
  // How far a pet is happy to stray from its owner (its comfortable radius).
  function petRange(g) {
    return Math.max(2.4, g.cfg.range || 6.5);
  }
  function ownerResting(g) {
    const own = g.cfg.pet ? ownerOfPet(g) : null;
    const S = own && own.debug;
    return !!(S && S.act && (S.act.type === 'sleep' || S.act.type === 'shelter'));
  }

  /** Everything the inspector / favourites card needs to know about one animal. */
  function animalInfo(g) {
    const cfg = g.cfg;
    const doing = animalDoing(g);
    return {
      isAnimal: true, id: g.name, name: displayName(g),
      role: `${cfg.label}${cfg.pet ? ' · pet' : ' · farm animal'}${cfg.breed ? ` · ${cfg.breed}` : ''}`,
      favourite: !!g.favourite, ownerId: g.ownerId || null, ownerName: g.ownerName || null,
      kind: g.kind, kindName: g.kindName, breed: cfg.breed || '',
      doing, status: doing, note: animalNote(g),
      sleeping: !!g.sleeping, ready: !!g.ready, pet: !!cfg.pet, produces: cfg.noun || '',
      held: !!g.held, falling: !!g.falling,
      petRange: cfg.pet ? +petRange(g).toFixed(1) : 0,
      affection: Math.round(g.affection ?? 60), hasHome: !!g.hasShed, atFire: !!g.atFire,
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
    if (!tpl) return null;
    const root = skeletonClone(tpl.root);
    root.scale.setScalar(tpl.scale);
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
      anim: new Anim(new THREE.AnimationMixer(root), tpl.clips),
      home: { x: spot.x, z: spot.z }, roam: cfg.roam,
      yaw, targetYaw: yaw,
      state: 'arrive', stateT: 0, target: null,
      speed: 0, spawnT: 0, landed: false,
      ready: cfg.produces ? true : false, readyT: 0, callIn: 4 + Math.random() * 8,
      phase: Math.random() * 10, startle: 0, tag: null,
      favourite: false, favStar: null,
      held: false, falling: false, vy: 0, holdX: 0, holdZ: 0, lift: 2.0,
      // pet life: potter around the owner, check in now and then, visit friends, or
      // leave if no home is built.
      socialIn: 16 + Math.random() * 28, visit: null, lostT: 0,
      checkIn: 0, checkInIn: 10 + Math.random() * 18,
      leaving: 0, leaveTarget: null, homelessT: 0, leaveAfter: 480 + Math.random() * 480,
      // night routine: walk to the coop/shelter and go in (hit box removed), or — with no
      // home — warm up around the campfire and lose a little affection for the owner
      shelter: null, affection: 60, petRest: false, wasRest: false, atFire: false, bedT: 0, reactT: 0,
    };
    g.isAnimal = true;
    g.getInfo = () => animalInfo(g);
    g.setFavourite = (v) => { g.favourite = !!v; return g.favourite; };
    g.toggleFavourite = () => { g.favourite = !g.favourite; return g.favourite; };
    if (cfg.pet) {
      // ---- the god's hand: pets (dog, cat, duck) can be lifted and carried like villagers ----
      g.canGrab = () => !!(cfg.pet && !g.held && !g.falling && !g.sleeping && !g.leaving);
      g.grabCenter = (out = new THREE.Vector3()) => out.set(g.pos.x, g.pos.y + cfg.height * 0.55, g.pos.z);
      g.grab = () => {
        if (g.held || g.falling) return true;
        g.held = true; g.falling = false; g.vy = 0; g.lift = 2.0;
        g.holdX = g.pos.x; g.holdZ = g.pos.z;
        g.speed = 0;
        if (g.anim) {
          g.anim.play('Jump', { fade: 0.15, loop: false, clampEnd: true, restart: true });
          if (!g.anim.current || g.anim.currentName !== 'Jump') g.anim.play('Idle', { fade: 0.15, loop: true, restart: true });
        }
        return true;
      };
      g.holdTo = (x, z) => { if (g.held) { g.holdX = x; g.holdZ = z; } };
      g.release = () => { if (!g.held) return; g.held = false; g.falling = true; g.vy = 0; };
    }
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
      if (g.cfg.pet) {
        // a pet's anchor is its owner; the shed/coop is simply its warm bed (and saves it
        // from wandering off). `shelter` is the spot in front of it the pet walks to at night.
        g.hasShed = !!home;
        g.shelter = home ? { x: home.x, z: home.z } : null;
        if (home) g.homelessT = 0;
        if (!home) {
          g.sleeping = false; g.sleepingWithOwner = false;
          if (!g.root.visible || blockerList.indexOf(g.blocker) < 0) showAnimal(g);
        }
      } else if (home) {
        g.hasShed = true; g.home = { x: home.x, z: home.z }; g.roam = home.roam || g.cfg.roam * 0.7;
      } else {
        g.hasShed = false;
      }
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

  /** The pilgrim strokes an animal: it stops, turns to them, calls softly and gives a little sooner. */
  function pet(g, fromX, fromZ) {
    if (!g || g.state === 'arrive' || g.sleeping || g.held) return false;
    g.startle = 0.6;
    // pause the pet routine for a moment so it actually stops and answers the greeting
    g.reactT = 2.2;
    if (g.cfg.pet) {
      g.chasingOwner = false;
      if (Number.isFinite(fromX) && Number.isFinite(fromZ)) g.targetYaw = Math.atan2(fromX - g.pos.x, fromZ - g.pos.z);
    }
    setState(g, 'call');
    g.stateT = 2.1;
    if (!g.ready) g.readyT = Math.max(0, g.readyT - 5);
    return true;
  }

  /**
   * A wild animal strikes this creature: it loses one hit of condition; if it has
   * none left it is mauled (removed, with its details returned); otherwise it bolts
   * away from the attacker for a few seconds. Returns { hit, killed, info }.
   */
  function hurtByWild(g, fromX, fromZ) {
    if (!g || g.sleeping || g.held || g.falling || g.state === 'arrive' || g.leaving) return { hit: false };
    const baseHp = g.cfg.key === 'cow' ? 3 : (g.cfg.key === 'chicken' || g.cfg.key === 'duck') ? 1 : 2;
    g.hp = (g.hp === undefined ? baseHp : g.hp) - 1;
    g.startle = 1.5;
    if (g.hp <= 0) {
      const info = { name: displayName(g), kindName: g.kindName, ownerId: g.ownerId, ownerName: g.ownerName || null, kind: g.kind, pet: !!g.cfg.pet };
      removeCow(g);
      return { hit: true, killed: true, info };
    }
    g.fleeT = 6.0;
    g.fleeFrom = { x: Number.isFinite(fromX) ? fromX : g.home.x, z: Number.isFinite(fromZ) ? fromZ : g.home.z };
    setState(g, 'flee');
    g.stateT = 1.1;
    return { hit: true, killed: false, info: { name: displayName(g), kindName: g.kindName, ownerName: g.ownerName || null, kind: g.kind, pet: !!g.cfg.pet } };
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
      g.affection = Number.isFinite(Number(s.affection)) ? clamp(Number(s.affection), 0, 100) : 60;
      g.shelter = s.shelter && Number.isFinite(Number(s.shelter.x)) && Number.isFinite(Number(s.shelter.z)) ? { x: Number(s.shelter.x), z: Number(s.shelter.z) } : null;
      g.homelessT = Math.max(0, Number(s.homelessT) || 0);
      g.leaveAfter = Number.isFinite(Number(s.leaveAfter)) ? Math.max(120, Number(s.leaveAfter)) : 480 + Math.random() * 480;
      g.state = 'idle'; g.stateT = 1 + Math.random() * 2; g.landed = true;
      setState(g, 'idle');
      g.blocker.x = x; g.blocker.z = z;
      if (s.ownerId && s.ownerName) setOwner(g, s.ownerId, s.ownerName, null);
      g.favourite = !!s.favourite;
    }
  }

  /** Other pets and people a pet could wander over to say hello to. */
  function petFriends(g, anchor, owner) {
    const out = [];
    for (const o of goats) {
      if (o === g || o.sleeping || o.held || o.falling || o.leaving || o.state === 'arrive') continue;
      const d = Math.hypot(o.pos.x - g.pos.x, o.pos.z - g.pos.z);
      if (d < 17 && d > 1.8) out.push(o);
    }
    if (peopleOf) {
      let people = [];
      try { people = peopleOf() || []; } catch (e) { people = []; }
      for (const p of people) {
        if (!p || p === owner || !p.pos || !p.group || p.group.visible === false) continue;
        const S = p.debug;
        if (S && (S.held || S.falling || S.banned || (S.act && (S.act.type === 'sleep' || S.act.type === 'shelter')))) continue;
        const d = Math.hypot(p.pos.x - g.pos.x, p.pos.z - g.pos.z);
        if (d < 13 && d > 1.8 && Math.hypot(p.pos.x - anchor.x, p.pos.z - anchor.z) < 24) out.push(p);
      }
    }
    return out;
  }

  /**
   * Pet life, ticked every frame while awake:
   *  - owned pets pad around their owner and hurry back when the owner walks off;
   *  - now and then they wander over to another pet or a person to hang out for a
   *    few seconds, then return to their owner;
   *  - a pet whose owner never builds its shed/coop for 1–2 days slips away for good.
   */
  function petTick(g, dt, time) {
    // ---- leaving the valley (no home was built for them) ----
    g.chasingOwner = false;
    if (g.leaving > 0) {
      g.leaving -= dt;
      g.target = g.leaveTarget;
      g.stateT = 9;
      if (g.state !== 'walk' && g.state !== 'flee') setState(g, 'flee');
      if (g.leaving <= 0 || Math.hypot(g.pos.x - g.leaveTarget.x, g.pos.z - g.leaveTarget.z) < 0.8) leavingOut.add(g);
      return;
    }
    // hurt by a wild animal: let the main loop's flee branch run instead of following
    if (g.fleeT > 0) { g.chasingOwner = false; return; }
    const owner = ownerOfPet(g);
    const ownerDead = !!(owner && owner.debug && owner.debug.dead);
    const anchor = owner && owner.pos ? owner.pos : g.home;
    // a pet whose owner has died keeps watch by their grave (owner.pos is the grave spot),
    // checking in far more often and never giving up the valley for lack of a shed
    const checkInGap = () => (ownerDead ? 7 + Math.random() * 8 : 24 + Math.random() * 30);

    // ---- just greeted by the pilgrim: stand, face them and call for a moment ----
    if (g.reactT > 0) {
      g.reactT = Math.max(0, g.reactT - dt);
      g.chasingOwner = false;
      return;
    }

    // ---- bedtime / bad weather: walk into their own shelter, or gather at the campfire ----
    if (g.petRest) {
      g.visit = null; g.checkIn = 0;
      if (g.hasShed) {
        // walk over to the coop/shelter first, then slip inside (hit box removed while in)
        const sh = g.shelter || g.home;
        const dx = sh.x - g.pos.x, dz = sh.z - g.pos.z;
        const d = Math.hypot(dx, dz);
        g.bedT = (g.bedT || 0) + dt;
        if (d < 1.05 || g.bedT > 14) {
          g.sleeping = true; g.atFire = false; g.bedT = 0; g.speed = 0;
          g.pos.x = sh.x; g.pos.z = sh.z; g.pos.y = gy(sh.x, sh.z);
          g.blocker.x = sh.x; g.blocker.z = sh.z;
          hideAnimal(g); // no invisible hit box left standing where it vanished
          return;
        }
        g.chasingOwner = true; // hurry (reuses the faster pet walk speed)
        g.target = { x: sh.x, z: sh.z };
        if (g.state !== 'walk' && g.state !== 'flee') setState(g, 'walk');
        g.stateT = 3; g.targetYaw = Math.atan2(dx, dz);
        return;
      }
      g.bedT = 0;
      if (FIRE) {
        // no home: don't vanish — go and potter about the village campfire instead
        g.atFire = true;
        const dx = g.pos.x - FIRE.x, dz = g.pos.z - FIRE.z;
        const d = Math.hypot(dx, dz) || 1e-3;
        if (d > 3.0) {
          const a = Math.atan2(dz, dx) + Math.sin(g.phase * 1.7) * 0.25;
          const rr = 1.9 + (Math.sin(g.phase * 2.3) + 1) * 0.3;
          const tx = FIRE.x + Math.cos(a) * rr, tz = FIRE.z + Math.sin(a) * rr;
          if (!blockedSpot(tx, tz, 0.2, g)) {
            g.chasingOwner = true;
            g.target = { x: tx, z: tz };
            if (g.state !== 'walk' && g.state !== 'flee') setState(g, 'walk');
            g.stateT = 2.5; g.targetYaw = Math.atan2(tx - g.pos.x, tz - g.pos.z);
          }
        }
        return;
      }
      return;
    }
    g.atFire = false; g.bedT = 0;

    if (g.ownerId && !g.hasShed && !ownerDead) {
      g.homelessT = (g.homelessT || 0) + dt;
      if (g.homelessT >= (g.leaveAfter || 600)) {
        startLeaving(g);
        return;
      }
    } else if (g.ownerId && (g.hasShed || ownerDead)) {
      g.homelessT = 0;
    }
    if (!owner) { g.visit = null; return; } // strays with no fire to go to simply potter about

    // ---- social visit: go and meet another pet or a person, then head home ----
    if (g.visit) {
      const ref = g.visit.ref;
      const bad = !ref || !ref.pos || (ref.debug && ref.debug.held) || time >= g.visit.until;
      const strayed = ref && ref.pos && Math.hypot(ref.pos.x - anchor.x, ref.pos.z - anchor.z) > 28;
      if (bad || strayed) {
        g.visit = null;
      } else {
        const dx = g.pos.x - ref.pos.x, dz = g.pos.z - ref.pos.z;
        const d = Math.hypot(dx, dz) || 1e-3;
        const stop = 1.15;
        const tx = ref.pos.x + (dx / d) * stop, tz = ref.pos.z + (dz / d) * stop;
        g.target = { x: tx, z: tz };
        if (d > stop + 0.3) {
          if (g.state !== 'walk' && g.state !== 'flee') setState(g, 'walk');
          g.stateT = 2.5;
          g.targetYaw = Math.atan2(tx - g.pos.x, tz - g.pos.z);
        } else {
          g.targetYaw = Math.atan2(ref.pos.x - g.pos.x, ref.pos.z - g.pos.z);
          if (g.state === 'walk' || g.state === 'flee') setState(g, 'idle');
          if (g.state === 'idle' && g.stateT < 0.7) g.stateT = 0.9 + Math.random() * 1.2;
        }
        return;
      }
    } else {
      g.socialIn = (Number.isFinite(g.socialIn) ? g.socialIn : 24) - dt;
      if (g.socialIn <= 0) {
        g.socialIn = 36 + Math.random() * 44;
        const list = petFriends(g, anchor, owner);
        if (list.length) {
          g.visit = { ref: list[Math.floor(Math.random() * list.length)], until: time + 11 + Math.random() * 10 };
          return;
        }
      }
    }

    // ---- occasional check-in: wander over to the owner for a moment, then off again ----
    const R = petRange(g);
    if (!g.visit) {
      if (g.checkIn > 0) {
        if (time >= g.checkIn) {
          g.checkIn = 0;
          g.checkInIn = checkInGap();
        } else {
          const dx = g.pos.x - anchor.x, dz = g.pos.z - anchor.z;
          const d = Math.hypot(dx, dz) || 1e-3;
          const stop = 1.25;
          const tx = anchor.x + (dx / d) * stop, tz = anchor.z + (dz / d) * stop;
          g.target = { x: tx, z: tz };
          if (d > stop + 0.35) {
            if (g.state !== 'walk' && g.state !== 'flee') setState(g, 'walk');
            g.stateT = 2.5; g.targetYaw = Math.atan2(tx - g.pos.x, tz - g.pos.z);
            g.chasingOwner = true;
          } else {
            g.targetYaw = Math.atan2(anchor.x - g.pos.x, anchor.z - g.pos.z);
            if (g.state === 'walk' || g.state === 'flee') setState(g, 'idle');
            if (g.state === 'idle' && g.stateT < 0.7) g.stateT = 0.9 + Math.random() * 1.2;
          }
          return;
        }
      } else {
        g.checkInIn = (Number.isFinite(g.checkInIn) ? g.checkInIn : 16) - dt;
        if (g.checkInIn <= 0) {
          g.checkIn = time + (ownerDead ? 5.5 + Math.random() * 4.0 : 4.5 + Math.random() * 4.0);
          g.chasingOwner = true;
          return;
        }
      }
    }

    // ---- stay within a comfortable radius of the owner (not on top of them) ----
    const dOwn = Math.hypot(g.pos.x - anchor.x, g.pos.z - anchor.z);
    g.chasingOwner = false;
    if (dOwn > R + 0.9) {
      const dx = g.pos.x - anchor.x, dz = g.pos.z - anchor.z;
      const d = Math.hypot(dx, dz) || 1;
      const back = Math.max(1.4, R * 0.55);
      const tx = anchor.x + (dx / d) * back, tz = anchor.z + (dz / d) * back;
      g.chasingOwner = true;
      if (g.state === 'walk' || g.state === 'flee') {
        g.target = { x: tx, z: tz }; g.stateT = 2;
      } else if (g.state === 'idle' || g.state === 'graze' || g.state === 'call') {
        g.target = { x: tx, z: tz }; setState(g, 'walk'); g.stateT = 2;
      }
      // failsafe: hopelessly separated for a while → scurry back into the radius
      if (dOwn > R + 12) {
        g.lostT = (g.lostT || 0) + dt;
        if (g.lostT > 6) {
          const fx = clamp(anchor.x + (Math.random() - 0.5) * R * 0.8, -71, 71);
          const fz = clamp(anchor.z + (Math.random() - 0.5) * R * 0.8, -71, 71);
          if (Math.hypot(fx, fz) > 3.6) { g.pos.x = fx; g.pos.z = fz; g.pos.y = gy(fx, fz); g.blocker.x = fx; g.blocker.z = fz; }
          g.lostT = 0; g.visit = null; setState(g, 'idle');
        }
      } else {
        g.lostT = 0;
      }
      return;
    }
    g.lostT = 0;
  }

  /**
   * advance(dt, time, avoid, env): `avoid` is a list of circles { x, z, r } the herd
   * should keep out of (the pilgrim, the follower, logs…). env = { night, rain, storm }.
   */
  function update(dt, time, avoid = [], env = {}) {
    const night = env.night || 0, rain = env.rain || 0, storm = env.storm || 0;
    const sleepTime = night > 0.55 || rain > 0.62 || storm > 0.28;
    const wakeTime = night < 0.3 && rain < 0.35 && storm < 0.15;
    leavingOut.clear();
    for (const g of goats) {
      const C0 = g.cfg;
      // ---- lifted by the god (pets only): hover under the hand, or fall back down ----
      if (g.held || g.falling) {
        if (g.held) {
          g.pos.x = damp(g.pos.x, g.holdX, 16, dt);
          g.pos.z = damp(g.pos.z, g.holdZ, 16, dt);
          g.pos.y = gy(g.pos.x, g.pos.z) + g.lift + Math.sin(time * 2.4 + g.phase) * 0.07;
          g.root.rotation.set(Math.sin(time * 3.3 + g.phase) * 0.06, g.yaw, Math.sin(time * 5.1 + g.phase) * 0.08);
          g.speed = 0;
        } else {
          g.vy -= 22 * dt;
          g.pos.y += g.vy * dt;
          g.root.rotation.set(0, g.yaw, 0);
          const ground = gy(g.pos.x, g.pos.z);
          if (g.pos.y <= ground) {
            g.pos.y = ground; g.falling = false; g.vy = 0;
            g.root.rotation.set(0, g.yaw, 0);
            // dropped into the river? scramble on to the nearest bank
            const rv = world.river ? world.river.at(g.pos.x, g.pos.z) : null;
            if (rv && rv.water && rv.bank) {
              g.pos.x = rv.bank.x; g.pos.z = rv.bank.z;
              g.pos.y = gy(g.pos.x, g.pos.z);
            }
            // the pet settles wherever the god set it down
            g.home = { x: g.pos.x, z: g.pos.z };
            g.blocker.x = g.pos.x; g.blocker.z = g.pos.z;
            setState(g, 'idle');
          }
        }
        g.blocker.x = g.pos.x; g.blocker.z = g.pos.z;
        g.anim.update(dt);
        drawTag(g, time);
        continue;
      }
      // ---- produce timer ticks even while asleep (farm animals only) ----
      if (C0.produces && !g.ready) {
        g.readyT -= dt;
        if (g.readyT <= 0) { g.ready = true; g.callIn = Math.min(g.callIn, 1.2 + Math.random() * 2.5); g.tagKey = ''; }
      }

      // ---- pets: is this a rest period (night, storm/rain, or owner turned in)? ----
      let petRest = false;
      if (C0.pet) {
        petRest = sleepTime || ownerResting(g);
        if (petRest && !g.wasRest && g.ownerId) {
          // once each night / rainy spell: a sheltered pet grows fond of its owner,
          // a homeless one loses affection
          if (g.hasShed) g.affection = Math.min(100, (g.affection ?? 60) + 6);
          else {
            g.affection = Math.max(0, (g.affection ?? 60) - 12);
            if (g.affection <= 0 && !g.leaving) startLeaving(g);
          }
        }
        g.wasRest = petRest;
        g.petRest = petRest;
      }

      // ---- sleeping in the shed / coop / shelter ----
      if (g.sleeping) {
        const homePt = C0.pet && g.shelter ? g.shelter : g.home;
        g.blocker.x = homePt.x; g.blocker.z = homePt.z;
        const wakeNow = C0.pet ? !petRest : wakeTime;
        if (wakeNow) {
          g.sleeping = false;
          let wx, wz;
          if (C0.pet) {
            // step back out from the coop/shelter on the next morning (or when the rain ends)
            const sh = g.shelter || g.home;
            const a = g.phase % TAU;
            wx = sh.x + Math.cos(a) * 0.5; wz = sh.z + Math.sin(a) * 0.5;
            if (blockedSpot(wx, wz, 0.15, g)) { wx = sh.x; wz = sh.z; }
            g.atFire = false; g.bedT = 0; g.visit = null; g.sleepingWithOwner = false;
          } else {
            wx = g.home.x + Math.sin(g.phase) * 0.6; wz = g.home.z + Math.cos(g.phase) * 0.6;
          }
          g.pos.set(wx, gy(wx, wz), wz);
          g.blocker.x = wx; g.blocker.z = wz;
          showAnimal(g); // hit box comes back only now that it is visible again
          setState(g, 'idle');
        }
        drawTag(g, time);
        continue;
      }
      // livestock without the pet routine sleep inside their shed at night or in bad weather
      if (!C0.pet && g.hasShed && sleepTime && g.state !== 'arrive') {
        g.sleeping = true;
        g.blocker.x = g.home.x; g.blocker.z = g.home.z;
        hideAnimal(g);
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
        g.blocker.x = g.pos.x; g.blocker.z = g.pos.z;
        drawTag(g, time);
        continue;
      }

      const C = g.cfg;
      g.phase += dt;
      g.startle = Math.max(0, g.startle - dt);

      // ---- pets: follow the owner, visit friends, or slip away when no home is built ----
      if (C.pet) {
        petTick(g, dt, time);
        if (g.sleeping) {
          const homePt = g.shelter || g.home;
          g.blocker.x = homePt.x; g.blocker.z = homePt.z;
          drawTag(g, time);
          continue;
        }
      }

      // ---- hurt by a wild animal: bolt away from the attacker ----
      if (g.fleeT > 0) {
        g.fleeT = Math.max(0, g.fleeT - dt);
        const fx = g.fleeFrom ? g.fleeFrom.x : g.home.x, fz = g.fleeFrom ? g.fleeFrom.z : g.home.z;
        let ax = g.pos.x - fx, az = g.pos.z - fz;
        const ad = Math.hypot(ax, az) || 1; ax /= ad; az /= ad;
        g.target = { x: clamp(g.pos.x + ax * 9, -70, 70), z: clamp(g.pos.z + az * 9, -70, 70) };
        if (g.state !== 'flee') setState(g, 'flee');
        g.stateT = 1.1;
      }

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
        wantSpeed = g.state === 'flee' ? C.run : (g.chasingOwner ? Math.max(C.walk, C.run * 0.9) : C.walk);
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
      if (g.state !== 'flee' && !C.pet && !(g.reactT > 0)) {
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
      g.blocker.x = g.pos.x; g.blocker.z = g.pos.z;
      drawTag(g, time);
    }
    // ---- no animal may rest inside the pilgrim (statue or walking), a villager or a log ----
    for (const g of goats) {
      if (g.sleeping || g.held || g.falling || g.state === 'arrive') continue;
      for (const b of avoid) {
        const ox = g.pos.x - b.x, oz = g.pos.z - b.z;
        const rr = (b.r || 0.4) + g.r + 0.08;
        const od = Math.hypot(ox, oz);
        if (od >= rr || od < 1e-4) continue;
        const nx = b.x + (ox / od) * rr, nz = b.z + (oz / od) * rr;
        if (blockedSpot(nx, nz, 0.2, g)) continue;
        g.pos.x = nx; g.pos.z = nz; g.pos.y = gy(nx, nz); g.blocker.x = nx; g.blocker.z = nz;
      }
    }
    // ---- keep animals from clipping into one another (even while standing idle) ----
    for (let i = 0; i < goats.length; i++) {
      const a = goats[i];
      if (a.sleeping || a.held || a.falling || a.state === 'arrive') continue;
      for (let j = i + 1; j < goats.length; j++) {
        const b = goats[j];
        if (b.sleeping || b.held || b.falling || b.state === 'arrive') continue;
        let dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
        const need = a.r + b.r + 0.12;
        let d = Math.hypot(dx, dz);
        if (d >= need) continue;
        if (d < 1e-4) { dx = 1; dz = 0; d = 1; }
        const nx = dx / d, nz = dz / d;
        const push = (need - d) * 0.5 + 0.004;
        const place = (o, x, z) => {
          if (blockedSpot(x, z, 0.2, o)) return false;
          if (Math.hypot(x, z) > 72) return false;
          o.pos.x = x; o.pos.z = z; o.pos.y = gy(x, z);
          o.blocker.x = x; o.blocker.z = z;
          return true;
        };
        const aMoved = place(a, a.pos.x - nx * push, a.pos.z - nz * push);
        const bMoved = place(b, b.pos.x + nx * push, b.pos.z + nz * push);
        // if one is pinned against an obstacle, nudge the other the rest of the way
        if (aMoved && !bMoved) place(b, b.pos.x + nx * push * 2, b.pos.z + nz * push * 2);
        else if (bMoved && !aMoved) place(a, a.pos.x - nx * push * 2, a.pos.z - nz * push * 2);
      }
    }
    if (leavingOut.size) {
      for (const g of leavingOut) {
        const info = { name: displayName(g), kindName: g.kindName, ownerName: g.ownerName || null, kind: g.kind };
        removeCow(g);
        if (onLeave) { try { onLeave(g, info); } catch (e) { console.warn('onLeave', e); } }
      }
    }
  }

  function snapshot() {
    return goats.map((g) => ({
      kind: g.kind, x: +g.pos.x.toFixed(2), z: +g.pos.z.toFixed(2),
      ready: !!g.ready, readyT: Math.max(0, g.readyT),
      ownerId: g.ownerId, ownerName: g.ownerName,
      hx: +g.home.x.toFixed(2), hz: +g.home.z.toFixed(2), roam: g.roam, hasShed: !!g.hasShed,
      favourite: !!g.favourite,
      affection: Math.round(g.affection ?? 60),
      shelter: g.shelter ? { x: +g.shelter.x.toFixed(2), z: +g.shelter.z.toFixed(2) } : null,
      homelessT: Math.round((g.homelessT || 0) * 10) / 10, leaveAfter: Math.round(g.leaveAfter || 600),
    }));
  }

  function setFavourite(g, v) { if (!g) return false; g.favourite = !!v; return g.favourite; }

  return {
    group, goats, blockerList, species: SPECIES, spawn, spawnAnimal, restore, snapshot, update,
    nearestReady, nearestReadyFor, nearestAny, pet, anyCow, tend, hurtByWild, removeCow, setOwner, refreshShelter,
    setFavourite, displayName, animalInfo,
    get count() { return goats.length; },
  };
}
