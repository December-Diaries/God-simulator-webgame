// The villagers: neighbours who live in the cottages far across the valley.
//
// Belief is earned, not automatic. Each villager carries 0–100 **trust** and one
// personal **desire** at a time (see desires.js): a pet they long for, a dish
// they crave, or — for some — an unkind wish such as lifting coins from the
// shop till. Fulfilling a desire is the main source of trust (the harder the
// wish, the bigger the reward; a substitute pet only earns a little). Small
// kindnesses (miracles, sermons, a shared meal, a welcomed animal) add a few
// points. When trust reaches 100 they are ready to believe, kneel, receive the
// halo and become a follower — with a trait shaped by how they were won over
// (Beast-friend, Feast-friend or Shadow-touched).
//
// Strangers' hearts are closed: their trust and desires stay hidden until the
// god invests Faith Points to read their heart (permanently). Followers keep
// living in their cottages, get wholesome whims of their own, and preach to
// their unconverted neighbours.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as skeletonClone } from 'three/addons/utils/SkeletonUtils.js';
import { Anim, STRIP } from './villagers.js';
import { clamp, damp, dampAngle, TAU } from './util.js';
import { createNav, buildNavBase } from './nav.js';
import { VILLAGE, SHOP, HUT_KEEPOUT } from './village.js';
import {
  FOLLOWERS_BASE, FOLLOWERS_DEVOTION, PREACH_MIN_DEVOTION, SERMON_RADIUS,
  PREACH_TALK_FOR, PREACH_MEMORY, PREACH_IGNORE_AFTER,
} from './faith.js';
import { makeLogMesh } from './homestead.js';
import { ITEMS, ITEM_KEYS, FOOD_ITEMS, JOBS, SHOPKEEPER_WAGE, FOOD_HUNGER_RELIEF } from './economy.js';
import { makeStarSprite, animateFavouriteStar } from './star.js';
import {
  INSIGHT_COST, TRUST_MAX, TRUST_CONVERT, rollDesire, describeDesire, subReward,
  traitForCounts, traitLabel, DISH_FROM_PRODUCE, WEATHER_WISHES, weatherWishMatches,
} from './desires.js';

const MODEL_URLS = {
  Barbarian: './models/villagers/Barbarian.glb',
  Mage: './models/villagers/Mage.glb',
  Knight: './models/villagers/Knight.glb',
  Rogue: './models/villagers/Rogue.glb',
};

// newcomers who arrive to rent a cottage a villager built
const NEWCOMERS = [
  { name: 'Rowan', role: 'weaver', model: 'Rogue', tint: [1.0, 0.9, 0.8], h: 1.18 },
  { name: 'Hazel', role: 'baker', model: 'Mage', tint: [1.04, 0.92, 0.84], h: 1.16 },
  { name: 'Finn', role: 'potter', model: 'Barbarian', tint: [0.95, 0.9, 0.82], h: 1.23 },
  { name: 'Ivy', role: 'gardener', model: 'Mage', tint: [0.94, 1.0, 0.92], h: 1.19 },
  { name: 'Milo', role: 'carter', model: 'Knight', tint: [0.92, 0.88, 0.8], h: 1.22 },
  { name: 'Poppy', role: 'seamstress', model: 'Rogue', tint: [1.0, 0.86, 0.84], h: 1.15 },
];
// extra settlers who move into a cottage left vacant by a villager's death
const SETTLERS = [
  { name: 'Wren', role: 'weaver', model: 'Rogue', tint: [0.96, 0.94, 0.86], h: 1.17 },
  { name: 'Hollis', role: 'cooper', model: 'Barbarian', tint: [0.9, 0.86, 0.78], h: 1.22 },
  { name: 'Silas', role: 'miller', model: 'Knight', tint: [0.96, 0.92, 0.84], h: 1.24 },
  { name: 'Mabel', role: 'herbalist', model: 'Mage', tint: [1.0, 0.9, 0.9], h: 1.16 },
  { name: 'Otto', role: 'blacksmith', model: 'Barbarian', tint: [0.86, 0.84, 0.82], h: 1.25 },
  { name: 'Juniper', role: 'baker', model: 'Mage', tint: [0.94, 1.0, 0.92], h: 1.17 },
  { name: 'Tobias', role: 'carter', model: 'Knight', tint: [0.9, 0.88, 0.82], h: 1.23 },
  { name: 'Elsie', role: 'seamstress', model: 'Rogue', tint: [1.0, 0.88, 0.86], h: 1.15 },
  { name: 'Corwin', role: 'woodcutter', model: 'Barbarian', tint: [0.94, 0.88, 0.8], h: 1.22 },
  { name: 'Nell', role: 'gardener', model: 'Mage', tint: [0.96, 0.98, 0.9], h: 1.16 },
];
const REPLACEMENT_EVERY = 960; // at most one new settler moves into a vacant home per 2 game days
const GRAVE_AFTER = 480;       // one game day before a slain villager's body is replaced by a grave
const HUT_LOGS = 6;       // logs needed to raise a new cottage
const HUT_COINS = 20;     // coins a builder needs put by before starting
const HUT_SESSIONS = 3;   // work sessions on site (each 4.2 s + a rest between)
const RENT_PER_DAY = 3;   // coins a tenant pays the landlord each morning
const SHED_WOOD = 3;      // logs to raise an animal shed (goats, cows)
const COOP_WOOD = 2;      // logs to raise a chicken coop
const PRODUCE_PRICE = { eggs: 2, milk: 3 }; // coins the shop pays for raw produce
const WOOD_PRICE = 3;              // coins the shop pays the woodcutter for one log
const FISH_PRICE = 4;              // coins the shop pays a fisherman for one fish
const COOK_ANGLES = [2.3, 2.75, 3.25, 4.35, 4.8, 5.25];

const WALK_SPEED = 1.06;
const WALK_TS = 1.3;
const HUNGER_RATE = 0.0016;        // 0 → 1 in ~625 s (one good meal a day keeps them content)
const FOOD_HUNGRY = 0.55;
const NO_PROGRESS = 0.5;
const BLOCK_CONFIRM = 0.6;
const LIFT = 2.0;
const PREACH_FOR = 8.0;
// (old area-of-effect sermon pulses were replaced by one-to-one conversations — see PREACH_TALK_FOR)
const HOME_PRAY_EVERY = 62;        // converted followers pray by their own door
const PILGRIM_EVERY = 150;         // …and walk to the idol now and then
const WATCH_FOR = 8.5;             // how long a villager stands looking at the idol

// how much a follower's devotion moves at each miracle, and how many trust points
// a non-believer gives the god credit for (a small nudge, never a conversion on its own)
const MIRACLE_GAIN = { timber: 0.05, cattle: 0.055, rain: 0.045, sunbeam: 0.065, storm: 0.04 };
const TRUST_MIRACLE = { timber: 2.2, cattle: 2.5, rain: 2.0, sunbeam: 3.0, storm: 1.8 };

// good places in the clearing to stand and watch the idol / the follower
const WATCH_SPOTS = [
  { x: 5.4, z: 8.8 }, { x: -5.2, z: 8.6 }, { x: 2.8, z: 12.2 }, { x: 6.6, z: 3.2 }, { x: -7.2, z: 6.2 },
];

function makeHalo() {
  const mark = new THREE.Group();
  const haloMat = new THREE.MeshBasicMaterial({ color: '#ffd98a', toneMapped: false, fog: false });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.021, 8, 28), haloMat);
  ring.rotation.x = Math.PI / 2;
  mark.add(ring);
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.042, 0), haloMat);
  gem.position.set(0, 0, 0.16);
  mark.add(gem);
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const c2 = cv.getContext('2d');
  const grd = c2.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,222,150,0.55)');
  grd.addColorStop(0.35, 'rgba(255,190,90,0.2)');
  grd.addColorStop(1, 'rgba(255,180,80,0)');
  c2.fillStyle = grd;
  c2.fillRect(0, 0, 64, 64);
  const spr = new THREE.Sprite(new THREE.SpriteMaterial({
    map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, opacity: 0.7,
  }));
  spr.scale.set(0.52, 0.52, 1);
  mark.add(spr);
  mark.position.set(0, 1.5, 0);
  mark.visible = false;
  return mark;
}

export async function loadVillagers({ world, scene, idolField = null, village = null }) {
  const group = new THREE.Group();
  group.name = 'Villagers';
  scene.add(group);

  // ---- load each distinct rig once, then clone per villager ----
  const names = [...new Set(VILLAGE.huts.map((h) => h.model))];
  const loader = new GLTFLoader();
  const templates = {};
  await Promise.all(names.map(async (n) => {
    const gltf = await loader.loadAsync(MODEL_URLS[n]);
    const box = new THREE.Box3().setFromObject(gltf.scene);
    templates[n] = { scene: gltf.scene, clips: gltf.animations, bindH: Math.max(0.5, box.max.y - box.min.y) };
  }));

  // ---- shared navigation bits ----
  const staticObstacles = world.obstacles.filter((o) => !o.slab && !o.rest);
  // every villager walks the same valley, so the static base grid is built once and copied
  let sharedNavBase = null;
  const navBase = () => (sharedNavBase || (sharedNavBase = buildNavBase({
    half: 80, cell: 0.45, obstacles: staticObstacles, idolField, river: world.river,
  })));

  const npcs = [];
  const blockers = [];
  let onEvent = null;
  const emit = (name, data) => { if (onEvent) onEvent(name, data); };

  // -------------------------------------------------------------------------
  let lastSimTime = 0; // latest env.elapsed seen by the manager (for listener memory / outlook)
  let townVigilance = 0; // town-wide watchfulness (0..1): raised whenever a thief is caught, fades slowly
  let shopFloatDay = -1; // day the stall last received its small morning trading float

  function createNpc(spec, hut, index, extra = {}) {
    const tpl = templates[spec.model];
    const root = skeletonClone(tpl.scene);
    const toRemove = [];
    const matCache = new Map();
    root.traverse((o) => {
      if (STRIP.test(o.name)) { toRemove.push(o); return; }
      if (!o.isMesh) return;
      o.castShadow = true;
      o.receiveShadow = true;
      o.frustumCulled = false;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      const cloned = mats.map((m) => {
        if (matCache.has(m)) return matCache.get(m);
        const c = m.clone();
        c.color = c.color.clone().multiply(new THREE.Color(...spec.tint));
        c.roughness = 0.86;
        c.metalness = 0.0;
        c.envMapIntensity = 0.45;
        if ('sheen' in c) { c.sheen = 0.35; c.sheenRoughness = 0.8; c.sheenColor = new THREE.Color('#ffe2bf'); }
        matCache.set(m, c);
        return c;
      });
      o.material = Array.isArray(o.material) ? cloned : cloned[0];
    });
    for (const o of toRemove) o.removeFromParent();

    const g = new THREE.Group();
    g.name = `Villager_${spec.id}`;
    root.scale.setScalar(spec.h / tpl.bindH);
    g.add(root);

    const mark = makeHalo();
    g.add(mark);

    const carryMesh = makeLogMesh(0.72, 0.1);
    carryMesh.position.set(0.33, 1.25, -0.12);
    carryMesh.rotation.set(0.06, Math.PI / 2 + 0.2, 0.1);
    carryMesh.visible = false;
    g.add(carryMesh);

    // a whittled fishing rod — parented to the rig's right hand so it sits in the
    // fisher's grip and moves with the arm while they fish
    const rodMesh = new THREE.Group();
    {
      const stick = new THREE.Mesh(
        new THREE.CylinderGeometry(0.011, 0.022, 1.28, 6),
        new THREE.MeshStandardMaterial({ color: '#8a5a2e', roughness: 0.92, metalness: 0 })
      );
      stick.position.y = 0.64; stick.castShadow = true;
      rodMesh.add(stick);
      const grip = new THREE.Mesh(
        new THREE.CylinderGeometry(0.026, 0.028, 0.2, 6),
        new THREE.MeshStandardMaterial({ color: '#51341d', roughness: 0.9, metalness: 0 })
      );
      grip.position.y = 0.1; grip.castShadow = true;
      rodMesh.add(grip);
      const float = new THREE.Mesh(
        new THREE.SphereGeometry(0.035, 6, 4),
        new THREE.MeshStandardMaterial({ color: '#d94f35', roughness: 0.6, metalness: 0 })
      );
      float.position.set(0, 1.3, 0.0);
      rodMesh.add(float);
      rodMesh.visible = false;
      rodMesh.name = 'fishingRod';
      // three's GLTFLoader strips dots from node names (handslot.r → handslotr)
      const hand = root.getObjectByName('handslotr') || root.getObjectByName('handslot.r')
        || root.getObjectByName('handr') || root.getObjectByName('hand.r')
        || root.getObjectByName('handslotl') || root.getObjectByName('handslot.l')
        || root.getObjectByName('handl') || root.getObjectByName('hand.l');
      if (hand) {
        g.updateMatrixWorld(true);
        const hq = new THREE.Quaternion();
        hand.getWorldQuaternion(hq);
        // at rest, point the rod forward and up; from then on it simply rides the hand
        const want = new THREE.Quaternion().setFromEuler(new THREE.Euler(1.12, 0.28, -0.12, 'YXZ'));
        rodMesh.quaternion.copy(hq.invert().multiply(want));
        const hs = new THREE.Vector3();
        hand.getWorldScale(hs);
        rodMesh.scale.setScalar(1 / Math.max(0.01, hs.x || 1));
        rodMesh.position.set(0, 0, 0);
        hand.add(rodMesh);
      } else {
        rodMesh.position.set(0.2, 0.92, 0.14);
        rodMesh.rotation.set(1.02, 0.1, -0.1);
        g.add(rodMesh);
      }
    }

    // the woodcutter's axe — rides in the right hand (handle upright, steel head forward)
    const isWoodcutter = spec.role === 'woodcutter' || spec.id === 'bram';
    const isFisher = spec.role === 'fisher' || spec.id === 'tuck';
    const axeMesh = new THREE.Group();
    {
      const handleMat = new THREE.MeshStandardMaterial({ color: '#7a5330', roughness: 0.92, metalness: 0 });
      const steelMat = new THREE.MeshStandardMaterial({ color: '#8f979c', roughness: 0.55, metalness: 0.35 });
      const edgeMat = new THREE.MeshStandardMaterial({ color: '#cfd5d6', roughness: 0.38, metalness: 0.5 });
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.024, 0.72, 6), handleMat);
      handle.position.y = 0.34; handle.castShadow = true; axeMesh.add(handle);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.12, 0.04), steelMat);
      head.position.set(0.065, 0.66, 0); head.castShadow = true; axeMesh.add(head);
      const edge = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.135, 0.045), edgeMat);
      edge.position.set(0.178, 0.66, 0); edge.castShadow = true; axeMesh.add(edge);
      axeMesh.visible = isWoodcutter;
      axeMesh.name = 'woodAxe';
      const hand = root.getObjectByName('handslotr') || root.getObjectByName('handslot.r')
        || root.getObjectByName('handr') || root.getObjectByName('hand.r')
        || root.getObjectByName('handslotl') || root.getObjectByName('handslot.l')
        || root.getObjectByName('handl') || root.getObjectByName('hand.l');
      if (hand) {
        g.updateMatrixWorld(true);
        const hq = new THREE.Quaternion();
        hand.getWorldQuaternion(hq);
        const want = new THREE.Quaternion().setFromEuler(new THREE.Euler(1.12, 0.28, -0.12, 'YXZ'))
          .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI));
        axeMesh.quaternion.copy(hq.invert().multiply(want));
        const hs = new THREE.Vector3();
        hand.getWorldScale(hs);
        axeMesh.scale.setScalar(1 / Math.max(0.01, hs.x || 1));
        axeMesh.position.set(0, 0, 0);
        hand.add(axeMesh);
      } else {
        axeMesh.position.set(0.25, 0.9, 0.08);
        axeMesh.rotation.set(1.12, 0.28, -0.12);
        g.add(axeMesh);
      }
    }

    group.add(g);
    const pos = g.position;

    const anim = new Anim(new THREE.AnimationMixer(root), tpl.clips);
    const hasJumpIdle = tpl.clips.some((c) => c.name === 'Jump_Idle');

    // ---- per-villager nav grid (whole valley copy: clearing, forest walk & village) ----
    const nav = createNav({ half: 80, cell: 0.45, preset: navBase() });
    const WALK_R = nav.half - 0.8;
    const isShop = !!spec.shopkeeper;
    const home = {
      ...hut, door: hut.door, inside: hut.inside,
      sleep: { x: hut.x + hut.dx * 0.62, z: hut.z + hut.dz * 0.62 },
      knock: { x: hut.x + hut.dx * 3.15, z: hut.z + hut.dz * 3.15 },
      addWood: () => hut.addWood(),
      setWood: (n) => hut.setWood(n),
    };
    const woodCount = () => hut.woodCount || 0;

    let startX, startZ, yaw0;
    {
      const bx = hut.x + hut.dx * 3.3, bz = hut.z + hut.dz * 3.3; // just outside the front door
      startX = bx + (VILLAGE.green.x - bx) * 0.22 + ((index % 5) - 2) * 0.45;
      startZ = bz + (VILLAGE.green.z - bz) * 0.22 - ((index % 3) - 1) * 0.3;
      yaw0 = Math.atan2(VILLAGE.green.x - startX, VILLAGE.green.z - startZ);
    }
    const S = {
      id: spec.id, name: spec.name, role: spec.role, model: spec.model, tint: spec.tint, h: spec.h,
      index, home, isFollower: false, replacement: !!extra.replacement,
      state: 'think', thinkT: 0.5 + index * 0.37, task: null, act: null,
      path: null, pathI: 0, navGoal: null, leg: null,
      paused: false, blockedT: 0, wpIdx: -1, wpBestD: Infinity, wpT: 0,
      stuck: 0, lastCheck: { x: startX, z: startZ }, repaths: 0,
      yaw: yaw0, targetYaw: yaw0,
      // belief: trust (0–100) is the conversion currency for non-followers; devotion is
      // only used once someone is a follower. A desire is rolled within the first seconds.
      trust: 5 + index * 1.5 + (index % 2) * 2,
      devotion: 0,
      stance: 'fanatic', scoffed: false, wantConvert: false,
      favourite: false,             // starred by the god: shown in the Favourites card with a star overhead
      revealed: false,              // heart read with Faith Points (followers always true)
      desire: null, desireCooldown: 0.6 + index * 0.8, lastFulfilled: null,
      desirePath: { pet: 0, meal: 0, steal: 0 }, trait: null,
      stealPending: false,
      // work & tools: fishermen start with a rod and fish the river (up to 5 a day)
      hasRod: isFisher, fishIn: isFisher ? 5 + (index % 3) * 4 : 40 + index * 7, rodWished: false, fishFirst: false, fishing: false,
      fishDay: -1, fishCaughtToday: 0, fishKeep: 0, fishSharedToday: false, shareFishPending: false,
      // standing among neighbours (0..1): kind acts raise it, pestering listeners and
      // being caught stealing lower it. A poor reputation makes listeners brush past sermons.
      reputation: 0.7,
      preachLog: [],                // sim times this listener heard a sermon (last PREACH_MEMORY only)
      // ---- malice & the town's justice ----
      offences: 0,                  // malicious acts (successful thefts + times caught stealing)
      caughtCount: 0,               // times caught red-handed
      suspicion: 0,                 // how wary the town is of this person (0..1)
      despise: 0,                   // a non-believer's grudge against your faith after being caught (0..1)
      zeal: 0,                      // a believer's fanaticism after being caught (higher = more offences)
      banned: false,                // banished from the village for repeated offences
      exile: null,                  // { x, z } where a banished villager lives out on the green's edge
      autoSteal: false,             // this offender is on their way to steal on their own
      mischiefIn: 0,                // seconds until their next autonomous theft
      stealAuto: false,             // the current steal act is an autonomous one (no desire)
      stealLoot: false,             // the current steal act empties the abandoned shop
      shopThefts: 0,                // successful thefts from the village shop (first in line to loot it)
      lootPending: false,           // chosen to go and empty the abandoned shop
      // most people never wish to steal; a minority get the temptation now and then
      malice: (() => { const r = Math.random(); return r > 0.90 ? 0.55 + Math.random() * 0.3 : r > 0.64 ? 0.2 + Math.random() * 0.3 : 0; })(),
      hunger: 0.2 + index * 0.045,
      carrying: false, claimedLog: null, carrySell: false,
      // axe & woodcutting: the village woodcutter starts with an axe and fells a tree each day
      hasAxe: isWoodcutter, lastChopDay: -1, extraChopDay: -1,
      // quick-sale challenge: the day's tree drops 3 logs; selling all 3 under 30 s delights them
      batchDay: -1, batchSold: 0, batchSize: 3, batchStart: 0, quickSaleStart: 0,
      carryingSellDay: -1,
      // daily trade & food: one day's work, then sell it, then buy one meal at the stall
      workDay: -1, foodDay: -1, lastDaySeen: -1, wageDay: -1,
      woodNeed: false, woodIn: 46 + index * 9, woodT: 0,
      visitIn: 20 + index * 13, strollIn: 36 + index * 15, sinceHomePray: 20 + index * 5, sinceIdolPray: 40 + index * 17,
      autoPreachIn: 34 + index * 10, preachPending: false, preachCooldown: 0,
      aweT: 0, aweLook: null, aweBy: null,
      praying: false, preaching: false, sheltered: false,
      activity: 'looking around', emitT: 0,
      held: false, falling: false, vy: 0, holdX: 0, holdZ: 0, lift: LIFT, wading: null,
      env: null, script: null, scriptDone: true,
      // economy: purse, produce in hand, bonds with neighbours
      coins: isShop ? 18 : 6 + index * 2,
      inv: (() => { const inv = { meals: 0, dish: null }; for (const k of ITEM_KEYS) inv[k] = 0; return inv; })(),
      bonds: {},
      shiftIndex: isShop ? spec.shiftIndex : null,
      lastClaimT: -999,
      // housing: a rental cottage this villager is building, campfire nights, tenant info
      house: null, stayFire: false, fireNightKey: null,
      tenant: !!extra.tenant, preset: extra.preset === undefined ? null : extra.preset, hutId: hut.id,
      // wild animals: when struck, stagger from the blow and bolt away for a while
      fleeT: 0, fleeFrom: null,
      // sword wounds: villagers can be cut down (3 sword blows); they recover slowly out of danger
      hp: 60, maxHp: 60, hpT: 0, dead: false, deadAt: 0, graveBuilt: false,
    };
    S.nav = nav; S.hut = hut;

    // floating name label above the head (same pill style as the animals' nameplates)
    const tagCanvas = document.createElement('canvas');
    tagCanvas.width = 256; tagCanvas.height = 80;
    const tagTex = new THREE.CanvasTexture(tagCanvas);
    tagTex.colorSpace = THREE.SRGBColorSpace;
    const nameTag = new THREE.Sprite(new THREE.SpriteMaterial({ map: tagTex, transparent: true, depthWrite: false, depthTest: true, opacity: 0.95 }));
    nameTag.scale.set(1.4, 0.4375, 1);
    nameTag.position.set(0, 1.74, 0);
    nameTag.renderOrder = 5;
    g.add(nameTag);
    const favStar = makeStarSprite(0.32);
    favStar.position.set(0, 2.1, 0);
    g.add(favStar);
    let tagKey = '';
    function drawNameTag() {
      // A visible villager always carries a name: tags used to disappear while asleep or
      // sheltering, which made someone sitting in a hut doorway look like a nameless
      // stranger. Resting villagers are now tucked out of sight (g.visible = false), so
      // anyone on screen is awake and named.
      const txt = `${S.name}${S.isFollower ? ' \u2726' : ''}`;
      const key = txt;
      if (key === tagKey) return;
      tagKey = key;
      nameTag.visible = true;
      nameTag.userData.text = txt;
      nameTag.position.y = S.isFollower ? 1.98 : 1.74;
      favStar.userData.baseY = nameTag.position.y + 0.34;
      favStar.position.y = favStar.userData.baseY;
      const c = tagCanvas.getContext('2d');
      c.clearRect(0, 0, 256, 80);
      c.font = '600 26px "Cormorant Garamond", Georgia, serif';
      const w = Math.min(246, c.measureText(txt).width + 36);
      const x0 = (256 - w) / 2;
      c.fillStyle = 'rgba(34, 24, 13, 0.66)';
      c.strokeStyle = S.isFollower ? 'rgba(255, 214, 140, 0.85)' : 'rgba(255, 240, 214, 0.4)';
      c.lineWidth = 2;
      const rr = 17;
      c.beginPath();
      c.moveTo(x0 + rr, 17); c.lineTo(x0 + w - rr, 17); c.quadraticCurveTo(x0 + w, 17, x0 + w, 17 + rr);
      c.lineTo(x0 + w, 63 - rr); c.quadraticCurveTo(x0 + w, 63, x0 + w - rr, 63);
      c.lineTo(x0 + rr, 63); c.quadraticCurveTo(x0, 63, x0, 63 - rr);
      c.lineTo(x0, 17 + rr); c.quadraticCurveTo(x0, 17, x0 + rr, 17); c.closePath();
      c.fill(); c.stroke();
      c.fillStyle = S.isFollower ? '#ffe9bf' : '#f6ead6';
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(txt, 128, 41, 230);
      tagTex.needsUpdate = true;
    }
    drawNameTag();
    pos.set(startX, world.groundHeight(startX, startZ) - 0.015, startZ);
    g.rotation.y = yaw0;
    anim.play('Idle', { fade: 0 });

    const blocker = { x: startX, z: startZ, r: 0.26, person: true, npc: true };
    blockers.push(blocker);
    S.blocker = blocker;

    // ---------------- helpers ----------------
    const dist2 = (x, z) => Math.hypot(x - pos.x, z - pos.z);
    const face = (x, z) => { S.targetYaw = Math.atan2(x - pos.x, z - pos.z); };
    const playWalk = () => {
      if (S.task && S.task.type === 'flee') anim.play('Running_A', { fade: 0.2, loop: true, timeScale: 1.35, restart: true });
      else anim.play('Walking_A', { fade: 0.24, timeScale: WALK_TS });
    };

    function cancelTask() {
      if (S.claimedLog) { S.claimedLog.claimed = false; S.claimedLog = null; }
      if (S.task && S.task.type === 'chopTree' && S.task.tree && S.task.tree.reservedBy === S.id) S.task.tree.reservedBy = null;
      S.task = null; S.path = null; S.leg = null; S.navGoal = null;
      S.paused = false; S.blockedT = 0;
      S.praying = false; S.preaching = false;
    }

    function enterThink(delay = 0.35) {
      cancelTask();
      S.state = 'think';
      S.thinkT = delay;
      S.act = null;
      anim.play('Idle', { fade: 0.28 });
    }

    /** Slain by the sword: drop everything, play the death clip and lie where they fell. */
    function die() {
      cancelTask();
      S.dead = true; S.hp = 0; S.isFollower = false; S.fleeT = 0;
      S.deadAt = Number.isFinite(lastSimTime) ? lastSimTime : 0;
      S.graveBuilt = false;
      S.aweT = 0; S.aweLook = null; S.aweBy = null;
      S.state = 'act'; S.act = { type: 'dead', t: 0, dur: 9999, clip: 'Death_A' };
      anim.play('Death_A', { fade: 0.12, loop: false, clampEnd: true, restart: true, timeScale: 1.05 });
      nameTag.visible = false; mark.visible = false; favStar.visible = false; carryMesh.visible = false;
      if (axeMesh) axeMesh.visible = false;
      // the fallen body is a broad, solid hit box (no walking through the dead)
      blocker.r = 0.72;
      emit('died', { npc: api.npc, name: S.name });
      if (isShop) handleShopkeeperLoss(api.npc);
    }

    function planPath(env) {
      if (!S.task || !S.task.target) { S.path = null; return; }
      const dyn = [];
      if (env) {
        const list = env.npcs ? env.npcs.blockers : [];
        for (const b of list) if (b !== blocker) dyn.push(b);
        if (env.avatarBlock) dyn.push(env.avatarBlock);
        if (env.followerBlock) dyn.push(env.followerBlock);
        if (env.hutBlock) dyn.push(env.hutBlock);
      }
      const res = nav.findPath(pos.x, pos.z, S.task.target.x, S.task.target.z, dyn, 0.46, 0.45);
      S.path = res.points; S.pathI = 0; S.navGoal = res.goal;
      S.wpIdx = -1; S.wpBestD = Infinity; S.wpT = 0;
    }

    function spotFree(x, z, pad = 0.62) {
      if (Math.hypot(x, z) < 3.7) return false;
      for (const o of (world.walkObstacles || world.obstacles)) {
        if (Math.hypot(x - o.x, z - o.z) < o.r + pad) return false;
      }
      return true;
    }

    // ---------------- reputation & preaching conversations ----------------
    function bumpReputation(delta, why = '') {
      S.reputation = clamp((Number.isFinite(S.reputation) ? S.reputation : 0.7) + delta, 0, 1);
      S.lastRep = why;
    }
    function recentPreachCount(now = lastSimTime) {
      const cutoff = now - PREACH_MEMORY;
      S.preachLog = (S.preachLog || []).filter((t) => t > cutoff);
      return S.preachLog.length;
    }
    /** How a fresh sermon would land right now: 'fresh' | 'repeat' | 'tired'. */
    function preachOutlook() {
      const n = recentPreachCount();
      return n >= PREACH_IGNORE_AFTER ? 'tired' : n >= 1 ? 'repeat' : 'fresh';
    }
    /**
     * A follower has walked up and started talking about their god. Decide whether
     * this villager stops to listen or brushes past. Repeated sermons within
     * PREACH_MEMORY wear out their patience; a preacher with a poor reputation
     * (caught stealing, pestering the same people) is harder to listen to.
     */
    function beginListen(preacher, time = lastSimTime) {
      if (S.isFollower) return { listen: false, reason: 'follower' };
      if (S.held || S.falling || S.wading || S.script) return { listen: false, reason: 'busy' };
      if (S.act && (S.act.type === 'sleep' || S.act.type === 'shelter' || S.act.type === 'convert' ||
          S.act.type === 'preach' || S.act.type === 'listen' || S.act.type === 'steal')) return { listen: false, reason: 'busy' };
      const recent = recentPreachCount(time);
      const repRaw = preacher && preacher.debug ? preacher.debug.reputation : undefined;
      const rep = Number.isFinite(repRaw) ? repRaw : 0.7;
      const tired = recent >= PREACH_IGNORE_AFTER;
      let chance = clamp(0.86 + (rep - 0.7) * 0.62, 0.1, 0.95);
      // someone caught stealing from the town despises your faith — they barely hear a sermon
      if (S.banned) return { listen: false, reason: 'banned' };
      if ((S.despise || 0) > 0.25) chance *= 0.25;
      const listen = !tired && Math.random() < chance;
      S.preachLog.push(time);
      if (S.preachLog.length > 8) S.preachLog = S.preachLog.slice(-8);
      if (listen) {
        cancelTask();
        S.aweT = 0;
        S.state = 'act';
        S.act = { type: 'listen', t: 0, dur: PREACH_TALK_FOR, clip: 'Idle', preacherRef: preacher || null, accepted: true };
        if (preacher && preacher.pos) face(preacher.pos.x, preacher.pos.z);
        anim.play('Idle', { fade: 0.25, loop: true });
        return { listen: true, reason: recent >= 1 ? 'again' : 'ok', chance };
      }
      return { listen: false, reason: tired ? 'tired' : (recent >= 1 ? 'repeat' : 'brushedoff'), chance };
    }

    // ---------------- trust, desires & the road to belief ----------------
    function ownedPetKinds() {
      const c = S.env && S.env.cattle;
      if (!c) return [];
      const out = [];
      for (const g of c.goats) if (g.ownerId === S.id && g.cfg && g.cfg.pet) out.push(g.kind);
      return [...new Set(out)];
    }
    /** Roll the next desire: pet / meal (or a passing weather wish) for everyone, plus shadowy ones for strangers. */
    function rollNewDesire() {
      // Tuck the fisher's dearest wish is a fishing rod — until he owns one.
      if (S.role === 'fisher' && !S.hasRod) {
        if (!S.rodWished || (S.isFollower && Math.random() < 0.4)) {
          S.rodWished = true;
          return { type: 'item', want: 'rod', label: 'fishing rod', reward: 30 + Math.floor(Math.random() * 7) };
        }
      }
      const env = S.env || {};
      const allowEggPie = !!(env.faith && env.faith.isUnlocked && env.faith.isUnlocked('chicken'));
      const unlocked = env.faith && env.faith.state ? env.faith.state.unlocked : [];
      return rollDesire({
        allowSteal: !S.isFollower && !isShop, malice: S.malice || 0, offences: S.offences || 0, ownedPets: ownedPetKinds(), allowEggPie,
        allowWeather: !S.isFollower, unlocked,
        night: (env.night || 0) > 0.45,
        currentWeather: env.wx ? env.wx.weather : 'clear',
      });
    }
    /**
     * A shopkeeper (or the shopkeeper's spouse) whose eyes are on this villager right now.
     * A wary town (high vigilance) and a known suspect (high suspicion) are watched from
     * further away — repeat offenders get caught more easily.
     */
    function findWatcher() {
      const reach = 5.0 + 3.0 * townVigilance + 2.0 * (S.suspicion || 0);
      for (const n of npcs) {
        if (!n.shopkeeper) continue;
        if (n === api.npc) continue;
        const W = n.debug;
        if (W.dead || W.banned) continue;                   // slain or exiled
        if (W.held || W.falling || W.wading) continue;      // carried off in the god's hand
        if (n.group && n.group.visible === false) continue; // indoors asleep — cannot see
        if (Math.hypot(n.pos.x - pos.x, n.pos.z - pos.z) < reach) return n;
      }
      return null;
    }

    /** After an attempted theft the wish is spent — no "Nudge to steal" until a new one rolls. */
    function dropStealDesire() {
      if (S.desire && S.desire.type === 'steal') {
        S.desire = null;
        S.desireCooldown = (S.isFollower ? 26 : 18) + Math.random() * 14;
      }
    }

    /** Repeated offences and a ruined name: the town bans the offender from the village. */
    function maybeBan() {
      if (S.banned) return false;
      if (S.offences >= 2 && (S.reputation <= 0.30 || S.caughtCount >= 2)) { doBan(); return true; }
      return false;
    }
    function doBan() {
      if (S.banned) return;
      S.banned = true;
      S.autoSteal = false; S.stealPending = false; S.stealAuto = false; S.lootPending = false; S.stealLoot = false;
      if (S.isFollower) S.zeal = (S.zeal || 0) + 1;
      // exile spot: a little way out on the trail side, away from the green
      let ex = VILLAGE.green.x + 15, ez = VILLAGE.green.z + 4;
      {
        const gx = VILLAGE.green.x, gz = VILLAGE.green.z;
        let dx = -gx, dz = -gz; const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
        const a0 = Math.atan2(dz, dx);
        for (let k = 0; k < 14; k++) {
          const a = a0 + (k === 0 ? 0 : (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.3);
          const px = gx + Math.cos(a) * 15, pz = gz + Math.sin(a) * 15;
          if (Math.hypot(px, pz) < 70 && !(world.river && world.river.isNear(px, pz, 1.0)) && spotFree(px, pz, 0.9)) { ex = px; ez = pz; break; }
        }
      }
      S.exile = { x: ex, z: ez };
      cancelTask();
      S.act = null; S.aweT = 0; S.preachPending = false;
      S.desire = null; S.desireCooldown = 99999;
      S.state = 'think'; S.thinkT = 0.4;
      emit('banned', { npc: api.npc, x: ex, z: ez });
    }
    function stanceFromTrust() {
      if (S.isFollower) return 'follower';
      return S.trust >= 60 ? 'drawn' : S.trust >= 26 ? 'curious' : 'fanatic';
    }
    function checkStance() {
      if (S.isFollower) {
        if (S.stance !== 'follower') S.stance = 'follower';
        return;
      }
      const key = stanceFromTrust();
      if (key !== S.stance) {
        const prev = S.stance;
        S.stance = key;
        emit('stance', { npc: api.npc, from: prev, to: key });
      }
      const ready = S.trust >= TRUST_CONVERT;
      if (ready && !S.wantConvert) emit('readyConvert', { npc: api.npc });
      S.wantConvert = ready;
    }
    /** Add trust to a non-believer (0..100). Followers keep their own devotion economy. */
    function addTrust(points, why) {
      if (S.isFollower || !(points > 0)) return;
      S.trust = clamp(S.trust + points, 0, TRUST_MAX);
      S.lastGain = why;
      checkStance();
    }
    function addDevotion(delta, why) {
      if (!S.isFollower) { addTrust(delta * 40, why); return; }
      S.devotion = clamp(S.devotion + delta, 0, 1);
      S.lastGain = why;
    }
    /** Reward a fulfilled desire. Trust for strangers; devotion (+ a little Faith Points) for followers. */
    function fulfillDesire(gained, text) {
      const d = S.desire;
      if (!d) return;
      S.desirePath[d.type] = (S.desirePath[d.type] || 0) + 1;
      S.lastFulfilled = d;
      S.stealPending = false;
      S.desire = null;
      S.desireCooldown = (S.isFollower ? 28 : 16) + Math.random() * 14;
      let faithBonus = 0;
      if (S.isFollower) {
        S.devotion = clamp(S.devotion + 0.1, 0, 1);
        faithBonus = 2;
      } else {
        addTrust(gained, 'desire:' + d.type);
      }
      emit('desireDone', { npc: api.npc, desire: d, gained: Math.round(gained), text, faithBonus });
    }
    /** A pet was just given to this villager (claimed in main.js). Returns how they took it. */
    function onPetReceived(pet) {
      const kind = pet && pet.kind;
      const d = S.desire;
      if (!d || d.type !== 'pet') return { ok: false, reason: 'no-desire' };
      if (d.want === kind) {
        fulfillDesire(d.reward, `adores the ${kind} — exactly the pet they dreamed of!`);
        return { ok: true, exact: true };
      }
      if (d.accepts && d.accepts.includes(kind)) {
        fulfillDesire(subReward(d), `settles for the ${kind} (they had wished for a ${d.want}) — a smaller thank-you.`);
        return { ok: true, exact: false };
      }
      return { ok: false, reason: 'wrong-pet', wanted: d.want };
    }
    /** The god just cast a weather power (rain / storm / sunbeam): grant a matching wish at once. */
    function onWeather(key, isNight = false) {
      const d = S.desire;
      if (!weatherWishMatches(d, key, isNight)) return false;
      const text = d.want === 'sunbeamNight' ? 'sees sunlight break the dark of night — exactly as they wished!'
        : d.want === 'sunbeam' ? 'sees a sunbeam break through — exactly as they wished!'
        : d.want === 'storm' ? 'hears the storm roll in — exactly as they wished!'
        : 'feels the rain begin to fall — exactly as they wished!';
      fulfillDesire(d.reward, text);
      return true;
    }
    /** A home-cooked dish reached this villager (their own cooking or a neighbour's plate). */
    function onMealDish(dish) {
      const d = S.desire;
      if (!d || d.type !== 'meal' || !dish || d.dish !== dish) return false;
      fulfillDesire(d.reward, `finally tastes the ${dish} they were craving!`);
      return true;
    }
    /** The god hands over a fishing rod: the fisher's wish is fulfilled and they can fish the river. */
    function giveFishingRod() {
      if (S.hasRod) return { ok: false, reason: 'has' };
      S.hasRod = true;
      S.fishIn = 6 + Math.random() * 8;
      bumpReputation(0.03, 'gifted-a-rod');
      const d = S.desire;
      if (d && d.type === 'item' && d.want === 'rod') {
        fulfillDesire(d.reward, 'turns the new fishing rod over in their hands, beaming — the river calls again!');
      }
      return { ok: true };
    }
    // a good spot on the riverbank near the village, found once and cached (placeholder fishing)
    let fishSpotCache;
    function fishingSpot() {
      if (fishSpotCache !== undefined) return fishSpotCache;
      fishSpotCache = null;
      const R = world.river;
      if (!R || !R.samples) return null;
      const samples = R.samples;
      const cands = [];
      for (let i = 6; i < samples.length - 6; i += 4) {
        const a = samples[i - 3], b = samples[i + 3];
        const tx = b.x - a.x, tz = b.z - a.z; const tl = Math.hypot(tx, tz) || 1;
        const nx = -tz / tl, nz = tx / tl;
        for (const side of [-1, 1]) {
          const off = samples[i].hw + 2.1;
          const x = samples[i].x + nx * side * off, z = samples[i].z + nz * side * off;
          const dGreen = Math.hypot(x - VILLAGE.green.x, z - VILLAGE.green.z);
          if (dGreen > 58 || dGreen < 10) continue;
          if (Math.hypot(x, z) > 70) continue;
          let ok = true;
          for (const o of (world.walkObstacles || world.obstacles)) if (Math.hypot(x - o.x, z - o.z) < o.r + 0.6) { ok = false; break; }
          if (!ok) continue;
          cands.push({ x, z, d: dGreen, fx: -side * nx, fz: -side * nz });
        }
      }
      cands.sort((a, b) => a.d - b.d);
      for (const c of cands.slice(0, 14)) {
        const probe = nav.findPath(VILLAGE.green.x, VILLAGE.green.z, c.x, c.z, [], 0.46, 0.45);
        if (probe && probe.goal && Math.hypot(probe.goal.x - c.x, probe.goal.z - c.z) < 1.5) { fishSpotCache = c; break; }
      }
      return fishSpotCache;
    }

    /** Nudge a stranger with a shadowy wish to go through with it. */
    function nudgeDesire() {
      if (S.isFollower) return { ok: false, reason: 'follower' };
      if (S.banned) return { ok: false, reason: 'busy' };
      if (!S.revealed) return { ok: false, reason: 'hidden' };
      if (!S.desire || S.desire.type !== 'steal') return { ok: false, reason: 'nodrive' };
      if (S.autoSteal || S.stealPending || (S.task && S.task.type === 'steal') || (S.act && S.act.type === 'steal')) return { ok: false, reason: 'onway' };
      if (S.held || S.falling || S.wading) return { ok: false, reason: 'busy' };
      if (S.act && (S.act.type === 'sleep' || S.act.type === 'shelter' || S.act.type === 'convert')) return { ok: false, reason: S.act.type === 'sleep' ? 'asleep' : 'sheltering' };
      S.stealPending = true;
      if ((S.state === 'act' && S.act && (S.act.type === 'idle' || S.act.type === 'sit' || S.act.type === 'watch' || S.act.type === 'fireNight')) ||
          (S.state === 'walk' && S.task && (S.task.type === 'wander' || S.task.type === 'visit' || S.task.type === 'stroll'))) {
        enterThink(0.05);
      }
      return { ok: true };
    }

    function pickVillageSpot(env) {
      const evening = env && env.night > 0.22;
      for (let k = 0; k < 30; k++) {
        if (evening && Math.random() < 0.8) {
          const sp = env.village.spots[Math.floor(Math.random() * env.village.spots.length)];
          if (spotFree(sp.x, sp.z, 0.62)) return { x: sp.x, z: sp.z, sit: true };
        } else {
          const a = Math.random() * TAU, rr = 1.6 + Math.random() * 6.2;
          const x = VILLAGE.green.x + Math.cos(a) * rr, z = VILLAGE.green.z + Math.sin(a) * rr;
          if (spotFree(x, z, 0.62)) return { x, z, sit: false };
        }
      }
      return { x: home.door.x, z: home.door.z, sit: false };
    }

    function pickLog(env) {
      if (!env || !env.homestead) return null;
      // Only the logs that belong to this household: main.js gives a fallen log to
      // whoever was within sight of it when it landed (or first walked near it).
      let best = null, bd = 1e9;
      for (const l of env.homestead.logs) {
        if (l.state !== 'rest' || l.claimed || l.ownerId !== S.id) continue;
        const d = dist2(l.x, l.z);
        if (d < bd) { bd = d; best = l; }
      }
      return best;
    }

    /** A free spot out across the meadow / forest edge for an occasional stroll. */
    function pickStrollSpot() {
      for (let k = 0; k < 48; k++) {
        // a ring around the village and its forest edge — strolls stay near home
        const a = Math.random() * TAU;
        const rr = 9 + Math.random() * 24;
        const x = VILLAGE.center.x + Math.cos(a) * rr, z = VILLAGE.center.z + Math.sin(a) * rr;
        if (Math.hypot(x - VILLAGE.green.x, z - VILLAGE.green.z) < 8) continue; // out of the village itself
        if (Math.hypot(x, z) < 8 || Math.hypot(x, z) > 71) continue;            // inside the valley, clear of the plinth
        if (world.river && world.river.isNear(x, z, 1.4)) continue;
        if (!spotFree(x, z, 0.8)) continue;
        const route = nav.findPath(pos.x, pos.z, x, z, [], 0.46, 0.45);
        if (route.blocked) continue;
        if (Math.hypot(route.goal.x - x, route.goal.z - z) > 1.2) continue;
        return { x, z };
      }
      return null;
    }

    function idolSpot() {
      // a spot on the ring around the plinth, clear of obstacles and other pilgrims
      const base = 0.9 + index * 1.18;
      for (let k = 0; k < 8; k++) {
        const a = base + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.38;
        const rr = 4.5 + (index % 3) * 0.35;
        const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
        if (spotFree(x, z, 0.66)) return { x, z };
      }
      return { x: 2.4, z: 4.4 };
    }

    function makePreachTask(listener) {
      const lx = listener.pos.x, lz = listener.pos.z;
      let dx = pos.x - lx, dz = pos.z - lz;
      const d = Math.hypot(dx, dz);
      let tx = lx, tz = lz;
      if (d > 1e-3) {
        const ax = lx + (dx / d) * 2.35, az = lz + (dz / d) * 2.35;
        if (spotFree(ax, az, 0.5)) { tx = ax; tz = az; }
      }
      return { type: 'preach', listener, target: { x: tx, z: tz } };
    }

    // ---------------- choosing what to do ----------------
    function chooseTask(env) {
      const { wx, night, homestead, cattle, npcs: self } = env;
      const wet = wx.rain > 0.3 || wx.storm > 0.15;
      const tod = env.tod !== undefined ? env.tod : 12;
      const day = Number.isFinite(env.day) ? env.day : Math.floor((env.elapsed || 0) / 480);
      // banished villagers walk out to their spot beyond the green and stay there
      if (S.banned) {
        const ex = S.exile || { x: VILLAGE.green.x + 15, z: VILLAGE.green.z + 4 };
        return { type: 'exile', target: ex };
      }
      // a wild animal is after them: run away from it and keep running until it loses interest
      if (S.fleeT > 0 && S.fleeFrom) {
        let ax = pos.x - S.fleeFrom.x, az = pos.z - S.fleeFrom.z;
        let d = Math.hypot(ax, az);
        if (d < 0.2) { const a = Math.random() * TAU; ax = Math.cos(a); az = Math.sin(a); d = 1; }
        let tx = pos.x + (ax / d) * 12, tz = pos.z + (az / d) * 12;
        const tr = Math.hypot(tx, tz);
        if (tr > 74) { tx *= 74 / tr; tz *= 74 / tr; }
        return { type: 'flee', target: { x: tx, z: tz } };
      }
      // repeat offenders (and fanatical believers) slip off to steal on their own
      if (S.autoSteal) {
        if (village && village.shop && village.shop.till > 0) {
          return { type: 'steal', target: { x: SHOP.customer.x, z: SHOP.customer.z }, auto: true };
        }
        S.autoSteal = false;
      }
      if (S.carrying) {
        // the woodcutter sells his logs at the shop while it is open; otherwise they go on the home pile
        const shopNow = village && village.shop;
        if (S.role === 'woodcutter' && S.hasAxe && S.carrySell && shopOpenNow(tod) && shopNow && shopNow.till > 0) {
          return { type: 'sellWood', target: { x: SHOP.customer.x, z: SHOP.customer.z } };
        }
        return { type: 'deliverWood', target: { x: home.door.x, z: home.door.z } };
      }

      // ---- the shopkeepers: man the stall during their shift (the last survivor works all day) ----
      if (isShop && shopkeeperOnShift(api.npc, tod) && night < 0.55) {
        return { type: 'tendShop', target: { x: SHOP.seller.x, z: SHOP.seller.z } };
      }

      // a nudge (or an auto nudge) to preach comes before ordinary errands
      if (S.isFollower && S.preachPending) {
        const px = S.held ? S.holdX : pos.x, pz = S.held ? S.holdZ : pos.z;
        const l = self.nearestNonFollower(px, pz, 12);
        if (l) return makePreachTask(l);
        S.preachPending = false;
        emit('preachNoOne', api.npc);
      }

      // chosen to empty the abandoned shop (a previous thief, or someone with a thieving wish)
      if (S.lootPending) {
        const shopNow = village && village.shop;
        if (shopNow && shopNow.abandoned && shopNow.till > 0) {
          return { type: 'steal', target: { x: SHOP.customer.x, z: SHOP.customer.z }, loot: true };
        }
        S.lootPending = false;
      }
      // a nudged thief slips off to the shop (works day or night, as long as nobody watches the till)
      if (S.stealPending && !S.isFollower) {
        if (S.desire && S.desire.type === 'steal' && village && village.shop && village.shop.till > 0) {
          return { type: 'steal', target: { x: SHOP.customer.x, z: SHOP.customer.z } };
        }
        S.stealPending = false;
      }

      // weather & night: every villager has a hut to go inside; a few choose the campfire instead
      if (night > 0.55) {
        const fk = Math.floor((env.elapsed || 0) / 420);
        if (S.fireNightKey !== fk) {
          S.fireNightKey = fk;
          S.stayFire = Math.random() < 0.14;
        }
        if (S.stayFire) {
          const seats = (village && village.spots) || [];
          const seat = seats.length ? seats[(index * 2 + 1) % seats.length] : { x: VILLAGE.firepit.x + 1.6, z: VILLAGE.firepit.z + 0.3 };
          return { type: 'fireNight', target: { x: seat.x, z: seat.z } };
        }
        return { type: 'sleep', target: { x: home.sleep.x, z: home.sleep.z } };
      }
      if (wet && !isShop) return { type: 'shelter', target: { x: home.inside.x, z: home.inside.z } };

      // ---- owned animals: raise a shed / coop if they have none yet ----
      const needKind = needShedType(S, env);
      if (needKind) {
        const cost = needKind === 'coop' ? COOP_WOOD : SHED_WOOD;
        if (woodCount() < cost) borrowWoodFor(api.npc, cost - woodCount(), env);
        if (woodCount() >= cost && village && village.sheds[S.id] && village.sheds[S.id][needKind]) {
          const plot = village.sheds[S.id][needKind];
          return { type: 'buildShed', shedKind: needKind, target: { x: plot.knock.x, z: plot.knock.z } };
        }
        S.woodNeed = true; // short on logs: the wood-fetch below applies
      }

      if (S.hunger > FOOD_HUNGRY) {
        const goat = cattle.nearestReady(pos.x, pos.z, 70);
        if (goat) return { type: 'eat', cow: goat, target: { x: goat.pos.x, z: goat.pos.z } };
      }

      // ---- collect eggs / milk from their own animals ----
      const prod = cattle.nearestReadyFor ? cattle.nearestReadyFor(S.id, pos.x, pos.z, 90) : null;
      if (prod) return { type: 'collect', animal: prod, target: { x: prod.pos.x, z: prod.pos.z } };

      // ---- sell whatever they have made / caught at the shop (when open), else cook raw eggs/milk ----
      let sellableUnits = 0;
      for (const k of ITEM_KEYS) {
        let n = S.inv[k] || 0;
        if (k === 'fish') n = Math.max(0, n - Math.max(0, S.fishKeep || 0));
        sellableUnits += n;
      }
      const pantry = (S.inv.eggs || 0) + (S.inv.milk || 0);
      if (sellableUnits > 0 && !isShop) {
        const shopOpen = shopOpenNow(tod);
        const fishOnlyWaiting = pantry === 0 && (S.inv.fish || 0) > 0 && (S.inv.fish || 0) <= Math.max(0, S.fishKeep || 0);
        if (shopOpen && !fishOnlyWaiting) {
          // wait for a small catch before walking to market, otherwise sell what's there
          if (pantry >= 2 || S.inv.meals >= 1 || sellableUnits >= 2 || S.inv.clothes || S.inv.tool || S.inv.barrel || S.inv.pie) {
            return { type: 'sell', target: { x: SHOP.customer.x, z: SHOP.customer.z } };
          }
          if (sellableUnits > 0) return { type: 'sell', target: { x: SHOP.customer.x, z: SHOP.customer.z } };
        }
        if (pantry > 0 && S.inv.meals < 1) return { type: 'cook', target: cookSpot() };
      }

      // (logs owned by this household were already picked up above, before errands)

      // ---- every villager eats once a day: a home-cooked meal or food bought at the stall ----
      if (S.foodDay !== day && !S.carrying) {
        if ((S.inv.meals || 0) > 0) return { type: 'eatMeal', target: { x: home.door.x, z: home.door.z } };
        const shopFood = village && village.shop;
        if (shopFood && !shopFood.abandoned && shopOpenNow(tod)) {
          const st = shopFood.stock || {};
          const options = FOOD_ITEMS.filter((k) => (st[k] || 0) > 0 && S.coins >= ITEMS[k].buy).sort((a, b) => ITEMS[a].buy - ITEMS[b].buy);
          if (options.length) return { type: 'buyFood', target: { x: SHOP.customer.x, z: SHOP.customer.z } };
        }
      }

      // ---- a fisherman sometimes shares a fish with a neighbour they like ----
      if (S.shareFishPending) {
        if ((S.inv.fish || 0) > 0 && !S.fishSharedToday) {
          const other = pickFishShareTarget();
          if (other) return { type: 'shareFish', other, target: { x: other.pos.x, z: other.pos.z } };
        }
        S.shareFishPending = false;
      }

      // ---- any log that belongs to this household is fetched, needed or not ----
      // (they pick it up first and carry it home; it doesn't have to be for a building)
      if (!S.carrying) {
        const log = pickLog(env);
        if (log) {
          log.claimed = true;
          S.claimedLog = log;
          return { type: 'getWood', log, target: { x: log.x, z: log.z } };
        }
      }

      // ---- axes: the woodcutter fells one tree a day to sell its logs, then may chop one extra
      //      tree for his own firewood; other axe-bearers chop when short of firewood ----
      if (!S.carrying && S.hasAxe && env.forest && night < 0.55 && !wet) {
        const pro = S.role === 'woodcutter';
        let wantsChop = false, sell = false;
        if (pro) {
          if (S.lastChopDay !== day) { wantsChop = true; sell = true; }              // the day's 3-log sale tree
          else if (S.extraChopDay !== day && (S.woodNeed || woodCount() < 4)) { wantsChop = true; sell = false; } // personal extra
        } else if (S.woodNeed && S.extraChopDay !== day && woodCount() < 2) {
          wantsChop = true; sell = false;
        }
        if (wantsChop) {
          const pick = env.forest.nearestChop(pos.x, pos.z, pro ? 60 : 36, S.id);
          if (pick) {
            pick.tree.reservedBy = S.id;
            return { type: 'chopTree', tree: pick.tree, target: { x: pick.x, z: pick.z }, sell };
          }
        }
      }

      // ---- housing: build a cottage to rent out once there is enough put by ----
      if (S.house) {
        const plot = village && village.plots ? village.plots.find((p) => p.id === S.house.plotId) : null;
        if (!plot) { S.house = null; }
        else if (S.house.session === 0) {
          if (woodCount() < HUT_LOGS) borrowWoodFor(api.npc, Math.min(HUT_LOGS - woodCount(), 3), env);
          if (woodCount() >= HUT_LOGS && S.coins >= HUT_COINS && !wet) return { type: 'buildHouse', target: { x: plot.knock.x, z: plot.knock.z } };
          S.woodNeed = true;
        } else if (S.house.session < HUT_SESSIONS && !wet && !(S.house.wait > 0)) {
          return { type: 'buildHouse', target: { x: plot.knock.x, z: plot.knock.z } };
        }
      } else if (!S.tenant && S.coins >= HUT_COINS && village && village.plots && !wet) {
        const plot = village.plots.find((p) => !p.claimedBy);
        if (plot) {
          plot.claimedBy = S.id;
          plot.claimedName = S.name;   // painted on the plot's sign board while they build
          S.house = { plotId: plot.id, session: 0, wait: 0 };
          S.woodNeed = true;
          emit('housePlan', { npc: api.npc, plot });
        }
      }

      // ---- the villager's daily trade: each profession works once a day and sells its output ----
      const jobDef = (!isShop && S.role !== 'woodcutter' && S.role !== 'fisher') ? (JOBS[S.role] || JOBS.villager) : null;
      if (jobDef && S.workDay !== day && !S.carrying && night < 0.55 && !wet) {
        return { type: 'work', job: jobDef, target: jobSite(jobDef) };
      }

      // a fisherman with a rod slips off to the riverbank for the day's catch (up to 5 fish)
      if (S.hasRod && S.role === 'fisher' && S.fishCaughtToday < 5 && S.fishIn <= 0 && !wet && night < 0.35 && !S.carrying) {
        const sp = fishingSpot();
        if (sp) {
          S.fishIn = 12; // fallback cooldown while walking out; reset after the cast
          return { type: 'fish', target: { x: sp.x, z: sp.z }, fx: sp.fx, fz: sp.fz };
        }
        S.fishIn = 12;
      }

      if (S.isFollower) {
        // a follower's own devotional life, kept at home in the village
        if (!S.preachPending && S.sinceHomePray > HOME_PRAY_EVERY && S.sinceIdolPray > 24) {
          return { type: 'homePray', target: { x: home.knock.x, z: home.knock.z } };
        }
        if (S.sinceIdolPray > PILGRIM_EVERY && wx.rain < 0.3) {
          const sp = idolSpot();
          return { type: 'pilgrimage', target: sp };
        }
        const vs = pickVillageSpot(env);
        return { type: 'wander', target: { x: vs.x, z: vs.z }, sit: vs.sit };
      }

      // villagers: now and then they walk to the clearing to look at the idol
      if (S.visitIn <= 0 && !isShop) {
        const sp = WATCH_SPOTS[(index + (S.visits || 0)) % WATCH_SPOTS.length];
        S.visits = (S.visits || 0) + 1;
        return { type: 'visit', target: { x: sp.x, z: sp.z } };
      }
      // and every so often they take a stroll out into the meadow / forest edge,
      // which is how wood or a stray animal dropped far away gets discovered
      if (S.strollIn <= 0 && !wet && night < 0.45) {
        S.strollIn = 52 + Math.random() * 55;
        const sp = pickStrollSpot();
        if (sp) return { type: 'stroll', target: sp };
      }
      const vs = pickVillageSpot(env);
      return { type: 'wander', target: { x: vs.x, z: vs.z }, sit: vs.sit };
    }

    /** A village neighbour this fisherman likes (strongest bond, else nearest) to share a fish with. */
    function pickFishShareTarget() {
      let best = null, bestScore = -1e9;
      for (const n of npcs) {
        if (n === api.npc) continue;
        const d = n.debug;
        if (!d || d.dead || d.banned || d.held || d.falling || d.wading || d.script) continue;
        if (n.group && n.group.visible === false) continue;
        if (d.act && (d.act.type === 'sleep' || d.act.type === 'shelter')) continue;
        const dist = Math.hypot(n.pos.x - pos.x, n.pos.z - pos.z);
        if (dist > 44) continue;
        const bond = (S.bonds && S.bonds[n.id]) || 0;
        const score = bond * 12 - dist * 0.25 + (n.isFollower ? 1 : 0);
        if (score > bestScore) { bestScore = score; best = n; }
      }
      return best;
    }

    /** One landed fish: counts toward the daily 5, first one kept (and eaten), sometimes sets up sharing. */
    function catchOneFish(env) {
      if (S.role !== 'fisher' || S.fishCaughtToday >= 5) return false;
      S.fishCaughtToday += 1;
      S.inv.fish = (S.inv.fish || 0) + 1;
      if ((S.fishKeep || 0) < 1) {
        S.fishKeep = 1; // keep the first fish for themselves — it is their meal for the day
        const envDay = (env && Number.isFinite(env.day)) ? env.day : Math.floor(((env && env.elapsed) || 0) / 480);
        if (S.foodDay !== envDay) {
          S.hunger = Math.max(0.05, (S.hunger || 0) - FOOD_HUNGER_RELIEF);
          S.foodDay = envDay;
          emit('ateFood', { npc: api.npc, item: 'fresh fish', price: 0 });
        }
      }
      if (!S.fishSharedToday && !S.shareFishPending && Math.random() < 0.32) S.shareFishPending = true;
      if (S.isFollower) addDevotion(0.012, 'fish'); else addTrust(1, 'fish');
      emit('fishCaught', { npc: api.npc, caughtToday: S.fishCaughtToday, fish: S.inv.fish, pendingShare: S.shareFishPending });
      return true;
    }

    /** Somewhere sensible (and unobstructed) to do this trade's daily work. */
    function jobSite(job) {
      const freeAt = (x, z) => {
        if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
        if (Math.hypot(x, z) > 71 || Math.hypot(x, z) < 3.8) return false;
        if (world.river && world.river.isNear(x, z, 0.5)) return false;
        for (const o of (world.walkObstacles || world.obstacles)) {
          if (Math.hypot(x - o.x, z - o.z) < o.r + 0.42) return false;
        }
        return true;
      };
      if (job.site === 'shop') return { x: SHOP.customer.x, z: SHOP.customer.z };
      if (job.site === 'green') {
        const gx = VILLAGE.green.x, gz = VILLAGE.green.z;
        for (let k = 0; k < 16; k++) {
          const a = (index * 0.7) + k * 0.42;
          const x = gx + Math.cos(a) * 4.8, z = gz + Math.sin(a) * 4.8;
          if (freeAt(x, z)) return { x, z };
        }
      }
      if (freeAt(home.knock.x, home.knock.z)) return { x: home.knock.x, z: home.knock.z };
      for (let k = 0; k < 16; k++) {
        const a = k * 0.42;
        const x = home.door.x + Math.cos(a) * 2.0, z = home.door.z + Math.sin(a) * 2.0;
        if (freeAt(x, z)) return { x, z };
      }
      return { x: home.door.x, z: home.door.z };
    }

    function cookSpot() {
      const a = COOK_ANGLES[index % COOK_ANGLES.length];
      return { x: VILLAGE.firepit.x + Math.sin(a) * 1.62, z: VILLAGE.firepit.z + Math.cos(a) * 1.62 };
    }

    function startTask(task, env) {
      if (!task) { enterThink(0.4); return; }
      const wantsIn = task.type === 'shelter' || task.type === 'sleep';
      const insideNow = Math.hypot(pos.x - home.inside.x, pos.z - home.inside.z) < 0.9;
      S.task = task; S.state = 'walk'; S.leg = null;
      S.paused = false; S.blockedT = 0; S.stuck = 0;
      S.lastCheck.x = pos.x; S.lastCheck.z = pos.z;
      S.activity = '';
      if (insideNow && !wantsIn) {
        // leave through the doorway first
        S.leg = 'outDoor'; task.realTarget = task.target; task.target = { x: home.door.x, z: home.door.z };
        S.path = [{ x: task.target.x, z: task.target.z }]; S.pathI = 0; S.navGoal = { x: task.target.x, z: task.target.z };
        S.wpIdx = -1; S.wpBestD = Infinity; S.wpT = 0;
      } else if (!insideNow && wantsIn) {
        S.leg = 'toDoor'; task.target = { x: home.door.x, z: home.door.z };
        planPath(env);
      } else {
        planPath(env);
      }
      playWalk();
    }

    const TASK_WORDS = {
      getWood: 'fetching firewood', deliverWood: 'carrying firewood home', eat: 'to the animals',
      shelter: 'hurrying home from the rain', sleep: 'going to bed', homePray: 'to pray',
      pilgrimage: 'on a pilgrimage', preach: 'to preach', visit: 'to see the idol', wander: 'strolling home',
      buildShed: 'to build a shelter for the animals', collect: 'to tend their animals', sell: 'to the shop',
      chopTree: 'off to fell a tree', sellWood: 'carrying a log to the shop',
      cook: 'to cook a meal', share: 'to share a meal', tendShop: 'to the stall',
      fireNight: 'to the campfire', buildHouse: 'to build a cottage', stroll: 'wandering the meadow',
      steal: 'sneaking toward the shop', fish: 'to the river to fish', shareFish: 'to share a fish with a friend',
      work: 'to work at their trade', buyFood: 'to buy food at the stall', eatMeal: 'to eat a meal',
      exile: 'walking into exile', flee: 'fleeing a wild beast',
    };

    function startArrivalAct(task, env) {
      const a = (type, dur, clip, opts) => {
        S.state = 'act';
        S.act = { type, t: 0, dur, clip, ...(opts && opts.extra ? opts.extra : {}) };
        anim.play(clip, { fade: 0.22, loop: opts && opts.loop !== undefined ? opts.loop : false, clampEnd: opts && opts.clampEnd !== undefined ? opts.clampEnd : true, timeScale: opts && opts.timeScale ? opts.timeScale : 1, restart: true });
      };
      if (task.type === 'getWood') {
        face(task.log.x, task.log.z);
        a('pickWood', Math.min(1.2, Math.max(0.82, anim.duration('PickUp') - 0.1)), 'PickUp');
      } else if (task.type === 'deliverWood') {
        face(home.x, home.z);
        a('stackWood', 1.3, 'Interact');
      } else if (task.type === 'eat') {
        face(task.cow.pos.x, task.cow.pos.z);
        a('eat', 2.0, 'Use_Item');
      } else if (task.type === 'shelter') {
        S.targetYaw = home.yaw; // look back out through the door
        a('shelter', 0.2, 'Idle', { loop: true });
      } else if (task.type === 'sleep') {
        S.targetYaw = home.yaw + 0.35;
        a('sleep', 0.2, 'Sit_Floor_Idle', { loop: true });
      } else if (task.type === 'homePray') {
        face(0, 0);
        S.praying = true;
        a('prayHome', 5.0, 'Spellcast_Raise', { loop: true, clampEnd: false, timeScale: 0.92 });
      } else if (task.type === 'pilgrimage') {
        face(0, 0);
        S.praying = true;
        a('prayIdol', 6.0, 'Spellcast_Raise', { loop: true, clampEnd: false, timeScale: 0.9 });
      } else if (task.type === 'fireNight') {
        face(VILLAGE.firepit.x, VILLAGE.firepit.z);
        a('fireNight', 60, 'Sit_Floor_Idle', { loop: true, clampEnd: false });
      } else if (task.type === 'buildHouse') {
        const plot = village && village.plots ? village.plots.find((p) => p.id === (S.house && S.house.plotId)) : null;
        if (plot) face(plot.x, plot.z);
        a('buildHouse', 4.2, 'Interact', { loop: true, clampEnd: false, timeScale: 1.1 });
      } else if (task.type === 'collect') {
        face(task.animal.pos.x, task.animal.pos.z);
        a('collect', 1.9, 'Use_Item');
      } else if (task.type === 'sell') {
        face(SHOP.x, SHOP.z);
        a('sell', 2.4, 'Interact');
      } else if (task.type === 'sellWood') {
        face(SHOP.x, SHOP.z);
        a('sellWood', 1.7, 'Interact');
      } else if (task.type === 'chopTree') {
        if (task.tree) face(task.tree.x, task.tree.z);
        a('chopTree', 16, '1H_Melee_Attack_Chop', { loop: true, clampEnd: false, timeScale: 1.15, extra: { nextSwing: 0.2, strikeAt: 0, sell: !!task.sell, timerStarted: false } });
      } else if (task.type === 'cook') {
        face(VILLAGE.firepit.x, VILLAGE.firepit.z);
        a('cook', 3.0, 'Interact');
      } else if (task.type === 'share') {
        if (task.other) face(task.other.pos.x, task.other.pos.z);
        a('share', 1.9, 'Interact');
      } else if (task.type === 'buildShed') {
        const plot = village && village.sheds[S.id] && village.sheds[S.id][task.shedKind];
        if (plot) face(plot.x, plot.z);
        a('buildShed', 3.8, 'Interact', { loop: true, clampEnd: false, timeScale: 1.15 });
      } else if (task.type === 'tendShop') {
        S.targetYaw = SHOP.yaw; // face the customers across the counter
        a('tendShop', 3600, 'Idle', { loop: true, clampEnd: false });
      } else if (task.type === 'steal') {
        face(SHOP.x, SHOP.z);
        S.stealCaughtBy = null;
        S.stealAuto = !!task.auto;
        S.stealLoot = !!task.loot || !!(village && village.shop && village.shop.abandoned);
        a('steal', 2.4, 'Interact', { loop: true, clampEnd: false, timeScale: 1.1 });
      } else if (task.type === 'exile') {
        // banished: settle on the spot beyond the village and keep watch on it from afar
        face(VILLAGE.green.x, VILLAGE.green.z);
        const clip = env && env.night > 0.5 ? 'Sit_Floor_Idle' : 'Idle';
        a('exiled', 9.0 + Math.random() * 6.0, clip, { loop: true, clampEnd: false });
      } else if (task.type === 'preach') {
        // walk up, start a conversation — the listener decides whether to stop and listen
        S.preaching = true;
        S.preachPending = false;
        const l = task.listener;
        const when = env && Number.isFinite(env.elapsed) ? env.elapsed : lastSimTime;
        let res = { listen: false, reason: 'gone' };
        if (l && l.beginListen && l.group && l.group.visible !== false) res = l.beginListen(api.npc, when);
        if (l && l.pos) S.targetYaw = Math.atan2(l.pos.x - pos.x, l.pos.z - pos.z);
        const listened = !!res.listen;
        a('preach', listened ? PREACH_TALK_FOR + 0.3 : 2.2, 'Spellcast_Long', {
          loop: true, clampEnd: false, timeScale: 0.95,
          extra: { pulses: 0, listener: l || null, listened },
        });
        emit('preachStart', { preacher: api.npc, listener: l || null, accepted: listened, reason: res.reason });
        if (!listened) emit('preachIgnored', { preacher: api.npc, listener: l || null, reason: res.reason });
        // pestering wears down the preacher's standing: a second sermon to the same
        // listener inside the memory window is already nagging, a brush-off worse
        if (l && l.debug) {
          const rec = (l.debug.preachLog || []).length;
          if (rec >= 2) bumpReputation(-0.035, 'pestering');
        }
        if (!listened) bumpReputation(-0.015, 'brushed-off');
      } else if (task.type === 'fish') {
        S.targetYaw = Math.atan2(task.fx || 0, task.fz || 1);
        S.fishing = true;
        a('fishing', 85.0, 'Interact', { loop: true, clampEnd: false, timeScale: 0.78, extra: { nextCatch: 3.5 } });
        if (!S.fishFirst) { S.fishFirst = true; emit('fishFirst', { npc: api.npc }); }
      } else if (task.type === 'shareFish') {
        if (task.other) face(task.other.pos.x, task.other.pos.z);
        a('shareFish', 1.9, 'Use_Item');
      } else if (task.type === 'work') {
        const job = task.job || JOBS.villager;
        a('work', job.dur || 10, job.clip || 'Interact', { loop: true, clampEnd: false, timeScale: 1.05 });
      } else if (task.type === 'eatMeal') {
        face(home.x, home.z);
        a('eatMeal', 2.2, 'Use_Item');
      } else if (task.type === 'buyFood') {
        face(SHOP.x, SHOP.z);
        a('buyFood', 1.8, 'Interact');
      } else if (task.type === 'visit') {
        face(0, 0);
        a('watch', WATCH_FOR, 'Idle', { loop: true, clampEnd: false });
        emit('visitStart', api.npc);
      } else if (task.sit) {
        face(VILLAGE.firepit.x, VILLAGE.firepit.z);
        a('sit', 5.0 + Math.random() * 4.0, 'Sit_Floor_Idle', { loop: true, clampEnd: false });
      } else if (task.type === 'flee') {
        // catch a breath, then bolt again while the beast is still after them
        a('idle', 0.35 + Math.random() * 0.45, 'Idle', { loop: true });
      } else {
        a('idle', 1.6 + Math.random() * 2.6, 'Idle', { loop: true, clampEnd: false });
      }
    }

    function finishAct(env) {
      const act = S.act, task = S.task;
      if (!act) return;
      if (act.type === 'pickWood') {
        const log = task && task.log;
        if (log && env.homestead.takeLog(log)) {
          S.carrying = true;
          S.carrySell = !!(S.hasAxe && S.role === 'woodcutter' && log.sellBatch);
          S.carryingSellDay = S.carrySell ? (Number.isFinite(Number(log.sellDay)) ? Number(log.sellDay) : S.batchDay) : -1;
          S.claimedLog = null;
          emit('pickupWood', api.npc);
        } else {
          if (log) log.claimed = false;
          S.claimedLog = null;
          S.carrySell = false; S.carryingSellDay = -1;
        }
        enterThink(0.1);
      } else if (act.type === 'sellWood') {
        const shop = village && village.shop;
        let happy = null;
        if (shop && S.carrying) {
          const paid = Math.min(WOOD_PRICE, Math.max(0, Math.floor(shop.till)));
          if (paid > 0) {
            shop.till -= paid;
            S.coins += paid;
            const stock = shop.stock || (shop.stock = { log: 0, fish: 0, eggs: 0, milk: 0 });
            stock.log = (stock.log || 0) + 1;
            shop.wood = stock.log;
            bumpReputation(0.01, 'sold-wood');
            emit('saleWood', { npc: api.npc, paid, coins: S.coins });
            // quick-sale challenge: sell every log of the day's tree in under 30 s from the first cut
            if (S.carrySell && S.batchDay >= 0 && S.carryingSellDay === S.batchDay) {
              S.batchSold = (S.batchSold || 0) + 1;
              if (S.batchSold >= S.batchSize) {
                const nowT = (env && Number.isFinite(env.elapsed)) ? env.elapsed : lastSimTime;
                const secs = Math.max(0, nowT - S.batchStart);
                S.batchDay = -1; S.batchSold = 0; S.quickSaleStart = 0;
                if (secs < 30) {
                  if (S.isFollower) addDevotion(0.15, 'quick-sale'); else addTrust(10, 'quick-sale');
                  bumpReputation(0.05, 'quick-sale');
                  happy = { seconds: secs };
                  emit('woodcutterHappy', { npc: api.npc, seconds: secs, devotion: S.isFollower ? 0.15 : 0, trust: S.isFollower ? 0 : 10 });
                }
              }
            }
          }
        }
        S.carrying = false; S.carrySell = false; S.carryingSellDay = -1;
        if (happy) {
          // beaming: a little cheer in place before getting back to it
          S.state = 'act'; S.task = null; S.path = null; S.leg = null; S.navGoal = null;
          S.act = { type: 'cheer', t: 0, dur: 1.8, clip: 'Cheer' };
          anim.play('Cheer', { fade: 0.18, loop: false, clampEnd: true, restart: true });
        } else {
          enterThink(0.35);
        }
      } else if (act.type === 'chopTree') {
        const tr = task && task.tree;
        if (tr && tr.reservedBy === S.id) tr.reservedBy = null;
        enterThink(0.9); // let the felled logs settle before gathering them
      } else if (act.type === 'stackWood') {
        S.carrying = false; S.carrySell = false; S.carryingSellDay = -1;
        S.woodNeed = false; S.woodT = 0; S.woodIn = 70 + Math.random() * 26;
        home.addWood();
        repayWoodDebts(api.npc, env);
        if (S.isFollower) addDevotion(0.07, 'wood'); else addTrust(3, 'wood');
        bumpReputation(0.03, 'firewood'); // a helpful hand around the village
        emit('wood', { npc: api.npc, x: pos.x, z: pos.z });
        enterThink(0.5);
      } else if (act.type === 'eat') {
        if (task && task.cow) env.cattle.tend(task.cow);
        S.hunger = 0.05;
        if (S.isFollower) addDevotion(0.09, 'eat'); else addTrust(4, 'eat');
        emit('eat', { npc: api.npc, cow: task && task.cow });
        enterThink(0.5);
      } else if (act.type === 'prayHome') {
        S.praying = false;
        S.sinceHomePray = 0;
        addDevotion(0.075, 'pray');
        emit('pray', { npc: api.npc, atHome: true });
        enterThink(0.35);
      } else if (act.type === 'prayIdol') {
        S.praying = false;
        S.sinceIdolPray = 0;
        addDevotion(0.11, 'pray');
        emit('pray', { npc: api.npc, atHome: false });
        enterThink(0.35);
      } else if (act.type === 'listen') {
        // the conversation lands: a personal nudge of trust (only this listener!)
        if (!S.isFollower) {
          const st = S.stance;
          const base = st === 'fanatic' ? 4.2 : st === 'curious' ? 3.0 : 1.8;
          const pts = base + Math.random() * 1.1;
          if (st === 'fanatic' && !S.scoffed) { S.scoffed = true; emit('scoff', api.npc); }
          addTrust(pts, 'listen');
          emit('listenDone', { npc: api.npc, preacher: act.preacherRef || null, pts });
        }
        enterThink(0.3 + Math.random() * 0.35);
      } else if (act.type === 'preach') {
        S.preaching = false;
        S.preachCooldown = 8;
        if (act.listened) addDevotion(0.03, 'preach');
        emit('preachEnd', api.npc, { listened: !!act.listened });
        enterThink(0.4);
      } else if (act.type === 'fishing') {
        S.fishing = false;
        S.fishIn = S.fishCaughtToday >= 5 ? 99999 : 14 + Math.random() * 10;
        emit('fished', { npc: api.npc });
        enterThink(0.4);
      } else if (act.type === 'shareFish') {
        const other = task && task.other;
        if (other && other.debug && !other.debug.dead && (S.inv.fish || 0) > 0) {
          const oS = other.debug;
          S.inv.fish -= 1;
          if ((S.fishKeep || 0) > 0) S.fishKeep -= 1; // shared their own share
          S.fishSharedToday = true;
          oS.hunger = Math.max(0.05, (oS.hunger || 0) - FOOD_HUNGER_RELIEF);
          // a shared fish is a meal for the neighbour too
          const envDay = (env && Number.isFinite(env.day)) ? env.day : Math.floor(((env && env.elapsed) || 0) / 480);
          if (oS.foodDay !== envDay) oS.foodDay = envDay;
          const b = (S.bonds[other.id] || 0) + 1;
          S.bonds[other.id] = b;
          if (oS.bonds) oS.bonds[S.id] = (oS.bonds[S.id] || 0) + 1;
          bumpReputation(0.02, 'shared-fish');
          emit('fishShared', { npc: api.npc, other, name: S.name, otherName: other.name || 'a neighbour' });
        }
        S.shareFishPending = false;
        enterThink(0.45);
      } else if (act.type === 'convert') {
        finishConvert();
      } else if (act.type === 'collect') {
        const an = task && task.animal;
        if (an) {
          env.cattle.tend(an);
          const cfg = an.cfg;
          if (cfg.produce === 'egg') S.inv.eggs += cfg.amount || 1;
          else S.inv.milk += cfg.amount || 1;
          if (S.isFollower) addDevotion(0.03, 'collect'); else addTrust(1.5, 'collect');
          emit('collect', { npc: api.npc, kind: an.kind, produce: cfg.produce });
        }
        enterThink(0.35);
      } else if (act.type === 'sell') {
        const shop = village && village.shop;
        if (shop && !shop.abandoned) {
          const stock = shop.stock || (shop.stock = {});
          for (const k of ITEM_KEYS) if (!Number.isFinite(Number(stock[k]))) stock[k] = 0;
          let left = Math.max(0, Math.floor(shop.till || 0));
          const sold = {};
          let paid = 0;
          // pay for the most valuable goods first (keeps the till fair when it is short)
          // food first (so the shelves fill for the daily meal), then the most valuable goods
          const order = [...ITEM_KEYS].sort((a, b) => ((ITEMS[b].food ? 1 : 0) - (ITEMS[a].food ? 1 : 0)) || (ITEMS[b].sell - ITEMS[a].sell));
          for (const k of order) {
            let n = S.inv[k] || 0;
            if (k === 'fish') n = Math.max(0, n - Math.max(0, S.fishKeep || 0));
            if (n <= 0) continue;
            const price = ITEMS[k].sell;
            const can = Math.min(n, Math.floor(left / price));
            if (can > 0) {
              sold[k] = can; paid += can * price; left -= can * price;
              S.inv[k] -= can;
              stock[k] = (stock[k] || 0) + can;
            }
          }
          if (paid > 0) {
            shop.till -= paid;
            S.coins += paid;
            shop.wood = stock.log || 0;
            if (S.isFollower) addDevotion(0.02, 'sell'); else addTrust(1, 'sell');
            emit('sale', { npc: api.npc, paid, sold });
          }
        }
        enterThink(0.45);
      } else if (act.type === 'work') {
        const job = (task && task.job) || JOBS.villager;
        const envDay = (env && Number.isFinite(env.day)) ? env.day : Math.floor(((env && env.elapsed) || 0) / 480);
        S.workDay = envDay;
        if (job.wageFromTill) {
          // service trades (the carter) are paid a wage straight from the stall's till
          const shop = village && village.shop;
          const paid = shop ? Math.min(job.wageFromTill, Math.max(0, Math.floor(shop.till || 0))) : 0;
          if (shop && paid > 0) { shop.till -= paid; S.coins += paid; shop.wood = (shop.stock && shop.stock.log) || shop.wood || 0; }
          bumpReputation(0.01, 'carter');
          emit('worked', { npc: api.npc, role: S.role, paid, items: {} });
        } else {
          const out = {};
          for (const [item, n] of Object.entries(job.outputs || {})) {
            if (!ITEMS[item] || !(n > 0)) continue;
            S.inv[item] = (S.inv[item] || 0) + n;
            out[item] = n;
          }
          if (S.isFollower) addDevotion(0.015, 'work'); else addTrust(1, 'work');
          emit('worked', { npc: api.npc, role: S.role, paid: 0, items: out });
        }
        enterThink(0.4);
      } else if (act.type === 'eatMeal') {
        const envDay = (env && Number.isFinite(env.day)) ? env.day : Math.floor(((env && env.elapsed) || 0) / 480);
        if ((S.inv.meals || 0) > 0) {
          S.inv.meals -= 1;
          if (!S.inv.meals) S.inv.dish = null;
          S.hunger = Math.max(0.05, (S.hunger || 0) - FOOD_HUNGER_RELIEF);
          S.foodDay = envDay;
          emit('ateFood', { npc: api.npc, item: 'home meal', price: 0 });
        }
        enterThink(0.35);
      } else if (act.type === 'buyFood') {
        const shop = village && village.shop;
        const envDay = (env && Number.isFinite(env.day)) ? env.day : Math.floor(((env && env.elapsed) || 0) / 480);
        if (shop && !shop.abandoned && S.foodDay !== envDay) {
          const stock = shop.stock || {};
          const options = FOOD_ITEMS.filter((k) => (stock[k] || 0) > 0 && S.coins >= ITEMS[k].buy).sort((a, b) => ITEMS[a].buy - ITEMS[b].buy);
          if (options.length) {
            const key = options[0]; // the affordable staple
            const price = ITEMS[key].buy;
            shop.till = (shop.till || 0) + price;
            S.coins -= price;
            stock[key] -= 1;
            S.hunger = Math.max(0.05, (S.hunger || 0) - FOOD_HUNGER_RELIEF);
            S.foodDay = envDay;
            if (S.isFollower) addDevotion(0.008, 'meal-bought'); else addTrust(0.5, 'meal-bought');
            emit('boughtFood', { npc: api.npc, item: key, price });
          }
        }
        enterThink(0.4);
      } else if (act.type === 'cook') {
        let used = null;
        if (S.inv.eggs > 0) { S.inv.eggs -= 1; used = 'egg'; }
        else if (S.inv.milk > 0) { S.inv.milk -= 1; used = 'milk'; }
        else { enterThink(0.3); return; }
        const dish = DISH_FROM_PRODUCE[used];
        S.inv.meals += 1;
        S.inv.dish = dish;
        bumpReputation(0.015, 'cooking');
        emit('cook', { npc: api.npc, dish });
        onMealDish(dish); // the cook tastes their own dish — may satisfy a craving
        const other = nearestOtherForMeal(api.npc);
        if (other) startTask({ type: 'share', other, dish, target: { x: other.pos.x, z: other.pos.z } }, env);
        else enterThink(0.4);
      } else if (act.type === 'share') {
        const other = task && task.other;
        if (other && S.inv.meals > 0) {
          S.inv.meals -= 1;
          const dish = (task && task.dish) || S.inv.dish || null;
          if (S.inv.meals <= 0) S.inv.dish = null;
          const oS = other.debug;
          oS.hunger = Math.max(0.05, oS.hunger - 0.35);
          S.bonds[other.id] = (S.bonds[other.id] || 0) + 1;
          if (oS.bonds) oS.bonds[S.id] = (oS.bonds[S.id] || 0) + 1;
          if (other.isFollower) other.devotion = clamp(other.devotion + 0.01, 0, 1);
          else if (other.addTrustPts) other.addTrustPts(1.5, 'meal');
          if (other.onMealDish && dish) other.onMealDish(dish); // a shared dish can satisfy their craving
          if (S.isFollower) addDevotion(0.01, 'share'); else addTrust(0.75, 'share');
          bumpReputation(0.05, 'shared-meal'); // generous with food — neighbours remember
          emit('meal', { cook: api.npc, eater: other, dish });
        }
        enterThink(0.4);
      } else if (act.type === 'steal') {
        S.stealPending = false;
        S.lootPending = false;
        const d = S.desire;
        const shop = village && village.shop;
        const auto = !!S.stealAuto;
        const loot = !!S.stealLoot;
        S.stealAuto = false;
        S.stealLoot = false;
        const caughtBy = S.stealCaughtBy || null;
        S.stealCaughtBy = null;
        // being caught: reputation drops, the town grows wary, and the thief's feelings
        // about your faith turn — a stranger starts to despise it, a believer turns fanatic
        const fail = (catcher) => {
          bumpReputation(-0.4, 'caught-stealing');
          S.offences = (S.offences || 0) + 1;
          S.caughtCount = (S.caughtCount || 0) + 1;
          S.suspicion = clamp((S.suspicion || 0) + 0.55, 0, 1);
          townVigilance = clamp(townVigilance + 0.22, 0, 1);
          if (S.isFollower) {
            S.devotion = clamp(S.devotion + 0.08, 0, 1);   // more fanatical, not less
            S.zeal = (S.zeal || 0) + 1;
          } else {
            S.despise = 1;                                  // despises the religion now
            S.trust = clamp(S.trust - 18, 0, TRUST_MAX);
            checkStance();
          }
          dropStealDesire();
          emit('theftFail', { npc: api.npc, reason: 'caught', catcher: catcher || 'the shopkeeper', offences: S.offences });
          maybeBan();
        };
        // a successful theft (desire, habit or looting the abandoned shop): the coins move,
        // and the thief is now a person who has done a malicious act — more thefts may follow
        const succeed = (take, text, looted = false) => {
          shop.till -= take;
          S.coins += take;
          S.shopThefts = (S.shopThefts || 0) + 1;
          S.offences = (S.offences || 0) + 1;
          S.suspicion = clamp((S.suspicion || 0) + 0.06, 0, 1);
          if (looted) { shop.looted = true; shop.lootedBy = S.name; shop.lootedAt = lastSimTime; }
          emit('theft', { npc: api.npc, coins: take, auto, looted: !!looted });
          if (d && d.type === 'steal') fulfillDesire(d.reward, text);
          maybeBan();
        };
        if (caughtBy) {
          fail(caughtBy.name);
        } else if (!shop || shop.till <= 0) {
          dropStealDesire();
          emit('theftFail', { npc: api.npc, reason: 'empty' });
        } else if (loot || shop.abandoned) {
          // the shop has no keeper left: everything inside goes
          const take = Math.floor(shop.till);
          succeed(take, `clears out the abandoned shop — ${take} coin${take === 1 ? '' : 's'} in all.`, true);
        } else if (d && d.type === 'steal') {
          // one last look before the coins leave the till — a returning shopkeeper catches them
          const watcher = findWatcher();
          if (watcher) {
            fail(watcher.name);
          } else {
            const take = Math.min(d.coins, Math.floor(shop.till));
            succeed(take, `slips ${take} coin${take === 1 ? '' : 's'} out of the shop till unseen.`);
          }
        } else {
          // autonomous theft (no wish — just a bad habit): a handful of coins
          const watcher = findWatcher();
          if (watcher) {
            fail(watcher.name);
          } else {
            const take = Math.min(6 + Math.floor(Math.random() * 5), Math.floor(shop.till));
            succeed(take, '');
          }
        }
        enterThink(0.4);
      } else if (act.type === 'buildShed') {
        const kind = task ? task.shedKind : 'shed';
        const cost = kind === 'coop' ? COOP_WOOD : SHED_WOOD;
        const built = village && village.sheds[S.id] && village.sheds[S.id][kind];
        if (built && !built.built && woodCount() >= cost) {
          hut.setWood(Math.max(0, hut.woodCount - cost));
          const sh = village.buildShed(S.id, kind);
          if (sh && env.cattle && env.cattle.refreshShelter) env.cattle.refreshShelter(S.id, kind, { x: sh.front.x, z: sh.front.z, roam: 1.6 });
          S.woodNeed = false; S.woodT = 0; S.woodIn = 75 + Math.random() * 25;
          if (S.isFollower) addDevotion(0.05, 'shed'); else addTrust(2, 'shed');
          emit('shed', { npc: api.npc, kind });
        }
        enterThink(0.45);
      } else if (act.type === 'buildHouse') {
        const plot = S.house && village && village.plots ? village.plots.find((p) => p.id === S.house.plotId) : null;
        if (plot && S.house) {
          S.house.session += 1;
          hut.setWood(Math.max(0, woodCount() - 2));
          if (S.house.session >= HUT_SESSIONS) {
            S.coins = Math.max(0, S.coins - HUT_COINS);
            const newHut = village.addHutFromPlot(plot.id);
            if (newHut) {
              newHut.landlordId = S.id;
              newHut.finishedAt = env.elapsed || 0;
              newHut.setWood(Math.min(2, woodCount()));
              emit('houseBuilt', { npc: api.npc, hut: newHut });
            }
            S.house = null;
          } else {
            village.plotStage(plot.id, S.house.session);
            if (S.house.session === 1) {
              blockAllNav(plot.x, plot.z, HUT_KEEPOUT + 0.4);
              emit('houseStep', { npc: api.npc, session: 1, plot });
            } else emit('houseStep', { npc: api.npc, session: S.house.session, plot });
            S.house.wait = 20; // takes time: a rest between work sessions
          }
        }
        enterThink(0.5);
      } else if (act.type === 'watch') {
        S.visitIn = 24 + Math.random() * 22 + index * 2;
        enterThink(0.3);
      } else {
        if (act.type === 'sleep' || act.type === 'shelter') { S.praying = false; }
        enterThink(0.25 + Math.random() * 0.3);
      }
    }

    // ---------------- belief ----------------
    function scoff() {
      if (S.scoffed) return;
      S.scoffed = true;
      emit('scoff', api.npc);
    }
    const CONVERTIBLE_STATE = () => !S.held && !S.falling && !S.wading && !S.carrying && !S.script && !S.banned &&
      !(S.act && (S.act.type === 'preach' || S.act.type === 'convert' || S.act.type === 'pickWood'));
    function finishConvert() {
      S.isFollower = true;
      S.wantConvert = false;
      S.stance = 'follower';
      S.devotion = 0.7;             // a new believer's starting devotion
      S.trust = TRUST_MAX;
      S.revealed = true;
      S.stealPending = false;
      if (!S.trait) S.trait = traitForCounts(S.desirePath);
      S.autoPreachIn = 24 + Math.random() * 20;
      S.visitIn = 9999;
      S.desire = null;
      S.desireCooldown = 14 + Math.random() * 12;
      mark.visible = true;
      emit('convert', api.npc);
      enterThink(0.9);
    }
    function startConvert() {
      cancelTask();
      S.state = 'act';
      S.act = { type: 'convert', t: 0, dur: 3.6, clip: 'Spellcast_Raise' };
      face(0, 0);
      anim.play('Spellcast_Raise', { fade: 0.3, loop: true, clampEnd: false, timeScale: 0.85, restart: true });
      emit('convertStart', api.npc);
    }

    // ---------------- per-frame walking ----------------
    function walkUpdate(dt, env) {
      const task = S.task;
      if (!task) { enterThink(0.2); return; }
      const legGoalD = S.navGoal ? Math.hypot(pos.x - S.navGoal.x, pos.z - S.navGoal.z) : 1e9;

      // doorway legs
      if (S.leg === 'toDoor') {
        if (legGoalD < 0.42) {
          S.leg = 'inside';
          const inner = task.type === 'sleep' ? home.sleep : home.inside;
          task.target = { x: inner.x, z: inner.z };
          S.path = [{ x: inner.x, z: inner.z }]; S.pathI = 0;
          S.navGoal = { x: inner.x, z: inner.z };
          S.wpIdx = -1; S.wpBestD = Infinity; S.wpT = 0;
          playWalk();
        }
      } else if (S.leg === 'outDoor') {
        if (legGoalD < 0.44) {
          S.leg = null;
          task.target = task.realTarget;
          S.paused = false; S.blockedT = 0;
          planPath(env);
          playWalk();
        }
      }

      // chasing a moving animal to collect from it, or a neighbour to share a meal
      if (task.type === 'collect' && task.animal) {
        const a = task.animal;
        if (Math.hypot(a.pos.x - task.target.x, a.pos.z - task.target.z) > 0.9) {
          task.target.x = a.pos.x; task.target.z = a.pos.z;
          if (!S.paused) planPath(env);
        }
      } else if ((task.type === 'share' || task.type === 'shareFish') && task.other) {
        const o = task.other;
        if (Math.hypot(o.pos.x - task.target.x, o.pos.z - task.target.z) > 0.9) {
          task.target.x = o.pos.x; task.target.z = o.pos.z;
          if (!S.paused) planPath(env);
        }
      }
      // moving goats: follow them with the route
      if (task.type === 'eat' && task.cow) {
        const cow = task.cow;
        if (!cow.ready && Math.hypot(pos.x - cow.pos.x, pos.z - cow.pos.z) > 1.25) {
          cancelTask(); enterThink(0.3); return;
        }
        if (Math.hypot(cow.pos.x - task.target.x, cow.pos.z - task.target.z) > 0.7) {
          task.target.x = cow.pos.x; task.target.z = cow.pos.z;
          if (!S.paused) planPath(env);
        }
      }

      // arrival
      let arrived = false;
      if (S.leg !== 'toDoor' && S.leg !== 'outDoor') {
        if (task.type === 'eat') arrived = Math.hypot(pos.x - task.cow.pos.x, pos.z - task.cow.pos.z) < 1.1 || legGoalD < 0.3;
        else if (task.type === 'preach') arrived = legGoalD < 0.34 || (task.listener && Math.hypot(pos.x - task.listener.pos.x, pos.z - task.listener.pos.z) < 2.9);
        else if (task.type === 'collect') arrived = (task.animal && Math.hypot(pos.x - task.animal.pos.x, pos.z - task.animal.pos.z) < 1.25) || legGoalD < 0.34;
        else if (task.type === 'share' || task.type === 'shareFish') arrived = (task.other && Math.hypot(pos.x - task.other.pos.x, pos.z - task.other.pos.z) < 1.2) || legGoalD < 0.34;
        else arrived = legGoalD < 0.32;
      }
      if (arrived) { S.paused = false; S.blockedT = 0; startArrivalAct(task, env); return; }

      if (S.paused) {
        S.blockedT += dt;
        if (S.blockedT >= BLOCK_CONFIRM) {
          S.paused = false; S.blockedT = 0; S.repaths++;
          planPath(env);
          playWalk();
        }
      } else {
        let tx = task.target.x, tz = task.target.z;
        if (S.path && S.path.length) {
          while (S.pathI < S.path.length - 1) {
            const wp = S.path[S.pathI];
            if (Math.hypot(wp.x - pos.x, wp.z - pos.z) < 0.32) S.pathI++;
            else break;
          }
          const wp = S.path[Math.min(S.pathI, S.path.length - 1)];
          tx = wp.x; tz = wp.z;
        }
        const wi = S.path ? Math.min(S.pathI, S.path.length - 1) : 0;
        if (wi !== S.wpIdx) { S.wpIdx = wi; S.wpBestD = Infinity; S.wpT = 0; }
        const sx = tx - pos.x, sz = tz - pos.z;
        const sd = Math.hypot(sx, sz) || 1e-4;
        const step = Math.min(sd, (task.type === 'flee' ? WALK_SPEED * 2.15 : WALK_SPEED) * dt);
        const ox = pos.x, oz = pos.z;
        pos.x = ox + (sx / sd) * step;
        pos.z = oz + (sz / sd) * step;
        // step around the goats (except the one this errand is about)
        for (const goat of env.cattle.goats) {
          if (task.type === 'eat' && task.cow === goat) continue;
          const gx = pos.x - goat.pos.x, gz = pos.z - goat.pos.z;
          const gd = Math.hypot(gx, gz);
          const gr = 0.4 + 0.28;
          if (gd < gr && gd > 1e-4) { pos.x = goat.pos.x + (gx / gd) * gr; pos.z = goat.pos.z + (gz / gd) * gr; }
        }
        // and never overlap another person
        for (const b of env.people) {
          if (b === blocker) continue;
          const bx = pos.x - b.x, bz = pos.z - b.z;
          const bd = Math.hypot(bx, bz);
          const br = (b.r || 0.26) + 0.29;
          if (bd < br && bd > 1e-4) { pos.x = b.x + (bx / bd) * br; pos.z = b.z + (bz / bd) * br; }
        }
        const rr = Math.hypot(pos.x, pos.z);
        if (rr > WALK_R) { pos.x *= WALK_R / rr; pos.z *= WALK_R / rr; }
        if (step > 0.004) S.targetYaw = Math.atan2(pos.x - ox, pos.z - oz);
        // blocked manners
        const dWp = Math.hypot(tx - pos.x, tz - pos.z);
        if (dWp < S.wpBestD - 0.04) { S.wpBestD = dWp; S.wpT = 0; }
        else {
          S.wpT += dt;
          if (S.wpT > NO_PROGRESS) {
            S.paused = true; S.blockedT = 0;
            face(tx, tz);
            anim.play('Idle', { fade: 0.2 });
          }
        }
      }

      S.stuck += dt;
      if (Math.hypot(pos.x - S.lastCheck.x, pos.z - S.lastCheck.z) > 0.3) {
        S.lastCheck.x = pos.x; S.lastCheck.z = pos.z; S.stuck = 0;
      }
      if (S.stuck > 4.2) {
        S.stuck = 0; S.paused = false;
        if (S.claimedLog) { S.claimedLog.claimed = false; S.claimedLog = null; }
        enterThink(0.5);
      }
    }

    function actUpdate(dt, env) {
      const a = S.act;
      if (!a) { enterThink(0.2); return; }
      a.t += dt;
      const wx = env.wx;
      if (a.type === 'preach') {
        const l = (a.listener || (S.task && S.task.listener));
        if (l) face(l.pos.x, l.pos.z);
        // if the listener wandered off / was interrupted mid-conversation, stop early
        if (a.listened && (!l || l.debug.held || !(l.debug.act && l.debug.act.type === 'listen'))) {
          // the listener got pulled away — the sermon ends gracefully a moment later
        }
      } else if (a.type === 'listen') {
        // turn toward the follower who is talking, and stay put until the chat ends
        const pr = a.preacherRef;
        if (pr && pr.pos) face(pr.pos.x, pr.pos.z);
      } else if (a.type === 'steal') {
        // a shopkeeper (or their spouse) who comes within sight of the till catches the thief
        const w = findWatcher();
        if (w) {
          S.stealCaughtBy = w;
          finishAct(env);
          return;
        }
      } else if (a.type === 'prayHome' || a.type === 'prayIdol' || a.type === 'convert') {
        face(0, 0);
      } else if (a.type === 'shelter' && !(wx.rain > 0.14 || wx.storm > 0.08)) {
        finishAct(env); return;
      } else if (a.type === 'sleep' && env.night < 0.3) {
        finishAct(env); return;
      } else if (a.type === 'fishing') {
        if (env.night > 0.45 || wx.rain > 0.35 || wx.storm > 0.2 || S.fishCaughtToday >= 5) { finishAct(env); return; }
        if (a.t >= (a.nextCatch === undefined ? 3.5 : a.nextCatch)) {
          a.nextCatch = a.t + 5.2 + Math.random() * 3.2;
          catchOneFish(env);
          if (S.fishCaughtToday >= 5) { finishAct(env); return; }
        }
      } else if (a.type === 'fireNight') {
        if (env.night < 0.35) { finishAct(env); return; }
      } else if (a.type === 'tendShop') {
        const tod = env.tod !== undefined ? env.tod : 12;
        if (!(shopkeeperOnShift(api.npc, tod) && env.night < 0.55)) { finishAct(env); return; }
        S.targetYaw = SHOP.yaw;
      } else if (a.type === 'chopTree') {
        const tr = S.task && S.task.tree;
        if (!tr || !env.forest || !env.forest.alive(tr)) { finishAct(env); return; }
        S.targetYaw = Math.atan2(tr.x - pos.x, tr.z - pos.z);
        if (a.nextSwing === undefined) { a.nextSwing = 0.2; a.strikeAt = 0; }
        const dayNow = (env && Number.isFinite(env.day)) ? env.day : Math.floor(((env && env.elapsed) || 0) / 480);
        if (a.t >= a.nextSwing) {
          a.nextSwing = a.t + 0.74;
          a.strikeAt = a.t + 0.27;
          // the quick-sale clock starts with the first swing ("from the moment they started to cut")
          if (a.sell && !a.timerStarted) {
            a.timerStarted = true;
            S.quickSaleStart = (env && Number.isFinite(env.elapsed)) ? env.elapsed : lastSimTime;
          }
          anim.play('1H_Melee_Attack_Chop', { fade: 0.06, loop: false, clampEnd: true, timeScale: 1.22, restart: true });
        }
        if (a.strikeAt && a.t >= a.strikeAt) {
          a.strikeAt = 0;
          const res = env.forest.hitTree(tr, 1, api.npc, { sell: !!a.sell, day: dayNow });
          if (res && res.cut) {
            const nowT = (env && Number.isFinite(env.elapsed)) ? env.elapsed : lastSimTime;
            if (a.sell) {
              S.lastChopDay = dayNow;
              S.batchDay = dayNow;
              S.batchSold = 0;
              S.batchSize = res.logs || 3;
              S.batchStart = Number.isFinite(S.quickSaleStart) && S.quickSaleStart > 0 ? S.quickSaleStart : nowT;
            } else {
              S.extraChopDay = dayNow;
            }
            emit('treeFelled', { npc: api.npc, tree: tr });
            finishAct(env);
            return;
          }
        }
      } else if (a.type === 'buildShed') {
        const plot = S.task && village && village.sheds[S.id] && village.sheds[S.id][S.task.shedKind];
        if (plot) face(plot.x, plot.z);
      }
      if (a.type === 'shelter' || a.type === 'sleep' || a.type === 'tendShop' || a.type === 'fireNight') return;
      if (a.t >= a.dur) finishAct(env);
    }

    // ---------------- frame ----------------
    function update(dt, time, env) {
      if (!(dt > 0)) dt = 0.0001;
      if (S.dead) { if (axeMesh) axeMesh.visible = false; anim.update(dt); return; }
      if (axeMesh) axeMesh.visible = !!S.hasAxe && !S.carrying;
      S.env = env;
      // yesterday's quick-sale challenge expires at the day boundary
      const envDayNow = Number.isFinite(env.day) ? env.day : Math.floor(((env.elapsed || 0)) / 480);
      if (S.batchDay >= 0 && S.batchDay !== envDayNow) { S.batchDay = -1; S.batchSold = 0; S.quickSaleStart = 0; }
      // fishermen get a fresh daily catch quota of 5 fish every morning
      if (S.role === 'fisher' && S.fishDay !== envDayNow) {
        S.fishDay = envDayNow;
        S.fishCaughtToday = 0;
        S.fishKeep = 0;
        S.fishSharedToday = false;
        S.shareFishPending = false;
        S.fishIn = 3 + Math.random() * 6;
      }
      // ---- daily food: missing yesterday's meal costs trust/devotion; keepers draw a wage & eat ----
      if (S.lastDaySeen !== envDayNow) {
        if (S.lastDaySeen >= 0 && S.foodDay !== S.lastDaySeen) {
          S.hunger = Math.min(1, (S.hunger || 0) + 0.45);
          if (S.isFollower) S.devotion = clamp(S.devotion - 0.04, 0, 1);
          else S.trust = clamp(S.trust - 4, 0, TRUST_MAX);
          emit('wentHungry', { npc: api.npc });
        }
        S.lastDaySeen = envDayNow;
      }
      if (isShop && S.wageDay !== envDayNow) {
        S.wageDay = envDayNow;
        const shopW = village && village.shop;
        if (shopW && !shopW.abandoned) {
          const wage = Math.min(SHOPKEEPER_WAGE, Math.max(0, Math.floor(shopW.till || 0)));
          if (wage > 0) { shopW.till -= wage; S.coins += wage; }
        }
      }
      // anyone idling around notices when affordable food reaches the stall and heads over
      if (!isShop && S.foodDay !== envDayNow && !S.held && !S.falling && !S.wading && S.hunger < 0.95) {
        const shopF = village && village.shop;
        const stF = shopF && shopF.stock;
        const todNow = env.tod !== undefined ? env.tod : 12;
        if (shopF && !shopF.abandoned && stF && shopOpenNow(todNow) &&
            FOOD_ITEMS.some((k) => (stF[k] || 0) > 0 && S.coins >= ITEMS[k].buy)) {
          const idling = (S.state === 'act' && S.act && (S.act.type === 'idle' || S.act.type === 'sit' || S.act.type === 'watch' || S.act.type === 'prayHome' || S.act.type === 'prayIdol')) ||
            (S.state === 'walk' && S.task && (S.task.type === 'wander' || S.task.type === 'visit' || S.task.type === 'stroll'));
          const justEating = S.act && (S.act.type === 'eat' || S.act.type === 'buyFood' || S.act.type === 'eatMeal' || S.act.type === 'shareFish');
          if (idling && !justEating) enterThink(0.15);
        }
      }
      // shopkeepers stay behind the counter, so they buy their daily meal at their own stall
      if (isShop && S.foodDay !== envDayNow) {
        const shopS = village && village.shop;
        const st = shopS && shopS.stock;
        if (shopS && !shopS.abandoned && st) {
          const options = FOOD_ITEMS.filter((k) => (st[k] || 0) > 0 && S.coins >= ITEMS[k].buy).sort((a, b) => ITEMS[a].buy - ITEMS[b].buy);
          if (options.length) {
            const key = options[0]; // the affordable staple
            const price = ITEMS[key].buy;
            S.coins -= price;
            shopS.till = (shopS.till || 0) + price;
            st[key] -= 1;
            S.hunger = Math.max(0.05, (S.hunger || 0) - FOOD_HUNGER_RELIEF);
            S.foodDay = envDayNow;
            if (S.isFollower) addDevotion(0.008, 'meal-bought'); else addTrust(0.5, 'meal-bought');
            emit('boughtFood', { npc: api.npc, item: key, price });
          }
        }
      }
      const wx = env.wx;
      drawNameTag();
      favStar.visible = !!S.favourite;
      if (favStar.visible) animateFavouriteStar(favStar, time, index);
      rodMesh.visible = !!(S.act && S.act.type === 'fishing') && !S.held && !S.falling;

      // ---- needs & clocks (they keep ticking even while scripted or held) ----
      const resting = S.act && (S.act.type === 'sleep' || S.act.type === 'shelter');
      S.hunger = Math.min(1, S.hunger + dt * HUNGER_RATE * (resting ? 0.45 : 1));
      S.sheltered = !!resting;
      S.woodIn -= dt;
      if (S.woodIn <= 0 && !S.woodNeed) { S.woodNeed = true; S.woodIn = 9999; S.woodT = 0; }
      if (S.woodNeed) S.woodT += dt;
      S.visitIn -= dt;
      S.strollIn -= dt;
      S.fishIn = Math.max(0, (Number.isFinite(S.fishIn) ? S.fishIn : 45) - dt);
      if (S.isFollower) S.sinceHomePray += dt;
      S.sinceIdolPray += dt;
      S.preachCooldown = Math.max(0, S.preachCooldown - dt);
      if (S.fleeT > 0) S.fleeT = Math.max(0, S.fleeT - dt);
      S.hpT = (S.hpT || 0) + dt;
      if (S.hpT > 6 && S.hp < S.maxHp) S.hp = Math.min(S.maxHp, S.hp + 4 * dt);
      S.emitT = Math.max(0, S.emitT - dt);
      if (S.house && S.house.wait > 0) S.house.wait = Math.max(0, S.house.wait - dt);
      // the town slowly forgets: suspicion & a grudge against your faith fade over days
      if (S.suspicion > 0) S.suspicion = Math.max(0, S.suspicion - dt * 0.0006);
      if (S.despise > 0) S.despise = Math.max(0, S.despise - dt * 0.0007);
      // repeat offenders (and fanatics among believers) go stealing again on their own
      if (!S.banned && (S.offences >= 2 || (S.isFollower && (S.zeal > 0 || S.offences >= 1)))) {
        if (!(S.mischiefIn > 0)) S.mischiefIn = 30 + Math.random() * 50;
        S.mischiefIn -= dt;
        if (S.mischiefIn <= 0) {
          S.mischiefIn = 45 + Math.random() * 60;
          const busyNow = S.held || S.falling || S.wading || S.carrying || S.autoSteal ||
            (S.act && (S.act.type === 'sleep' || S.act.type === 'shelter' || S.act.type === 'convert' || S.act.type === 'steal' || S.act.type === 'listen' || S.act.type === 'preach' || S.act.type === 'exiled'));
          const shopNow = village && village.shop;
          if (!busyNow && shopNow && shopNow.till > 0 && S.hunger < 0.85) {
            S.autoSteal = true;
            if ((S.state === 'act' && S.act && (S.act.type === 'idle' || S.act.type === 'sit' || S.act.type === 'watch' || S.act.type === 'fireNight')) ||
                (S.state === 'walk' && S.task && (S.task.type === 'wander' || S.task.type === 'visit' || S.task.type === 'stroll'))) {
              enterThink(0.05);
            }
          }
        }
      }

      // desires: roll the first one shortly after waking, and a fresh one after each fulfilment
      S.desireCooldown = Math.max(0, S.desireCooldown - dt);
      if (!S.desire && S.desireCooldown <= 0 && !(S.act && S.act.type === 'convert')) {
        S.desire = rollNewDesire();
        emit('desireNew', { npc: api.npc, desire: S.desire });
      }
      // temporary weather wishes fade if the sky is not changed in time
      if (S.desire && S.desire.type === 'weather') {
        S.desire.ttl = (Number.isFinite(Number(S.desire.ttl)) ? Number(S.desire.ttl) : 0) - dt;
        if (S.desire.ttl <= 0) {
          const gone = S.desire;
          S.desire = null;
          S.desireCooldown = (S.isFollower ? 24 : 12) + Math.random() * 10;
          emit('desireExpired', { npc: api.npc, desire: gone });
        }
      }

      // followers' devotion drifts gently (neglect cools it, kindness warms it);
      // strangers' trust only erodes a little once they are curious / drawn
      const wet = wx.rain > 0.45 || wx.storm > 0.2;
      if (S.isFollower) {
        let dDev = -0.00085;
        if (S.hunger > 0.78) dDev -= 0.003;
        if (wet && !S.sheltered) dDev -= 0.0035 + 0.002 * wx.storm;
        if (S.sheltered && wet) dDev += 0.0015;
        if (S.woodNeed && S.woodT > 40) dDev -= 0.001;
        S.devotion = clamp(S.devotion + dDev * dt, 0, 1);
      } else if (S.stance !== 'fanatic') {
        let dT = S.stance === 'curious' ? -0.0015 : -0.003; // points per second (≈ -0.09 / -0.18 per minute)
        if (S.hunger > 0.78) dT -= 0.004;
        if (wet && !S.sheltered) dT -= 0.012 + 0.02 * wx.storm;
        if (S.sheltered && wet) dT += 0.006;
        if (S.woodNeed && S.woodT > 40) dT -= 0.006;
        const before = S.trust;
        S.trust = clamp(S.trust + dT * dt, 0, TRUST_MAX);
        if ((before >= 26) !== (S.trust >= 26) || (before >= 60) !== (S.trust >= 60)) checkStance();
      }
      if (!S.isFollower && S.trust >= TRUST_CONVERT) S.wantConvert = true;

      // ---- lifted by the god: hover, sway, face the camera ----
      if (S.held) {
        pos.x = damp(pos.x, S.holdX, 16, dt);
        pos.z = damp(pos.z, S.holdZ, 16, dt);
        const gy = world.groundHeight(pos.x, pos.z);
        pos.y = gy + S.lift + Math.sin(time * 2.4 + index) * 0.07;
        const camYaw = env.camYaw !== undefined ? env.camYaw : S.yaw;
        S.yaw = dampAngle(S.yaw, camYaw, 9, dt);
        S.targetYaw = S.yaw;
        g.rotation.set(Math.sin(time * 3.3 + index) * 0.05, S.yaw, Math.sin(time * 5.1 + index) * 0.07);
        S.activity = 'lifted by the god';
        mark.position.y = 1.48 + Math.sin(time * 1.9 + 0.5) * 0.035;
        mark.rotation.y = time * 0.85;
        mark.visible = S.isFollower;
        carryMesh.visible = S.carrying;
        anim.update(dt);
        blocker.x = pos.x; blocker.z = pos.z;
        return;
      }
      // ---- dropped: fall; water → splash & wade out ----
      if (S.falling) {
        S.vy -= 22 * dt;
        pos.y += S.vy * dt;
        const gy = world.groundHeight(pos.x, pos.z) - 0.015;
        S.yaw = dampAngle(S.yaw, S.targetYaw, 5, dt);
        g.rotation.set(0, S.yaw, 0);
        if (pos.y <= gy) {
          pos.y = gy;
          S.falling = false; S.vy = 0;
          emit('drop', api.npc);
          const rv = world.river ? world.river.at(pos.x, pos.z) : null;
          if (rv && rv.water) {
            emit('splash', api.npc);
            if (S.isFollower) S.devotion = clamp(S.devotion - 0.03, 0, 1);
            S.wading = { x: rv.bank.x, z: rv.bank.z };
            S.state = 'wade';
            S.activity = 'wading out of the river';
            anim.play('Walking_A', { fade: 0.2, loop: true, timeScale: 1.45, restart: true });
          } else {
            enterThink(1.05);
          }
        }
        mark.position.y = 1.48 + Math.sin(time * 1.9 + 0.5) * 0.035;
        mark.rotation.y = time * 0.85;
        mark.visible = S.isFollower;
        carryMesh.visible = S.carrying;
        anim.update(dt);
        blocker.x = pos.x; blocker.z = pos.z;
        return;
      }
      if (S.wading) {
        const dx = S.wading.x - pos.x, dz = S.wading.z - pos.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.22) { S.wading = null; enterThink(0.5); }
        else {
          const step = Math.min(d, 1.45 * dt);
          pos.x += (dx / d) * step; pos.z += (dz / d) * step;
          S.targetYaw = Math.atan2(dx, dz);
        }
      } else {
        // ---- conversion, awe, and the little life ----
        if (S.wantConvert && !S.isFollower && CONVERTIBLE_STATE()) {
          startConvert();
        }
        if (S.aweT > 0 && canAwe()) {
          S.aweT -= dt;
          if (S.aweLook) face(S.aweLook.x, S.aweLook.z);
          if (anim.currentName !== 'Idle') anim.play('Idle', { fade: 0.2, loop: true });
          if (S.aweT <= 0) resumeAfterAwe();
        } else {
          if (S.aweT > 0) S.aweT = Math.max(0, S.aweT - dt * 0.5);
          // auto-preach: a devout follower sometimes decides to preach on their own
          if (S.isFollower) {
            S.autoPreachIn -= dt;
            if (S.autoPreachIn <= 0) {
              S.autoPreachIn = 42 + Math.random() * 46;
              if (S.devotion >= PREACH_MIN_DEVOTION && S.preachCooldown <= 0 && !S.preachPending && !resting &&
                  S.aweT <= 0 && !(S.act && (S.act.type === 'convert' || S.act.type === 'preach')) && !S.carrying) {
                const l = env.npcs.nearestNonFollower(pos.x, pos.z, 16);
                if (l) {
                  S.preachPending = true;
                  if ((S.state === 'act' && (S.act.type === 'idle' || S.act.type === 'sit')) ||
                      (S.state === 'walk' && S.task && S.task.type === 'wander')) {
                    enterThink(0.1);
                  }
                }
              }
            }
          }
          if (S.state === 'think') {
            S.thinkT -= dt;
            if (S.thinkT <= 0) startTask(chooseTask(env), env);
          } else if (S.state === 'walk') {
            walkUpdate(dt, env);
          } else if (S.state === 'act') {
            actUpdate(dt, env);
          } else {
            enterThink(0.3);
          }
        }
      }

      // grounding & facing
      pos.y = world.groundHeight(pos.x, pos.z) - 0.015;
      S.yaw = dampAngle(S.yaw, S.targetYaw, S.state === 'walk' ? 10 : 6, dt);
      g.rotation.y = S.yaw;

      // halo mark
      mark.position.y = 1.48 + Math.sin(time * 1.9 + 0.5) * 0.035;
      mark.rotation.y = time * 0.85;
      mark.visible = S.isFollower;

      // carried log
      carryMesh.visible = S.carrying;
      if (S.carrying) carryMesh.rotation.y = Math.PI / 2 + 0.2 + Math.sin(time * 5.5) * 0.04;

      anim.update(dt);
      blocker.x = pos.x; blocker.z = pos.z;

      // a human word for the HUD / inspector
      S.activity = activityWord();
      // sleeping / sheltering villagers are indoors: hide them completely (like animals in
      // their shed) so nobody is left sitting in a doorway as a nameless, un-pickable figure
      g.visible = !(S.act && (S.act.type === 'sleep' || S.act.type === 'shelter'));
    }

    function canAwe() {
      // stopping to stare only when it does not hold up something urgent
      if (S.held || S.falling || S.wading) return false;
      if (S.state === 'think') return true;
      if (S.state === 'walk' && S.task) {
        return S.task.type !== 'shelter' && S.task.type !== 'sleep' && S.task.type !== 'eat';
      }
      if (S.state === 'act' && S.act) {
        return S.act.type !== 'sleep' && S.act.type !== 'shelter' && S.act.type !== 'convert' && S.act.type !== 'preach' &&
          S.act.type !== 'listen' && S.act.type !== 'pickWood' && S.act.type !== 'stackWood' && S.act.type !== 'eat';
      }
      return false;
    }
    function resumeAfterAwe() {
      S.aweBy = null; S.aweLook = null;
      if (S.state === 'walk') playWalk();
      else if (S.state === 'act' && S.act) {
        if (S.act.type === 'sit') anim.play('Sit_Floor_Idle', { fade: 0.25, loop: true, timeScale: 1 });
        else anim.play('Idle', { fade: 0.25, loop: true, timeScale: 1 });
      } else if (S.state === 'think') {
        anim.play('Idle', { fade: 0.25, loop: true, timeScale: 1 });
      }
    }
    function activityWord() {
      if (S.held) return 'lifted by the god';
      if (S.wading) return 'wading out of the river';
      if (S.aweT > 0 && canAwe()) return S.aweBy ? `listening to ${S.aweBy}` : 'watching the sky';
      if (S.state === 'think') {
        if (S.hunger > 0.72) return 'hungry';
        return S.isFollower ? 'looking around' : 'muttering about fanatics';
      }
      if (S.state === 'act' && S.act) {
        switch (S.act.type) {
          case 'pickWood': return 'gathering wood';
          case 'stackWood': return 'stacking firewood';
          case 'eat': return "sharing a goat's milk";
          case 'shelter': return 'sheltering';
          case 'sleep': return 'sleeping';
          case 'prayHome': case 'prayIdol': return 'praying';
          case 'preach': return 'preaching';
          case 'listen': return 'listening to a follower';
          case 'convert': return 'touched by grace';
          case 'greet': return 'greeting you';
          case 'hit': return 'struck by a wild beast';
          case 'watch': return S.stance === 'fanatic' ? 'watching the fanatic' : 'watching the idol';
          case 'sit': return 'by the fire';
          case 'collect': {
            const an = S.task && S.task.animal;
            if (an) return an.cfg.produce === 'egg' ? 'collecting eggs' : `milking the ${an.kindName}`;
            return 'tending the animals';
          }
          case 'sell': return 'selling at the shop';
          case 'cook': return 'cooking a meal';
          case 'share': return S.task && S.task.other ? `sharing a meal with ${S.task.other.name}` : 'sharing a meal';
          case 'buildShed': return S.task && S.task.shedKind === 'coop' ? 'building a chicken coop' : 'building an animal shed';
          case 'tendShop': return 'keeping shop';
          case 'chopTree': return 'chopping down a tree';
          case 'sellWood': return 'selling a log at the shop';
          case 'steal': return 'lifting coins from the till';
          case 'fireNight': return 'by the campfire';
          case 'fishing': return 'fishing by the river';
          case 'shareFish': return 'sharing a fish with a neighbour';
          case 'work': return (S.task && S.task.job && S.task.job.label) || 'working at their trade';
          case 'buyFood': return 'buying food at the stall';
          case 'eatMeal': return 'eating a meal';
          case 'exiled': return 'banished from the village';
          case 'buildHouse':
            if (!S.house) return 'building a cottage';
            return S.house.session === 0 ? 'starting a cottage' : S.house.session === 1 ? 'raising a cottage frame' : 'thatching a cottage';
          default: return 'resting';
        }
      }
      if (S.state === 'walk' && S.task) {
        if (S.leg === 'toDoor' || S.leg === 'inside') return S.task.type === 'sleep' ? 'going to bed' : 'hurrying home from the rain';
        if (S.leg === 'outDoor') return 'stepping out';
        return TASK_WORDS[S.task.type] || 'walking';
      }
      return 'looking around';
    }

    // ---------------- mood, desires & the inspector card ----------------
    function mood() {
      if (S.banned) return { word: 'outcast', line: 'banished from the village — the townsfolk will not have them back' };
      if (S.held) return { word: 'suspended', line: 'held in the hand of their god — startled, but safe' };
      if (S.act && S.act.type === 'sleep') return { word: 'peaceful', line: 'fast asleep in their cottage' };
      if (S.act && S.act.type === 'preach') return { word: 'inspired', line: 'the words come easily — they feel you speaking through them' };
      if (S.hunger > 0.78) return { word: 'famished', line: 'their stomach growls through every prayer' };
      if ((S.env && (S.env.wx.rain > 0.45 || S.env.wx.storm > 0.2)) && !S.sheltered) return { word: 'drenched', line: 'the rain has soaked them through' };
      if (S.isFollower) {
        if (S.devotion >= 0.85) return { word: 'radiant', line: 'their faith burns bright and warms everyone near' };
        if (S.devotion >= 0.62) return { word: 'hopeful', line: 'they feel your warmth in small things' };
        if (S.devotion >= 0.42) return { word: 'uneasy', line: 'their faith wavers when they are left alone too long' };
        return { word: 'doubting', line: 'they need a sign to keep believing' };
      }
      if (!S.revealed) return { word: 'guarded', line: 'a stranger still — you cannot read their heart' };
      if (S.trust >= 85) return { word: 'ready', line: 'their heart is opening — they are almost ready to believe' };
      if (S.trust >= 60) return { word: 'drawn', line: 'they feel your pull, and want to believe you are real' };
      if (S.trust >= 26) return { word: 'curious', line: 'they cannot stop wondering about you' };
      return { word: 'sceptical', line: 'they still think your follower a fanatic' };
    }
    /** Urgent everyday needs (shown under the main desire once the heart is open). */
    function needsLines() {
      const out = [];
      const env = S.env;
      if (S.hunger > 0.55) {
        const goat = env && env.cattle ? env.cattle.nearestReady(pos.x, pos.z, 90) : null;
        out.push(goat ? 'Hungry — a goat is ready in the meadow' : 'Hungry — spawn goats to the meadow');
      }
      if (S.woodNeed) {
        const log = env ? pickLog(env) : null;
        out.push(S.carrying ? 'Carrying firewood home' : log ? 'Firewood — a log was felled for them' : 'Firewood — spawn resources');
      }
      const wx = env ? env.wx : null;
      if (wx && (wx.rain > 0.3 || wx.storm > 0.15) && !S.sheltered) out.push('Wants shelter from the rain');
      if (env && env.night > 0.5 && !(S.act && S.act.type === 'sleep')) out.push('Wants a warm bed');
      if (S.isFollower && S.devotion >= 0.45 && env && env.npcs && env.npcs.nonFollowerCount() > 0) {
        out.push(S.devotion >= PREACH_MIN_DEVOTION ? 'Someone to hear them preach' : 'More devotion before they can preach');
      }
      if (env && env.cattle && village && village.sheds && village.sheds[S.id]) {
        const nk = needShedType(S, env);
        if (nk) {
          const cost = nk === 'coop' ? COOP_WOOD : SHED_WOOD;
          out.push(woodCount() >= cost ? `To build a ${nk} for their animals` : `Wood for a ${nk} — ${cost - woodCount()} more log${cost - woodCount() === 1 ? '' : 's'}`);
        }
      }
      if (S.house) out.push(S.house.session === 0 ? `Logs and coins for a rental cottage (${Math.min(HUT_LOGS, woodCount())}/${HUT_LOGS} logs, ${S.coins}/${HUT_COINS} coins)` : 'To keep building their rental cottage');
      if (S.banned) out.push('Banished from the village — lives beyond the green');
      else {
        if ((S.suspicion || 0) > 0.22) out.push(`The town is wary of them (caught stealing${S.caughtCount > 1 ? ` ${S.caughtCount} times` : ''})`);
        if ((S.despise || 0) > 0.25) out.push('Despises your faith after being caught');
        if (S.isFollower && S.zeal > 0) out.push('A fanatic — caught stealing, unrepentant, and likely to do it again');
        else if (S.offences >= 2) out.push('A repeat offender — will try to steal on their own');
        else if (S.offences === 1) out.push('Once stole from the till — more likely to wish for it again');
      }
      return out;
    }
    /** Lines for the inspector's Desires list (the wish, then urgent needs). */
    function desireLines() {
      const out = [];
      if (S.desire) {
        const info = describeDesire(S.desire);
        if (info) {
          const sub = info.sub ? ` Substitute accepted: +${info.sub} Trust.` : '';
          const reward = S.isFollower ? 'Devotion +10% · +2 Faith Points' : `Trust +${info.reward}`;
          const timed = info.timed ? ` Fades in ${Math.max(0, Math.ceil(S.desire.ttl || 0))}s.` : '';
          out.push(`${info.title} — ${info.detail}${sub}${timed} (${reward})`);
        }
      } else if (S.desireCooldown > 0.4) {
        out.push(S.isFollower ? 'A quiet moment — a new whim is forming.' : 'No wish yet — a new desire is forming.');
      }
      for (const n of needsLines()) out.push(n);
      if (!out.length) out.push('Nothing — they are at peace.');
      return out.slice(0, 5);
    }
    function desires() { return desireLines(); }
    function canPreachNow() {
      return S.isFollower && S.devotion >= PREACH_MIN_DEVOTION && !S.held && !S.falling && !S.wading &&
        S.preachCooldown <= 0 && !(S.act && (S.act.type === 'sleep' || S.act.type === 'shelter' || S.act.type === 'convert'));
    }
    function preachReason() {
      if (!S.isFollower) return 'notfollower';
      if (S.devotion < PREACH_MIN_DEVOTION) return 'devotion';
      if (S.act && S.act.type === 'sleep') return 'asleep';
      if (S.act && S.act.type === 'shelter') return 'sheltering';
      if (S.preachCooldown > 0) return 'resting';
      return 'ok';
    }

    const api = {
      npc: null,
      group: g, root, pos, mark, blocker, anim, home,
      get id() { return S.id; },
      keeper: !isShop,
      shopkeeper: isShop,
      get coins() { return S.coins; },
      get inv() { return S.inv; },
      get name() { return S.name; },
      get role() { return S.role; },
      get isFollower() { return S.isFollower; },
      get devotion() { return S.devotion; },
      set devotion(v) { S.devotion = clamp(v, 0, 1); if (S.isFollower) S.devotion = clamp(v, 0, 1); },
      get trust() { return S.trust; },
      set trust(v) { if (!S.isFollower) { S.trust = clamp(Number(v) || 0, 0, TRUST_MAX); checkStance(); } },
      get revealed() { return S.revealed || S.isFollower; },
      set revealed(v) { S.revealed = !!v; },
      get desire() { return S.desire; },
      get trait() { return S.trait; },
      get favourite() { return !!S.favourite; },
      setFavourite(v) { S.favourite = !!v; return S.favourite; },
      toggleFavourite() { S.favourite = !S.favourite; return S.favourite; },
      get reputation() { return Number.isFinite(S.reputation) ? S.reputation : 0.7; },
      set reputation(v) { S.reputation = clamp(Number(v) || 0, 0, 1); },
      get offences() { return S.offences || 0; },
      get banned() { return !!S.banned; },
      get suspicion() { return S.suspicion || 0; },
      get despise() { return S.despise || 0; },
      get zeal() { return S.zeal || 0; },
      preachOutlook,
      beginListen,
      get hunger() { return S.hunger; },
      set hunger(v) { S.hunger = clamp(v, 0, 1); },
      get activity() { return S.activity; },
      get state() { return S.state; },
      get stance() { return S.isFollower ? 'follower' : S.stance; },
      get praying() { return S.praying; },
      get preaching() { return S.preaching; },
      get carrying() { return S.carrying; },
      get held() { return S.held; },
      get falling() { return S.falling; },
      get wading() { return !!S.wading; },
      get debug() { return S; },
      get isDead() { return !!S.dead; },
      get hp() { return S.hp === undefined ? 60 : S.hp; },
      get animName() { return anim.currentName; },
      get taskType() { return S.task ? S.task.type : null; },
      update,
      // ---- the god's hand interface (any villager can be lifted, not only followers) ----
      canGrab() {
        // Any villager on screen can be clicked and lifted (even one still kneeling in
        // conversion). Only un-pickable states: already in hand, mid-drop, cutscene-scripted, dead.
        if (S.dead || S.held || S.falling || S.script) return false;
        return true;
      },
      grabCenter(out = new THREE.Vector3()) { return out.set(pos.x, pos.y + 0.72, pos.z); },
      grab(cameraYaw = 0) {
        if (S.held || S.falling) return true;
        cancelTask();
        S.act = null; S.aweT = 0;
        S.held = true; S.falling = false; S.vy = 0; S.lift = LIFT;
        S.holdX = pos.x; S.holdZ = pos.z;
        S.targetYaw = cameraYaw;
        g.rotation.set(0, S.yaw, 0);
        anim.play(hasJumpIdle ? 'Jump_Idle' : 'Idle', { fade: 0.22, loop: hasJumpIdle, clampEnd: !hasJumpIdle, timeScale: 1.0, restart: true });
        emit('grab', api.npc);
        return true;
      },
      holdTo(x, z) { if (S.held) { S.holdX = x; S.holdZ = z; } },
      release() {
        if (!S.held) return;
        S.held = false; S.falling = true; S.vy = 0;
        if (!hasJumpIdle) anim.play('Idle', { fade: 0.15 });
      },
      /** A village keeper just took in an animal: face it, maybe cheer, warm a little. */
      claimAnimal(g, near = false) {
        S.lastClaimT = S.env ? S.env.elapsed || 0 : 0;
        S.targetYaw = Math.atan2(g.pos.x - pos.x, g.pos.z - pos.z);
        if (S.isFollower) addDevotion(near ? 0.03 : 0.02, 'claim'); else addTrust(near ? 3 : 2, 'claim');
        if (S.state === 'think' || (S.state === 'act' && S.act && S.act.type === 'idle')) {
          cancelTask(); S.task = { type: 'wander' }; S.state = 'act'; S.act = { type: 'idle', t: 0, dur: 1.8, clip: 'Cheer' };
          S.aweT = 0;
          anim.play('Cheer', { fade: 0.2, loop: false, clampEnd: true, restart: true });
        }
      },
      /** Cut by the pilgrim's sword: 20 damage; struck villagers lose trust and flee, 3 blows kill. */
      hitBySword(ax, az) {
        if (S.dead || S.held || S.falling || S.wading || S.script) return { hit: false, killed: false };
        if (S.act && (S.act.type === 'sleep' || S.act.type === 'shelter' || S.act.type === 'convert')) return { hit: false, killed: false };
        S.hp = Math.max(0, (S.hp === undefined ? 60 : S.hp) - 20);
        S.hpT = 0;
        if (S.hp <= 0) { die(); return { hit: true, killed: true }; }
        if (S.isFollower) addDevotion(-0.1, 'sword');
        else { S.trust = clamp(S.trust - 8, 0, TRUST_MAX); S.lastGain = 'sword'; checkStance(); }
        bumpReputation(-0.03, 'sword');
        cancelTask();
        S.aweT = 0; S.aweBy = null; S.aweLook = null;
        S.fleeT = 10 + Math.random() * 3;
        S.fleeFrom = { x: ax, z: az };
        const dx = ax - pos.x, dz = az - pos.z;
        if (dx || dz) S.targetYaw = Math.atan2(-dx, -dz);
        S.state = 'act';
        S.act = { type: 'hit', t: 0, dur: 1.05, clip: 'Hit_A' };
        anim.play('Hit_A', { fade: 0.1, loop: false, clampEnd: true, restart: true });
        return { hit: true, killed: false };
      },
      /** Struck by a wild animal: drop everything, reel from the blow, then bolt away. */
      hitByWild(beast) {
        if (S.held || S.falling || S.wading || S.script) return { ok: false };
        if (S.act && (S.act.type === 'sleep' || S.act.type === 'shelter' || S.act.type === 'convert')) return { ok: false };
        cancelTask();
        S.aweT = 0; S.aweBy = null; S.aweLook = null;
        S.fleeT = 9 + Math.random() * 3;
        S.fleeFrom = beast && beast.pos ? { x: beast.pos.x, z: beast.pos.z } : { x: 0, z: 0 };
        if (S.isFollower) addDevotion(-0.07, 'mauled');
        else { S.trust = clamp(S.trust - 5, 0, TRUST_MAX); S.lastGain = 'mauled'; checkStance(); }
        bumpReputation(-0.01, 'mauled');
        const ax = S.fleeFrom.x - pos.x, az = S.fleeFrom.z - pos.z;
        if (ax || az) S.targetYaw = Math.atan2(-ax, -az);
        S.state = 'act';
        S.act = { type: 'hit', t: 0, dur: 1.05, clip: 'Hit_A' };
        anim.play('Hit_A', { fade: 0.1, loop: false, clampEnd: true, restart: true });
        return { ok: true };
      },
      /** On-foot greeting from the pilgrim: drop the errand, turn, cheer back visibly, warm a little. */
      greet(ax, az, time = 0) {
        if (S.held || S.falling || S.wading || S.script) return { ok: false };
        if (S.act && (S.act.type === 'sleep' || S.act.type === 'shelter' || S.act.type === 'convert')) {
          return { ok: false, busy: true, reason: S.act.type === 'sleep' ? 'asleep' : S.act.type === 'shelter' ? 'sheltering' : 'busy' };
        }
        if (time - (S.lastGreet === undefined ? -999 : S.lastGreet) < 25) return { ok: false, cooling: true };
        S.lastGreet = time;
        // even mid-errand or mid-chore: break off, turn to the pilgrim and play the greeting
        cancelTask();
        S.aweT = 0; S.aweBy = null; S.aweLook = null;
        S.targetYaw = Math.atan2(ax - pos.x, az - pos.z);
        S.state = 'act';
        S.act = { type: 'greet', t: 0, dur: 2.4, clip: 'Cheer' };
        anim.play('Cheer', { fade: 0.18, loop: false, clampEnd: true, restart: true });
        if (S.isFollower) addDevotion(0.012, 'greet'); else addTrust(S.stance === 'fanatic' ? 0.8 : 1.5, 'greet');
        bumpReputation(0.01, 'greeting');
        return { ok: true };
      },
      /** Everything about this villager worth saving. */
      snapshot() {
        return {
          id: S.id, x: +pos.x.toFixed(2), z: +pos.z.toFixed(2),
          devotion: S.devotion, isFollower: S.isFollower, hunger: S.hunger,
          trust: Math.round(S.trust * 10) / 10, revealed: !!S.revealed, favourite: !!S.favourite,
          reputation: Math.round((Number.isFinite(S.reputation) ? S.reputation : 0.7) * 100) / 100,
          preachLog: (S.preachLog || []).slice(-6),
          offences: S.offences || 0, caughtCount: S.caughtCount || 0,
          suspicion: Math.round((S.suspicion || 0) * 100) / 100, despise: Math.round((S.despise || 0) * 100) / 100,
          zeal: S.zeal || 0, banned: !!S.banned, exile: S.exile ? { x: S.exile.x, z: S.exile.z } : null,
          mischiefIn: Math.max(0, Math.round(S.mischiefIn || 0)),
          shopThefts: S.shopThefts || 0, lootPending: !!S.lootPending,
          malice: Math.round((S.malice || 0) * 100) / 100,
          desire: S.desire ? { ...S.desire } : null, desireCooldown: S.desireCooldown,
          desirePath: { ...S.desirePath }, trait: S.trait, lastFulfilledType: S.lastFulfilled ? S.lastFulfilled.type : null,
          woodNeed: !!S.woodNeed, woodIn: S.woodIn, woodT: S.woodT,
          sinceHomePray: S.sinceHomePray, sinceIdolPray: S.sinceIdolPray, scoffed: !!S.scoffed,
          coins: S.coins, inv: { ...S.inv }, bonds: { ...S.bonds },
          hutId: hut.id, tenant: !!S.tenant, preset: S.preset,
          house: S.house ? { plotId: S.house.plotId, session: S.house.session, wait: S.house.wait || 0 } : null,
          hasRod: !!S.hasRod, fishIn: Math.max(0, Number(S.fishIn) || 0), rodWished: !!S.rodWished, fishFirst: !!S.fishFirst,
          fishDay: Number.isFinite(Number(S.fishDay)) ? Number(S.fishDay) : -1,
          fishCaughtToday: Math.max(0, Math.floor(Number(S.fishCaughtToday) || 0)),
          fishKeep: Math.max(0, Math.floor(Number(S.fishKeep) || 0)),
          fishSharedToday: !!S.fishSharedToday,
          workDay: Number.isFinite(Number(S.workDay)) ? Number(S.workDay) : -1,
          foodDay: Number.isFinite(Number(S.foodDay)) ? Number(S.foodDay) : -1,
          lastDaySeen: Number.isFinite(Number(S.lastDaySeen)) ? Number(S.lastDaySeen) : -1,
          wageDay: Number.isFinite(Number(S.wageDay)) ? Number(S.wageDay) : -1,
          hasAxe: !!S.hasAxe, lastChopDay: Number.isFinite(Number(S.lastChopDay)) ? Number(S.lastChopDay) : -1,
          extraChopDay: Number.isFinite(Number(S.extraChopDay)) ? Number(S.extraChopDay) : -1,
          batchDay: Number.isFinite(Number(S.batchDay)) ? Number(S.batchDay) : -1,
          batchSold: Math.max(0, Math.floor(Number(S.batchSold) || 0)),
          batchSize: Math.max(1, Math.floor(Number(S.batchSize) || 3)),
          batchStart: Number(S.batchStart) || 0,
          hp: Math.round(S.hp === undefined ? 60 : S.hp), dead: !!S.dead,
          deadAt: Number(S.deadAt) || 0, graveBuilt: !!S.graveBuilt,
          name2: S.name, role2: S.role, model2: S.model, tint2: S.tint, h2: S.h, replacement: !!S.replacement,
        };
      },
      /** Load a saved villager: clears any errand and puts them back on their feet. */
      restore(d = {}) {
        cancelTask();
        S.held = false; S.falling = false; S.vy = 0; S.wading = null;
        S.act = null; S.aweT = 0; S.aweLook = null; S.aweBy = null;
        S.preachPending = false; S.preachTrip = false; S.preachCooldown = 0; S.praying = false; S.preaching = false; S.carrying = false;
        S.carrySell = false;
        S.claimedLog = null;
        if (S.task && S.task.type === 'chopTree' && S.task.tree && S.task.tree.reservedBy === S.id) S.task.tree.reservedBy = null;
        let x = Number.isFinite(d.x) ? d.x : home.door.x, z = Number.isFinite(d.z) ? d.z : home.door.z;
        if (Math.hypot(x - home.x, z - home.z) < 2.45) { x = home.door.x; z = home.door.z; } // never wake up inside a wall
        pos.set(x, world.groundHeight(x, z) - 0.015, z);
        S.yaw = S.targetYaw = home.yaw;
        g.rotation.set(0, S.yaw, 0);
        S.lastCheck.x = x; S.lastCheck.z = z;
        S.isFollower = !!d.isFollower;
        S.devotion = clamp(Number(d.devotion) || 0, 0, 1);
        if (S.isFollower && S.devotion <= 0) S.devotion = 0.7;
        const legacyTrust = Number.isFinite(Number(d.trust)) ? Number(d.trust) : clamp((Number(d.devotion) || 0) * 100, 0, 100);
        S.trust = S.isFollower ? TRUST_MAX : clamp(legacyTrust, 0, TRUST_MAX);
        S.revealed = S.isFollower ? true : !!d.revealed;
        S.favourite = !!d.favourite;
        S.reputation = clamp(Number.isFinite(Number(d.reputation)) ? Number(d.reputation) : 0.7, 0, 1);
        S.preachLog = Array.isArray(d.preachLog) ? d.preachLog.filter((t) => Number.isFinite(t)).slice(-6) : [];
        S.offences = Math.max(0, Math.floor(Number(d.offences) || 0));
        S.caughtCount = Math.max(0, Math.floor(Number(d.caughtCount) || 0));
        S.suspicion = clamp(Number(d.suspicion) || 0, 0, 1);
        S.despise = clamp(Number(d.despise) || 0, 0, 1);
        S.zeal = Math.max(0, Math.floor(Number(d.zeal) || 0));
        S.banned = !!d.banned;
        S.exile = d.exile && Number.isFinite(Number(d.exile.x)) && Number.isFinite(Number(d.exile.z)) ? { x: Number(d.exile.x), z: Number(d.exile.z) } : null;
        S.mischiefIn = Math.max(0, Number(d.mischiefIn) || 0);
        S.shopThefts = Math.max(0, Math.floor(Number(d.shopThefts) || 0));
        S.lootPending = !!d.lootPending;
        if (Number.isFinite(Number(d.malice))) S.malice = clamp(Number(d.malice), 0, 1);
        S.autoSteal = false; S.stealAuto = false; S.stealLoot = false;
        S.desire = d.desire && typeof d.desire === 'object' && d.desire.type ? { ...d.desire } : null;
        S.desireCooldown = Number.isFinite(Number(d.desireCooldown)) ? Math.max(0, Number(d.desireCooldown)) : (S.desire ? 0 : 4 + index * 2);
        S.desirePath = { pet: 0, meal: 0, steal: 0, ...(d.desirePath && typeof d.desirePath === 'object' ? d.desirePath : {}) };
        S.trait = d.trait && traitLabel(d.trait) ? d.trait : null;
        S.lastFulfilled = d.lastFulfilledType ? { type: d.lastFulfilledType } : null;
        S.stealPending = false;
        S.hunger = clamp(Number(d.hunger) || 0, 0, 1);
        S.woodNeed = !!d.woodNeed;
        S.woodIn = S.woodNeed ? 9999 : (Number.isFinite(d.woodIn) ? d.woodIn : 60 + index * 8);
        S.woodT = Math.max(0, Number(d.woodT) || 0);
        S.sinceHomePray = Number.isFinite(d.sinceHomePray) ? d.sinceHomePray : 30 + index * 4;
        S.sinceIdolPray = Number.isFinite(d.sinceIdolPray) ? d.sinceIdolPray : 50 + index * 15;
        S.scoffed = !!d.scoffed;
        S.coins = Number.isFinite(d.coins) ? d.coins : S.coins;
        S.inv = { meals: Math.max(0, Number(d.inv && d.inv.meals) || 0), dish: (d.inv && typeof d.inv.dish === 'string') ? d.inv.dish : null };
        for (const k of ITEM_KEYS) S.inv[k] = Math.max(0, Number(d.inv && d.inv[k]) || 0);
        S.bonds = (d.bonds && typeof d.bonds === 'object') ? { ...d.bonds } : {};
        S.house = d.house ? { plotId: d.house.plotId, session: d.house.session || 0, wait: d.house.wait || 0 } : null;
        S.hasRod = S.role === 'fisher' ? true : !!d.hasRod; // fishermen always own their rod
        S.fishIn = Number.isFinite(Number(d.fishIn)) ? Math.max(0, Number(d.fishIn)) : (S.role === 'fisher' ? 6 : 45 + index * 7);
        S.fishDay = Number.isFinite(Number(d.fishDay)) ? Number(d.fishDay) : -1;
        S.fishCaughtToday = Math.max(0, Math.floor(Number(d.fishCaughtToday) || 0));
        S.fishKeep = Math.max(0, Math.floor(Number(d.fishKeep) || 0));
        S.fishSharedToday = !!d.fishSharedToday;
        S.shareFishPending = false;
        S.workDay = Number.isFinite(Number(d.workDay)) ? Number(d.workDay) : -1;
        S.foodDay = Number.isFinite(Number(d.foodDay)) ? Number(d.foodDay) : -1;
        S.lastDaySeen = Number.isFinite(Number(d.lastDaySeen)) ? Number(d.lastDaySeen) : -1;
        S.wageDay = Number.isFinite(Number(d.wageDay)) ? Number(d.wageDay) : -1;
        S.rodWished = !!d.rodWished;
        S.fishFirst = !!d.fishFirst;
        S.fishing = false;
        if (S.hasRod && S.desire && S.desire.type === 'item' && S.desire.want === 'rod') S.desire = null;
        if (d.hasAxe !== undefined) S.hasAxe = !!d.hasAxe;
        S.lastChopDay = Number.isFinite(Number(d.lastChopDay)) ? Number(d.lastChopDay) : -1;
        S.extraChopDay = Number.isFinite(Number(d.extraChopDay)) ? Number(d.extraChopDay) : -1;
        S.batchDay = Number.isFinite(Number(d.batchDay)) ? Number(d.batchDay) : -1;
        S.batchSold = Math.max(0, Math.floor(Number(d.batchSold) || 0));
        S.batchSize = Math.max(1, Math.floor(Number(d.batchSize) || 3));
        S.batchStart = Number(d.batchStart) || 0;
        S.quickSaleStart = 0; S.carryingSellDay = -1; S.carrySell = false;
        if (axeMesh) axeMesh.visible = !!S.hasAxe && !S.dead;
        S.tenant = !!d.tenant; S.preset = d.preset === undefined ? null : d.preset;
        S.stance = S.isFollower ? 'follower' : S.trust >= 60 ? 'drawn' : S.trust >= 26 ? 'curious' : 'fanatic';
        S.wantConvert = !S.isFollower && S.trust >= TRUST_CONVERT;
        S.autoPreachIn = 26 + Math.random() * 22;
        S.visitIn = 18 + index * 9;
        S.hp = clamp(Number.isFinite(Number(d.hp)) ? Number(d.hp) : 60, 0, 60);
        S.hpT = 99;
        S.dead = !!d.dead;
        S.deadAt = Number.isFinite(Number(d.deadAt)) ? Number(d.deadAt) : 0;
        S.graveBuilt = !!d.graveBuilt;
        S.fleeT = 0; S.fleeFrom = null;
        if (S.dead) {
          S.hp = 0; S.isFollower = false; S.lootPending = false; S.stealPending = false; S.act = { type: 'dead', t: 0, dur: 9999, clip: 'Death_A' };
          S.state = 'act';
          anim.play('Death_A', { fade: 0, loop: false, clampEnd: true, restart: true });
          mark.visible = false; carryMesh.visible = false; nameTag.visible = false; favStar.visible = false;
          g.visible = !S.graveBuilt;
          blocker.x = x; blocker.z = z;
          blocker.r = S.graveBuilt ? 0.36 : 0.72;
          S.activity = 'slain';
          return;
        }
        mark.visible = S.isFollower;
        carryMesh.visible = false;
        g.visible = true;
        blocker.x = x; blocker.z = z;
        S.activity = S.isFollower ? 'looking around' : 'muttering about fanatics';
        enterThink(0.9);
      },
      /** Nudge a follower to preach — at once, or as soon as they are set down. */
      commandPreach() { S.preachPending = true; },
      /** Drop an ordinary errand and think again at once (shop shift cover / abandoned-shop errand). */
      wakeForDuty() {
        if (S.dead || S.banned || S.held || S.falling || S.wading) return;
        if (S.state === 'think' || S.state === 'walk') { enterThink(0.05); return; }
        if (S.state === 'act' && S.act) {
          const t = S.act.type;
          if (t === 'sleep' || t === 'shelter' || t === 'convert' || t === 'preach' || t === 'listen' || t === 'steal' || t === 'dead' || t === 'hit') return;
          enterThink(0.05);
        }
      },
      /** Break off a stroll or idle moment so a preach nudge takes effect at once. */
      wakeForPreach() {
        if (S.held || S.falling || S.wading) return;
        if ((S.state === 'act' && S.act && (S.act.type === 'idle' || S.act.type === 'sit')) ||
            (S.state === 'walk' && S.task && (S.task.type === 'wander' || S.task.type === 'visit'))) {
          enterThink(0.05);
        }
      },
      // ---- inspection ----
      getInfo() {
        const m = mood();
        const reason = preachReason();
        const open = S.isFollower || S.revealed;
        return {
          id: S.id, name: S.name, role: S.role, isFollower: S.isFollower, index,
          favourite: !!S.favourite,
          trust: Math.round(S.trust), revealed: !!open,
          devotion: S.devotion,
          faith: FOLLOWERS_BASE + FOLLOWERS_DEVOTION * S.devotion,
          mood: m,
          desires: open ? desires() : [],
          desire: open && S.desire ? { ...S.desire } : null,
          desireInfo: open && S.desire ? describeDesire(S.desire) : null,
          trait: S.trait, traitLabel: traitLabel(S.trait),
          hasRod: !!S.hasRod, hasAxe: !!S.hasAxe,
          fishCaughtToday: S.fishCaughtToday || 0, fishKept: S.fishKeep || 0,
          offences: S.offences || 0, caughtCount: S.caughtCount || 0,
          suspicion: S.suspicion || 0, despise: S.despise || 0, zeal: S.zeal || 0, banned: !!S.banned,
          activity: S.activity,
          state: S.state,
          canPreach: canPreachNow(),
          preachReason: reason,
          coins: S.coins,
          inv: { ...S.inv },
          keeps: (S.env && S.env.cattle ? S.env.cattle.goats.filter((g) => g.ownerId === S.id).map((g) => ({ kind: g.kindName, ready: !!g.ready, sleeping: !!g.sleeping, hasShed: !!g.hasShed, produces: g.cfg.noun, pet: !!g.cfg.pet })) : []),
        };
      },
      // ---- trust / desire interface (main.js & tests) ----
      reveal() { if (!S.revealed) { S.revealed = true; emit('reveal', { npc: api.npc }); } return true; },
      addTrustPts(points, why = 'kindness') { addTrust(points, why); return S.trust; },
      onPetReceived(pet) { return onPetReceived(pet); },
      onMealDish(dish) { return onMealDish(dish); },
      onWeather(key, isNight = false) { return onWeather(key, isNight); },
      giveFishingRod() { return giveFishingRod(); },
      nudgeDesire() { return nudgeDesire(); },
    };
    api.npc = api;
    npcs.push(api);
    return api;
  }

  const api = { npcs, blockers, group };
  const ledger = [];   // wood loans between households: { from, to, amount }
  for (let i = 0; i < village.huts.length; i++) createNpc(village.huts[i], village.huts[i], i);

  // ---------------- the shop: succession, abandonment & looting ----------------
  /** Shopkeepers still able to keep the stall (alive and not banished). */
  function livingShopkeepers() {
    return npcs.filter((n) => n.shopkeeper && !n.debug.dead && !n.debug.banned);
  }
  /** Is this keeper on duty right now? With one keeper left they cover the whole open day. */
  function shopkeeperOnShift(npc, tod) {
    if (!npc || !npc.shopkeeper) return false;
    const shop = village && village.shop;
    if (shop && shop.abandoned) return false;
    if (!SHOP.isOpen(tod)) return false;
    const living = livingShopkeepers();
    if (!living.length) return false;
    if (living.length === 1) return living[0] === npc;
    return SHOP.keeperOnShift(npc.debug.shiftIndex, tod);
  }
  /** The shop is open for business only while at least one keeper lives and it is not abandoned. */
  function shopOpenNow(tod) {
    const shop = village && village.shop;
    return !(shop && shop.abandoned) && SHOP.isOpen(tod) && livingShopkeepers().length > 0;
  }
  /**
   * Somebody has to empty the abandoned shop: first pick is whoever has stolen from the
   * shop before; if nobody has, whoever currently carries a thieving desire.
   */
  function assignAbandonedShopLooter(silent = false) {
    const shop = village && village.shop;
    if (!shop || !shop.abandoned || shop.looted || shop.till <= 0) return null;
    if (npcs.some((n) => n.debug.lootPending && !n.debug.dead && !n.debug.banned)) return null;
    const eligible = npcs.filter((n) => {
      if (n.shopkeeper) return false;
      const d = n.debug;
      return !d.dead && !d.banned && !d.held && !d.falling && !d.script;
    });
    let cand = eligible.filter((n) => (n.debug.shopThefts || 0) > 0);
    let reason = 'thief';
    if (!cand.length) {
      cand = eligible.filter((n) => n.debug.desire && n.debug.desire.type === 'steal');
      reason = 'desire';
    }
    if (!cand.length) return null;
    cand.sort((a, b) => (b.debug.shopThefts || 0) - (a.debug.shopThefts || 0));
    const pick = cand[0];
    pick.debug.lootPending = true;
    pick.wakeForDuty();
    if (!silent) emit('shopLooter', { npc: pick, reason });
    return pick;
  }
  /** One shopkeeper has died: the survivor covers the full day, or the shop is abandoned. */
  function handleShopkeeperLoss(npc) {
    if (!npc || !npc.shopkeeper) return;
    const shop = village && village.shop;
    if (!shop) return;
    const living = livingShopkeepers();
    if (living.length === 1) {
      emit('shopkeeperCover', { npc: living[0], dead: npc });
      living[0].wakeForDuty();
    } else if (living.length === 0) {
      shop.abandoned = true;
      shop.abandonedAt = lastSimTime;
      shop.looted = false;
      shop.lootedBy = null;
      emit('shopAbandoned', { shop });
      assignAbandonedShopLooter();
    } else if (shop.abandoned) {
      // (defensive) keepers can never return, but if they somehow do, the stall reopens
      shop.abandoned = false;
    }
  }

  // ---------------- economy helpers (wood loans, sheds, shared meals) ----------------
  function npcWood(n) {
    const h = n && n.debug.hut;
    return h ? h.woodCount : 0;
  }
  function setNpcWood(n, v) {
    const h = n && n.debug.hut;
    if (h && h.setWood) h.setWood(Math.max(0, Math.min(9, Math.round(v))));
  }
  /** Make every villager's nav grid (and the follower's, via main) treat a circle as solid. */
  function blockAllNav(x, z, R) {
    for (const n of npcs) {
      const nav = n.debug.nav;
      if (!nav) continue;
      for (let iz = 0; iz < nav.n; iz++) for (let ix = 0; ix < nav.n; ix++) {
        if (Math.hypot(nav.cx(ix) - x, nav.cz(iz) - z) < R) nav.base[iz * nav.n + ix] = 1;
      }
      n.debug.path = null;
    }
  }
  /** Newcomers rent finished cottages; tenants pay rent each morning. */
  function updateHousing(env) {
    if (!village || !village.huts) return;
    const tod = env.tod !== undefined ? env.tod : 12;
    const elapsed = env.elapsed || 0;
    for (const h of village.huts) {
      if (!h.runtime || !h.landlordId || h.tenantId) continue;
      if (elapsed < (h.finishedAt || 0) + 20) continue;
      if (!(tod > 6.8 && tod < 19.5)) continue;
      // the cottage's plot was staked out for a named newcomer: they are first in line to rent it
      const plotId = h.plotId || (h.id.startsWith('hut-plot') ? h.id.slice(4) : null);
      const plot = plotId && village.plots ? village.plots.find((p) => p.id === plotId) : null;
      const isFree = (i) => i >= 0 && !npcs.some((n) => n.debug.preset === i && !n.debug.dead);
      let preset = plot && plot.reservedName ? NEWCOMERS.findIndex((p, i) => p.name === plot.reservedName && isFree(i)) : -1;
      if (preset < 0) preset = NEWCOMERS.findIndex((p, i) => isFree(i));
      if (preset < 0) continue;
      const P = NEWCOMERS[preset];
      // newcomers have some chance of taking up fishing as their trade
      const role = (P.role !== 'fisher' && Math.random() < 0.25) ? 'fisher' : P.role;
      const tenant = createNpc({ id: 'tenant_' + h.id, name: P.name, role, model: P.model, tint: P.tint, h: P.h }, h, npcs.length, { tenant: true, preset });
      // arrival day: they are already fed and settle in before their first day of work
      const dayIdx = env && Number.isFinite(env.day) ? env.day : Math.floor(elapsed / 480);
      tenant.debug.foodDay = dayIdx; tenant.debug.lastDaySeen = dayIdx;
      h.tenantId = tenant.id;
      const landlord = npcs.find((n) => n.id === h.landlordId);
      emit('tenant', { npc: tenant, hut: h, landlord });
    }
    const day = Math.floor(elapsed / 480);
    if (tod > 6.4 && tod < 8.6) {
      for (const h of village.huts) {
        if (!h.landlordId || !h.tenantId || h.rentDay === day) continue;
        h.rentDay = day;
        const landlord = npcs.find((n) => n.id === h.landlordId);
        const tenant = npcs.find((n) => n.id === h.tenantId);
        if (landlord && tenant && !landlord.debug.dead && !tenant.debug.dead && tenant.debug.coins > 0) {
          const paid = Math.min(RENT_PER_DAY, tenant.debug.coins);
          tenant.debug.coins -= paid;
          landlord.debug.coins += paid;
          emit('rent', { landlord, tenant, paid });
        }
      }
    }
  }
  /** A household short of logs borrows from a neighbour's pile (keeping them at least one). */
  function borrowWoodFor(borrower, need, env) {
    if (need <= 0 || !village) return 0;
    const lenders = npcs.filter((n) => n !== borrower && !n.debug.dead && n.keeper)
      .map((n) => ({ n, spare: npcWood(n) - 1 }))
      .filter((o) => o.spare > 0).sort((a, b) => b.spare - a.spare);
    let got = 0;
    for (const { n, spare } of lenders) {
      if (got >= need) break;
      const take = Math.min(spare, need - got);
      setNpcWood(n, npcWood(n) - take);
      setNpcWood(borrower, npcWood(borrower) + take);
      ledger.push({ from: n.id, to: borrower.id, amount: take });
      got += take;
      emit('loan', { from: n.id, fromName: n.name, to: borrower.name, amount: take });
    }
    return got;
  }
  /** When firewood arrives, pay back what is owed (keeping one log for the hearth). */
  function repayWoodDebts(borrower, env) {
    for (let guard = 0; guard < 4; guard++) {
      const loan = ledger.find((l) => l.to === borrower.id && l.amount > 0);
      if (!loan || npcWood(borrower) <= 1) break;
      const lender = npcs.find((n) => n.id === loan.from);
      setNpcWood(borrower, npcWood(borrower) - 1);
      if (lender) setNpcWood(lender, npcWood(lender) + 1);
      loan.amount -= 1;
      if (loan.amount <= 0) ledger.splice(ledger.indexOf(loan), 1);
    }
  }
  /** Does this keeper own an animal whose shed / coop has not been built yet? */
  function needShedType(S, env) {
    if (!env || !env.cattle || !village || !village.sheds || !village.sheds[S.id]) return null;
    for (const g of env.cattle.goats) {
      if (g.ownerId !== S.id) continue;
      const kind = g.cfg.shed;
      const sh = village.sheds[S.id][kind];
      if (sh && !sh.built) return kind;
    }
    return null;
  }
  /** Closest other villager in a state to share a meal with. */
  function nearestOtherForMeal(self) {
    let best = null, bd = 55;
    for (const n of npcs) {
      if (n === self) continue;
      const S = n.debug;
      if (S.dead || S.banned || S.held || S.falling || (S.act && (S.act.type === 'sleep' || S.act.type === 'convert'))) continue;
      const d = Math.hypot(n.pos.x - self.pos.x, n.pos.z - self.pos.z);
      if (d < bd) { bd = d; best = n; }
    }
    return best;
  }

  let nextReplacementAt = 0;
  let settlerSerial = 0;
  /** When a home has been left vacant by a death, a newcomer moves in (max one per 2 days). */
  function trySpawnSettler(env) {
    if (!village || !village.huts) return null;
    const now = env && Number.isFinite(env.elapsed) ? env.elapsed : lastSimTime;
    if (now < nextReplacementAt) return null;
    const aliveHuts = new Set(npcs.filter((n) => !n.debug.dead).map((n) => n.debug.hutId));
    let vacant = null, prev = null;
    for (const h of village.huts) {
      if (aliveHuts.has(h.id)) continue;
      const d = npcs.find((n) => n.debug.dead && n.debug.hutId === h.id);
      if (d) { vacant = h; prev = d; break; }
    }
    if (!vacant) return null;
    const used = new Set(npcs.filter((n) => !n.debug.dead).map((n) => n.name));
    const pool = [...NEWCOMERS, ...SETTLERS];
    const pi = pool.findIndex((p) => !used.has(p.name));
    if (pi < 0) return null;
    const P = pool[pi];
    const id = 'settler_' + vacant.id + '_' + (settlerSerial++);
    // some chance that a settler moving into a vacant cottage is a fisherman
    const role = (P.role !== 'fisher' && Math.random() < 0.25) ? 'fisher' : P.role;
    const npc = createNpc({ id, name: P.name, role, model: P.model, tint: P.tint, h: P.h }, vacant, npcs.length, { replacement: true, preset: pi });
    const dayIdx = env && Number.isFinite(env.day) ? env.day : Math.floor(now / 480);
    npc.debug.foodDay = dayIdx; npc.debug.lastDaySeen = dayIdx;
    if (vacant.tenantId && prev && vacant.tenantId === prev.id) vacant.tenantId = npc.id;
    nextReplacementAt = now + REPLACEMENT_EVERY;
    emit('settler', { npc, hut: vacant, replaced: prev });
    return npc;
  }

  /** Sword violence in front of others: witnesses lose trust in the god (they know the avatar is the god's). */
  function witnessCruelty(x, z, radius = 11, amount = 6, exclude = null) {
    let n = 0;
    for (const npc of npcs) {
      if (npc === exclude) continue;
      const S = npc.debug;
      if (S.dead || S.held || S.falling || S.wading || S.script) continue;
      if (S.act && (S.act.type === 'sleep' || S.act.type === 'shelter' || S.act.type === 'convert')) continue;
      if (npc.group && npc.group.visible === false) continue;
      if (Math.hypot(npc.pos.x - x, npc.pos.z - z) > radius) continue;
      if (npc.isFollower) S.devotion = clamp(S.devotion - 0.035, 0, 1);
      else { S.trust = clamp(S.trust - amount, 0, TRUST_MAX); S.lastGain = 'witness'; checkTrustReady(npc); }
      n++;
    }
    return n;
  }

  /** The pilgrim slew a wild beast nearby: witness villagers warm to the god. Returns how many. */
  function rewardSlay(x, z, radius = 12, amount = 8) {
    let n = 0;
    for (const npc of npcs) {
      const S = npc.debug;
      if (S.dead || S.banned || S.held || S.falling || S.wading || S.script) continue;
      if (Math.hypot(npc.pos.x - x, npc.pos.z - z) > radius) continue;
      if (S.isFollower) S.devotion = clamp(S.devotion + 0.03, 0, 1);
      else { S.trust = clamp(S.trust + amount, 0, TRUST_MAX); checkTrustReady(npc); }
      n++;
    }
    return n;
  }

  // ---------------- manager-wide operations ----------------
  /** Could this villager stop and listen to a sermon right now? (awake, out and about, free) */
  function listenerReady(n) {
    const S = n.debug;
    if (!S || S.dead || S.banned || S.held || S.falling || S.wading || S.script) return false;
    if (!n.group || n.group.visible === false) return false;          // asleep / sheltering indoors
    if (S.act && (S.act.type === 'sleep' || S.act.type === 'shelter' || S.act.type === 'convert' ||
        S.act.type === 'preach' || S.act.type === 'listen' || S.act.type === 'steal')) return false;
    if (S.task && (S.task.type === 'sleep' || S.task.type === 'shelter')) return false;
    if (S.leg === 'inside' || S.leg === 'toDoor') return false;
    return true;
  }
  function nearestNonFollower(x, z, maxDist = 12) {
    let best = null, bd = maxDist;
    for (const n of npcs) {
      if (n.isFollower) continue;
      if (!listenerReady(n)) continue;
      const d = Math.hypot(n.pos.x - x, n.pos.z - z);
      if (d < bd) { bd = d; best = n; }
    }
    return best;
  }
  function nonFollowerCount() { let c = 0; for (const n of npcs) if (!n.debug.dead && !n.isFollower) c++; return c; }

  /** Nearest village keeper (cottage owner) who can take in a newly spawned animal. */
  function nearestKeeper(x, z, maxDist = 80) {
    let best = null, bd = maxDist;
    for (const n of npcs) {
      if (n.debug.dead || n.keeper === false || n.debug.banned) continue;
      const d = Math.hypot(n.pos.x - x, n.pos.z - z);
      if (d < bd) { bd = d; best = n; }
    }
    return best;
  }

  /**
   * A follower preached from (x, z): everyone in earshot hears it. `pulse` is the
   * beat of the sermon (0, 1, 2 …): the first lands fully, later beats echo softer.
   */
  function hearSermon(preacher, x, z, radius = SERMON_RADIUS, pulse = 0) {
    let heard = 0;
    for (const n of npcs) {
      if (n === preacher) continue;
      const S = n.debug;
      if (S.dead || S.banned || S.held || S.falling || S.wading) continue;
      if (S.act && (S.act.type === 'sleep' || S.act.type === 'shelter' || S.act.type === 'convert')) continue;
      if (Math.hypot(n.pos.x - x, n.pos.z - z) > radius) continue;
      if (n.isFollower) {
        // followers take heart from a good sermon
        n.devotion = clamp(S.devotion + (pulse === 0 ? 0.026 : 0.01), 0, 1);
      } else {
        // listeners give a little trust — never a conversion on its own
        const st = n.stance;
        let pts = st === 'fanatic' ? 2.6 : st === 'curious' ? 2.0 : 1.3;
        if (pulse > 0) pts *= 0.35;
        S.trust = clamp(S.trust + pts, 0, TRUST_MAX);
        if (pulse === 0 && S.aweT <= 0.5) { S.aweLook = { x, z }; S.aweBy = preacher ? preacher.name : null; }
        S.aweT = Math.max(S.aweT, 2.75);
        if (n.stance === 'fanatic' && pulse === 0 && !S.scoffed) { S.scoffed = true; emit('scoff', n); }
        checkTrustReady(n);
      }
      heard++;
    }
    return heard;
  }

  /** Someone prayed at (x, z) — quiet witness for those nearby. */
  function witnessPrayer(x, z, radius = 8.5, except = null) {
    let heard = 0;
    for (const n of npcs) {
      const S = n.debug;
      if (n === except) continue;
      if (S.dead || S.banned || S.held || S.falling) continue;
      if (Math.hypot(n.pos.x - x, n.pos.z - z) > radius) continue;
      if (n.praying) continue;
      if (n.isFollower) {
        if (S.devotion < 0.98) { n.devotion = S.devotion + 0.01; }
        continue;
      }
      const st = n.stance;
      const pts = st === 'fanatic' ? 0.7 : st === 'curious' ? 1.2 : 1.6;
      S.trust = clamp(S.trust + pts, 0, TRUST_MAX);
      if (st === 'fanatic' && !S.scoffed) { S.scoffed = true; emit('scoff', n); }
      checkTrustReady(n);
      heard++;
    }
    return heard;
  }

  /** A power was cast: everyone sees it (or feels it), and their hearts move. */
  function onMiracle(key) {
    const base = MIRACLE_GAIN[key] || 0.04;
    const trustBase = TRUST_MIRACLE[key] || 2.2;
    for (const n of npcs) {
      const S = n.debug;
      if (S.dead || S.banned) continue;
      if (n.isFollower) {
        let gain = base * 0.45;
        if (S.act && (S.act.type === 'sleep' || S.act.type === 'shelter')) gain *= 0.5;
        n.devotion = clamp(S.devotion + gain, 0, 1);
      } else {
        let pts = trustBase;
        if (S.act && (S.act.type === 'sleep' || S.act.type === 'shelter')) pts *= 0.5;
        S.trust = clamp(S.trust + pts, 0, TRUST_MAX);
        if (S.aweT <= 0.6) { S.aweLook = { x: 0, z: 0 }; S.aweBy = null; }
        S.aweT = Math.max(S.aweT, 2.8);
        checkTrustReady(n);
      }
    }
  }

  /** After a trust change made from the manager side: refresh stance & readiness. */
  function checkTrustReady(n) {
    const S = n.debug;
    if (n.isFollower) return;
    const key = S.trust >= 60 ? 'drawn' : S.trust >= 26 ? 'curious' : 'fanatic';
    if (key !== S.stance) {
      const prev = S.stance;
      S.stance = key;
      emit('stance', { npc: n, from: prev, to: key });
    }
    if (S.trust >= TRUST_CONVERT && !S.wantConvert) {
      S.wantConvert = true;
      emit('readyConvert', { npc: n });
    }
  }

  /** A weather power was just cast: villagers who were wishing for exactly that sky get their wish. */
  function onWeather(key, isNight = false) {
    let granted = 0;
    for (const n of npcs) {
      if (n.debug.dead || n.isFollower || n.debug.banned) continue;
      if (n.onWeather && n.onWeather(key, isNight)) granted++;
    }
    return granted;
  }

  /**
   * Can a thief try the till right now? A non-empty till always allows the attempt —
   * it just may not succeed. `watchers` lists every shopkeeper (or spouse) in sight of
   * the stall; if any of them is there when the coins are lifted, the thief is caught.
   */
  function canStealNow() {
    const shop = village && village.shop;
    if (!shop || shop.till <= 0) return { ok: false, reason: 'empty', till: shop ? Math.floor(shop.till) : 0, watchers: [] };
    const watchers = [];
    const watchR = 7.0 + 3.0 * townVigilance;
    for (const n of npcs) {
      if (!n.shopkeeper) continue;
      const S = n.debug;
      if (S.dead || S.banned) continue; // slain or exiled
      if (S.held || S.falling) continue; // carried away in the god's hand
      if (n.group && n.group.visible === false) continue; // asleep indoors
      if (Math.hypot(n.pos.x - SHOP.x, n.pos.z - SHOP.z) < watchR) watchers.push(n.name);
    }
    return { ok: true, reason: 'ok', till: Math.floor(shop.till), watchers, risky: watchers.length > 0, vigilance: Math.round(townVigilance * 100) / 100 };
  }

  /**
   * The shopkeeper standing at the stall right now (on shift, near the counter) — the
   * avatar can talk to them with E to open the buy/sell window.
   */
  function keeperAtStall(tod) {
    const shop = village && village.shop;
    if (!shop || shop.abandoned) return null;
    const t = Number.isFinite(Number(tod)) ? Number(tod) : 12;
    for (const n of npcs) {
      if (!n.shopkeeper) continue;
      const d = n.debug;
      if (!d || d.dead || d.banned || d.held || d.falling || d.wading || d.script) continue;
      if (n.group && n.group.visible === false) continue;
      if (!shopkeeperOnShift(n, t)) continue;
      const nearStall = Math.hypot(n.pos.x - SHOP.seller.x, n.pos.z - SHOP.seller.z) < 3.0 || (d.act && d.act.type === 'tendShop');
      if (nearStall) return n;
    }
    return null;
  }

  /** Nudge a follower to preach (the inspector button / the E key while carrying). */
  function nudgePreach(npc) {
    if (!npc) return { ok: false, reason: 'none' };
    if (npc === 'first') npc = null;
    const S = npc.debug;
    if (!npc.isFollower) return { ok: false, reason: 'notfollower' };
    if (S.devotion < PREACH_MIN_DEVOTION) return { ok: false, reason: 'devotion' };
    if (S.act && (S.act.type === 'sleep' || S.act.type === 'shelter')) return { ok: false, reason: S.act.type === 'sleep' ? 'asleep' : 'sheltering' };
    const x = S.held ? S.holdX : npc.pos.x, z = S.held ? S.holdZ : npc.pos.z;
    const l = nearestNonFollower(x, z, 12);
    if (!l) return { ok: false, reason: 'alone' };
    S.preachPending = true;
    npc.wakeForPreach();
    return { ok: true, listener: l };
  }

  function setVisible(v) { group.visible = v; }

  Object.assign(api, {
    update(dt, time, env) {
      if (env && Number.isFinite(env.elapsed)) {
        lastSimTime = env.elapsed;
        if (settlerSerial === 0) settlerSerial = Math.floor(env.elapsed * 10);
      }
      // the town's watchfulness fades slowly when no more thieves are caught
      townVigilance = Math.max(0, townVigilance - dt * 0.0004);
      // the stall keeps a small morning trading float so villagers can always sell their goods
      if (village && village.shop && !village.shop.abandoned) {
        const dayNow = env && Number.isFinite(env.day) ? env.day : Math.floor(((env && env.elapsed) || 0) / 480);
        if (shopFloatDay !== dayNow) {
          shopFloatDay = dayNow;
          if ((village.shop.till || 0) < 30) village.shop.till = 30;
        }
      }
      for (const n of npcs) n.update(dt, time, env);
      updateHousing(env);
      trySpawnSettler(env);
    },
    listenerReady,
    blockAllNav,
    snapshotEconomy() {
      const sh = village && village.shop;
      return {
        loans: ledger.map((l) => ({ ...l })),
        till: sh ? sh.till : 45,
        vigilance: Math.round(townVigilance * 100) / 100,
        nextReplacementAt,
        shop: sh ? { abandoned: !!sh.abandoned, abandonedAt: sh.abandonedAt || 0, looted: !!sh.looted, lootedBy: sh.lootedBy || null, lootedAt: sh.lootedAt || 0, wood: sh.wood || 0, stock: { ...(sh.stock || {}) } } : null,
      };
    },
    restoreEconomy(saved) {
      nextReplacementAt = saved && Number.isFinite(Number(saved.nextReplacementAt)) ? Number(saved.nextReplacementAt) : 0;
      ledger.length = 0;
      if (saved && Array.isArray(saved.loans)) for (const l of saved.loans) if (l && l.from && l.to && l.amount > 0) ledger.push({ from: l.from, to: l.to, amount: Math.floor(l.amount) });
      const sh = village && village.shop;
      if (sh) {
        const ss = (saved && saved.shop) || {};
        sh.till = saved && Number.isFinite(saved.till) ? Math.max(0, saved.till) : SHOP.till;
        sh.abandoned = !!ss.abandoned;
        sh.abandonedAt = Number.isFinite(Number(ss.abandonedAt)) ? Number(ss.abandonedAt) : 0;
        sh.looted = !!ss.looted;
        sh.lootedBy = ss.lootedBy ? String(ss.lootedBy) : null;
        sh.lootedAt = Number.isFinite(Number(ss.lootedAt)) ? Number(ss.lootedAt) : 0;
        sh.wood = Math.max(0, Math.floor(Number(ss.wood) || 0));
        const st = (ss && ss.stock) || {};
        sh.stock = {};
        for (const k of ITEM_KEYS) sh.stock[k] = Math.max(0, Math.floor(Number(st[k]) || 0));
        // older saves only kept the wood stock under `wood`
        if (!sh.stock.log && sh.wood) sh.stock.log = Math.max(0, Math.floor(sh.wood));
        // no keeper left (older saves may not have stored this): the shop is abandoned
        if (!livingShopkeepers().length) {
          sh.abandoned = true;
          if (!sh.abandonedAt) sh.abandonedAt = lastSimTime;
        }
        if (sh.abandoned && !sh.looted && sh.till > 0) assignAbandonedShopLooter(true);
      }
      townVigilance = saved && Number.isFinite(saved.vigilance) ? clamp(saved.vigilance, 0, 1) : 0;
    },
    getVigilance() { return townVigilance; },
    setVigilance(v) { townVigilance = clamp(Number(v) || 0, 0, 1); },
    onMiracle, onWeather, hearSermon, witnessPrayer, nudgePreach, canStealNow, rewardSlay, witnessCruelty, keeperAtStall,
    nearestNonFollower, nonFollowerCount, nearestKeeper, setVisible,
    restoreAll(list = []) {
      if (!Array.isArray(list)) return;
      for (const d of list) {
        let n = npcs.find((x) => x.id === d.id);
        if (!n) {
          const hut = village.huts.find((h) => h.id === d.hutId);
          if (hut && d.replacement) {
            n = createNpc({ id: d.id, name: d.name2 || 'Settler', role: d.role2 || 'settler', model: d.model2 || 'Rogue', tint: d.tint2 || [1, 1, 1], h: d.h2 || 1.2 }, hut, npcs.length, { replacement: true, preset: d.preset });
          } else if (hut) {
            const pr = NEWCOMERS[(Number.isInteger(d.preset) ? d.preset : 0) % NEWCOMERS.length];
            n = createNpc({ id: d.id, name: pr.name, role: pr.role, model: pr.model, tint: pr.tint, h: pr.h }, hut, npcs.length, { tenant: true, preset: d.preset });
          }
        }
        if (n) n.restore(d);
      }
    },
  });
  Object.defineProperty(api, 'onEvent', {
    set(fn) { onEvent = fn; },
    get() { return onEvent; },
  });
  Object.defineProperty(api, 'nextReplacementAt', { get() { return nextReplacementAt; } });
  Object.defineProperty(api, 'believers', { get() { return npcs.filter((n) => !n.debug.dead && n.isFollower); } });
  Object.defineProperty(api, 'nonFollowers', { get() { return npcs.filter((n) => !n.debug.dead && !n.isFollower); } });
  Object.defineProperty(api, 'loans', { get() { return ledger.map((l) => ({ ...l })); } });
  return api;
}
