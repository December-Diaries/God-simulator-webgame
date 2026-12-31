// Opening cutscene: at dusk a lone wanderer — far from any village — follows
// the old path through the forest and stumbles upon the sleeping idol. They
// reach out — the ember wakes, the night rolls back into first light, and the
// wanderer becomes the god's first follower (the halo mark appears above them).
//
// Shots (hard cuts between them, glides within each):
//   0.0– 2.6  wide dusk establishing shot of the clearing and the wanderer arriving
//   2.6– 5.5  close-up tracking shot of the first follower walking up the path
//   5.5– 7.4  close two-shot: the follower at the plinth reaching out to the idol
//   7.4– 9.0  over-the-shoulder close-up of the idol as its ember ignites
//   9.0–12.6  dawn two-shot of the new follower (halo) and the idol, pulling back
//  12.6–17.2  glide back to the god's home framing
//
// The cutscene only drives the camera, the follower's scripted walk/prayer and
// two values the rest of the game reads every frame: `state.tod` and
// `state.awake`. Main listens to onEvent('awaken' | 'mark' | 'arrive' | 'end').
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from './util.js';

export const DUSK_TOD = 18.95;   // last light — twilight purple over the clearing
export const DAWN_TOD = 6.35;    // first light — where the game's first morning starts
export const CUTSCENE_LENGTH = 17.2;
const AWAKEN_T = 8.4;
const MARK_T = 9.15;
const DAWN_START = 8.4, DAWN_END = 12.0;

// the wanderer follows the stepping-stone path up to the front of the plinth
const WAYPOINTS = [
  { x: 1.6, z: 10.5 }, { x: 1.12, z: 9.5 }, { x: 1.02, z: 8.5 }, { x: 0.82, z: 7.5 },
  { x: 0.52, z: 6.4 }, { x: 0.42, z: 5.4 }, { x: 0.27, z: 4.4 }, { x: 0.16, z: 3.45 },
  { x: 0.12, z: 3.05 },
];
const START = { x: 2.0, z: 11.4 };
const WALK_START = 0.35;
const WALK_SPEED = 1.36;

const ease = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };

export function createCutscene({ camera, rig, follower, home }) {
  const state = { active: false, t: 0, tod: DUSK_TOD, awake: 0.14 };
  let onEvent = null;
  const emit = (name, data) => { if (onEvent) onEvent(name, data); };

  // Camera shots (hard cuts between them, eased glides inside each). `follow` shots
  // track the wanderer: their tx/ty/tz are offsets from the follower's feet.
  const SHOTS = [
    { // 1) wide dusk establishing shot of the clearing, the idol and the arriving wanderer
      t0: 0.0, t1: 2.6,
      a: { az: 0.42, el: 0.36, dist: 12.6, tx: 0.5, ty: 1.8, tz: 2.6 },
      b: { az: 0.35, el: 0.29, dist: 11.2, tx: 0.3, ty: 1.85, tz: 2.4 },
    },
    { // 2) close-up tracking shot of the first follower walking up the path
      t0: 2.6, t1: 5.5, cut: true, follow: true,
      a: { az: -2.30, el: 0.12, dist: 3.4, tx: 0.0, ty: 0.92, tz: 0.0 },
      b: { az: -2.62, el: 0.12, dist: 3.0, tx: 0.0, ty: 0.92, tz: 0.0 },
    },
    { // 3) close two-shot: the follower arrives at the plinth and reaches out to the idol
      t0: 5.5, t1: 7.4, cut: true,
      a: { az: -0.74, el: 0.06, dist: 8.2, tx: 0.42, ty: 1.72, tz: 1.05 },
      b: { az: -0.66, el: 0.09, dist: 7.8, tx: 0.38, ty: 1.7, tz: 1.0 },
    },
    { // 4) close-up of the idol's face and ember as it ignites
      t0: 7.4, t1: 9.0, cut: true,
      a: { az: 0.24, el: 0.12, dist: 6.1, tx: 0.0, ty: 3.2, tz: 0.3 },
      b: { az: 0.08, el: 0.09, dist: 5.6, tx: 0.0, ty: 3.25, tz: 0.3 },
    },
    { // 5) dawn two-shot of the new follower (halo) and the idol, pulling back
      t0: 9.0, t1: 12.6, cut: true,
      a: { az: -0.55, el: 0.10, dist: 8.7, tx: 0.1, ty: 2.12, tz: 0.75 },
      b: { az: -0.12, el: 0.24, dist: 11.3, tx: 0.0, ty: 1.95, tz: 1.3 },
    },
    { // 6) glide back to the god's home framing
      t0: 12.6, t1: CUTSCENE_LENGTH,
      a: { az: -0.15, el: 0.26, dist: 10.5, tx: 0.0, ty: 1.7, tz: 1.7 },
      b: { az: home.az, el: home.el, dist: home.dist, tx: 0.0, ty: 2.05, tz: 2.3 },
    },
  ];

  let walkStarted = false, arrived = false, awakened = false, marked = false, ended = false;

  function placeCamera(t) {
    let shot = SHOTS[SHOTS.length - 1];
    for (let i = 0; i < SHOTS.length; i++) {
      if (t >= SHOTS[i].t0 && t < SHOTS[i].t1) { shot = SHOTS[i]; break; }
    }
    const u = ease((t - shot.t0) / (shot.t1 - shot.t0));
    const a = shot.a, b = shot.b;
    const az = lerp(a.az, b.az, u), el = lerp(a.el, b.el, u), dist = lerp(a.dist, b.dist, u);
    let tx, ty, tz;
    if (shot.follow) {
      // tracking shot: target rides on the follower's chest
      const fx = lerp(a.tx, b.tx, u), fy = lerp(a.ty, b.ty, u), fz = lerp(a.tz, b.tz, u);
      tx = follower.pos.x + fx; ty = follower.pos.y + fy; tz = follower.pos.z + fz;
    } else {
      tx = lerp(a.tx, b.tx, u); ty = lerp(a.ty, b.ty, u); tz = lerp(a.tz, b.tz, u);
    }
    const ce = Math.cos(el), se = Math.sin(el);
    camera.position.set(tx + Math.sin(az) * ce * dist, ty + se * dist, tz + Math.cos(az) * ce * dist);
    camera.lookAt(tx, ty, tz);
  }

  function start() {
    state.active = true;
    state.t = 0;
    state.tod = DUSK_TOD;
    state.awake = 0.14;
    walkStarted = arrived = awakened = marked = ended = false;
    follower.group.visible = true;
    follower.place(START.x, START.z, Math.atan2(-START.x, -START.z));
    follower.anim.play('Idle', { fade: 0 });
    placeCamera(0);
  }

  function finish() {
    if (ended) return;
    ended = true;
    state.active = false;
    state.t = CUTSCENE_LENGTH;
    state.tod = DAWN_TOD;
    state.awake = 1;
    // hand the camera back exactly at the god view's home framing
    if (rig && rig.target) {
      rig.recenter(true);
      rig.setView(home.az, home.el, home.dist);
      rig.update(0);
    }
    emit('end');
  }

  function skip() {
    if (!state.active) return;
    // put the follower where they belong and jump to the end of the story
    if (!marked) { marked = true; follower.becomeFollower(); }
    follower.place(0.12, 3.05, Math.atan2(-0.12, -3.05));
    follower.endScript();
    state.t = CUTSCENE_LENGTH;
    state.awake = 1;
    state.tod = DAWN_TOD;
    finish();
  }

  function update(dt) {
    if (!state.active) return;
    state.t = Math.min(CUTSCENE_LENGTH, state.t + dt);
    const t = state.t;

    // ----- follower beats -----
    if (!walkStarted && t >= WALK_START) {
      walkStarted = true;
      follower.walkScript(WAYPOINTS, WALK_SPEED);
    }
    if (walkStarted && !arrived && follower.scriptDone) {
      arrived = true;
      follower.prayScript(); // before the mark this plays "reaches out to the idol"
      emit('arrive');
    }
    if (!awakened && t >= AWAKEN_T) {
      awakened = true;
      emit('awaken');
    }
    if (!marked && t >= MARK_T) {
      marked = true;
      follower.becomeFollower();
      follower.prayScript(); // now looping the raised-hands prayer
      emit('mark');
    }

    // ----- time of day: dusk → (the night passes) → first light -----
    if (t < DAWN_START) {
      state.tod = DUSK_TOD;
    } else if (t < DAWN_END) {
      const u = ease((t - DAWN_START) / (DAWN_END - DAWN_START));
      state.tod = (DUSK_TOD + (DAWN_TOD + 24 - DUSK_TOD) * u) % 24;
    } else {
      state.tod = DAWN_TOD;
    }

    // ----- the idol waking: cold → flare → steady -----
    let a = 0.14;
    if (t >= AWAKEN_T) {
      if (t < AWAKEN_T + 0.5) {
        a = lerp(0.14, 1.62, ease((t - AWAKEN_T) / 0.5));
      } else if (t < AWAKEN_T + 2.4) {
        a = lerp(1.62, 1.0, ease((t - AWAKEN_T - 0.5) / 1.9));
      } else {
        a = 1.0;
      }
    }
    state.awake = a;

    placeCamera(t);

    if (t >= CUTSCENE_LENGTH) finish();
  }

  return {
    state, start, skip, update,
    get active() { return state.active; },
    set onEvent(fn) { onEvent = fn; },
  };
}
