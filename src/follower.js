// The first follower: one KayKit wanderer who finds the idol, becomes a
// believer (marked by a small golden halo), and lives a small life in the
// clearing. They get hungry, gather the timber the god fells, raise a shelter
// from it, milk the cattle the god sends, take shelter from rain under their
// roof, sleep at night, and pray at the idol.
//
// Their `devotion` (0..1) is what feeds Faith (see faith.js): it grows when
// their needs are met and they pray, and falls when they are hungry or left
// out in the rain.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Anim, STRIP } from './villagers.js';
import { clamp, damp, dampAngle, rng, TAU } from './util.js';
import { createNav } from './nav.js';
import { makeLogMesh } from './homestead.js';
import { FOLLOWERS_BASE, FOLLOWERS_DEVOTION, PREACH_MIN_DEVOTION, PREACH_TALK_FOR } from './faith.js';
import { makeStarSprite, animateFavouriteStar } from './star.js';

const MODEL_URL = './models/villagers/Rogue_Hooded.glb';
const HEIGHT = 1.23;
const TINT = [1.04, 0.95, 0.84];

export const PRAY_SPOT = { x: 0.12, z: 3.05 };

const WALK_SPEED = 1.0;
const WALK_TS = 1.32;
const HUNGER_RATE = 0.0115;    // 0 → 1 in ~87 s awake
const FOOD_HUNGRY = 0.6;       // where they start looking for a cow
const PRAY_EVERY = 26;         // seconds between prayer visits
const PRAY_FOR = 5.6;
const NO_PROGRESS = 0.5;
const BLOCK_CONFIRM = 0.6;
const PREACH_FOR = 8.0;

export async function loadFollower({ world, scene, idolField = null, asFollower = true, start = PRAY_SPOT }) {
  const gltf = await new GLTFLoader().loadAsync(MODEL_URL);
  const root = gltf.scene;

  // same bind-pose measuring as the rest of the cast
  const box = new THREE.Box3().setFromObject(root);
  const bindH = Math.max(0.5, box.max.y - box.min.y);
  root.scale.setScalar(HEIGHT / bindH);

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
      c.color = c.color.clone().multiply(new THREE.Color(...TINT));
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

  const group = new THREE.Group();
  group.name = 'Follower';
  group.add(root);
  scene.add(group);
  const pos = group.position;

  const anim = new Anim(new THREE.AnimationMixer(root), gltf.animations);

  // ---------------- the follower's mark: a small floating halo ----------------
  const mark = new THREE.Group();
  {
    const haloMat = new THREE.MeshBasicMaterial({ color: '#ffd98a', toneMapped: false, fog: false });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.021, 8, 28), haloMat);
    ring.rotation.x = Math.PI / 2;
    mark.add(ring);
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.042, 0), haloMat);
    gem.position.set(0, 0, 0.16);
    mark.add(gem);
    // soft radial glow behind the ring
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
    mark.position.set(0, 1.52, 0);
    mark.visible = false;
    group.add(mark);
  }

  // floating name label above the halo (same pill style as the villagers & animals)
  const tagCanvas = document.createElement('canvas');
  tagCanvas.width = 256; tagCanvas.height = 80;
  const tagTex = new THREE.CanvasTexture(tagCanvas);
  tagTex.colorSpace = THREE.SRGBColorSpace;
  const nameTag = new THREE.Sprite(new THREE.SpriteMaterial({ map: tagTex, transparent: true, depthWrite: false, depthTest: true, opacity: 0.95 }));
  nameTag.scale.set(1.4, 0.4375, 1);
  nameTag.position.set(0, 1.98, 0);
  nameTag.renderOrder = 5;
  nameTag.visible = false;
  group.add(nameTag);
  const favStar = makeStarSprite(0.32);
  favStar.userData.baseY = 2.34;
  favStar.position.set(0, 2.34, 0);
  group.add(favStar);
  {
    const c = tagCanvas.getContext('2d');
    const txt = 'Mira \u2726';
    c.font = '600 26px "Cormorant Garamond", Georgia, serif';
    const w = Math.min(246, c.measureText(txt).width + 36);
    const x0 = (256 - w) / 2;
    c.fillStyle = 'rgba(34, 24, 13, 0.66)';
    c.strokeStyle = 'rgba(255, 214, 140, 0.85)';
    c.lineWidth = 2;
    const rr = 17;
    c.beginPath();
    c.moveTo(x0 + rr, 17); c.lineTo(x0 + w - rr, 17); c.quadraticCurveTo(x0 + w, 17, x0 + w, 17 + rr);
    c.lineTo(x0 + w, 63 - rr); c.quadraticCurveTo(x0 + w, 63, x0 + w - rr, 63);
    c.lineTo(x0 + rr, 63); c.quadraticCurveTo(x0, 63, x0, 63 - rr);
    c.lineTo(x0, 17 + rr); c.quadraticCurveTo(x0, 17, x0 + rr, 17); c.closePath();
    c.fill(); c.stroke();
    c.fillStyle = '#ffe9bf'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(txt, 128, 41, 230);
    tagTex.needsUpdate = true;
    nameTag.userData.text = txt;
  }

  // log carried over the shoulder (hidden unless carrying)
  const carryMesh = makeLogMesh(0.72, 0.1);
  // rides above the shoulder, clear of the hood, the arms and the halo
  carryMesh.position.set(0.33, 1.25, -0.12);
  carryMesh.rotation.set(0.06, Math.PI / 2 + 0.2, 0.1);
  carryMesh.visible = false;
  group.add(carryMesh);

  // ---------------- state ----------------
  // the walkable map: the clearing, the long forest trail and the far village (r ≤ 80)
  const nav = createNav({
    half: 80, cell: 0.45,
    obstacles: world.obstacles.filter((o) => !o.slab && !o.rest),
    idolField,
    river: world.river, // the river is not walkable — dropped in, they wade out to the bank
  });
  const WALK_R = nav.half - 0.8;

  const y0 = Math.atan2(-start.x, -start.z); // facing the idol
  const S = {
    state: 'think', thinkT: 0.4,
    task: null, act: null,
    path: null, pathI: 0, navGoal: null,
    paused: false, blockedT: 0, wpIdx: -1, wpBestD: Infinity, wpT: 0,
    stuck: 0, lastCheck: { x: 0, z: 0 }, repaths: 0,
    script: null, scriptDone: true,
    yaw: y0, targetYaw: y0,
    devotion: asFollower ? 0.08 : 0,
    hunger: 0.22,
    isFollower: asFollower,
    favourite: false,
    // standing among the villagers: kind acts raise it, pestering listeners / being
    // caught stealing lower it. Poor reputation → listeners brush past the sermons.
    reputation: 0.7,
    carrying: false,
    praying: false,
    sheltered: false,
    sincePray: 10,
    activity: 'looking around',
    emitT: 0,
    // the god's hand
    held: false, falling: false, vy: 0, holdX: 0, holdZ: 0, lift: 2.0,
    wading: null,
    // preaching
    preaching: false, preachPending: false, preachTrip: false, preachCooldown: 0,
    autoPreachIn: 52, sincePreach: 0,
    hasJumpIdle: gltf.animations.some((c) => c.name === 'Jump_Idle'),
    fleeT: 0, fleeFrom: null,
    hp: 60, maxHp: 60, hpT: 0, dead: false, deadAt: 0, graveBuilt: false,
  };
  pos.set(start.x, world.groundHeight(start.x, start.z) - 0.015, start.z);
  group.rotation.y = y0;
  mark.visible = asFollower;
  anim.play('Idle', { fade: 0 });
  S.lastCheck.x = pos.x; S.lastCheck.z = pos.z;
  // collision circle (shared with the avatar): grows over the fallen body, shrinks for the grave
  const blocker = { x: pos.x, z: pos.z, r: 0.3 };

  let blockers = [];
  let onEvent = null;
  const emit = (name, data) => { if (onEvent) onEvent(name, data); };

  // ---------------- path helpers ----------------
  function planPath() {
    if (!S.task || !S.task.target) { S.path = null; return; }
    const res = nav.findPath(pos.x, pos.z, S.task.target.x, S.task.target.z, blockers, 0.46, 0.45);
    S.path = res.points;
    S.pathI = 0;
    S.navGoal = res.goal;
    S.wpIdx = -1; S.wpBestD = Infinity; S.wpT = 0;
  }

  function playWalk() {
    if (S.task && S.task.type === 'flee') anim.play('Running_A', { fade: 0.2, loop: true, timeScale: 1.4, restart: true });
    else anim.play('Walking_A', { fade: 0.24, timeScale: WALK_TS });
  }

  // When the hut is finished it becomes a solid obstacle for the nav grid; the
  // doorway legs in startTask/walkUpdate handle entering and leaving through
  // its open front so nobody walks through the walls or roof.
  function blockHutInNav(site) {
    if (!nav || !nav.base) return;
    const R = 0.86;
    for (let iz = 0; iz < nav.n; iz++) {
      for (let ix = 0; ix < nav.n; ix++) {
        if (Math.hypot(nav.cx(ix) - site.x, nav.cz(iz) - site.z) < R) nav.base[iz * nav.n + ix] = 1;
      }
    }
  }

  /** Slain by the sword: stop everything, play the death clip and lie where she fell. */
  function dieFollower() {
    S.dead = true; S.hp = 0; S.isFollower = false; S.fleeT = 0;
    S.script = null; S.scriptDone = true;
    S.state = 'act'; S.task = null; S.path = null; S.praying = false; S.preaching = false;
    S.act = { type: 'dead', t: 0, dur: 9999, clip: 'Death_A' };
    S.held = false; S.falling = false; S.vy = 0; S.wading = null;
    S.deadAt = S.env && Number.isFinite(S.env.elapsed) ? S.env.elapsed : 0;
    S.graveBuilt = false;
    blocker.r = 0.72;
    root.visible = true;
    anim.play('Death_A', { fade: 0.12, loop: false, clampEnd: true, restart: true, timeScale: 1.05 });
    nameTag.visible = false; mark.visible = false; favStar.visible = false; carryMesh.visible = false;
    emit('died');
  }

  function enterThink(delay = 0.4) {
    S.state = 'think';
    S.thinkT = delay;
    S.act = null;
    S.task = null;
    S.path = null;
    S.paused = false; S.blockedT = 0;
    S.praying = false;
    S.preaching = false;
    anim.play('Idle', { fade: 0.3 });
  }

  function faceTowards(x, z) {
    S.targetYaw = Math.atan2(x - pos.x, z - pos.z);
  }

  // ---------------- choosing what to do ----------------
  function pickWanderSpot(env) {
    const shelter = env.homestead.site;
    for (let k = 0; k < 28; k++) {
      const a = Math.random() * TAU;
      const r = 3.55 + Math.random() * 2.2;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (Math.hypot(x - shelter.x, z - shelter.z) < 1.7) continue;
      if (Math.hypot(x - PRAY_SPOT.x, z - PRAY_SPOT.z) < 0.7) continue;
      let bad = false;
      for (const o of world.obstacles) {
        if (o.slab) continue;
        if (Math.hypot(x - o.x, z - o.z) < o.r + 0.75) { bad = true; break; }
      }
      if (bad) continue;
      return { x, z };
    }
    return { x: PRAY_SPOT.x + 1.2, z: PRAY_SPOT.z + 1.2 };
  }

  function chooseTask(env) {
    const { wx, night, homestead, cattle } = env;
    const wet = wx.rain > 0.3 || wx.storm > 0.15;
    // a wild animal is after Mira: run from it until it gives up
    if (S.fleeT > 0 && S.fleeFrom) {
      let ax = pos.x - S.fleeFrom.x, az = pos.z - S.fleeFrom.z;
      let d = Math.hypot(ax, az);
      if (d < 0.2) { const a = Math.random() * TAU; ax = Math.cos(a); az = Math.sin(a); d = 1; }
      let tx = pos.x + (ax / d) * 10, tz = pos.z + (az / d) * 10;
      const tr = Math.hypot(tx, tz);
      const lim = WALK_R - 1;
      if (tr > lim) { tx *= lim / tr; tz *= lim / tr; }
      return { type: 'flee', target: { x: tx, z: tz } };
    }
    if (S.carrying) {
      return { type: 'deliver', target: { x: homestead.door.x, z: homestead.door.z } };
    }
    // a nudge from the god: go and preach to the nearest non-believer in earshot
    if (S.preachPending) {
      if (S.devotion >= PREACH_MIN_DEVOTION && env.npcs) {
        const l = env.npcs.nearestNonFollower(S.held ? S.holdX : pos.x, S.held ? S.holdZ : pos.z, 13);
        if (l) return { type: 'preach', listener: l, target: { x: l.pos.x, z: l.pos.z } };
      }
      S.preachPending = false;
      emit('preachNoOne');
    }
    if (S.hunger > FOOD_HUNGRY) {
      const cow = cattle.nearestReady(pos.x, pos.z);
      if (cow) return { type: 'eat', cow, target: { x: cow.pos.x, z: cow.pos.z } };
    }
    // milk / collect from the animals that are hers (dropped near her or found out wandering)
    if (cattle.nearestReadyFor) {
      const mine = cattle.nearestReadyFor('first', pos.x, pos.z, 30);
      if (mine) return { type: 'collect', animal: mine, target: { x: mine.pos.x, z: mine.pos.z } };
    }
    if (wet && homestead.built) {
      return { type: 'shelter', target: { x: homestead.inside.x, z: homestead.inside.z } };
    }
    if (!homestead.built && homestead.logs.length) {
      let best = null, bd = 1e9;
      for (const l of homestead.logs) {
        if (l.state !== 'rest' || l.claimed || l.ownerId !== 'first') continue;
        const d = Math.hypot(l.x - pos.x, l.z - pos.z);
        if (d < bd) { bd = d; best = l; }
      }
      if (best) return { type: 'getLog', log: best, target: { x: best.x, z: best.z } };
    }
    if (night > 0.55 && homestead.built) {
      return { type: 'sleep', target: { x: homestead.inside.x, z: homestead.inside.z } };
    }
    // occasionally, of their own accord, they set out to preach to the village
    if (S.preachTrip) {
      if (S.devotion >= PREACH_MIN_DEVOTION && env.npcs && wx.rain < 0.3 && night < 0.45) {
        const l = env.npcs.nearestNonFollower(pos.x, pos.z, 200);
        if (l) return { type: 'preach', listener: l, target: { x: l.pos.x, z: l.pos.z } };
      }
      S.preachTrip = false;
    }
    if (S.sincePray > PRAY_EVERY && wx.rain < 0.35) {
      return { type: 'pray', target: { x: PRAY_SPOT.x, z: PRAY_SPOT.z } };
    }
    return { type: 'wander', target: pickWanderSpot(env) };
  }

  function startTask(task) {
    if (!task) { enterThink(0.4); return; }
    // The finished hut is solid: go in and out through its open front only.
    const home = S.env ? S.env.homestead : null;
    if (home && home.built) {
      const nearHut = Math.hypot(pos.x - home.inside.x, pos.z - home.inside.z) < 0.8;
      if (task.type === 'shelter' || task.type === 'sleep') {
        if (!nearHut) { task.leg = 'toDoor'; task.target = { x: home.door.x, z: home.door.z }; }
      } else if (nearHut) {
        task.leg = 'outDoor'; task.realTarget = task.target; task.target = { x: home.door.x, z: home.door.z };
      }
    }
    S.task = task;
    S.state = 'walk';
    S.paused = false; S.blockedT = 0;
    S.stuck = 0; S.lastCheck.x = pos.x; S.lastCheck.z = pos.z;
    if (task.leg === 'outDoor') {
      // straight out through the doorway (the inside cell is blocked in the nav grid)
      S.path = [{ x: task.target.x, z: task.target.z }]; S.pathI = 0;
      S.navGoal = { x: task.target.x, z: task.target.z };
      S.wpIdx = -1; S.wpBestD = Infinity; S.wpT = 0;
    } else {
      planPath();
    }
    playWalk();
  }

  // ---------------- timed activities ----------------
  function beginAct(type, dur, clip, { loop = false, clampEnd = true, timeScale = 1 } = {}) {
    S.state = 'act';
    S.act = { type, t: 0, dur, clip };
    anim.play(clip, { fade: 0.22, loop, clampEnd, timeScale, restart: true });
  }

  function startArrivalAct(env) {
    const t = S.task;
    if (t.type === 'getLog') {
      faceTowards(t.log.x, t.log.z);
      beginAct('pickLog', Math.min(1.3, Math.max(0.85, anim.duration('PickUp') - 0.1)), 'PickUp');
    } else if (t.type === 'deliver') {
      faceTowards(env.homestead.site.x, env.homestead.site.z);
      beginAct('deposit', Math.max(0.85, Math.min(1.35, anim.duration('Interact') - 0.1)), 'Interact');
    } else if (t.type === 'eat') {
      faceTowards(t.cow.pos.x, t.cow.pos.z);
      beginAct('eat', 2.0, 'Use_Item');
    } else if (t.type === 'collect') {
      faceTowards(t.animal.pos.x, t.animal.pos.z);
      beginAct('collect', 1.9, 'Use_Item');
    } else if (t.type === 'pray') {
      faceTowards(0, 0);
      S.praying = true;
      S.sincePray = 0;
      emit('prayStart');
      beginAct('pray', PRAY_FOR, 'Spellcast_Raise', { loop: true, clampEnd: false, timeScale: 0.92 });
    } else if (t.type === 'preach') {
      // walk up and start a conversation — the listener decides whether to stop and listen
      S.preaching = true;
      S.preachPending = false;
      S.preachTrip = false;
      const l = t.listener;
      const now = env && Number.isFinite(env.elapsed) ? env.elapsed : 0;
      const self = { id: 'first', name: 'Mira', debug: S, pos };
      let res = { listen: false, reason: 'gone' };
      if (l && l.beginListen && l.group && l.group.visible !== false) res = l.beginListen(self, now);
      if (l && l.pos) faceTowards(l.pos.x, l.pos.z);
      const listened = !!res.listen;
      S.talkTarget = l || null;
      beginAct('preach', listened ? PREACH_TALK_FOR + 0.3 : 2.2, 'Spellcast_Long', { loop: true, clampEnd: false, timeScale: 0.95 });
      emit('preachStart', { preacher: self, listener: l || null, accepted: listened, reason: res.reason });
      if (!listened) emit('preachIgnored', { preacher: self, listener: l || null, reason: res.reason });
      // pestering the same listener, or being brushed off, dents Mira's reputation
      if (l && l.debug) {
        const rec = (l.debug.preachLog || []).length;
        if (rec >= 2) S.reputation = clamp(S.reputation - 0.035, 0, 1);
      }
      if (!listened) S.reputation = clamp(S.reputation - 0.015, 0, 1);
    } else if (t.type === 'shelter') {
      S.targetYaw = env.homestead.site.yaw; // face out of the hut, toward the idol
      beginAct('shelter', 0.2, 'Idle', { loop: true });
    } else if (t.type === 'sleep') {
      beginAct('sleep', 0.2, 'Sit_Floor_Idle', { loop: true });
      S.targetYaw = env.homestead.site.yaw + 0.5;
    } else if (t.type === 'flee') {
      // catch a breath, then bolt again while the beast is still after her
      beginAct('idle', 0.35 + Math.random() * 0.45, 'Idle', { loop: true });
    } else { // wander
      const d = 1.2 + Math.random() * 2.2;
      beginAct('idle', d, 'Idle', { loop: true });
    }
  }

  function finishAct(env) {
    const a = S.act, t = S.task;
    if (!a) return;
    if (a.type === 'pickLog') {
      if (t && t.log) {
        if (env.homestead.takeLog(t.log)) {
          S.carrying = true;
          S.devotion = clamp(S.devotion + 0.02, 0, 1);
          emit('pickup');
        }
      }
      enterThink(0.1);
    } else if (a.type === 'deposit') {
      S.carrying = false;
      const res = env.homestead.deliverLog();
      S.devotion = clamp(S.devotion + (res.complete ? 0.11 : 0.035), 0, 1);
      if (res.complete) S.reputation = clamp(S.reputation + 0.05, 0, 1); // raising her own roof is a hopeful, helpful sight
      if (res.complete && !S.hutBlocked) { S.hutBlocked = true; blockHutInNav(env.homestead.site); }
      emit('deposit', res);
      if (res.complete) emit('built');
      enterThink(0.45);
    } else if (a.type === 'eat') {
      if (t && t.cow) env.cattle.tend(t.cow);
      S.hunger = 0.05;
      S.devotion = clamp(S.devotion + 0.06, 0, 1);
      emit('eat');
      enterThink(0.5);
    } else if (a.type === 'collect') {
      if (t && t.animal) env.cattle.tend(t.animal);
      S.devotion = clamp(S.devotion + 0.03, 0, 1);
      emit('collect');
      enterThink(0.5);
    } else if (a.type === 'pray') {
      S.praying = false;
      S.devotion = clamp(S.devotion + 0.085, 0, 1);
      emit('pray');
      enterThink(0.35);
    } else if (a.type === 'preach') {
      S.preaching = false;
      S.preachCooldown = 8;
      S.sincePreach = 0;
      if (a.listened !== false) S.devotion = clamp(S.devotion + 0.02, 0, 1);
      S.talkTarget = null;
      emit('preachEnd', { listened: a.listened });
      enterThink(0.4);
    } else {
      if (a.type === 'sleep' || a.type === 'shelter') { S.praying = false; }
      enterThink(0.25 + Math.random() * 0.3);
    }
  }

  // Something worth breaking off a stroll for? (timber waiting, rain with a roof to
  // shelter under, or real hunger when a goat is ready)
  function urgent(env) {
    const { wx, homestead, cattle } = env;
    if (S.preachPending && S.devotion >= PREACH_MIN_DEVOTION) return true;
    if (S.preachTrip && S.devotion >= PREACH_MIN_DEVOTION && env.npcs && env.npcs.nonFollowerCount() > 0) return true;
    if (homestead.logs.some((l) => l.state === 'rest' && !l.claimed && l.ownerId === 'first') && !homestead.built) return true;
    if ((wx.rain > 0.3 || wx.storm > 0.15) && homestead.built) return true;
    if (S.hunger > 0.72 && cattle.nearestReady(pos.x, pos.z)) return true;
    return false;
  }

  // ---------------- per-frame AI ----------------
  function walkUpdate(dt, env) {
    const task = S.task;
    if (!task) { enterThink(0.2); return; }
    if (task.type === 'wander' && urgent(env)) { enterThink(0.15); return; }
    const home = env.homestead;
    // doorway legs for the finished hut (toDoor → inside, inside → outDoor → errand)
    const legGoalD = S.navGoal ? Math.hypot(pos.x - S.navGoal.x, pos.z - S.navGoal.z) : 1e9;
    if (task.leg === 'toDoor') {
      if (legGoalD < 0.42) {
        task.leg = 'inside';
        task.target = { x: home.inside.x, z: home.inside.z };
        S.path = [{ x: task.target.x, z: task.target.z }]; S.pathI = 0;
        S.navGoal = { x: task.target.x, z: task.target.z };
        S.wpIdx = -1; S.wpBestD = Infinity; S.wpT = 0;
        playWalk();
      }
    } else if (task.leg === 'outDoor') {
      if (legGoalD < 0.44) {
        task.leg = null;
        task.target = task.realTarget;
        S.paused = false; S.blockedT = 0;
        planPath(); playWalk();
      }
    }
    // a preaching date follows their listener around the village
    if (task.type === 'preach' && task.listener && !S.paused) {
      const l = task.listener;
      if (Math.hypot(l.pos.x - task.target.x, l.pos.z - task.target.z) > 2.0) {
        task.target.x = l.pos.x; task.target.z = l.pos.z;
        planPath();
      }
    }
    // moving goats: follow them with the route when they drift away
    if (task.type === 'eat' && task.cow) {
      const cow = task.cow;
      if (!cow.ready && !(Math.hypot(pos.x - cow.pos.x, pos.z - cow.pos.z) < 1.25)) { enterThink(0.3); return; }
      if (Math.hypot(cow.pos.x - task.target.x, cow.pos.z - task.target.z) > 0.7) {
        task.target.x = cow.pos.x; task.target.z = cow.pos.z;
        if (!S.paused) planPath();
      }
    }
    if (task.type === 'collect' && task.animal) {
      const an = task.animal;
      if (!an.ready && !(Math.hypot(pos.x - an.pos.x, pos.z - an.pos.z) < 1.25)) { enterThink(0.3); return; }
      if (Math.hypot(an.pos.x - task.target.x, an.pos.z - task.target.z) > 0.7) {
        task.target.x = an.pos.x; task.target.z = an.pos.z;
        if (!S.paused) planPath();
      }
    }

    // arrival checks (not while a doorway leg is still under way)
    let arrived = false;
    const dGoal = legGoalD;
    if (task.leg !== 'toDoor' && task.leg !== 'outDoor') {
      if (task.type === 'eat') arrived = Math.hypot(pos.x - task.cow.pos.x, pos.z - task.cow.pos.z) < 1.05 || dGoal < 0.28;
      else if (task.type === 'collect') arrived = (task.animal && Math.hypot(pos.x - task.animal.pos.x, pos.z - task.animal.pos.z) < 1.05) || dGoal < 0.28;
      else if (task.type === 'preach') arrived = dGoal < 0.34 || (task.listener && Math.hypot(pos.x - task.listener.pos.x, pos.z - task.listener.pos.z) < 2.9);
      else if (task.type === 'getLog') arrived = dGoal < 0.28;
      else if (task.type === 'deliver' || task.type === 'shelter' || task.type === 'sleep') arrived = dGoal < 0.32;
      else if (task.type === 'pray') arrived = dGoal < 0.24;
      else arrived = dGoal < 0.3;
    }
    if (arrived) { S.paused = false; S.blockedT = 0; startArrivalAct(env); return; }

    if (S.paused) {
      S.blockedT += dt;
      if (S.blockedT >= BLOCK_CONFIRM) {
        S.paused = false; S.blockedT = 0; S.repaths++;
        planPath();
        playWalk();
      }
    } else {
      // follow the planned waypoints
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
      const step = Math.min(sd, (task.type === 'flee' ? WALK_SPEED * 2.05 : WALK_SPEED) * dt);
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
      // never overlap the pilgrim (walking or the god-view statue), villagers or fallen bodies
      for (const b of blockers) {
        if (!b || b === blocker) continue;
        const bx = pos.x - b.x, bz = pos.z - b.z;
        const bd = Math.hypot(bx, bz);
        const br = (b.r || 0.26) + 0.27;
        if (bd < br && bd > 1e-4) { pos.x = b.x + (bx / bd) * br; pos.z = b.z + (bz / bd) * br; }
      }
      // stay inside the walkable map (the nav grid covers up to ~43.2 m)
      const rr = Math.hypot(pos.x, pos.z);
      if (rr > WALK_R) { pos.x *= WALK_R / rr; pos.z *= WALK_R / rr; }
      if (step > 0.004) S.targetYaw = Math.atan2(pos.x - ox, pos.z - oz);
      // blocked manners: only stop & reroute after no progress toward the waypoint
      const dWp = Math.hypot(tx - pos.x, tz - pos.z);
      if (dWp < S.wpBestD - 0.04) { S.wpBestD = dWp; S.wpT = 0; }
      else {
        S.wpT += dt;
        if (S.wpT > NO_PROGRESS) {
          S.paused = true; S.blockedT = 0;
          faceTowards(tx, tz);
          anim.play('Idle', { fade: 0.2 });
        }
      }
    }

    // give up gracefully after a long time wedged
    S.stuck += dt;
    if (Math.hypot(pos.x - S.lastCheck.x, pos.z - S.lastCheck.z) > 0.3) {
      S.lastCheck.x = pos.x; S.lastCheck.z = pos.z; S.stuck = 0;
    }
    if (S.stuck > 3.6) { S.stuck = 0; S.paused = false; enterThink(0.5); }
  }

  function actUpdate(dt, env) {
    const a = S.act;
    if (!a) { enterThink(0.2); return; }
    a.t += dt;
    const wx = env.wx;
    if (a.type === 'idle' && S.task && S.task.type === 'wander' && urgent(env)) { enterThink(0.15); return; }
    if (a.type === 'shelter' && !(wx.rain > 0.14 || wx.storm > 0.08)) {
      finishAct(env); return;
    }
    if (a.type === 'sleep' && env.night < 0.3) {
      finishAct(env); return;
    }
    if (a.type === 'pray' || a.type === 'shelter' || a.type === 'sleep' || a.type === 'preach') {
      // hold facing (prayer faces the idol, shelter faces out, preaching faces the listener)
      if (a.type === 'pray') S.targetYaw = Math.atan2(-pos.x, -pos.z);
      const tl = S.talkTarget || (S.task && S.task.listener);
      if (a.type === 'preach' && tl && tl.pos) {
        S.targetYaw = Math.atan2(tl.pos.x - pos.x, tl.pos.z - pos.z);
        // a one-to-one chat ends early once the listener is no longer listening
        if (a.t > 0.6 && (!tl.debug || !(tl.debug.act && tl.debug.act.type === 'listen'))) { finishAct(env); return; }
      }
    }
    if (a.type !== 'shelter' && a.type !== 'sleep' && a.t >= a.dur) {
      finishAct(env); return;
    }
  }

  // ---------------- scripted (cutscene) movement ----------------
  function updateScript(dt) {
    const sc = S.script;
    if (sc.type === 'walk') {
      const p = sc.pts[sc.i];
      const dx = p.x - pos.x, dz = p.z - pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.08) {
        sc.i++;
        if (sc.i >= sc.pts.length) { S.script = null; S.scriptDone = true; anim.play('Idle', { fade: 0.3 }); S.targetYaw = Math.atan2(-pos.x, -pos.z); }
      } else {
        const step = Math.min(d, sc.speed * dt);
        pos.x += (dx / d) * step; pos.z += (dz / d) * step;
        S.targetYaw = Math.atan2(dx, dz);
      }
    }
  }

  // ---------------- frame ----------------
  function update(dt, time, env) {
    if (!(dt > 0)) dt = 0.0001;
    blocker.x = pos.x; blocker.z = pos.z;
    if (S.dead) { anim.update(dt); return; }
    S.env = env;
    const wx = env.wx;
    // asleep or sheltering, Mira is indoors: hide her whole figure (like the villagers)
    // so she is never left sitting in a doorway as a nameless, un-pickable shape.
    const resting = S.act && (S.act.type === 'sleep' || S.act.type === 'shelter');
    root.visible = !resting;
    // the name label floats above the halo whenever Mira is out and about as a follower
    nameTag.visible = S.isFollower && !S.script && !resting;
    favStar.visible = !!S.favourite && S.isFollower && !S.script && !resting;
    if (favStar.visible) animateFavouriteStar(favStar, time, 0.9);

    // needs (always ticking, even during scripted moments)
    S.emitT = Math.max(0, S.emitT - dt);
    S.hunger = Math.min(1, S.hunger + dt * HUNGER_RATE * (resting ? 0.45 : 1));
    S.sheltered = !!(S.act && (S.act.type === 'shelter' || S.act.type === 'sleep'));
    let dDev = -0.0012;
    if (S.hunger > 0.78) dDev -= 0.010;
    const wet = wx.rain > 0.45 || wx.storm > 0.2;
    if (wet && !S.sheltered) dDev -= 0.009 + 0.009 * wx.storm;
    if (S.sheltered && wet) dDev += 0.004;
    S.devotion = clamp(S.devotion + dDev * dt, 0, 1);
    if (!S.script) S.sincePray += dt;
    S.sincePreach += dt;
    S.preachCooldown = Math.max(0, S.preachCooldown - dt);
    if (S.fleeT > 0) S.fleeT = Math.max(0, S.fleeT - dt);
    S.hpT = (S.hpT || 0) + dt;
    if (S.hpT > 6 && S.hp < S.maxHp) S.hp = Math.min(S.maxHp, S.hp + 4 * dt);

    // gentle push toward a nudge: an idle or strolling follower turns to it at once
    if (!S.held && !S.falling && !S.wading && !S.script) {
      if (S.preachPending && S.devotion >= PREACH_MIN_DEVOTION &&
          ((S.state === 'act' && S.act && S.act.type === 'idle') || (S.state === 'walk' && S.task && S.task.type === 'wander'))) {
        enterThink(0.05);
      }
      // …and sometimes they decide to preach on their own
      S.autoPreachIn -= dt;
      if (S.autoPreachIn <= 0) {
        S.autoPreachIn = 48 + Math.random() * 44;
        const quiet = !(S.act && (S.act.type === 'shelter' || S.act.type === 'sleep' || S.act.type === 'preach'));
        if (S.isFollower && S.devotion >= PREACH_MIN_DEVOTION && S.preachCooldown <= 0 && !S.preachPending && !S.preachTrip && quiet && env.npcs && env.npcs.nonFollowerCount() > 0) {
          const near = env.npcs.nearestNonFollower(pos.x, pos.z, 16);
          const wetNow = wx.rain > 0.3 || wx.storm > 0.15;
          if (near) { S.preachPending = true; enterThink(0.1); }
          else if (S.devotion >= 0.6 && env.night < 0.4 && !wetNow && Math.random() < 0.5) { S.preachTrip = true; if (S.state === 'act' && S.act && S.act.type === 'idle') enterThink(0.1); }
        }
      }
    }

    // ---- lifted by the god: hover under the hand, swaying, facing the camera ----
    if (S.held) {
      pos.x = damp(pos.x, S.holdX, 16, dt);
      pos.z = damp(pos.z, S.holdZ, 16, dt);
      const gy = world.groundHeight(pos.x, pos.z);
      pos.y = gy + S.lift + Math.sin(time * 2.4 + 0.6) * 0.07;
      const camYaw = env.camYaw !== undefined ? env.camYaw : S.yaw;
      S.yaw = dampAngle(S.yaw, camYaw, 9, dt);
      S.targetYaw = S.yaw;
      group.rotation.set(Math.sin(time * 3.3) * 0.05, S.yaw, Math.sin(time * 5.1) * 0.07);
      S.activity = 'lifted by the god';
      mark.position.y = 1.5 + Math.sin(time * 1.9 + 0.5) * 0.035;
      mark.rotation.y = time * 0.85;
      mark.visible = S.isFollower && !resting;
      carryMesh.visible = S.carrying && !resting;
      anim.update(dt);
      return;
    }
    // ---- dropped: fall to the ground, then either think or wade out of the river ----
    if (S.falling) {
      S.vy -= 22 * dt;
      pos.y += S.vy * dt;
      const gy = world.groundHeight(pos.x, pos.z) - 0.015;
      S.yaw = dampAngle(S.yaw, S.targetYaw, 5, dt);
      group.rotation.set(0, S.yaw, 0);
      if (pos.y <= gy) {
        pos.y = gy;
        S.falling = false; S.vy = 0;
        emit('drop');
        const rv = world.river ? world.river.at(pos.x, pos.z) : null;
        if (rv && rv.water) {
          emit('splash');
          S.devotion = clamp(S.devotion - 0.03, 0, 1);
          S.wading = { x: rv.bank.x, z: rv.bank.z };
          S.state = 'wade';
          S.activity = 'wading out of the river';
          anim.play('Walking_A', { fade: 0.2, loop: true, timeScale: 1.45, restart: true });
        } else {
          enterThink(1.05);
        }
      }
      mark.position.y = 1.5 + Math.sin(time * 1.9 + 0.5) * 0.035;
      mark.rotation.y = time * 0.85;
      mark.visible = S.isFollower && !resting;
      carryMesh.visible = S.carrying && !resting;
      anim.update(dt);
      return;
    }

    if (S.wading) {
      // splash-free scramble to the nearest bank on this side
      const dx = S.wading.x - pos.x, dz = S.wading.z - pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.22) { S.wading = null; enterThink(0.5); }
      else {
        const step = Math.min(d, 1.45 * dt);
        pos.x += (dx / d) * step; pos.z += (dz / d) * step;
        S.targetYaw = Math.atan2(dx, dz);
      }
    } else if (S.script) {
      updateScript(dt);
    } else {
      if (S.state === 'think') {
        S.thinkT -= dt;
        if (S.thinkT <= 0) startTask(chooseTask(env));
      } else if (S.state === 'walk') {
        walkUpdate(dt, env);
      } else if (S.state === 'act') {
        actUpdate(dt, env);
      } else {
        enterThink(0.3);
      }
    }

    // grounding & facing
    pos.y = world.groundHeight(pos.x, pos.z) - 0.015;
    S.yaw = dampAngle(S.yaw, S.targetYaw, S.state === 'walk' ? 10 : 6, dt);
    group.rotation.y = S.yaw;

    // the halo mark floats and turns above a follower's head
    mark.position.y = 1.5 + Math.sin(time * 1.9 + 0.5) * 0.035;
    mark.rotation.y = time * 0.85;
    mark.visible = S.isFollower && !resting;

    // carried log
    carryMesh.visible = S.carrying && !resting;
    if (S.carrying) carryMesh.rotation.y = Math.PI / 2 + 0.2 + Math.sin(time * 5.5) * 0.04;

    anim.update(dt);

    // a human word for the HUD
    let word = 'looking around';
    if (S.wading) word = 'wading out of the river';
    else if (S.script) word = S.script.type === 'pray' ? 'praying' : 'walking the path';
    else if (S.state === 'think') word = S.hunger > 0.75 ? 'hungry' : 'looking around';
    else if (S.state === 'act') {
      const m = { pickLog: 'gathering wood', deposit: 'building', eat: 'milking a goat', collect: 'tending her animals', pray: 'praying', preach: 'preaching', shelter: 'sheltering', sleep: 'sleeping', idle: 'resting', greet: 'greeting you', hit: 'struck by a wild beast' };
      word = m[S.act ? S.act.type : ''] || 'busy';
    } else if (S.state === 'walk' && S.task) {
      const m = { getLog: 'fetching timber', deliver: 'carrying timber', eat: 'to a goat', collect: 'to her animals', pray: 'to pray', preach: 'to preach', shelter: 'to shelter', sleep: 'to bed', wander: 'strolling', flee: 'fleeing a wild beast' };
      word = m[S.task.type] || 'walking';
    }
    S.activity = word;
  }

  // ---------------- public API ----------------
  return {
    group, root, anim, pos, mark, blocker,
    get r() { return blocker.r; },
    get yaw() { return S.yaw; },
    get state() { return S.state; },
    get task() { return S.task; },
    get act() { return S.act; },
    get devotion() { return S.devotion; },
    set devotion(v) { S.devotion = clamp(v, 0, 1); },
    get hunger() { return S.hunger; },
    set hunger(v) { S.hunger = clamp(v, 0, 1); },
    get isFollower() { return S.isFollower; },
    get isDead() { return !!S.dead; },
    get hp() { return S.hp === undefined ? 60 : S.hp; },
    get favourite() { return !!S.favourite; },
    setFavourite(v) { S.favourite = !!v; return S.favourite; },
    toggleFavourite() { S.favourite = !S.favourite; return S.favourite; },
    get reputation() { return Number.isFinite(S.reputation) ? S.reputation : 0.7; },
    set reputation(v) { S.reputation = clamp(Number(v) || 0, 0, 1); },
    get carrying() { return S.carrying; },
    get praying() { return S.praying || !!(S.script && S.script.type === 'pray'); },
    get sheltered() { return S.sheltered; },
    get activity() { return S.activity; },
    get scripted() { return !!S.script; },
    get scriptDone() { return S.scriptDone; },
    get debug() { return S; },
    update,
    setBlockers(list) { blockers = list || []; },
    set onEvent(fn) { onEvent = fn; },
    place(x, z, yaw = S.yaw) {
      pos.x = x; pos.z = z;
      pos.y = world.groundHeight(x, z) - 0.015;
      S.yaw = S.targetYaw = yaw;
      S.held = false; S.falling = false; S.wading = null; S.vy = 0;
      group.rotation.set(0, yaw, 0);
      S.lastCheck.x = x; S.lastCheck.z = z;
    },
    // ---------------- the god's hand ----------------
    get held() { return S.held; },
    get falling() { return S.falling; },
    get wading() { return !!S.wading; },
    canGrab() { return S.isFollower && !S.dead && !S.held && !S.falling && !S.script; },
    grabCenter(out = new THREE.Vector3()) { return out.set(pos.x, pos.y + 0.72, pos.z); },
    grab(cameraYaw = 0) {
      if (!S.isFollower) return false;
      if (S.held || S.falling) return true;
      S.script = null; S.scriptDone = true;
      S.wading = null;
      S.paused = false; S.blockedT = 0;
      S.act = null; S.task = null; S.path = null; S.navGoal = null;
      S.praying = false;
      S.held = true; S.falling = false; S.vy = 0; S.lift = 2.0;
      S.holdX = pos.x; S.holdZ = pos.z;
      S.targetYaw = cameraYaw;
      group.rotation.set(0, S.yaw, 0);
      const clip = S.hasJumpIdle ? 'Jump_Idle' : 'Idle';
      anim.play(clip, { fade: 0.22, loop: S.hasJumpIdle, clampEnd: !S.hasJumpIdle, timeScale: 1.0, restart: true });
      emit('grab');
      return true;
    },
    holdTo(x, z) { if (S.held) { S.holdX = x; S.holdZ = z; } },
    release() {
      if (!S.held) return;
      S.held = false; S.falling = true; S.vy = 0;
      if (!S.hasJumpIdle) anim.play('Idle', { fade: 0.15 });
    },
    becomeFollower() {
      if (S.isFollower) return;
      S.isFollower = true;
      S.devotion = Math.max(S.devotion, 0.08);
      mark.visible = true;
      emit('mark');
    },
    // ---------------- being seen, lifted and nudged to preach ----------------
    name: 'Mira',
    role: 'the first follower',
    id: 'first',
    /** An animal dropped near Mira (or found out on a wander) becomes hers. */
    claimAnimal(g, near = false) {
      if (S.held || S.falling || S.script) return;
      S.targetYaw = Math.atan2(g.pos.x - pos.x, g.pos.z - pos.z);
      S.devotion = clamp(S.devotion + (near ? 0.03 : 0.02), 0, 1);
      const calm = S.state === 'think' || (S.state === 'act' && S.act && S.act.type === 'idle');
      if (calm) {
        S.task = { type: 'wander' }; S.path = null; S.navGoal = null; S.praying = false;
        S.state = 'act'; S.act = { type: 'idle', t: 0, dur: 1.5, clip: 'Cheer' };
        anim.play('Cheer', { fade: 0.2, loop: false, clampEnd: true, restart: true });
      }
    },
    /** Cut by the pilgrim's sword: 20 damage; she loses devotion and flees, 3 blows kill. */
    hitBySword(ax, az) {
      if (S.dead || S.held || S.falling || S.script || S.wading) return { hit: false, killed: false };
      if (S.act && (S.act.type === 'sleep' || S.act.type === 'shelter')) return { hit: false, killed: false };
      S.hp = Math.max(0, (S.hp === undefined ? 60 : S.hp) - 20);
      S.hpT = 0;
      if (S.hp <= 0) { dieFollower(); return { hit: true, killed: true }; }
      S.devotion = clamp(S.devotion - 0.1, 0, 1);
      if (S.act && S.act.type === 'preach') { S.preaching = false; S.talkTarget = null; }
      enterThink(0.2);
      S.fleeT = 10 + Math.random() * 3;
      S.fleeFrom = { x: ax, z: az };
      const dx = ax - pos.x, dz = az - pos.z;
      if (dx || dz) faceTowards(ax, az);
      S.state = 'act'; S.task = null;
      S.act = { type: 'hit', t: 0, dur: 1.0, clip: 'Hit_A' };
      anim.play('Hit_A', { fade: 0.1, loop: false, clampEnd: true, restart: true });
      return { hit: true, killed: false };
    },
    /** Struck by a wild animal: drop everything, reel from the blow, then bolt away. */
    hitByWild(beast) {
      if (S.held || S.falling || S.script || S.wading) return { ok: false };
      if (S.act && (S.act.type === 'sleep' || S.act.type === 'shelter')) return { ok: false };
      if (S.act && S.act.type === 'preach') { S.preaching = false; S.talkTarget = null; }
      enterThink(0.2);
      S.fleeT = 9 + Math.random() * 3;
      S.fleeFrom = beast && beast.pos ? { x: beast.pos.x, z: beast.pos.z } : { x: 0, z: 0 };
      S.devotion = clamp(S.devotion - 0.07, 0, 1);
      const ax = S.fleeFrom.x - pos.x, az = S.fleeFrom.z - pos.z;
      if (ax || az) faceTowards(S.fleeFrom.x, S.fleeFrom.z);
      S.state = 'act';
      S.task = null;
      S.act = { type: 'hit', t: 0, dur: 1.0, clip: 'Hit_A' };
      anim.play('Hit_A', { fade: 0.1, loop: false, clampEnd: true, restart: true });
      return { ok: true };
    },
    /** On-foot greeting from the pilgrim: drop whatever she is doing, turn and cheer back visibly. */
    greet(ax, az, time = 0) {
      if (S.dead || S.held || S.falling || S.script || S.wading) return { ok: false };
      if (S.act && (S.act.type === 'sleep' || S.act.type === 'shelter')) {
        return { ok: false, busy: true, reason: S.act.type === 'sleep' ? 'asleep' : 'sheltering' };
      }
      if (time - (S.lastGreet === undefined ? -999 : S.lastGreet) < 25) return { ok: false, cooling: true };
      S.lastGreet = time;
      // even mid-errand or mid-chore: stop, face the pilgrim and play the greeting
      if (S.act && S.act.type === 'preach') { S.preaching = false; S.talkTarget = null; }
      enterThink(0.2);
      S.state = 'act';
      S.task = null;
      faceTowards(ax, az);
      S.act = { type: 'greet', t: 0, dur: 2.2, clip: 'Cheer' };
      anim.play('Cheer', { fade: 0.18, loop: false, clampEnd: true, restart: true });
      S.devotion = clamp(S.devotion + 0.01, 0, 1);
      return { ok: true };
    },
    get preaching() { return S.preaching; },
    /** Nudge to preach: they go to the nearest non-believer in earshot and preach. */
    commandPreach() {
      S.preachPending = true;
      if (!S.held && !S.falling && !S.wading &&
          ((S.state === 'act' && S.act && S.act.type === 'idle') || (S.state === 'walk' && S.task && S.task.type === 'wander'))) {
        enterThink(0.05);
      }
    },
    /** A new building went up: make its footprint solid for the follower's routes. */
    blockNavCircle(x, z, R) {
      for (let iz = 0; iz < nav.n; iz++) for (let ix = 0; ix < nav.n; ix++) {
        if (Math.hypot(nav.cx(ix) - x, nav.cz(iz) - z) < R) nav.base[iz * nav.n + ix] = 1;
      }
      S.path = null;
    },
    /** Load a saved follower: state, needs and position; clears any in-flight errand. */
    restore(d = {}) {
      S.script = null; S.scriptDone = true;
      S.held = false; S.falling = false; S.vy = 0; S.wading = null;
      S.paused = false; S.blockedT = 0; S.stuck = 0; S.repaths = 0;
      S.act = null; S.task = null; S.path = null; S.navGoal = null; S.leg = null;
      S.carrying = false; S.praying = false; S.preaching = false; S.preachPending = false; S.preachTrip = false; S.preachCooldown = 0;
      S.sincePray = 10; S.sincePreach = 0; S.autoPreachIn = 46 + Math.random() * 12;
      S.devotion = clamp(Number(d.devotion) || 0, 0, 1);
      S.hunger = clamp(Number(d.hunger) || 0, 0, 1);
      S.isFollower = !!d.isFollower;
      S.favourite = !!d.favourite;
      S.reputation = clamp(Number.isFinite(Number(d.reputation)) ? Number(d.reputation) : 0.7, 0, 1);
      S.hp = clamp(Number.isFinite(Number(d.hp)) ? Number(d.hp) : 60, 0, 60);
      S.hpT = 99;
      S.dead = !!d.dead;
      S.deadAt = Number.isFinite(Number(d.deadAt)) ? Number(d.deadAt) : 0;
      S.graveBuilt = !!d.graveBuilt;
      if (S.dead) {
        S.hp = 0; S.isFollower = false; S.act = { type: 'dead', t: 0, dur: 9999, clip: 'Death_A' };
        S.state = 'act';
        mark.visible = false; carryMesh.visible = false; nameTag.visible = false; favStar.visible = false;
        root.visible = true;
        group.visible = !S.graveBuilt;
        let dx0 = Number.isFinite(d.x) ? d.x : start.x, dz0 = Number.isFinite(d.z) ? d.z : start.z;
        pos.set(dx0, world.groundHeight(dx0, dz0) - 0.015, dz0);
        S.yaw = S.targetYaw = Math.atan2(-dx0, -dz0);
        group.rotation.set(0, S.yaw, 0);
        blocker.r = S.graveBuilt ? 0.36 : 0.72;
        blocker.x = dx0; blocker.z = dz0;
        anim.play('Death_A', { fade: 0, loop: false, clampEnd: true, restart: true });
        S.activity = 'slain';
        return;
      }
      blocker.r = 0.3;
      mark.visible = S.isFollower;
      carryMesh.visible = false;
      root.visible = true;
      let x = Number.isFinite(d.x) ? d.x : start.x, z = Number.isFinite(d.z) ? d.z : start.z;
      if (d.site && d.door && d.hutBuilt && Math.hypot(x - d.site.x, z - d.site.z) < 1.5) { x = d.door.x; z = d.door.z; } // never wake up inside a wall
      pos.set(x, world.groundHeight(x, z) - 0.015, z);
      S.yaw = S.targetYaw = Math.atan2(-x, -z);
      group.rotation.set(0, S.yaw, 0);
      S.lastCheck.x = x; S.lastCheck.z = z;
      S.hutBlocked = false;
      if (d.hutBuilt && d.site) { S.hutBlocked = true; blockHutInNav(d.site); }
      S.activity = 'looking around';
      enterThink(0.8);
    },
    getInfo() {
      const env = S.env || {};
      const wx = env.wx || { rain: 0, storm: 0 };
      const wet = wx.rain > 0.3 || wx.storm > 0.15;
      const goat = env.cattle ? env.cattle.nearestReady(pos.x, pos.z, 90) : null;
      const home = env.homestead;
      const envNpcs = env.npcs;
      // mood
      let mood;
      if (S.held) mood = { word: 'suspended', line: 'held in the hand of their god — startled, but safe' };
      else if (S.act && S.act.type === 'sleep') mood = { word: 'peaceful', line: 'fast asleep under their own thatch' };
      else if (S.act && S.act.type === 'preach') mood = { word: 'inspired', line: 'the words come easily — they feel you speaking through them' };
      else if (S.hunger > 0.78) mood = { word: 'famished', line: 'their stomach growls through every prayer' };
      else if ((wx.rain > 0.45 || wx.storm > 0.2) && !S.sheltered) mood = { word: 'drenched', line: 'the rain has soaked them through' };
      else if (S.devotion >= 0.85) mood = { word: 'radiant', line: 'their faith burns bright and warms everyone near' };
      else if (S.devotion >= 0.62) mood = { word: 'hopeful', line: 'they feel your warmth in small things' };
      else if (S.devotion >= 0.42) mood = { word: 'uneasy', line: 'their faith wavers when they are left alone too long' };
      else mood = { word: 'doubting', line: 'they need a sign to keep believing' };
      // desires
      const wants = [];
      if (S.hunger > 0.55) wants.push(goat ? 'a warm meal — a goat is ready in the meadow' : 'a warm meal — spawn goats (2)');
      if (home && !home.built) {
        if (home.logs.some((l) => l.state === 'rest' && !l.claimed)) wants.push('to gather the felled timber');
        else wants.push('timber for a shelter — spawn resources (1)');
      }
      if (wet && home && home.built && !S.sheltered) wants.push('to stay dry under the roof');
      if (env.night > 0.5 && home && home.built && !(S.act && S.act.type === 'sleep')) wants.push('a warm bed');
      if (S.isFollower && S.devotion >= 0.45 && envNpcs && envNpcs.nonFollowerCount() > 0) {
        wants.push(S.devotion >= PREACH_MIN_DEVOTION ? 'someone to hear them preach' : 'more devotion before they can preach');
      }
      if (!wants.length) wants.push('nothing — they are at peace');
      const canP = S.isFollower && S.devotion >= PREACH_MIN_DEVOTION && !S.held && !S.falling && !S.wading &&
        S.preachCooldown <= 0 && !(S.act && (S.act.type === 'sleep' || S.act.type === 'shelter'));
      return {
        id: 'first', name: 'Mira', role: 'the first follower', isFollower: S.isFollower, index: 0,
        favourite: !!S.favourite,
        trust: 100, revealed: true, trait: null, traitLabel: '',
        devotion: S.devotion,
        faith: FOLLOWERS_BASE + FOLLOWERS_DEVOTION * S.devotion,
        mood, desires: wants.slice(0, 3), desire: null, desireInfo: null,
        activity: S.activity, state: S.state,
        coins: 0, inv: { eggs: 0, milk: 0, meals: 0, dish: null },
        keeps: S.env && S.env.cattle ? S.env.cattle.goats.filter((g) => g.ownerId === 'first')
          .map((g) => ({ kind: g.kindName, ready: !!g.ready, sleeping: !!g.sleeping, hasShed: !!g.hasShed, produces: g.cfg.noun, pet: !!g.cfg.pet })) : [],
        canPreach: canP,
        preachReason: !S.isFollower ? 'notfollower' : S.devotion < PREACH_MIN_DEVOTION ? 'devotion' : (S.act && S.act.type === 'sleep') ? 'asleep' : S.preachCooldown > 0 ? 'resting' : 'ok',
      };
    },
    /** Cutscene: walk a list of waypoints without pathfinding. */
    walkScript(points, speed = 1.32) {
      S.script = { type: 'walk', pts: points.map((p) => ({ x: p.x, z: p.z })), i: 0, speed };
      S.scriptDone = false;
      S.paused = false;
      anim.play('Walking_A', { fade: 0.25, timeScale: 1.22 });
    },
    /** Cutscene: kneel/raise hands at the idol for a while. */
    prayScript() {
      S.script = { type: 'pray' };
      S.scriptDone = false;
      S.targetYaw = Math.atan2(-pos.x, -pos.z);
      anim.play(S.isFollower ? 'Spellcast_Raise' : 'Interact', { fade: 0.35, loop: true, restart: true, timeScale: 0.9 });
    },
    /** Cutscene: stop being scripted and hand back to the AI. */
    endScript() {
      S.script = null;
      S.scriptDone = true;
      S.praying = false;
      enterThink(1.2);
    },
  };
}
