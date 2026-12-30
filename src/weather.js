// Weather miracles: rain, sunbeam and storm as three eased channels that the
// world, post and audio layers read every frame:
//   rain  — gentle summer rain (0..1)
//   storm — thunderstorm on top of the rain (0..1)
//   beam  — a warm sunbeam breaking through (0..1)
// plus a short lightning `flash` envelope and its direction while a storm rolls.
// Paying for a miracle is the business of faith.js / main.js; this module only
// keeps the sky's state and its timers.
import * as THREE from 'three';
import { damp } from './util.js';

export const WEATHER = {
  rain: { key: 'rain', name: 'Rain', verb: 'raining', duration: 55 },
  sunbeam: { key: 'sunbeam', name: 'Sunbeam', verb: 'sunbeam', duration: 35 },
  storm: { key: 'storm', name: 'Storm', verb: 'storm', duration: 45 },
};
export const WEATHER_ORDER = ['rain', 'sunbeam', 'storm'];

const TARGETS = {
  clear: { rain: 0, storm: 0, beam: 0 },
  rain: { rain: 1, storm: 0, beam: 0 },
  storm: { rain: 1, storm: 1, beam: 0 },
  sunbeam: { rain: 0, storm: 0, beam: 1 },
};

export function createWeather() {
  const state = {
    weather: 'clear',       // 'clear' | 'rain' | 'storm' | 'sunbeam'
    timeLeft: 0,
    rain: 0, storm: 0, beam: 0,  // eased channels
    flash: 0,                    // lightning envelope 0..1
    flashDir: new THREE.Vector3(0.3, 0.8, 0.5).normalize(),
    nextBolt: 2.4,
    flashDelay: 0,
  };

  let onLightning = null;

  /** Start (or switch to) a weather. Payment happens in main.js. */
  function cast(type) {
    const m = WEATHER[type];
    if (!m) return false;
    state.weather = type;
    state.timeLeft = m.duration;
    if (type === 'storm') state.nextBolt = 1.6 + Math.random() * 1.8;
    return true;
  }

  function clear() {
    state.weather = 'clear';
    state.timeLeft = 0;
  }

  /** Debug / ?weather= flag: jump straight to a weather at full strength. */
  function setWeatherInstant(type, hold = true) {
    const m = WEATHER[type];
    state.weather = m ? type : 'clear';
    state.timeLeft = m ? (hold ? m.duration : 0) : 0;
    const t = TARGETS[state.weather];
    state.rain = t.rain; state.storm = t.storm; state.beam = t.beam;
    state.nextBolt = 1.4 + Math.random() * 1.6;
  }

  /** Restore a saved weather record: the same sky, fading in quickly. */
  function restore(saved) {
    const type = saved && WEATHER[saved.weather] ? saved.weather : 'clear';
    const left = type === 'clear' ? 0 : Math.max(0, Math.min(WEATHER[type].duration, Number(saved.timeLeft) || 0));
    state.weather = left > 0 ? type : 'clear';
    state.timeLeft = left;
    const t = TARGETS[state.weather] || TARGETS.clear;
    state.rain = t.rain; state.storm = t.storm; state.beam = t.beam;
    state.flash = 0; state.flashDelay = 0; state.nextBolt = 2.4;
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
        const el = 0.45 + Math.random() * 0.55;
        state.flashDir.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
        if (onLightning) onLightning(state.flashDir, 0.25 + Math.random() * 0.5, 0.8 + Math.random() * 0.35);
      }
    } else {
      state.nextBolt = Math.min(state.nextBolt, 1.4);
    }
  }

  return {
    state,
    update, cast, clear, setWeatherInstant, restore,
    set onLightning(fn) { onLightning = fn; },
  };
}
