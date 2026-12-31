// Procedural soundscape — rebuilt from scratch as a small, explicit mixer.
// Everything is synthesised with the Web Audio API (no audio files, no samples).
//
//   destination ◄─ compressor ◄─ master (volume / mute)
//                                  ▲
//   buses (one GainNode each, all feeding master):
//     pad      — the only continuous sound: a very soft warm chord drone
//     birds    — daytime songbirds, sparse one-shots
//     crickets — night chirps, sparse one-shots
//     chimes   — FM bells (prayers, milestones)
//     voices   — animal calls: bleat, cluck, moo
//     fx       — thunk, splash, footsteps, raindrops, thunder
//     swell    — the idol waking
//     weather  — rain hiss + storm rumble while a weather power is active
//
// Rain and storm noise beds are created and started ONLY while that weather is
// actually active, and stopped again when the sky clears. There is no river,
// no wind and no leaf noise anywhere in this file.
//
// Public API (used by main.js / avatar.js, all safe to call before start()):
//   start()  update(dt, time)  setMuted(bool)  setNight(0..1)  setWeather(rain, storm)
//   chime(pitchIndex, level, pan, bright)  swell()
//   bleat(strength)  cluck(strength)  moo(strength)
//   thunk(strength)  splash(strength)  footstep(running, level)  thunder(strength, delay)
//   describe()  — snapshot of mixer gains for debugging / tests

const PENTA = [293.66, 329.63, 369.99, 440.0, 493.88, 587.33, 659.25, 739.99, 880.0]; // D major pentatonic
const CHORDS = [
  [146.83, 220.0, 369.99, 329.63], // D  add9
  [123.47, 185.0, 293.66, 277.18], // Bm7
  [98.0, 146.83, 246.94, 369.99],  // Gmaj7
  [110.0, 164.81, 246.94, 329.63], // Asus4
  [146.83, 220.0, 329.63, 440.0],  // D
  [164.81, 246.94, 369.99, 440.0], // Em9-ish
];

const clamp01 = (v) => Math.max(0, Math.min(1, Number.isFinite(+v) ? +v : 0));

/** Fixed mix levels (all applied before the master volume, default 0.8). Deliberately gentle. */
export const MIX = {
  pad: 0.075,          // very quiet bed (the old pad was 0.55 — this is ~7× lower)
  birds: 0.55,
  crickets: 0.60,
  chimes: 0.55,
  voices: 0.70,
  fx: 0.65,
  swell: 0.55,
  weather: 0.16,       // rain / storm beds (silent unless that weather is cast)
  reverbReturn: 0.32,
};

export class Soundscape {
  constructor() {
    this.ctx = null;
    this.started = false;
    this.muted = false;
    this.volume = 0.8;

    // channels written by main.js
    this.prayer = 0;       // 0..1 — opens the faint shimmer above the pad
    this.night = 0;        // 0..1 — crickets at night, birds by day
    this.rain = 0;         // 0..1 — weather channels
    this.storm = 0;        // 0..1

    this.buses = {};
    this._weather = null;      // { rainSrc, rumSrc, rainLevel, stormLevel } only while raining
    this._weatherOffAt = null;
    this._chordTimer = null;

    this._nextBird = 0;
    this._nextCricket = 0;
    this._nextDrip = 0;
    this._chordIndex = 0;
  }

  // =========================================================================
  //  Lifecycle & mixer
  // =========================================================================

  async start() {
    if (this.started) {
      if (this.ctx && this.ctx.state === 'suspended') await this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
      if (this.ctx.state === 'suspended') await this.ctx.resume();
      this._build();
      this.started = true;
    } catch (err) {
      console.warn('Audio unavailable', err);
    }
  }

  _ready() {
    return !!(this.ctx && this.ctx.state === 'running' && !this.muted);
  }

  _build() {
    const ctx = this.ctx;
    const t = ctx.currentTime;

    // ---- output: master → gentle compressor → speakers ----
    this.master = ctx.createGain();
    this.master.gain.setValueAtTime(0.0001, t);
    this.master.gain.exponentialRampToValueAtTime(this.volume, t + 1.6);
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12;
    comp.knee.value = 12;
    comp.ratio.value = 2;
    comp.attack.value = 0.008;
    comp.release.value = 0.25;
    this.master.connect(comp);
    comp.connect(ctx.destination);

    // ---- one shared, quiet convolver reverb ----
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this._impulse(2.6, 3.0);
    const revOut = ctx.createGain();
    revOut.gain.value = MIX.reverbReturn;
    this.reverb.connect(revOut);
    revOut.connect(this.master);

    // ---- buses: every sound goes through exactly one of these ----
    const bus = (name, gain) => {
      const g = ctx.createGain();
      g.gain.value = gain;
      g.connect(this.master);
      this.buses[name] = g;
      return g;
    };
    const padBus = bus('pad', MIX.pad);
    bus('birds', MIX.birds);
    bus('crickets', MIX.crickets);
    bus('chimes', MIX.chimes);
    bus('voices', MIX.voices);
    bus('fx', MIX.fx);
    bus('swell', MIX.swell);
    bus('weather', MIX.weather);

    // ---- shared pink-noise buffer (one-shots + weather beds; normalised to ±1) ----
    this.noiseBuf = this._noiseBuffer(5.0);

    // ---- pad: four warm voices with a slow tremolo, low-passed and very quiet ----
    const padLP = ctx.createBiquadFilter();
    padLP.type = 'lowpass';
    padLP.frequency.value = 640;
    padLP.Q.value = 0.4;
    padLP.connect(padBus);
    const padWet = ctx.createGain();
    padWet.gain.value = 0.22;
    padLP.connect(padWet);
    padWet.connect(this.reverb);
    this.padFilter = padLP;

    this.voices = []; // triples of [gain, osc1, osc2]
    CHORDS[0].forEach((freq, i) => {
      const vg = ctx.createGain();
      vg.gain.value = i === 0 ? 0.20 : 0.10;
      const o1 = ctx.createOscillator();
      o1.type = i === 0 ? 'sine' : 'triangle';
      o1.frequency.value = freq;
      o1.detune.value = -4 - i;
      const o2 = ctx.createOscillator();
      o2.type = 'sine';
      o2.frequency.value = freq;
      o2.detune.value = 5 + i * 0.6;
      const mix = ctx.createGain();
      mix.gain.value = 0.5;
      o1.connect(mix);
      o2.connect(mix);
      mix.connect(vg);
      vg.connect(padLP);
      // each voice breathes slowly on its own
      const trem = ctx.createOscillator();
      trem.frequency.value = 0.05 + i * 0.013;
      const tg = ctx.createGain();
      tg.gain.value = vg.gain.value * 0.3;
      trem.connect(tg);
      tg.connect(vg.gain);
      o1.start(t);
      o2.start(t);
      trem.start(t);
      this.voices.push(vg, o1, o2);
    });

    // a faint D6 shimmer above the pad that opens as prayer rises (still via padBus)
    this.haloGain = ctx.createGain();
    this.haloGain.gain.value = 0;
    const haloOsc = ctx.createOscillator();
    haloOsc.type = 'sine';
    haloOsc.frequency.value = 1174.66;
    haloOsc.connect(this.haloGain);
    this.haloGain.connect(padBus);
    haloOsc.start(t);

    // slow chord drift every 11 s
    this._chordTimer = setInterval(() => this._nextChordStep(), 11000);
  }

  _nextChordStep() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    this._chordIndex = (this._chordIndex + 1) % CHORDS.length;
    const chord = CHORDS[this._chordIndex];
    const t = this.ctx.currentTime;
    for (let k = 0; k < this.voices.length; k += 3) {
      const g = this.voices[k];
      const o1 = this.voices[k + 1];
      const o2 = this.voices[k + 2];
      if (!g || !o1 || !o2) continue;
      const f = chord[k / 3] || chord[0];
      o1.frequency.setTargetAtTime(f, t, 2.4);
      o2.frequency.setTargetAtTime(f, t, 2.4);
    }
  }

  /** Route an effect's output gain to a bus, with optional pan and reverb send. */
  _connectOut(out, busName, pan = 0, send = 0) {
    const ctx = this.ctx;
    let tail = out;
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      out.connect(p);
      tail = p;
    }
    const bus = this.buses[busName];
    if (bus) tail.connect(bus);
    if (send > 0 && this.reverb) {
      const s = ctx.createGain();
      s.gain.value = send;
      tail.connect(s);
      s.connect(this.reverb);
    }
  }

  // =========================================================================
  //  Channel setters (called by main.js)
  // =========================================================================

  setPrayer(level) { this.prayer = clamp01(level); }

  /** 0 = full day, 1 = deep night (birds hush, crickets start, pad darkens). */
  setNight(level) { this.night = clamp01(level); }

  /** Weather channels 0..1: rain hiss + drops, storm rumble; birds and crickets hush. */
  setWeather(rain = 0, storm = 0) {
    this.rain = clamp01(rain);
    this.storm = clamp01(storm);
  }

  setMuted(m) {
    this.muted = !!m;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(this.muted ? 0.0001 : this.volume, t, this.muted ? 0.05 : 0.15);
  }

  // =========================================================================
  //  Per-frame update: weather beds, rain drops, birds, crickets, pad
  // =========================================================================

  update(dt, time) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const live = !this.muted;

    // ---- 1) weather beds: created only while it is really raining / storming ----
    const wantWeather = this.rain > 0.003 || this.storm > 0.003;
    if (wantWeather && !this._weather) this._makeWeatherBeds();
    if (this._weather) {
      const w = this._weather;
      w.rainLevel.gain.setTargetAtTime(this.rain, t, 0.25);
      w.stormLevel.gain.setTargetAtTime(this.storm, t, 0.35);
      if (!wantWeather) {
        if (this._weatherOffAt == null) this._weatherOffAt = t + 1.1;
        if (t >= this._weatherOffAt) {
          this._weatherOffAt = null;
          this._stopWeatherBeds();
        }
      } else {
        this._weatherOffAt = null;
      }
    }

    // ---- 2) individual raindrop taps (tiny, only in rain) ----
    if (live && this.rain > 0.15) {
      if (this._nextDrip === 0) this._nextDrip = t + 0.06;
      if (t >= this._nextDrip) {
        this._drip(t + 0.01, this.rain);
        this._nextDrip = t + (0.07 + Math.random() * 0.16) / (0.35 + this.rain * (0.8 + 0.6 * this.storm));
      }
    } else {
      this._nextDrip = 0;
    }

    // ---- 3) songbirds: daytime only, sparse (never at night) ----
    const hush = Math.min(1, this.rain * 1.2);
    if (this._nextBird === 0) this._nextBird = t + 1.8 + Math.random() * 3.5;
    if (t >= this._nextBird) {
      if (live && this.night < 0.45 && Math.random() > hush * 0.9) {
        this._bird(t + 0.03);
        if (Math.random() < 0.35) this._bird(t + 0.4 + Math.random() * 0.7); // a second answers
      }
      this._nextBird = t + 2.8 + Math.random() * 5.5 + this.night * 8 + hush * 8;
    }

    // ---- 4) crickets: night only, quiet ----
    if (live && this.night > 0.12 && this.rain < 0.35) {
      if (this._nextCricket === 0) this._nextCricket = t + 0.45;
      if (t >= this._nextCricket) {
        this._cricket(t + 0.02);
        const rate = 0.35 + this.night * 2.2;
        this._nextCricket = t + (0.5 + Math.random() * 0.9) / rate;
      }
    } else {
      this._nextCricket = 0;
    }

    // ---- 5) pad: darkens after dark; prayer opens the faint shimmer above it ----
    this.haloGain.gain.setTargetAtTime(this.prayer * 0.35, t, 0.5);
    this.padFilter.frequency.setTargetAtTime(640 * (1 - 0.2 * this.night) + this.prayer * 220, t, 0.8);
  }

  // =========================================================================
  //  Weather beds (created lazily, stopped when clear)
  // =========================================================================

  _makeWeatherBeds() {
    if (this._weather || !this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const w = {};

    // rain hiss: high-passed noise with a gentle presence lift
    w.rainSrc = ctx.createBufferSource();
    w.rainSrc.buffer = this.noiseBuf;
    w.rainSrc.loop = true;
    w.rainSrc.playbackRate.value = 1.45;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 700; hp.Q.value = 0.4;
    const pk = ctx.createBiquadFilter();
    pk.type = 'peaking'; pk.frequency.value = 2400; pk.gain.value = 4; pk.Q.value = 0.6;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 6200; lp.Q.value = 0.3;
    w.rainLevel = ctx.createGain();
    w.rainLevel.gain.value = 0;
    w.rainSrc.connect(hp); hp.connect(pk); pk.connect(lp); lp.connect(w.rainLevel);
    w.rainLevel.connect(this.buses.weather);
    const wet = ctx.createGain();
    wet.gain.value = 0.15;
    lp.connect(wet); wet.connect(this.reverb);

    // storm rumble: low-passed noise, slow playback
    w.rumSrc = ctx.createBufferSource();
    w.rumSrc.buffer = this.noiseBuf;
    w.rumSrc.loop = true;
    w.rumSrc.playbackRate.value = 0.55;
    const rlp = ctx.createBiquadFilter();
    rlp.type = 'lowpass'; rlp.frequency.value = 130; rlp.Q.value = 0.4;
    w.stormLevel = ctx.createGain();
    w.stormLevel.gain.value = 0;
    w.rumSrc.connect(rlp); rlp.connect(w.stormLevel);
    w.stormLevel.connect(this.buses.weather);

    w.rainSrc.start(t);
    w.rumSrc.start(t);
    this._weather = w;
  }

  _stopWeatherBeds() {
    const w = this._weather;
    if (!w || !this.ctx) return;
    this._weather = null;
    const t = this.ctx.currentTime;
    try { w.rainSrc.stop(t + 0.05); } catch (e) { /* already stopped */ }
    try { w.rumSrc.stop(t + 0.05); } catch (e) { /* already stopped */ }
    setTimeout(() => {
      try { w.rainSrc.disconnect(); w.rumSrc.disconnect(); } catch (e) { /* gone */ }
    }, 500);
  }

  // =========================================================================
  //  Small synthesis helpers
  // =========================================================================

  /** Shared pink-ish noise buffer, normalised to ±1 with a soft looping seam. */
  _noiseBuffer(seconds) {
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let b0 = 0, b1 = 0, b2 = 0, peak = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        // Paul Kellet pink noise filter
        b0 = 0.99765 * b0 + white * 0.099046;
        b1 = 0.963 * b1 + white * 0.2965164;
        b2 = 0.57 * b2 + white * 1.0526913;
        const v = b0 + b1 + b2 + white * 0.1848;
        d[i] = v;
        const a = Math.abs(v);
        if (a > peak) peak = a;
      }
      const norm = peak > 1e-6 ? 0.92 / peak : 1;
      for (let i = 0; i < len; i++) d[i] *= norm;
      const fade = Math.min(2048, len >> 2);
      for (let i = 0; i < fade; i++) {
        const k = i / fade;
        d[i] = d[i] * k + d[len - fade + i] * (1 - k);
      }
    }
    return buf;
  }

  _impulse(seconds = 2.6, decay = 3.0) {
    const ctx = this.ctx;
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * seconds);
    const buf = ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const k = i / len;
        const env = Math.pow(1 - k, decay) * (1 - Math.exp(-i / (rate * 0.012)));
        const white = Math.random() * 2 - 1;
        last = last * 0.72 + white * 0.28;
        d[i] = last * env * 0.9;
      }
    }
    return buf;
  }

  /** One raindrop tapping a leaf — a tiny resonant noise ping. */
  _drip(t, level = 1) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.playbackRate.value = 1.0 + Math.random() * 1.2;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1600 + Math.random() * 2600;
    bp.Q.value = 3.0;
    const g = ctx.createGain();
    const peak = (0.012 + Math.random() * 0.028) * level;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.04 + Math.random() * 0.03);
    src.connect(bp); bp.connect(g);
    this._connectOut(g, 'fx', Math.random() * 1.8 - 0.9, 0.25);
    src.start(t, Math.random() * 4, 0.1);
    setTimeout(() => { try { g.disconnect(); } catch (e) { /* gone */ } }, 260);
  }

  // =========================================================================
  //  One-shots — ambience
  // =========================================================================

  /** A small songbird phrase: 2–5 short sine notes. */
  _bird(t) {
    const ctx = this.ctx;
    const out = ctx.createGain();
    out.gain.value = 0.032 + Math.random() * 0.028;
    this._connectOut(out, 'birds', Math.random() * 1.6 - 0.8, 0.25);
    const base = 1900 + Math.random() * 1700;
    const kind = Math.floor(Math.random() * 4);
    const notes = kind === 0 ? 2 + Math.floor(Math.random() * 2) : kind === 1 ? 4 + Math.floor(Math.random() * 3) : kind === 2 ? 2 : 3 + Math.floor(Math.random() * 2);
    let tt = t;
    for (let i = 0; i < notes; i++) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      const dur = kind === 1 ? 0.07 + Math.random() * 0.03 : 0.11 + Math.random() * 0.09;
      let f0, f1;
      if (kind === 1) { f0 = base * (1 + i * 0.045); f1 = f0 * 1.14; }            // trill, rising
      else if (kind === 2) { f0 = base * (i === 0 ? 1.0 : 0.86); f1 = f0 * (i === 0 ? 1.28 : 0.92); } // "pee-wee"
      else if (kind === 3) { f0 = base * (1.12 - i * 0.06); f1 = f0 * 0.86; }      // descending warble
      else { f0 = base * (0.95 + Math.random() * 0.2); f1 = f0 * 1.22; }           // simple chirps
      osc.frequency.setValueAtTime(f0, tt);
      osc.frequency.exponentialRampToValueAtTime(Math.max(300, f1), tt + dur * 0.85);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, tt);
      g.gain.exponentialRampToValueAtTime(1, tt + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, tt + dur);
      osc.connect(g); g.connect(out);
      osc.start(tt);
      osc.stop(tt + dur + 0.03);
      tt += dur + (kind === 2 ? 0.1 : 0.045 + Math.random() * 0.04);
    }
    setTimeout(() => { try { out.disconnect(); } catch (e) { /* gone */ } }, (tt - t + 0.6) * 1000);
  }

  /** Night crickets: a few high, dry sine pulses with a random pan. */
  _cricket(t) {
    const ctx = this.ctx;
    const out = ctx.createGain();
    out.gain.value = 0.006 + Math.random() * 0.007;
    this._connectOut(out, 'crickets', Math.random() * 1.9 - 0.95, 0.15);
    const f = 3600 + Math.random() * 1100;
    const pulses = 3 + Math.floor(Math.random() * 4);
    const gap = 0.042 + Math.random() * 0.035;
    let tt = t;
    for (let i = 0; i < pulses; i++) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = f * (1 + (Math.random() - 0.5) * 0.03);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, tt);
      g.gain.exponentialRampToValueAtTime(1, tt + 0.007);
      g.gain.exponentialRampToValueAtTime(0.0001, tt + 0.03);
      osc.connect(g); g.connect(out);
      osc.start(tt);
      osc.stop(tt + 0.05);
      tt += gap;
    }
    setTimeout(() => { try { out.disconnect(); } catch (e) { /* gone */ } }, (tt - t + 0.6) * 1000);
  }

  /** FM bell. pitchIndex 0..8 into D major pentatonic; level 0..1. */
  chime(pitchIndex = 0, level = 0.6, pan = 0, bright = 1) {
    if (!this._ready()) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + 0.02;
    const f = PENTA[((pitchIndex % PENTA.length) + PENTA.length) % PENTA.length] * (pitchIndex >= PENTA.length ? 2 : 1);
    const out = ctx.createGain();
    out.gain.value = 0.065 * level;
    this._connectOut(out, 'chimes', pan, 0.3);
    const partials = [
      { ratio: 1, amp: 1.0, decay: 2.6, mod: 2.0, modDecay: 0.5 },
      { ratio: 2.0, amp: 0.36, decay: 1.7, mod: 3.0, modDecay: 0.35 },
      { ratio: 3.01, amp: 0.16 * bright, decay: 1.1, mod: 4.0, modDecay: 0.22 },
      { ratio: 4.2, amp: 0.07 * bright, decay: 0.7, mod: 5.0, modDecay: 0.15 },
    ];
    for (const q of partials) {
      const car = ctx.createOscillator();
      car.type = 'sine';
      car.frequency.value = f * q.ratio;
      const mod = ctx.createOscillator();
      mod.type = 'sine';
      mod.frequency.value = f * q.ratio * q.mod;
      const modG = ctx.createGain();
      modG.gain.setValueAtTime(f * q.ratio * 1.8 * bright, t);
      modG.gain.exponentialRampToValueAtTime(f * q.ratio * 0.05, t + q.modDecay);
      mod.connect(modG); modG.connect(car.frequency);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(q.amp, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + q.decay);
      car.connect(g); g.connect(out);
      car.start(t); mod.start(t);
      car.stop(t + q.decay + 0.1); mod.stop(t + q.decay + 0.1);
    }
    setTimeout(() => { try { out.disconnect(); } catch (e) { /* gone */ } }, 4200);
  }

  /** The idol waking: a low, warm sine swell under the chimes. */
  swell() {
    if (!this._ready()) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + 0.02;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.linearRampToValueAtTime(0.16, t + 0.5);
    out.gain.exponentialRampToValueAtTime(0.0001, t + 3.6);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 340; lp.Q.value = 0.5;
    for (const f of [73.42, 110.0, 146.83, 220.0]) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = f < 100 ? 0.9 : 0.42;
      o.connect(g); g.connect(lp);
      o.start(t); o.stop(t + 3.8);
    }
    lp.connect(out);
    this._connectOut(out, 'swell', 0, 0.35);
    setTimeout(() => { try { out.disconnect(); } catch (e) { /* gone */ } }, 4000);
  }

  // =========================================================================
  //  One-shots — weather
  // =========================================================================

  /** Thunder: a low rolling noise rumble with a short brighter crack. */
  thunder(strength = 1, delay = 0) {
    if (!this._ready()) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + Math.max(0, delay) + 0.03;
    const pan = Math.random() * 1.2 - 0.6;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf; src.loop = true; src.playbackRate.value = 0.42;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(420, t);
    lp.frequency.exponentialRampToValueAtTime(70, t + 1.7);
    lp.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.26 * strength, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.09 * strength, t + 0.4);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.8);
    src.connect(lp); lp.connect(g);
    this._connectOut(g, 'fx', pan, 0.25);
    src.start(t, Math.random() * 3, 3.0);

    const csrc = ctx.createBufferSource();
    csrc.buffer = this.noiseBuf; csrc.playbackRate.value = 1.3;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 850; bp.Q.value = 0.5;
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.0001, t);
    cg.gain.exponentialRampToValueAtTime(0.09 * strength, t + 0.012);
    cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
    csrc.connect(bp); bp.connect(cg);
    this._connectOut(cg, 'fx', pan, 0.2);
    csrc.start(t, Math.random() * 3, 0.42);

    setTimeout(() => { try { g.disconnect(); cg.disconnect(); } catch (e) { /* gone */ } }, 3400);
  }

  // =========================================================================
  //  One-shots — animal voices
  // =========================================================================

  /** A goat kid's bleat: a bright, vibrato "meh-eh-eh". */
  bleat(strength = 1) {
    if (!this._ready()) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + 0.02;
    const out = ctx.createGain();
    const dur = 0.5 + Math.random() * 0.18;
    out.gain.setValueAtTime(0.0001, t);
    out.gain.linearRampToValueAtTime(0.06 * strength, t + 0.05);
    out.gain.setValueAtTime(0.055 * strength, t + dur * 0.6);
    out.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.12);

    const vib = ctx.createOscillator();
    vib.frequency.value = 6.4 + Math.random() * 2;
    const vibG = ctx.createGain();
    vibG.gain.value = 15;
    vib.connect(vibG);
    const lp = ctx.createBiquadFilter();
    lp.type = 'bandpass'; lp.frequency.value = 1150; lp.Q.value = 1.2;
    const base = 340 + Math.random() * 70;
    for (const [f0, f1, g] of [[base, base * 0.76, 1.0], [base * 2.0, base * 1.55, 0.3], [base * 0.5, base * 0.42, 0.45]]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f0 * 1.08, t);
      o.frequency.exponentialRampToValueAtTime(f1, t + dur);
      vibG.connect(o.frequency);
      const og = ctx.createGain();
      og.gain.value = g;
      o.connect(og); og.connect(lp);
      o.start(t); o.stop(t + dur + 0.15);
    }
    vib.start(t); vib.stop(t + dur + 0.2);
    lp.connect(out);
    this._connectOut(out, 'voices', Math.random() * 1.2 - 0.6, 0.12);
    setTimeout(() => { try { out.disconnect(); } catch (e) { /* gone */ } }, 1400);
  }

  /** A chicken's bright, clipped clucks. */
  cluck(strength = 1) {
    if (!this._ready()) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + 0.02;
    const out = ctx.createGain();
    out.gain.value = 0.5 * strength;
    this._connectOut(out, 'voices', Math.random() * 1.2 - 0.6, 0.08);
    const n = 2 + (Math.random() < 0.5 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const t0 = t + i * (0.115 + Math.random() * 0.03);
      const o = ctx.createOscillator();
      o.type = 'square';
      const base = 720 + Math.random() * 120;
      o.frequency.setValueAtTime(base * 0.7, t0);
      o.frequency.exponentialRampToValueAtTime(base * 1.25, t0 + 0.03);
      o.frequency.exponentialRampToValueAtTime(base * 0.6, t0 + 0.09);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = 1500; bp.Q.value = 1.6;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.05 * strength, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.1);
      o.connect(bp); bp.connect(g); g.connect(out);
      o.start(t0); o.stop(t0 + 0.14);
    }
    setTimeout(() => { try { out.disconnect(); } catch (e) { /* gone */ } }, 1200);
  }

  /** A cow's low, gentle moo. */
  moo(strength = 1) {
    if (!this._ready()) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + 0.02;
    const dur = 0.75 + Math.random() * 0.2;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 620; lp.Q.value = 2;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.linearRampToValueAtTime(0.08 * strength, t + 0.12);
    out.gain.setValueAtTime(0.07 * strength, t + dur * 0.6);
    out.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.2);
    const base = 148 + Math.random() * 16;
    for (const [mul, lvl] of [[1, 1], [2, 0.35], [0.5, 0.5]]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(base * mul * 0.86, t);
      o.frequency.exponentialRampToValueAtTime(base * mul * 1.08, t + 0.22);
      o.frequency.exponentialRampToValueAtTime(base * mul * 0.72, t + dur);
      const g = ctx.createGain();
      g.gain.value = lvl;
      o.connect(g); g.connect(lp);
      o.start(t); o.stop(t + dur + 0.25);
    }
    lp.connect(out);
    this._connectOut(out, 'voices', Math.random() * 1.2 - 0.6, 0.1);
    setTimeout(() => { try { out.disconnect(); } catch (e) { /* gone */ } }, 1800);
  }

  // =========================================================================
  //  One-shots — physical / UI
  // =========================================================================

  /** A heavy log thumping into the grass. */
  thunk(strength = 1) {
    if (!this._ready()) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + 0.01;
    // low body
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(128, t);
    o.frequency.exponentialRampToValueAtTime(52, t + 0.16);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.2 * strength, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    o.connect(g);
    this._connectOut(g, 'fx', 0, 0.05);
    o.start(t); o.stop(t + 0.3);
    // grassy noise puff
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.playbackRate.value = 0.8;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 520; bp.Q.value = 1.4;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.0001, t);
    ng.gain.exponentialRampToValueAtTime(0.11 * strength, t + 0.008);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    src.connect(bp); bp.connect(ng);
    this._connectOut(ng, 'fx', 0, 0.05);
    src.start(t, Math.random() * 3, 0.12);
    setTimeout(() => { try { g.disconnect(); ng.disconnect(); } catch (e) { /* gone */ } }, 500);
  }

  /** Falling into the river: a bright splash and a scatter of droplets (one-shot, never a bed). */
  splash(strength = 1) {
    if (!this._ready()) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + 0.02;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf; src.playbackRate.value = 1.2;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1500, t);
    bp.frequency.exponentialRampToValueAtTime(420, t + 0.45);
    bp.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.2 * strength, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
    src.connect(bp); bp.connect(g);
    this._connectOut(g, 'fx', 0, 0.2);
    src.start(t, Math.random() * 4, 0.7);
    for (let i = 0; i < 4; i++) this._drip(t + 0.12 + Math.random() * 0.4, 0.8 * strength);
    setTimeout(() => { try { g.disconnect(); } catch (e) { /* gone */ } }, 900);
  }

  /** Soft grass footfall: a tiny band-passed puff with a low thud. */
  footstep(running = false, level = 1) {
    if (!this._ready()) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + 0.008;
    const dur = running ? 0.11 : 0.085;
    const peak = (running ? 0.075 : 0.05) * (Number.isFinite(+level) ? +level : 1);

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.playbackRate.value = running ? 1.35 + Math.random() * 0.4 : 0.95 + Math.random() * 0.3;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = running ? 820 + Math.random() * 320 : 560 + Math.random() * 240;
    bp.Q.value = 0.8;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 140;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.014);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(bp); bp.connect(hp); hp.connect(g);
    this._connectOut(g, 'fx', 0, 0);
    src.start(t, Math.random() * 4.5, dur + 0.04);

    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(running ? 92 : 76, t);
    o.frequency.exponentialRampToValueAtTime(46, t + dur);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.0001, t);
    og.gain.exponentialRampToValueAtTime(peak * 1.1, t + 0.016);
    og.gain.exponentialRampToValueAtTime(0.0001, t + dur * 1.1);
    o.connect(og);
    this._connectOut(og, 'fx', 0, 0);
    o.start(t); o.stop(t + dur + 0.06);
    setTimeout(() => { try { g.disconnect(); og.disconnect(); } catch (e) { /* gone */ } }, 500);
  }

  // =========================================================================
  //  Debug snapshot
  // =========================================================================

  describe() {
    const val = (node) => (node && node.gain ? +node.gain.value.toFixed(4) : null);
    const buses = {};
    for (const k of Object.keys(this.buses)) buses[k] = val(this.buses[k]);
    const w = this._weather;
    return {
      started: this.started,
      ctxState: this.ctx ? this.ctx.state : 'none',
      muted: this.muted,
      volume: this.volume,
      master: val(this.master),
      buses,
      weather: {
        rain: +this.rain.toFixed(3),
        storm: +this.storm.toFixed(3),
        bedsRunning: !!w,
        rainLevel: w ? val(w.rainLevel) : 0,
        stormLevel: w ? val(w.stormLevel) : 0,
      },
      night: +this.night.toFixed(2),
      prayer: +this.prayer.toFixed(2),
    };
  }
}
