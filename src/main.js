// Small Gods — the clearing (first slice).
// A high-end stylized diorama: the Kindly Watcher idol, a mossy sunlit meadow,
// and twelve villagers who wander, rest and gather to pray.
import * as THREE from 'three';
import { loadStoneMaps } from './stone.js';
import { createWorld } from './world.js';
import { loadIdol } from './idol.js';
import { loadVillagers } from './villagers.js';
import { loadAvatar } from './avatar.js';
import { Soundscape } from './audio.js';
import { createCameraRig } from './cameraRig.js';
import { createPost } from './post.js';
import { DAY_LENGTH, START_TOD, makeDaylightSample, sampleDaylight } from './daylight.js';
import { createFaithWeather, MIRACLES, MIRACLE_ORDER, START_FAITH } from './weather.js';
import { clamp, lerp } from './util.js';

const params = new URLSearchParams(location.search);
const SHOT = params.has('shot');
const NO_HUD = params.has('nohud');

const stage = document.getElementById('stage');
const veil = document.getElementById('veil');
const enterBtn = document.getElementById('enter');
const veilStatus = document.getElementById('veil-status');
const veilProgress = document.getElementById('veil-progress');
const hud = document.getElementById('hud');
const soundBtn = document.getElementById('sound');
const hintEl = document.querySelector('.hint');
const hintText = document.getElementById('hint-text');
const modeBtn = document.getElementById('mode');
const modeLabel = document.getElementById('mode-label');
const flashEl = document.getElementById('flash');
const prayerNote = document.getElementById('prayer-note');
const prayerText = document.getElementById('prayer-text');
const todLabel = document.getElementById('tod-label');
const powersEl = document.getElementById('powers');
const faithNumEl = document.getElementById('faith-num');
const faithFillEl = document.getElementById('faith-fill');
const faithBarEl = document.getElementById('faith-bar');
const weatherStateEl = document.getElementById('weather-state');
const fatalEl = document.getElementById('fatal');

// clock: `?tod=` starting hour (0..24), `?day=` seconds per full day (0 freezes time)
const DAY_LEN = params.has('day') ? Math.max(0, Number(params.get('day'))) : DAY_LENGTH;
const START_HOUR = params.has('tod') ? Number(params.get('tod')) : START_TOD;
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

  setStatus('calling the villagers');
  const villagers = await loadVillagers({ world, scene, idolField: idol.collision });

  // ---------------- camera, post, audio ----------------
  const rig = createCameraRig(camera, stage, {
    az: Number(params.get('az') ?? 0.34),
    el: Number(params.get('el') ?? 0.22),
    dist: Number(params.get('dist') ?? 15),
    target: [Number(params.get('tx') ?? 0), Number(params.get('ty') ?? 2.7), Number(params.get('tz') ?? 0)],
    autoDrift: !SHOT,
  });
  rig.update(0.016);

  const post = createPost(renderer, scene, camera, {
    bloomStrength: 0.17,
    samples: SHOT ? 2 : 4,
  });
  if (params.has('nopost')) post.enabled = false;

  const sound = new Soundscape();
  let muted = false;

  // the player's pilgrim (stands on the path in god view; walks when possessed)
  const avatar = await loadAvatar({ world, scene, camera, dom: stage, sound, villagers, idolField: idol.collision });
  if (params.has('hitbox')) {
    idol.group.add(idol.collision.debugMesh());
  }

  // villagers -> chimes
  villagers.onChime = (count, who) => {
    const pitch = 1 + ((who.index * 3 + count * 2) % 7);
    const pan = clamp(who.pos.x / 5.5, -0.7, 0.7);
    sound.chime(pitch, 0.62 + Math.min(count, 5) * 0.055, pan, 1.0);
  };
  villagers.onChimeEnd = (count, who) => {
    if (count === 0) {
      // a low, soft bell settles the wave
      sound.chime(0, 0.5, clamp(who.pos.x / 6, -0.4, 0.4), 0.6);
    }
  };

  // ---------------- faith & weather miracles ----------------
  const faithWx = createFaithWeather({ faith: params.has('faith') ? Number(params.get('faith')) : START_FAITH });
  faithWx.onLightning = (dir, delay, strength) => { sound.thunder(strength, delay); };
  // `?weather=rain|storm|sunbeam` starts a weather immediately (good for stills)
  if (params.has('weather')) faithWx.setWeatherInstant(params.get('weather'), true);

  const wxButtons = {};
  document.querySelectorAll('.weather-btn').forEach((b) => {
    wxButtons[b.dataset.weather] = b;
    b.addEventListener('click', () => { castWeather(b.dataset.weather); b.blur(); });
  });

  /** Spend faith on a weather miracle. Returns true when it took. */
  function castWeather(type) {
    const m = MIRACLES[type];
    if (!m) return false;
    if (!hud.classList.contains('visible')) return false;
    if (!faithWx.cast(type)) {
      // not enough faith: the meter gives a little shake
      if (powersEl) {
        powersEl.classList.remove('deny');
        void powersEl.offsetWidth;
        powersEl.classList.add('deny');
      }
      return false;
    }
    // a chime to announce the miracle (rain: soft falling thirds; sunbeam: bright lift; storm: low bell)
    if (type === 'rain') { sound.chime(3, 0.42, 0, 0.7); sound.chime(4, 0.32, 0.15, 0.6); }
    else if (type === 'sunbeam') { sound.chime(5, 0.46, -0.15, 1.0); sound.chime(8, 0.4, 0.2, 1.0); }
    else { sound.chime(0, 0.52, 0, 0.5); sound.chime(0, 0.36, -0.25, 0.4); }
    if (powersEl) {
      powersEl.classList.remove('spent');
      void powersEl.offsetWidth;
      powersEl.classList.add('spent');
      setTimeout(() => powersEl.classList.remove('spent'), 900);
    }
    updatePowersHud();
    return true;
  }

  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
    if (!veil.classList.contains('hidden')) return; // not on the title veil
    const idx = ['Digit1', 'Digit2', 'Digit3'].indexOf(e.code);
    if (idx < 0) return;
    if (castWeather(MIRACLE_ORDER[idx])) e.preventDefault();
  });

  const powerCache = { faith: -1, state: '', charging: null };
  function updatePowersHud() {
    if (NO_HUD || !powersEl) return;
    const st = faithWx.state;
    const f = Math.floor(st.faith + 1e-6);
    if (f !== powerCache.faith) {
      powerCache.faith = f;
      if (faithNumEl) faithNumEl.textContent = String(f);
      if (faithFillEl) faithFillEl.style.width = Math.round((st.faith / st.max) * 100) + '%';
      if (faithBarEl) faithBarEl.setAttribute('aria-valuenow', String(f));
    }
    for (const type of MIRACLE_ORDER) {
      const b = wxButtons[type];
      if (!b) continue;
      const afford = st.faith >= MIRACLES[type].cost;
      if (b.disabled !== !afford) b.disabled = !afford;
      const act = st.weather === type;
      if (b.classList.contains('active') !== act) {
        b.classList.toggle('active', act);
        b.setAttribute('aria-pressed', act ? 'true' : 'false');
      }
    }
    const charging = st.lastGain > 0.0005;
    if (charging !== powerCache.charging) { powerCache.charging = charging; powersEl.classList.toggle('charging', charging); }
    const stateTxt = st.weather === 'clear' ? 'clear skies' : `${MIRACLES[st.weather].verb} \u00b7 ${Math.max(0, Math.ceil(st.timeLeft))}s`;
    if (stateTxt !== powerCache.state) {
      powerCache.state = stateTxt;
      if (weatherStateEl) weatherStateEl.textContent = stateTxt;
    }
  }

  // ---------------- modes: god's-eye orbit <-> walking the meadow ----------------
  let mode = 'god';
  let hintTimer = 0;
  const HINTS = {
    god: 'drag to look around · scroll to draw near',
    avatar: 'WASD to walk · Shift to run · Space to leap · drag to look',
  };

  function refreshHint(ms) {
    if (!hintEl) return;
    hintEl.classList.remove('faded');
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => hintEl.classList.add('faded'), ms);
  }

  function setMode(next, { silent = false, flash = true } = {}) {
    next = next === 'avatar' ? 'avatar' : 'god';
    if (next === mode) return;
    mode = next;
    const onFoot = mode === 'avatar';
    if (onFoot) sim.introActive = false;
    rig.enabled = !onFoot;
    avatar.setActive(onFoot);
    if (!onFoot) rig.update(0); // put the orbit camera back right away, under the flash

    modeBtn.classList.toggle('avatar', onFoot);
    modeBtn.setAttribute('aria-label', onFoot ? 'Return to the god view' : 'Walk the meadow as the pilgrim');
    modeBtn.title = onFoot ? 'Return to the sky (Tab)' : 'Walk the meadow (Tab)';
    modeLabel.textContent = onFoot ? 'Return to the sky' : 'Walk the meadow';
    hintText.textContent = HINTS[mode];
    if (hud.classList.contains('visible')) refreshHint(onFoot ? 12000 : 9000);

    if (flash) {
      flashEl.classList.remove('on');
      void flashEl.offsetWidth; // restart the bloom
      flashEl.classList.add('on');
    }
    if (!silent) {
      // a soft two-note lift when stepping down, a cooler bell when rising back up
      if (onFoot) { sound.chime(4, 0.42, 0, 0.8); sound.chime(7, 0.3, 0, 0.7); }
      else sound.chime(2, 0.38, 0, 0.7);
    }
  }

  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab' || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!veil.classList.contains('hidden')) return; // leave Tab alone on the title veil
    e.preventDefault();
    if (e.repeat) return;
    setMode(mode === 'god' ? 'avatar' : 'god');
  });
  modeBtn.addEventListener('click', () => {
    setMode(mode === 'god' ? 'avatar' : 'god');
    modeBtn.blur(); // keep Space for leaping, not re-clicking the pill
  });

  // ---------------- looping ----------------
  let last = performance.now() / 1000;
  const sim = {
    time: 0, prayer: 0, intro: 0, introActive: false,
    tod: ((START_HOUR % 24) + 24) % 24, dayLength: DAY_LEN, night: 0,
  };
  const daytime = makeDaylightSample();
  const HOME = { az: rig.home.az, el: rig.home.el, dist: rig.home.dist };

  // Sample the clock + weather and push them into the world, grade, sound and HUD.
  function applyTime(wx) {
    sampleDaylight(sim.tod, daytime);
    world.setDaylight(daytime);
    if (wx) world.setWeather(wx);
    // overcast dims the frame a touch; a sunbeam lifts it
    const dim = wx ? wx.rain * 0.05 + wx.storm * 0.05 : 0;
    const glow = wx ? wx.beam * 0.05 : 0;
    renderer.toneMappingExposure = BASE_EXPOSURE * daytime.exposure * (1 - dim + glow);
    sound.setNight(daytime.night);
    if (wx) sound.setWeather(wx.rain, wx.storm);
    sim.night = daytime.night;
    if (todLabel && todLabel.textContent !== daytime.label) todLabel.textContent = daytime.label;
  }

  function step(dt) {
    sim.time += dt;
    if (sim.dayLength > 0) sim.tod = (sim.tod + (dt * 24) / sim.dayLength) % 24;

    // villagers first: their prayers are what feed faith this step
    const prayer = villagers.update(dt, sim.time);
    sim.prayer = prayer;
    faithWx.addPrayers(villagers.prayingCount, dt);
    faithWx.update(dt);
    const wx = faithWx.state;
    applyTime(wx);

    if (sim.introActive && mode === 'god') {
      sim.intro = Math.min(1, sim.intro + dt / 4.2);
      const t = sim.intro;
      const e = 1 - Math.pow(1 - t, 3); // easeOutCubic: swift, then settles
      const e2 = t * t * (3 - 2 * t);
      rig.setView(lerp(-0.42, HOME.az, e2), lerp(0.40, HOME.el, e), lerp(21.5, HOME.dist, e));
      if (t >= 1) sim.introActive = false;
    }
    avatar.update(dt, sim.time); // places its own follow camera when active
    if (mode === 'god') rig.update(dt);
    world.update(dt, sim.time, camera);
    idol.update(dt, sim.time, camera, prayer, daytime.night);
    sound.prayer = prayer;
    sound.update(dt, sim.time);
    return prayer;
  }

  function frame() {
    const now = performance.now() / 1000;
    const dt = Math.min(now - last, 0.05);
    last = now;
    const prayer = step(dt);
    post.render(dt, sim.time, prayer, sim.night, faithWx.state);
    updateHud(prayer);
    updatePowersHud();
  }

  // ---------------- HUD ----------------
  let hudPrayerOn = false;
  let lastHintTouch = 0;
  function updateHud(prayer) {
    if (NO_HUD) return;
    const on = prayer > 0.22;
    if (on !== hudPrayerOn) {
      hudPrayerOn = on;
      prayerNote.classList.toggle('on', on);
    }
    if (on) {
      const n = villagers.prayingCount;
      const txt = n >= 6 ? 'the ember answers' : n >= 3 ? 'prayers rise together' : 'a prayer rises';
      if (prayerText.textContent !== txt) prayerText.textContent = txt;
    }
  }

  soundBtn.addEventListener('click', () => {
    muted = !muted;
    sound.setMuted(muted);
    soundBtn.classList.toggle('muted', muted);
    soundBtn.setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound');
  });

  function enter() {
    if (enterBtn.disabled) return;
    enterBtn.disabled = true;
    sound.start();
    veil.classList.add('hidden');
    hud.classList.remove('visible');
    if (!NO_HUD) hud.classList.add('visible');
    hud.setAttribute('aria-hidden', 'false');
    sim.intro = 0;
    sim.introActive = true;
    refreshHint(14000);
    updatePowersHud();
    if (params.get('mode') === 'avatar') setMode('avatar', { silent: true, flash: false });
  }
  enterBtn.addEventListener('click', enter);

  window.addEventListener('resize', () => {
    const w = window.innerWidth, h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    post.setSize(w, h, renderer.getPixelRatio());
  });

  // ---------------- debug / automation hook ----------------
  const api = {
    THREE, scene, camera, renderer, world, idol, villagers, avatar, sound, rig, post, sim,
    daylight: daytime,
    faithWx,
    ready: false,
    enter,
    setMode,
    get mode() { return mode; },
    get faith() { return faithWx.state.faith; },
    setFaith(v) { faithWx.faith = v; updatePowersHud(); },
    castWeather,
    setView(az, el, dist) { rig.setView(az, el, dist); },
    /** Jump the clock to a given hour (0..24) and apply it immediately. */
    setTime(tod) { sim.tod = ((tod % 24) + 24) % 24; applyTime(faithWx.state); updatePowersHud(); },
    startWave() { villagers.startWave(); },
    advance(seconds) {
      let left = seconds;
      while (left > 0) { const d = Math.min(0.05, left); step(d); left -= d; }
      post.render(0.016, sim.time, sim.prayer, sim.night, faithWx.state);
      updateHud(sim.prayer); updatePowersHud();
    },
    /** Fast-forward without rendering (for tests / automation). */
    simulate(seconds) {
      let left = seconds;
      while (left > 0) { const d = Math.min(0.05, left); step(d); left -= d; }
      updateHud(sim.prayer); updatePowersHud();
    },
    render() { post.render(0.016, sim.time, sim.prayer, sim.night, faithWx.state); },
  };
  window.__game = api;
  applyTime(faithWx.state);
  updatePowersHud();

  // ---------------- first render / shot mode ----------------
  if (SHOT) {
    veil.style.transition = 'none'; // no fades in stills
    if (hud) hud.style.transition = 'none';
    veil.classList.add('hidden');
    if (params.has('wave')) villagers.startWave();
    if (params.get('mode') === 'avatar') setMode('avatar', { silent: true, flash: false });
    const pre = Number(params.get('t') ?? 0);
    if (pre > 0) {
      let left = pre;
      while (left > 0) { const d = Math.min(0.05, left); step(d); left -= d; }
    }
    if (params.has('hud')) hud.classList.add('visible');
    updatePowersHud();
    // compile shaders up front so the first frame is complete
    renderer.compile(scene, camera);
    post.render(0.016, sim.time, sim.prayer, sim.night, faithWx.state);
    renderer.setAnimationLoop(frame);
    api.ready = true;
    return;
  }

  // warm up compilations while the veil is still up
  post.render(0.016, 0, 0);
  renderer.setAnimationLoop(frame);
  veilProgress.classList.add('done');
  enterBtn.disabled = false;
  enterBtn.focus({ preventScroll: true });
  api.ready = true;
}

boot().catch((err) => {
  console.error(err);
  fatal('The meadow failed to wake: ' + (err && err.message ? err.message : String(err)));
});
