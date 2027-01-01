// Faith & Faith Points — the economy of belief.
//
// Faith measures how strong belief in the god is. It is the sum over every
// follower of a base (12) plus their devotion (up to 48 more), so it rises and
// falls with how many followers there are and how devoted each one is.
// Crossing a tier threshold for the first time permanently unlocks new
// abilities — Faith itself may fall below the threshold later, the ability
// stays unlocked.
//
// Faith Points are the spendable currency. They are produced steadily at a
// rate that grows with Faith, and casting a power spends Faith Points only —
// never Faith itself.
import { clamp } from './util.js';

export const FOLLOWERS_BASE = 12;
export const FOLLOWERS_DEVOTION = 48;

// Each follower can contribute up to 60 Faith (12 + 48 × devotion), so a whole
// village of six believers carries Faith past 300. Tiers I–IV unlock the powers;
// V onward are milestones of a growing faith.
// `planned` lists unlocks that are designed but not built yet — shown on the
// Faith progression panel so the whole road ahead is visible (they do not
// unlock anything in the simulation yet).
export const TIERS = [
  { n: 1, roman: 'I', name: 'First Light', at: 8, unlocks: ['timber', 'cattle'], line: 'Fell Timber · Send Goats' },
  { n: 2, roman: 'II', name: 'Kindled Flame', at: 22, unlocks: ['rain'], line: 'Rain' },
  { n: 3, roman: 'III', name: 'Answered Prayer', at: 38, unlocks: ['sunbeam', 'chicken'], line: 'Sunbeam · Chickens' },
  { n: 4, roman: 'IV', name: 'Storm-Caller', at: 55, unlocks: ['storm'], line: 'Storm' },
  { n: 5, roman: 'V', name: 'Small God', at: 85, unlocks: ['cow'], line: 'Cows — the valley takes notice' },
  {
    n: 6, roman: 'VI', name: 'Kindled Village', at: 125, unlocks: ['wild'], line: 'Wild Animals — Wolves & Bears',
  },
  {
    n: 7, roman: 'VII', name: 'Wondrous', at: 175, unlocks: [], line: 'Pilgrims speak of you beyond the wood',
    planned: [
      { label: 'Spell — Love Potion', detail: 'Cast on a living thing to kindle affection', group: 'spell' },
      { label: 'Spell — Berserker', detail: 'Cast on a living thing to whip it into a fury', group: 'spell' },
    ],
  },
  {
    n: 8, roman: 'VIII', name: 'Blessed Vale', at: 235, unlocks: [], line: 'Every hearth tells your story',
    planned: [{ label: 'Extinct Creatures', detail: 'Spawning T. rex · Triceratops · Stegosaurus — a very high tier', group: 'extinct' }],
  },
  {
    n: 9, roman: 'IX', name: 'Living Legend', at: 300, unlocks: [], line: 'The vale itself is your temple',
    planned: [{ label: 'Spell — Zombie', detail: 'Cast on a living thing to turn it undead', group: 'spell' }],
  },
];

// ---- the village: conversion, preaching and the stages of belief ----
export const PREACH_MIN_DEVOTION = 0.5; // a follower needs this much devotion to preach
export const CONVERT_DEVOTION = 0.7;    // a villager this devoted becomes a follower
export const SERMON_RADIUS = 6.5;       // metres a sermon carries
export const PREACH_TALK_FOR = 5.2;     // seconds a one-to-one preaching conversation lasts
export const PREACH_MEMORY = 900;       // seconds (~2 game days) a listener remembers being preached to
export const PREACH_IGNORE_AFTER = 2;   // this many sermons inside PREACH_MEMORY and they brush past
export const STANCES = [
  { key: 'fanatic', at: 0.0, word: 'fanatic', line: 'thinks your follower is a fanatic' },
  { key: 'curious', at: 0.2, word: 'curious', line: 'cannot stop wondering about you' },
  { key: 'drawn', at: 0.45, word: 'drawn', line: 'feels your pull on their heart' },
  { key: 'follower', at: CONVERT_DEVOTION, word: 'follower', line: 'believes, and wears your halo' },
];
/** The stage of belief for a villager's devotion (0..1). */
export function stanceFor(devotion) {
  let s = STANCES[0];
  for (const st of STANCES) if (devotion >= st.at) s = st;
  return s;
}

export const ABILITIES = {
  timber: { key: 'timber', name: 'Spawn Resources', verb: 'timber falling', cost: 12, cooldown: 14 },
  cattle: { key: 'cattle', name: 'Spawn Animals', verb: 'animals', cost: 12, cooldown: 12 },
  rain: { key: 'rain', name: 'Rain', verb: 'raining', cost: 14, cooldown: 48 },
  sunbeam: { key: 'sunbeam', name: 'Sunbeam', verb: 'sunbeam', cost: 11, cooldown: 38 },
  storm: { key: 'storm', name: 'Storm', verb: 'storm', cost: 24, cooldown: 75 },
  wild: { key: 'wild', name: 'Wild Animals', verb: 'wild animals', cost: 18, cooldown: 18 },
};
// The four HUD tabs (and hotkeys 1–4): Spawn Resources, Spawn Animals, Weather, Wild Animals.
// Weather is one button whose selected sky is one of WEATHER_ORDER; Wild Animals is one
// button whose selected beast is one of the wild species (see wild.js, unlocked at Tier VI).
export const ABILITY_ORDER = ['timber', 'cattle', 'weather', 'wild'];
export const WEATHER_ORDER = ['rain', 'sunbeam', 'storm'];
// every castable ability key, in cooldown/status order
export const ABILITY_KEYS = ['timber', 'cattle', 'rain', 'sunbeam', 'storm', 'wild'];

// Animals the god can drop into the valley. Goats come with Tier I, chickens
// with Tier III, cows with Tier V. `shed` is the shelter their owner must
// raise (chickens live in a coop; goats and cows in a shed).
export const ANIMALS = {
  goat: { key: 'goat', name: 'Goat', plural: 'Goats', cost: 14, cooldown: 14, produces: 'milk', shed: 'shed', unlock: 'cattle' },
  dog: { key: 'dog', name: 'Dog', plural: 'Dogs', cost: 12, cooldown: 10, produces: 'pet', shed: 'shed', unlock: 'cattle', pet: true },
  cat: { key: 'cat', name: 'Cat', plural: 'Cats', cost: 10, cooldown: 8, produces: 'pet', shed: 'shed', unlock: 'cattle', pet: true },
  duck: { key: 'duck', name: 'Duck', plural: 'Ducks', cost: 8, cooldown: 8, produces: 'pet', shed: 'coop', unlock: 'cattle', pet: true },
  chicken: { key: 'chicken', name: 'Chicken', plural: 'Chickens', cost: 10, cooldown: 10, produces: 'eggs', shed: 'coop', unlock: 'chicken' },
  cow: { key: 'cow', name: 'Cow', plural: 'Cows', cost: 20, cooldown: 24, produces: 'milk', shed: 'shed', unlock: 'cow' },
};
export const ANIMAL_ORDER = ['goat', 'dog', 'cat', 'duck', 'chicken', 'cow'];

// Capacity is no longer a hard 60: every Faith tier ever reached raises it by 20, so
// as the game goes on and more things get costlier there is room to put points by.
export const MAX_POINTS = 60;            // base capacity (before any tier is reached)
export const MAX_POINTS_PER_TIER = 20;   // +20 capacity for every tier reached (max 240)
export const START_POINTS = 40;
// Faith Points are meant to be scarce — each one should be earned and spent with care.
// (History: 0.25 + 0.11×F → 0.06 + 0.008×F → now 0.035 + 0.0025×F, and the cost of
// resources / animals was raised to match.)
export const POINT_BASE_RATE = 0.035;     // faith points per second before any Faith
export const POINT_RATE_PER_FAITH = 0.0025; // extra points per second per point of Faith

/** Faith produced by a list of followers ({ devotion: 0..1 }). */
export function faithFromFollowers(followers) {
  let f = 0;
  for (const c of followers) f += FOLLOWERS_BASE + FOLLOWERS_DEVOTION * clamp(c.devotion || 0, 0, 1);
  return f;
}

export function tierForFaith(f) {
  let tier = null;
  for (const t of TIERS) if (f >= t.at) tier = t;
  return tier;
}

export function createFaith({ points = START_POINTS } = {}) {
  const state = {
    faith: 0,
    peak: 0,
    tier: 0,              // highest tier number ever reached
    unlocked: [],         // ability keys, permanent
    points: clamp(points, 0, MAX_POINTS),
    maxPoints: MAX_POINTS,     // grows with Faith tiers (see update)
    rate: POINT_BASE_RATE,
    nextAt: TIERS[0].at,
    pending: [],          // freshly crossed tiers waiting to be announced
    lastSpend: 0,
    pulse: 0,             // small 0..1 pulse for UI when points arrive
  };

  let followers = [];

  /**
   * Recompute Faith from the current followers, open any newly reached tier
   * (permanently), and produce Faith Points at the current rate. Returns the
   * list of tiers unlocked on this call.
   */
  function update(list, dt) {
    if (list) followers = list;
    const f = faithFromFollowers(followers);
    state.faith = f;
    if (f > state.peak) state.peak = f;

    const newly = [];
    for (const t of TIERS) {
      if (state.tier < t.n && f >= t.at) {
        state.tier = t.n;
        for (const k of t.unlocks) if (!state.unlocked.includes(k)) state.unlocked.push(k);
        if (!state.pending.includes(t)) state.pending.push(t);
        newly.push(t);
      }
    }
    // capacity grows with every tier reached (tier is permanent), never shrinks
    state.maxPoints = MAX_POINTS + MAX_POINTS_PER_TIER * state.tier;
    const next = TIERS[state.tier] || null; // first tier never reached
    state.nextAt = next ? next.at : null;
    // Faith Points flow faster as Faith grows, but only linearly up to Faith 60
    // (one devoted follower) and logarithmically beyond, so a whole village of
    // believers never turns the powers into a free-for-all.
    const fEff = f <= 60 ? f : 60 + 18 * Math.log2(f / 60);
    state.rate = POINT_BASE_RATE + POINT_RATE_PER_FAITH * fEff;

    if (dt > 0 && state.points < state.maxPoints) {
      state.points = Math.min(state.maxPoints, state.points + state.rate * dt);
    } else if (state.points > state.maxPoints) {
      state.points = state.maxPoints;
    }
    state.pulse = Math.max(0, state.pulse - dt * 2.2);
    state.lastSpend = Math.max(0, state.lastSpend - dt);
    return newly;
  }

  function isUnlocked(key) {
    return state.unlocked.includes(key);
  }

  function canAfford(key) {
    const a = ABILITIES[key];
    return !!a && state.points >= a.cost;
  }

  function canCast(key) {
    return isUnlocked(key) && canAfford(key);
  }

  /** Spend Faith Points on an ability. Never touches Faith itself. */
  function spend(key) {
    const a = ABILITIES[key];
    if (!a) return { ok: false, reason: 'unknown' };
    if (!isUnlocked(key)) return { ok: false, reason: 'locked' };
    if (state.points < a.cost) return { ok: false, reason: 'points' };
    state.points -= a.cost;
    state.lastSpend = 0.9;
    return { ok: true };
  }

  /** Restore a saved faith record (peak, permanent tiers/unlocks, spendable points). */
  function restore(saved) {
    if (!saved) return;
    state.peak = Math.max(0, Number(saved.peak) || 0);
    state.tier = clamp(Math.floor(Number(saved.tier) || 0), 0, TIERS.length);
    state.unlocked = Array.isArray(saved.unlocked) ? saved.unlocked.filter((k) => ABILITIES[k]) : [];
    // defensive: anything a reached tier unlocks stays unlocked forever
    for (const t of TIERS) if (t.n <= state.tier) for (const k of t.unlocks) if (!state.unlocked.includes(k)) state.unlocked.push(k);
    state.maxPoints = MAX_POINTS + MAX_POINTS_PER_TIER * state.tier;
    state.points = clamp(Number(saved.points) || 0, 0, state.maxPoints);
    state.pending.length = 0;
    state.lastSpend = 0;
    state.pulse = 0;
  }

  /** Drain the list of tiers crossed since the last call (for UI banners). */
  function takePending() {
    if (!state.pending.length) return [];
    const out = state.pending.slice();
    state.pending.length = 0;
    return out;
  }

  return {
    state, update, restore, isUnlocked, canAfford, canCast, spend, takePending,
    get faith() { return state.faith; },
    get points() { return state.points; },
    setPoints(v) { state.points = clamp(v, 0, state.maxPoints); },
    get maxPoints() { return state.maxPoints; },
  };
}
