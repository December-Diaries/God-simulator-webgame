// Desires & Trust — the human side of belief.
//
// A villager no longer warms up by simply standing near miracles: they start as
// a sceptic with a little trust (0–100) and one personal desire at a time.
// Fulfilling a desire is the main way to earn their trust, and the harder the
// wish, the more trust it is worth. At 100 trust they are ready to believe and
// become a follower.
//
// Desire kinds
//   pet   — wants a specific pet (dog / cat / duck). Some are happy to settle
//           for a different pet for a much smaller thank-you.
//   meal  — craves a specific home-cooked dish (milk pudding or egg pie), made
//           from the valley's own milk / eggs.
//   steal — an unkind wish: lift coins from the village shop's till. The god
//           helps by drawing the shopkeeper away and nudging the would-be thief.
//   weather — a passing wish for weather: rain, a storm, a sunbeam, or (after
//           dark, when they are usually tucked inside a hut) sunlight at night.
//           These are temporary — they fade after a minute or so — and asking
//           the sky for exactly what they wish earns a bigger thank-you than
//           any ordinary wish. Granting it right away can make them believe.
//   item  — reserved for the future item system (not generated yet).
//
// Followers continue to have wholesome whims (pet / meal) which deepen their
// devotion and return a few Faith Points.

export const INSIGHT_COST = 8;       // Faith Points to read a stranger's heart (permanent)
export const ROD_COST = 5;           // Faith Points to give a fisher a fishing rod (item wish)
export const PREACH_COST = 4;        // Faith Points to nudge a follower to go and preach
export const NUDGE_STEAL_COST = 6;   // Faith Points to nudge a would-be thief toward the till
export const TRUST_MAX = 100;
export const TRUST_CONVERT = 100;    // at this trust a villager starts believing

export const PET_SPECIES = ['dog', 'cat', 'duck'];
export const PET_LABEL = { dog: 'dog', cat: 'cat', duck: 'duck' };
export const DISHES = ['milk pudding', 'egg pie'];
export const DISH_FROM_PRODUCE = { milk: 'milk pudding', egg: 'egg pie' };
export const DISH_INGREDIENT = { 'milk pudding': 'milk', 'egg pie': 'eggs' };

// Temporary weather wishes. `want` is what the sky must do:
//   rain / storm / sunbeam — an ordinary weather wish (any time of day)
//   sunbeamNight           — sunlight after dark (the rare, richest wish)
// `ttl` is in game seconds (sim.time): the wish fades if the sky is not changed in time.
export const WEATHER_WISHES = {
  rain: {
    key: 'rain', icon: 'rain', title: 'Longing for rain',
    detail: 'Wishes for a gentle rain — cast Rain before the wish fades.',
    reward: [36, 45], ttl: [60, 85], cast: 'rain',
  },
  storm: {
    key: 'storm', icon: 'storm', title: 'Longing for a storm',
    detail: 'Wishes for a thunderstorm — cast Storm before the wish fades.',
    reward: [44, 54], ttl: [50, 70], cast: 'storm',
  },
  sunbeam: {
    key: 'sunbeam', icon: 'sunbeam', title: 'Longing for sunlight',
    detail: 'Wishes for a sunbeam to break through — cast Sunbeam before the wish fades.',
    reward: [38, 47], ttl: [55, 80], cast: 'sunbeam',
  },
  sunbeamNight: {
    key: 'sunbeamNight', icon: 'sunbeam', title: 'Longing for sunlight at night',
    detail: 'Wishes for sunlight in the dark of night — cast Sunbeam after dark, before the wish fades. A rare and radiant wish.',
    reward: [74, 88], ttl: [45, 65], cast: 'sunbeam', night: true,
  },
};
export const WEATHER_WISH_KEYS = Object.keys(WEATHER_WISHES);

/** Does casting the weather ability `key` (rain / storm / sunbeam) grant this wish? */
export function weatherWishMatches(desire, key, isNight = false) {
  if (!desire || desire.type !== 'weather') return false;
  const w = WEATHER_WISHES[desire.want];
  if (!w || w.cast !== key) return false;
  if (w.night && !isNight) return false;
  return true;
}

const pick = (arr, rand) => arr[Math.floor(rand() * arr.length) % arr.length];

/** Trust awarded when a villager settles for an acceptable substitute pet. */
export function subReward(desire) {
  return Math.max(4, Math.round((desire.reward || 20) * 0.32));
}

/**
 * Roll a new desire.
 *   opts.allowSteal — non-followers may get an unkind wish (steal from the shop)
 *   opts.ownedPets  — pet kinds the villager already keeps (not offered again)
 *   opts.rand       — RNG (defaults to Math.random)
 *   opts.allowWeather / unlocked / night / currentWeather — temporary weather wishes:
 *     only offered for abilities the god has unlocked, skipped when that weather is
 *     already in the sky, and "sunlight at night" only after dark.
 */
export function rollDesire({ allowSteal = true, malice = 0.35, offences = 0, ownedPets = [], allowEggPie = false, rand = Math.random, allowItem = false,
  allowWeather = false, unlocked = [], night = false, currentWeather = 'clear' } = {}) {
  const pickDish = () => {
    // egg pie needs chickens (Tier III) so it only rolls once chickens are unlocked, and is worth a little more
    if (allowEggPie && rand() < 0.42) return 'egg pie';
    return 'milk pudding';
  };
  const mealDesire = () => {
    const dish = pickDish();
    const base = dish === 'egg pie' ? 26 : 22;
    return { type: 'meal', dish, reward: base + Math.floor(rand() * 6) };
  };
  // ---- temporary weather wish ----
  const weatherOpts = [];
  if (allowWeather && Array.isArray(unlocked)) {
    if (unlocked.includes('rain') && currentWeather !== 'rain' && currentWeather !== 'storm') weatherOpts.push(['rain', 1.0]);
    if (unlocked.includes('storm') && currentWeather !== 'storm') weatherOpts.push(['storm', 0.8]);
    if (unlocked.includes('sunbeam') && currentWeather !== 'sunbeam') {
      if (night) weatherOpts.push(['sunbeamNight', 1.5]);
      else weatherOpts.push(['sunbeam', 1.0]);
    }
  }
  if (weatherOpts.length && rand() < 0.30) {
    let total = 0;
    for (const [, w] of weatherOpts) total += w;
    let t = rand() * total;
    let kind = weatherOpts[weatherOpts.length - 1][0];
    for (const [k, w] of weatherOpts) { t -= w; if (t <= 0) { kind = k; break; } }
    const w = WEATHER_WISHES[kind];
    const reward = w.reward[0] + Math.floor(rand() * (w.reward[1] - w.reward[0] + 1));
    const ttl = w.ttl[0] + Math.floor(rand() * (w.ttl[1] - w.ttl[0]));
    return { type: 'weather', want: kind, night: !!w.night, reward, ttl, ttlMax: ttl };
  }

  const r = rand();
  // Unkind wishes are rare: many villagers never roll one (malice 0), the rest only now
  // and then. Repeat offenders fall back into old habits more easily, but the god's
  // nudge is what usually tips a would-be thief into actually going through with it.
  const m = Math.max(0, Math.min(1, Number(malice) || 0));
  const stealCut = allowSteal ? Math.min(0.62, 0.28 * m + 0.10 * Math.max(0, offences || 0)) : 0;
  const mealCut = stealCut + 0.34;

  // ---- unkind wish: lift coins from the shop till ----
  if (r < stealCut) {
    return {
      type: 'steal',
      from: 'shop',
      coins: 8 + Math.floor(rand() * 7),          // 8..14 coins
      reward: 34 + Math.floor(rand() * 10),       // 34..43 trust
    };
  }

  // ---- a dish they are craving ----
  if (r < mealCut) return mealDesire();

  // ---- a pet ----
  const available = PET_SPECIES.filter((k) => !ownedPets.includes(k));
  if (!available.length) return mealDesire(); // already keeps every pet; fall back to a dish
  const want = pick(available, rand);
  // most are open to settling for a different pet (for much less trust)
  let accepts = [];
  if (rand() < 0.62) {
    const others = PET_SPECIES.filter((k) => k !== want && !ownedPets.includes(k));
    if (others.length) {
      // shuffle and take one or two
      for (let i = others.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [others[i], others[j]] = [others[j], others[i]]; }
      accepts = others.slice(0, rand() < 0.5 ? 1 : Math.min(2, others.length));
    }
  }
  return {
    type: 'pet',
    want,
    accepts,
    reward: 28 + Math.floor(rand() * 10),         // 28..37 trust
  };
}

/** Human-readable card for a desire: { type, title, detail, reward, sub, craving } */
export function describeDesire(d) {
  if (!d) return null;
  if (d.type === 'pet') {
    const settle = d.accepts && d.accepts.length ? `Would settle for a ${d.accepts.join(' or ')} — for a smaller thanks.` : 'Nothing else will do.';
    return {
      type: 'pet', icon: PET_LABEL[d.want] || d.want,
      title: `A ${d.want} of their own`,
      detail: `Wants a ${d.want} as a pet. ${settle}`,
      reward: d.reward, sub: d.accepts && d.accepts.length ? subReward(d) : 0,
      craving: d.want,
    };
  }
  if (d.type === 'meal') {
    return {
      type: 'meal', icon: d.dish,
      title: `A dish of ${d.dish}`,
      detail: `Craving ${d.dish} — made from fresh ${DISH_INGREDIENT[d.dish] || 'produce'} (their own cooking, or a neighbour's shared meal).`,
      reward: d.reward, sub: 0,
      craving: d.dish,
    };
  }
  if (d.type === 'steal') {
    return {
      type: 'steal', icon: 'coins',
      title: `${d.coins} coin${d.coins === 1 ? '' : 's'} from the shop till`,
      detail: `An unkind wish: take ${d.coins} coin${d.coins === 1 ? '' : 's'} from the shop till. Nudge this villager to slip in when no shopkeeper is watching — or carry the shopkeeper away first. If the thief is caught, the coins stay in the till, and the town remembers who did it.`,
      reward: d.reward, sub: 0,
      craving: d.coins,
    };
  }
  if (d.type === 'weather') {
    const w = WEATHER_WISHES[d.want] || WEATHER_WISHES.rain;
    return {
      type: 'weather', icon: w.icon, title: w.title, detail: w.detail,
      reward: d.reward || w.reward[0], sub: 0, craving: d.want, timed: true,
      ttl: d.ttl, ttlMax: d.ttlMax, want: d.want,
    };
  }
  if (d.type === 'item') {
    if (d.want === 'rod') {
      return {
        type: 'item', icon: 'rod', title: 'A fishing rod of their own',
        detail: 'Longs to fish the river again — give them a fishing rod and they will take up their post on the bank. (Fishing catches are still to come.)',
        reward: d.reward || 30, sub: 0, craving: 'rod', item: 'fishing rod',
      };
    }
    return { type: 'item', icon: 'item', title: 'A rare item', detail: 'Wants a special item (items are coming soon).', reward: d.reward || 24, sub: 0 };
  }
  return { type: d.type || 'unknown', icon: '?', title: 'An unknown wish', detail: '', reward: d.reward || 0, sub: 0 };
}

/** One short line for lists / tooltips. */
export function desireLine(d) {
  const info = describeDesire(d);
  if (!info) return '';
  const sub = info.sub ? ` · substitute +${info.sub}` : '';
  return `${info.title} — Trust +${info.reward}${sub}`;
}

/** Follower trait earned from the desires they fulfilled ("what kind of follower you get"). */
export function traitForCounts(path) {
  path = path || {};
  const pet = path.pet || 0, meal = path.meal || 0, steal = path.steal || 0;
  if (steal > 0 && steal >= pet && steal >= meal) return 'shadow';
  if (pet > meal) return 'beast-friend';
  if (meal > 0) return 'feast-friend';
  return 'kind';
}

export const TRAITS = {
  'kind':         { key: 'kind', label: 'Kind Soul', line: 'believes because you were simply good to them' },
  'beast-friend': { key: 'beast-friend', label: 'Beast-friend', line: 'came to believe through a pet they adore' },
  'feast-friend': { key: 'feast-friend', label: 'Feast-friend', line: 'their heart was won over a warm meal' },
  'shadow':       { key: 'shadow', label: 'Shadow-touched', line: 'you helped them do something they should not have' },
};
export function traitLabel(key) { return key && TRAITS[key] ? TRAITS[key].label : ''; }
