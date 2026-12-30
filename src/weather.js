// Faith & weather: prayers feed the player's store of faith; faith is spent on
// weather miracles. Weather is three eased channels that the world, post and
// audio layers read every frame:
//   rain  — gentle summer rain (0..1)
//   storm — thunderstorm on top of the rain (0..1)
//   beam  — a warm sunbeam breaking through (0..1)
// plus a short lightning `flash` envelope and its direction while a storm rolls.
import * as THREE from 'three';
import { clamp, damp } from './util.js';

export const MAX_FAITH = 100;
export const START_FAITH = 20;
export const FAITH_PER_PRAYER = 0.85; // faith per praying villager per second

export const MIRACLES = {
  rain: { key: 'rain', name: 'Rain', verb: 'raining', cost: 20, duration: 55, blurb: 'a soft rain over the meadow' },
  sunbeam: { key: 'sunbeam', name: 'Sunbeam', verb: 'sunbeam', cost: 18, duration: 35, blurb: 'golden light breaks through' },
  storm: { key: 'storm', name: 'Storm', verb: 'storm', cost: 40, duration: 45, blurb: 'thunder rolls across the sky' },
};
export const MIRACLE_ORDER = ['rain', 'sunbeam', 'storm'];

const TARGETS = {
  weather: { rain: 1, storm: 0, beam: 0 },
  clear: { rain: 0, storm: 0, beam: 0 },
  rain: { rain: 1, storm: 0, beam: 0 },
  storm: { rain: 1, storm: 1, beam: 0 },
  sunbeam: { rain: 0, storm: 0, beam: 1 },
};

export function createFaithWeather({ faith = START_FAITH } = {}) {
  const state = {
    faith: clamp(faith, 0, MAX_FAITH),
    max: MAX_FAITH,
    weather: 'clear',       // 'clear' | 'rain' | 'storm' | 'sunbeam'
    timeLeft: 0,
    rain: 0, storm: 0, beam: 0,  // eased channels
    flash: 0,                    // lightning envelope 0..1
    flashDir: new THREE.Vector3(0.3, 0.8, 0.5).normalize(),
    nextBolt: 2.4,
    flashDelay: 0,
    totalGained: 0, totalSpent: 0,
    lastGain: 0,
  };

  let onLightning = null;
  let onCast = null;
  let onDeny = null;

  /** Prayers feed faith. Returns how much was gained this step. */
  function addPrayers(count, dt) {
    state.lastGain = 0;
    if (!(count > 0) || !(dt > 0)) return 0;
    const room = state.max - state.faith;
    if (room <= 0) return 0;
    const gain = Math.min(room, count * FAITH_PER_PRAYER * dt);
    state.faith += gain;
    state.totalGained += gain;
    state.lastGain = gain;
    return gain;
  }

  function canCast(type) {
    const m = MIRACLES[type];
    return !!m && state.faith >= m.cost;
  }

  /** Spend faith to summon a weather miracle. Returns true when it took. */
  function cast(type) {
    const m = MIRACLES[type];
    if (!m) return false;
    if (state.faith < m.cost) {
      if (onDeny) onDeny(type, m);
      return false;
    }
    state.faith -= m.cost;
    state.totalSpent += m.cost;
    state.weather = type;
    state.timeLeft = m.duration;
    if (type === 'storm') state.nextBolt = 1.6 + Math.random() * 1.8;
    if (onCast) onCast(type, m);
    return true;
  }

  /** Debug / ?weather= flag: jump straight to a weather at full strength. */
  function setWeatherInstant(type, hold = true) {
    const m = MIRACLES[type];
    state.weather = m ? type : 'clear';
    state.timeLeft = m ? (hold ? m.duration : 0) : 0;
    const t = TARGETS[state.weather];
    state.rain = t.rain; state.storm = t.storm; state.beam = t.beam;
    state.nextBolt = 1.4 + Math.random() * 1.6;
  }

  function update(dt) {
    if (state.weather !== 'clear') {
      state.timeLeft -= dt;
      if (state.timeLeft <= 0) {
        state.timeLeft = 0;
        state.weather = 'clear';
      }
    }
    const t = TARGETS[state.weather] || TARGETS.clear;
    // rain eases in softly and clears a little slower; storm builds fast
    state.rain = damp(state.rain, t.rain, t.rain > state.rain ? 1.0 : 0.55, dt);
    state.storm = damp(state.storm, t.storm, t.storm > state.storm ? 1.25 : 0.6, dt);
    state.beam = damp(state.beam, t.beam, t.beam > state.beam ? 1.8 : 1.1, dt);
    if (state.rain < 0.002) state.rain = 0;
    if (state.storm < 0.002) state.storm = 0;
    if (state.beam < 0.002) state.beam = 0;

    // ---- lightning ----
    state.flash *= Math.exp(-dt * 9.5);
    if (state.flash < 0.004) state.flash = 0;
    if (state.flashDelay > 0) {
      state.flashDelay -= dt;
      if (state.flashDelay <= 0) { state.flash = Math.max(state.flash, 0.72); state.flashDelay = 0; }
    }
    if (state.storm > 0.55) {
      state.nextBolt -= dt;
      if (state.nextBolt <= 0) {
        state.nextBolt = 3.2 + Math.random() * 5.0;
        state.flash = 1;
        state.flashDelay = 0.09 + Math.random() * 0.06;
        const az = Math.random() * Math.PI * 2;
        const el = 0.45 + Math.random() * 0.55; // radians above the horizon
        state.flashDir.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
        if (onLightning) onLightning(state.flashDir, 0.25 + Math.random() * 0.5, 0.8 + Math.random() * 0.35);
      }
    } else {
      state.nextBolt = Math.min(state.nextBolt, 1.4);
    }
  }

  return {
    state,
    update, addPrayers, canCast, cast, setWeatherInstant,
    get faith() { return state.faith; },
    set faith(v) { state.faith = clamp(v, 0, MAX_FAITH); },
    set onLightning(fn) { onLightning = fn; },
    set onCast(fn) { onCast = fn; },
    set onDeny(fn) { onDeny = fn; },
  };
}
