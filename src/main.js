// Small Gods — the clearing.
// A cozy, painterly diorama god-sim. A lone wanderer finds a sleeping stone
// idol in the forest; the idol wakes, the wanderer becomes the god's first
// follower (marked with a golden halo), and the god helps them survive —
// felling timber for a shelter, sending cattle for food, and shaping the sky —
// while their devotion feeds Faith and Faith yields Faith Points to spend.
import * as THREE from 'three';
import { loadStoneMaps } from './stone.js';
import { createWorld } from './world.js';
import { loadIdol } from './idol.js';
import { loadFollower, PRAY_SPOT } from './follower.js';
import { loadAvatar } from './avatar.js';
import { createHomestead } from './homestead.js';
import { createVillage, SHOP, VILLAGE } from './village.js';
import { loadVillagers } from './npc.js';
import { loadCattle } from './cattle.js';
import { createFaith, TIERS, ABILITIES, ABILITY_ORDER, ABILITY_KEYS, WEATHER_ORDER, ANIMALS, ANIMAL_ORDER, START_POINTS, FOLLOWERS_BASE, FOLLOWERS_DEVOTION, PREACH_MIN_DEVOTION } from './faith.js';
import { loadWilds, WILDS, WILD_ORDER } from './wild.js';
import { createWeather, WEATHER } from './weather.js';
import { createCutscene, DAWN_TOD, DUSK_TOD } from './cutscene.js';
import { createGrave, graveHitboxes } from './graves.js';
import { ITEMS, ITEM_KEYS, FOOD_ITEMS } from './economy.js';
import { createGrab } from './grab.js';
import { readStore, saveSlot, deleteSlot, renameSlot, setActiveSlot, cleanName, storageAvailable, SLOT_COUNT } from './save.js';
import { Soundscape } from './audio.js';
import { INSIGHT_COST, ROD_COST, PREACH_COST, NUDGE_STEAL_COST, traitLabel, describeDesire } from './desires.js';
import { createCameraRig } from './cameraRig.js';
import { createPost } from './post.js';
import { DAY_LENGTH, makeDaylightSample, sampleDaylight } from './daylight.js';
import { clamp, lerp } from './util.js';

const params = new URLSearchParams(location.search);
const SHOT = params.has('shot');
const NO_HUD = params.has('nohud');
// The opening story plays on a first visit (normal load). `?skipintro=1` jumps
// straight into play; `?cutscene=1` (also in shot mode) forces the story.
const WANT_CUTSCENE = params.has('cutscene') ? true : (!SHOT && !params.has('skipintro'));

const stage = document.getElementById('stage');
const veil = document.getElementById('veil');
const veilStatus = document.getElementById('veil-status');
const slotsEl = document.getElementById('slots');
const slotsNote = document.getElementById('slots-note');
const saveChipEl = document.getElementById('save-chip');
const saveChipTextEl = document.getElementById('save-chip-text');
const saveChipNameEl = document.getElementById('save-chip-name');
const pauseToggleEl = document.getElementById('pause-toggle');
const pauseScreenEl = document.getElementById('pause-screen');
const pauseKeeperEl = document.getElementById('pause-keeper');
const pauseResumeEl = document.getElementById('pause-resume');
const pauseSaveEl = document.getElementById('pause-save');
const pauseMenuEl = document.getElementById('pause-menu');
const pauseTitleEl = document.getElementById('pause-title');
const pauseActionsEl = document.getElementById('pause-actions');
const pauseNoteEl = document.getElementById('pause-note');
const veilProgress = document.getElementById('veil-progress');
const hud = document.getElementById('hud');
const soundBtn = document.getElementById('sound');
const hintEl = document.querySelector('.hint');
const hintText = document.getElementById('hint-text');
const modeBtn = document.getElementById('mode');
const modeLabel = document.getElementById('mode-label');
const flashEl = document.getElementById('flash');
const cutskipEl = document.getElementById('cutskip');
const prayerNote = document.getElementById('prayer-note');
const prayerText = document.getElementById('prayer-text');
const todLabel = document.getElementById('tod-label');
const powersEl = document.getElementById('powers');
const faithCardEl = document.getElementById('faith-tier');
const faithNumEl = document.getElementById('faith-num');
const faithNextEl = document.getElementById('faith-next');
const faithFillEl = document.getElementById('faith-fill');
const faithBarEl = document.getElementById('faith-bar');
const pointsNumEl = document.getElementById('points-num');
const pointsRateEl = document.getElementById('points-rate');
const pointsFillEl = document.getElementById('points-fill');
const pointsBarEl = document.getElementById('points-bar');
const followerNameEl = document.getElementById('follower-name');
const followerPrevEl = document.getElementById('follower-prev');
const followerNextEl = document.getElementById('follower-next');
const followerLocateEl = document.getElementById('follower-locate');
const inspLocateEl = document.getElementById('insp-locate');
const followerActEl = document.getElementById('follower-act');
const devFillEl = document.getElementById('dev-fill');
const devNumEl = document.getElementById('dev-num');
const devLabelEl = document.getElementById('dev-label');
const followerDevRowEl = document.getElementById('follower-dev-row');
const followerWishEl = document.getElementById('follower-wish');
const cardTabFollowersEl = document.getElementById('card-tab-followers');
const cardTabFavouritesEl = document.getElementById('card-tab-favourites');
const favCountEl = document.getElementById('fav-count');
const weatherStateEl = document.getElementById('weather-state');
const guidanceEl = document.getElementById('guidance');
const noticeListEl = document.getElementById('notice-list');
const cdStatusEl = document.getElementById('cd-status');
const fatalEl = document.getElementById('fatal');
const inspectorEl = document.getElementById('inspector');
const inspClose = document.getElementById('inspector-close');
const inspNameEl = document.getElementById('insp-name');
const inspRoleEl = document.getElementById('insp-role');
const inspMoodEl = document.getElementById('insp-mood');
const inspMoodLineEl = document.getElementById('insp-mood-line');
const inspPctEl = document.getElementById('insp-pct');
const inspFillEl = document.getElementById('insp-fill');
const inspBarLabelEl = document.getElementById('insp-bar-label');
const inspFaithNoteEl = document.getElementById('insp-faith-note');
const inspDesiresEl = document.getElementById('insp-desires');
const inspDesireNoteEl = document.getElementById('insp-desires-note');
const inspRevealBtn = document.getElementById('insp-reveal');
const inspPreachBtn = document.getElementById('insp-preach');
const inspPreachLabelEl = document.getElementById('insp-preach-label');
const inspPreachNoteEl = document.getElementById('insp-preach-note');
const inspGiveRodBtn = document.getElementById('insp-give-rod');
const inspGiveRodNoteEl = document.getElementById('insp-give-rod-note');
const inspPurseBlockEl = document.getElementById('insp-purse-block');
const inspPurseEl = document.getElementById('insp-purse');
const inspGoodsEl = document.getElementById('insp-goods');
const inspHaloEl = document.getElementById('insp-halo');
const inspFavEl = document.getElementById('insp-fav');
const inspMoodBlockEl = document.getElementById('insp-mood-block');
const inspBarBlockEl = document.getElementById('insp-bar-block');
const inspDesiresBlockEl = document.getElementById('insp-desires-block');
const inspMoodLabelEl = document.getElementById('insp-mood-label');
const inspDesiresLabelEl = document.getElementById('insp-desires-label');
const inspPurseLabelEl = document.getElementById('insp-purse-label');
const preachHintEl = document.getElementById('preach-hint');
const placeHintEl = document.getElementById('place-hint');
const animalMenuEl = document.getElementById('animal-menu');
const animalPickBtn = document.getElementById('animal-pick');
const cattleCostEl = document.getElementById('cattle-cost');
const weatherMenuEl = document.getElementById('weather-menu');
const weatherPickBtn = document.getElementById('weather-pick');
const weatherCostEl = document.getElementById('weather-cost');
const wildMenuEl = document.getElementById('wild-menu');
const wildPickBtn = document.getElementById('wild-pick');
const wildCostEl = document.getElementById('wild-cost');
const avatarHpEl = document.getElementById('avatar-hp');
const avatarHpFillEl = document.getElementById('avatar-hp-fill');
const avatarHpNumEl = document.getElementById('avatar-hp-num');
const eventsPanelEl = document.getElementById('events-panel');
const eventsListEl = document.getElementById('events-list');
const eventsCountEl = document.getElementById('events-count');
const eventsMoreEl = document.getElementById('events-more');
const eventsToggleEl = document.getElementById('events-toggle');
const eventsModalEl = document.getElementById('events-modal');
const eventsModalListEl = document.getElementById('events-modal-list');
const eventsModalSubEl = document.getElementById('events-modal-sub');
const eventsModalCloseEl = document.getElementById('events-modal-close');
const eventsModalClose2El = document.getElementById('events-modal-close2');
const eventsModalBackdropEl = document.getElementById('events-modal-backdrop');
const shopModalEl = document.getElementById('shop-modal');
const shopBackdropEl = document.getElementById('shop-backdrop');
const shopKeeperEl = document.getElementById('shop-keeper');
const shopPurseEl = document.getElementById('shop-purse');
const shopBuyListEl = document.getElementById('shop-buy-list');
const shopSellListEl = document.getElementById('shop-sell-list');
const shopCloseBtn = document.getElementById('shop-close-btn');
const shopCloseBtn2 = document.getElementById('shop-close-btn2');

const faithBoxEl = document.getElementById('faith-card');
const faithPanelEl = document.getElementById('faith-panel');
const faithCloseEl = document.getElementById('faith-close');
const fpTitleEl = document.getElementById('fp-title');
const fpSubEl = document.getElementById('fp-sub');
const fpListEl = document.getElementById('fp-list');
const fpFootEl = document.getElementById('fp-foot');

// clock: `?tod=` starting hour (0..24), `?day=` seconds per full day (0 freezes time)
const DAY_LEN = params.has('day') ? Math.max(0, Number(params.get('day'))) : DAY_LENGTH;
const GAME_START_TOD = params.has('tod') ? Number(params.get('tod')) : DAWN_TOD;
const BASE_EXPOSURE = Number(params.get('exp') ?? 1.0);

function fatal(msg) {
  fatalEl.hidden = false;
  fatalEl.textContent = msg;
  veil.classList.add('hidden');
}

async function boot() {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: 'high-performance',
      stencil: false,
      alpha: false,
    });
  } catch (err) {
    fatal('This meadow needs WebGL 2 to grow. Please try a recent desktop browser.');
    return;
  }
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = BASE_EXPOSURE;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  stage.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.1, 800);
  camera.userData.pixelRatio = pixelRatio;

  const setStatus = (s) => { if (veilStatus) veilStatus.textContent = s; };

  // ---------------- load & build ----------------
  setStatus('waking the stone');
  const stoneMaps = await loadStoneMaps('./textures/stone', renderer);

  setStatus('growing the meadow');
  const world = createWorld(scene, renderer, stoneMaps);

  setStatus('carving the watcher');
  const idol = await loadIdol(world.mats.idolStoneMat);
  scene.add(idol.group);

  setStatus('settling the clearing');
  const homestead = createHomestead({
    world, scene,
    onLogLand: (log) => { assignLogOwner(log); },
  });

  // ---------------- axes & trees: felling a tree drops logs for the chopper ----------------
  /** A free spot beside a tree for the woodcutter to swing from. */
  function forestStandPoint(tree, fromX, fromZ) {
    const base = Math.atan2(fromZ - tree.z, fromX - tree.x);
    const standR = tree.r * 1.15 + 0.92;
    return { x: tree.x + Math.cos(base) * standR, z: tree.z + Math.sin(base) * standR };
  }
  /** Nearest living, unreserved tree with room to stand and swing (null if none). */
  function forestFindChop(x, z, maxR = 55, selfId = null) {
    const list = world.trees || [];
    const cands = [];
    for (const t of list) {
      if (!t.alive || t.hp <= 0) continue;
      if (t.reservedBy && t.reservedBy !== selfId) continue;
      const d = Math.hypot(t.x - x, t.z - z);
      if (d > maxR || d < 0.8) continue;
      cands.push({ t, d });
    }
    cands.sort((a, b) => a.d - b.d);
    for (const { t } of cands.slice(0, 48)) {
      const base = Math.atan2(z - t.z, x - t.x);
      const standR = t.r * 1.15 + 0.92;
      for (let k = 0; k < 10; k++) {
        const a = base + (k === 0 ? 0 : (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.5);
        const sx = t.x + Math.cos(a) * standR, sz = t.z + Math.sin(a) * standR;
        const rr = Math.hypot(sx, sz);
        if (rr > 71 || rr < 3.8) continue;
        if (world.river && world.river.isNear(sx, sz, 0.55)) continue;
        let ok = true;
        for (const o of (world.walkObstacles || world.obstacles)) {
          if (o === t._obstacle || o.tree) continue; // other trunks are checked just below
          if (Math.hypot(sx - o.x, sz - o.z) < o.r + 0.35) { ok = false; break; }
        }
        if (ok) {
          for (const t2 of list) {
            if (t2 === t || !t2.alive) continue;
            if (Math.hypot(sx - t2.x, sz - t2.z) < t2.r * 1.15 + 0.42) { ok = false; break; }
          }
        }
        if (ok) return { tree: t, x: sx, z: sz };
      }
    }
    return null;
  }
  /** One axe hit: blink the tree; when it falls, drop 2-3 logs that belong to the chopper. */
  function forestHitTree(tree, dmg = 1, npc = null, opts = null) {
    const res = world.hitTree(tree, dmg);
    if (!res.hit) return res;
    if (res.cut) {
      // every felled tree yields 3 logs (the woodcutter's daily sale batch)
      const dropped = homestead.spawnLogs(3, [{ x: tree.x, z: tree.z, r: tree.r + 0.55 }], { x: tree.x, z: tree.z });
      const sellBatch = !!(opts && opts.sell);
      const sellDay = opts && Number.isFinite(Number(opts.day)) ? Number(opts.day) : -1;
      for (const l of dropped) {
        if (npc) { l.ownerId = npc.id; l.ownerName = npc.name; }
        l.sellBatch = sellBatch;
        l.sellDay = sellBatch ? sellDay : -1;
      }
      res.logs = dropped.length;
      res.sellBatch = sellBatch;
      try { window.dispatchEvent(new CustomEvent('tree-felled', { detail: { tree, npc, logs: dropped.length, sellBatch } })); } catch (err) { /* ignore */ }
    }
    return res;
  }
  const forest = {
    nearestChop: (x, z, maxR, selfId) => forestFindChop(x, z, maxR, selfId),
    standPoint: forestStandPoint,
    alive: (tree) => !!(tree && tree.alive),
    hitTree: forestHitTree,
  };

  setStatus('raising the village');
  const village = createVillage({ world, scene });

  setStatus('finding the wanderer');
  const follower = await loadFollower({
    world, scene, idolField: idol.collision,
    asFollower: !WANT_CUTSCENE, start: PRAY_SPOT,
  });
  follower.group.visible = !WANT_CUTSCENE;
  // Sound is the background music only; follower events just notify the village
  // small feedback for preaching conversations (shared by Mira and the village followers)
  function onPreachEvent(name, data) {
    if (!data) return;
    if (name === 'preachIgnored') {
      const pr = data.preacher, li = data.listener;
      if (!pr) return;
      const msg = !li ? `${pr.name} finds nobody to listen`
        : (data.reason === 'tired' || data.reason === 'repeat')
          ? `${li.name} has heard enough lately and walks past ${pr.name}`
          : data.reason === 'busy' || data.reason === 'gone' ? `${li.name} is too busy to listen`
          : `${li.name} brushes off ${pr.name} and walks on`;
      flashPreach(msg, false);
    } else if (name === 'listenDone') {
      const pr = data.preacher;
      if (data.npc && pr) flashPreach(`${data.npc.name} stops to listen to ${pr.name} — trust deepens`, false);
    }
  }
  follower.onEvent = (name, data) => {
    if (name === 'prayStart') {
      npcs.witnessPrayer(follower.pos.x, follower.pos.z, 9, follower);
    } else if (name === 'preachIgnored' || name === 'listenDone') {
      onPreachEvent(name, data);
    } else if (name === 'built') {
      // Mira's shelter is home to her pets too — and anyone standing in the new hut steps clear
      pushCreaturesOutOfCircle(homestead.site.x, homestead.site.z, 0.82 + 0.24);
      cattle.refreshShelter('first', 'shed', { x: homestead.door.x, z: homestead.door.z, roam: 2.2 });
      cattle.refreshShelter('first', 'coop', { x: homestead.door.x, z: homestead.door.z, roam: 2.2 });
    }
  };

  // (All sound effects were removed — only the background music plays.)
  const cattle = await loadCattle({
    world, scene,
    stayOutOf: [{ x: homestead.site.x, z: homestead.site.z, r: 1.6 }],
    // pets follow their owner (Mira or a villager) and may wander over to meet others;
    // late-bound because the villagers are loaded just after the herd
    ownerOf: (id) => (id === 'first' ? follower : (npcs.npcs.find((n) => n.id === id) || null)),
    peopleOf: () => [follower, ...npcs.npcs],
    onLeave: (g, info) => onPetLeft(info),
    firepit: VILLAGE.firepit, // pets without a home gather around the campfire at night
  });

  // wild animals (unlocked at Faith Tier VI): wolves & bears that hunt villagers, cattle & pets
  setStatus('loosing the wilds');
  const wilds = await loadWilds({ world, scene, idolField: idol.collision });

  /** A pet whose owner never built it a home has just slipped away into the wilds. */
  function onPetLeft(info) {
    if (selected && selected.isAnimal && !cattle.goats.includes(selected) && !wilds.wilds.includes(selected)) deselect();
    flashPreach(`${info.name} has wandered off into the wilds — no one built them a home in time`, true);
    updatePowersHud();
  }

  /** Make sure every animal of an owner whose shed/coop is already standing knows it has a home. */
  function syncAnimalShelters() {
    if (village && village.sheds) {
      for (const id of Object.keys(village.sheds)) {
        for (const kind of ['shed', 'coop']) {
          const sh = village.sheds[id] && village.sheds[id][kind];
          if (sh && sh.built && sh.front) cattle.refreshShelter(id, kind, { x: sh.front.x, z: sh.front.z, roam: 1.6 });
        }
      }
    }
    if (homestead && homestead.built) {
      cattle.refreshShelter('first', 'shed', { x: homestead.door.x, z: homestead.door.z, roam: 2.2 });
      cattle.refreshShelter('first', 'coop', { x: homestead.door.x, z: homestead.door.z, roam: 2.2 });
    }
  }

  setStatus('waking the neighbours');
  const npcs = await loadVillagers({ world, scene, idolField: idol.collision, village });

  // the village talks back: only real milestones reach the notice board; smaller
  // moments flash in the little pill above the bottom bar
  npcs.onEvent = (name, data) => {
    if (name === 'banned') {
      const nm = data.npc ? data.npc.name : 'Someone';
      queueToast('Banished from the village', `${nm} is driven out beyond the green`, 'Repeated offences and a ruined name — the townsfolk will not have them back.');
      flashPreach(`${nm} has been banished from the village`, true);
      logEvent('crime', `${nm} was banished from the village`);
      updateGuidance();
    } else if (name === 'convert') {
      const tr = traitLabel(data.trait);
      queueToast('A new follower', `${data.name} joins the faith`, `${data.role}${tr ? ` · ${tr}` : ''} · the halo finds them · Faith grows`);
      logEvent('faith', `${data.name} joined the faith`);
      updateGuidance();
    } else if (name === 'readyConvert') {
      queueToast('A heart is opening', `${data.npc.name} is ready to believe`, 'They will come to the idol soon and take the halo.');
    } else if (name === 'desireDone') {
      flashPreach(`${data.npc.name} ${data.text}${data.faithBonus ? ` (+${data.faithBonus} Faith Points)` : ''}`, false);
      if (data.faithBonus) { faith.state.points = Math.min(faith.state.maxPoints, faith.state.points + data.faithBonus); updatePowersHud(); }
    } else if (name === 'desireExpired') {
      // passing wishes fade quietly; only a heart you have already read tells you about it
      if (data.npc && data.npc.revealed) flashPreach(`${data.npc.name}'s passing wish fades like a cloud — too late`, false);
    } else if (name === 'theft') {
      const c = data.coins === 1 ? 'coin' : 'coins';
      if (data.looted) {
        flashPreach(`${data.npc.name} empties the abandoned shop — ${data.coins} ${c} gone`, true);
        logEvent('crime', `${data.npc.name} emptied the abandoned shop and took ${data.coins} ${c}`);
      } else {
        flashPreach(data.auto
          ? `${data.npc.name} sneaks ${data.coins} ${c} out of the till while no one is looking`
          : `${data.npc.name} pockets ${data.coins} ${c} from the shop till`, false);
        logEvent('crime', `${data.npc.name} stole ${data.coins} ${c} from the shop till`);
      }
    } else if (name === 'theftFail') {
      const msg = data.reason === 'caught'
        ? `${data.npc.name} is caught red-handed by ${data.catcher || 'the shopkeeper'} — the coins stay in the till`
        : data.reason === 'watched' ? `${data.npc.name} backs away — a shopkeeper is watching the till`
        : data.reason === 'changed' ? `${data.npc.name} thinks better of it`
        : `${data.npc.name} finds the till empty`;
      flashPreach(msg, true);
      if (data.reason === 'caught') logEvent('crime', `${data.npc.name} was caught stealing by ${data.catcher || 'a shopkeeper'}`);
    } else if (name === 'died') {
      logEvent('death', `${data.name || 'A villager'} was slain`);
    } else if (name === 'shopkeeperCover') {
      const deadN = data.dead && data.dead.name ? data.dead.name : 'A shopkeeper';
      const liveN = data.npc && data.npc.name ? data.npc.name : 'The survivor';
      logEvent('shop', `${liveN} now keeps the shop from open to close`);
      flashPreach(`${deadN} is gone — ${liveN} will keep the shop from open to close`, true);
    } else if (name === 'shopAbandoned') {
      logEvent('shop', 'The shop stands abandoned — no keeper is left');
      flashPreach('The shop stands abandoned — no keeper is left to tend it', true);
    } else if (name === 'wentHungry') {
      const nm = data && data.npc ? data.npc.name : 'A villager';
      logEvent('village', `${nm} went hungry — no food they could afford at the stall`);
      flashPreach(`${nm} went hungry today — the stall had no food they could afford`, true);
    } else if (name === 'woodcutterHappy') {
      const nm = data.npc ? data.npc.name : 'The woodcutter';
      const secs = (Math.max(0, Number(data.seconds) || 0)).toFixed(1);
      if (data.devotion > 0) {
        flashPreach(`${nm} sold all 3 logs in ${secs} s — beaming with pride! Devotion rises`, false);
        logEvent('faith', `${nm} sold all 3 logs in ${secs} s — devotion grows (+15%)`);
      } else {
        flashPreach(`${nm} sold all 3 logs in ${secs} s — the woodcutter is delighted!`, false);
        logEvent('village', `${nm} sold all 3 logs in ${secs} s — the woodcutter is delighted`);
      }
    } else if (name === 'shopLooter') {
      const nm = data.npc ? data.npc.name : 'Someone';
      if (data.reason === 'thief') logEvent('crime', `${nm}, who has robbed the shop before, slips toward the abandoned stall`);
      else logEvent('crime', `${nm} eyes the abandoned shop, nursing a thieving wish`);
    } else if (name === 'fishFirst') {
      flashPreach(`${data.npc.name} casts a line into the river — the fish are biting`, false);
    } else if (name === 'fishShared') {
      flashPreach(`${data.name} shares a fresh fish with ${data.otherName}`, false);
      logEvent('village', `${data.name} shared a fresh fish with ${data.otherName}`);
    } else if (name === 'preachIgnored' || name === 'listenDone') {
      onPreachEvent(name, data);
    } else if (name === 'sermon') {
      npcs.hearSermon(data.preacher, data.x, data.z, undefined, data.pulse || 0);
    } else if (name === 'pray') {
      npcs.witnessPrayer(data.npc.pos.x, data.npc.pos.z, 7.5, data.npc);
    } else if (name === 'shed') {
      // a new shed / coop is now solid: shove anyone standing inside it out of the way
      const sh = data && data.npc ? (village.sheds[data.npc.id] && village.sheds[data.npc.id][data.kind]) : null;
      if (sh) pushCreaturesOutOfCircle(sh.x, sh.z, (sh.r || 1.0) + 0.3);
    } else if (name === 'houseStep') {
      if (data.plot) {
        follower.blockNavCircle(data.plot.x, data.plot.z, 2.55);
        pushCreaturesOutOfCircle(data.plot.x, data.plot.z, (data.plot.r || 2.15) + 0.12);
      }
    } else if (name === 'houseBuilt') {
      if (data && data.hut) pushCreaturesOutOfCircle(data.hut.x, data.hut.z, 2.15 + 0.12);
    } else if (name === 'tenant') {
      queueToast('A newcomer arrives', `${data.npc.name}, a ${data.npc.role}, rents ${data.landlord ? data.landlord.name + "'s" : 'a'} new cottage`, 'A new home in the village — rent is paid each morning.');
      logEvent('village', `${data.npc.name}, a ${data.npc.role}, rented a new cottage`);
    } else if (name === 'settler') {
      flashPreach(`${data.npc.name} the ${data.npc.role} moves into the vacant cottage and starts anew`, false);
      logEvent('village', `${data.npc.name} the ${data.npc.role} moved into the vacant cottage`);
    }
  };

  // ---------------- camera, post, audio ----------------
  // A slightly higher, forward-looking god view: the front meadow (where the
  // follower, the herd and the shelter site live) sits comfortably in frame.
  // lets the god's hand (grab.js) claim a pointerdown before the camera starts orbiting
  const pointerHub = { claim: null };
  const rig = createCameraRig(camera, stage, {
    claimPointer: (e) => !!(pointerHub.claim && pointerHub.claim(e)),
    az: Number(params.get('az') ?? 0.34),
    el: Number(params.get('el') ?? 0.32),
    dist: Number(params.get('dist') ?? 16.2),
    target: [Number(params.get('tx') ?? 0), Number(params.get('ty') ?? 2.05), Number(params.get('tz') ?? 2.3)],
    autoDrift: !SHOT,
    groundAt: (x, z) => world.groundHeight(x, z),
    // the god's camera passes freely through the trees and canopies (no collisions)
    panRadius: 78,
    camMaxRadius: 104,
  });
  rig.update(0.016);

  const post = createPost(renderer, scene, camera, {
    bloomStrength: 0.17,
    samples: SHOT ? 2 : 4,
  });
  if (params.has('nopost')) post.enabled = false;

  const sound = new Soundscape();
  let muted = false;

  // the player's golden pilgrim (the god's own avatar body). In god view they stay in the
  // valley where they were left, petrified into a grey stone statue — never despawned.
  const avatar = await loadAvatar({ world, scene, camera, dom: stage, idolField: idol.collision, others: () => [
    ...(follower.blocker && follower.blocker.graveDone ? [] : [follower]),
    ...npcs.blockers.filter((b) => !b.graveDone), ...cattle.blockerList, ...wilds.blockerList,
  ] });
  follower.setBlockers([avatar.blocker, ...npcs.blockers]);
  avatar.restoreVitals({ hp: avatar.maxHp, downed: false, wielding: false, stone: true });

  // ---- the pilgrim's sword, hit points, defeat & summoning (restored after a defeat) ----
  const AVATAR_SUMMON_COST = 30;   // Faith Points to summon the pilgrim at once
  const AVATAR_FREE_AFTER = 480;   // one full game day (480 s) before the summon is free
  const AVATAR_FALLBACK = { x: 2.25, z: 8.7 };
  let avatarFreeAt = 0;            // sim.time when the free summon becomes available
  // Each mode remembers its own camera: stepping into the pilgrim saves the god view (focus,
  // azimuth, elevation, distance) and leaving them saves the follow-camera framing. Switching
  // back restores each camera exactly, so god ↔ pilgrim cycles never drift.
  let godCamSaved = null;
  let avatarCamSaved = null;
  function saveGodCam() {
    const st = rig.state;
    godCamSaved = { fx: st.fx, fz: st.fz, az: st.az, el: st.el, dist: st.dist };
  }
  function restoreGodCam() {
    const c = godCamSaved;
    if (!c) return;
    const st = rig.state;
    st.fx = st.tx = c.fx; st.fz = st.tz = c.fz;
    st.az = st.tAz = c.az; st.el = st.tEl = c.el; st.dist = st.tDist = c.dist;
    st.follow = null; st.idle = 0; st.followBreak = false;
    rig.update(0);
  }
  const avatarHudCache = { pct: -1, modeLabel: '', modeTitle: '', hpShown: null };
  const fmtClock = (sec) => {
    const t = Math.max(0, Math.ceil(sec));
    return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
  };
  function avatarCanSummonNow() {
    return sim.time >= avatarFreeAt || faith.state.points >= AVATAR_SUMMON_COST;
  }
  /**
   * Summon the fallen pilgrim back at the god camera's own coordinates (spends Faith Points
   * after a defeat, or free once a day has passed). Living pilgrims are never respawned —
   * they simply wake from stone where they stand.
   */
  function spawnAvatar() {
    if (sim.cutsceneActive || mode === 'avatar') return false;
    if (!avatar.downed && avatar.group.visible) {
      // alive: wake the pilgrim from stone where they stand — no respawn, no cost
      setMode('avatar');
      updatePowersHud();
      return true;
    }
    if (avatar.downed) {
      const free = sim.time >= avatarFreeAt;
      if (!free && faith.state.points < AVATAR_SUMMON_COST) {
        flashPreach(`The pilgrim can be summoned for ${AVATAR_SUMMON_COST} Faith Points — or returns free in ${fmtClock(avatarFreeAt - sim.time)} (you have ${Math.floor(faith.state.points)})`, true);
        return false;
      }
      if (!free) {
        faith.state.points = Math.max(0, faith.state.points - AVATAR_SUMMON_COST);
        faith.state.lastSpend = 0.9;
        flashPreach(`Pilgrim summoned for ${AVATAR_SUMMON_COST} Faith Points`, false);
      } else {
        flashPreach('The pilgrim returns, rested and whole', false);
      }
      avatarFreeAt = 0;
    }
    // the summoned pilgrim materialises on the ground beneath the god camera
    const cx = Number.isFinite(camera.position.x) ? camera.position.x : AVATAR_FALLBACK.x;
    const cz = Number.isFinite(camera.position.z) ? camera.position.z : AVATAR_FALLBACK.z;
    const spot = resolveSpawn(cx, cz, 'animal', 'cat')
      || resolveSpawn(AVATAR_FALLBACK.x, AVATAR_FALLBACK.z, 'animal', 'cat')
      || AVATAR_FALLBACK;
    // face the way the god camera was looking (so the follow camera starts exactly behind the pilgrim)
    const godAz = rig.state && Number.isFinite(rig.state.az) ? rig.state.az : 0;
    const yaw = godAz + Math.PI;
    avatar.setSword(faith.isUnlocked('wild'));
    avatar.spawnFromSky(spot.x, spot.z, yaw);
    setMode('avatar', { fromSpawn: true, flash: false });
    updatePowersHud();
    return true;
  }
  /** Mode pill / Tab in god view: wake the pilgrim from stone (or summon them after a defeat). */
  function requestAvatarSpawn() {
    if (sim.cutsceneActive || mode === 'avatar') return;
    if (avatar.downed && !avatarCanSummonNow()) {
      flashPreach(`The pilgrim can be summoned for ${AVATAR_SUMMON_COST} Faith Points — or returns free in ${fmtClock(avatarFreeAt - sim.time)} (you have ${Math.floor(faith.state.points)})`, true);
      return;
    }
    spawnAvatar();
  }
  /** Backwards-compatible helper. */
  function summonAvatar() { return spawnAvatar(); }

  window.addEventListener('avatar-down', () => {
    if (mode === 'avatar') setMode('god', { flash: false });
    avatarFreeAt = sim.time + AVATAR_FREE_AFTER;
    flashPreach(`The pilgrim has fallen! Summon them again for ${AVATAR_SUMMON_COST} Faith Points — or wait a day for free`, true);
    updatePowersHud();
  });
  window.addEventListener('avatar-sword', (e) => {
    const on = !!(e.detail && e.detail.wielding);
    flashPreach(on ? 'Sword drawn — left-click to swing' : 'Sword sheathed — fighting bare-handed', false);
  });
  window.addEventListener('avatar-landed', () => {
    if (mode === 'avatar') updatePowersHud();
  });
  window.addEventListener('avatar-gone', () => {
    // legacy vanish path (only used by scripts/tests now): make sure the god view is live
    if (mode === 'god' && !rig.enabled) { restoreGodCam(); rig.enabled = true; rig.update(0); }
  });
  window.addEventListener('avatar-petrified', () => {
    // the pilgrim has finished turning to stone on camera — now hand the view to the god camera
    if (mode !== 'god') return;
    petrifyHold = false;
    rig.enabled = true;
    restoreGodCam();
    syncModeChrome(false);
    if (!sim.cutsceneActive) rig.update(0);
  });

  // ---- graves: after one game day a fallen villager's body vanishes and a named grave takes its place ----
  const GRAVE_AFTER = 480;
  const graves = new Map();
  function clearGraves() {
    for (const [, g] of graves) scene.remove(g.group);
    graves.clear();
    for (const arr of [world.obstacles, world.walkObstacles]) {
      if (!arr) continue;
      for (let i = arr.length - 1; i >= 0; i--) if (arr[i] && arr[i].grave) arr.splice(i, 1);
    }
  }
  function buildGraveFor(key, obj, name) {
    if (graves.has(key)) return;
    const x = obj.pos.x, z = obj.pos.z;
    const yaw = Math.atan2(VILLAGE.green.x - x, VILLAGE.green.z - z);
    const g = createGrave({ name, x, z, yaw, groundY: world.groundHeight(x, z) });
    scene.add(g.group);
    graves.set(key, { group: g.group, x, z, name });
    if (obj.group) obj.group.visible = false;
    const d = obj.debug || {};
    d.graveBuilt = true;
    if (obj.blocker) { obj.blocker.r = 0.36; obj.blocker.graveDone = true; }
    // collision wrapping the visible mound + headstone (with tops, so the pilgrim can hop on)
    for (const obs of graveHitboxes({ x, z, yaw, groundY: world.groundHeight(x, z) })) {
      world.obstacles.push(obs);
      if (world.walkObstacles) world.walkObstacles.push(obs);
    }
  }
  function updateGraves() {
    for (const n of npcs.npcs) {
      if (!n.isDead) continue;
      const d = n.debug;
      if (!d.deadAt) d.deadAt = sim.time;
      const key = 'npc:' + n.id;
      if (graves.has(key)) continue;
      if (d.graveBuilt || sim.time >= d.deadAt + GRAVE_AFTER) {
        buildGraveFor(key, n, n.name);
        flashPreach(`A grave now marks where ${n.name} fell`, false);
      }
    }
    if (follower.isDead) {
      const d = follower.debug;
      if (!d.deadAt) d.deadAt = sim.time;
      if (!graves.has('first') && (d.graveBuilt || sim.time >= d.deadAt + GRAVE_AFTER)) {
        buildGraveFor('first', follower, 'Mira');
        flashPreach('A grave now marks where Mira fell', false);
      }
    }
  }
  function rebuildGraves() {
    clearGraves();
    updateGraves();
  }

  // Left-click in avatar mode swings the sword once it is drawn with key 1. mousedown covers
  // ordinary clicks; while the right mouse button is held for camera orbit, Chromium delivers
  // the chorded left press as a `click` with buttons&2 (no mousedown), so handle that too.
  let lastNoSwordMsg = 0, lastBareMsg = 0, lastSwordDownAt = -1e9;
  function attemptSwordClick(e) {
    if (mode !== 'avatar' || sim.cutsceneActive || !hud.classList.contains('visible')) return;
    if (avatar.downed || avatar.spawning || avatar.disappear || avatar.transforming) return;
    const locked = !!document.pointerLockElement && (document.pointerLockElement === renderer.domElement || renderer.domElement.contains(document.pointerLockElement));
    const onCanvas = e && (e.target === renderer.domElement || e.target === stage || (renderer.domElement.contains && renderer.domElement.contains(e.target)));
    if (!locked && !onCanvas) return; // clicks on HUD buttons/dropdowns are not swings
    const now = performance.now();
    if (!faith.isUnlocked('wild')) {
      if (now - lastNoSwordMsg > 2500) { lastNoSwordMsg = now; flashPreach('The pilgrim has no sword yet — Wild Animals (Tier VI, Faith 125) unlocks it', true); }
      return;
    }
    if (!avatar.wielding) {
      if (now - lastBareMsg > 1800) { lastBareMsg = now; flashPreach('Press 1 to draw your sword', false); }
      return;
    }
    avatar.tryAttack();
  }
  stage.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    lastSwordDownAt = performance.now();
    attemptSwordClick(e);
  });
  stage.addEventListener('click', (e) => {
    if (e.button !== 0) return;
    // chorded left click while right-button orbit is held arrives as click with buttons&2
    if (e.buttons & 2) { if (performance.now() - lastSwordDownAt > 60) attemptSwordClick(e); }
  });
  stage.addEventListener('contextmenu', (e) => { if (mode === 'avatar') e.preventDefault(); });
  window.addEventListener('avatar-swing', (e) => {
    if (mode !== 'avatar' || !e.detail) return;
    handleSwordSwing(e.detail);
  });

  /** One sword swing hits every creature in the arc ahead: wilds, livestock/pets, villagers & Mira. */
  function handleSwordSwing({ x, z, yaw }) {
    const RANGE = 2.35, ARC = 0.5; // cos(60°): a 120° arc in front
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const inArc = (tx, tz, rad = 0.3) => {
      const dx = tx - x, dz = tz - z;
      const d = Math.hypot(dx, dz);
      if (d > RANGE + rad * 0.75) return false;
      if (d < 1e-4) return true;
      return (dx * fx + dz * fz) / d >= ARC;
    };
    const now = performance.now();
    let hitAny = false;
    // villagers (and Mira) who see the god's avatar cut a villager or cattle lose trust in the god
    const witnessSuffix = (x0, z0, excludeNpc = null, excludeMira = false) => {
      let n = npcs.witnessCruelty(x0, z0, 11, 6, excludeNpc);
      if (!excludeMira && follower.isFollower && !follower.isDead && follower.group && follower.group.visible !== false &&
          !(follower.debug.act && (follower.debug.act.type === 'sleep' || follower.debug.act.type === 'shelter')) &&
          Math.hypot(follower.pos.x - x0, follower.pos.z - z0) <= 11) {
        follower.debug.devotion = clamp(follower.debug.devotion - 0.035, 0, 1);
        n++;
      }
      return n ? ` — ${n} onlooker${n > 1 ? 's' : ''} saw it and lose${n > 1 ? '' : 's'} trust in you` : '';
    };
    // --- wild animals ---
    const wEnv = { avatar: mode === 'avatar' && !avatar.downed && !avatar.transforming ? avatar : null, villageCenter: { x: VILLAGE.green.x, z: VILLAGE.green.z } };
    for (const g of wilds.wilds.slice()) {
      if (g.state === 'arrive' || g.state === 'dying') continue;
      if (!inArc(g.pos.x, g.pos.z, g.r)) continue;
      const res = wilds.hurtBySword(g, 20, x, z, wEnv);
      if (!res.hit) continue;
      hitAny = true;
      if (res.killed) {
        const witnessed = npcs.rewardSlay(g.pos.x, g.pos.z, 12, 8) + (follower.isFollower && !follower.isDead && Math.hypot(follower.pos.x - g.pos.x, follower.pos.z - g.pos.z) <= 12 ? 1 : 0);
        if (follower.isFollower && !follower.isDead && Math.hypot(follower.pos.x - g.pos.x, follower.pos.z - g.pos.z) <= 12) follower.debug.devotion = clamp(follower.devotion + 0.03, 0, 1);
        flashPreach(`You slay the ${g.cfg.noun}!${witnessed ? ' The villagers who saw it will remember — their trust in you rises.' : ''}`, false);
      } else {
        flashPreach(`You strike the ${g.cfg.noun} (${res.hp}/${res.maxHp} HP)`, false);
      }
    }
    // --- livestock & pets ---
    for (const g of cattle.goats.slice()) {
      if (g.sleeping || g.held || g.falling || g.state === 'arrive') continue;
      if (!g.root || g.root.visible === false) continue;
      if (!inArc(g.pos.x, g.pos.z, g.r)) continue;
      const res = cattle.hurtByWild(g, x, z);
      if (!res || !res.hit) continue;
      hitAny = true;
      if (selected && selected.isAnimal && !cattle.goats.includes(selected) && !wilds.wilds.includes(selected)) deselect();
      const nm = res.info.ownerName ? res.info.name : `the ${res.info.name}`;
      const seen = witnessSuffix(g.pos.x, g.pos.z, null, false);
      if (res.killed) flashPreach(`Your sword cuts down ${nm}!${seen}`, false);
      else flashPreach(`You wound ${nm} — it bolts away in terror${seen}`, false);
    }
    // --- villagers & Mira ---
    for (const p of [follower, ...npcs.npcs]) {
      if (!p || p.isDead || !p.pos || !p.group || p.group.visible === false) continue;
      const S = p.debug || {};
      if (S.held || S.falling || S.wading || S.script) continue;
      if (S.act && (S.act.type === 'sleep' || S.act.type === 'shelter' || S.act.type === 'convert')) continue;
      if (!inArc(p.pos.x, p.pos.z, 0.3)) continue;
      const res = p.hitBySword ? p.hitBySword(x, z) : null;
      if (!res || !res.hit) continue;
      hitAny = true;
      const seen = witnessSuffix(p.pos.x, p.pos.z, p === follower ? null : p, p === follower);
      if (res.killed) {
        if (selected === p) deselect();
        const nm = p === follower ? 'Mira' : p.name;
        flashPreach(`You have slain ${nm}!${p === follower ? ' The first follower is gone.' : ` ${nm} will not be getting up again.`}${seen}`, true);
        if (p === follower) logEvent('death', 'Mira was slain');
        updatePowersHud();
      } else if (p === follower) {
        flashPreach(`You strike Mira — she reels back, her devotion shaken, and flees${seen}`, true);
      } else {
        flashPreach(`You strike ${p.name} — trust shaken, they reel back and flee${seen}`, true);
      }
    }
    if (hitAny && powersEl) {
      powersEl.classList.remove('spent'); void powersEl.offsetWidth; powersEl.classList.add('spent');
      setTimeout(() => powersEl.classList.remove('spent'), 450);
    }
    return hitAny;
  }

  // ---------------- weather, faith & the clock ----------------
  const weather = createWeather();
  if (params.has('weather')) weather.setWeatherInstant(params.get('weather'), true);

  const faith = createFaith({ points: params.has('points') ? Number(params.get('points')) : START_POINTS });
  if (!WANT_CUTSCENE && params.has('devotion')) follower.devotion = clamp(Number(params.get('devotion')), 0, 1);

  const believers = () => [follower, ...npcs.believers].filter((b) => b.isFollower);

  let last = performance.now() / 1000;
  const sim = {
    time: 0, prayer: 0, intro: 0, introActive: false,
    tod: (((WANT_CUTSCENE ? DUSK_TOD : GAME_START_TOD) % 24) + 24) % 24,
    dayLength: DAY_LEN, night: 0,
    cutsceneActive: false, cutAwake: 1,
    hold: WANT_CUTSCENE, // the world waits, asleep, until the story begins
  };
  const daytime = makeDaylightSample();
  const HOME = { az: rig.home.az, el: rig.home.el, dist: rig.home.dist };

  // ---------------- recent events: right-hand feed + expandable centred chronicle ----------------
  const EVENT_FEED_MAX = 200;
  const EVENT_COMPACT = 5;
  const eventFeed = [];        // { type, text, t, tod } oldest → newest
  let eventsModalOpen = false;
  let eventsCollapsed = false;
  const EVENT_ICON = {
    faith: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l2.2 6.2L20.5 12l-6.3 2.8L12 21l-2.2-6.2L3.5 12l6.3-2.8z"/></svg>',
    crime: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="7.2"/><path d="M14.6 9.4c-.5-.8-1.5-1.2-2.6-1.2-1.5 0-2.5.8-2.5 1.9 0 2.5 5.2 1.1 5.2 3.8 0 1.2-1.1 2-2.7 2-1.2 0-2.2-.4-2.8-1.3M12 6.8v10.4"/></svg>',
    death: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 20.5V11a5.5 5.5 0 0 1 11 0v9.5z"/><path d="M12 8.5v5M9.6 11h4.8"/></svg>',
    village: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 11.5L12 4l8 7.5"/><path d="M6 10.5V20h12v-9.5"/><path d="M10 20v-5h4v5"/></svg>',
    shop: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 9.5L6 4.5h12l1.5 5"/><path d="M4.5 9.5h15M6 9.5V20h12V9.5"/><path d="M9.5 20v-5.5h5V20"/></svg>',
  };
  const escHtml = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function eventTimeLabel(ev) {
    const dl = sim.dayLength > 0 ? sim.dayLength : 480;
    const day = 1 + Math.floor((Number(ev.t) || 0) / dl);
    const tod = ((Number(ev.tod) || 0) % 24 + 24) % 24;
    const hh = Math.floor(tod), mm = Math.floor((tod - hh) * 60);
    return `Day ${day} · ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  }
  function eventRowHtml(ev) {
    const type = EVENT_ICON[ev.type] ? ev.type : 'village';
    return `<li class="event-row ${type}"><span class="event-ico" aria-hidden="true">${EVENT_ICON[type]}</span><div class="event-body"><span class="event-text">${escHtml(ev.text)}</span><span class="event-meta">${eventTimeLabel(ev)}</span></div></li>`;
  }
  function renderEventPanel() {
    if (eventsListEl) {
      const recent = eventFeed.slice(-EVENT_COMPACT).reverse();
      eventsListEl.innerHTML = recent.length
        ? recent.map(eventRowHtml).join('')
        : '<li class="event-empty">All is quiet in the valley so far.</li>';
    }
    if (eventsCountEl) eventsCountEl.textContent = eventFeed.length ? String(eventFeed.length) : '';
    if (eventsModalOpen) renderEventsModal();
  }
  function renderEventsModal() {
    if (!eventsModalListEl) return;
    const all = eventFeed.slice().reverse();
    eventsModalListEl.innerHTML = all.length
      ? all.map(eventRowHtml).join('')
      : '<li class="event-empty">Nothing has happened yet — the valley is quiet.</li>';
    if (eventsModalSubEl) {
      eventsModalSubEl.textContent = all.length
        ? `${all.length} recent event${all.length === 1 ? '' : 's'}, newest first — every conversion, theft, death and arrival in the valley.`
        : 'Every conversion, theft, death and arrival in the valley will appear here.';
    }
  }
  function openEventsModal() {
    if (eventsModalOpen) return;
    eventsModalOpen = true;
    if (eventsModalEl) { eventsModalEl.hidden = false; eventsModalEl.classList.add('on'); }
    renderEventsModal();
    if (eventsModalCloseEl && eventsModalCloseEl.focus) { try { eventsModalCloseEl.focus({ preventScroll: true }); } catch (err) { /* ignore */ } }
  }
  function closeEventsModal() {
    if (!eventsModalOpen) return;
    eventsModalOpen = false;
    if (eventsModalEl) { eventsModalEl.classList.remove('on'); eventsModalEl.hidden = true; }
  }
  function logEvent(type, text) {
    if (!text || !EVENT_ICON[type]) return;
    eventFeed.push({ type, text: String(text), t: sim.time, tod: sim.tod });
    if (eventFeed.length > EVENT_FEED_MAX) eventFeed.splice(0, eventFeed.length - EVENT_FEED_MAX);
    renderEventPanel();
  }
  function clearEventFeed() {
    eventFeed.length = 0;
    closeEventsModal();
    renderEventPanel();
  }
  function loadEventFeed(list) {
    eventFeed.length = 0;
    if (Array.isArray(list)) {
      for (const e of list.slice(-EVENT_FEED_MAX)) {
        if (!e || !EVENT_ICON[e.type] || typeof e.text !== 'string') continue;
        eventFeed.push({ type: e.type, text: e.text, t: Number(e.t) || 0, tod: Number(e.tod) || 0 });
      }
    }
    renderEventPanel();
  }
  function setEventsCollapsed(on) {
    eventsCollapsed = !!on;
    if (eventsPanelEl) eventsPanelEl.classList.toggle('collapsed', eventsCollapsed);
    if (eventsToggleEl) {
      eventsToggleEl.setAttribute('aria-expanded', eventsCollapsed ? 'false' : 'true');
      eventsToggleEl.setAttribute('aria-label', eventsCollapsed ? 'Show recent events' : 'Hide recent events');
      eventsToggleEl.title = eventsCollapsed ? 'Show recent events' : 'Hide recent events';
    }
    try { localStorage.setItem('sg:eventsCollapsed', eventsCollapsed ? '1' : '0'); } catch (err) { /* ignore */ }
  }
  try { if (localStorage.getItem('sg:eventsCollapsed') === '1') setEventsCollapsed(true); } catch (err) { /* ignore */ }
  if (eventsToggleEl) eventsToggleEl.addEventListener('click', () => { setEventsCollapsed(!eventsCollapsed); eventsToggleEl.blur(); });
  if (eventsMoreEl) eventsMoreEl.addEventListener('click', () => { openEventsModal(); eventsMoreEl.blur(); });
  if (eventsModalCloseEl) eventsModalCloseEl.addEventListener('click', closeEventsModal);
  if (eventsModalClose2El) eventsModalClose2El.addEventListener('click', closeEventsModal);
  if (eventsModalBackdropEl) eventsModalBackdropEl.addEventListener('click', closeEventsModal);
  renderEventPanel();

  // ---------------- the village stall: E in avatar mode opens this buy/sell window ----------------
  // The stall only stocks what villagers have actually sold to it (logs, fish, eggs, milk);
  // the pilgrim keeps a small purse and satchel.
  const SHOP_ITEM_ORDER = ITEM_KEYS;
  const SHOP_ICONS = {
    log: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><ellipse cx="8" cy="12" rx="3.1" ry="4.2"/><path d="M8 7.8h7.4a3.1 4.2 0 0 1 0 8.4H8"/><path d="M8 10.5a1.4 1.5 0 0 1 0 3"/></svg>',
    fish: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 12c2.7-3.8 6.4-5 9.8-3.7 2 .8 3.8 2.3 5 3.7-1.2 1.4-3 2.9-5 3.7-3.4 1.3-7.1.1-9.8-3.7z"/><path d="M18.5 12l3-2.3v4.6z"/><circle cx="8.6" cy="11" r=".8" fill="currentColor" stroke="none"/></svg>',
    egg: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><ellipse cx="12" cy="13" rx="5.4" ry="7"/><path d="M9.6 11.4c.3-1.6 1.2-2.8 2.4-3.4"/></svg>',
    milk: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.2 3h5.6v3.2l1.9 3v9.6a2 2 0 0 1-2 2H9.3a2 2 0 0 1-2-2v-9.6l1.9-3z"/><path d="M7.5 13h9"/></svg>',
    bread: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 12.5c0-3.3 2.6-5.5 7.5-5.5s7.5 2.2 7.5 5.5c0 3.4-2.4 5.5-7.5 5.5s-7.5-2.1-7.5-5.5z"/><path d="M8.2 11l1.7 2.4M12 10.4l1.7 2.4M15.8 11l1.5 2.2"/></svg>',
    pie: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 15c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5z"/><path d="M4 15h16M7 18h10M9 9.6L11 6M13.5 9.4L15.5 6"/></svg>',
    cheese: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 15.5L15.5 6H20v10.5H4z"/><path d="M4 15.5h16"/><circle cx="15.6" cy="10.2" r="1"/><circle cx="10.4" cy="12.6" r="1"/></svg>',
    vegetables: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20c-4 0-6.5-3-6.5-7.5S8 5 12 5s6.5 3 6.5 7.5S16 20 12 20z"/><path d="M12 5c0-1.8 1-3 2.6-3.4M12 8.5v7"/></svg>',
    wool: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 10.5a4 4 0 0 1 2.5-5.6 4 4 0 0 1 7 0A4 4 0 0 1 18 10.5a4 4 0 0 1-1.6 6.9A3.5 3.5 0 0 1 12 19a3.5 3.5 0 0 1-4.4-1.6A4 4 0 0 1 6 10.5z"/></svg>',
    herbs: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21V7M12 13c-3.6 0-5.6-2-6-5.5 3.8-.4 6 1.4 6 5.5zM12 10c3.6 0 5.6-2 6-5.5-3.8-.4-6 1.4-6 5.5zM12 17c3 0 5-1.3 5.8-4.2-3.3-.5-5.8 1-5.8 4.2z"/></svg>',
    remedy: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 3h6M10 3v5.5L7.4 13a3 3 0 0 0-.4 1.5V19a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2v-4.5a3 3 0 0 0-.4-1.5L14 8.5V3"/><path d="M8 15h8"/></svg>',
    stone: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 18l-2-6 5-6h8l5 6-2 6z"/><path d="M8 6l1.5 6L8 18M16 6l-1.5 6L16 18M3 12h18"/></svg>',
    pottery: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 3h6M10 3c0 2.5-4 4.5-4 9.5S8.5 21 12 21s6-3.5 6-8.5S14 5.5 14 3"/><path d="M8 12h8"/></svg>',
    cloth: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16v10H4z"/><path d="M4 10.5h16M4 13.5h16M8 7v10M12 7v10M16 7v10"/></svg>',
    clothes: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 4l4 2 4-2 4 4-2.5 3V20h-11V11L4 8z"/><path d="M12 6v3"/></svg>',
    barrel: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 4c-1.2 2-1.2 14 0 16h10c1.2-2 1.2-14 0-16z"/><path d="M5.5 8.5h13M5 15.5h14M12 4v16"/></svg>',
    flour: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 8h8l1.5 12h-11z"/><path d="M9 8c0-2.2 1.2-3.5 3-4 1.8.5 3 1.8 3 4"/><circle cx="12" cy="14" r="1"/></svg>',
    tool: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 20L15 11"/><path d="M13.5 5.5l5 5-2 2-5-5z"/><path d="M16 8l3-3"/></svg>',
  };
  const SHOP_FALLBACK_ICON = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7.5L12 4l8 3.5v9L12 20l-8-3.5z"/><path d="M4 7.5l8 3.5 8-3.5M12 11v9"/></svg>';
  const shopItemIcon = (key) => SHOP_ICONS[ITEMS[key] && ITEMS[key].icon] || SHOP_FALLBACK_ICON;
  const pilgrim = { coins: 25, bag: Object.fromEntries(ITEM_KEYS.map((k) => [k, 0])) };
  let shopModalOpen = false;
  let shopCacheSig = '';
  function ensureShopStock() {
    const shop = village && village.shop;
    if (!shop) return null;
    if (!shop.stock) shop.stock = {};
    for (const k of ITEM_KEYS) if (!Number.isFinite(Number(shop.stock[k]))) shop.stock[k] = 0;
    return shop.stock;
  }
  function shopRowHtml(key, mode, count) {
    const item = ITEMS[key];
    const shop = village.shop;
    let disabled = '';
    let label = '';
    if (mode === 'buy') {
      if (pilgrim.coins < item.buy || count <= 0) disabled = ' disabled';
      label = `Buy · ${item.buy} c`;
    } else {
      if ((shop.till || 0) < item.sell || count <= 0) disabled = ' disabled';
      label = `Sell · ${item.sell} c`;
    }
    const qty = mode === 'buy' ? `×${count} in stock` : `×${count} carried`;
    return `<li class="shop-row ${key}"><span class="shop-ico" aria-hidden="true">${shopItemIcon(key)}</span><div class="shop-info"><span class="shop-name">${item.name}</span><span class="shop-desc">${item.desc}</span></div><div class="shop-side"><span class="shop-qty">${qty}</span><button class="shop-btn ${mode}" type="button" data-item="${key}"${disabled}>${label}</button></div></li>`;
  }
  function renderShopModal(force = false) {
    if (!shopModalOpen) return;
    const shop = village && village.shop;
    if (!shop) return;
    const stock = ensureShopStock();
    const keeper = npcs.keeperAtStall(sim.tod);
    const sig = [pilgrim.coins, Math.floor(shop.till || 0), keeper ? keeper.name : '', ...SHOP_ITEM_ORDER.map((k) => `${stock[k]}|${pilgrim.bag[k] || 0}`)].join(',');
    if (!force && sig === shopCacheSig) return;
    shopCacheSig = sig;
    if (shopKeeperEl) shopKeeperEl.textContent = keeper ? `Kept by ${keeper.name}` : 'The keeper has stepped away';
    if (shopPurseEl) shopPurseEl.textContent = String(Math.floor(pilgrim.coins));
    if (shopBuyListEl) {
      const rows = SHOP_ITEM_ORDER.filter((k) => (stock[k] || 0) > 0).map((k) => shopRowHtml(k, 'buy', stock[k]));
      shopBuyListEl.innerHTML = rows.length ? rows.join('') : '<li class="shop-empty">The shelves are empty — nothing has been sold to the stall yet. What villagers make, catch and grow will appear here as they bring it in.</li>';
    }
    if (shopSellListEl) {
      const rows = SHOP_ITEM_ORDER.filter((k) => (pilgrim.bag[k] || 0) > 0).map((k) => shopRowHtml(k, 'sell', pilgrim.bag[k]));
      shopSellListEl.innerHTML = rows.length ? rows.join('') : '<li class="shop-empty">Your satchel is empty. Things you buy here can be sold back at the going rate.</li>';
    }
  }
  function shopBuy(key) {
    const item = ITEMS[key];
    if (!item || !shopModalOpen) return false;
    const shop = village && village.shop;
    const stock = ensureShopStock();
    if (!shop || !stock || (stock[key] || 0) <= 0 || pilgrim.coins < item.buy) return false;
    pilgrim.coins -= item.buy;
    stock[key] -= 1;
    pilgrim.bag[key] = (pilgrim.bag[key] || 0) + 1;
    shop.till = (shop.till || 0) + item.buy; // the coins drop into the stall's till
    shop.wood = stock.log || 0;
    renderShopModal(true);
    return true;
  }
  function shopSell(key) {
    const item = ITEMS[key];
    if (!item || !shopModalOpen) return false;
    const shop = village && village.shop;
    const stock = ensureShopStock();
    if (!shop || !stock || (pilgrim.bag[key] || 0) <= 0 || (shop.till || 0) < item.sell) return false;
    pilgrim.bag[key] -= 1;
    stock[key] = (stock[key] || 0) + 1;
    shop.till -= item.sell;
    pilgrim.coins += item.sell;
    shop.wood = stock.log || 0;
    renderShopModal(true);
    return true;
  }
  function openShopModal(keeper) {
    if (shopModalOpen) { renderShopModal(true); return; }
    shopModalOpen = true;
    shopCacheSig = '';
    if (eventsModalOpen) closeEventsModal();
    if (shopModalEl) { shopModalEl.hidden = false; shopModalEl.classList.add('on'); }
    if (avatar.setInputLocked) avatar.setInputLocked(true);
    renderShopModal(true);
    try { if (shopCloseBtn && shopCloseBtn.focus) shopCloseBtn.focus({ preventScroll: true }); } catch (err) { /* ignore */ }
  }
  function closeShopModal(silent = true) {
    if (!shopModalOpen) return;
    shopModalOpen = false;
    shopCacheSig = '';
    if (shopModalEl) { shopModalEl.classList.remove('on'); shopModalEl.hidden = true; }
    if (avatar.setInputLocked) avatar.setInputLocked(false);
  }
  function updateShopModalLive() {
    if (!shopModalOpen) return;
    if (mode !== 'avatar' || !npcs.keeperAtStall(sim.tod)) { closeShopModal(true); return; }
    renderShopModal(false);
  }
  if (shopBackdropEl) shopBackdropEl.addEventListener('click', () => closeShopModal());
  if (shopCloseBtn) shopCloseBtn.addEventListener('click', () => closeShopModal());
  if (shopCloseBtn2) shopCloseBtn2.addEventListener('click', () => closeShopModal());
  if (shopModalEl) shopModalEl.addEventListener('click', (e) => {
    const btn = e.target && e.target.closest ? e.target.closest('.shop-btn') : null;
    if (!btn || btn.disabled) return;
    const key = btn.getAttribute('data-item');
    if (btn.classList.contains('buy')) shopBuy(key);
    else if (btn.classList.contains('sell')) shopSell(key);
  });

  // ---------------- the opening cutscene ----------------
  const cutscene = createCutscene({ camera, rig, follower, home: HOME });
  cutscene.onEvent = (name) => {
    if (name === 'awaken') {
      if (flashEl) {
        flashEl.classList.remove('on'); void flashEl.offsetWidth; flashEl.classList.add('on');
      }
    } else if (name === 'end') {
      finishCutscene();
    }
  };

  function startCutscene() {
    sim.hold = false;
    sim.cutsceneActive = true;
    sim.introActive = false;
    hud.classList.remove('visible');
    hud.setAttribute('aria-hidden', 'true');
    rig.enabled = false;
    if (grab.dragging) grab.cancel();
    deselect();
    npcs.setVisible(false);
    avatar.setShiftLock(false);
    avatar.group.visible = false; // the story plays before the statue is revealed in the clearing
    cutscene.start();
    sim.tod = cutscene.state.tod;
    sim.cutAwake = cutscene.state.awake;
    if (cutskipEl) cutskipEl.classList.add('on');
    updateGuidance();
  }

  function finishCutscene() {
    sim.cutsceneActive = false;
    sim.cutAwake = 1;
    if (cutskipEl) cutskipEl.classList.remove('on');
    follower.endScript();
    npcs.setVisible(true);
    sim.tod = ((GAME_START_TOD % 24) + 24) % 24;
    sim.introActive = false;
    rig.enabled = mode !== 'avatar';
    avatar.setStoneInstant(true);
    avatar.group.visible = !avatar.downed;
    hudWanted = !NO_HUD && (!SHOT || params.has('hud'));
    if (hudWanted) {
      hud.classList.add('visible');
      hud.setAttribute('aria-hidden', 'false');
      if (hintText) hintText.textContent = HINTS[mode];
      refreshHint(15000);
      if (params.get('mode') === 'avatar') setMode('avatar', { silent: true, flash: false });
    }
    applyTime(weather.state);
    const newly = faith.update(believers(), 0);
    if (newly.length) announcePendingTiers();
    updatePowersHud();
    updateGuidance();
    syncShopState();
    updateSaveChip();
    saveNow('auto'); // a fresh journey's first save is written once the story has ended
  }

  if (cutskipEl) cutskipEl.addEventListener('click', () => { if (sim.cutsceneActive) cutscene.skip(); });
  stage.addEventListener('pointerdown', () => { if (sim.cutsceneActive) cutscene.skip(); });
  window.addEventListener('keydown', (e) => {
    if (!sim.cutsceneActive) return;
    const tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return; // typing a keeper's name must not skip the story
    if (e.code === 'Escape' || e.code === 'Space' || e.code === 'Enter') {
      e.preventDefault();
      cutscene.skip();
    }
  });

  // ---------------- notices (bottom-right, important milestones only) ----------------
  let hudWanted = !NO_HUD && (!SHOT || params.has('hud'));
  /** Show an important notice on the bottom-right board (max 3 at once, each fades on its own). */
  function queueToast(kicker, title, sub, ms = 5200) {
    if (!noticeListEl || !hudWanted) return;
    const item = document.createElement('div');
    item.className = 'notice';
    const k = document.createElement('div'); k.className = 'notice-kicker'; k.textContent = kicker;
    const t = document.createElement('div'); t.className = 'notice-title'; t.textContent = title;
    item.append(k, t);
    if (sub) { const sm = document.createElement('div'); sm.className = 'notice-sub'; sm.textContent = sub; item.append(sm); }
    while (noticeListEl.children.length >= 3) noticeListEl.removeChild(noticeListEl.firstChild);
    noticeListEl.appendChild(item);
    void item.offsetWidth;       // commit the initial (hidden) style so the slide-in runs
    item.classList.add('on');    // shown straight away — no dependence on an animation frame
    setTimeout(() => {
      item.classList.add('out');
      setTimeout(() => { if (item.parentNode) item.parentNode.removeChild(item); }, 500);
    }, ms);
  }
  function announcePendingTiers() {
    const list = faith.takePending();
    for (const t of list) {
      queueToast(`Faith ${t.roman}`, t.name, t.unlocks.length ? `${t.line} — unlocked` : t.line);
    }
    return list.length;
  }

  // ---------------- abilities (faith points → powers), cooldowns & placement ----------------
  const abilityBtns = {};
  document.querySelectorAll('.ability').forEach((b) => {
    abilityBtns[b.dataset.ability] = b;
    b.addEventListener('click', () => { uiAbilityClick(b.dataset.ability); b.blur(); });
  });
  const lockTierFor = (key) => TIERS.find((t) => t.unlocks.includes(key));
  const tierNameFor = (n) => (n <= 0 ? 'A Faint Spark' : `Tier ${TIERS[n - 1].roman} · ${TIERS[n - 1].name}`);
  // weather abilities share the single Weather button on the HUD
  const abilityButtonFor = (key) => abilityBtns[key] || (WEATHER_ORDER.includes(key) ? abilityBtns.weather : null);

  // Every ability (and each animal drop) has a cooldown in seconds, ticked by the
  // simulation and saved with the valley — reloading a save cannot dodge it.
  const abilityCd = { timber: 0, cattle: 0, rain: 0, sunbeam: 0, storm: 0, wild: 0 };
  function tickCooldowns(dt) {
    for (const k in abilityCd) if (abilityCd[k] > 0) abilityCd[k] = Math.max(0, abilityCd[k] - dt);
  }

  // ---- where spawned things may land, and the ghost ring for choosing it ----
  const placeRing = new THREE.Mesh(
    new THREE.RingGeometry(0.62, 0.8, 44),
    new THREE.MeshBasicMaterial({ color: '#ffd27a', transparent: true, opacity: 0.88, depthWrite: false, toneMapped: false, side: THREE.DoubleSide })
  );
  placeRing.rotation.x = -Math.PI / 2; placeRing.visible = false; placeRing.renderOrder = 4; scene.add(placeRing);
  const placeInner = new THREE.Mesh(
    new THREE.CircleGeometry(0.3, 24),
    new THREE.MeshBasicMaterial({ color: '#ffe8b8', transparent: true, opacity: 0.34, depthWrite: false, toneMapped: false, side: THREE.DoubleSide })
  );
  placeInner.rotation.x = -Math.PI / 2; placeInner.visible = false; placeInner.renderOrder = 4; scene.add(placeInner);
  const placeRay = new THREE.Raycaster();
  const placeNdc = new THREE.Vector2();
  let placing = null;   // { kind: 'logs' } | { kind: 'animal', animal: 'goat'|'chicken'|'cow', x, z, ready }
  let placeHintKey = '';

  // the keeper who just claimed an animal gets a warm ring under their feet for a few seconds
  const ownerRing = new THREE.Mesh(
    new THREE.RingGeometry(0.52, 0.7, 40),
    new THREE.MeshBasicMaterial({ color: '#ffe08a', transparent: true, opacity: 0, depthWrite: false, toneMapped: false, side: THREE.DoubleSide })
  );
  ownerRing.rotation.x = -Math.PI / 2; ownerRing.visible = false; ownerRing.renderOrder = 3; scene.add(ownerRing);
  let ownerHighlight = null;
  function highlightKeeper(owner) { ownerHighlight = { agent: owner, until: sim.time + 6 }; ownerRing.visible = true; }

  // ---------------- claiming things dropped in the valley ----------------
  // A dropped animal or bundle of logs belongs to whoever is within sight of it: the
  // nearest villager (or Mira) inside CLAIM_SIGHT when it lands, or whoever it is dropped
  // at the feet of. Dropped out of everyone's sight it stays unclaimed (a "stray" goat,
  // loose logs) until someone wanders within range and discovers it.
  const CLAIM_SIGHT = 9.0;

  /** Can this villager / Mira notice and claim something on the ground right now? */
  function claimantReady(a) {
    if (!a) return false;
    if (a === follower) {
      if (a.held || a.falling || a.wading || a.scripted) return false;
      const act = a.act;
      return !(act && (act.type === 'sleep' || act.type === 'shelter'));
    }
    const S = a.debug;
    if (!S || S.banned || S.held || S.falling || S.wading || S.script) return false;
    return !(S.act && (S.act.type === 'sleep' || S.act.type === 'shelter' || S.act.type === 'convert'));
  }

  /** Nearest available claimant to (x, z) within maxDist, or null. */
  function nearestClaimant(x, z, maxDist = CLAIM_SIGHT, forLogs = false) {
    let best = null, bd = maxDist;
    for (const n of npcs.npcs) {
      if (!claimantReady(n)) continue;
      const d = Math.hypot(n.pos.x - x, n.pos.z - z);
      if (d < bd) { bd = d; best = n; }
    }
    // Mira claims animals at any time, and logs only while her own shelter is unfinished
    if (claimantReady(follower) && (!forLogs || !homestead.built)) {
      const d = Math.hypot(follower.pos.x - x, follower.pos.z - z);
      if (d < bd) { bd = d; best = follower; }
    }
    return best;
  }

  /** A free spot near Mira's hut for her animals to roam around (null → stay where dropped). */
  function miraYard() {
    const site = homestead.site;
    for (let rr = 2.4; rr <= 4.4; rr += 0.5) {
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2 + rr;
        const x = site.x + Math.cos(a) * rr, z = site.z + Math.sin(a) * rr;
        const rad = Math.hypot(x, z);
        if (rad < 4.4 || rad > 26) continue;
        if (world.river && world.river.isNear(x, z, 1.2)) continue;
        let ok = true;
        for (const o of (world.walkObstacles || world.obstacles)) {
          if (Math.hypot(x - o.x, z - o.z) < o.r + 1.0) { ok = false; break; }
        }
        if (ok) return { x, z, roam: 2.6 };
      }
    }
    return null;
  }

  /** Hand a stray animal to a villager or Mira: nameplate, home yard and a little reaction. */
  function claimAnimal(g, owner, loud = true) {
    if (!g || g.ownerId || !owner) return false;
    const near = Math.hypot(owner.pos.x - g.pos.x, owner.pos.z - g.pos.z) < 4.0;
    let yard;
    if (owner === follower) yard = miraYard();
    else yard = { x: owner.home.x + owner.home.dx * 2.6, z: owner.home.z + owner.home.dz * 2.6, roam: 2.8 };
    cattle.setOwner(g, owner.id, owner.name, yard);
    // if the owner's shed / coop for this animal is already standing, it has a home at once
    if (g.cfg && g.cfg.shed) {
      const sf = village.sheds && village.sheds[owner.id] && village.sheds[owner.id][g.cfg.shed];
      if (owner === follower && homestead.built) {
        cattle.refreshShelter('first', g.cfg.shed, { x: homestead.door.x, z: homestead.door.z, roam: 2.2 });
      } else if (sf && sf.built && sf.front) {
        cattle.refreshShelter(owner.id, g.cfg.shed, { x: sf.front.x, z: sf.front.z, roam: 1.6 });
      }
    }
    if (owner.claimAnimal) owner.claimAnimal(g, near);
    highlightKeeper(owner);
    if (g.cfg && g.cfg.pet) {
      if (owner === follower) {
        follower.devotion = clamp(follower.devotion + 0.05, 0, 1);
        flashPreach(`Mira has a new companion — her ${g.kindName}!`, false);
      } else if (owner.onPetReceived) {
        const res = owner.onPetReceived(g);
        if (res && res.ok) flashPreach(`${owner.name} ${res.exact ? 'is overjoyed' : 'is pleased'} — the ${g.kindName} is theirs!`, false);
        else if (res && res.reason === 'wrong-pet') flashPreach(`${owner.name} had wished for a ${res.wanted}… the ${g.kindName} stays with them anyway`, false);
      }
    }
    return true;
  }

  /**
   * A freshly landed (or restored) log always goes to the nearest available character —
   * a villager, or Mira while her own shelter is unfinished — anywhere in the valley.
   * They will come and fetch it themselves, whether or not they need wood right now;
   * the log never just lies where it fell. (Logs that land while everyone is asleep or
   * busy are claimed as soon as someone is free again.)
   */
  const LOG_CLAIM_R = 1000;
  function assignLogOwner(log) {
    if (!log || log.ownerId || log.state !== 'rest') return null;
    const a = nearestClaimant(log.x, log.z, LOG_CLAIM_R, true);
    if (!a) return null;
    log.ownerId = a.id; log.ownerName = a.name;
    return a;
  }

  // Every quarter second, hand unclaimed logs to the nearest free character.
  let claimScanT = 0;
  function scanClaims(dt) {
    claimScanT -= dt;
    if (claimScanT > 0) return;
    claimScanT = 0.25;
    for (const l of homestead.logs) {
      if (l.state === 'rest' && !l.claimed && !l.ownerId) assignLogOwner(l);
    }
    for (const g of cattle.goats) {
      if (g.ownerId || g.state === 'arrive') continue; // still falling
      const a = nearestClaimant(g.pos.x, g.pos.z, CLAIM_SIGHT, false);
      if (a) claimAnimal(g, a, false);
    }
  }

  /** Push a requested spawn spot to somewhere valid (not in water, on the plinth, in a tree…) or null. */
  function resolveSpawn(x, z, kind, animal, wild = null) {
    const wildCfg = kind === 'wild' ? (WILDS[wild] || WILDS.wolf) : null;
    const rMax = kind === 'logs' ? 70 : ((animal === 'cow' || kind === 'wild') ? 68 : 70);
    const minR = kind === 'logs' ? 4.3 : 4.0;
    const pad = kind === 'logs' ? 0.55 : wildCfg ? wildCfg.radius + 0.3
      : (animal === 'cow' ? 0.95 : animal === 'chicken' ? 0.42 : (animal === 'dog' ? 0.55 : animal === 'cat' ? 0.45 : animal === 'duck' ? 0.42 : 0.62));
    for (let pass = 0; pass < 4; pass++) {
      let r = Math.hypot(x, z) || 1e-4;
      if (r > rMax) { x *= rMax / r; z *= rMax / r; }
      r = Math.hypot(x, z) || 1e-4;
      if (r < minR) { x *= minR / r; z *= minR / r; }
      if (world.river) {
        const rq = world.river.at(x, z);
        if (rq.water) { if (rq.bank) { x = rq.bank.x; z = rq.bank.z; } else return null; }
      }
      for (const o of (world.walkObstacles || world.obstacles)) {
        let dx = x - o.x, dz = z - o.z;
        const rr = o.r + pad;
        let d = Math.hypot(dx, dz);
        if (d >= rr) continue;
        if (d < 1e-4) { dx = 1; dz = 0; d = 1; }
        x = o.x + (dx / d) * rr; z = o.z + (dz / d) * rr;
      }
    }
    const r = Math.hypot(x, z) || 1e-4;
    if (r > rMax) { x *= rMax / r; z *= rMax / r; }
    if (world.river && world.river.at(x, z).water) return null;
    return { x, z, groundY: world.groundHeight(x, z) };
  }

  function placeGhost(x, z, groundY) {
    placeRing.position.set(x, groundY + 0.07, z);
    placeInner.position.set(x, groundY + 0.08, z);
  }

  function placeGhostFromEvent(e) {
    if (!placing) return;
    const r = stage.getBoundingClientRect();
    placeNdc.set(((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1));
    placeRay.setFromCamera(placeNdc, camera);
    const ray = placeRay.ray;
    if (ray.direction.y > -0.02) return;
    let h = 0, hit = null;
    for (let k = 0; k < 2; k++) {
      const t = (h - ray.origin.y) / ray.direction.y;
      if (!(t > 0)) break;
      const px = ray.origin.x + ray.direction.x * t, pz = ray.origin.z + ray.direction.z * t;
      hit = resolveSpawn(px, pz, placing.kind, placing.animal, placing.wild);
      if (!hit) break;
      h = hit.groundY;
    }
    if (!hit) return;
    placing.x = hit.x; placing.z = hit.z; placing.ready = true;
    placeGhost(hit.x, hit.z, hit.groundY);
  }

  function placeHintText() {
    if (!placing) return '';
    if (placing.kind === 'logs') return '<kbd>Click</kbd> drop three logs here · right-drag orbits · <kbd>Esc</kbd> cancel';
    if (placing.kind === 'wild') {
      const w = WILDS[placing.wild] || WILDS.wolf;
      return `<kbd>Click</kbd> loose the ${w.noun} here · right-drag orbits · <kbd>Esc</kbd> cancel`;
    }
    const a = ANIMALS[placing.animal];
    return `<kbd>Click</kbd> drop the ${a.name.toLowerCase()} here · right-drag orbits · <kbd>Esc</kbd> cancel`;
  }
  function updatePlaceHint(force = false) {
    if (!placeHintEl) return;
    const show = !!placing && mode === 'god' && !sim.cutsceneActive;
    const key = show ? placeHintText() : '';
    if (!force && key === placeHintKey) return;
    placeHintKey = key;
    placeHintEl.classList.toggle('on', show);
    if (show) placeHintEl.innerHTML = key;
  }

  function startPlacement(cfg) {
    if (mode !== 'god' || sim.cutsceneActive) return false;
    closeAnimalMenu();
    closeWeatherMenu();
    closeWildMenu();
    placing = { kind: cfg.kind, animal: cfg.animal || null, wild: cfg.wild || null, x: 0, z: 0, ready: false };
    stage.classList.add('placing');
    placeRing.visible = placeInner.visible = true;
    const sc = cfg.kind === 'logs' ? 1
      : cfg.kind === 'wild' ? ((WILDS[cfg.wild] || WILDS.wolf).ring || 1.3)
      : ({ cow: 1.45, chicken: 0.62, dog: 0.74, cat: 0.6, duck: 0.56 })[cfg.animal] || 1;
    placeRing.scale.setScalar(sc); placeInner.scale.setScalar(sc);
    const spot = resolveSpawn(rig.focus.tx, rig.focus.tz, placing.kind, placing.animal, placing.wild) || resolveSpawn(3.5, 5.5, placing.kind, placing.animal, placing.wild);
    if (spot) { placing.x = spot.x; placing.z = spot.z; placing.ready = true; placeGhost(spot.x, spot.z, spot.groundY); }
    updatePlaceHint(true);
    updatePowersHud();
    return true;
  }
  function cancelPlacement() {
    if (!placing) return;
    placing = null;
    placeRing.visible = placeInner.visible = false;
    stage.classList.remove('placing');
    updatePlaceHint(true);
    updatePowersHud();
  }
  function confirmPlacement() {
    if (!placing || !placing.ready || mode !== 'god') return false;
    const p = placing;
    const key = p.kind === 'logs' ? 'timber' : p.kind === 'wild' ? 'wild' : 'cattle';
    const ok = castAbility(key, { at: { x: p.x, z: p.z }, animal: p.animal || undefined, wild: p.wild || undefined });
    cancelPlacement();
    return ok;
  }

  // Pointer handling for placement: capture phase on the stage. A left press places; any
  // other mouse button is left alone so right-drag still orbits (and middle-drag pans) the
  // camera while the ghost ring keeps following the pointer. Only Esc cancels placement.
  stage.addEventListener('pointerdown', (e) => {
    if (!placing) { if (animalMenuOpen) closeAnimalMenu(); if (weatherMenuOpen) closeWeatherMenu(); if (wildMenuOpen) closeWildMenu(); if (faithPanelOpen) setFaithPanel(false); return; }
    if (e.pointerType === 'mouse' && e.button !== 0) return; // right/middle: camera orbit/pan keeps working
    e.stopPropagation();
    e.preventDefault();
    placeGhostFromEvent(e);
    if (placing && placing.ready) confirmPlacement();
  }, true);
  window.addEventListener('pointermove', (e) => { if (placing) placeGhostFromEvent(e); });

  // ---- Spawn Animals: the small arrow is a dropdown that picks Goat / Chicken / Cow ----
  let animalMenuOpen = false;
  let selectedAnimal = 'goat';
  // the animal's face icon: the very same line-art face drawn on the Spawn Animals button,
  // reused in each dropdown entry (so the list reads as faces, not name initials)
  const ANIMAL_FACE = {};
  for (const k of ANIMAL_ORDER) {
    const src = abilityBtns.cattle && abilityBtns.cattle.querySelector('.ico-' + k);
    if (src) ANIMAL_FACE[k] = src.outerHTML.replace(/class="[^"]*"/, 'class="ao-face"').replace(/width="\d+"\s+height="\d+"/, 'width="18" height="18"');
  }
  function renderAnimalMenu() {
    if (!animalMenuEl) return;
    animalMenuEl.innerHTML = '';
    for (const k of ANIMAL_ORDER) {
      const a = ANIMALS[k];
      const btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'animal-opt'; btn.dataset.animal = k; btn.setAttribute('role', 'menuitemradio');
      btn.innerHTML = `<span class="ao-icon" aria-hidden="true">${ANIMAL_FACE[k] || ''}</span><span class="ao-text"><b>${a.name}</b><em>${a.cost} pts</em></span><span class="ao-state"></span>`;
      animalMenuEl.appendChild(btn);
    }
  }
  /** Reflect the chosen animal on the Spawn Animals button (icon + aria) and its arrow. */
  function syncAnimalButton() {
    const a = ANIMALS[selectedAnimal] || ANIMALS.goat;
    const b = abilityBtns.cattle;
    if (b) b.dataset.animal = a.key;
    // the little cost icon on the Spawn Animals button always shows the selected animal's cost
    if (cattleCostEl) {
      const txt = String(a.cost);
      if (cattleCostEl.textContent !== txt) cattleCostEl.textContent = txt;
      cattleCostEl.title = `${a.name} costs ${a.cost} Faith Points`;
    }
    if (b) b.setAttribute('data-cost', String(a.cost));
    if (animalPickBtn) {
      animalPickBtn.title = `Choose which animal to spawn — now ${a.name}`;
      animalPickBtn.setAttribute('aria-label', `Choose which animal to spawn — now ${a.name}`);
      animalPickBtn.setAttribute('aria-expanded', animalMenuOpen ? 'true' : 'false');
      animalPickBtn.classList.toggle('open', animalMenuOpen);
    }
  }
  function updateAnimalMenu() {
    if (!animalMenuEl) return;
    const open = animalMenuOpen && mode === 'god' && !sim.cutsceneActive && !placing;
    if (animalMenuEl.classList.contains('on') !== open) {
      animalMenuEl.classList.toggle('on', open);
      animalMenuEl.setAttribute('aria-hidden', open ? 'false' : 'true');
    }
    if (animalPickBtn) {
      animalPickBtn.classList.toggle('open', open);
      animalPickBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }
    if (!animalMenuEl.classList.contains('on')) return;
    for (const btn of animalMenuEl.querySelectorAll('.animal-opt')) {
      const k = btn.dataset.animal; const a = ANIMALS[k];
      const locked = !faith.isUnlocked('cattle') || !faith.isUnlocked(a.unlock);
      const sel = k === selectedAnimal;
      btn.classList.toggle('locked', locked);
      btn.classList.toggle('selected', sel && !locked);
      btn.setAttribute('aria-checked', sel && !locked ? 'true' : 'false');
      const tier = TIERS.find((t) => t.unlocks.includes(a.unlock));
      const st = btn.querySelector('.ao-state');
      const txt = locked ? `Faith ${tier ? tier.at : '?'}` : sel ? 'In use' : 'Choose';
      if (st.textContent !== txt) st.textContent = txt;
      const em = btn.querySelector('em');
      const home = a.shed === 'coop' ? 'needs a coop' : 'needs a shed';
      const sub = locked
        ? `${a.cost} pts · unlocks at Faith ${tier ? tier.at : '?'} (${tier ? tier.name : ''})`
        : a.pet ? `${a.cost} pts · pet · ${home}`
        : `${a.cost} pts · ${a.produces} · ${home}`;
      if (em.textContent !== sub) em.textContent = sub;
    }
  }
  function toggleAnimalMenu() { animalMenuOpen = !animalMenuOpen; if (animalMenuOpen) { weatherMenuOpen = false; updateWeatherMenu(); syncWeatherButton(); if (wildMenuOpen) closeWildMenu(); } updateAnimalMenu(); syncAnimalButton(); }
  function closeAnimalMenu() { if (animalMenuOpen) { animalMenuOpen = false; updateAnimalMenu(); syncAnimalButton(); } }
  function closeAllMenus() { closeAnimalMenu(); closeWeatherMenu(); }
  /**
   * Pick which animal Spawn Animals drops (only animals whose tier is unlocked).
   * Picking from the dropdown (autoStart, the default) also counts as pressing the
   * Spawn Animals button: placement starts straight away — one click fewer.
   * `autoStart: false` only changes the selection (used by the setAnimal test helper).
   */
  function chooseAnimal(k, { autoStart = true } = {}) {
    const a = ANIMALS[k];
    if (!a) return false;
    if (!faith.isUnlocked('cattle') || !faith.isUnlocked(a.unlock)) {
      if (powersEl) { powersEl.classList.remove('deny'); void powersEl.offsetWidth; powersEl.classList.add('deny'); }
      const tier = TIERS.find((t) => t.unlocks.includes(a.unlock));
      flashPreach(`${a.plural} are still locked — reach Faith ${tier ? tier.at : '?'}`, true);
      return false;
    }
    selectedAnimal = k;
    syncAnimalButton();
    closeAnimalMenu();
    closeWeatherMenu();
    closeWildMenu();
    updatePowersHud();
    if (autoStart) {
      // same flow as pressing the Spawn Animals button (checks cost/cooldown, then the
      // golden placement ring appears; if it cannot be cast the reason is flashed)
      uiAbilityClick('cattle');
    } else {
      flashPreach(`Spawn Animals will now bring a ${a.name.toLowerCase()} (${a.cost} pts)`, false);
    }
    return true;
  }
  if (animalMenuEl) {
    animalMenuEl.addEventListener('click', (e) => {
      const btn = e.target.closest && e.target.closest('.animal-opt'); if (!btn) return;
      chooseAnimal(btn.dataset.animal);
    });
  }
  if (animalPickBtn) {
    animalPickBtn.addEventListener('click', (e) => {
      e.preventDefault(); e.stopPropagation();
      if (!faith.isUnlocked('cattle')) return;
      toggleAnimalMenu();
    });
  }
  renderAnimalMenu();

  // ---- Weather: Rain / Sunbeam / Storm share one HUD button with a dropdown tab ----
  let weatherMenuOpen = false;
  let selectedWeather = 'rain';
  const WEATHER_FACE = {};
  for (const k of WEATHER_ORDER) {
    const src = abilityBtns.weather && abilityBtns.weather.querySelector('.w-' + k);
    if (src) WEATHER_FACE[k] = src.outerHTML.replace(/class="[^"]*"/, 'class="w-face"');
  }
  function firstUnlockedWeather() {
    return WEATHER_ORDER.find((k) => faith.isUnlocked(k)) || 'rain';
  }
  function renderWeatherMenu() {
    if (!weatherMenuEl) return;
    weatherMenuEl.innerHTML = '';
    for (const k of WEATHER_ORDER) {
      const ab = ABILITIES[k];
      const btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'animal-opt weather-opt'; btn.dataset.weather = k; btn.setAttribute('role', 'menuitemradio');
      btn.innerHTML = `<span class="ao-icon w-ico" aria-hidden="true">${WEATHER_FACE[k] || ''}</span><span class="ao-text"><b>${ab.name}</b><em>${ab.cost} pts · rests ${ab.cooldown}s</em></span><span class="ao-state"></span>`;
      weatherMenuEl.appendChild(btn);
    }
  }
  /** Reflect the chosen sky on the single Weather button (icon, cost, aria) and its arrow. */
  function syncWeatherButton() {
    const ab = ABILITIES[selectedWeather] || ABILITIES.rain;
    const b = abilityBtns.weather;
    if (b) b.dataset.weather = selectedWeather;
    if (weatherCostEl) {
      const txt = String(ab.cost);
      if (weatherCostEl.textContent !== txt) weatherCostEl.textContent = txt;
      weatherCostEl.title = `${ab.name} costs ${ab.cost} Faith Points`;
    }
    if (weatherPickBtn) {
      weatherPickBtn.title = `Choose the weather — now ${ab.name}`;
      weatherPickBtn.setAttribute('aria-label', `Choose the weather — now ${ab.name}`);
      weatherPickBtn.setAttribute('aria-expanded', weatherMenuOpen ? 'true' : 'false');
      weatherPickBtn.classList.toggle('open', weatherMenuOpen);
    }
  }
  function updateWeatherMenu() {
    if (!weatherMenuEl) return;
    const open = weatherMenuOpen && mode === 'god' && !sim.cutsceneActive && !placing;
    if (weatherMenuEl.classList.contains('on') !== open) {
      weatherMenuEl.classList.toggle('on', open);
      weatherMenuEl.setAttribute('aria-hidden', open ? 'false' : 'true');
    }
    if (weatherPickBtn) {
      weatherPickBtn.classList.toggle('open', open);
      weatherPickBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }
    if (!weatherMenuEl.classList.contains('on')) return;
    for (const btn of weatherMenuEl.querySelectorAll('.weather-opt')) {
      const k = btn.dataset.weather; const ab = ABILITIES[k];
      const locked = !faith.isUnlocked(k);
      const sel = k === selectedWeather;
      btn.classList.toggle('locked', locked);
      btn.classList.toggle('selected', sel && !locked);
      btn.setAttribute('aria-checked', sel && !locked ? 'true' : 'false');
      const st = btn.querySelector('.ao-state');
      const txt = locked ? `Faith ${lockTierFor(k) ? lockTierFor(k).at : '?'}` : sel ? 'In use' : 'Cast';
      if (st.textContent !== txt) st.textContent = txt;
      const em = btn.querySelector('em');
      const tier = lockTierFor(k);
      const sub = locked
        ? `${ab.cost} pts · unlocks at Faith ${tier ? tier.at : '?'} (${tier ? tier.name : ''})`
        : `${ab.cost} pts · rests ${ab.cooldown}s`;
      if (em.textContent !== sub) em.textContent = sub;
    }
  }
  function toggleWeatherMenu() {
    weatherMenuOpen = !weatherMenuOpen;
    if (weatherMenuOpen) {
      if (animalMenuOpen) { animalMenuOpen = false; updateAnimalMenu(); syncAnimalButton(); }
      if (wildMenuOpen) closeWildMenu();
    }
    updateWeatherMenu(); syncWeatherButton();
  }
  function closeWeatherMenu() { if (weatherMenuOpen) { weatherMenuOpen = false; updateWeatherMenu(); syncWeatherButton(); } }
  /**
   * Pick which sky the Weather button casts (only unlocked ones). Picking from the
   * dropdown casts it straight away; `autoStart: false` only changes the selection.
   */
  function chooseWeather(k, { autoStart = true } = {}) {
    const ab = ABILITIES[k];
    if (!ab) return false;
    if (!faith.isUnlocked(k)) {
      if (powersEl) { powersEl.classList.remove('deny'); void powersEl.offsetWidth; powersEl.classList.add('deny'); }
      const tier = lockTierFor(k);
      flashPreach(`${ab.name} is still locked — reach Faith ${tier ? tier.at : '?'}`, true);
      return false;
    }
    selectedWeather = k;
    syncWeatherButton();
    closeWeatherMenu();
    closeAnimalMenu();
    closeWildMenu();
    updatePowersHud();
    if (autoStart) uiAbilityClick('weather');
    else flashPreach(`Weather will now cast ${ab.name} (${ab.cost} pts)`, false);
    return true;
  }
  if (weatherMenuEl) {
    weatherMenuEl.addEventListener('click', (e) => {
      const btn = e.target.closest && e.target.closest('.weather-opt'); if (!btn) return;
      chooseWeather(btn.dataset.weather);
    });
  }
  if (weatherPickBtn) {
    weatherPickBtn.addEventListener('click', (e) => {
      e.preventDefault(); e.stopPropagation();
      if (!WEATHER_ORDER.some((k) => faith.isUnlocked(k))) return;
      toggleWeatherMenu();
    });
  }
  renderWeatherMenu();
  syncWeatherButton();


  // ---- Wild Animals: one HUD button with a dropdown of wolves & bears (Tier VI) ----
  let wildMenuOpen = false;
  let selectedWild = 'wolf';
  const WILD_FACE = {};
  for (const [k, cls] of [['wolf', 'wf-wolf'], ['bear', 'wf-bear']]) {
    const src = abilityBtns.wild && abilityBtns.wild.querySelector('.' + cls);
    if (src) WILD_FACE[k] = src.outerHTML.replace(/class="[^"]*"/, 'class="ao-face"').replace(/width="\d+"\s+height="\d+"/, 'width="19" height="19"');
  }
  function renderWildMenu() {
    if (!wildMenuEl) return;
    wildMenuEl.innerHTML = '';
    for (const k of WILD_ORDER) {
      const w = WILDS[k];
      const btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'animal-opt wild-opt'; btn.dataset.wild = k; btn.setAttribute('role', 'menuitemradio');
      btn.innerHTML = `<span class="ao-icon" aria-hidden="true">${WILD_FACE[k === 'wolf' ? 'wolf' : 'bear'] || ''}</span><span class="ao-text"><b>${w.label}</b><em>${w.cost} pts · hunts villagers &amp; beasts</em></span><span class="ao-state"></span>`;
      wildMenuEl.appendChild(btn);
    }
  }
  /** Reflect the chosen beast on the Wild Animals button (icon, cost, aria) and its arrow. */
  function syncWildButton() {
    const w = WILDS[selectedWild] || WILDS.wolf;
    const b = abilityBtns.wild;
    if (b) { b.dataset.wild = w.key; b.dataset.wildType = w.key === 'wolf' ? 'wolf' : 'bear'; }
    if (wildCostEl) {
      const txt = String(w.cost);
      if (wildCostEl.textContent !== txt) wildCostEl.textContent = txt;
      wildCostEl.title = `${w.label} costs ${w.cost} Faith Points`;
    }
    if (wildPickBtn) {
      wildPickBtn.title = `Choose which wild animal to loose — now ${w.label}`;
      wildPickBtn.setAttribute('aria-label', `Choose which wild animal to loose — now ${w.label}`);
      wildPickBtn.setAttribute('aria-expanded', wildMenuOpen ? 'true' : 'false');
      wildPickBtn.classList.toggle('open', wildMenuOpen);
    }
  }
  function updateWildMenu() {
    if (!wildMenuEl) return;
    const open = wildMenuOpen && mode === 'god' && !sim.cutsceneActive && !placing;
    if (wildMenuEl.classList.contains('on') !== open) {
      wildMenuEl.classList.toggle('on', open);
      wildMenuEl.setAttribute('aria-hidden', open ? 'false' : 'true');
    }
    if (wildPickBtn) {
      wildPickBtn.classList.toggle('open', open);
      wildPickBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }
    if (!wildMenuEl.classList.contains('on')) return;
    const tier = lockTierFor('wild');
    const unlocked = faith.isUnlocked('wild');
    for (const btn of wildMenuEl.querySelectorAll('.wild-opt')) {
      const k = btn.dataset.wild; const w = WILDS[k];
      const sel = k === selectedWild;
      btn.classList.toggle('locked', !unlocked);
      btn.classList.toggle('selected', sel && unlocked);
      btn.setAttribute('aria-checked', sel && unlocked ? 'true' : 'false');
      const st = btn.querySelector('.ao-state');
      const txt = !unlocked ? `Faith ${tier ? tier.at : '?'}` : sel ? 'In use' : 'Loose';
      if (st.textContent !== txt) st.textContent = txt;
      const em = btn.querySelector('em');
      const sub = !unlocked ? `${w.cost} pts · unlocks at Faith ${tier ? tier.at : '?'} (${tier ? tier.name : ''})` : `${w.cost} pts · hunts villagers & beasts`;
      if (em.textContent !== sub) em.textContent = sub;
    }
  }
  function toggleWildMenu() {
    wildMenuOpen = !wildMenuOpen;
    if (wildMenuOpen) {
      if (animalMenuOpen) { animalMenuOpen = false; updateAnimalMenu(); syncAnimalButton(); }
      if (weatherMenuOpen) { weatherMenuOpen = false; updateWeatherMenu(); syncWeatherButton(); }
    }
    updateWildMenu(); syncWildButton();
  }
  function closeWildMenu() { if (wildMenuOpen) { wildMenuOpen = false; updateWildMenu(); syncWildButton(); } }
  /**
   * Pick which wild animal Wild Animals looses (only once Tier VI is unlocked).
   * Picking from the dropdown also starts placement straight away; `autoStart: false`
   * only changes the selection (used by the setWild test helper).
   */
  function chooseWild(k, { autoStart = true } = {}) {
    const w = WILDS[k];
    if (!w) return false;
    if (!faith.isUnlocked('wild')) {
      if (powersEl) { powersEl.classList.remove('deny'); void powersEl.offsetWidth; powersEl.classList.add('deny'); }
      const tier = lockTierFor('wild');
      flashPreach(`Wild Animals are still locked — reach Faith ${tier ? tier.at : '?'}`, true);
      return false;
    }
    selectedWild = k;
    syncWildButton();
    closeWildMenu();
    closeAnimalMenu();
    closeWeatherMenu();
    updatePowersHud();
    if (autoStart) {
      uiAbilityClick('wild');
    } else {
      flashPreach(`Wild Animals will now loose a ${w.noun} (${w.cost} pts)`, false);
    }
    return true;
  }
  if (wildMenuEl) {
    wildMenuEl.addEventListener('click', (e) => {
      const btn = e.target.closest && e.target.closest('.wild-opt'); if (!btn) return;
      chooseWild(btn.dataset.wild);
    });
  }
  if (wildPickBtn) {
    wildPickBtn.addEventListener('click', (e) => {
      e.preventDefault(); e.stopPropagation();
      if (!faith.isUnlocked('wild')) return;
      toggleWildMenu();
    });
  }
  renderWildMenu();
  syncWildButton();

  // ---- Faith progression panel: click the Faith card to see the whole road ----
  let faithPanelOpen = false;
  const UNLOCK_TITLE = (k) => {
    if (k === 'timber') return 'Spawn Resources — three logs (12 pts)';
    if (k === 'cattle') return 'Spawn Animals — Goat · Dog · Cat · Duck (8–14 pts)';
    if (k === 'wild') return 'Wild Animals — Gray Wolf · Black Bear · Brown Bear · Grizzly · Cave Bear (18–40 pts)';
    if (ANIMALS[k]) return `${ANIMALS[k].name} (${ANIMALS[k].cost} pts)`;
    if (ABILITIES[k]) return `${ABILITIES[k].name} (${ABILITIES[k].cost} pts)`;
    return k;
  };
  function renderFaithPanel() {
    if (!faithPanelEl || !fpListEl) return;
    const st = faith.state;
    const fShow = Math.floor(st.faith + 1e-6);
    const nextTier = TIERS.find((t) => t.n > st.tier);
    if (fpTitleEl) fpTitleEl.textContent = tierNameFor(st.tier);
    if (fpSubEl) fpSubEl.textContent = nextTier
      ? `Faith ${fShow} — ${Math.max(0, Math.ceil(nextTier.at - st.faith))} more to Tier ${nextTier.roman} · ${nextTier.name}. Tiers are kept for good.`
      : `Faith ${fShow} — every tier reached; the vale is yours.`;
    fpListEl.innerHTML = '';
    for (const t of TIERS) {
      const reached = t.n <= st.tier;
      const current = t.n === st.tier;
      const next = t.n === st.tier + 1;
      const li = document.createElement('li');
      li.className = 'fp-tier' + (reached ? ' reached' : '') + (current ? ' current' : '') + (next ? ' next' : '');
      li.dataset.tier = String(t.n);
      const stateTxt = reached ? (current ? 'Here now' : 'Reached') : next ? `${Math.max(0, Math.ceil(t.at - st.faith))} to go` : 'Locked';
      let rows = '';
      for (const k of t.unlocks) {
        const cost = ABILITIES[k] ? ABILITIES[k].cost : ANIMALS[k] ? ANIMALS[k].cost : null;
        rows += `<li class="fp-unlock"><span class="fp-u-dot" aria-hidden="true"></span><span class="fp-u-name">${UNLOCK_TITLE(k)}</span><em>${reached ? 'Unlocked' : cost !== null ? 'Faith ' + t.at : ''}</em></li>`;
      }
      if (!t.unlocks.length && t.line) rows += `<li class="fp-caption">${t.line}</li>`;
      for (const p of (t.planned || [])) {
        rows += `<li class="fp-unlock planned ${p.group || ''}"><span class="fp-u-dot" aria-hidden="true"></span><span class="fp-u-text"><b>${p.label}</b><span>${p.detail}</span></span><em>Planned</em></li>`;
      }
      li.innerHTML = `
        <div class="fp-rail"><span class="fp-roman">${t.roman}</span><span class="fp-node" aria-hidden="true"></span></div>
        <div class="fp-body">
          <div class="fp-row1"><b class="fp-name">${t.name}</b><span class="fp-at">Faith ${t.at}</span><span class="fp-state">${stateTxt}</span></div>
          <ul class="fp-unlocks">${rows}</ul>
        </div>`;
      fpListEl.appendChild(li);
    }
    if (fpFootEl) fpFootEl.innerHTML = '<b>On the horizon</b> · planned unlocks for the tiers ahead (spells and extinct creatures are not in the valley yet).';
  }
  function setFaithPanel(open) {
    faithPanelOpen = !!open;
    if (faithPanelEl) {
      faithPanelEl.hidden = !faithPanelOpen;
      faithPanelEl.classList.toggle('on', faithPanelOpen);
    }
    if (faithBoxEl) faithBoxEl.setAttribute('aria-expanded', faithPanelOpen ? 'true' : 'false');
    if (faithPanelOpen) {
      closeAnimalMenu(); closeWeatherMenu(); closeWildMenu();
      renderFaithPanel();
    }
  }
  function toggleFaithPanel() { setFaithPanel(!faithPanelOpen); }
  if (faithBoxEl) {
    faithBoxEl.addEventListener('click', (e) => { e.preventDefault(); toggleFaithPanel(); });
    faithBoxEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleFaithPanel(); }
    });
  }
  if (faithCloseEl) faithCloseEl.addEventListener('click', (e) => { e.stopPropagation(); setFaithPanel(false); });

  function checkCast(key, animalKey = null, wildKey = null) {
    const ab = ABILITIES[key];
    if (!ab) return { ok: false, reason: 'unknown' };
    if (sim.cutsceneActive || !hud.classList.contains('visible')) return { ok: false, reason: 'inactive' };
    if (!faith.isUnlocked(key)) return { ok: false, reason: 'locked' };
    let cost = ab.cost;
    if (key === 'cattle') {
      const a = ANIMALS[animalKey || selectedAnimal] || ANIMALS.goat;
      if (!faith.isUnlocked(a.unlock)) return { ok: false, reason: 'locked' };
      cost = a.cost;
    } else if (key === 'wild') {
      const w = WILDS[wildKey || selectedWild] || WILDS.wolf;
      cost = w.cost;
    }
    if (abilityCd[key] > 0.05) return { ok: false, reason: 'cooldown', left: abilityCd[key] };
    if (faith.state.points < cost) return { ok: false, reason: 'points', cost };
    return { ok: true, cost, animalKey: key === 'cattle' ? (animalKey || selectedAnimal) : null, wildKey: key === 'wild' ? (wildKey || selectedWild) : null };
  }

  /** Spawn an animal; whoever is within sight of the spot claims it, otherwise it is a stray. */
  function spawnAnimalAt(animalKey, x, z) {
    const a = ANIMALS[animalKey] || ANIMALS.goat;
    let g = null;
    if (Number.isFinite(x) && Number.isFinite(z)) g = cattle.spawnAnimal(a.key, x, z);
    else g = cattle.spawn(1, a.key)[0] || null;
    if (!g) return null;
    const owner = nearestClaimant(g.pos.x, g.pos.z, CLAIM_SIGHT, false);
    if (owner) claimAnimal(g, owner, true);
    return g;
  }

  /** Spend & unleash an ability. `opts.at` places resources/animals at a chosen spot immediately. */
  function castAbility(key, opts = {}) {
    const ab = ABILITIES[key];
    if (!ab) return false;
    const chk = checkCast(key, key === 'cattle' ? (opts.animal || selectedAnimal) : null, key === 'wild' ? (opts.wild || selectedWild) : null);
    if (!chk.ok) {
      if (powersEl && (chk.reason === 'points' || chk.reason === 'cooldown' || chk.reason === 'locked')) {
        powersEl.classList.remove('deny'); void powersEl.offsetWidth; powersEl.classList.add('deny');
      }
      if (chk.reason === 'cooldown') flashPreach(`${ab.name} is resting — ready in ${Math.ceil(chk.left)}s`, true);
      else if (chk.reason === 'points') {
        const what = key === 'cattle' ? `Spawn Animals: ${(ANIMALS[opts.animal || selectedAnimal] || ANIMALS.goat).name}`
          : key === 'wild' ? `Wild Animals: ${(WILDS[opts.wild || selectedWild] || WILDS.wolf).label}` : ab.name;
        flashPreach(`${what} needs ${chk.cost} Faith Points — you have ${Math.floor(faith.state.points)}`, true);
      }
      else if (chk.reason === 'locked') {
        const selA = ANIMALS[opts.animal || selectedAnimal] || ANIMALS.goat;
        const selW = WILDS[opts.wild || selectedWild] || WILDS.wolf;
        const lt = key === 'cattle' ? TIERS.find((t) => t.unlocks.includes(selA.unlock)) : lockTierFor(key);
        flashPreach(`${key === 'cattle' ? selA.plural : key === 'wild' ? selW.plural || selW.label : ab.name} locked — reach Faith ${lt ? lt.at : '?'}`, true);
      }
      updatePowersHud();
      return false;
    }
    let at = null;
    if ((key === 'timber' || key === 'cattle' || key === 'wild') && opts.at && Number.isFinite(opts.at.x) && Number.isFinite(opts.at.z)) {
      at = resolveSpawn(opts.at.x, opts.at.z, key === 'timber' ? 'logs' : key === 'wild' ? 'wild' : 'animal', key === 'cattle' ? chk.animalKey : null, key === 'wild' ? chk.wildKey : null);
      if (!at) { flashPreach('Nothing can be placed there', true); return false; }
    }
    // pay
    faith.state.points = Math.max(0, faith.state.points - chk.cost);
    faith.state.lastSpend = 0.9;
    abilityCd[key] = key === 'cattle' ? ANIMALS[chk.animalKey].cooldown : key === 'wild' ? (WILDS[chk.wildKey] || WILDS.wolf).cooldown : ab.cooldown;

    const b = abilityButtonFor(key);
    if (b) {
      // NOTE: never use the class 'flash' here — that is the full-screen bloom overlay
      b.classList.remove('pulse'); void b.offsetWidth; b.classList.add('pulse');
      clearTimeout(b._pulseT); b._pulseT = setTimeout(() => b.classList.remove('pulse'), 620);
    }
    if (key === 'timber') {
      homestead.spawnLogs(3, [{ x: follower.pos.x, z: follower.pos.z, r: 0.9 }], at ? { x: at.x, z: at.z } : null);
    } else if (key === 'cattle') {
      spawnAnimalAt(chk.animalKey, at ? at.x : NaN, at ? at.z : NaN);
    } else if (key === 'wild') {
      const w = WILDS[chk.wildKey] || WILDS.wolf;
      const g = wilds.spawnAt(w.key, at ? at.x : (Number.isFinite(rig.focus.tx) ? rig.focus.tx : 8), at ? at.z : (Number.isFinite(rig.focus.tz) ? rig.focus.tz : 8));
      if (g) flashPreach(`A ${w.noun} drops into the valley — it will hunt villagers and their animals`, false);
    } else if (key === 'rain') {
      weather.cast('rain');
      follower.devotion = clamp(follower.devotion + 0.01, 0, 1);
    } else if (key === 'sunbeam') {
      weather.cast('sunbeam');
      follower.devotion = clamp(follower.devotion + 0.03, 0, 1);
    } else if (key === 'storm') {
      weather.cast('storm');
    }
    // the whole village sees (or feels) the miracle — hearts move toward you
    if (key !== 'wild') npcs.onMiracle(key);
    // …and anyone who was wishing for exactly this sky right now gets their wish at once
    if (key === 'rain' || key === 'sunbeam' || key === 'storm') npcs.onWeather(key, (sim.night || 0) > 0.45);
    if (powersEl) {
      powersEl.classList.remove('spent'); void powersEl.offsetWidth; powersEl.classList.add('spent');
      setTimeout(() => powersEl.classList.remove('spent'), 650);
    }
    updatePowersHud();
    updateGuidance();
    return true;
  }

  /** Button clicks: Resources, Animals and Wild Animals choose a target; Weather casts at once. */
  function uiAbilityClick(key) {
    if (sim.cutsceneActive || !hud.classList.contains('visible')) return;
    if (key === 'weather') key = selectedWeather;
    if (key === 'cattle') {
      const chk = checkCast('cattle', selectedAnimal);
      if (!chk.ok) { castAbility('cattle', { animal: selectedAnimal }); return; }
      if (placing) cancelPlacement();
      closeAnimalMenu(); closeWeatherMenu(); closeWildMenu();
      startPlacement({ kind: 'animal', animal: selectedAnimal });
      return;
    }
    if (key === 'wild') {
      const chk = checkCast('wild', null, selectedWild);
      if (!chk.ok) { castAbility('wild', { wild: selectedWild }); return; }
      if (placing && placing.kind === 'wild' && placing.wild === selectedWild) { cancelPlacement(); return; }
      if (placing) cancelPlacement();
      closeAnimalMenu(); closeWeatherMenu(); closeWildMenu();
      startPlacement({ kind: 'wild', wild: selectedWild });
      return;
    }
    if (key === 'timber') {
      const chk = checkCast('timber');
      if (!chk.ok) { castAbility('timber'); return; }
      if (placing && placing.kind === 'logs') { cancelPlacement(); return; }
      closeWeatherMenu(); closeWildMenu();
      startPlacement({ kind: 'logs' });
      return;
    }
    if (placing) cancelPlacement();
    closeAnimalMenu();
    closeWeatherMenu();
    closeWildMenu();
    castAbility(key);
  }

  // ---------------- follower switcher (‹ ›), favourites, locate, and on-foot greetings ----------------
  /** Every follower, Mira first — the list the ‹ › arrows cycle through. */
  function followerList() { return believers(); }

  /** The follower the top-left card is showing (selection, or Mira). */
  function currentFollower() {
    return selected && selected.isFollower ? selected : follower;
  }

  // ---- favourites: villagers, Mira and every creature can be starred ----
  // Starred folk float a small golden star over their name, show up in the card's
  // "Favourites" tab, and — if their heart has been read — their current wish is
  // shown there even while they sleep inside a hut at night.
  let cardMode = 'followers';        // 'followers' | 'favourites'
  let favCursor = 0;

  function favouriteList() {
    const list = [];
    if (follower && follower.isFollower && follower.favourite) list.push(follower);
    for (const n of npcs.npcs) if (!n.isDead && n.favourite) list.push(n);
    for (const g of cattle.goats) if (g.favourite) list.push(g);
    for (const g of wilds.wilds) if (g.favourite) list.push(g);
    return list;
  }

  function currentFavourite(list = favouriteList()) {
    if (!list.length) return null;
    if (selected && list.includes(selected)) return selected;
    if (favCursor >= list.length || favCursor < 0) favCursor = 0;
    return list[favCursor];
  }

  /** The agent the top-left card is describing (follower / selected follower, or a favourite). */
  function cardAgent() {
    return cardMode === 'favourites' ? currentFavourite() : currentFollower();
  }

  /** One-line wish for the card — only when the heart is open (or revealed by paying for it). */
  function wishLineFor(agent) {
    if (!agent || agent.isAnimal || agent === follower) return '';
    const info = agent.getInfo ? agent.getInfo() : null;
    if (!info) return '';
    if (!info.revealed) return `Wish hidden — read their heart (${INSIGHT_COST} Faith Points).`;
    if (!info.desire) return info.isFollower ? '' : 'No wish right now.';
    const di = info.desireInfo || describeDesire(info.desire);
    if (!di) return '';
    const ttl = di.timed ? ` · fades in ${Math.max(0, Math.ceil(info.desire.ttl || 0))}s` : '';
    return `Wishes: ${di.title}${ttl}`;
  }

  function focusOn(agent) {
    if (!agent || !agent.pos || mode !== 'god' || sim.cutsceneActive || sim.hold) return false;
    rig.setFocus(agent.pos.x, agent.pos.z);
    // if the camera is very far out, come in a little so the figure is easy to see
    if (rig.state.tDist > 21) rig.setView(rig.state.tAz, Math.min(Math.max(rig.state.tEl, 0.3), 0.5), 18);
    // locate also locks the god camera on to them: it follows as they walk until the
    // player takes the camera back with WASD/arrows or a mouse/touch drag
    rig.setFollow(agent);
    return true;
  }

  /** Move the god's eye to whoever the card is showing (F key / Locate button). */
  function locateCurrent() {
    const t = cardAgent();
    if (!t) return false;
    if (selected !== t) selectAgent(t);
    return focusOn(t);
  }

  /** ‹ › : step through the followers and select them. */
  function cycleFollower(dir = 1) {
    if (mode !== 'god' || sim.cutsceneActive) return false;
    const list = followerList();
    if (!list.length) return false;
    const cur = currentFollower();
    let i = list.indexOf(cur);
    if (i < 0) i = 0;
    const next = list[(i + dir + list.length) % list.length];
    if (next && next !== cur) {
      selectAgent(next);
    }
    return true;
  }

  /** ‹ › in Favourites mode: step through starred villagers, Mira and creatures. */
  function cycleFavourite(dir = 1) {
    if (mode !== 'god' || sim.cutsceneActive) return false;
    const list = favouriteList();
    if (!list.length) return false;
    const cur = currentFavourite(list);
    let i = list.indexOf(cur);
    if (i < 0) i = 0;
    const next = list[(i + dir + list.length) % list.length];
    favCursor = list.indexOf(next);
    if (next && next !== selected) selectAgent(next);
    else updatePowersHud();
    return true;
  }

  function cycleCard(dir = 1) {
    return cardMode === 'favourites' ? cycleFavourite(dir) : cycleFollower(dir);
  }

  /** Switch the top-left card between Followers and Favourites. */
  function setCardMode(next) {
    next = next === 'favourites' ? 'favourites' : 'followers';
    if (next === cardMode) return cardMode;
    cardMode = next;
    favCursor = 0;
    if (cardMode === 'favourites') {
      const list = favouriteList();
      const i = selected ? list.indexOf(selected) : -1;
      favCursor = i >= 0 ? i : 0;
    }
    updatePowersHud(); updateInspector();
    return cardMode;
  }

  /** Star or unstar anyone on screen: villagers, Mira and every creature. */
  function toggleFavourite(agent) {
    if (!agent || typeof agent.setFavourite !== 'function') return false;
    const info = agent.getInfo ? agent.getInfo() : null;
    const nm = info ? info.name : (agent.name || 'They');
    const on = agent.setFavourite(!agent.favourite);
    if (on) {
      const list = favouriteList();
      favCursor = Math.max(0, list.indexOf(agent));
      flashPreach(`${nm} is now a favourite — look for the star above their head`, false);
    } else {
      flashPreach(`${nm} is no longer a favourite`, false);
    }
    uiCache.fav = null;
    updateInspector(); updatePowersHud();
    return on;
  }

  if (followerPrevEl) followerPrevEl.addEventListener('click', () => { cycleCard(-1); followerPrevEl.blur(); });
  if (followerNextEl) followerNextEl.addEventListener('click', () => { cycleCard(1); followerNextEl.blur(); });
  if (followerLocateEl) followerLocateEl.addEventListener('click', () => { locateCurrent(); followerLocateEl.blur(); });
  if (inspLocateEl) inspLocateEl.addEventListener('click', () => { if (selected) focusOn(selected); inspLocateEl.blur(); });
  if (cardTabFollowersEl) cardTabFollowersEl.addEventListener('click', () => { setCardMode('followers'); cardTabFollowersEl.blur(); });
  if (cardTabFavouritesEl) cardTabFavouritesEl.addEventListener('click', () => { setCardMode('favourites'); cardTabFavouritesEl.blur(); });
  if (inspFavEl) inspFavEl.addEventListener('click', () => { if (selected) toggleFavourite(selected); inspFavEl.blur(); });

  /** On foot: E greets the nearest person (they cheer back) or pets the nearest animal. */
  let greetHintAt = 0;
  function avatarInteract() {
    if (mode !== 'avatar' || sim.cutsceneActive) return false;
    const ax = avatar.pos.x, az = avatar.pos.z;
    // the village stall: E opens the buy/sell window when a shopkeeper is behind the counter
    const dShop = Math.min(Math.hypot(ax - SHOP.customer.x, az - SHOP.customer.z), Math.hypot(ax - SHOP.x, az - SHOP.z));
    if (dShop < 3.4) {
      const keeper = npcs.keeperAtStall(sim.tod);
      if (keeper) { openShopModal(keeper); return true; }
      const shop = village && village.shop;
      flashPreach(shop && shop.abandoned ? 'The shop is abandoned — nobody is behind the counter'
        : (SHOP.isOpen(sim.tod) ? 'The shopkeeper is not at the stall right now' : 'The stall is closed for the night — it opens at 08:00'), true);
      return true;
    }
    // a person first
    let bestP = null, bd = 2.7;
    for (const p of [follower, ...npcs.npcs]) {
      if (!p || p.isDead || !p.group || p.group.visible === false || p.held || p.falling) continue;
      const d = Math.hypot(p.pos.x - ax, p.pos.z - az);
      if (d < bd) { bd = d; bestP = p; }
    }
    if (bestP) {
      const r = bestP.greet ? bestP.greet(ax, az, sim.time) : { ok: false };
      if (r.ok) {
        flashPreach(bestP.isFollower ? `${bestP.name} stops what they are doing and waves back` : `${bestP.name} stops and waves hello`, false);
      } else if (r.cooling) {
        flashPreach(`${bestP.name} already said hello — give them a moment`, false);
      } else if (r.reason === 'asleep') {
        flashPreach(`${bestP.name} is fast asleep — leave them be`, false);
      } else if (r.reason === 'sheltering') {
        flashPreach(`${bestP.name} is sheltering from the weather`, false);
      } else {
        flashPreach(`${bestP.name} can't stop right now`, true);
      }
      return true;
    }
    // otherwise an animal
    const g = cattle.nearestAny ? cattle.nearestAny(ax, az, 2.3) : null;
    if (g) {
      cattle.pet(g, ax, az);
      flashPreach(`You greet the ${g.kindName || 'goat'} — it stops, turns to you and calls softly`, false);
      return true;
    }
    flashPreach('Nobody close enough to greet — walk up to a villager or an animal', true);
    return false;
  }

  // ---------------- HUD: powers panel, guidance, prayer caption ----------------
  const powerCache = { tier: -1, faith: -1, next: '', fill: -1, points: -1, rate: '', pfill: -1, name: '', act: '', dev: -1, wx: '', cd: '', btn: {} };
  const CD_NAME = { timber: 'Resources', cattle: 'Animals', rain: 'Rain', sunbeam: 'Sunbeam', storm: 'Storm', wild: 'Wilds' };
  // ---- top-left switcher card: Followers  /  Favourites (‹ › steps through it) ----
  const cardCache = { tabs: '', name: '', act: '', nav: -1, dev: -1, devLbl: '', wish: '', wishShown: null, devHidden: null };
  function updateFollowCard() {
    if (NO_HUD) return;
    const favs = favouriteList();
    const inFav = cardMode === 'favourites';
    const tabsKey = (inFav ? 'f' : 'o') + favs.length;
    if (cardCache.tabs !== tabsKey) {
      cardCache.tabs = tabsKey;
      if (cardTabFollowersEl) {
        cardTabFollowersEl.classList.toggle('on', !inFav);
        cardTabFollowersEl.setAttribute('aria-selected', !inFav ? 'true' : 'false');
      }
      if (cardTabFavouritesEl) {
        cardTabFavouritesEl.classList.toggle('on', inFav);
        cardTabFavouritesEl.setAttribute('aria-selected', inFav ? 'true' : 'false');
      }
      if (favCountEl) favCountEl.textContent = favs.length ? ` ${favs.length}` : '';
    }
    let nm = '', act = '', nav = 0, navTitle = 'follower';
    let devPct = 0, devTxt = '8%', devLabel = 'Devotion', devHidden = false, wish = '';
    if (!inFav) {
      const shown = currentFollower();
      const totalBelievers = (follower.isFollower ? 1 : 0) + npcs.npcs.filter((n) => n.isFollower).length;
      nm = (selected && selected.isFollower) || totalBelievers > 1
        ? `${shown.name}${totalBelievers > 1 ? ` +${totalBelievers - 1}` : ''}`
        : 'First follower';
      act = shown.isFollower ? shown.activity : 'not yet a believer';
      nav = totalBelievers; navTitle = 'follower';
      devPct = Math.round((shown.isFollower ? shown.devotion : follower.devotion) * 100);
      devTxt = devPct + '%'; devLabel = 'Devotion';
      wish = wishLineFor(shown);
    } else {
      const shown = currentFavourite(favs);
      nav = favs.length; navTitle = 'favourite';
      if (!shown) {
        nm = 'No favourites yet'; act = 'star a villager or creature'; devHidden = true;
      } else {
        const info = shown.getInfo ? shown.getInfo() : null;
        nm = info ? info.name : (shown.name || 'Favourite');
        if (shown.isAnimal) {
          act = info ? info.status : '';
          devHidden = true;
        } else {
          act = shown.activity || (info && info.activity) || '';
          if (shown.isFollower) {
            devPct = Math.round((shown.devotion || 0) * 100); devTxt = devPct + '%'; devLabel = 'Devotion';
          } else if (info && info.revealed) {
            devPct = Math.max(0, Math.min(100, Math.round(info.trust || 0)));
            devTxt = `${devPct} / 100`; devLabel = 'Trust';
          } else {
            devPct = 0; devTxt = '—'; devLabel = 'Trust';
          }
          wish = wishLineFor(shown);
        }
      }
    }
    if (nm !== cardCache.name) { cardCache.name = nm; if (followerNameEl) followerNameEl.textContent = nm; }
    if (act !== cardCache.act) { cardCache.act = act; if (followerActEl) followerActEl.textContent = act; }
    if (nav !== cardCache.nav) {
      cardCache.nav = nav;
      const multi = nav > 1;
      if (followerPrevEl) { followerPrevEl.disabled = !multi; followerPrevEl.title = `Previous ${navTitle}`; followerPrevEl.setAttribute('aria-label', `Previous ${navTitle}`); }
      if (followerNextEl) { followerNextEl.disabled = !multi; followerNextEl.title = `Next ${navTitle}`; followerNextEl.setAttribute('aria-label', `Next ${navTitle}`); }
    }
    if (devHidden !== cardCache.devHidden) {
      cardCache.devHidden = devHidden;
      if (followerDevRowEl) followerDevRowEl.hidden = devHidden;
    }
    if (devLabel !== cardCache.devLbl) { cardCache.devLbl = devLabel; if (devLabelEl) devLabelEl.textContent = devLabel; }
    const devKey = `${devPct}|${devTxt}`;
    if (devKey !== cardCache.dev) {
      cardCache.dev = devKey;
      if (devFillEl) devFillEl.style.width = devPct + '%';
      if (devNumEl) devNumEl.textContent = devTxt;
    }
    if (wish !== cardCache.wish) {
      cardCache.wish = wish;
      if (followerWishEl) {
        followerWishEl.hidden = !wish;
        followerWishEl.textContent = wish;
      }
    }
  }

  function updatePowersHud() {
    if (NO_HUD || !powersEl) return;
    const st = faith.state;
    // ---- avatar health bar, summon button label & sword unlock ----
    avatar.setSword(faith.isUnlocked('wild'));
    const onFoot = (mode === 'avatar' || petrifyHold) && !avatar.downed;
    if (powersEl) powersEl.classList.toggle('walking', onFoot); // god power buttons hidden on foot
    if (avatarHpEl) {
      avatarHpEl.hidden = !onFoot;
      if (onFoot) {
        const pct = Math.round(clamp(avatar.hp / avatar.maxHp, 0, 1) * 100);
        if (avatarHudCache.pct !== pct) {
          avatarHudCache.pct = pct;
          if (avatarHpFillEl) { avatarHpFillEl.style.width = pct + '%'; avatarHpFillEl.classList.toggle('low', pct <= 30); }
        }
        const hpTxt = `${Math.ceil(avatar.hp)} / ${avatar.maxHp}`;
        if (avatarHudCache.hpShown !== hpTxt) { avatarHudCache.hpShown = hpTxt; if (avatarHpNumEl) avatarHpNumEl.textContent = hpTxt; }
      }
    }
    if (modeBtn) {
      if (avatar.downed) {
        const free = sim.time >= avatarFreeAt;
        const can = free || st.points >= AVATAR_SUMMON_COST;
        const rem = Math.max(0, avatarFreeAt - sim.time);
        const label = free ? 'Summon pilgrim · free'
          : can ? `Summon pilgrim · ${AVATAR_SUMMON_COST} FP`
          : `Pilgrim returns in ${fmtClock(rem)}`;
        const title = free ? 'The pilgrim can be summoned for free — click or press Tab'
          : `Summon the pilgrim for ${AVATAR_SUMMON_COST} Faith Points (or free in ${fmtClock(rem)})`;
        if (avatarHudCache.modeLabel !== label) { avatarHudCache.modeLabel = label; if (modeLabel) modeLabel.textContent = label; }
        if (avatarHudCache.modeTitle !== title) { avatarHudCache.modeTitle = title; modeBtn.title = title; }
        modeBtn.classList.add('downed');
        modeBtn.classList.toggle('poor', !can);
      } else if (modeBtn.classList.contains('downed')) {
        modeBtn.classList.remove('downed', 'poor');
        avatarHudCache.modeLabel = ''; avatarHudCache.modeTitle = '';
      }
    }
    if (st.tier !== powerCache.tier) {
      powerCache.tier = st.tier;
      if (faithCardEl) faithCardEl.textContent = tierNameFor(st.tier);
    }
    const fShow = Math.floor(st.faith + 1e-6);
    if (fShow !== powerCache.faith) {
      powerCache.faith = fShow;
      if (faithNumEl) faithNumEl.textContent = String(fShow);
      if (faithBarEl) faithBarEl.setAttribute('aria-valuenow', String(fShow));
    }
    const curAt = st.tier >= 1 ? TIERS[st.tier - 1].at : 0;
    const nextAt = st.nextAt;
    const fillPct = nextAt ? Math.round(clamp((st.faith - curAt) / Math.max(1e-6, nextAt - curAt), 0, 1) * 200) / 2 : 100;
    if (fillPct !== powerCache.fill) {
      powerCache.fill = fillPct;
      if (faithFillEl) faithFillEl.style.width = fillPct + '%';
    }
    const nextTxt = nextAt ? `next ${nextAt}` : 'apex';
    if (nextTxt !== powerCache.next) {
      powerCache.next = nextTxt;
      if (faithNextEl) faithNextEl.textContent = nextTxt;
    }
    const pShow = Math.floor(st.points + 1e-6);
    if (pShow !== powerCache.points) {
      powerCache.points = pShow;
      if (pointsNumEl) pointsNumEl.textContent = String(pShow);
      if (pointsBarEl) pointsBarEl.setAttribute('aria-valuenow', String(pShow));
    }
    const pct = Math.round((st.points / st.maxPoints) * 100);
    if (pct !== powerCache.pfill) {
      powerCache.pfill = pct;
      if (pointsFillEl) pointsFillEl.style.width = pct + '%';
    }
    if (powerCache.pmax !== st.maxPoints) {
      powerCache.pmax = st.maxPoints;
      if (pointsBarEl) { pointsBarEl.setAttribute('aria-valuemax', String(st.maxPoints)); pointsBarEl.title = `Faith Points — capacity ${st.maxPoints} (grows with every Faith tier)`; }
    }
    const rateTxt = `+${st.rate.toFixed(1)}/s`;
    if (rateTxt !== powerCache.rate) {
      powerCache.rate = rateTxt;
      if (pointsRateEl) pointsRateEl.textContent = rateTxt;
    }
    updateFollowCard();
    const wx = weather.state;
    // four HUD buttons: Spawn Resources, Spawn Animals, Weather, Wild Animals (the Weather
    // and Wild buttons cast/loose whichever sky or beast their dropdown has selected)
    for (let i = 0; i < ABILITY_ORDER.length; i++) {
      const hudKey = ABILITY_ORDER[i];
      const b = abilityBtns[hudKey];
      if (!b) continue;
      const castKey = hudKey === 'weather' ? selectedWeather : hudKey;
      const ab = ABILITIES[castKey];
      const selDef = hudKey === 'cattle' ? (ANIMALS[selectedAnimal] || ANIMALS.goat) : null;
      const selWild = hudKey === 'wild' ? (WILDS[selectedWild] || WILDS.wolf) : null;
      const unlocked = hudKey === 'weather' ? faith.isUnlocked(castKey) : faith.isUnlocked(hudKey);
      const cost = selDef ? selDef.cost : selWild ? selWild.cost : ab.cost;
      const cd = abilityCd[castKey] || 0;
      const cdMax = selDef ? selDef.cooldown : selWild ? selWild.cooldown : ab.cooldown;
      const cooling = unlocked && cd > 0.05;
      const poor = unlocked && st.points < cost;
      const active = hudKey === 'weather' && wx.weather === castKey;
      const isPlacing = !!placing && ((hudKey === 'timber' && placing.kind === 'logs') || (hudKey === 'cattle' && placing.kind === 'animal') || (hudKey === 'wild' && placing.kind === 'wild'));
      const cdSec = cooling ? Math.ceil(cd) : 0;
      const sig = (unlocked ? 'u' : 'l') + (poor ? 'p' : 'a') + (active ? '1' : '0') + (cooling ? 'c' + cdSec : '') + (isPlacing ? 'P' : '') + (selDef ? selectedAnimal + cost : '') + (hudKey === 'weather' ? selectedWeather + cost : '') + (selWild ? selectedWild + cost : '');
      if (powerCache.btn[hudKey] !== sig) {
        powerCache.btn[hudKey] = sig;
        b.classList.toggle('locked', !unlocked);
        b.classList.toggle('poor', !unlocked || (poor && !cooling));
        b.classList.toggle('cooling', cooling);
        b.classList.toggle('placing', isPlacing);
        b.disabled = !unlocked || poor || cooling;
        b.classList.toggle('active', active || isPlacing);
        b.setAttribute('aria-pressed', active || isPlacing ? 'true' : 'false');
        const lt = lockTierFor(castKey);
        let tip;
        if (unlocked) {
          if (hudKey === 'timber') tip = `Spawn Resources — ${cost} faith points (${i + 1}) · choose where three logs fall`;
          else if (hudKey === 'cattle') tip = `Spawn Animals: ${selDef.name} — ${cost} faith points (${i + 1}) · click, then choose where to drop (the small arrow switches animal)`;
          else if (hudKey === 'wild') tip = `Wild Animals: ${selWild.label} — ${cost} faith points (${i + 1}) · click, then choose where to loose it (the small arrow switches beast)`;
          else tip = `Weather: ${ab.name} — ${cost} faith points (${i + 1}) · cast now, or use the small arrow to switch sky (Rain / Sunbeam / Storm)`;
        } else {
          const nm = hudKey === 'cattle' ? 'Spawn Animals' : hudKey === 'weather' ? 'Weather' : hudKey === 'wild' ? 'Wild Animals' : ab.name;
          tip = `${nm} — locked. Reach Faith ${lt ? lt.at : '?'} (${lt ? lt.name : ''}) to unlock.`;
        }
        if (cooling) tip += ` · resting, ready in ${cdSec}s`;
        b.title = tip;
        b.setAttribute('aria-label', tip);
        const cdEl = b.querySelector('.ab-cd');
        if (cdEl) cdEl.textContent = cooling ? `${cdSec}s` : '';
        if (hudKey === 'cattle' && animalPickBtn) animalPickBtn.hidden = !unlocked;
        if (hudKey === 'weather' && weatherPickBtn) weatherPickBtn.hidden = !WEATHER_ORDER.some((k) => faith.isUnlocked(k));
        if (hudKey === 'wild' && wildPickBtn) wildPickBtn.hidden = !unlocked;
      }
      if (hudKey === 'cattle' && animalPickBtn) {
        // the chevron goes faint along with the button when the selected animal is unaffordable
        animalPickBtn.classList.toggle('poor', unlocked && poor);
        animalPickBtn.classList.toggle('cooling', cooling);
      }
      if (hudKey === 'weather' && weatherPickBtn) {
        weatherPickBtn.classList.toggle('poor', unlocked && poor);
        weatherPickBtn.classList.toggle('cooling', cooling);
      }
      if (hudKey === 'wild' && wildPickBtn) {
        wildPickBtn.classList.toggle('poor', unlocked && poor);
        wildPickBtn.classList.toggle('cooling', cooling);
      }
      if (cooling) {
        const sweep = b.querySelector('.ab-sweep');
        if (sweep) {
          const pct = Math.round(clamp(1 - cd / cdMax, 0, 1) * 100);
          if (sweep.dataset.pct !== String(pct)) { sweep.dataset.pct = String(pct); sweep.style.height = pct + '%'; }
        }
      }
    }
    updateAnimalMenu();
    updateWeatherMenu();
    updateWildMenu();
    if (faithPanelOpen) {
      const ps = `${st.tier}|${Math.floor(st.faith + 1e-6)}`;
      if (powerCache.panelSig !== ps) { powerCache.panelSig = ps; renderFaithPanel(); }
    }
    // a compact "time until it can be used again" line under the ability row
    const cdParts = [];
    for (const k of ABILITY_KEYS) if (abilityCd[k] > 0.05) cdParts.push(`${CD_NAME[k]} ${Math.ceil(abilityCd[k])}s`);
    const cdTxt = cdParts.length ? `Resting · ${cdParts.join(' · ')}` : '';
    if (cdTxt !== powerCache.cd) {
      powerCache.cd = cdTxt;
      if (cdStatusEl) { cdStatusEl.textContent = cdTxt; cdStatusEl.classList.toggle('on', !!cdTxt); }
    }
    const wxTxt = wx.weather === 'clear' ? 'clear skies' : `${WEATHER[wx.weather].verb} · ${Math.max(0, Math.ceil(wx.timeLeft))}s`;
    if (wxTxt !== powerCache.wx) {
      powerCache.wx = wxTxt;
      if (weatherStateEl) weatherStateEl.textContent = wxTxt;
    }
  }

  function guidanceFor() {
    if (!follower.isFollower) return '';
    const wx = weather.state;
    if (!homestead.built) {
      if (follower.carrying || homestead.logs.some((l) => l.state === 'rest')) return 'Your follower gathers the timber you felled.';
      if (follower.hunger > 0.7 && cattle.count === 0) return 'They are hungry — send goats to the meadow (2).';
      return 'Help them survive: spawn resources (1) for a shelter, and spawn goats (2) for food.';
    }
    if (follower.hunger > 0.62) {
      if (cattle.count === 0) return 'They are hungry. Send goats to the meadow (2).';
      if (!cattle.nearestReady(follower.pos.x, follower.pos.z)) return 'The goats are resting — milk will come again soon.';
    }
    if (faith.state.tier < 2) return 'They are safe under their roof. Their devotion — and your Faith — grows with every kindness.';
    // the village west of the clearing
    const total = npcs.npcs.filter((n) => !n.isDead).length;
    const nf = npcs.nonFollowerCount();
    if (total > 0) {
      if (nf === total) {
        const waking = npcs.npcs.some((n) => n.revealed || n.stance !== 'fanatic');
        if (!waking) return 'A village lies far to the west — they think your follower a fanatic. Click a villager and invest Faith Points to read their heart.';
        return 'Desires reveal what each villager wants — fulfil them to earn trust. At 100 trust they will believe.';
      }
      if (nf > 0) return `${total - nf} of ${total} villagers believe. Fulfil desires to earn the others' trust; nudge followers to preach.`;
      return 'The whole village believes. Keep their faith warm, and share their joys.';
    }
    if (faith.state.tier < 3 && wx.weather === 'clear') return 'Rain answers Faith now (3). A sunbeam waits at Faith 38.';
    if (faith.state.tier < 4 && wx.weather === 'clear') return 'Sunbeam (4) can warm them on grey days. Faith 55 wakes the storm.';
    return 'Watch over them: weather shapes their day, and their devotion feeds your Faith.';
  }
  let guidanceTxt = '';
  function updateGuidance() {
    if (NO_HUD || !guidanceEl) return;
    const txt = sim.cutsceneActive ? '' : guidanceFor();
    if (txt !== guidanceTxt) {
      guidanceTxt = txt;
      guidanceEl.textContent = txt;
      guidanceEl.classList.toggle('on', !!txt);
    }
  }

  let hudPrayerOn = false;
  function updateHud(prayer) {
    if (NO_HUD) return;
    const on = prayer > 0.25;
    if (on !== hudPrayerOn) {
      hudPrayerOn = on;
      if (prayerNote) prayerNote.classList.toggle('on', on);
    }
    if (on && prayerText) {
      const txt = 'a prayer rises';
      if (prayerText.textContent !== txt) prayerText.textContent = txt;
    }
  }

  // ---------------- modes & buttons ----------------
  let mode = 'god';
  let petrifyHold = false; // true while the pilgrim turns to stone on camera before the god view resumes
  let hintTimer = 0;
  const HINTS = {
    god: 'WASD roam · drag pan · right-drag orbit · click a follower · drag to lift · ‹ › switch · F locate',
    avatar: 'WASD to walk · Shift to run · Q shift-lock · 1 sword · LMB swing · Space to leap · E greet / pet · right-drag to look',
  };
  window.addEventListener('avatar-shiftlock', (e) => {
    const on = !!(e.detail && e.detail.on);
    document.body.classList.toggle('shift-lock', on);
    flashPreach(on ? 'Shift-lock on — move the mouse to look around (Q or Esc releases the cursor)' : 'Shift-lock off', false);
  });
  /** Reflect the active mode on the mode pill, hint line and timer. */
  function syncModeChrome(onFoot) {
    if (modeBtn) {
      modeBtn.classList.toggle('avatar', onFoot);
      modeBtn.setAttribute('aria-label', onFoot ? 'Return to the god view' : 'Walk the meadow as the pilgrim');
      modeBtn.title = onFoot ? 'Return to the god view (Tab)' : 'Walk the meadow (Tab)';
    }
    if (modeLabel) modeLabel.textContent = onFoot ? 'Return to the god view' : 'Walk the meadow';
    if (hintText) hintText.textContent = HINTS[onFoot ? 'avatar' : 'god'];
    if (powersEl) powersEl.classList.toggle('walking', !!onFoot); // hide the god power buttons on foot
    if (hud.classList.contains('visible')) refreshHint(onFoot ? 12000 : 9000);
  }
  function refreshHint(ms) {
    if (!hintEl) return;
    hintEl.classList.remove('faded');
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => hintEl.classList.add('faded'), ms);
  }
  function setMode(next, { silent = false, flash = true, fromSpawn = false } = {}) {
    if (sim.cutsceneActive) return;
    next = next === 'avatar' ? 'avatar' : 'god';
    // Direct calls (tests / cutscene / params) while the pilgrim is downed summon them first.
    if (next === 'avatar' && next !== mode && !fromSpawn) {
      if (avatar.downed || !avatar.group.visible || avatar.spawning) {
        spawnAvatar();
        return;
      }
    }
    if (next === mode) return;
    if (shopModalOpen) closeShopModal(true);
    const onFoot = next === 'avatar';
    if (onFoot) {
      // remember the god view so returning finds it exactly where it was left
      saveGodCam();
      mode = 'avatar';
      sim.introActive = false;
      if (grab.busy) grab.cancel();
      // any pending god placement / open god menu belongs to the god view: cancel it on foot
      if (placing) cancelPlacement();
      closeAnimalMenu();
      closeWeatherMenu();
      closeWildMenu();
      setFaithPanel(false);
      deselect();
      avatar.setActive(true);
      rig.enabled = false;
      if (!fromSpawn) {
        // wake the pilgrim from stone where they stand, with their last follow-camera framing
        if (avatarCamSaved) avatar.setCam(avatarCamSaved.az, avatarCamSaved.el, avatarCamSaved.dist);
        avatar.beginUnpetrify();
      }
    } else {
      // remember the pilgrim's follow-camera framing for the next walk
      avatarCamSaved = { az: avatar.state.tAz, el: avatar.state.tEl, dist: avatar.state.tDist };
      mode = 'god';
      avatar.setActive(false);
      // the pilgrim stays in the valley and turns to stone in view of the follow camera;
      // only once the stone transformation has finished (avatar-petrified) does the camera
      // cut back to the god view's remembered location.
      if (avatar.group.visible && !avatar.downed && !avatar.spawning) avatar.beginPetrify();
      if (avatar.petrifying) {
        // keep the pilgrim camera + on-foot HUD while the statue transformation plays out
        petrifyHold = true;
        rig.enabled = false;
      } else {
        petrifyHold = false;
        restoreGodCam();
        rig.enabled = true;
        rig.update(0);
      }
    }
    if (onFoot) petrifyHold = false;
    if (!petrifyHold) syncModeChrome(onFoot);
  }

  window.addEventListener('keydown', (e) => {
    if (sim.cutsceneActive) return;
    if (eventsModalOpen) {
      // reading the chronicle: Esc closes it; other game hotkeys wait until it is closed
      if (e.code === 'Escape') { e.preventDefault(); closeEventsModal(); }
      return;
    }
    if (shopModalOpen) {
      // the stall window owns the keyboard: Esc or E closes it, other hotkeys wait
      if (e.code === 'Escape' || e.code === 'KeyE') { e.preventDefault(); closeShopModal(); }
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
    if (!veil.classList.contains('hidden')) return;
    if (e.key === 'Tab') {
      e.preventDefault();
      if (mode === 'avatar') setMode('god'); else requestAvatarSpawn();
      return;
    }
    if (e.code === 'KeyE' && grab.dragging) {
      e.preventDefault();
      handlePreachKey();
      return;
    }
    if (e.code === 'KeyE' && mode === 'avatar') {
      e.preventDefault();
      avatarInteract();
      return;
    }
    if (e.code === 'KeyF' && mode === 'god') {
      e.preventDefault();
      locateCurrent();
      return;
    }
    if (e.code === 'Escape') {
      if (placing) { cancelPlacement(); return; }
      if (animalMenuOpen) { closeAnimalMenu(); return; }
      if (weatherMenuOpen) { closeWeatherMenu(); return; }
      if (wildMenuOpen) { closeWildMenu(); return; }
      if (faithPanelOpen) { setFaithPanel(false); return; }
      if (!grab.busy) deselect();
      return;
    }
    if (mode === 'avatar') {
      if (e.code === 'Digit1') {
        e.preventDefault();
        if (!faith.isUnlocked('wild')) { flashPreach('The sword unlocks with Wild Animals (Tier VI, Faith 125)', true); return; }
        avatar.toggleSword();
        return;
      }
      return; // ability hotkeys belong to god view
    }
    const idx = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'].indexOf(e.code);
    if (idx >= 0) { e.preventDefault(); uiAbilityClick(ABILITY_ORDER[idx]); }
  });
  if (modeBtn) modeBtn.addEventListener('click', () => {
    if (mode === 'avatar') setMode('god'); else requestAvatarSpawn();
    modeBtn.blur();
  });
  soundBtn.addEventListener('click', () => {
    muted = !muted;
    sound.setMuted(muted);
    soundBtn.classList.toggle('muted', muted);
    soundBtn.setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound');
  });

  // ---------------- the god's hand: lift, click and nudge followers in god view ----------------
  const liftRing = new THREE.Mesh(
    new THREE.RingGeometry(0.42, 0.54, 40),
    new THREE.MeshBasicMaterial({ color: '#ffd27a', transparent: true, opacity: 0, depthWrite: false, toneMapped: false, side: THREE.DoubleSide })
  );
  liftRing.rotation.x = -Math.PI / 2;
  liftRing.visible = false;
  liftRing.renderOrder = 3;
  liftRing.name = 'liftRing';
  scene.add(liftRing);
  const ringState = { hover: null, held: false };

  function updateLiftRing() {
    const show = (!!ringState.hover || ringState.held) && mode === 'god' && !sim.cutsceneActive;
    liftRing.visible = show;
    if (!show) return;
    liftRing.material.opacity = ringState.held ? 0.92 : 0.55;
    if (!ringState.held && ringState.hover) {
      // hovering: ring on the ground under that follower
      const a = ringState.hover;
      liftRing.position.set(a.pos.x, world.groundHeight(a.pos.x, a.pos.z) + 0.06, a.pos.z);
      liftRing.scale.set(1, 1, 1);
    }
  }

  // Where may the god set someone down? Anywhere on the larger map — the clearing,
  // the forest edges and the village — kept clear of the idol's plinth, trees, rocks,
  // cottages, the hut and other solid things, and inside the follower's walkable
  // radius. Water is allowed: they land with a splash and wade out to the bank.
  const DROP_R = 72;
  function resolveDrop(x, z) {
    for (let pass = 0; pass < 4; pass++) {
      let r = Math.hypot(x, z) || 1e-4;
      if (r > DROP_R) { x *= DROP_R / r; z *= DROP_R / r; }
      r = Math.hypot(x, z) || 1e-4;
      if (r < 3.55) { x *= 3.55 / r; z *= 3.55 / r; }
      for (const o of (world.walkObstacles || world.obstacles)) {
        let dx = x - o.x, dz = z - o.z;
        const rr = o.r + 0.5;
        let d = Math.hypot(dx, dz);
        if (d >= rr) continue;
        if (d < 1e-4) { dx = 1; dz = 0; d = 1; } // dead centre: step off to the east
        x = o.x + (dx / d) * rr; z = o.z + (dz / d) * rr;
      }
    }
    const r = Math.hypot(x, z) || 1e-4;
    if (r > DROP_R) { x *= DROP_R / r; z *= DROP_R / r; }
    return { x, z, groundY: world.groundHeight(x, z) };
  }

  // ---- selection: clicking a follower opens the inspector (followers only) ----
  const selectRing = new THREE.Mesh(
    new THREE.RingGeometry(0.5, 0.6, 44),
    new THREE.MeshBasicMaterial({ color: '#fff1c8', transparent: true, opacity: 0.5, depthWrite: false, toneMapped: false, side: THREE.DoubleSide })
  );
  selectRing.rotation.x = -Math.PI / 2;
  selectRing.visible = false;
  selectRing.renderOrder = 2;
  scene.add(selectRing);
  let selected = null;
  let preachNudge = false;     // E pressed while carrying: preach once set down
  let preachFlashT = 0;        // transient hint override
  let preachFlashMsg = '';
  let preachFlashDeny = false;
  const uiCache = {};

  function setText(el, key, txt) {
    if (el && uiCache[key] !== txt) { uiCache[key] = txt; el.textContent = txt; }
  }

  function updateSelectRing() {
    const a = selected;
    const alive = !!a && (a.isAnimal
      ? (!a.sleeping && !a.held && !a.falling && a.root && a.root.visible !== false && a.state !== 'arrive')
      : (a.group && a.group.visible !== false));
    const show = alive && mode === 'god' && !sim.cutsceneActive && !sim.hold;
    selectRing.visible = show;
    if (!show) return;
    selectRing.position.set(a.pos.x, world.groundHeight(a.pos.x, a.pos.z) + 0.05, a.pos.z);
  }

  /** Can this follower preach right now from where they are (or would be set down)? */
  function preachContext(agent) {
    if (!agent) return { ok: false, reason: 'none', listener: null };
    const S = agent.debug;
    if (S.banned) return { ok: false, reason: 'banished', listener: null };
    const x = S.held ? S.holdX : agent.pos.x, z = S.held ? S.holdZ : agent.pos.z;
    const near = npcs.nearestNonFollower(x, z, 12);
    if (S.devotion < PREACH_MIN_DEVOTION) return { ok: false, reason: 'devotion', listener: near };
    if (S.act && S.act.type === 'sleep') return { ok: false, reason: 'asleep', listener: near };
    if (S.act && S.act.type === 'shelter') return { ok: false, reason: 'sheltering', listener: near };
    if (S.preachCooldown > 0) return { ok: false, reason: 'resting', listener: near };
    if (!near) return { ok: false, reason: 'alone', listener: null };
    return { ok: true, reason: 'ok', listener: near, outlook: near.preachOutlook ? near.preachOutlook() : 'fresh', cost: PREACH_COST };
  }
  const PREACH_WHY = {
    devotion: `needs ${Math.round(PREACH_MIN_DEVOTION * 100)}% devotion`,
    alone: 'bring them near someone who does not yet believe',
    asleep: 'asleep — let them wake first',
    sheltering: 'sheltering from the rain',
    resting: 'catching their breath',
    none: 'no follower chosen',
  };
  /** Can this stranger be nudged into their shadowy desire (steal from the shop) right now? */
  function stealNudgeContext(agent) {
    if (!agent || agent.isAnimal || agent.isFollower) return { ok: false, reason: 'none', kind: 'steal' };
    const S = agent.debug;
    if (S.banned) return { ok: false, reason: 'banished', kind: 'steal' };
    if (!S.revealed) return { ok: false, reason: 'hidden', kind: 'steal' };
    const d = S.desire;
    if (!d || d.type !== 'steal') return { ok: false, reason: 'nodrive', kind: 'steal' };
    if (S.act && S.act.type === 'sleep') return { ok: false, reason: 'asleep', kind: 'steal' };
    if (S.act && S.act.type === 'shelter') return { ok: false, reason: 'sheltering', kind: 'steal' };
    if (S.act && S.act.type === 'convert') return { ok: false, reason: 'busy', kind: 'steal' };
    if ((S.act && S.act.type === 'steal') || S.stealPending || (S.task && S.task.type === 'steal')) return { ok: false, reason: 'onway', kind: 'steal' };
    const st = npcs.canStealNow();
    if (!st.ok) return { ok: false, reason: st.reason, kind: 'steal', till: st.till, watchers: st.watchers || [], risky: false, cost: NUDGE_STEAL_COST };
    return { ok: true, reason: 'ok', kind: 'steal', till: st.till, watchers: st.watchers || [], risky: !!st.risky, cost: NUDGE_STEAL_COST };
  }
  /** Unified nudge: followers → preach; strangers with a steal desire → slip into the shop. */
  function nudgeContext(agent) {
    if (!agent || agent.isAnimal) return { ok: false, reason: 'none', kind: null };
    if (agent.isFollower) return { ...preachContext(agent), kind: 'preach' };
    return stealNudgeContext(agent);
  }
  const NUDGE_WHY = {
    ...PREACH_WHY,
    hidden: 'their heart is still closed to you',
    nodrive: 'nothing to nudge them toward',
    watched: 'draw the shopkeeper away from the till first',
    empty: 'the shop till is empty',
    busy: 'they are busy right now',
    onway: 'already on their way to the till',
    banished: 'banished from the village',
  };

  /** A creature (goat, chicken, cow, dog, cat, duck) is selected: a slim card with a star toggle. */
  function updateAnimalInspector() {
    const info = selected.getInfo();
    inspectorEl.classList.remove('stranger');
    if (inspHaloEl) inspHaloEl.style.display = 'none';
    setText(inspNameEl, 'name', info.name);
    setText(inspRoleEl, 'role', info.wild ? info.role : `${info.role}${info.ownerName ? '' : ' · stray'}`);
    if (inspMoodBlockEl) inspMoodBlockEl.hidden = false;
    setText(inspMoodLabelEl, 'moodLabel', 'Doing');
    // "Doing" is always a verb phrase ("trotting around", "purring softly") — never a label
    const doing = info.doing || info.status || 'pottering about';
    setText(inspMoodEl, 'mood', doing);
    const detail = [];
    if (info.note) detail.push(info.note.charAt(0).toUpperCase() + info.note.slice(1) + '.');
    else if (info.pet && info.ownerName) detail.push('A beloved companion.');
    if (info.pet) {
      detail.push(info.hasHome
        ? `Affection: ${info.affection}/100 — has a ${info.kind === 'duck' ? 'coop' : 'shelter'} to sleep in.`
        : `Affection: ${info.affection}/100 — no home yet; sleeps by the campfire and loses heart.`);
    }
    setText(inspMoodLineEl, 'moodLine', info.wild
      ? detail.join(' ')
      : info.ownerName
        ? `Lives with ${info.ownerName}.${detail.length ? ' ' + detail.join(' ') : ''}`
        : 'No one has taken them in yet — bring them near a villager or Mira.');
    if (inspBarBlockEl) inspBarBlockEl.hidden = true;
    if (inspPurseBlockEl) inspPurseBlockEl.hidden = true;
    if (inspDesiresBlockEl) inspDesiresBlockEl.hidden = true;
    if (inspPreachBtn) inspPreachBtn.hidden = true;
    if (inspGiveRodBtn) inspGiveRodBtn.hidden = true;
    if (inspRevealBtn) inspRevealBtn.hidden = true;
    if (inspFavEl) {
      const on = !!info.favourite;
      if (uiCache.fav !== on) {
        uiCache.fav = on;
        inspFavEl.classList.toggle('on', on);
        inspFavEl.setAttribute('aria-pressed', on ? 'true' : 'false');
        inspFavEl.setAttribute('aria-label', on ? 'Remove from favourites' : 'Mark as favourite');
        inspFavEl.title = on ? 'Favourite — click to remove the star' : 'Mark as favourite — stars appear above their head and in the Favourites card';
      }
    }
  }

  function updateInspector() {
    if (!inspectorEl) return;
    const show = !!selected && mode === 'god' && !sim.cutsceneActive && !sim.hold;
    if (inspectorEl.classList.contains('on') !== show) {
      inspectorEl.classList.toggle('on', show);
      inspectorEl.setAttribute('aria-hidden', show ? 'false' : 'true');
    }
    if (!show) return;
    if (selected.isAnimal) { updateAnimalInspector(); return; }
    const info = selected.getInfo();
    const isF = !!info.isFollower;
    const open = isF || !!info.revealed;
    inspectorEl.classList.toggle('stranger', !isF);
    if (inspHaloEl) inspHaloEl.style.display = isF ? '' : 'none';
    // (coming back from a creature) restore the villager blocks and their labels
    if (inspMoodBlockEl) inspMoodBlockEl.hidden = false;
    if (inspBarBlockEl) inspBarBlockEl.hidden = false;
    if (inspDesiresBlockEl) inspDesiresBlockEl.hidden = false;
    setText(inspMoodLabelEl, 'moodLabel', 'Mood');
    setText(inspDesiresLabelEl, 'desiresLabel', 'Desires');
    setText(inspPurseLabelEl, 'purseLabel', 'Purse');
    if (inspFavEl) {
      const on = !!info.favourite;
      if (uiCache.fav !== on) {
        uiCache.fav = on;
        inspFavEl.classList.toggle('on', on);
        inspFavEl.setAttribute('aria-pressed', on ? 'true' : 'false');
        inspFavEl.setAttribute('aria-label', on ? 'Remove from favourites' : 'Mark as favourite');
        inspFavEl.title = on ? 'Favourite — click to remove the star' : 'Mark as favourite — stars appear above their head and in the Favourites card';
      }
    }
    const isHeld = grab.dragging && grab.active === selected;
    setText(inspNameEl, 'name', info.name);
    setText(inspRoleEl, 'role', `${info.role}${info.banned ? ' · banished' : ''}${isF && info.traitLabel ? ` · ${info.traitLabel}` : ''}${!isF && !open ? ' · stranger' : ''}`);
    setText(inspMoodEl, 'mood', info.mood.word);
    setText(inspMoodLineEl, 'moodLine', info.mood.line);

    // progress bar: Faith (devotion) for followers, Trust (0–100) for everyone else
    if (isF) {
      const pct = Math.round(info.devotion * 100);
      setText(inspBarLabelEl, 'barLabel', 'Faith');
      setText(inspPctEl, 'pct', pct + '%');
      if (uiCache.fill !== pct) { uiCache.fill = pct; if (inspFillEl) inspFillEl.style.width = pct + '%'; }
      const faithAdd = Math.round(info.faith !== undefined ? info.faith : FOLLOWERS_BASE + FOLLOWERS_DEVOTION * info.devotion);
      setText(inspFaithNoteEl, 'faithNote', `adds ${faithAdd} to your Faith${isHeld ? ' · carried in your hand' : ''}`);
    } else {
      const tr = Math.round(info.trust || 0);
      const pct = open ? Math.max(0, Math.min(100, tr)) : 0;
      setText(inspBarLabelEl, 'barLabel', 'Trust');
      setText(inspPctEl, 'pct', open ? `${tr} / 100` : '—');
      if (uiCache.fill !== pct) { uiCache.fill = pct; if (inspFillEl) inspFillEl.style.width = pct + '%'; }
      setText(inspFaithNoteEl, 'faithNote', !open
        ? `A stranger — invest ${INSIGHT_COST} Faith Points to read their heart.`
        : tr >= 100 ? 'Their heart is ready — they will come to the idol and believe.'
        : `Trust ${tr}/100 · at 100 they will start to believe.`);
    }

    // purse, goods and kept animals — only once the heart is open
    if (inspPurseBlockEl) inspPurseBlockEl.hidden = !open;
    if (open) {
      setText(inspPurseEl, 'purse', `${Math.round(info.coins || 0)} coin${Math.round(info.coins || 0) === 1 ? '' : 's'}`);
      const inv = info.inv || { eggs: 0, milk: 0, meals: 0 };
      const gp = [];
      if (inv.eggs) gp.push(`${inv.eggs} egg${inv.eggs === 1 ? '' : 's'}`);
      if (inv.milk) gp.push(`${inv.milk} milk`);
      if (inv.meals) gp.push(`${inv.meals} meal${inv.meals === 1 ? '' : 's'}${inv.dish ? ` (${inv.dish})` : ''}`);
      let goods = gp.length ? `Carries ${gp.join(', ')}.` : 'Carries nothing to trade yet.';
      if (info.hasAxe) goods += ' Carries an axe for felling trees.';
      if (info.keeps && info.keeps.length) {
        goods += ' Keeps ' + info.keeps.map((k) => `${k.pet ? `pet ${k.kind}` : k.kind}${k.ready ? ` (${k.produces} ready)` : k.sleeping ? ' (asleep)' : !k.hasShed ? (k.pet ? ' (no home yet)' : ' (no shelter yet)') : ''}`).join(', ') + '.';
      }
      setText(inspGoodsEl, 'goods', goods);
    }

    // desires block: locked for strangers until their heart is read
    if (!open) {
      const dKey = 'locked:' + (faith.state.points >= INSIGHT_COST ? 'can' : 'cant') + ':' + Math.floor(faith.state.points);
      if (uiCache.desires !== dKey) {
        uiCache.desires = dKey;
        if (inspDesiresEl) {
          inspDesiresEl.innerHTML = '';
          const li = document.createElement('li');
          li.className = 'hidden-line';
          li.textContent = 'A closed heart — their wishes are hidden from you.';
          inspDesiresEl.appendChild(li);
        }
      }
      if (inspDesireNoteEl) {
        inspDesireNoteEl.hidden = false;
        inspDesireNoteEl.textContent = `Reading a heart is permanent. You have ${Math.floor(faith.state.points)} Faith Points.`;
      }
      if (inspRevealBtn) {
        inspRevealBtn.hidden = false;
        inspRevealBtn.disabled = faith.state.points < INSIGHT_COST;
        const lbl = `Read their heart · ${INSIGHT_COST} Faith Points`;
        if (inspRevealBtn.textContent !== lbl) inspRevealBtn.textContent = lbl;
      }
    } else {
      const lines = (info.desires && info.desires.length) ? info.desires : ['Nothing — they are at peace.'];
      const dKey = lines.join('|');
      if (uiCache.desires !== dKey) {
        uiCache.desires = dKey;
        if (inspDesiresEl) {
          inspDesiresEl.innerHTML = '';
          for (const d of lines) { const li = document.createElement('li'); li.textContent = d; inspDesiresEl.appendChild(li); }
        }
      }
      if (inspDesireNoteEl) inspDesireNoteEl.hidden = true;
      if (inspRevealBtn) inspRevealBtn.hidden = true;
    }

    // primary nudge: preach for followers, steal only for strangers whose heart is open
    // and whose current desire is a shadowy one
    const stealReady = !isF && open && info.desire && info.desire.type === 'steal';
    if (inspPreachBtn) inspPreachBtn.hidden = !isF && !stealReady;
    const ctx = nudgeContext(selected);
    if (inspPreachLabelEl) inspPreachLabelEl.textContent = isF ? 'Nudge to preach' : 'Nudge to steal';
    const nudgeCost = ctx.kind === 'steal' ? NUDGE_STEAL_COST : PREACH_COST;
    const affordNudge = faith.state.points >= nudgeCost;
    const costBit = affordNudge
      ? `costs ${nudgeCost} Faith Points`
      : `needs ${nudgeCost} Faith Points — you have ${Math.floor(faith.state.points)}`;
    let note;
    if (isF) note = ctx.ok
      ? `Near ${ctx.listener.name}${ctx.outlook === 'tired' ? ' — has heard enough lately and may brush past' : ctx.outlook === 'repeat' ? ' — recently preached to' : ''}. ${costBit[0].toUpperCase() + costBit.slice(1)}.`
      : (NUDGE_WHY[ctx.reason] || '');
    else if (!open) note = 'Their heart is still closed to you.';
    else if (ctx.ok) {
      const s = ctx.till === 1 ? '' : 's';
      const tillLine = ctx.risky
        ? `${ctx.watchers.join(' and ')} ${ctx.watchers.length > 1 ? 'are' : 'is'} watching the till — the thief would be caught`
        : `The till holds ${ctx.till} coin${s}, and no one is watching`;
      note = `${tillLine}. ${costBit[0].toUpperCase() + costBit.slice(1)}.`;
    } else note = NUDGE_WHY[ctx.reason] || '';
    setText(inspPreachNoteEl, 'preachNote', note);
    const nudgeKey = `${ctx.ok}|${nudgeCost}|${affordNudge}|${ctx.risky ? ctx.watchers.join(',') : ''}|${ctx.listener ? ctx.listener.name : ''}`;
    if (uiCache.canPreach !== nudgeKey) {
      uiCache.canPreach = nudgeKey;
      if (inspPreachBtn) {
        inspPreachBtn.disabled = !(ctx.ok && affordNudge);
        inspPreachBtn.title = (ctx.ok && affordNudge)
          ? (isF ? `Nudge ${info.name} to preach to ${ctx.listener.name} · ${nudgeCost} Faith Points` : (ctx.risky ? `Nudge ${info.name} to steal from the till — risky, ${ctx.watchers.join(' & ')} nearby · ${nudgeCost} Faith Points` : `Nudge ${info.name} to slip in and steal from the till · ${nudgeCost} Faith Points`))
          : note;
      }
    }

    // a fisher's wish for a rod: hand one over for a few Faith Points and they can fish the river
    if (inspGiveRodBtn) {
      const wantsRod = !!(open && info.desire && info.desire.type === 'item' && info.desire.want === 'rod' && !info.hasRod);
      inspGiveRodBtn.hidden = !wantsRod;
      if (wantsRod) {
        const can = faith.state.points >= ROD_COST;
        if (inspGiveRodBtn.disabled !== !can) inspGiveRodBtn.disabled = !can;
        if (inspGiveRodNoteEl) inspGiveRodNoteEl.textContent = can
          ? `whittle a fishing rod for them · ${ROD_COST} Faith Points`
          : `needs ${ROD_COST} Faith Points (you have ${Math.floor(faith.state.points)})`;
        inspGiveRodBtn.title = can
          ? (info.isFollower ? `Give ${info.name} a fishing rod — a follower's whim (+10% devotion, +2 Faith Points)` : `Give ${info.name} a fishing rod — Trust +${info.desire.reward}`)
          : `A fishing rod costs ${ROD_COST} Faith Points`;
      }
    }
  }

  function selectAgent(t) {
    if (!t || !t.getInfo || mode !== 'god' || sim.cutsceneActive) return false;
    selected = t;
    for (const k of ['name', 'role', 'mood', 'moodLine', 'barLabel', 'pct', 'faithNote', 'desires', 'preachNote', 'purse', 'goods', 'moodLabel', 'desiresLabel', 'purseLabel', 'fav']) uiCache[k] = null;
    uiCache.fill = -1; uiCache.canPreach = null;
    updateSelectRing(); updateInspector(); updatePowersHud();
    return true;
  }
  function deselect() {
    if (!selected) return;
    selected = null;
    updateSelectRing(); updateInspector(); updatePowersHud();
  }
  function selectById(id) {
    if (!id) { deselect(); return false; }
    if (id === 'first' || id === 'mira') return selectAgent(follower);
    if (typeof id === 'string' && id.startsWith('animal:')) {
      const key = id.slice(7);
      const g = cattle.goats.find((x) => x.name === key) || wilds.wilds.find((x) => x.name === key);
      return g ? selectAgent(g) : false;
    }
    if (typeof id === 'string' && id.startsWith('wild:')) {
      const g = wilds.wilds.find((x) => x.name === id.slice(5));
      return g ? selectAgent(g) : false;
    }
    const n = npcs.npcs.find((x) => x.id === id && !x.isDead);
    return n ? selectAgent(n) : false;
  }
  if (inspClose) inspClose.addEventListener('click', () => { deselect(); inspClose.blur(); });
  if (inspPreachBtn) inspPreachBtn.addEventListener('click', () => { if (selected) tryNudge(selected, false); inspPreachBtn.blur(); });
  if (inspRevealBtn) inspRevealBtn.addEventListener('click', () => { revealSelected(); inspRevealBtn.blur(); });
  if (inspGiveRodBtn) inspGiveRodBtn.addEventListener('click', () => { giveRodSelected(); inspGiveRodBtn.blur(); });

  /** Spend Faith Points to read a stranger's heart — their trust & desires open for good. */
  function revealSelected() {
    if (!selected || selected.isFollower) return false;
    const info = selected.getInfo();
    if (info.revealed) return true;
    if (faith.state.points < INSIGHT_COST) {
      flashPreach(`Reading a heart costs ${INSIGHT_COST} Faith Points — you have ${Math.floor(faith.state.points)}`, true);
      updatePowersHud();
      return false;
    }
    faith.state.points -= INSIGHT_COST;
    faith.state.lastSpend = 0.9;
    if (selected.reveal) selected.reveal();
    uiCache.desires = null; uiCache.faithNote = null; uiCache.pct = null; uiCache.barLabel = null; uiCache.purse = null; uiCache.goods = null;
    flashPreach(`${selected.name}'s heart opens — trust and desires revealed`, false);
    updatePowersHud(); updateInspector();
    return true;
  }

  /** Give a fisher their wished-for rod: sculpt it out of Faith Points and hand it over. */
  function giveRodSelected() {
    if (!selected || selected.isAnimal) return false;
    const info = selected.getInfo();
    if (!info || !info.desire || info.desire.type !== 'item' || info.desire.want !== 'rod' || info.hasRod) return false;
    if (faith.state.points < ROD_COST) {
      flashPreach(`A fishing rod costs ${ROD_COST} Faith Points — you have ${Math.floor(faith.state.points)}`, true);
      updatePowersHud();
      return false;
    }
    faith.state.points -= ROD_COST;
    faith.state.lastSpend = 0.9;
    const r = selected.giveFishingRod ? selected.giveFishingRod() : null;
    if (!r || !r.ok) return false;
    uiCache.desires = null; uiCache.faithNote = null; uiCache.pct = null;
    flashPreach(`${info.name} receives a fishing rod — the river calls again`, false);
    updatePowersHud(); updateInspector();
    return true;
  }

  function flashPreach(msg, deny = false) {
    preachFlashT = performance.now() + 2000;
    preachFlashMsg = msg; preachFlashDeny = deny; uiCache.preachHint = null;
    updatePreachHint();
  }

  function updatePreachHint() {
    if (!preachHintEl) return;
    let text = '', cls = 'preach-hint', show = false;
    const now = performance.now();
    if (preachFlashT && now < preachFlashT) {
      show = true; text = preachFlashMsg; cls += preachFlashDeny ? ' deny' : '';
    } else if (preachFlashT) {
      preachFlashT = 0; uiCache.preachHint = null;
    }
    if (!show && grab.dragging && mode === 'god' && !sim.cutsceneActive) {
      const ctx = nudgeContext(grab.active);
      if (preachNudge) {
        show = true;
        text = ctx.kind === 'steal' ? 'Will go stealing when set down · release to place' : 'Will preach when set down · release to place';
        cls += ' armed';
      } else if (ctx.ok) {
        const cost = ctx.kind === 'steal' ? NUDGE_STEAL_COST : PREACH_COST;
        if (faith.state.points >= cost) {
          show = true;
          text = ctx.kind === 'steal' ? 'nudge to steal here' : 'nudge to preach here';
        }
      }
    }
    if (show) cls += ' on';
    if (preachHintEl.className !== cls) preachHintEl.className = cls;
    const key = (show ? 's|' : 'h|') + text;
    if (uiCache.preachHint !== key) {
      uiCache.preachHint = key;
      if (show && (text === 'nudge to preach here' || text === 'nudge to steal here')) preachHintEl.innerHTML = `<kbd>E</kbd>${text}`;
      else preachHintEl.textContent = text;
    }
  }

  /** A complete, grammatical sentence explaining why someone cannot be nudged right now. */
  function nudgeRefusal(agent, ctx, fromDrop = false) {
    const name = agent && agent.name ? agent.name : 'They';
    switch (ctx.reason) {
      case 'alone': return fromDrop ? 'Nobody is close enough to hear the sermon' : `Bring ${name} near someone who does not yet believe`;
      case 'devotion': return `${name} needs more devotion to preach`;
      case 'asleep': return `${name} is asleep — let them wake first`;
      case 'sheltering': return `${name} is sheltering from the rain`;
      case 'resting': return `${name} is still catching their breath`;
      case 'watched': return `Draw ${ctx.keeper || 'the shopkeeper'} away from the till first`;
      case 'empty': return 'The shop till is empty';
      case 'onway': return `${name} is already on their way to the till`;
      case 'banished': return `${name} has been banished from the village`;
      case 'hidden': return `${name}'s heart is still closed to you`;
      case 'nodrive': return `${name} has no wish to steal right now`;
      case 'busy': return `${name} is busy right now`;
      default: return `${name} cannot do that right now`;
    }
  }

  function tryNudge(agent, fromDrop = false) {
    if (!agent || !agent.getInfo) return false;
    const ctx = nudgeContext(agent);
    if (!ctx.ok) {
      flashPreach(nudgeRefusal(agent, ctx, fromDrop), true);
      return false;
    }
    /** Spend the Faith Points a nudge costs (or refuse with a clear message). */
    const payNudge = (cost) => {
      if (faith.state.points < cost) {
        flashPreach(`A nudge costs ${cost} Faith Points — you have ${Math.floor(faith.state.points)}`, true);
        updatePowersHud();
        return false;
      }
      faith.state.points -= cost;
      faith.state.lastSpend = 0.9;
      updatePowersHud();
      return true;
    };
    if (ctx.kind === 'steal') {
      if (faith.state.points < NUDGE_STEAL_COST) { payNudge(NUDGE_STEAL_COST); return false; }
      const r = agent.nudgeDesire ? agent.nudgeDesire() : { ok: false, reason: 'busy' };
      if (!r || !r.ok) { flashPreach(nudgeRefusal(agent, { reason: (r && r.reason) || 'busy', kind: 'steal' }), true); return false; }
      if (!payNudge(NUDGE_STEAL_COST)) return false;
      if (!fromDrop) {
        if (ctx.risky) {
          const who = ctx.watchers.join(' and ');
          const watches = ctx.watchers.length > 1 ? 'are' : 'is';
          flashPreach(`${agent.name} creeps toward the till — ${who} ${watches} watching and may catch them!`, false);
        } else {
          flashPreach(`${agent.name} creeps toward the shop — the till is unwatched`, false);
        }
      }
      updateInspector();
      return true;
    }
    if (faith.state.points < PREACH_COST) { payNudge(PREACH_COST); return false; }
    agent.commandPreach();
    if (agent.wakeForPreach) agent.wakeForPreach();
    if (!payNudge(PREACH_COST)) return false;
    if (!fromDrop) flashPreach(`${agent.name} goes to preach to ${ctx.listener.name}`, false);
    updateInspector();
    return true;
  }
  const tryNudgePreach = (agent, fromDrop = false) => tryNudge(agent, fromDrop); // older name

  function handlePreachKey() {
    if (!grab.dragging) return;
    if (preachNudge) { preachNudge = false; uiCache.preachHint = null; updatePreachHint(); return; }
    const t = grab.active;
    if (t && t.isAnimal) return; // you can lift a pet, but it has no sermon to give
    const ctx = nudgeContext(t);
    if (ctx.ok) {
      const cost = ctx.kind === 'steal' ? NUDGE_STEAL_COST : PREACH_COST;
      if (faith.state.points < cost) { flashPreach(`A nudge costs ${cost} Faith Points — you have ${Math.floor(faith.state.points)}`, true); return; }
    }
    if (!ctx.ok) {
      flashPreach(ctx.reason === 'alone' ? 'Nobody is near enough to hear them' : nudgeRefusal(t, ctx, true), true);
      return;
    }
    preachNudge = true;
    uiCache.preachHint = null;
    updatePreachHint();
  }

  const grab = createGrab({
    camera, dom: stage,
    // villagers & Mira can be lifted — and so can pets (dog / cat / duck)
    getTargets: () => [...(follower.isDead ? [] : [follower]), ...npcs.npcs.filter((n) => !n.isDead), ...cattle.goats.filter((g) => g.cfg.pet), ...wilds.wilds],
    enabled: () => mode === 'god' && !sim.cutsceneActive && !sim.hold && !placing && veil.classList.contains('hidden'),
    resolve: resolveDrop,
    onHover: (t) => { ringState.hover = t || null; updateLiftRing(); },
    onGrab: (t) => {
      ringState.held = true; ringState.hover = null; preachNudge = false;
      updateLiftRing();
      uiCache.preachHint = null; updatePreachHint(); updateInspector();
    },
    onMove: (t, x, z, groundY) => { liftRing.position.set(x, groundY + 0.06, z); liftRing.scale.set(1, 1, 1); updatePreachHint(); },
    onDrop: (t) => {
      ringState.held = false; ringState.hover = null; updateLiftRing();
      if (preachNudge && !t.isAnimal) { preachNudge = false; tryNudge(t, true); }
      preachNudge = false;
      updatePreachHint(); updateInspector();
    },
    onClick: (t) => selectAgent(t),
  });
  // while a press lands on a follower, or a lift is in progress, the camera must not orbit
  // While carrying someone (grab.busy) the god's hand keeps every left-button press, but a
  // right-mouse press is left to the camera rig so the view can still be rotated mid-carry.
  pointerHub.claim = (e) => !(e && e.pointerType === 'mouse' && e.button === 2) && (grab.busy || grab.wouldGrab(e));

  // a left-press on the meadow (not a follower, not the HUD) closes the inspector;
  // right/middle-drag panning and the wheel keep it open
  stage.addEventListener('pointerdown', (e) => {
    if (mode !== 'god' || sim.cutsceneActive) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (grab.busy || grab.wouldGrab(e)) return;
    deselect();
  });

  // ---- creatures are clickable too (they are not lifted, just inspected) ----
  const _av = new THREE.Vector3();
  function pickAnimalAt(clientX, clientY) {
    if (mode !== 'god' || sim.cutsceneActive || sim.hold || placing) return null;
    const r = stage.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    const px = clientX - r.left, py = clientY - r.top;
    let best = null, bestScore = 1;
    const picks = [
      ...cattle.goats.filter((g) => !(g.sleeping || g.held || g.falling || g.state === 'arrive') && g.root && g.root.visible !== false),
      ...wilds.wilds.filter((g) => g.state !== 'arrive'),
    ];
    for (const g of picks) {
      _av.set(g.pos.x, g.pos.y + g.cfg.height * 0.55, g.pos.z);
      const dist = camera.position.distanceTo(_av);
      if (dist < 0.5) continue;
      _av.project(camera);
      if (_av.z > 1 || _av.z < -1) continue;
      const sx = (_av.x * 0.5 + 0.5) * r.width, sy = (-_av.y * 0.5 + 0.5) * r.height;
      const pxPerM = r.height / (2 * Math.tan((camera.fov * Math.PI) / 360) * dist);
      const rad = Math.max(28, 0.95 * pxPerM);
      const d = Math.hypot(px - sx, py - sy);
      const score = d / rad;
      if (score < bestScore) { bestScore = score; best = g; }
    }
    return best;
  }
  const animalClick = { x: 0, y: 0, t: 0, ok: false };
  stage.addEventListener('pointerdown', (e) => {
    animalClick.ok = false;
    if (mode !== 'god' || sim.cutsceneActive || sim.hold || placing) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (grab.busy || grab.wouldGrab(e)) return;
    if (veil && !veil.classList.contains('hidden')) return;
    animalClick.x = e.clientX; animalClick.y = e.clientY; animalClick.t = performance.now(); animalClick.ok = true;
  });
  window.addEventListener('pointerup', (e) => {
    if (!animalClick.ok) return;
    animalClick.ok = false;
    if (Math.hypot(e.clientX - animalClick.x, e.clientY - animalClick.y) > 6) return;
    if (performance.now() - animalClick.t > 750) return;
    const a = pickAnimalAt(e.clientX, e.clientY);
    if (a) selectAgent(a);
  });

  // ---------------- time of day + weather → world, grade, sound, HUD ----------------
  function applyTime(wx) {
    sampleDaylight(sim.tod, daytime);
    world.setDaylight(daytime);
    if (wx) world.setWeather(wx);
    const dim = wx ? wx.rain * 0.05 + wx.storm * 0.05 : 0;
    const glow = wx ? wx.beam * 0.05 : 0;
    renderer.toneMappingExposure = BASE_EXPOSURE * daytime.exposure * (1 - dim + glow);
    sim.night = daytime.night;
    if (todLabel && todLabel.textContent !== daytime.label) todLabel.textContent = daytime.label;
  }

  // A wild animal lands a bite/claw: message (throttled) and hand the blow to its prey.
  let lastWildMsgAt = 0;
  function onWildStrike(target, wild) {
    if (!target || !target.ref) return;
    const cfg = wild.cfg;
    const now = performance.now();
    if (target.kind === 'avatar') {
      if (mode !== 'avatar') return; // a statue in god mode cannot be hurt
      const res = target.ref.hurt(cfg.damage);
      if (res && !res.ignored) {
        if (res.downed) {
          if (now - lastWildMsgAt > 800) { lastWildMsgAt = now; flashPreach(`A ${cfg.noun} strikes you down!`, true); }
        } else if (now - lastWildMsgAt > 1200) {
          lastWildMsgAt = now;
          flashPreach(`A ${cfg.noun} hits you for ${res.dmg} — ${Math.ceil(res.hp)} HP left`, true);
        }
      }
      return;
    }
    if (target.kind === 'person') {
      const p = target.ref;
      const res = p.hitByWild ? p.hitByWild(wild) : { ok: false };
      if (res.ok && now - lastWildMsgAt > 1800) {
        lastWildMsgAt = now;
        flashPreach(`A ${cfg.noun} savages ${p.name} — they break off and run!`, true);
      }
    } else {
      const res = cattle.hurtByWild(target.ref, wild.pos.x, wild.pos.z);
      if (!res || !res.hit) return;
      if (selected && selected.isAnimal && !cattle.goats.includes(selected) && !wilds.wilds.includes(selected)) deselect();
      if (now - lastWildMsgAt > 1800) {
        lastWildMsgAt = now;
        const nm = res.info.ownerName ? res.info.name : `the ${res.info.name}`;
        if (res.killed) flashPreach(`A ${cfg.noun} has mauled ${nm}!`, true);
        else flashPreach(`A ${cfg.noun} attacks ${nm} — it bolts away in terror`, true);
      }
    }
  }

  /**
   * Shove every creature out of a circle that just became solid (a finished shed/coop/hut,
   * a building site going up, Mira's finished shelter). The pilgrim is moved through
   * avatar.place so their footing/camera stay valid; everyone else is nudged to the nearest
   * free spot outside the new footprint.
   */
  function pushCreaturesOutOfCircle(x, z, r, { pad = 0.08 } = {}) {
    if (!(r > 0) || !Number.isFinite(x) || !Number.isFinite(z)) return 0;
    const obstacles = world.walkObstacles || world.obstacles;
    const freeSpot = (px, pz, objR, selfBlock) => {
      if (!Number.isFinite(px) || !Number.isFinite(pz)) return false;
      if (Math.hypot(px, pz) > 71.5) return false;
      if (world.river && world.river.isNear(px, pz, 0.35)) return false;
      for (const o of obstacles) {
        if (o === selfBlock || o.shedReserved) continue;
        if (o.top !== undefined) continue; // low boulders / benches can be hopped, not walls
        if (Math.hypot(px - o.x, pz - o.z) < o.r + objR * 0.45) return false;
      }
      return true;
    };
    const nudge = (obj, objR, apply, selfBlock = null) => {
      const p = (obj && obj.pos) ? obj.pos : obj;
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) return false;
      const dx = p.x - x, dz = p.z - z;
      const d = Math.hypot(dx, dz);
      const need = r + objR + pad;
      if (d >= need) return false;
      let ux, uz;
      if (d < 1e-4) { ux = 1; uz = 0; }
      else { ux = dx / d; uz = dz / d; }
      let tx = x + ux * need, tz = z + uz * need;
      if (!freeSpot(tx, tz, objR, selfBlock)) {
        let found = false;
        const a0 = Math.atan2(uz, ux);
        for (let k = 1; k <= 20 && !found; k++) {
          for (const sgn of [1, -1]) {
            const a = a0 + sgn * k * 0.22;
            const px = x + Math.cos(a) * need, pz = z + Math.sin(a) * need;
            if (freeSpot(px, pz, objR, selfBlock)) { tx = px; tz = pz; found = true; break; }
          }
        }
      }
      apply(tx, tz);
      return true;
    };
    let moved = 0;
    // the pilgrim (walking, mid-transform or the god-view statue)
    if (avatar && avatar.group && avatar.group.visible && !avatar.downed && !avatar.spawning) {
      if (nudge(avatar, 0.34, (tx, tz) => { avatar.place(tx, tz, avatar.state.yaw); })) moved++;
    }
    // Mira
    if (follower && follower.group && !follower.isDead && !follower.held && !follower.falling &&
        !(follower.debug && follower.debug.act && (follower.debug.act.type === 'sleep' || follower.debug.act.type === 'shelter'))) {
      if (nudge(follower, (follower.blocker && follower.blocker.r) || 0.3, (tx, tz) => {
        follower.pos.x = tx; follower.pos.z = tz;
        follower.pos.y = world.groundHeight(tx, tz) - 0.015;
        if (follower.blocker) { follower.blocker.x = tx; follower.blocker.z = tz; }
      })) moved++;
    }
    // villagers
    for (const n of (npcs ? npcs.npcs : [])) {
      const d = n.debug;
      if (!d || d.dead || d.held || d.falling || d.wading || n.group.visible === false) continue;
      if (d.act && (d.act.type === 'sleep' || d.act.type === 'shelter')) continue;
      if (nudge(n, (d.blocker && d.blocker.r) || 0.26, (tx, tz) => {
        n.pos.x = tx; n.pos.z = tz; n.pos.y = world.groundHeight(tx, tz) - 0.015;
        if (d.blocker) { d.blocker.x = tx; d.blocker.z = tz; }
        if (d.lastCheck) { d.lastCheck.x = tx; d.lastCheck.z = tz; }
      })) moved++;
    }
    // the herd, chickens/ducks and pets
    for (const g of (cattle ? cattle.goats : [])) {
      if (g.held || g.falling || g.sleeping || g.state === 'arrive') continue;
      if (nudge(g, g.r || 0.35, (tx, tz) => {
        g.pos.x = tx; g.pos.z = tz; g.pos.y = world.groundHeight(tx, tz) - 0.015;
        g.blocker.x = tx; g.blocker.z = tz;
        g.target = null; g.state = 'idle'; g.stateT = 1.4 + Math.random() * 1.2;
      })) moved++;
    }
    // wild animals
    for (const w of (wilds ? wilds.wilds : [])) {
      if (w.held || w.falling || w.state === 'arrive' || w.state === 'dying') continue;
      if (nudge(w, w.cfg ? w.cfg.radius : 0.45, (tx, tz) => {
        w.pos.x = tx; w.pos.z = tz; w.pos.y = world.groundHeight(tx, tz) - 0.015;
        w.blocker.x = tx; w.blocker.z = tz;
        w.path = null; w.pathGoal = null;
      })) moved++;
    }
    return moved;
  }

  /** Loading an old save: if the pilgrim was left inside a solid building, step them out. */
  function unstuckAvatarFromSolids() {
    if (!avatar || avatar.downed || !avatar.group || !avatar.group.visible) return false;
    for (const o of (world.walkObstacles || world.obstacles)) {
      if (!o || o.top !== undefined || o.slab || o.rest || o.shedReserved || o.tree) continue;
      const need = o.r + 0.34 + 0.1;
      const dx = avatar.pos.x - o.x, dz = avatar.pos.z - o.z;
      const d = Math.hypot(dx, dz);
      if (d >= need) continue;
      const ux = d > 1e-4 ? dx / d : 1, uz = d > 1e-4 ? dz / d : 0;
      let tx = o.x + ux * need, tz = o.z + uz * need;
      const a0 = Math.atan2(uz, ux);
      for (let k = 0; k <= 24; k++) {
        const a = k === 0 ? a0 : a0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.24;
        const px = o.x + Math.cos(a) * need, pz = o.z + Math.sin(a) * need;
        if (Math.hypot(px, pz) > 71.5) continue;
        if (world.river && world.river.isNear(px, pz, 0.35)) continue;
        let ok = true;
        for (const q of (world.walkObstacles || world.obstacles)) {
          if (q === o || q.top !== undefined || q.slab || q.rest || q.shedReserved) continue;
          if (Math.hypot(px - q.x, pz - q.z) < q.r + 0.3) { ok = false; break; }
        }
        if (ok || k === 0) { tx = px; tz = pz; if (ok) break; }
      }
      avatar.place(tx, tz, avatar.state.yaw);
      return true;
    }
    return false;
  }

  function step(dt) {
    if (sim.hold) return 0;
    sim.time += dt;

    // ---- the opening story drives everything itself ----
    if (sim.cutsceneActive) {
      cutscene.update(dt);
      if (sim.cutsceneActive) {
        sim.tod = cutscene.state.tod;
        sim.cutAwake = cutscene.state.awake;
        const wx = weather.state;
        applyTime(wx);
        follower.update(dt, sim.time, { wx, night: daytime.night, homestead, cattle });
        world.update(dt, sim.time, camera);
        idol.update(dt, sim.time, camera, 0, daytime.night, sim.cutAwake);
        return 0;
      }
    }

    tickCooldowns(dt);
    if (sim.dayLength > 0) sim.tod = (sim.tod + (dt * 24) / sim.dayLength) % 24;
    sampleDaylight(sim.tod, daytime);
    weather.update(dt);
    const wx = weather.state;

    // (shop hours show in the world — no notice needed)
    if (shopModalOpen && (mode !== 'avatar' || !npcs.keeperAtStall(sim.tod))) closeShopModal(true);

    // ---- the follower's small life ----
    const camYaw = Math.atan2(camera.position.x - follower.pos.x, camera.position.z - follower.pos.z);
    const followerBlock = (follower.held || follower.falling || (follower.blocker && follower.blocker.graveDone)) ? null : { x: follower.pos.x, z: follower.pos.z, r: follower.blocker ? follower.blocker.r : 0.26, person: true };
    const aBlock = { x: avatar.blocker.x, z: avatar.blocker.z, r: avatar.blocker.r, person: true };
    const avatarShown = avatar.group.visible; // walking, petrifying or the god-view statue
    const npcEnv = {
      wx, night: daytime.night, homestead, cattle, npcs, village, faith, forest,
      tod: sim.tod, elapsed: sim.time,
      day: Math.floor(sim.time / (sim.dayLength > 0 ? sim.dayLength : 480)),
      avatarBlock: avatarShown ? aBlock : null, followerBlock,
      hutBlock: homestead.built ? { x: homestead.site.x, z: homestead.site.z, r: 0.86 } : null,
      people: [...npcs.blockers.filter((b) => !b.graveDone), ...(avatarShown ? [aBlock] : []), ...(followerBlock ? [followerBlock] : []), ...wilds.blockerList],
    };
    // the follower paths & keeps clear of the pilgrim (statue too), villagers and fallen bodies
    follower.setBlockers([...(avatarShown ? [avatar.blocker] : []), ...npcs.blockers.filter((b) => !b.graveDone)]);
    follower.update(dt, sim.time, { wx, night: daytime.night, homestead, cattle, camYaw, npcs, elapsed: sim.time });
    npcs.update(dt, sim.time, npcEnv);
    homestead.update(dt);
    village.update(dt, daytime.night);
    scanClaims(dt);
    // the herd keeps clear of people (unless one is being carried by the god) and of logs
    const avoid = avatarShown ? [aBlock] : [];
    if (followerBlock) avoid.push(followerBlock);
    for (const b of npcs.blockers) if (!b.graveDone) avoid.push({ x: b.x, z: b.z, r: b.r || 0.26, person: true });
    for (const l of homestead.logs) if (l.state === 'rest') avoid.push({ x: l.x, z: l.z, r: 0.34 });
    cattle.update(dt, sim.time, avoid, { night: daytime.night, rain: wx.rain, storm: wx.storm });
    wilds.update(dt, sim.time, {
      people: [follower, ...npcs.npcs], cattle, onStrike: onWildStrike,
      avatar: (mode === 'avatar' && !avatar.downed && !avatar.spawning && !avatar.transforming && avatar.hp > 0 && avatar.group.visible) ? avatar : null,
      solids: avatarShown ? [aBlock] : [], // the pilgrim (walking or stone statue) is solid to wilds
      villageCenter: { x: VILLAGE.green.x, z: VILLAGE.green.z },
    });
    updateGraves();
    if (selected && selected.isWild && !wilds.wilds.includes(selected)) deselect();

    // ---- faith: from the follower's devotion → tiers (permanent unlocks) → faith points ----
    const newly = faith.update(believers(), dt);
    if (newly.length) announcePendingTiers();
    avatar.setSword(faith.isUnlocked('wild'));

    applyTime(wx);

    if (sim.introActive && mode === 'god') {
      sim.intro = Math.min(1, sim.intro + dt / 4.2);
      const t = sim.intro;
      const e = 1 - Math.pow(1 - t, 3);
      const e2 = t * t * (3 - 2 * t);
      rig.setView(lerp(-0.42, HOME.az, e2), lerp(0.40, HOME.el, e), lerp(21.5, HOME.dist, e));
      if (t >= 1) sim.introActive = false;
    }
    avatar.update(dt, sim.time);
    if (mode === 'god' && rig.enabled) rig.update(dt);
    world.update(dt, sim.time, camera);

    const praying = follower.praying ? 1 : 0;
    sim.prayer += (praying - sim.prayer) * (1 - Math.exp(-2.2 * dt));
    idol.update(dt, sim.time, camera, sim.prayer, daytime.night, 1);
    return sim.prayer;
  }

  function frame() {
    const now = performance.now() / 1000;
    const dt = Math.min(now - last, 0.05);
    last = now;
    if (paused) return; // frozen: the pause screen is up, nothing moves or autosaves
    const prayer = step(dt);
    post.render(dt, sim.time, prayer, sim.night, weather.state);
    updateHud(prayer);
    updateShopModalLive();
    updatePowersHud();
    updateGuidance();
    updateInspector();
    updatePreachHint();
    updatePlaceHint();
    updateSelectRing();
    // hover: re-check the follower under the (possibly stationary) cursor every frame,
    // so the ring follows them while they walk and vanishes once they leave its reach
    grab.refreshHover();
    updateLiftRing();
    if (ownerHighlight) {
      const oh = ownerHighlight;
      if (sim.time > oh.until) { ownerHighlight = null; ownerRing.visible = false; }
      else {
        ownerRing.position.set(oh.agent.pos.x, world.groundHeight(oh.agent.pos.x, oh.agent.pos.z) + 0.06, oh.agent.pos.z);
        const k = Math.max(0, Math.min(1, (oh.until - sim.time) / 2));
        const pl = 1 + 0.08 * Math.sin(sim.time * 7);
        ownerRing.scale.set(pl, pl, 1);
        ownerRing.material.opacity = (0.6 + 0.25 * Math.sin(sim.time * 7)) * k;
      }
    }
    if (liftRing.visible) {
      const pl = 1 + Math.sin(sim.time * 5.5) * 0.06;
      liftRing.scale.set(pl, pl, 1);
      liftRing.material.opacity = ringState.held ? 0.92 : 0.55;
    }
    if (selectRing.visible) {
      const ps = 1 + Math.sin(sim.time * 3.1) * 0.07;
      selectRing.scale.set(ps, ps, 1);
      selectRing.material.opacity = 0.42 + 0.14 * Math.sin(sim.time * 3.1 + 0.8);
    }
    // autosave while playing (never during the opening story or before a keeper is chosen);
    // measured in real time so it stays every 30 s even when frames are slow
    if (gameStarted && activeSlot !== null && !sim.cutsceneActive && !sim.hold &&
        performance.now() - lastAutoSaveAt >= autoSaveEvery * 1000) {
      saveNow('auto');
    }
  }

  // ---------------- save slots: three named keepers in this browser ----------------
  // Kept in the visitor's browser profile (localStorage) — GitHub Pages is static
  // hosting, so there is no server to write to. Each slot holds one named keeper;
  // autosave writes to the active slot every 30 s and when the page is hidden,
  // and the top-right chip saves on demand.
  const AUTO_SAVE_EVERY = 30;
  let autoSaveEvery = AUTO_SAVE_EVERY; // seconds of real time between autosaves (tests may shorten it)
  let lastAutoSaveAt = 0;
  let lastShop = { open: false, who: null };
  function syncShopState() {
    lastShop.open = SHOP.isOpen(sim.tod);
    lastShop.who = SHOP.keeperOnShift(0, sim.tod) ? 'Orrin' : SHOP.keeperOnShift(1, sim.tod) ? 'Mara' : null;
  }
  const mealPairs = new Set();
  const canStore = storageAvailable();
  let store = readStore();
  let activeSlot = null;   // 0..2 once a keeper has been begun or loaded
  let playerName = '';
  let gameStarted = false;
  let saveChipTimer = 0;

  function fmtSaved(iso) {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    const now = new Date();
    const sameDay = d.toDateString() === now.toDateString();
    return sameDay
      ? `today ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
      : d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  }

  function summaryLine(sm) {
    if (!sm) return 'Empty — a new valley waits';
    return `Day ${sm.day} · ${sm.followers} follower${sm.followers === 1 ? '' : 's'} · Faith ${sm.faith}`;
  }

  function renderSlots() {
    if (!slotsEl) return;
    store = readStore();
    const focusSlot = document.activeElement && document.activeElement.classList && document.activeElement.classList.contains('slot-name')
      ? document.activeElement.closest('.slot').dataset.slot : null;
    slotsEl.innerHTML = '';
    const ROMAN = ['I', 'II', 'III'];
    for (let i = 0; i < SLOT_COUNT; i++) {
      const rec = store.slots[i];
      const card = document.createElement('div');
      card.className = 'slot' + (rec ? ' filled' : ' empty') + (store.active === i && rec ? ' active' : '');
      card.dataset.slot = String(i);
      const ribbon = document.createElement('div'); ribbon.className = 'slot-ribbon';
      const num = document.createElement('span'); num.className = 'slot-num'; num.textContent = `Slot ${ROMAN[i]}`;
      const when = document.createElement('span'); when.className = 'slot-when';
      when.textContent = rec ? `saved ${fmtSaved(rec.savedAt)}` : 'empty';
      ribbon.append(num, when);
      card.appendChild(ribbon);
      const input = document.createElement('input');
      input.className = 'slot-name'; input.type = 'text'; input.maxLength = 18; input.placeholder = 'Name your keeper…';
      input.autocomplete = 'off'; input.spellcheck = false; input.value = rec ? rec.name : '';
      input.setAttribute('aria-label', `Keeper name for slot ${i + 1}`);
      card.appendChild(input);
      const sum = document.createElement('div'); sum.className = 'slot-summary';
      sum.textContent = summaryLine(rec && rec.summary);
      card.appendChild(sum);
      const actions = document.createElement('div'); actions.className = 'slot-actions';
      const go = document.createElement('button');
      go.type = 'button'; go.className = 'slot-go'; go.dataset.action = rec ? 'load' : 'begin';
      go.textContent = rec ? 'Load' : 'Begin';
      if (!rec) go.disabled = cleanName(input.value).length === 0;
      actions.appendChild(go);
      if (rec) {
        const nw = document.createElement('button'); nw.type = 'button'; nw.className = 'slot-mini'; nw.dataset.action = 'new';
        nw.textContent = 'New'; nw.title = 'Start a new game in this slot (replaces this save)';
        const del = document.createElement('button'); del.type = 'button'; del.className = 'slot-mini slot-del'; del.dataset.action = 'delete';
        del.textContent = 'Delete'; del.title = 'Delete this save for good';
        actions.append(nw, del);
      }
      card.appendChild(actions);
      slotsEl.appendChild(card);
    }
    if (slotsNote && !canStore) {
      slotsNote.textContent = 'Saving is unavailable in this browser (private mode or storage is blocked) — you can play, but nothing will be kept.';
      slotsNote.classList.add('warn');
    }
    if (focusSlot !== null) {
      const inp = slotsEl.querySelector(`.slot[data-slot="${focusSlot}"] .slot-name`);
      if (inp) inp.focus();
    }
  }

  if (slotsEl) {
    slotsEl.addEventListener('input', (e) => {
      const inp = e.target;
      if (!inp.classList || !inp.classList.contains('slot-name')) return;
      const card = inp.closest('.slot'); if (!card) return;
      const i = Number(card.dataset.slot);
      const rec = readStore().slots[i];
      if (rec) { if (cleanName(inp.value)) renameSlot(i, inp.value); }
      else { const go = card.querySelector('.slot-go'); if (go) go.disabled = cleanName(inp.value).length === 0; }
    });
    slotsEl.addEventListener('change', (e) => {
      const inp = e.target;
      if (!inp.classList || !inp.classList.contains('slot-name')) return;
      const card = inp.closest('.slot'); if (!card) return;
      const i = Number(card.dataset.slot);
      const rec = readStore().slots[i];
      if (rec) {
        const nm = cleanName(inp.value) || rec.name;
        inp.value = nm;
        renameSlot(i, nm);
      }
    });
    slotsEl.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      const inp = e.target;
      if (!inp.classList || !inp.classList.contains('slot-name')) return;
      const card = inp.closest('.slot'); if (!card) return;
      e.preventDefault();
      e.stopPropagation(); // don't let the same Enter reach the cutscene-skip / ability hotkeys
      const i = Number(card.dataset.slot);
      const rec = readStore().slots[i];
      if (rec) loadSlot(i);
      else { const nm = cleanName(inp.value); if (nm) startFresh(i, nm); }
    });
    slotsEl.addEventListener('click', (e) => {
      const btn = e.target.closest && e.target.closest('button[data-action]');
      if (!btn) return;
      const card = btn.closest('.slot'); if (!card) return;
      const i = Number(card.dataset.slot);
      const action = btn.dataset.action;
      const rec = readStore().slots[i];
      const inp = card.querySelector('.slot-name');
      if (action === 'begin') {
        const nm = cleanName(inp && inp.value);
        if (!nm) { if (inp) inp.focus(); return; }
        startFresh(i, nm);
      } else if (action === 'load') {
        if (rec) loadSlot(i);
      } else if (action === 'new') {
        if (!rec) return;
        if (!window.confirm(`Start a new journey in Slot ${i + 1}? "${rec.name}"'s save will be replaced.`)) return;
        startFresh(i, cleanName(inp && inp.value) || rec.name);
      } else if (action === 'delete') {
        if (!rec) return;
        if (!window.confirm(`Delete "${rec.name}" from Slot ${i + 1}? This cannot be undone.`)) return;
        deleteSlot(i);
        renderSlots();
      }
    });
  }

  function updateSaveChip() {
    if (saveChipNameEl) saveChipNameEl.textContent = activeSlot !== null ? playerName : '';
    if (saveChipEl) {
      saveChipEl.title = activeSlot !== null
        ? `Save now — Slot ${activeSlot + 1} · ${playerName} (also autosaves every ${AUTO_SAVE_EVERY} s)`
        : 'Save';
    }
  }

  function flashSaveChip(text, cls) {
    if (!saveChipEl) return;
    if (saveChipTextEl) saveChipTextEl.textContent = text;
    saveChipEl.classList.remove('saving', 'saved', 'failed');
    if (cls) saveChipEl.classList.add(cls);
    clearTimeout(saveChipTimer);
    saveChipTimer = setTimeout(() => {
      saveChipEl.classList.remove('saving', 'saved', 'failed');
      if (saveChipTextEl) saveChipTextEl.textContent = 'Save';
    }, 1900);
  }

  /** Everything worth keeping, as plain JSON. */
  function captureState() {
    return {
      v: 1,
      elapsed: sim.time,
      tod: sim.tod,
      events: eventFeed.map((e) => ({ ...e })),
      pilgrim: { coins: Math.round(pilgrim.coins), bag: { ...pilgrim.bag } },
      weather: { weather: weather.state.weather, timeLeft: weather.state.timeLeft },
      faith: { peak: faith.state.peak, tier: faith.state.tier, unlocked: [...faith.state.unlocked], points: faith.state.points },
      avatar: (() => {
        const cam = mode === 'avatar'
          ? { az: avatar.state.tAz, el: avatar.state.tEl, dist: avatar.state.tDist }
          : avatarCamSaved;
        return {
          hp: Math.round(avatar.hp), downed: avatar.downed, freeAt: avatar.downed ? avatarFreeAt : null, wielding: avatar.wielding,
          x: +avatar.pos.x.toFixed(3), z: +avatar.pos.z.toFixed(3), yaw: +avatar.state.yaw.toFixed(4),
          cam: cam ? { az: +cam.az.toFixed(4), el: +cam.el.toFixed(4), dist: +cam.dist.toFixed(3) } : null,
        };
      })(),
      follower: { x: follower.pos.x, z: follower.pos.z, devotion: follower.devotion, hunger: follower.hunger, isFollower: follower.isFollower, favourite: follower.favourite, reputation: follower.reputation, hp: Math.round(follower.hp), dead: follower.isDead, deadAt: Number(follower.debug.deadAt) || 0, graveBuilt: !!follower.debug.graveBuilt },
      homestead: { delivered: homestead.delivered, built: homestead.built },
      trees: world.snapshotTrees(),
      goats: cattle.snapshot(),
      logs: homestead.snapshotLogs(),
      cooldowns: { ...abilityCd },
      animal: selectedAnimal,
      weatherSel: selectedWeather,
      wild: selectedWild,
      wilds: wilds.snapshot(),
      npcs: npcs.npcs.map((n) => n.snapshot()),
      huts: village.huts.map((h) => h.woodCount),
      sheds: village.snapshotSheds(),
      economy: npcs.snapshotEconomy(),
      runtimeHuts: village.snapshotRuntimeHuts(),
      hutsMeta: village.snapshotHutsMeta(),
      plots: village.snapshotPlots(),
    };
  }

  /** Put a saved valley back exactly as it was left (asleep → awake is the only change). */
  function applyState(s) {
    if (!s) return;
    sim.time = Math.max(0, Number(s.elapsed) || 0);
    sim.tod = (((Number(s.tod) || 0) % 24) + 24) % 24;
    loadEventFeed(s.events || []);
    if (shopModalOpen) closeShopModal(true);
    const pSaved = s.pilgrim;
    if (pSaved && Number.isFinite(Number(pSaved.coins))) {
      pilgrim.coins = Math.max(0, Math.round(Number(pSaved.coins)));
      for (const k of SHOP_ITEM_ORDER) pilgrim.bag[k] = Math.max(0, Math.floor(Number(pSaved.bag && pSaved.bag[k]) || 0));
    } else {
      pilgrim.coins = 25;
      for (const k of SHOP_ITEM_ORDER) pilgrim.bag[k] = 0;
    }
    sim.prayer = 0;
    sim.intro = 0; sim.introActive = false;
    sim.cutAwake = 1;
    if (placing) cancelPlacement();
    for (const k in abilityCd) abilityCd[k] = clamp(Number(s.cooldowns && s.cooldowns[k]) || 0, 0, 180);
    weather.restore(s.weather || {});
    homestead.restore({ ...(s.homestead || {}), logs: s.logs || [] });
    world.restoreTrees(s.trees || []);
    faith.restore(s.faith);
    // avatar vitals, location, defeat & free-summon timer
    const avSaved = s.avatar || {};
    if (mode === 'avatar') setMode('god', { silent: true, flash: false });
    godCamSaved = null; avatarCamSaved = null;
    avatar.setSword(faith.isUnlocked('wild'));
    avatar.restoreVitals({
      hp: avSaved.hp, downed: !!avSaved.downed, wielding: !!avSaved.wielding,
      x: avSaved.x, z: avSaved.z, yaw: avSaved.yaw,
      stone: !avSaved.downed, // in god view the pilgrim waits in the valley as a stone statue
    });
    const avCam = avSaved.cam;
    if (avCam && Number.isFinite(Number(avCam.az)) && Number.isFinite(Number(avCam.el)) && Number.isFinite(Number(avCam.dist))) {
      avatarCamSaved = { az: Number(avCam.az), el: Number(avCam.el), dist: Number(avCam.dist) };
    }
    avatarFreeAt = avSaved.downed ? (Number.isFinite(Number(avSaved.freeAt)) ? Number(avSaved.freeAt) : sim.time + AVATAR_FREE_AFTER) : 0;
    animalMenuOpen = false;
    weatherMenuOpen = false;
    selectedAnimal = (s.animal && ANIMALS[s.animal]) ? s.animal : 'goat';
    if (!faith.isUnlocked('cattle') || !faith.isUnlocked(ANIMALS[selectedAnimal].unlock)) selectedAnimal = 'goat';
    syncAnimalButton();
    selectedWeather = (s.weatherSel && WEATHER_ORDER.includes(s.weatherSel)) ? s.weatherSel : 'rain';
    if (!faith.isUnlocked(selectedWeather)) selectedWeather = firstUnlockedWeather();
    syncWeatherButton();
    updateWeatherMenu();
    selectedWild = (s.wild && WILDS[s.wild]) ? s.wild : 'wolf';
    wildMenuOpen = false;
    syncWildButton();
    wilds.restore(s.wilds || []);
    if (faithPanelOpen) { powerCache.panelSig = null; renderFaithPanel(); }
    follower.restore({
      ...(s.follower || {}),
      hutBuilt: !!(s.homestead && s.homestead.built),
      site: homestead.site, door: homestead.door,
    });
    village.restoreHuts(s.runtimeHuts || [], s.hutsMeta || null);
    if (s.plots) village.restorePlots(s.plots);
    npcs.restoreAll(s.npcs || []);
    // older saves didn't store the builder's name on the plot — fill it in from the claim
    for (const p of village.plots) {
      if (p.claimedBy && !p.claimedName) {
        const n = npcs.npcs.find((x) => x.id === p.claimedBy);
        if (n) p.claimedName = n.name;
      }
    }
    for (const h of village.huts.slice(7)) { npcs.blockAllNav(h.x, h.z, 2.55); follower.blockNavCircle(h.x, h.z, 2.55); }
    for (const pl of village.plots) if (pl.sessions > 0 && !pl.built) { npcs.blockAllNav(pl.x, pl.z, 2.55); follower.blockNavCircle(pl.x, pl.z, 2.55); }
    if (s.sheds) village.restoreSheds(s.sheds);
    npcs.restoreEconomy(s.economy || null);
    cattle.restore(s.goats || []);
    syncAnimalShelters();
    if (Array.isArray(s.huts)) {
      for (let i = 0; i < village.huts.length; i++) village.huts[i].setWood(Number.isFinite(s.huts[i]) ? s.huts[i] : 2);
    }
    rebuildGraves();
    unstuckAvatarFromSolids();
  }

  /** Write the current valley into the active slot. */
  function saveNow(reason = 'auto') {
    if (activeSlot === null || !gameStarted || sim.cutsceneActive || sim.hold) return false;
    if (!canStore) { flashSaveChip('No storage', 'failed'); return false; }
    const state = captureState();
    const followers = believers().length;
    const summary = {
      day: 1 + Math.floor(sim.time / 480),
      followers, faith: Math.round(faith.state.faith), points: Math.round(faith.state.points), tier: faith.state.tier, elapsed: Math.round(sim.time),
    };
    const res = saveSlot(activeSlot, { name: playerName, savedAt: new Date().toISOString(), summary, state });
    if (res.ok) {
      lastAutoSaveAt = performance.now();
      flashSaveChip(reason === 'manual' || reason === 'begin' || reason === 'menu' ? 'Saved' : 'Autosaved', 'saved');
      updateSaveChip();
      return true;
    }
    flashSaveChip('Save failed', 'failed');
    return false;
  }

  /** Begin a brand-new journey in a slot under a freshly chosen keeper name. */
  function startFresh(slot, name) {
    if (gameStarted) return false;
    paused = false;
    if (pauseScreenEl) { pauseScreenEl.hidden = true; pauseScreenEl.classList.remove('on'); }
    activeSlot = slot; playerName = cleanName(name) || 'Keeper';
    avatarFreeAt = 0;
    godCamSaved = null; avatarCamSaved = null;
    clearEventFeed();
    if (shopModalOpen) closeShopModal(true);
    pilgrim.coins = 25;
    for (const k of SHOP_ITEM_ORDER) pilgrim.bag[k] = 0;
    world.resetTrees();
    avatar.setSword(false);
    avatar.restoreVitals({ hp: avatar.maxHp, downed: false, wielding: false, stone: true });
    clearGraves();
    sound.start();
    if (canStore) setActiveSlot(slot);
    veil.classList.add('hidden');
    hud.classList.remove('visible');
    hud.setAttribute('aria-hidden', 'true');
    hudWanted = !NO_HUD;
    gameStarted = true;
    lastAutoSaveAt = performance.now();
    updateSaveChip();
    if (WANT_CUTSCENE) {
      startCutscene(); // the first save is written when the story ends
    } else {
      sim.hold = false;
      if (hudWanted) { hud.classList.add('visible'); hud.setAttribute('aria-hidden', 'false'); }
      sim.intro = 0;
      sim.introActive = true;
      syncShopState();
      if (hintText) hintText.textContent = HINTS[mode];
      refreshHint(14000);
      if (params.get('mode') === 'avatar') setMode('avatar', { silent: true, flash: false });
      faith.update(believers(), 0);
      announcePendingTiers();
      updatePowersHud();
      updateGuidance();
      saveNow('begin');
    }
    return true;
  }

  /** Load a saved slot from the title screen. Returns true when the slot held a save. */
  function loadSlot(slot) {
    if (gameStarted) return false;
    paused = false;
    if (pauseScreenEl) { pauseScreenEl.hidden = true; pauseScreenEl.classList.remove('on'); }
    const rec = readStore().slots[slot];
    if (!rec || !rec.state) return false;
    activeSlot = slot; playerName = cleanName(rec.name) || 'Keeper';
    sound.start();
    if (canStore) setActiveSlot(slot);
    if (grab.busy) grab.cancel();
    deselect();
    sim.cutsceneActive = false;
    sim.hold = false;
    sim.cutAwake = 1;
    if (cutskipEl) cutskipEl.classList.remove('on');
    npcs.setVisible(true);
    follower.group.visible = true;
    applyState(rec.state);
    if (mode !== 'god') setMode('god', { silent: true, flash: false });
    rig.enabled = true;
    rig.recenter(true);
    rig.update(0);
    veil.classList.add('hidden');
    hudWanted = !NO_HUD && (!SHOT || params.has('hud'));
    if (hudWanted) { hud.classList.add('visible'); hud.setAttribute('aria-hidden', 'false'); }
    if (hintText) hintText.textContent = HINTS[mode];
    refreshHint(14000);
    gameStarted = true;
    lastAutoSaveAt = performance.now();
    syncShopState();
    faith.update(believers(), 0);
    faith.takePending(); // no tier banners for things unlocked long ago
    applyTime(weather.state);
    updatePowersHud();
    updateGuidance();
    updateInspector();
    updateSaveChip();
    return true;
  }

  /** API / test helper: start a fresh journey in a slot (`enter(slot, name)`). */
  function enter(slot = 0, name = 'Keeper') {
    return startFresh(Number(slot) || 0, name);
  }

  // ---------------- pause & return to menu ----------------
  let paused = false;
  let pauseSaveTimer = 0;

  /** Freeze or resume the whole valley (simulation, input, autosave). */
  function setPaused(on) {
    on = !!on;
    if (on && !gameStarted) return false;
    if (on === paused) return paused;
    paused = on;
    if (paused) {
      if (grab.busy) grab.cancel();
      if (placing) cancelPlacement();
      closeAnimalMenu();
      closeWeatherMenu();
      closeWildMenu();
      setFaithPanel(false);
      if (avatar && avatar.shiftLock) avatar.setShiftLock(false);
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    }
    if (pauseScreenEl) {
      pauseScreenEl.hidden = !paused;
      pauseScreenEl.classList.toggle('on', paused);
      pauseScreenEl.setAttribute('aria-hidden', paused ? 'false' : 'true');
    }
    if (pauseToggleEl) {
      pauseToggleEl.setAttribute('aria-pressed', paused ? 'true' : 'false');
      pauseToggleEl.title = paused ? 'Resume (P)' : 'Pause (P)';
      pauseToggleEl.setAttribute('aria-label', paused ? 'Resume' : 'Pause');
    }
    if (paused) {
      if (pauseTitleEl) pauseTitleEl.textContent = 'Paused';
      if (pauseKeeperEl) pauseKeeperEl.textContent = playerName ? `${playerName} · Slot ${activeSlot !== null ? activeSlot + 1 : 1}` : 'Keeper';
      if (pauseSaveEl) pauseSaveEl.textContent = 'Save now';
      if (pauseActionsEl) pauseActionsEl.hidden = false;
      if (pauseNoteEl) pauseNoteEl.textContent = 'The valley waits for you. Your keeper is saved before returning to the menu.';
      if (pauseResumeEl) { try { pauseResumeEl.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    }
    return paused;
  }
  function togglePause() { return setPaused(!paused); }

  /** Leave the valley and go back to the title / keeper menu (progress is saved first). */
  function returnToMenu() {
    if (!gameStarted) return false;
    let saved = false;
    if (activeSlot !== null && !sim.cutsceneActive && !sim.hold) saved = saveNow('menu');
    if (grab.busy) grab.cancel();
    if (placing) cancelPlacement();
    if (!SHOT) {
      // A clean title screen (fresh slots, proper "new journey" state) comes from a fresh
      // boot; the valley was just saved to this browser's storage, so nothing is lost.
      // Keep the pause card up with a short "returning" message while the page reloads.
      if (!paused) setPaused(true);
      if (pauseTitleEl) pauseTitleEl.textContent = 'Returning to menu…';
      if (pauseKeeperEl) pauseKeeperEl.textContent = saved ? 'Your valley is saved' : 'Back to the title';
      if (pauseActionsEl) pauseActionsEl.hidden = true;
      if (pauseNoteEl) pauseNoteEl.textContent = 'See you at the title — loading the keeper menu…';
      window.location.reload();
      return true;
    }
    if (paused) setPaused(false);
    // still / test mode: don't reload — just stop the valley and show the title overlay
    gameStarted = false;
    activeSlot = null;
    sim.hold = true;
    sim.cutsceneActive = false;
    if (cutskipEl) cutskipEl.classList.remove('on');
    if (hud) { hud.classList.remove('visible'); hud.setAttribute('aria-hidden', 'true'); }
    deselect();
    if (preachHintEl) preachHintEl.className = 'preach-hint';
    renderSlots();
    veil.classList.remove('hidden');
    if (slotsEl) slotsEl.classList.add('ready');
    return saved;
  }

  if (pauseToggleEl) pauseToggleEl.addEventListener('click', () => { togglePause(); pauseToggleEl.blur(); });
  if (pauseResumeEl) pauseResumeEl.addEventListener('click', () => { setPaused(false); });
  if (pauseSaveEl) pauseSaveEl.addEventListener('click', () => {
    const ok = saveNow('manual');
    if (pauseSaveEl) {
      pauseSaveEl.textContent = ok ? 'Saved ✓' : 'Save failed';
      clearTimeout(pauseSaveTimer);
      pauseSaveTimer = setTimeout(() => { if (pauseSaveEl) pauseSaveEl.textContent = 'Save now'; }, 1600);
    }
  });
  if (pauseMenuEl) pauseMenuEl.addEventListener('click', () => { returnToMenu(); });
  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    const tag = e.target && e.target.tagName;
    const typing = tag === 'INPUT' || tag === 'TEXTAREA';
    if (!typing && e.code === 'KeyP' && gameStarted) {
      e.preventDefault();
      togglePause();
      return;
    }
    if (paused && e.code === 'Escape') {
      e.preventDefault();
      setPaused(false);
    }
  }, true);

  if (saveChipEl) saveChipEl.addEventListener('click', () => { saveNow('manual'); saveChipEl.blur(); });
  const saveOnLeave = () => { if (gameStarted && activeSlot !== null && !sim.cutsceneActive && !sim.hold) saveNow('auto'); };
  window.addEventListener('pagehide', saveOnLeave);
  window.addEventListener('beforeunload', saveOnLeave);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveOnLeave(); });

  window.addEventListener('resize', () => {
    const w = window.innerWidth, h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    post.setSize(w, h, renderer.getPixelRatio());
  });

  // ---------------- debug / automation hook ----------------
  const api = {
    THREE, scene, camera, renderer, world, idol, follower, avatar, cattle, wilds, homestead, village, npcs, sound, rig, post, sim, forest,
    daylight: daytime, faith, weather, cutscene, grab,
    ready: false,
    enter,
    begin: startFresh,
    loadSlot,
    saveNow,
    get slots() { return readStore(); },
    get activeSlot() { return activeSlot; },
    get playerName() { return playerName; },
    get storageAvailable() { return canStore; },
    setAutoSaveEvery(sec) { autoSaveEvery = Math.max(0.2, Number(sec) || AUTO_SAVE_EVERY); },
    deleteSlot(i) { deleteSlot(i); renderSlots(); },
    renderSlots,
    setMode,
    get mode() { return mode; },
    get events() { return eventFeed.map((e) => ({ ...e })); },
    openEventsModal, closeEventsModal,
    get eventsModalOpen() { return eventsModalOpen; },
    get shopModalOpen() { return shopModalOpen; },
    get pilgrim() { return { coins: Math.round(pilgrim.coins), bag: { ...pilgrim.bag } }; },
    setPilgrimCoins(v) { pilgrim.coins = Math.max(0, Math.round(Number(v) || 0)); renderShopModal(true); },
    shopBuy, shopSell,
    shopKeeperAtStall() { return npcs.keeperAtStall(sim.tod); },
    get faithValue() { return faith.state.faith; },
    get faithPoints() { return faith.state.points; },
    setFaithPoints(v) { faith.setPoints(v); updatePowersHud(); },
    setDevotion(v) { follower.devotion = v; },
    castAbility,
    castWeather(type) { return castAbility(type); },
    get placing() { return placing ? { ...placing } : null; },
    beginPlacement: startPlacement,
    cancelPlacement,
    placeAt(x, z) {
      if (!placing) return false;
      const hit = resolveSpawn(x, z, placing.kind, placing.animal, placing.wild);
      if (!hit) return false;
      placing.x = hit.x; placing.z = hit.z; placing.ready = true;
      return confirmPlacement();
    },
    toggleAnimalMenu,
    chooseAnimal,
    get selectedAnimal() { return selectedAnimal; },
    setAnimal(k) { return chooseAnimal(k, { autoStart: false }); },
    toggleWeatherMenu,
    chooseWeather,
    get selectedWeather() { return selectedWeather; },
    setWeather(k) { return chooseWeather(k, { autoStart: false }); },
    toggleWildMenu,
    chooseWild,
    get selectedWild() { return selectedWild; },
    setWild(k) { return chooseWild(k, { autoStart: false }); },
    summonAvatar,
    get avatarDowned() { return avatar.downed; },
    get avatarFreeAt() { return avatarFreeAt; },
    toggleFaithPanel,
    setFaithPanel,
    get faithPanelOpen() { return faithPanelOpen; },
    get weatherMenuOpen() { return weatherMenuOpen; },
    get animalMenuOpen() { return animalMenuOpen; },
    get abilityCooldowns() { return { ...abilityCd }; },
    claimSight: CLAIM_SIGHT,
    nearestClaimant,
    skipCutscene() { if (sim.cutsceneActive) cutscene.skip(); },
    resolveDrop,
    get selected() { return selected ? selected.getInfo() : null; },
    get currentFollower() { return currentFollower(); },
    get followers() { return followerList(); },
    cycleFollower, locateCurrent, focusOn, avatarInteract,
    get selectedAgent() { return selected; },
    select: selectById,
    deselect,
    pickAnimalAt,
    toggleFavourite,
    togglePause, setPaused, get paused() { return paused; }, returnToMenu,
    favouriteSelected() { return selected ? toggleFavourite(selected) : false; },
    get favourites() { return favouriteList().map((a) => (a.getInfo ? a.getInfo() : null)).filter(Boolean); },
    get cardMode() { return cardMode; },
    setCardMode,
    cycleCard,
    cycleFavourite,
    get cardAgent() { return cardAgent(); },
    nudgeSelectedToPreach() { return selected ? tryNudge(selected, false) : false; },
    revealSelected, giveRodSelected, canStealNow: () => npcs.canStealNow(),
    get preachNudge() { return preachNudge; },
    setView(az, el, dist) { rig.setView(az, el, dist); },
    /** Jump the clock to a given hour (0..24) and apply it immediately. */
    setTime(tod) { sim.tod = ((tod % 24) + 24) % 24; applyTime(weather.state); updatePowersHud(); },
    advance(seconds) {
      let left = seconds;
      while (left > 0) { const d = Math.min(0.05, left); step(d); left -= d; }
      post.render(0.016, sim.time, sim.prayer, sim.night, weather.state);
      updateHud(sim.prayer); updatePowersHud(); updateGuidance(); updateShopModalLive();
      updateInspector(); updatePreachHint(); updatePlaceHint(); updateSelectRing();
    },
    /** Fast-forward without rendering (for tests / automation). */
    simulate(seconds) {
      let left = seconds;
      while (left > 0) { const d = Math.min(0.05, left); step(d); left -= d; }
      updateHud(sim.prayer); updatePowersHud(); updateGuidance(); updateShopModalLive();
      updateInspector(); updatePreachHint(); updatePlaceHint(); updateSelectRing();
    },
    render() { updateShopModalLive(); post.render(0.016, sim.time, sim.prayer, sim.night, weather.state); },
  };
  window.__game = api;
  applyTime(weather.state);
  updatePowersHud();

  // ---------------- first render / shot mode ----------------
  if (SHOT) {
    veil.style.transition = 'none'; // no fades in stills
    if (hud) hud.style.transition = 'none';
    veil.classList.add('hidden');
    sim.hold = false;
    if (WANT_CUTSCENE) startCutscene();
    if (params.get('mode') === 'avatar' && !WANT_CUTSCENE) setMode('avatar', { silent: true, flash: false });
    const pre = Number(params.get('t') ?? 0);
    if (pre > 0) {
      let left = pre;
      while (left > 0) { const d = Math.min(0.05, left); step(d); left -= d; }
    }
    if (params.has('hud') && !sim.cutsceneActive) {
      hudWanted = true;
      hud.classList.add('visible');
    }
    updatePowersHud();
    updateGuidance();
    // compile shaders up front so the first frame is complete
    renderer.compile(scene, camera);
    post.render(0.016, sim.time, sim.prayer, sim.night, weather.state);
    renderer.setAnimationLoop(frame);
    api.ready = true;
    return;
  }

  // warm up compilations while the veil is still up
  post.render(0.016, 0, 0, sim.night, weather.state);
  renderer.setAnimationLoop(frame);
  veilProgress.classList.add('done');
  renderSlots();
  if (slotsEl) slotsEl.classList.add('ready');
  const firstInput = slotsEl && slotsEl.querySelector('.slot-name');
  if (firstInput) firstInput.focus({ preventScroll: true });
  api.ready = true;
}

boot().catch((err) => {
  console.error(err);
  fatal('The meadow failed to wake: ' + (err && err.message ? err.message : String(err)));
});
