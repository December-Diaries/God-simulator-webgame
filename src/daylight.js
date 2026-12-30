// Time of day → sun & moon positions, sky palette, light rig values and grade.
//
// One day lasts DAY_LENGTH seconds by default (a cosy 8 minutes). The clock
// starts at START_TOD = 16.81, which reproduces the original "golden hour"
// look of the clearing: the sun sits exactly where the old static SUN_DIR was.
//
// Everything is interpolated from a stop table keyed by the sun's elevation
// (h = sunDir.y), so sunrise and sunset mirror each other in colour and the
// lower the sun, the warmer and longer-shadowed the light becomes.
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from './util.js';

export const DAY_LENGTH = 480;
export const START_TOD = 16.81;

const SUNRISE = 5.9, SUNSET = 18.85;
const AZ_RISE = 1.12, AZ_SET = -1.12; // sunrise on the +x side, sunset on the -x side
const SUN_MAX_EL = (63 * Math.PI) / 180;
// The moon keeps a low arc across the sky behind the idol (the -z side the
// clearing always faces), so it hangs over the halo in the evening and slides
// behind the far treeline as the night deepens.
const MOONRISE = 19.3, MOONSET = 5.4;
const MOON_MAX_EL = (13.5 * Math.PI) / 180; // low: it sits in the gap above the halo
const MOON_AZ_RISE = 2.6, MOON_AZ_SET = 3.7;

// stops keyed by sun elevation h (ascending). The 0.50 row is the original slice look.
const RAW = [
  {
    h: -0.90,
    sky: { horizon: '#25305c', mid: '#111a3c', zenith: '#05091d', sunCol: '#000000', cloudLight: '#4a5482', cloudShade: '#131a36' },
    fog: '#1b2546', fogD: 0.0150,
    sun: '#ff9a50', sunI: 0.0,
    moon: '#a9bcff', moonI: 1.28,
    hemiSky: '#3f5198', hemiGround: '#151b2a', hemiI: 0.55,
    fill: '#46589e', fillI: 0.25, bounce: '#1e2a4a', bounceI: 0.09,
    env: 0.13, exp: 1.06, tint: '#4c5880', night: 1.0,
  },
  {
    h: -0.30,
    sky: { horizon: '#2a3663', mid: '#172449', zenith: '#080e26', sunCol: '#000000', cloudLight: '#4c5788', cloudShade: '#151c3a' },
    fog: '#1c2648', fogD: 0.0150,
    sun: '#ff9a50', sunI: 0.0,
    moon: '#a9bcff', moonI: 1.24,
    hemiSky: '#40529a', hemiGround: '#161c2c', hemiI: 0.55,
    fill: '#47599f', fillI: 0.25, bounce: '#1f2b4c', bounceI: 0.09,
    env: 0.13, exp: 1.06, tint: '#4c5882', night: 1.0,
  },
  {
    h: -0.14,
    sky: { horizon: '#6b5a8e', mid: '#333f77', zenith: '#101c47', sunCol: '#7a3a52', cloudLight: '#5a5f92', cloudShade: '#222a52' },
    fog: '#3b4470', fogD: 0.0145,
    sun: '#ff7a45', sunI: 0.0,
    moon: '#a9bcff', moonI: 0.80,
    hemiSky: '#4c5a9c', hemiGround: '#1c2132', hemiI: 0.48,
    fill: '#5566b0', fillI: 0.22, bounce: '#303a60', bounceI: 0.08,
    env: 0.16, exp: 1.04, tint: '#7c82a8', night: 0.85,
  },
  {
    h: -0.05,
    sky: { horizon: '#c76e82', mid: '#6f5b94', zenith: '#1f3266', sunCol: '#ff6435', cloudLight: '#c07a90', cloudShade: '#463f6e' },
    fog: '#8a6d8e', fogD: 0.0145,
    sun: '#ff7a45', sunI: 0.0, moon: '#a9bcff', moonI: 0.30,
    hemiSky: '#7480c0', hemiGround: '#2a2c3c', hemiI: 0.42,
    fill: '#6c79c0', fillI: 0.26, bounce: '#5a5a80', bounceI: 0.10,
    env: 0.22, exp: 1.02, tint: '#a08aa8', night: 0.60,
  },
  {
    h: 0.02,
    sky: { horizon: '#ff8a58', mid: '#b06c8f', zenith: '#31457f', sunCol: '#ff7a3c', cloudLight: '#ffb070', cloudShade: '#6a5480' },
    fog: '#e8916e', fogD: 0.0145,
    sun: '#ff8048', sunI: 1.15, moon: '#a9bcff', moonI: 0.0,
    hemiSky: '#a892cc', hemiGround: '#3c3a34', hemiI: 0.46,
    fill: '#7d88c8', fillI: 0.30, bounce: '#ff8450', bounceI: 0.22,
    env: 0.28, exp: 1.0, tint: '#e0b8a0', night: 0.25,
  },
  {
    h: 0.12,
    sky: { horizon: '#ffae76', mid: '#c99bb8', zenith: '#455f9e', sunCol: '#ff9e5e', cloudLight: '#ffd2a2', cloudShade: '#8a6e96' },
    fog: '#eeae82', fogD: 0.0135,
    sun: '#ff9f5c', sunI: 2.45, moon: '#a9bcff', moonI: 0.0,
    hemiSky: '#b9a9d8', hemiGround: '#4e4a3a', hemiI: 0.58,
    fill: '#8f9bd8', fillI: 0.36, bounce: '#ff9c66', bounceI: 0.36,
    env: 0.36, exp: 1.0, tint: '#ffdcba', night: 0.06,
  },
  {
    h: 0.30,
    sky: { horizon: '#fbc596', mid: '#a7b4de', zenith: '#4c6fb4', sunCol: '#ffd090', cloudLight: '#ffe6c8', cloudShade: '#b9a2b8' },
    fog: '#f0c79e', fogD: 0.0125,
    sun: '#ffc88c', sunI: 3.00, moon: '#a9bcff', moonI: 0.0,
    hemiSky: '#b8cdf4', hemiGround: '#5a6640', hemiI: 0.72,
    fill: '#a3b8e6', fillI: 0.46, bounce: '#ffb880', bounceI: 0.42,
    env: 0.44, exp: 1.0, tint: '#fff0de', night: 0.0,
  },
  {
    h: 0.50,
    sky: { horizon: '#fad5ae', mid: '#a6c8e8', zenith: '#5b8ac8', sunCol: '#ffd8a2', cloudLight: '#fff3e2', cloudShade: '#c9b6c4' },
    fog: '#f0d4ae', fogD: 0.0115,
    sun: '#ffd3a0', sunI: 3.35, moon: '#a9bcff', moonI: 0.0,
    hemiSky: '#bdd7ff', hemiGround: '#5d6b3d', hemiI: 0.82,
    fill: '#a9c2ee', fillI: 0.55, bounce: '#ffc890', bounceI: 0.42,
    env: 0.50, exp: 1.0, tint: '#ffffff', night: 0.0,
  },
  {
    h: 0.70,
    sky: { horizon: '#eedfbe', mid: '#93bde7', zenith: '#477fc4', sunCol: '#ffe4b8', cloudLight: '#fff5e8', cloudShade: '#b9b9cf' },
    fog: '#e3d6bc', fogD: 0.0100,
    sun: '#ffe0b4', sunI: 3.40, moon: '#a9bcff', moonI: 0.0,
    hemiSky: '#bcd6ff', hemiGround: '#5d6e42', hemiI: 0.86,
    fill: '#a3bfee', fillI: 0.50, bounce: '#ffcd98', bounceI: 0.36,
    env: 0.52, exp: 0.965, tint: '#f5f6ea', night: 0.0,
  },
  {
    h: 0.89,
    sky: { horizon: '#e2ebe6', mid: '#82b4e8', zenith: '#3773c2', sunCol: '#fff3dc', cloudLight: '#ffffff', cloudShade: '#b3c2da' },
    fog: '#cbdcd6', fogD: 0.0085,
    sun: '#fff2dc', sunI: 3.40, moon: '#a9bcff', moonI: 0.0,
    hemiSky: '#bfdaff', hemiGround: '#5c7044', hemiI: 0.90,
    fill: '#a3c0ee', fillI: 0.48, bounce: '#ffd0a0', bounceI: 0.32,
    env: 0.52, exp: 0.93, tint: '#edf3e2', night: 0.0,
  },
];

const COL = (hex) => new THREE.Color(hex);
const STOPS = RAW.map((r) => ({
  h: r.h,
  sky: {
    horizon: COL(r.sky.horizon), mid: COL(r.sky.mid), zenith: COL(r.sky.zenith),
    sunCol: COL(r.sky.sunCol), cloudLight: COL(r.sky.cloudLight), cloudShade: COL(r.sky.cloudShade),
  },
  fog: COL(r.fog), fogD: r.fogD,
  sun: COL(r.sun), sunI: r.sunI, moon: COL(r.moon), moonI: r.moonI,
  hemiSky: COL(r.hemiSky), hemiGround: COL(r.hemiGround), hemiI: r.hemiI,
  fill: COL(r.fill), fillI: r.fillI, bounce: COL(r.bounce), bounceI: r.bounceI,
  env: r.env, exp: r.exp, tint: COL(r.tint), night: r.night,
}));

const SKY_KEYS = ['horizon', 'mid', 'zenith', 'sunCol', 'cloudLight', 'cloudShade'];

export function makeDaylightSample() {
  const sky = {};
  for (const k of SKY_KEYS) sky[k] = new THREE.Color();
  return {
    tod: 0, h: 0, label: '',
    sunDir: new THREE.Vector3(), moonDir: new THREE.Vector3(),
    keyDir: new THREE.Vector3(), keyColor: new THREE.Color(), keyIntensity: 0, keyIsMoon: false,
    moonVis: 0, moonUp: 0,
    sky,
    fogColor: new THREE.Color(), fogDensity: 0,
    sunColor: new THREE.Color(), sunIntensity: 0,
    moonColor: new THREE.Color(), moonIntensity: 0,
    hemiSky: new THREE.Color(), hemiGround: new THREE.Color(), hemiIntensity: 0,
    fillColor: new THREE.Color(), fillIntensity: 0,
    bounceColor: new THREE.Color(), bounceIntensity: 0,
    envIntensity: 0, exposure: 1,
    foliage: new THREE.Color(), night: 0, stars: 0,
  };
}

/** Approximate time-of-day word for the HUD subtitle. */
export function dayLabel(tod) {
  if (tod < 4.6) return 'deep night';
  if (tod < 6.6) return 'first light';
  if (tod < 10.5) return 'morning';
  if (tod < 14.2) return 'high sun';
  if (tod < 16.0) return 'afternoon';
  if (tod < 18.5) return 'golden hour';
  if (tod < 19.4) return 'sunset';
  if (tod < 20.8) return 'dusk';
  return 'moonlit';
}

/** Fill `out` with the complete lighting state for time of day `tod` (hours 0..24). */
export function sampleDaylight(tod, out = makeDaylightSample()) {
  tod = ((tod % 24) + 24) % 24;
  const d = (tod - SUNRISE) / (SUNSET - SUNRISE);
  const el = SUN_MAX_EL * Math.sin(Math.PI * d);
  const az = lerp(AZ_RISE, AZ_SET, d);
  out.sunDir.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));

  // moon: up from MOONRISE to MOONSET (wrapping past midnight), down by day
  const span = 24 - MOONRISE + MOONSET;
  const nt = (((tod - MOONRISE) % 24) + 24) % 24; // hours since moonrise
  const up = nt <= span;
  const mp = up ? nt / span : 1;
  if (up) {
    const mel = MOON_MAX_EL * Math.sin(Math.PI * mp);
    const maz = lerp(MOON_AZ_RISE, MOON_AZ_SET, mp);
    out.moonDir.set(Math.sin(maz) * Math.cos(mel), Math.sin(mel), Math.cos(maz) * Math.cos(mel));
  } else {
    const maz = MOON_AZ_SET;
    const mel = -0.25;
    out.moonDir.set(Math.sin(maz) * Math.cos(mel), Math.sin(mel), Math.cos(maz) * Math.cos(mel));
  }

  const h = out.sunDir.y;
  out.tod = tod;
  out.h = h;
  out.label = dayLabel(tod);

  // ---- interpolate the stop table ----
  let i = 0;
  while (i < STOPS.length - 2 && h > STOPS[i + 1].h) i++;
  const a = STOPS[i], b = STOPS[i + 1];
  const t = smoothstep(a.h, b.h, clamp(h, a.h, b.h));
  for (const k of SKY_KEYS) out.sky[k].copy(a.sky[k]).lerp(b.sky[k], t);
  out.fogColor.copy(a.fog).lerp(b.fog, t);
  out.fogDensity = lerp(a.fogD, b.fogD, t);
  out.sunColor.copy(a.sun).lerp(b.sun, t);
  out.sunIntensity = lerp(a.sunI, b.sunI, t);
  out.moonColor.copy(a.moon).lerp(b.moon, t);
  out.moonIntensity = lerp(a.moonI, b.moonI, t);
  out.hemiSky.copy(a.hemiSky).lerp(b.hemiSky, t);
  out.hemiGround.copy(a.hemiGround).lerp(b.hemiGround, t);
  out.hemiIntensity = lerp(a.hemiI, b.hemiI, t);
  out.fillColor.copy(a.fill).lerp(b.fill, t);
  out.fillIntensity = lerp(a.fillI, b.fillI, t);
  out.bounceColor.copy(a.bounce).lerp(b.bounce, t);
  out.bounceIntensity = lerp(a.bounceI, b.bounceI, t);
  out.envIntensity = lerp(a.env, b.env, t);
  out.exposure = lerp(a.exp, b.exp, t);
  out.foliage.copy(a.tint).lerp(b.tint, t);
  out.night = lerp(a.night, b.night, t);

  out.moonUp = smoothstep(0.0, 0.2, out.moonDir.y);
  out.stars = clamp((out.night - 0.32) / 0.58, 0, 1);
  out.moonVis = out.moonUp * smoothstep(0.2, 0.55, out.night);

  // ---- key light: sun while it shines, moon once the sun is down ----
  const moonI = out.moonIntensity * out.moonVis;
  if (out.sunIntensity >= moonI) {
    out.keyIsMoon = false;
    out.keyColor.copy(out.sunColor);
    out.keyIntensity = out.sunIntensity;
    out.keyDir.copy(out.sunDir);
  } else {
    out.keyIsMoon = true;
    out.keyColor.copy(out.moonColor);
    out.keyIntensity = moonI;
    out.keyDir.copy(out.moonDir);
  }
  return out;
}
