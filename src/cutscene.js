// Opening cutscene: at dusk a lone wanderer follows the old path through the
// forest and finds the sleeping idol. They reach out — the ember wakes, the
// night rolls back into first light, and the wanderer becomes the god's first
// follower (the halo mark appears above their head).
//
// The cutscene only drives the camera, the follower's scripted walk/prayer and
// two values the rest of the game reads every frame: `state.tod` and
// `state.awake`. Main listens to onEvent('awaken' | 'mark' | 'arrive' | 'end').
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from './util.js';

export const DUSK_TOD = 18.95;   // last light — twilight purple over the clearing
export const DAWN_TOD = 6.35;    // first light — where the game's first morning starts
export const CUTSCENE_LENGTH = 15.6;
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

  // Camera stays inside the clearing (the wide shots hug the tree line).
  const keys = [
    { t: 0.0, az: 0.42, el: 0.36, dist: 12.6, tx: 0.5, ty: 1.8, tz: 2.6 },
    { t: 6.2, az: 0.32, el: 0.17, dist: 10.8, tx: 0.1, ty: 2.15, tz: 1.5 },
    { t: AWAKEN_T, az: 0.16, el: 0.11, dist: 8.6, tx: 0.06, ty: 2.15, tz: 1.5 },
    { t: DAWN_END, az: 0.05, el: 0.11, dist: 8.4, tx: 0.0, ty: 2.2, tz: 1.2 },
    { t: CUTSCENE_LENGTH, az: home.az, el: home.el, dist: home.dist, tx: 0.0, ty: 2.05, tz: 2.3 },
  ];

  let walkStarted = false, arrived = false, awakened = false, marked = false, ended = false;

  function placeCamera(t) {
    let i = 0;
    while (i < keys.length - 2 && t > keys[i + 1].t) i++;
    const a = keys[i], b = keys[i + 1];
    const u = ease((t - a.t) / (b.t - a.t));
    const az = lerp(a.az, b.az, u), el = lerp(a.el, b.el, u), dist = lerp(a.dist, b.dist, u);
    const tx = lerp(a.tx, b.tx, u), ty = lerp(a.ty, b.ty, u), tz = lerp(a.tz, b.tz, u);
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
      rig.target.set(0, 2.05, 2.3);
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
