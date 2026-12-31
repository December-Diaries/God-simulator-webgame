// Procedural soundscape — a cozy, faint Stardew-Valley / Pokémon-ish toy band.
// Everything is synthesised with the Web Audio API (no audio files, no samples).
//
// There is exactly ONE soundscape: a warm looping town/route tune plus two tiny
// "god" jingles (chime = soft two-note pluck blip, swell = the idol waking).
// No ambience beds, no weather noise, no animal calls, no footsteps, no thunks,
// no splashes. The whole mix is deliberately faint (see MIX and master volume).
//
//   destination ◄─ compressor ◄─ master (volume 0.6 / mute)
//                                  ▲
//   buses:  music  (melody lead + arpeggio + bass)
//           drums  (soft kick / brush snare / shaker — daytime only)
//           bells  (chime blips and the swell jingle)
//           └ one quiet shared convolver reverb feeds master
//
// The tune: 16 bars of D major at 96 BPM on an 8th-note grid, I–vi–IV–V flavoured
// (D | Bm | G | A | D | Bm | Em | A ‖ G | A | F#m | Bm | G | A | D | A7), a
// singing triangle/square lead, plucked arpeggio, round triangle bass and soft
// drums. At night the drums fade out and the lead mellows to a music-box tone.
//
// Public API (used by main.js, all safe to call before start()):
//   start()  update(dt, time)  setMuted(bool)  setNight(0..1)
//   chime(pitchIndex, level, pan, bright)  swell()
//   describe()  — snapshot of mixer gains + scheduler state for debugging / tests

const BPM = 96;
const BEAT = 60 / BPM;           // 0.625 s
const STEP = BEAT / 2;           // 8th note = 0.3125 s
const STEPS_PER_BAR = 8;
const BARS = 16;
const TOTAL_STEPS = BARS * STEPS_PER_BAR;
const LOOKAHEAD = 0.14;          // schedule this far ahead (seconds)

const PENTA = [293.66, 329.63, 369.99, 440.0, 493.88, 587.33, 659.25, 739.99, 880.0]; // D major pentatonic
const midiFreq = (m) => 440 * Math.pow(2, (m - 69) / 12);
const clamp01 = (v) => Math.max(0, Math.min(1, Number.isFinite(+v) ? +v : 0));

/** Fixed mix levels (applied before the master volume, default 0.6). Faint on purpose. */
export const MIX = {
  music: 0.30,          // lead + arpeggio + bass
  drums: 0.26,          // soft percussion (daytime only; fades out at night)
  bells: 0.55,          // chime blips and the swell jingle
  reverbReturn: 0.24,
};

// ---- the tune ------------------------------------------------------------------

// chord tones for the plucked arpeggio (MIDI), bass root + fifth (MIDI)
const CHORDS = {
  D:   { tones: [62, 66, 69, 74], bass: 38, fifth: 45 }, // D  F# A  D
  Bm:  { tones: [59, 62, 66, 71], bass: 47, fifth: 54 }, // B  D  F# B
  G:   { tones: [55, 59, 62, 67], bass: 43, fifth: 50 }, // G  B  D  G
  A:   { tones: [57, 61, 64, 69], bass: 45, fifth: 52 }, // A  C# E  A
  Em:  { tones: [52, 55, 59, 64], bass: 40, fifth: 47 }, // E  G  B  E
  Fsm: { tones: [54, 57, 61, 66], bass: 42, fifth: 49 }, // F# A  C# F#
  A7:  { tones: [57, 61, 64, 67], bass: 45, fifth: 52 }, // A  C# E  G
};

const PROGRESSION = [
  'D', 'Bm', 'G', 'A', 'D', 'Bm', 'Em', 'A',
  'G', 'A', 'Fsm', 'Bm', 'G', 'A', 'D', 'A7',
];

// lead melody: per bar, [eighth-step 0..7, MIDI note, length in eighth-steps]
const MELODY = [
  [[0, 69, 2], [2, 74, 1], [3, 76, 1], [4, 78, 2], [6, 76, 1], [7, 74, 1]], // D
  [[0, 71, 2], [2, 74, 1], [3, 78, 1], [4, 76, 2], [6, 74, 1], [7, 71, 1]], // Bm
  [[0, 67, 1], [1, 71, 1], [2, 74, 2], [4, 71, 1], [5, 74, 1], [6, 76, 1], [7, 74, 1]], // G
  [[0, 73, 2], [2, 76, 2], [4, 81, 2], [6, 76, 1], [7, 73, 1]], // A
  [[0, 74, 2], [2, 78, 1], [3, 81, 1], [4, 78, 1], [5, 76, 1], [6, 74, 2]], // D
  [[0, 74, 1], [1, 78, 1], [2, 83, 2], [4, 81, 1], [5, 78, 1], [6, 74, 2]], // Bm
  [[0, 76, 2], [2, 79, 1], [3, 83, 1], [4, 81, 1], [5, 79, 1], [6, 76, 1], [7, 79, 1]], // Em
  [[0, 69, 2], [2, 73, 1], [3, 76, 1], [4, 81, 2], [6, 79, 1], [7, 76, 1]], // A
  [[0, 83, 2], [2, 81, 1], [3, 79, 1], [4, 74, 2], [6, 79, 1], [7, 83, 1]], // G
  [[0, 81, 2], [2, 79, 1], [3, 76, 1], [4, 73, 2], [6, 76, 1], [7, 81, 1]], // A
  [[0, 78, 2], [2, 81, 1], [3, 78, 1], [4, 76, 2], [6, 73, 2]], // F#m
  [[0, 74, 1], [1, 78, 1], [2, 83, 2], [4, 81, 1], [5, 78, 1], [6, 74, 2]], // Bm
  [[0, 79, 2], [2, 83, 1], [3, 86, 1], [4, 83, 2], [6, 81, 1], [7, 79, 1]], // G
  [[0, 81, 2], [2, 76, 2], [4, 73, 1], [5, 76, 1], [6, 81, 2]], // A
  [[0, 78, 1], [1, 81, 1], [2, 86, 2], [4, 81, 1], [5, 78, 1], [6, 74, 2]], // D
  [[0, 69, 2], [2, 73, 1], [3, 76, 1], [4, 79, 2], [6, 76, 2]], // A7
];

const ARP_PATTERN = [0, 1, 2, 3, 2, 1, 2, 1];               // chord-tone index per 8th
const ARP_VELOCITY = [1, 0.58, 0.7, 0.8, 0.64, 0.56, 0.64, 0.56];
// bass: [step, 'bass' | 'fifth', length in 8ths, velocity]
const BASS_PATTERN = [
  [0, 'bass', 2.6, 1.0],
  [3, 'fifth', 1.4, 0.62],
  [4, 'bass', 1.8, 0.82],
  [6, 'fifth', 1.4, 0.58],
];
// soft percussion (daytime): [step, velocity]
const KICKS = [[0, 1.0], [4, 0.7]];
const BRUSHES = [[2, 0.62], [6, 0.58]];
const SHAKERS = [[1, 0.85], [3, 0.6], [5, 0.8], [7, 0.58]];

export class Soundscape {
  constructor() {
    this.ctx = null;
    this.started = false;
    this.muted = false;
    this.volume = 0.6;      // master volume — the whole soundscape sits low (faint)
    this.night = 0;         // 0..1 written by main.js: night thins the drums and mellows the lead
    this._nightMix = 0;

    this.buses = {};
    this._stepIndex = 0;    // next step of the 16-bar loop to schedule
    this._nextStepTime = 0; // ctx time of that step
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
      this._stepIndex = 0;
      this._nextStepTime = this.ctx.currentTime + 0.08;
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
    this.master.gain.exponentialRampToValueAtTime(this.volume, t + 1.2);
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 14;
    comp.ratio.value = 2;
    comp.attack.value = 0.01;
    comp.release.value = 0.25;
    this.master.connect(comp);
    comp.connect(ctx.destination);

    // ---- one quiet shared convolver reverb ----
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this._impulse(1.8, 3.6);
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
    bus('music', MIX.music);
    bus('drums', MIX.drums);
    bus('bells', MIX.bells);

    // short pink-ish noise buffer for the brush snare and shaker (one-shots only)
    this.noiseBuf = this._noiseBuffer(1.2);
  }

  /** Route an output gain to a bus, with optional pan and reverb send. */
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
  //  Channel setters
  // =========================================================================

  /** 0 = day, 1 = deep night: drums fade out and the lead mellows to a music-box tone. */
  setNight(level) { this.night = clamp01(level); }

  setMuted(m) {
    this.muted = !!m;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(this.muted ? 0.0001 : this.volume, t, this.muted ? 0.05 : 0.15);
  }

  // =========================================================================
  //  Per-frame update: look-ahead scheduler for the 16-bar tune
  // =========================================================================

  update(dt, time) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;

    // ease the night/day blend
    const step = Math.max(0.001, Math.min(0.1, dt || 0.016));
    this._nightMix += (this.night - this._nightMix) * (1 - Math.exp(-1.6 * step));

    // re-sync after a suspend / hidden tab so the tune simply picks up from here
    if (this._nextStepTime < t) this._nextStepTime = t + 0.06;

    while (this._nextStepTime < t + LOOKAHEAD) {
      this._schedule(this._stepIndex, this._nextStepTime);
      this._stepIndex = (this._stepIndex + 1) % TOTAL_STEPS;
      this._nextStepTime += STEP;
    }
  }

  /** Schedule one 8th-note step of the loop at context time `t`. */
  _schedule(stepIndex, t) {
    const bar = Math.floor(stepIndex / STEPS_PER_BAR);
    const s = stepIndex % STEPS_PER_BAR;
    const n = this._nightMix;
    const chord = CHORDS[PROGRESSION[bar]];

    // 1) lead melody (one note per match)
    for (const [ms, midi, len] of MELODY[bar]) {
      if (ms === s) this._lead(midi, t, Math.max(0.12, len * STEP * 0.92), n);
    }

    // 2) plucked arpeggio, every 8th note
    const arpNote = chord.tones[ARP_PATTERN[s]];
    this._arp(arpNote, t, STEP * 1.7, ARP_VELOCITY[s], n);

    // 3) round bass
    for (const [bs, which, len, vel] of BASS_PATTERN) {
      if (bs === s) this._bass(chord[which], t, len * STEP * 0.9, vel, n);
    }

    // 4) soft drums — daytime only (fade out as night comes in)
    const day = 1 - n;
    if (day > 0.06) {
      for (const [ks, vel] of KICKS) if (ks === s) this._kick(t, vel * day);
      for (const [bs, vel] of BRUSHES) if (bs === s) this._brush(t, vel * day);
      for (const [hs, vel] of SHAKERS) if (hs === s) this._shaker(t, vel * day);
    }
  }

  // =========================================================================
  //  Instruments (all short one-shots, routed through the buses)
  // =========================================================================

  /** Lead: triangle + a little square, filtered warm; mellows to a soft music-box by night. */
  _lead(midi, t, dur, n) {
    const ctx = this.ctx;
    const f = midiFreq(midi);
    const out = ctx.createGain();
    const peak = 0.15 * (1 - 0.2 * n);
    out.gain.setValueAtTime(0.0001, t);
    out.gain.linearRampToValueAtTime(peak, t + 0.022);
    out.gain.setValueAtTime(peak * 0.78, t + Math.max(0.06, dur - 0.05));
    out.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.16);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2200 - 1000 * n;
    lp.Q.value = 0.5;

    const tri = ctx.createOscillator();
    tri.type = 'triangle';
    tri.frequency.value = f;
    tri.detune.value = -3;
    const sq = ctx.createOscillator();
    sq.type = 'square';
    sq.frequency.value = f;
    sq.detune.value = 4;
    const sqG = ctx.createGain();
    sqG.gain.value = 0.2 - 0.14 * n;   // square sparkle only by day

    tri.connect(lp);
    sq.connect(sqG); sqG.connect(lp);
    lp.connect(out);
    this._connectOut(out, 'music', 0, 0.3);

    tri.start(t); sq.start(t);
    tri.stop(t + dur + 0.2); sq.stop(t + dur + 0.2);
    setTimeout(() => { try { out.disconnect(); } catch (e) { /* gone */ } }, (dur + 0.5) * 1000);
  }

  /** Plucked arpeggio tone: triangle with a tiny octave sparkle, quick decay. */
  _arp(midi, t, dur, vel, n) {
    const ctx = this.ctx;
    const f = midiFreq(midi);
    const out = ctx.createGain();
    const peak = 0.085 * vel * (1 - 0.28 * n);
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + 0.012);
    out.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2000 - 700 * n;
    lp.Q.value = 0.4;

    const o1 = ctx.createOscillator();
    o1.type = 'triangle';
    o1.frequency.value = f;
    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = f * 2;
    const g2 = ctx.createGain();
    g2.gain.value = 0.2;

    o1.connect(lp);
    o2.connect(g2); g2.connect(lp);
    lp.connect(out);
    this._connectOut(out, 'music', 0, 0.22);

    o1.start(t); o2.start(t);
    o1.stop(t + dur + 0.05); o2.stop(t + dur + 0.05);
    setTimeout(() => { try { out.disconnect(); } catch (e) { /* gone */ } }, (dur + 0.3) * 1000);
  }

  /** Round triangle + sine bass. */
  _bass(midi, t, dur, vel, n) {
    const ctx = this.ctx;
    const f = midiFreq(midi);
    const out = ctx.createGain();
    const peak = 0.19 * vel * (1 - 0.15 * n);
    out.gain.setValueAtTime(0.0001, t);
    out.gain.linearRampToValueAtTime(peak, t + 0.014);
    out.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 430;
    lp.Q.value = 0.5;

    const tri = ctx.createOscillator();
    tri.type = 'triangle';
    tri.frequency.value = f;
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.value = f;
    const subG = ctx.createGain();
    subG.gain.value = 0.55;

    tri.connect(lp);
    sub.connect(subG); subG.connect(lp);
    lp.connect(out);
    this._connectOut(out, 'music', 0, 0.05);

    tri.start(t); sub.start(t);
    tri.stop(t + dur + 0.08); sub.stop(t + dur + 0.08);
    setTimeout(() => { try { out.disconnect(); } catch (e) { /* gone */ } }, (dur + 0.3) * 1000);
  }

  /** Soft upright kick: short sine drop. */
  _kick(t, vel) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(128, t);
    o.frequency.exponentialRampToValueAtTime(48, t + 0.13);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, 0.34 * vel), t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    o.connect(g);
    this._connectOut(g, 'drums', 0, 0.04);
    o.start(t); o.stop(t + 0.24);
    setTimeout(() => { try { g.disconnect(); } catch (e) { /* gone */ } }, 400);
  }

  /** Brush snare: a tiny band-passed noise puff with a soft body knock. */
  _brush(t, vel) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.playbackRate.value = 1.5;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1900;
    bp.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, 0.12 * vel), t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.085);
    src.connect(bp); bp.connect(g);
    this._connectOut(g, 'drums', 0, 0.1);
    src.start(t, Math.random() * 0.6, 0.12);

    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(190, t);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.0001, t);
    og.gain.exponentialRampToValueAtTime(Math.max(0.0002, 0.05 * vel), t + 0.008);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    o.connect(og);
    this._connectOut(og, 'drums', 0, 0);
    o.start(t); o.stop(t + 0.1);
    setTimeout(() => { try { g.disconnect(); og.disconnect(); } catch (e) { /* gone */ } }, 350);
  }

  /** Shaker: very short high-passed noise tick. */
  _shaker(t, vel) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.playbackRate.value = 2.2;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 6200;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, 0.055 * vel), t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
    src.connect(hp); hp.connect(g);
    this._connectOut(g, 'drums', 0.25, 0);
    src.start(t, Math.random() * 0.8, 0.06);
    setTimeout(() => { try { g.disconnect(); } catch (e) { /* gone */ } }, 250);
  }

  // =========================================================================
  //  Bells / the god's voice — soft jingles, still faint
  // =========================================================================

  /** One plucked bell note (triangle + octave sine sparkle). */
  _pluck(freq, t, dur, amp, pan = 0, send = 0.24, brightness = 1) {
    const ctx = this.ctx;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(Math.max(0.0002, amp), t + 0.008);
    out.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1200 + 1900 * brightness;
    lp.Q.value = 0.5;

    const o1 = ctx.createOscillator();
    o1.type = 'triangle';
    o1.frequency.value = freq;
    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = freq * 2;
    const g2 = ctx.createGain();
    g2.gain.value = 0.3 * brightness;

    o1.connect(lp);
    o2.connect(g2); g2.connect(lp);
    lp.connect(out);
    this._connectOut(out, 'bells', pan, send);

    o1.start(t); o2.start(t);
    o1.stop(t + dur + 0.06); o2.stop(t + dur + 0.06);
    setTimeout(() => { try { out.disconnect(); } catch (e) { /* gone */ } }, (dur + 0.4) * 1000);
  }

  /**
   * Chime blip — a soft rising two-note "da-ding" (like a cozy game pickup/notice).
   * pitchIndex 0..8 into D major pentatonic; level 0..1; pan -1..1; bright adds a sparkle note.
   */
  chime(pitchIndex = 0, level = 0.6, pan = 0, bright = 1) {
    if (!this._ready()) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + 0.02;
    const i0 = ((pitchIndex % PENTA.length) + PENTA.length) % PENTA.length;
    const f = PENTA[i0] * (pitchIndex >= PENTA.length ? 2 : 1);
    const lv = Math.max(0, Number.isFinite(+level) ? +level : 0.6);
    this._pluck(f, t, 0.32, 0.11 * lv, pan, 0.24, 0.9);
    this._pluck(f * 1.5, t + 0.07, 0.42, 0.085 * lv, pan, 0.26, 0.9);
    if (bright > 0.5) this._pluck(f * 2, t + 0.14, 0.5, 0.045 * lv * bright, pan, 0.3, 1.0);
  }

  /** The idol waking: a short, warm ascending jingle (like a level-up / heal fanfare). */
  swell() {
    if (!this._ready()) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + 0.02;
    const notes = [69, 74, 78, 81, 86]; // A4 D5 F#5 A5 D6
    notes.forEach((midi, i) => {
      this._pluck(midiFreq(midi), t + i * 0.105, i === notes.length - 1 ? 0.85 : 0.5, 0.11, 0, 0.32, 1);
    });
    this._pluck(midiFreq(50), t, 1.1, 0.07, 0, 0.15, 0.4); // soft D3 under the run
  }

  // =========================================================================
  //  Small synthesis helpers
  // =========================================================================

  /** Short pink-ish noise buffer, normalised to ±1 (only drums use it, one-shots only). */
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

  _impulse(seconds = 1.8, decay = 3.6) {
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

  // =========================================================================
  //  Debug snapshot
  // =========================================================================

  describe() {
    const val = (node) => (node && node.gain ? +node.gain.value.toFixed(4) : null);
    const buses = {};
    for (const k of Object.keys(this.buses)) buses[k] = val(this.buses[k]);
    return {
      started: this.started,
      ctxState: this.ctx ? this.ctx.state : 'none',
      muted: this.muted,
      volume: this.volume,
      master: val(this.master),
      buses,
      night: +this.night.toFixed(2),
      nightMix: +this._nightMix.toFixed(2),
      stepIndex: this._stepIndex,
      tempo: BPM,
      bars: BARS,
    };
  }
}
