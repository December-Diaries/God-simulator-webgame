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

export const TIERS = [
  { n: 1, roman: 'I', name: 'First Light', at: 8, unlocks: ['timber', 'cattle'], line: 'Fell Timber · Send Cattle' },
  { n: 2, roman: 'II', name: 'Kindled Flame', at: 22, unlocks: ['rain'], line: 'Rain' },
  { n: 3, roman: 'III', name: 'Answered Prayer', at: 38, unlocks: ['sunbeam'], line: 'Sunbeam' },
  { n: 4, roman: 'IV', name: 'Storm-Caller', at: 55, unlocks: ['storm'], line: 'Storm' },
  { n: 5, roman: 'V', name: 'Small God', at: 85, unlocks: [], line: 'More followers must believe' },
];

export const ABILITIES = {
  timber: { key: 'timber', name: 'Fell Timber', verb: 'timber falling', cost: 5 },
  cattle: { key: 'cattle', name: 'Send Cattle', verb: 'cattle', cost: 7 },
  rain: { key: 'rain', name: 'Rain', verb: 'raining', cost: 14 },
  sunbeam: { key: 'sunbeam', name: 'Sunbeam', verb: 'sunbeam', cost: 11 },
  storm: { key: 'storm', name: 'Storm', verb: 'storm', cost: 24 },
};
export const ABILITY_ORDER = ['timber', 'cattle', 'rain', 'sunbeam', 'storm'];

export const MAX_POINTS = 60;
export const START_POINTS = 4;
export const POINT_BASE_RATE = 0.25;      // faith points per second before any Faith
export const POINT_RATE_PER_FAITH = 0.11; // extra points per second per point of Faith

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
    maxPoints: MAX_POINTS,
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
    const next = TIERS[state.tier] || null; // first tier never reached
    state.nextAt = next ? next.at : null;
    state.rate = POINT_BASE_RATE + POINT_RATE_PER_FAITH * f;

    if (dt > 0 && state.points < state.maxPoints) {
      state.points = Math.min(state.maxPoints, state.points + state.rate * dt);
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

  /** Drain the list of tiers crossed since the last call (for UI banners). */
  function takePending() {
    if (!state.pending.length) return [];
    const out = state.pending.slice();
    state.pending.length = 0;
    return out;
  }

  return {
    state, update, isUnlocked, canAfford, canCast, spend, takePending,
    get faith() { return state.faith; },
    get points() { return state.points; },
    setPoints(v) { state.points = clamp(v, 0, state.maxPoints); },
  };
}
