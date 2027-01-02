// The player's pilgrim: a golden knight who can leave the god's-eye view and
// walk the clearing at ground level. Third-person follow camera, camera-relative
// WASD movement, run and a short hop.
//
// Collision: trees, bushes, boulders and other characters are round keep-out circles;
// the idol is its own rasterised height field (see heightfield.js), so the
// pilgrim can climb the plinth tiers, stand on them and be stopped only by
// stone that is really there — never by an invisible ring of air.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Anim, STRIP } from './villagers.js';
import { clamp, damp, dampAngle, TAU } from './util.js';

const MODEL_URL = './models/villagers/Knight.glb';

// metres, seconds
const HEIGHT = 1.36;          // a touch taller than the villagers (1.13–1.26) so the hero reads
const WALK_SPEED = 1.7;
const RUN_SPEED = 4.0;
const TURN_RATE = 13;
const GRAVITY = 14;
const JUMP_V = 4.9;           // ≈ 0.8 m hop, ~0.7 s in the air
const BODY_R = 0.32;          // against round obstacles / villagers
const FOOT_R = 0.24;          // probes on the idol's height field
const STEP_UP = 0.28;         // tallest ledge the pilgrim climbs without hopping
const WALL = 0.95;            // stone higher than this (robe, arms, bowl, halo) is a wall, never a perch
const BOUND_R = 72.0;         // the whole valley on foot: clearing, river shallows, long forest walk & far village
const GO_WALK = 0.015;        // feet sink this far into the meadow grass
const LOOK_SENS = 0.0026;     // shift-lock mouse-look: radians per pixel of mouse movement

// Clip playback speeds. The chibi rigs have short legs (a slow natural stride),
// so we play the loops briskly and match footstep cadence to the leg cycle.
const WALK_TS = 1.45;         // 2.7 steps/s
const RUN_TS = 1.45;          // 3.6 steps/s
const STRIDE_WALK = 0.63;     // metres per footfall at WALK_SPEED
const STRIDE_RUN = 1.1;       // metres per footfall at RUN_SPEED

// beside the outer end of the stepping-stone path, looking up toward the idol
const START = { x: 2.25, z: 8.7 };

const CAM = {
  el: 0.21, dist: 5.2,
  elMin: 0.04, elMax: 0.85,
  distMin: 2.8, distMax: 8.5,
  lookH: 1.02,          // camera aims at the pilgrim's chest
  autoAfter: 1.4,       // seconds of camera quiet before it drifts in behind
};

const TINT = [1.05, 0.96, 0.84]; // warm gold over the knight's steel

// probe ring (fractions of the probe radius): centre + 8 around
const PROBE_DIRS = [];
for (let i = 0; i < 8; i++) PROBE_DIRS.push([Math.cos((i / 8) * Math.PI * 2), Math.sin((i / 8) * Math.PI * 2)]);
// tighter ring under the toes, used to feel the next step / tier before the centre reaches it
const TOE_R = 0.17;

export async function loadAvatar({ world, scene, camera, dom, idolField = null, others = [] }) {
  const loader = new GLTFLoader();
  const gltf = await loader.loadAsync(MODEL_URL);
  const root = gltf.scene;

  // same bind-pose measuring as the villagers, so scale matches the cast
  const box = new THREE.Box3().setFromObject(root);
  const bindH = Math.max(0.5, box.max.y - box.min.y);
  root.scale.setScalar(HEIGHT / bindH);

  const toRemove = [];
  const swordNodes = [];
  const matCache = new Map();
  // ---- god-view statue look: a shared shader mix sweeps the pilgrim's colours into grey
  // stone from the feet up (and back to colour when the god walks the meadow again) ----
  const stoneU = { value: 0 };
  const stoneLoU = { value: 0 };
  const stoneHiU = { value: 1.6 };
  function addStoneShader(m) {
    if (!m || !m.isMeshStandardMaterial) return;
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uStone = stoneU;
      shader.uniforms.uStoneLo = stoneLoU;
      shader.uniforms.uStoneHi = stoneHiU;
      shader.vertexShader = 'varying float vStoneY;\n' + shader.vertexShader.replace(
        '#include <project_vertex>',
        '#include <project_vertex>\n  vStoneY = (modelMatrix * vec4(transformed, 1.0)).y;'
      );
      shader.fragmentShader = 'uniform float uStone;\nuniform float uStoneLo;\nuniform float uStoneHi;\nvarying float vStoneY;\n' + shader.fragmentShader
        .replace('#include <map_fragment>', `#include <map_fragment>
        float sgLocal = clamp((vStoneY - uStoneLo) / max(0.01, uStoneHi - uStoneLo), 0.0, 1.0);
        float sgFront = mix(-0.25, 1.25, uStone);
        float sgStone = 1.0 - smoothstep(sgFront - 0.13, sgFront + 0.13, sgLocal);
        float sgEdge = smoothstep(0.0005, 0.03, uStone) * smoothstep(0.9995, 0.97, uStone) * clamp(1.0 - abs(sgLocal - sgFront) / 0.15, 0.0, 1.0);
        float sgLum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
        vec3 sgStoneCol = vec3(sgLum) * vec3(0.58, 0.59, 0.63) + vec3(0.09, 0.093, 0.10);
        diffuseColor.rgb = mix(diffuseColor.rgb, sgStoneCol, sgStone);`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.96, sgStone);`)
        .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        metalnessFactor = mix(metalnessFactor, 0.0, sgStone);`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += vec3(1.0, 0.72, 0.36) * sgEdge * 1.15;`);
    };
    m.customProgramCacheKey = () => 'sg-stone-v1';
    m.needsUpdate = true;
  }
  root.traverse((o) => {
    if (STRIP.test(o.name)) {
      // keep the knight's own sword (unlocked with Wild Animals at Tier VI); strip the rest
      if (o.name === '1H_Sword') { swordNodes.push(o); }
      else { toRemove.push(o); return; }
    }
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = true;
    o.frustumCulled = false;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const cloned = mats.map((m) => {
      if (matCache.has(m)) return matCache.get(m);
      const c = m.clone();
      c.color = c.color.clone().multiply(new THREE.Color(...TINT));
      c.roughness = 0.82;
      c.metalness = 0.0;
      c.envMapIntensity = 0.55;
      if ('sheen' in c) { c.sheen = 0.4; c.sheenRoughness = 0.75; c.sheenColor = new THREE.Color('#ffe0b0'); }
      addStoneShader(c);
      matCache.set(m, c);
      return c;
    });
    o.material = Array.isArray(o.material) ? cloned : cloned[0];
  });
  for (const o of toRemove) o.removeFromParent();
  for (const o of swordNodes) o.visible = false;
  const fadeMats = [...matCache.values()];

  const group = new THREE.Group();
  group.name = 'Avatar';
  group.add(root);
  scene.add(group);
  const pos = group.position;

  // ---- spawn / disappear look: two soft golden rings on the ground + material fade ----
  const fxMatA = new THREE.MeshBasicMaterial({ color: '#ffe2a0', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });
  const fxMatB = new THREE.MeshBasicMaterial({ color: '#ffd07a', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });
  const fxRingA = new THREE.Mesh(new THREE.RingGeometry(0.46, 0.6, 36), fxMatA);
  const fxRingB = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.29, 32), fxMatB);
  for (const r of [fxRingA, fxRingB]) { r.rotation.x = -Math.PI / 2; r.visible = false; r.renderOrder = 4; scene.add(r); }
  function setSpawnFx(show, x = 0, z = 0, gy = 0, scale = 1, opacity = 0) {
    fxRingA.visible = fxRingB.visible = !!show;
    if (!show) return;
    fxRingA.position.set(x, gy + 0.06, z); fxRingA.scale.setScalar(scale); fxMatA.opacity = clamp(opacity, 0, 1);
    fxRingB.position.set(x, gy + 0.065, z); fxRingB.scale.setScalar(scale * 0.72); fxMatB.opacity = clamp(opacity * 0.7, 0, 1);
  }
  function setAvatarOpacity(o) {
    const transparent = o < 0.999;
    for (const m of fadeMats) { m.transparent = transparent; m.opacity = o; }
  }

  // ---- god-view statue: instant set / transformation helpers ----
  /** Freeze the pilgrim into a grey statue (or snap them back to flesh) with no animation. */
  function setStoneInstant(on, { keepAnim = false } = {}) {
    on = !!on;
    state.transform = null;
    state.stone = on;
    state.stoneMix = on ? 1 : 0;
    stoneU.value = on ? 1 : 0;
    group.scale.setScalar(1);
    group.rotation.set(0, state.yaw, 0);
    setSpawnFx(false);
    if (on && !keepAnim) {
      anim.play('Idle', { fade: 0, loop: true, timeScale: 1, restart: true });
      anim.update(0.45); // settle into a natural standing pose before freezing
    }
  }
  /** Short transformation into stone (feet → head sweep, one turn, golden ring). */
  function beginPetrify() {
    if (!group.visible || state.downed || state.spawning || state.disappear) return false;
    if (state.transform && state.transform.toStone) return true;
    if (state.stone && !state.transform) return true;
    if (state.shiftLock) setShiftLock(false);
    if (!state.grounded) {
      // secure any hop in progress so the statue settles on the ground, not in mid-air
      state.vy = 0; state.grounded = true;
      state.feetY = supportAt(pos.x, pos.z, state.feetY);
      pos.y = state.feetY;
    }
    state.speed = 0; state.moving = false; state.running = false; state.forwardInput = false;
    state.attackT = 0; state.hitT = 0; state.combatT = 99; state.swingStruck = false;
    keys.clear();
    const lo = pos.y, hi = pos.y + HEIGHT * 1.18;
    stoneLoU.value = lo; stoneHiU.value = hi;
    state.transform = { toStone: true, t: 0, dur: 0.7, from: state.stoneMix, to: 1, lo, hi, yaw: state.yaw };
    anim.play('Idle', { fade: 0.1, loop: true, timeScale: 1, restart: true });
    return true;
  }
  /** Short transformation out of stone: colour sweeps back up the body, spin + golden ring. */
  function beginUnpetrify() {
    if (!group.visible || state.downed) return false;
    if (state.transform && !state.transform.toStone) return true;
    if (!state.stone && !state.transform) return false;
    const lo = pos.y, hi = pos.y + HEIGHT * 1.18;
    stoneLoU.value = lo; stoneHiU.value = hi;
    state.stone = false; // control returns once the transformation finishes
    state.attackCd = 0; state.attackT = 0; state.hitT = 0; state.combatT = 99;
    state.transform = { toStone: false, t: 0, dur: 0.7, from: state.stoneMix, to: 0, lo, hi, yaw: state.yaw };
    anim.play('Idle', { fade: 0.1, loop: true, timeScale: 1, restart: true });
    return true;
  }
  function tickTransform(dt) {
    const tr = state.transform;
    tr.t += dt;
    const k = Math.min(1, tr.t / tr.dur);
    const ease = k * k * (3 - 2 * k);
    // colour ↔ stone sweep: progress runs 0→1 when petrifying and 1→0 when waking
    const mix = tr.from + (tr.to - tr.from) * (tr.toStone ? ease : ease);
    stoneU.value = mix; state.stoneMix = mix;
    // one full turn, easing into the resting facing, and a soft mid-way pop
    const turned = (1 - ease) * TAU;
    group.rotation.set(0, tr.yaw + (tr.toStone ? turned : TAU - turned), 0);
    group.scale.setScalar(1 + (tr.toStone ? 0.06 : 0.10) * Math.sin(k * Math.PI));
    pos.y = state.feetY;
    setSpawnFx(true, pos.x, pos.z, pos.y + 0.02, 0.6 + ease * 1.35, (1 - k) * 0.85);
    if (state.active) placeCamera(dt, false);
    anim.update(dt);
    if (k >= 1) {
      state.transform = null;
      group.scale.setScalar(1);
      group.rotation.set(0, tr.yaw, 0);
      state.yaw = state.targetYaw = tr.yaw;
      if (tr.toStone) {
        state.stone = true; state.stoneMix = 1; stoneU.value = 1;
        setSpawnFx(false);
        try { window.dispatchEvent(new CustomEvent('avatar-petrified')); } catch (err) { /* ignore */ }
      } else {
        state.stone = false; state.stoneMix = 0; stoneU.value = 0;
        setSpawnFx(false);
        state.grounded = true; state.vy = 0;
        anim.play('Idle', { fade: 0.12, loop: true, restart: true });
        try { window.dispatchEvent(new CustomEvent('avatar-landed')); } catch (err) { /* ignore */ }
        try { window.dispatchEvent(new CustomEvent('avatar-spawned')); } catch (err) { /* ignore */ }
      }
    }
  }

  const anim = new Anim(new THREE.AnimationMixer(root), gltf.animations);
  // Pointer Lock target: the renderer's canvas (traps the cursor in the middle of the
  // screen while shift-locked, so plain mouse movement turns camera + pilgrim)
  const lockEl = (dom.querySelector && dom.querySelector('canvas')) || dom;

  // ---------------- idol field sampling ----------------
  const fieldAt = (x, z) => (idolField ? idolField.heightAt(x, z) : -Infinity);
  const terrainAt = (x, z) => world.groundHeight(x, z) - GO_WALK;
  // Top of the idol stone under a point, shrunk a hair so shoes sit on it.
  // Anything taller than WALL (the robe and everything above the plinth) is a
  // wall rather than a ledge: you can climb the tiers, never the statue.
  const stoneAt = (x, z) => {
    const h = fieldAt(x, z);
    if (h > WALL) return Infinity;
    return h > -1e8 ? h - 0.004 : -Infinity;
  };

  const yaw0 = Math.atan2(-START.x, -START.z); // facing the idol
  const state = {
    active: false,
    yaw: yaw0, targetYaw: yaw0,
    speed: 0, mx: 0, mz: 0,
    moving: false, running: false, forwardInput: false,
    grounded: true, vy: 0, airY: 0,
    onStone: false,
    // follow camera
    az: yaw0 + Math.PI, el: CAM.el, dist: CAM.dist,   // smoothed
    tAz: yaw0 + Math.PI, tEl: CAM.el, tDist: CAM.dist, // targets
    camIdle: 0, camY: 0,
    stepDist: 0, jumps: 0,
    shiftLock: false,     // Q: pointer lock + mouse look; camera stays behind the pilgrim
    pointerLocked: false, // browser has trapped the cursor on the canvas
    lockWasActive: false,
    // sword & combat (the sword unlocks with Wild Animals at Faith Tier VI; press 1 to draw it)
    hasSword: false, wielding: false,
    hp: 100, maxHp: 100, combatT: 99, downed: false,
    attackCd: 0, attackT: 0, swingStruck: false, swingIdx: 0, hitT: 0,
    // spawn / disappear animations (no flash, no flying: the pilgrim materialises in place
    // and vanishes in place with a spin, scale pop/shrink, fade and golden ground rings)
    spawning: false, spawnT: 0, spawnGround: 0,
    disappear: false, disappearT: 0,
    inputLocked: false, // true while a UI window (shop) owns the keyboard
    // god-view statue: the pilgrim stays in the valley as a grey stone figure, and both
    // directions play a short transformation (spin + height sweep into / out of stone)
    stone: false, stoneMix: 0, transform: null,
    dyingT: 0,
  };
  state.feetY = terrainAt(START.x, START.z);
  pos.set(START.x, state.feetY, START.z);
  group.rotation.y = state.yaw;
  state.camY = pos.y + CAM.lookH;
  anim.play('Idle', { fade: 0 });

  // other characters (the follower, future villagers) steer around this blocker
  const blocker = { x: pos.x, z: pos.z, r: BODY_R + 0.04 };

  // ---------------- input ----------------
  const keys = new Set();
  const HANDLED = new Set([
    'KeyW', 'KeyA', 'KeyS', 'KeyD',
    'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight',
    'ShiftLeft', 'ShiftRight', 'Space', 'KeyQ',
  ]);

  // ---- sword & combat ----
  // the two horizontal slashes only — the vertical overhead Chop read poorly from the third-person camera
  const SWING_CLIPS = ['1H_Melee_Attack_Slice_Diagonal', '1H_Melee_Attack_Slice_Horizontal'];
  function applySwordVisibility() {
    const vis = !!(state.hasSword && state.wielding && !state.downed);
    for (const o of swordNodes) o.visible = vis;
  }
  /** The sword unlocks with Wild Animals (Tier VI); it stays sheathed until the player presses 1. */
  function setSword(on) {
    on = !!on && swordNodes.length > 0;
    if (state.hasSword === on) return on;
    state.hasSword = on;
    if (!on) state.wielding = false;
    applySwordVisibility();
    return on;
  }
  /** Draw / sheathe the sword (key 1 in avatar mode). Returns the new wielding state. */
  function toggleSword(on) {
    if (!state.hasSword || state.downed) { applySwordVisibility(); return false; }
    state.wielding = on === undefined ? !state.wielding : !!on;
    applySwordVisibility();
    try { window.dispatchEvent(new CustomEvent('avatar-sword', { detail: { wielding: state.wielding } })); } catch (err) { /* ignore */ }
    return state.wielding;
  }
  /** A left-click sword swing: plays a 1H slash and fires 'avatar-swing' at the hit moment. */
  function tryAttack() {
    if (!state.active || state.inputLocked || state.downed || state.spawning || state.disappear || state.transform || state.stone || !state.hasSword || !state.wielding || state.attackCd > 0) return false;
    state.attackCd = 0.55;
    state.attackT = 0.45;
    state.swingStruck = false;
    state.hitT = 0;
    const clip = SWING_CLIPS[state.swingIdx++ % SWING_CLIPS.length];
    anim.play(clip, { fade: 0.08, loop: false, clampEnd: true, timeScale: 1.18, restart: true });
    return true;
  }
  /** A wild animal's blow lands on the pilgrim (only while actively controlled). */
  function hurt(dmg) {
    if (!state.active || state.downed || state.spawning || state.disappear || state.transform || state.stone) return { hp: state.hp, downed: state.downed, ignored: true };
    const d = Math.max(0, Number(dmg) || 0);
    if (!d) return { hp: state.hp, downed: false };
    state.hp = Math.max(0, state.hp - d);
    state.combatT = 0;
    if (state.hp <= 0) { knockOut(); return { hp: 0, downed: true, dmg: d }; }
    state.hitT = 0.38;
    state.attackT = 0; // the blow interrupts a swing
    anim.play('Hit_A', { fade: 0.08, loop: false, clampEnd: true, restart: true });
    return { hp: state.hp, downed: false, dmg: d };
  }
  function knockOut() {
    state.downed = true;
    state.hp = 0;
    state.attackT = 0; state.attackCd = 0; state.hitT = 0;
    state.speed = 0; state.moving = false; state.running = false;
    state.wielding = false; applySwordVisibility();
    keys.clear();
    if (state.shiftLock) setShiftLock(false);
    state.dyingT = 0.85; // brief death clip in god view, then the body vanishes
    anim.play('Death_A', { fade: 0.12, loop: false, clampEnd: true, restart: true, timeScale: 1.1 });
    try { window.dispatchEvent(new CustomEvent('avatar-down')); } catch (err) { /* ignore */ }
  }
  /**
   * Spawn the pilgrim in place at (x, z) with a short materialise animation: they spin and
   * scale/fade in with a golden ring. (Function name kept for API compatibility — there is
   * no sky drop any more.)
   */
  function spawnFromSky(x = START.x, z = START.z, yaw = yaw0) {
    state.downed = false;
    state.dyingT = 0;
    state.hp = state.maxHp;
    state.combatT = 99;
    state.attackCd = 0; state.attackT = 0; state.hitT = 0;
    state.shiftLock = false;
    state.disappear = false; state.disappearT = 0;
    state.spawning = true; state.spawnT = 0;
    state.stone = false; state.stoneMix = 0; state.transform = null; stoneU.value = 0;
    state.wielding = false; applySwordVisibility();
    group.visible = true;
    pos.x = x; pos.z = z;
    state.vy = 0; state.grounded = true;
    state.feetY = terrainAt(x, z);
    state.spawnGround = state.feetY;
    pos.y = state.feetY;
    state.yaw = state.targetYaw = yaw;
    group.rotation.set(0, yaw + TAU, 0);
    group.scale.setScalar(0.3);
    setAvatarOpacity(0.05);
    setSpawnFx(true, x, z, state.spawnGround, 0.55, 0.85);
    blocker.x = x; blocker.z = z;
    state.speed = 0; state.moving = false; state.running = false;
    anim.play(hasClip('Spellcast_Raise') ? 'Spellcast_Raise' : 'Idle', { fade: 0.05, loop: true, timeScale: 1.6, restart: true });
    if (state.active) { state.camY = pos.y + CAM.lookH; placeCamera(0, true); }
    try { window.dispatchEvent(new CustomEvent('avatar-summoned', { detail: { hp: state.hp } })); } catch (err) { /* ignore */ }
    return true;
  }
  // aliases: spawnAt / spawn are the same in-place materialise animation
  const spawnAt = spawnFromSky;
  function hasClip(name) {
    try { return !!(anim && anim.duration && anim.duration(name) > 0); } catch (err) { return false; }
  }
  /** Vanish in place: spin/shrink/fade with a golden ring (no flying up). */
  function beginVanish() {
    if (!group.visible || state.downed || state.disappear || state.spawning) return false;
    if (state.shiftLock) setShiftLock(false);
    state.disappear = true; state.disappearT = 0;
    state.speed = 0; state.moving = false; state.running = false;
    state.attackT = 0; state.hitT = 0;
    keys.clear();
    anim.play(hasClip('Spellcast_Raise') ? 'Spellcast_Raise' : 'Idle', { fade: 0.06, loop: true, timeScale: 1.5, restart: true });
    return true;
  }
  const beginAscend = beginVanish; // compatibility alias
  /** Immediately hide the pilgrim in god view (keeps downed/HP state intact). */
  function despawn() {
    state.spawning = false; state.spawnT = 0;
    state.disappear = false; state.disappearT = 0;
    state.stone = false; state.stoneMix = 0; state.transform = null; stoneU.value = 0;
    state.wielding = false; applySwordVisibility();
    group.scale.setScalar(1);
    setAvatarOpacity(1);
    setSpawnFx(false);
    group.visible = false;
  }
  /** Backwards-compatible summon helper: full HP, materialises at (x, z). */
  function summon(x = START.x, z = START.z, yaw = yaw0) { return spawnFromSky(x, z, yaw); }
  /**
   * Restore saved vitals / location without summoning effects (loading a valley, new game).
   * In god view the pilgrim stands where they were left as a grey stone statue (`stone`).
   */
  function restoreVitals({ hp, downed, wielding, x, z, yaw, stone } = {}) {
    state.downed = !!downed;
    state.hp = state.downed ? 0 : clamp(Number.isFinite(Number(hp)) ? Number(hp) : state.maxHp, 1, state.maxHp);
    state.combatT = 99; state.attackCd = 0; state.attackT = 0; state.hitT = 0;
    state.spawning = false; state.disappear = false; state.dyingT = 0;
    state.stone = false; state.stoneMix = 0; state.transform = null; stoneU.value = 0;
    state.speed = 0; state.moving = false; state.running = false; state.forwardInput = false;
    state.vy = 0; state.grounded = true;
    const px = Number.isFinite(Number(x)) ? Number(x) : START.x;
    const pz = Number.isFinite(Number(z)) ? Number(z) : START.z;
    const pyaw = Number.isFinite(Number(yaw)) ? Number(yaw) : yaw0;
    pos.x = px; pos.z = pz;
    state.yaw = state.targetYaw = pyaw;
    state.feetY = terrainAt(px, pz); pos.y = state.feetY;
    group.rotation.set(0, pyaw, 0);
    blocker.x = px; blocker.z = pz;
    state.wielding = !state.downed && !!wielding && state.hasSword;
    applySwordVisibility();
    setAvatarOpacity(1); setSpawnFx(false);
    group.scale.setScalar(1); group.rotation.set(0, state.yaw, 0);
    group.visible = false;
    if (state.downed) { setStoneInstant(false); return; }
    if (stone) {
      setStoneInstant(true);
      group.visible = true; // god view: the pilgrim stays in the valley as a stone statue
    } else {
      setStoneInstant(false);
      anim.play('Idle', { fade: 0.12, loop: true, restart: true });
    }
  }

  // ---- pointer lock plumbing (shift-lock traps the cursor in the middle of the screen) ----
  function requestPointerLock() {
    if (!lockEl || !lockEl.requestPointerLock) return;
    try {
      const p = lockEl.requestPointerLock();
      if (p && typeof p.catch === 'function') p.catch(() => { /* not a user gesture / unsupported: mouse-move fallback still works */ });
    } catch (err) { /* ignore */ }
  }
  function releasePointerLock() {
    try {
      if (document.pointerLockElement === lockEl && document.exitPointerLock) document.exitPointerLock();
    } catch (err) { /* ignore */ }
  }
  document.addEventListener('pointerlockchange', () => {
    const locked = document.pointerLockElement === lockEl;
    state.pointerLocked = locked;
    document.documentElement.classList.toggle('pointer-locked', locked);
    if (locked) {
      state.lockWasActive = true;
    } else if (state.shiftLock && state.lockWasActive) {
      // the browser released the cursor (Esc or lost window): drop out of shift-lock too
      setShiftLock(false);
    }
  });
  document.addEventListener('pointerlockerror', () => {
    state.pointerLocked = false;
    document.documentElement.classList.remove('pointer-locked');
  });

  /**
   * Shift-lock (Roblox style): the cursor is trapped in the middle of the screen (Pointer
   * Lock), plain mouse movement turns the camera and the pilgrim together, the camera stays
   * behind the pilgrim, and A/D strafe. Toggled with Q (Shift is already sprint).
   */
  function setShiftLock(on) {
    on = !!on;
    if (state.shiftLock === on) return state.shiftLock;
    state.shiftLock = on;
    state.camIdle = 0;
    if (on) {
      // swing the camera directly behind the pilgrim's current facing, then trap the mouse
      state.tAz = state.yaw + Math.PI;
      state.az = state.tAz;
      if (state.active) placeCamera(0, true);
      requestPointerLock();
    } else {
      state.lockWasActive = false;
      releasePointerLock();
    }
    try { window.dispatchEvent(new CustomEvent('avatar-shiftlock', { detail: { on } })); } catch (err) { /* ignore */ }
    return state.shiftLock;
  }
  function toggleShiftLock() { return setShiftLock(!state.shiftLock); }

  // plain mouse-move look: works under Pointer Lock (movementX/Y) and as a fallback when
  // the browser declines to trap the cursor
  window.addEventListener('mousemove', (e) => {
    if (!state.active || !state.shiftLock) return;
    const mx = e.movementX || 0, my = e.movementY || 0;
    if (!mx && !my) return;
    state.tAz -= mx * LOOK_SENS;
    state.tEl = clamp(state.tEl + my * LOOK_SENS * 0.72, CAM.elMin, CAM.elMax);
    state.camIdle = 0;
  });

  function tryJump() {
    if (!state.active || state.inputLocked || !state.grounded) return;
    state.grounded = false;
    state.vy = JUMP_V;
    state.stepDist = 0;
    state.jumps++;
    anim.play('Jump_Full_Short', { fade: 0.08, loop: false, clampEnd: false, timeScale: 1.22, restart: true });
  }

  function onKeyDown(e) {
    if (!state.active || state.inputLocked) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    // Esc also releases shift-lock and the trapped cursor
    if (e.code === 'Escape' && state.shiftLock) { setShiftLock(false); return; }
    if (!HANDLED.has(e.code)) return;
    // stop arrows / space from scrolling or re-triggering a focused button
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    keys.add(e.code);
    if (e.code === 'Space' && !e.repeat) tryJump();
    if (e.code === 'KeyQ' && !e.repeat) { e.preventDefault(); toggleShiftLock(); }
  }
  function onKeyUp(e) { keys.delete(e.code); }
  function clearKeys() { keys.clear(); }
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', clearKeys);
  document.addEventListener('visibilitychange', clearKeys);

  // ---------------- drag / zoom on the follow camera ----------------
  const pointers = new Map();
  let lastX = 0, lastY = 0, pinchDist = 0;
  function onDown(e) {
    if (!state.active || state.inputLocked) return;
    // shift-locked but the browser refused the first request: a click on the canvas retries
    if (state.shiftLock && !state.pointerLocked && e.pointerType === 'mouse' && e.button === 0) requestPointerLock();
    // Mouse: right-drag orbits the follow camera (matches the god view's right-drag orbit);
    // left-drag is left free. Touch / pen: a one-finger drag still looks around.
    if (e.pointerType === 'mouse' && e.button !== 2) return;
    if (e.pointerType === 'mouse' && e.button === 2) e.preventDefault();
    try { dom.setPointerCapture?.(e.pointerId); } catch (err) { /* synthetic events have no active pointer */ }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      lastX = e.clientX; lastY = e.clientY;
      dom.classList.add('grabbing');
    } else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
    }
    state.camIdle = 0;
  }
  function onMove(e) {
    if (!state.active || !pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    state.camIdle = 0;
    if (pointers.size === 1) {
      const dx = e.clientX - lastX, dy = e.clientY - lastY;
      lastX = e.clientX; lastY = e.clientY;
      state.tAz -= dx * 0.0052;
      state.tEl = clamp(state.tEl + dy * 0.0036, CAM.elMin, CAM.elMax);
    } else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinchDist > 0) {
        state.tDist = clamp(state.tDist * (pinchDist / Math.max(d, 1)), CAM.distMin, CAM.distMax);
      }
      pinchDist = d;
    }
  }
  function onUp(e) {
    pointers.delete(e.pointerId);
    if (pointers.size === 0) dom.classList.remove('grabbing');
    pinchDist = 0;
  }
  function onWheel(e) {
    if (!state.active || state.inputLocked) return;
    e.preventDefault();
    state.camIdle = 0;
    const k = Math.exp(clamp(e.deltaY, -240, 240) * 0.0011);
    state.tDist = clamp(state.tDist * k, CAM.distMin, CAM.distMax);
  }
  dom.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
  dom.addEventListener('wheel', onWheel, { passive: false });

  // ---------------- collision & support ----------------
  // Is the body at (x, z) with feet at `feet` stopped by stone?
  // Walls (the robe and above) always stop us; low steps only count when they
  // rise more than STEP_UP above the feet.
  function stoneBlocks(x, z, feet) {
    if (!idolField) return false;
    const limit = feet + STEP_UP;
    const hits = (px, pz) => {
      const h = fieldAt(px, pz);
      return h > WALL || h > limit;
    };
    if (hits(x, z)) return true;
    for (let i = 0; i < 8; i++) {
      const d = PROBE_DIRS[i];
      if (hits(x + d[0] * FOOT_R, z + d[1] * FOOT_R)) return true;
    }
    return false;
  }

  // Round keep-out circles: solid rocks/trees and other characters.
  function circleBlocked(x, z, feet = -Infinity) {
    for (const o of (world.walkObstacles || world.obstacles)) {
      // A boulder's hit box only reaches its own top: with feet above it (mid-hop),
      // the pilgrim passes over; below it, the stone still blocks as usual.
      if (o.top !== undefined && feet >= o.top - 0.04) continue;
      const dx = x - o.x, dz = z - o.z;
      const rr = o.r + 0.26;
      if (dx * dx + dz * dz < rr * rr) return true;
    }
    const list = typeof others === 'function' ? others() : others;
    for (const v of list) {
      if (v.held) continue; // lifted by the god: nothing at ground level to bump into
      const dx = x - otherX(v), dz = z - otherZ(v);
      const rr = 0.32 + otherR(v);
      if (dx * dx + dz * dz < rr * rr) return true;
    }
    return false;
  }

  // other characters / animals: { pos } or { x, z }, radius in `.r` (default body 0.25)
  function otherX(v) { return v.pos ? v.pos.x : v.x; }
  function otherZ(v) { return v.pos ? v.pos.z : v.z; }
  function otherR(v) { return v.r !== undefined ? v.r : (v.radius !== undefined ? v.radius : 0.25); }

  // Move with wall sliding: if the direct step is blocked, try each axis alone.
  function resolveMove(ox, oz, nx, nz, feet) {
    const free = (x, z) => !stoneBlocks(x, z, feet) && !circleBlocked(x, z, feet);
    let x = nx, z = nz;
    if (!free(x, z)) {
      if (free(nx, oz)) { x = nx; z = oz; }
      else if (free(ox, nz)) { x = ox; z = nz; }
      else { x = ox; z = oz; }
    }
    // gentle radial settle for people/animals who walked into us, then the meadow edge
    const liveOthers = typeof others === 'function' ? others() : others;
    for (let pass = 0; pass < 2; pass++) {
      for (const v of liveOthers) {
        if (v.held) continue;
        const vx = otherX(v), vz = otherZ(v);
        const rr = 0.32 + otherR(v);
        const dx = x - vx, dz = z - vz;
        const d2 = dx * dx + dz * dz;
        if (d2 < rr * rr && d2 > 1e-8) {
          const d = Math.sqrt(d2);
          x = vx + (dx / d) * rr;
          z = vz + (dz / d) * rr;
        }
      }
    }
    const r = Math.hypot(x, z);
    if (r > BOUND_R) { const k = BOUND_R / r; x *= k; z *= k; }
    // last resort: never let a settle push us into stone
    if (stoneBlocks(x, z, feet) && !stoneBlocks(ox, oz, feet)) { x = ox; z = oz; }
    return [x, z];
  }

  // Height of whatever we stand on at (x, z): the meadow, or an idol ledge that
  // is reachable from the current feet height (so tiers are climbed as we reach them).
  function supportAt(x, z, feet) {
    let s = terrainAt(x, z);
    // low boulders can be landed on from above (never walked up: their hit box blocks
    // from the side until the feet are above the stone's top)
    for (const o of (world.walkObstacles || world.obstacles)) {
      if (o.top === undefined) continue;
      const dx = x - o.x, dz = z - o.z;
      const rr = o.r + 0.06;
      if (dx * dx + dz * dz > rr * rr) continue;
      if (feet >= o.top - 0.24 && o.top > s) s = o.top;
    }
    if (!idolField) return s;
    const limit = feet + STEP_UP;
    let best = stoneAt(x, z);
    if (best > limit) best = -Infinity;
    if (best > limit || best === Infinity) best = -Infinity;
    for (let i = 0; i < 8; i++) {
      const d = PROBE_DIRS[i];
      const h = stoneAt(x + d[0] * TOE_R, z + d[1] * TOE_R);
      if (h > limit || h === Infinity) continue;
      if (h > best) best = h;
    }
    if (best > s) s = best;
    return s;
  }

  // ---------------- follow camera ----------------
  function placeCamera(dt, snap = false) {
    const st = state;
    st.az = snap ? st.tAz : dampAngle(st.az, st.tAz, 8, dt);
    st.el = snap ? st.tEl : damp(st.el, st.tEl, 8, dt);
    st.dist = snap ? st.tDist : damp(st.dist, st.tDist, 6, dt);
    st.camY = snap ? pos.y + CAM.lookH : damp(st.camY, pos.y + CAM.lookH, 10, dt);
    const ce = Math.cos(st.el), se = Math.sin(st.el);
    camera.position.set(
      pos.x + Math.sin(st.az) * ce * st.dist,
      st.camY + se * st.dist,
      pos.z + Math.cos(st.az) * ce * st.dist
    );
    // never sink into the meadow (or into the idol's stone)
    let floor = world.groundHeight(camera.position.x, camera.position.z) + 0.42;
    if (idolField) floor = Math.max(floor, fieldAt(camera.position.x, camera.position.z) + 0.42);
    if (camera.position.y < floor) camera.position.y = floor;
    camera.lookAt(pos.x, st.camY + 0.04, pos.z);
  }

  function setActive(active) {
    active = !!active;
    if (state.active === active) return;
    state.active = active;
    keys.clear();
    pointers.clear();
    dom.classList.remove('grabbing');
    if (active) {
      state.camIdle = 0;
      state.tAz = state.yaw + Math.PI;
      state.tEl = CAM.el;
      state.tDist = CAM.dist;
      placeCamera(0, true);
    } else {
      if (state.shiftLock) setShiftLock(false);
      state.speed = 0;
      state.moving = false;
      state.running = false;
      state.forwardInput = false;
      if (state.grounded && !state.stone && !state.transform) anim.play('Idle', { fade: 0.22 });
    }
  }

  // ---------------- per-frame ----------------
  function update(dt, time) {
    if (!(dt > 0)) dt = 0.0001;
    if (state.downed) {
      if (state.dyingT > 0) {
        state.dyingT -= dt;
        anim.update(dt);
        if (state.dyingT <= 0) { state.dyingT = 0; group.visible = false; }
      } else {
        anim.update(dt);
      }
      return;
    }
    if (state.transform) { tickTransform(dt); return; }
    if (state.stone) return; // statue: frozen in the valley until the god walks again
    if (state.spawning) {
      state.spawnT += dt;
      const k = Math.min(1, state.spawnT / 0.6);
      const ease = 1 - Math.pow(1 - k, 3);
      // pop in with a little overshoot, one full spin and a fade from golden glow
      const sc = k < 0.72 ? 0.3 + 0.88 * (k / 0.72) : 1.18 - 0.18 * ((k - 0.72) / 0.28);
      group.scale.setScalar(sc);
      group.rotation.set(0, state.targetYaw + (1 - ease) * TAU, 0);
      pos.y = state.spawnGround + (1 - ease) * 0.16;
      setAvatarOpacity(clamp(0.05 + ease * 1.1, 0, 1));
      setSpawnFx(true, pos.x, pos.z, state.spawnGround, 0.55 + ease * 1.5, (1 - k) * 0.85);
      if (state.active) placeCamera(dt, false);
      anim.update(dt);
      if (k >= 1) {
        state.spawning = false;
        group.scale.setScalar(1);
        group.rotation.set(0, state.targetYaw, 0);
        pos.y = state.feetY = state.spawnGround;
        setAvatarOpacity(1);
        setSpawnFx(false);
        state.grounded = true; state.vy = 0; state.combatT = 99;
        anim.play('Idle', { fade: 0.12, loop: true, restart: true });
        try { window.dispatchEvent(new CustomEvent('avatar-landed')); } catch (err) { /* ignore */ }
        try { window.dispatchEvent(new CustomEvent('avatar-spawned')); } catch (err) { /* ignore */ }
      }
      return;
    }
    if (state.disappear) {
      state.disappearT += dt;
      const k = Math.min(1, state.disappearT / 0.55);
      const ease = k * k * (3 - 2 * k);
      group.scale.setScalar(Math.max(0.04, 1 - 0.96 * ease));
      group.rotation.set(0, state.targetYaw + ease * TAU, 0);
      setAvatarOpacity(Math.max(0, 1 - ease));
      setSpawnFx(true, pos.x, pos.z, terrainAt(pos.x, pos.z), 1.1 + ease * 0.9, (1 - ease) * 0.85);
      anim.update(dt);
      if (k >= 1) {
        state.disappear = false; state.active = false; group.visible = false;
        group.scale.setScalar(1); setAvatarOpacity(1); setSpawnFx(false);
        state.wielding = false; applySwordVisibility();
        try { window.dispatchEvent(new CustomEvent('avatar-gone')); } catch (err) { /* ignore */ }
      }
      return;
    }

    // --- combat clocks, regen & sword strike ---
    if (state.attackCd > 0) state.attackCd = Math.max(0, state.attackCd - dt);
    if (state.hitT > 0) state.hitT = Math.max(0, state.hitT - dt);
    state.combatT += dt;
    if (state.hp > 0 && state.hp < state.maxHp && state.combatT > 6) {
      state.hp = Math.min(state.maxHp, state.hp + 2 * dt);
    }
    if (state.attackT > 0) {
      const before = state.attackT;
      state.attackT = Math.max(0, state.attackT - dt);
      // the blade connects ~0.2 s into the swing (0.25 s left of the 0.45 s swing)
      if (!state.swingStruck && before > 0.25 && state.attackT <= 0.25) {
        state.swingStruck = true;
        try {
          window.dispatchEvent(new CustomEvent('avatar-swing', { detail: { x: pos.x, z: pos.z, yaw: state.yaw } }));
        } catch (err) { /* ignore */ }
      }
    }

    // --- intent ---
    let f = 0, r = 0;
    if (state.active && !state.inputLocked) {
      f = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
      r = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    }
    const running = state.active && !state.inputLocked && (keys.has('ShiftLeft') || keys.has('ShiftRight'));
    let ix = 0, iz = 0;
    if (f || r) {
      // camera looks along (-sin az, -cos az) on the ground; screen-right is (cos az, -sin az)
      const a = state.az;
      const fx = -Math.sin(a), fz = -Math.cos(a);
      const rx = Math.cos(a), rz = -Math.sin(a);
      ix = fx * f + rx * r;
      iz = fz * f + rz * r;
      const l = Math.hypot(ix, iz) || 1;
      ix /= l; iz /= l;
    }
    const moving = ix !== 0 || iz !== 0;
    state.forwardInput = f > 0 && r === 0;
    if (moving) {
      state.mx = ix; state.mz = iz;
      if (!state.shiftLock) state.targetYaw = Math.atan2(ix, iz); // KayKit rigs face +Z
    }
    if (state.shiftLock) {
      // face wherever the camera looks (camera forward = azimuth + π); W/S/A/D are then
      // forward/back/strafe relative to that facing
      state.targetYaw = state.tAz + Math.PI;
    }
    const targetSpeed = moving ? (running ? RUN_SPEED : WALK_SPEED) : 0;
    state.speed = damp(state.speed, targetSpeed, targetSpeed > state.speed ? 10 : 18, dt);
    if (targetSpeed === 0 && state.speed < 0.04) state.speed = 0;
    state.moving = moving;
    state.running = moving && running;

    // --- walk & slide along stone (blocking is judged at our current feet height) ---
    const ox = pos.x, oz = pos.z;
    const [nx, nz] = resolveMove(ox, oz, ox + state.mx * state.speed * dt, oz + state.mz * state.speed * dt, state.feetY);
    pos.x = nx; pos.z = nz;
    const moved = Math.hypot(pos.x - ox, pos.z - oz);

    // --- vertical: steps, ledges, hops ---
    let feet = state.feetY;
    let landed = false;
    if (state.grounded) {
      const sup = supportAt(pos.x, pos.z, feet);
      if (sup < feet - 0.22) {
        // walked off a ledge: start falling from where we were
        state.grounded = false;
        state.vy = 0;
      } else {
        feet = sup; // follow the slope or step up onto the next tier
      }
    }
    if (!state.grounded) {
      const prevFeet = feet;
      state.vy -= GRAVITY * dt;
      feet += state.vy * dt;
      const sup = supportAt(pos.x, pos.z, Math.max(prevFeet, feet));
      if (state.vy <= 0 && feet <= sup) {
        feet = sup; state.vy = 0; state.grounded = true; landed = true;
      }
    }
    state.feetY = feet;
    pos.y = feet;
    state.airY = Math.max(0, feet - terrainAt(pos.x, pos.z));
    state.onStone = state.grounded && Math.abs(feet - terrainAt(pos.x, pos.z)) > 0.05;
    if (landed && state.active) {
      state.stepDist = 0;
    }

    state.yaw = dampAngle(state.yaw, state.targetYaw, state.shiftLock ? 18 : moving ? TURN_RATE : 6, dt);
    group.rotation.y = state.yaw;

    // --- animation ---
    if (state.grounded && state.attackT <= 0 && state.hitT <= 0) {
      const ts = state.speed > 0.12
        ? (state.running ? RUN_TS : WALK_TS) * clamp(state.speed / (state.running ? RUN_SPEED : WALK_SPEED), 0.55, 1.05)
        : 1;
      if (state.speed > 0.12) {
        anim.play(state.running ? 'Running_A' : 'Walking_A', { fade: 0.22, timeScale: ts });
      } else {
        anim.play('Idle', { fade: 0.26, timeScale: 1 });
      }
    }

    // --- stride counter (kept for the walk cycle; footsteps themselves are silent now) ---
    if (state.active && state.grounded && state.speed > 0.35 && moved > 0.0005) {
      state.stepDist += moved;
      const stride = state.running ? STRIDE_RUN : STRIDE_WALK;
      if (state.stepDist >= stride) state.stepDist -= stride;
    }

    // --- camera ---
    if (state.active) {
      state.camIdle += dt;
      if (!state.shiftLock && state.camIdle > CAM.autoAfter && state.moving && state.forwardInput) {
        state.tAz = dampAngle(state.tAz, state.yaw + Math.PI, 1.5, dt);
      }
      placeCamera(dt, false);
    }

    blocker.x = pos.x; blocker.z = pos.z;
    anim.update(dt);
  }

  return {
    group, root, anim, state, pos, blocker,
    update, setActive, tryJump,
    get active() { return state.active; },
    get grounded() { return state.grounded; },
    /** pick a target height (used to pop the pilgrim onto a ledge in tests) */
    supportAt,
    get shiftLock() { return state.shiftLock; },
    get pointerLocked() { return state.pointerLocked; },
    setShiftLock, toggleShiftLock,
    /** Freeze player input while a UI window (shop) is open; camera stays put. */
    setInputLocked(on) {
      on = !!on;
      if (state.inputLocked === on) return;
      state.inputLocked = on;
      if (on) {
        keys.clear(); pointers.clear();
        dom.classList.remove('grabbing');
        if (state.shiftLock) setShiftLock(false);
      }
    },
    get inputLocked() { return state.inputLocked; },
    get hp() { return state.hp; },
    get maxHp() { return state.maxHp; },
    get downed() { return state.downed; },
    get hasSword() { return state.hasSword; },
    get attacking() { return state.attackT > 0; },
    setSword, toggleSword, tryAttack, attack: tryAttack, hurt, summon, spawnFromSky, spawnAt, beginAscend, beginVanish, despawn, restoreVitals,
    beginPetrify, beginUnpetrify, setStoneInstant,
    get wielding() { return state.wielding; },
    get spawning() { return state.spawning; },
    get disappearing() { return state.disappear; },
    get descending() { return state.spawning; },
    get ascending() { return state.disappear; },
    get stone() { return state.stone; },
    get stoneMix() { return state.stoneMix; },
    get transforming() { return !!state.transform; },
    get petrifying() { return !!(state.transform && state.transform.toStone); },
    get unpetrifying() { return !!(state.transform && !state.transform.toStone); },
    get visible() { return !!group.visible; },
    /** snap the follow camera (azimuth around the pilgrim, elevation, distance) */
    setCam(az = state.yaw + Math.PI, el = CAM.el, dist = CAM.dist) {
      state.tAz = state.az = az;
      state.tEl = state.el = clamp(el, CAM.elMin, CAM.elMax);
      state.tDist = state.dist = clamp(dist, CAM.distMin, CAM.distMax);
      state.camIdle = 0;
      if (state.active) placeCamera(0, true);
    },
    place(x, z, yaw = state.yaw) {
      pos.x = x; pos.z = z;
      state.vy = 0; state.grounded = true;
      state.feetY = terrainAt(x, z);
      pos.y = state.feetY;
      state.yaw = state.targetYaw = yaw;
      group.rotation.y = yaw;
      blocker.x = x; blocker.z = z;
      if (state.active) { state.camY = pos.y + CAM.lookH; placeCamera(0, true); }
    },
  };
}
