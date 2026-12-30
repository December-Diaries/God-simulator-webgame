// The villagers: twelve KayKit adventurers (CC0) re-dressed as humble pilgrims.
// They wander the clearing, rest, and gather in a ring to pray at the idol in
// gentle waves. Each has a small state machine + animation mixer.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as skeletonClone } from 'three/addons/utils/SkeletonUtils.js';
import { rng, pick, damp, dampAngle, clamp, TAU } from './util.js';
import { createNav } from './nav.js';

const MODELS = {
  Barbarian: './models/villagers/Barbarian.glb',
  Knight: './models/villagers/Knight.glb',
  Mage: './models/villagers/Mage.glb',
  Rogue: './models/villagers/Rogue.glb',
  Rogue_Hooded: './models/villagers/Rogue_Hooded.glb',
};

// Weapons & props are separate nodes in the KayKit rigs; strip them so the
// villagers read as townsfolk, not adventurers.
export const STRIP = /(Axe|Sword|Shield|Knife|Crossbow|Throwable|Mug|Wand|Staff|Spellbook)/i;

const CAST = [
  { model: 'Barbarian', tint: [1.0, 0.92, 0.84], h: 1.22, slot: 0, sitter: false },
  { model: 'Mage', tint: [0.92, 0.94, 1.0], h: 1.20, slot: 3, sitter: false },
  { model: 'Rogue_Hooded', tint: [0.95, 0.90, 0.86], h: 1.16, slot: 6, sitter: false },
  { model: 'Knight', tint: [0.98, 0.95, 0.90], h: 1.24, slot: 9, sitter: false },
  { model: 'Rogue', tint: [1.0, 0.95, 0.88], h: 1.14, slot: 12, sitter: false },
  { model: 'Barbarian', tint: [0.93, 0.96, 0.90], h: 1.26, slot: 1, sitter: false },
  { model: 'Mage', tint: [1.0, 0.93, 0.92], h: 1.18, slot: 5, sitter: true },
  { model: 'Rogue_Hooded', tint: [0.90, 0.93, 0.98], h: 1.15, slot: 8, sitter: false },
  { model: 'Rogue', tint: [1.0, 0.90, 0.86], h: 1.13, slot: 11, sitter: false },
  { model: 'Knight', tint: [0.92, 0.93, 0.98], h: 1.22, slot: 14, sitter: true },
  { model: 'Barbarian', tint: [1.0, 0.96, 0.90], h: 1.24, slot: 2, sitter: false },
  { model: 'Mage', tint: [0.96, 1.0, 0.92], h: 1.21, slot: 7, sitter: false },
];

// Fixed prayer ring slots (angles interleaved so any subset is well spread),
// just outside the plinth's outer tier (radius ~2.5 m) with room for the body.
const RING = [];
for (let i = 0; i < 18; i++) {
  const a = (i / 18) * TAU + 0.17;
  const r = 3.32 + 0.1 * (i % 3) + 0.12 * ((i * 5) % 3);
  RING.push({ x: Math.sin(a) * r, z: Math.cos(a) * r, a, r });
}

// Fallback footprint if no idol height field is supplied (plinth radius ~2.5 m
// + body radius 0.3 m). Normally derived from the idol's real geometry.
const DEFAULT_CLEARANCE = 2.8;

// The KayKit rigs face +Z in three.js (verified against the toe bones), so the
// yaw that points a villager along a horizontal direction (dx, dz) is atan2(dx, dz).
const FACE = 0;

// Path re-planning manners: a walker that stops making progress toward its next
// waypoint (blocked, or circling someone who stands on its errand) first stops
// and looks at what is in the way, and only after BLOCK_CONFIRM seconds of
// standing there confirmed that the route is blocked does it ask for another one.
const NO_PROGRESS = 0.5;   // seconds without getting ≥ 4 cm closer before stopping to look
const BLOCK_CONFIRM = 0.7; // seconds of standing still before re-routing

// resting spots for the two sitters (off to the side of the clearing)
const SIT_SPOTS = [
  { x: -4.6, z: 3.3, yaw: 2.192 },  // looking toward the idol
  { x: 4.9, z: 2.7, yaw: -2.075 },
];

export class Anim {
  constructor(mixer, clips) {
    this.mixer = mixer;
    this.clips = clips;
    this.actions = new Map();
    this.current = null;
    this.currentName = '';
  }
  _get(name) {
    let a = this.actions.get(name);
    if (!a) {
      const clip = this.clips.find((c) => c.name === name);
      if (!clip) return null;
      a = this.mixer.clipAction(clip);
      this.actions.set(name, a);
    }
    return a;
  }
  play(name, { fade = 0.28, loop = true, clampEnd = false, timeScale = 1, restart = false } = {}) {
    const a = this._get(name);
    if (!a) return null;
    if (this.current === a && !restart) {
      a.setEffectiveTimeScale(timeScale);
      return a;
    }
    const prev = this.current;
    a.reset();
    a.enabled = true;
    a.setEffectiveTimeScale(timeScale);
    a.setEffectiveWeight(1);
    if (loop) {
      a.setLoop(THREE.LoopRepeat, Infinity);
      a.clampWhenFinished = false;
    } else {
      a.setLoop(THREE.LoopOnce, 1);
      a.clampWhenFinished = clampEnd;
    }
    a.play();
    if (prev && prev !== a) {
      if (fade > 0.001) a.crossFadeFrom(prev, fade, true);
      else prev.stop();
    }
    this.current = a;
    this.currentName = name;
    return a;
  }
  duration(name) {
    const c = this.clips.find((c) => c.name === name);
    return c ? c.duration : 0.5;
  }
  update(dt) { this.mixer.update(dt); }
}

export async function loadVillagers({ world, scene, seed = 7, idolField = null }) {
  // the idol's real footprint (from its mesh-derived height field) + body radius
  const clearance = idolField ? idolField.footprint + 0.30 : DEFAULT_CLEARANCE;
  // navigation grid: static solids + the idol footprint; the pilgrim is added per query.
  // Flat stepping stones and the two rest spots are walkable and stay out of the grid.
  const solidObstacles = world.obstacles.filter((o) => !o.slab && !o.rest);
  const nav = createNav({ half: 10.6, cell: 0.42, obstacles: solidObstacles, idolField });

  const loader = new GLTFLoader();
  const names = Object.keys(MODELS);
  const loaded = {};
  await Promise.all(
    names.map(async (n) => {
      const gltf = await loader.loadAsync(MODELS[n]);
      loaded[n] = gltf;
    })
  );

  // measure bind-pose height of each template so we can normalise to metres
  const heights = {};
  for (const n of names) {
    const box = new THREE.Box3().setFromObject(loaded[n].scene);
    heights[n] = Math.max(0.5, box.max.y - box.min.y);
  }

  const rand = rng(seed);
  const group = new THREE.Group();
  group.name = 'Villagers';
  scene.add(group);

  const villagers = [];
  const tmpV = new THREE.Vector3();

  class Villager {
    constructor(spec, index) {
      this.index = index;
      this.spec = spec;
      const src = loaded[spec.model];
      const root = skeletonClone(src.scene);
      // strip weapons / props and set up shadows + tinted materials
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
          // soften harsh speculars from the action-figure source textures
          if ('sheen' in c) { c.sheen = 0.35; c.sheenRoughness = 0.8; c.sheenColor = new THREE.Color('#ffe2bf'); }
          matCache.set(m, c);
          return c;
        });
        o.material = Array.isArray(o.material) ? cloned : cloned[0];
      });
      for (const o of toRemove) o.removeFromParent();

      // wrapper handles world position / facing; inner handles height scale
      this.obj = new THREE.Group();
      const s = spec.h / heights[spec.model];
      root.scale.setScalar(s);
      this.obj.add(root);
      this.obj.name = `Villager_${index}`;
      group.add(this.obj);

      this.anim = new Anim(new THREE.AnimationMixer(root), src.animations);
      this.pos = this.obj.position;
      this.yaw = rand() * TAU;
      this.targetYaw = this.yaw;
      this.state = 'idle';
      this.t = 0;
      this.dur = 0.6 + rand() * 2.2;
      this.speed = 0.78 + rand() * 0.2;
      this.walkClip = pick(rand, ['Walking_A', 'Walking_B', 'Walking_C']);
      this.prayClip = spec.model === 'Mage' ? 'Spellcast_Long' : pick(rand, ['Spellcast_Long', 'Spellcast_Raise', 'Spellcast_Long']);
      this.slot = null;
      this.returnToSit = false;
      this.wantsWave = true;
      this.stuck = 0;
      this.personal = rand() * 100;
      // pathfinding state (see planPath / the walking branch of update)
      this.clearance = clearance;
      this.path = null;
      this.pathI = 0;
      this.navGoal = null;
      this.walkClipActive = null;
      this.blockedT = 0; // seconds spent standing still, confirming a blockage
      this.paused = false; // stopped to see whether the way is really blocked
      this.repaths = 0;
      this.wpIdx = -1; // waypoint the progress probe refers to
      this.wpBestD = Infinity; // closest we have been to it so far
      this.wpT = 0; // seconds since that distance last improved

      // starting placement: scattered around the meadow edge
      const a = rand() * TAU;
      const r = 4.2 + rand() * 3.6;
      this.place(Math.cos(a) * r, Math.sin(a) * r);
      this.anim.play('Idle', { fade: 0 });
    }

    place(x, z) {
      this.pos.set(x, world.groundHeight(x, z), z);
    }

    faceTowards(x, z) {
      this.targetYaw = Math.atan2(x - this.pos.x, z - this.pos.z) + FACE;
    }

    walkTo(x, z, state = 'wander', clip = this.walkClip, timeScale = 1) {
      this.goal = { x, z };
      this.state = state;
      this.t = 0;
      this.stuck = 0;
      this.gaitTS = timeScale; // base clip speed; update() scales it by real ground speed
      this.gait = 1;
      this.lastCheck = { x: this.pos.x, z: this.pos.z };
      this.walkClipActive = clip;
      this.blockedT = 0;
      this.paused = false;
      this.wpIdx = -1; this.wpBestD = Infinity; this.wpT = 0;
      this.planPath();
      this.anim.play(clip, { fade: 0.24, timeScale });
    }

    // Route around the static solids and the player's pilgrim. If the pilgrim
    // is standing on the goal, aim for the nearest free spot next to it.
    // Called when an errand starts, and again only after we have stopped and
    // confirmed that the current way is really blocked.
    planPath() {
      if (!this.goal) return;
      const res = nav.findPath(this.pos.x, this.pos.z, this.goal.x, this.goal.z, blockers);
      this.path = res.points;
      this.pathI = 0;
      this.navGoal = res.goal;
      this.pathBlocked = !!res.blocked;
      this.wpIdx = -1; this.wpBestD = Infinity; this.wpT = 0;
    }

    playWalk() {
      this.anim.play(this.walkClipActive || this.walkClip, { fade: 0.22, timeScale: this.gaitTS || 1 });
    }

    pickWanderPoint() {
      for (let k = 0; k < 24; k++) {
        const a = rand() * TAU;
        const r = 3.9 + Math.pow(rand(), 0.8) * 4.6;
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        if (this.tooCloseToOthers(x, z, 0.85)) continue;
        if (this.hitsObstacle(x, z, 0.55)) continue;
        return { x, z };
      }
      return { x: -Math.cos(this.yaw) * 5, z: -Math.sin(this.yaw) * 5 };
    }

    hitsObstacle(x, z, pad = 0.3) {
      const r = Math.hypot(x, z);
      if (r < 3.72) return true; // plinth + prayer lane
      if (r > 9.6) return true;
      for (const o of world.obstacles) {
        if (o.slab) continue; // flat stones can be stepped on
        const dx = x - o.x, dz = z - o.z;
        const rr = o.r + pad;
        if (dx * dx + dz * dz < rr * rr) return true;
      }
      return false;
    }

    tooCloseToOthers(x, z, d) {
      for (const v of villagers) {
        if (v === this) continue;
        const dx = x - v.pos.x, dz = z - v.pos.z;
        if (dx * dx + dz * dz < d * d) return true;
      }
      return false;
    }

    // -------- state transitions --------
    goIdle() {
      this.state = 'idle';
      this.t = 0;
      this.dur = 1.4 + rand() * 3.4;
      this.anim.play('Idle', { fade: 0.3, timeScale: 0.9 + rand() * 0.2 });
      // occasionally look around / stretch
      if (rand() < 0.4) this.fidgetIn = 0.6 + rand() * 1.2;
      else this.fidgetIn = -1;
    }

    startWander() {
      const p = this.pickWanderPoint();
      const dist = Math.hypot(p.x - this.pos.x, p.z - this.pos.z);
      const ts = clamp((0.58 + dist * 0.105) / 0.85, 0.55, 1.25);
      this.walkTo(p.x, p.z, 'wander', this.walkClip, ts);
    }

    startPray(slotIndex, returnToSit = false) {
      const s = RING[slotIndex];
      this.slot = slotIndex;
      this.returnToSit = returnToSit;
      // Marching speed is modulated so the group arrives roughly together.
      const dist = Math.hypot(s.x - this.pos.x, s.z - this.pos.z);
      const ts = clamp((0.62 + dist * 0.035) / 0.85, 0.62, 1.12);
      this.walkTo(s.x, s.z, 'toPray', 'Walking_A', ts);
    }

    beginPraying(short = false) {
      this.state = 'pray';
      this.t = 0;
      this.dur = short ? 3.2 + rand() * 1.8 : 5.5 + rand() * 3.8;
      this.targetYaw = Math.atan2(-this.pos.x, -this.pos.z) + FACE; // face the idol
      this.anim.play(this.prayClip, { fade: 0.35, loop: true, restart: true, timeScale: 0.9 + rand() * 0.15 });
      if (this.onPrayStart) this.onPrayStart(this);
    }

    endPraying() {
      if (this.onPrayEnd) this.onPrayEnd(this);
      this.slot = null;
      if (this.returnToSit) {
        const sp = SIT_SPOTS[this.sitIndex];
        this.walkTo(sp.x, sp.z, 'toSit', 'Walking_B', 0.95);
        this.returnToSit = false;
      } else {
        this.startWander();
      }
    }

    // -------- per-frame --------
    update(dt, time) {
      this.t += dt;
      const dx = (this.goal ? this.goal.x : this.pos.x) - this.pos.x;
      const dz = (this.goal ? this.goal.z : this.pos.z) - this.pos.z;
      let moving = false;

      if (this.state === 'idle') {
        // face outward-ish: soft drift of attention
        this.targetYaw = this.yaw + Math.sin(time * 0.21 + this.personal) * 0.004;
        if (this.fidgetIn > 0) {
          this.fidgetIn -= dt;
          if (this.fidgetIn <= 0) {
            this.fidgetIn = -1;
            const clip = pick(rand, ['Interact', 'PickUp', 'Use_Item', 'Idle']);
            this.anim.play(clip, { fade: 0.25, loop: false, clampEnd: true });
            this.dur = Math.max(this.dur, this.anim.duration(clip) + 0.3);
            this.t = 0;
          }
        }
        if (this.t >= this.dur) this.startWander();
      } else if (this.state === 'wander' || this.state === 'toPray' || this.state === 'toSit') {
        const goal = this.navGoal || this.goal;
        const gdx = goal.x - this.pos.x, gdz = goal.z - this.pos.z;
        const dist = Math.hypot(gdx, gdz);
        const arrive = this.state === 'toPray' ? 0.1 : 0.22;
        if (dist > arrive) {
          if (this.paused) {
            // We stopped because the way looked blocked. Wait a moment, watching
            // whatever is in the way — only when we are sure do we look for
            // another path.
            this.blockedT += dt;
            if (this.blockedT >= BLOCK_CONFIRM) {
              this.paused = false;
              this.blockedT = 0;
              this.repaths++;
              this.planPath(); // a fresh route around the pilgrim / whatever blocks us
              this.playWalk();
            }
          } else {
            moving = true;
            // follow the planned waypoints (the last one is the goal itself)
            let tx = goal.x, tz = goal.z;
            if (this.path && this.path.length) {
              while (this.pathI < this.path.length - 1) {
                const wp = this.path[this.pathI];
                if (Math.hypot(wp.x - this.pos.x, wp.z - this.pos.z) < 0.34) this.pathI++;
                else break;
              }
              const wp = this.path[Math.min(this.pathI, this.path.length - 1)];
              tx = wp.x; tz = wp.z;
            }
            // progress probe toward the waypoint we are heading for
            const wi = this.path ? Math.min(this.pathI, this.path.length - 1) : 0;
            if (wi !== this.wpIdx) { this.wpIdx = wi; this.wpBestD = Infinity; this.wpT = 0; }
            const sx = tx - this.pos.x, sz = tz - this.pos.z;
            const sd = Math.hypot(sx, sz) || 1e-4;
            const nomSpeed = this.speed * (this.state === 'toPray' ? 1.08 : 1);
            const step = Math.min(sd, nomSpeed * dt);
            const ox = this.pos.x, oz = this.pos.z;
            let nx = ox + (sx / sd) * step;
            let nz = oz + (sz / sd) * step;
            // local safety net: keep clear of trees / stones / the plinth / the pilgrim
            const push = this.avoid(nx, nz);
            if (push) { nx += push.x * dt; nz += push.z * dt; }
            this.pos.x = nx;
            this.pos.z = nz;
            // Always face the way we are actually travelling, so a villager that is
            // sliding around an obstacle turns to walk around it instead of
            // moonwalking backwards. With no real displacement, face the errand.
            const mx = nx - ox, mz = nz - oz, mm = Math.hypot(mx, mz);
            if (mm > Math.min(step * 0.25, 0.006)) this.targetYaw = Math.atan2(mx, mz);
            else this.faceTowards(tx, tz);
            // match foot cadence to the ground speed (steering can slow us or slide us)
            const g = clamp((mm / Math.max(dt, 1e-4)) / (nomSpeed || 0.8), 0.55, 1.75);
            this.gait = damp(this.gait ?? 1, g, 8, dt);
            if (this.anim.current && this.anim.currentName.startsWith('Walk')) {
              this.anim.current.setEffectiveTimeScale((this.gaitTS || 1) * this.gait);
            }
            // Not getting any closer to our waypoint (someone is in the way, or
            // we are being deflected around a person standing on our errand)?
            // Don't dodge on a whim: stop, look at what's in the way, and only
            // re-route once we are sure.
            const dWp = Math.hypot(tx - this.pos.x, tz - this.pos.z);
            if (dWp < this.wpBestD - 0.04) {
              this.wpBestD = dWp;
              this.wpT = 0;
            } else {
              this.wpT += dt;
              if (step > 0.004 && mm < step * 0.3) this.wpT += dt * 0.8; // a dead stop counts faster
              if (this.wpT > NO_PROGRESS) {
                this.paused = true;
                this.blockedT = 0;
                this.faceTowards(tx, tz); // look straight at what's blocking the way
                this.anim.play('Idle', { fade: 0.2, timeScale: 1 });
              }
            }
          }
          // No real progress for a good while → give up gracefully (last resort)
          this.stuck += dt;
          if (Math.hypot(this.pos.x - this.lastCheck.x, this.pos.z - this.lastCheck.z) > 0.3) {
            this.lastCheck.x = this.pos.x;
            this.lastCheck.z = this.pos.z;
            this.stuck = 0;
          }
          if (this.stuck > 4.0) {
            this.stuck = 0;
            this.paused = false;
            this.blockedT = 0;
            if (this.state === 'toPray') { this.slot = null; this.beginPraying(true); }
            else this.startWander();
          }
        } else {
          // arrived
          this.stuck = 0;
          this.paused = false;
          this.blockedT = 0;
          this.wpIdx = -1; this.wpBestD = Infinity; this.wpT = 0;
          this.path = null;
          this.navGoal = null;
          if (this.state === 'toPray') {
            this.beginPraying();
          } else if (this.state === 'toSit') {
            const sp = SIT_SPOTS[this.sitIndex];
            this.targetYaw = sp.yaw;
            this.state = 'sitDown';
            this.t = 0;
            this.anim.play('Sit_Floor_Down', { fade: 0.25, loop: false, clampEnd: true });
            this.dur = this.anim.duration('Sit_Floor_Down') - 0.1;
          } else {
            this.goIdle();
          }
        }
      } else if (this.state === 'pray') {
        this.targetYaw = Math.atan2(-this.pos.x, -this.pos.z) + FACE;
        if (this.t >= this.dur) this.endPraying();
      } else if (this.state === 'sitDown') {
        if (this.t >= this.dur) {
          this.state = 'sit';
          this.t = 0;
          this.anim.play('Sit_Floor_Idle', { fade: 0.3 });
        }
      } else if (this.state === 'sit') {
        // sitters wait to be called to prayer (wave) or stand up on their own
        if (this.t > 26) {
          this.state = 'standUp';
          this.t = 0;
          this.anim.play('Sit_Floor_StandUp', { fade: 0.25, loop: false, clampEnd: true });
          this.dur = this.anim.duration('Sit_Floor_StandUp') - 0.1;
          this.afterStand = 'wander';
        }
      } else if (this.state === 'standUp') {
        if (this.t >= this.dur) {
          if (this.afterStand === 'pray' && this.slot != null) {
            const s = RING[this.slot];
            this.walkTo(s.x, s.z, 'toPray', 'Walking_A', 0.95);
          } else {
            this.startWander();
          }
        }
      }

      // soft separation from other villagers (and from the plinth edge)
      if (moving) {
        for (const v of villagers) {
          if (v === this) continue;
          const ox = this.pos.x - v.pos.x, oz = this.pos.z - v.pos.z;
          const d2 = ox * ox + oz * oz;
          if (d2 < 0.42 * 0.42 && d2 > 1e-5) {
            const d = Math.sqrt(d2);
            const k = (0.42 - d) * 0.5;
            this.pos.x += (ox / d) * k;
            this.pos.z += (oz / d) * k;
          }
        }
      }

      this.pos.y = world.groundHeight(this.pos.x, this.pos.z) - 0.015;
      this.yaw = dampAngle(this.yaw, this.targetYaw, moving ? 11 : this.state === 'pray' ? 4.5 : 2.5, dt);
      this.obj.rotation.y = this.yaw;
      this.anim.update(dt);
    }

    // Steering around a round obstacle (the plinth, a blocking pilgrim, a stone
    // or tree) is a velocity in m/s: push straight out, plus a slide along the
    // rim on whichever side is closer to the errand. The caller integrates it
    // with dt, so corrections never teleport or skate the walker.
    avoid(x, z) {
      let px = 0, pz = 0, hit = false;
      const goalX = this.goal ? this.goal.x : x;
      const goalZ = this.goal ? this.goal.z : z;
      const gx = goalX - x, gz = goalZ - z;
      const glen = Math.hypot(gx, gz);
      const side = this.index % 2 ? 1 : -1; // stable side when the errand is straight through

      const rim = (ox, oz, clear, pad) => {
        // obstacle centred at (ox, oz) with exclusion radius `clear`
        const dx = x - ox, dz = z - oz;
        const d = Math.hypot(dx, dz) || 0.001;
        if (d >= clear + 0.35) return;
        const nX = dx / d, nZ = dz / d;
        if (d < clear) {
          const out = Math.min(5, (clear - d) * 24);
          px += nX * out;
          pz += nZ * out;
          hit = true;
        }
        // Only slide when the errand lies *behind* the obstacle from here. If
        // the goal is out to the side or on the rim itself, the forward step
        // already tracks around the obstacle on its own.
        const into = glen > 1e-4 ? clamp(-(gx * nX + gz * nZ) / glen, 0, 1) : 0;
        if (pad > 0.05 && into > 0.08) {
          const k = clamp(1 - (d - clear) / 0.35, 0, 1); // 1 at the rim, 0 at the outer edge
          const tx = -nZ, tz = nX;
          let s = tx * gx + tz * gz;
          s = Math.abs(s) < 0.3 * glen ? side : s >= 0 ? 1 : -1;
          const push = pad * (0.55 + 0.75 * k) * clamp((into - 0.08) / 0.35, 0, 1);
          px += tx * s * push;
          pz += tz * s * push;
          if (k > 0.05) hit = true;
        }
      };

      rim(0, 0, this.clearance, 1); // the idol's real footprint + body radius

      // the player's pilgrim (kept current by the avatar each frame)
      for (const b of blockers) rim(b.x, b.z, b.r + 0.42, 1.1);

      for (const o of world.obstacles) {
        if (o.slab) continue; // flat stepping stones are walked over
        // don't steer away from the very spot we are heading to
        if (this.goal && Math.hypot(o.x - this.goal.x, o.z - this.goal.z) < 0.15) continue;
        rim(o.x, o.z, o.r + 0.32, 1);
      }
      return hit ? { x: px, z: pz } : null;
    }
  }

  CAST.forEach((spec, i) => {
    const v = new Villager(spec, i);
    if (spec.sitter) v.sitIndex = SIT_SPOTS.findIndex((_, k) => !villagers.some((o) => o.sitIndex === k));
    villagers.push(v);
    if (spec.sitter) {
      v.state = 'standUp';
      v.t = 0; v.dur = 0; v.afterStand = 'wander';
      v.anim.play('Sit_Floor_Idle', { fade: 0 });
    }
  });

  // Start the sitters truly seated at their rest spots.
  for (const v of villagers) {
    if (v.spec.sitter) {
      const sp = SIT_SPOTS[v.sitIndex];
      v.place(sp.x, sp.z);
      v.yaw = v.targetYaw = sp.yaw;
      v.state = 'sit';
      v.t = 0;
      v.anim.play('Sit_Floor_Idle', { fade: 0 });
    }
  }

  // ---------------- prayer waves ----------------
  const state = {
    wave: 0,          // 0..1 current intensity of a wave
    waving: false,
    nextWaveAt: 2.2,
    waveTimer: 0,
    prayer: 0,        // smoothed 0..1
    praying: 0,
  };

  function beginWave(time) {
    state.waving = true;
    state.waveTimer = 0;
    const shuffled = [...RING.keys()].sort(() => rand() - 0.5);
    // near everyone joins a wave, with a little variation in enthusiasm
    const joinCount = 7 + Math.floor(rand() * 5);
    let joined = 0;
    let ringPtr = 0;
    const candidates = villagers.filter((v) => !v.spec.sitter && (v.state === 'idle' || v.state === 'wander'));
    for (const v of candidates) {
      if (joined >= joinCount) break;
      if (v.state === 'wander' && rand() < 0.25) continue;
      // give them the free slot closest to the middle of the front arc
      let slot = null;
      for (let k = 0; k < shuffled.length; k++) {
        const idx = shuffled[(ringPtr + k) % shuffled.length];
        if (!slotTaken(idx, v)) { slot = idx; ringPtr = (ringPtr + k + 1) % shuffled.length; break; }
      }
      if (slot == null) continue;
      v.startPray(slot, false);
      joined++;
    }
    // sitters join every other wave, standing up first
    for (const v of villagers) {
      if (!v.spec.sitter) continue;
      if (v.state === 'sit' && rand() < 0.65) {
        let slot = null;
        for (let k = 0; k < shuffled.length; k++) {
          const idx = shuffled[k];
          if (!slotTaken(idx, v)) { slot = idx; break; }
        }
        if (slot != null) {
          v.slot = slot;
          v.returnToSit = true;
          v.state = 'standUp';
          v.t = 0;
          v.afterStand = 'pray';
          v.anim.play('Sit_Floor_StandUp', { fade: 0.25, loop: false, clampEnd: true });
          v.dur = v.anim.duration('Sit_Floor_StandUp') - 0.1;
        }
      }
    }
  }

  function slotTaken(idx, who) {
    for (const v of villagers) {
      if (v === who) continue;
      if (v.slot === idx && v.state !== 'sit' && v.state !== 'idle') return true;
    }
    return false;
  }

  let onChime = null;
  let onChimeEnd = null;
  let blockers = [];
  for (const v of villagers) {
    v.onPrayStart = (who) => {
      state.praying++;
      if (onChime) onChime(state.praying, who);
    };
    v.onPrayEnd = (who) => {
      state.praying = Math.max(0, state.praying - 1);
      if (onChimeEnd) onChimeEnd(state.praying, who);
    };
  }

  function update(dt, time) {
    // wave scheduling
    if (state.waving) {
      state.waveTimer += dt;
      state.wave = clamp(1 - Math.abs(state.waveTimer - 7) / 7, 0, 1);
      if (state.waveTimer > 16 && state.praying === 0) {
        state.waving = false;
        state.nextWaveAt = Math.max(time + 9 + rand() * 8, state.nextWaveAt);
      }
    } else {
      state.wave *= Math.exp(-1.2 * dt);
      if (time >= state.nextWaveAt) {
        beginWave(time);
        state.nextWaveAt = time + 36 + rand() * 12;
      }
    }

    for (const v of villagers) v.update(dt, time);

    const target = clamp(state.praying / 5, 0, 1);
    state.prayer += (target - state.prayer) * (1 - Math.exp(-1.5 * dt));
    return state.prayer;
  }

  return {
    group,
    villagers,
    update,
    get prayer() { return state.prayer; },
    get prayingCount() { return state.praying; },
    set onChime(fn) { onChime = fn; },
    set onChimeEnd(fn) { onChimeEnd = fn; },
    startWave() { if (!state.waving) beginWave(0); },
    /** Dynamic round colliders (the player's avatar) that walkers steer around. */
    setBlockers(list) { blockers = list || []; },
    state,
  };
}
