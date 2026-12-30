// Procedural soundscape — no audio files, everything is synthesised live.
// Layers: soft wind + leaf rustle, a slow warm pad, sparse songbirds, and
// pentatonic FM chimes that answer the villagers' prayers.

const PENTA = [293.66, 329.63, 369.99, 440.0, 493.88, 587.33, 659.25, 739.99, 880.0]; // D major pentatonic
const CHORDS = [
  [146.83, 220.0, 369.99, 329.63], // D  add9
  [123.47, 185.0, 293.66, 277.18], // Bm7
  [98.0, 146.83, 246.94, 369.99],  // Gmaj7
  [110.0, 164.81, 246.94, 329.63], // Asus4
  [146.83, 220.0, 329.63, 440.0],  // D
  [164.81, 246.94, 369.99, 440.0], // Em9-ish
];

export class Soundscape {
  constructor() {
    this.ctx = null;
    this.started = false;
    this.muted = false;
    this.volume = 0.85;
    this.prayer = 0;
    this.night = 0;
    this._nextBird = 0;
    this._nextChord = 0;
    this._chordIndex = 0;
    this._nextGust = 0;
    this._birdCount = 0;
    this._nextCricket = 0;
    this.rain = 0;
    this.storm = 0;
    this._nextDrip = 0;
    this._lastRain = -1;
    this._lastStorm = -1;
  }

  async start() {
    if (this.started) { if (this.ctx.state === 'suspended') await this.ctx.resume(); return; }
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

  _build() {
    const ctx = this.ctx;
    const t = ctx.currentTime;

    // ---- master chain ----
    this.master = ctx.createGain();
    this.master.gain.setValueAtTime(0.0001, t);
    this.master.gain.exponentialRampToValueAtTime(this.volume, t + 2.5);
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 18;
    comp.ratio.value = 3;
    comp.attack.value = 0.02;
    comp.release.value = 0.4;
    this.master.connect(comp);
    comp.connect(ctx.destination);

    // ---- reverb ----
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this._impulse(3.6, 2.4);
    const revGain = ctx.createGain();
    revGain.gain.value = 0.85;
    this.reverb.connect(revGain);
    revGain.connect(this.master);

    // ---- noise buffer (shared by wind + rustle + footsteps + rain) ----
    const noiseBuf = this._noiseBuffer(7.0);
    this.noiseBuf = noiseBuf;

    // ---- weather beds: rain hiss + low storm rumble (silent until called) ----
    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = noiseBuf; rainSrc.loop = true; rainSrc.playbackRate.value = 1.55;
    const rainHP = ctx.createBiquadFilter(); rainHP.type = 'highpass'; rainHP.frequency.value = 520; rainHP.Q.value = 0.4;
    const rainPeak = ctx.createBiquadFilter(); rainPeak.type = 'peaking'; rainPeak.frequency.value = 2300; rainPeak.gain.value = 5; rainPeak.Q.value = 0.6;
    const rainLP = ctx.createBiquadFilter(); rainLP.type = 'lowpass'; rainLP.frequency.value = 5600; rainLP.Q.value = 0.3;
    this.rainGain = ctx.createGain(); this.rainGain.gain.value = 0.0001;
    rainSrc.connect(rainHP); rainHP.connect(rainPeak); rainPeak.connect(rainLP); rainLP.connect(this.rainGain); this.rainGain.connect(this.master);
    const rainWet = ctx.createGain(); rainWet.gain.value = 0.18; rainLP.connect(rainWet); rainWet.connect(this.reverb);
    rainSrc.start(t + 0.25);

    const rumSrc = ctx.createBufferSource();
    rumSrc.buffer = noiseBuf; rumSrc.loop = true; rumSrc.playbackRate.value = 0.6;
    const rumLP = ctx.createBiquadFilter(); rumLP.type = 'lowpass'; rumLP.frequency.value = 150; rumLP.Q.value = 0.4;
    this.rumbleGain = ctx.createGain(); this.rumbleGain.gain.value = 0.0001;
    rumSrc.connect(rumLP); rumLP.connect(this.rumbleGain); this.rumbleGain.connect(this.master);
    rumSrc.start(t + 0.35);

    // wind: low, rolling
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = noiseBuf;
    windSrc.loop = true;
    const windLP = ctx.createBiquadFilter();
    windLP.type = 'lowpass';
    windLP.frequency.value = 360;
    windLP.Q.value = 0.35;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0.16;
    windSrc.connect(windLP);
    windLP.connect(this.windGain);
    this.windGain.connect(this.master);
    windSrc.start(t + 0.05);

    // slow breathing of the wind
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 150;
    lfo.connect(lfoGain);
    lfoGain.connect(windLP.frequency);
    const lfo2 = ctx.createOscillator();
    lfo2.frequency.value = 0.11;
    const lfo2Gain = ctx.createGain();
    lfo2Gain.gain.value = 0.06;
    lfo2.connect(lfo2Gain);
    lfo2Gain.connect(this.windGain.gain);
    lfo.start();
    lfo2.start();

    // leaf rustle: bright band of noise, panned wide
    const rustleSrc = ctx.createBufferSource();
    rustleSrc.buffer = noiseBuf;
    rustleSrc.loop = true;
    rustleSrc.playbackRate.value = 1.31;
    const rustleHP = ctx.createBiquadFilter();
    rustleHP.type = 'bandpass';
    rustleHP.frequency.value = 3400;
    rustleHP.Q.value = 0.5;
    this.rustleGain = ctx.createGain();
    this.rustleGain.gain.value = 0.016;
    rustleSrc.connect(rustleHP);
    rustleHP.connect(this.rustleGain);
    this.rustleGain.connect(this.master);
    rustleSrc.start(t + 0.2);

    // ---- pad ----
    this.pad = ctx.createGain();
    this.pad.gain.value = 0.0;
    this.pad.gain.linearRampToValueAtTime(0.55, t + 5);
    const padLP = ctx.createBiquadFilter();
    padLP.type = 'lowpass';
    padLP.frequency.value = 820;
    padLP.Q.value = 0.4;
    this.padFilter = padLP;
    this.pad.connect(padLP);
    const padDry = ctx.createGain();
    padDry.gain.value = 0.5;
    const padWet = ctx.createGain();
    padWet.gain.value = 0.7;
    padLP.connect(padDry);
    padLP.connect(padWet);
    padDry.connect(this.master);
    padWet.connect(this.reverb);

    // tremolo for a living, breathing pad
    this.voices = [];
    const chord = CHORDS[0];
    chord.forEach((freq, i) => {
      const g = ctx.createGain();
      g.gain.value = i === 0 ? 0.11 : 0.065;
      const o1 = ctx.createOscillator();
      o1.type = i === 0 ? 'sine' : 'triangle';
      o1.frequency.value = freq;
      o1.detune.value = -5 - i;
      const o2 = ctx.createOscillator();
      o2.type = 'sine';
      o2.frequency.value = freq;
      o2.detune.value = 6 + i * 0.7;
      const mix = ctx.createGain();
      mix.gain.value = 0.5;
      o1.connect(mix);
      o2.connect(mix);
      mix.connect(g);
      g.connect(this.pad);
      // each voice swells slowly on its own
      const trem = ctx.createOscillator();
      trem.frequency.value = 0.05 + i * 0.017;
      const tremG = ctx.createGain();
      tremG.gain.value = g.gain.value * 0.35;
      trem.connect(tremG);
      tremG.connect(g.gain);
      o1.start();
      o2.start();
      trem.start();
      this.voices.push(g, o1, o2);
    });
    this.voiceGains = this.voices.filter((n) => n instanceof GainNode);

    // high "halo" voice that opens up as prayer rises
    this.halo = ctx.createGain();
    this.halo.gain.value = 0.0;
    const haloOsc = ctx.createOscillator();
    haloOsc.type = 'sine';
    haloOsc.frequency.value = 1174.66; // D6
    const haloOsc2 = ctx.createOscillator();
    haloOsc2.type = 'sine';
    haloOsc2.frequency.value = 1760.0; // A6
    const halo2G = ctx.createGain();
    halo2G.gain.value = 0.35;
    haloOsc.connect(this.halo);
    haloOsc2.connect(halo2G);
    halo2G.connect(this.halo);
    this.halo.connect(this.reverb);
    const haloDry = ctx.createGain();
    haloDry.gain.value = 0.15;
    this.halo.connect(haloDry);
    haloDry.connect(this.master);
    haloOsc.start();
    haloOsc2.start();

    // slow chord drift
    this._chordOscs = [haloOsc];
    this._chordTimer = setInterval(() => this._nextChordStep(), 9200);
  }

  _nextChordStep() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    this._chordIndex = (this._chordIndex + 1) % CHORDS.length;
    const chord = CHORDS[this._chordIndex];
    const t = this.ctx.currentTime;
    // voices: every 3rd entry in this.voices is a GainNode; oscillators follow
    let vi = 0;
    for (let k = 0; k < this.voices.length; k += 3) {
      const g = this.voices[k];
      const o1 = this.voices[k + 1];
      const o2 = this.voices[k + 2];
      if (!g || !o1 || !o2) continue;
      const f = chord[vi];
      const glide = 3.5 + vi * 0.6;
      o1.frequency.cancelScheduledValues(t);
      o2.frequency.cancelScheduledValues(t);
      o1.frequency.setTargetAtTime(f, t, glide * 0.35);
      o2.frequency.setTargetAtTime(f, t, glide * 0.35);
      vi++;
    }
  }

  _impulse(seconds = 3.5, decay = 2.5) {
    const ctx = this.ctx;
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * seconds);
    const buf = ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        const env = Math.pow(1 - t, decay) * (1 - Math.exp(-i / (rate * 0.012)));
        const white = Math.random() * 2 - 1;
        // darken the tail a little
        last = last * 0.72 + white * 0.28;
        d[i] = last * env * 0.9;
      }
    }
    return buf;
  }

  _noiseBuffer(seconds) {
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        // Paul Kellet pink noise filter
        b0 = 0.99765 * b0 + white * 0.099046;
        b1 = 0.963 * b1 + white * 0.2965164;
        b2 = 0.57 * b2 + white * 1.0526913;
        d[i] = (b0 + b1 + b2 + white * 0.1848) * 0.22;
      }
      // smooth seam for looping
      const fade = 2048;
      for (let i = 0; i < fade; i++) {
        const k = i / fade;
        d[i] = d[i] * k + d[len - fade + i] * (1 - k);
      }
    }
    return buf;
  }

  // ---- one-shot creatures & bells ----
  _bird(t) {
    const ctx = this.ctx;
    const out = ctx.createGain();
    out.gain.value = 0.05 + Math.random() * 0.045;
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (pan) pan.pan.value = Math.random() * 1.6 - 0.8;
    out.connect(pan || this.master);
    if (pan) { pan.connect(this.master); pan.connect(this.reverb); }
    const base = 1900 + Math.random() * 1700;
    const kind = Math.floor(Math.random() * 4);
    const notes = kind === 0 ? 2 + Math.floor(Math.random() * 2) : kind === 1 ? 4 + Math.floor(Math.random() * 3) : kind === 2 ? 2 : 3 + Math.floor(Math.random() * 2);
    let tt = t;
    for (let i = 0; i < notes; i++) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      const dur = kind === 1 ? 0.07 + Math.random() * 0.03 : 0.11 + Math.random() * 0.09;
      let f0, f1;
      if (kind === 1) { // trill, rising
        f0 = base * (1 + i * 0.045); f1 = f0 * 1.14;
      } else if (kind === 2) { // two-note "pee-wee"
        f0 = base * (i === 0 ? 1.0 : 0.86); f1 = f0 * (i === 0 ? 1.28 : 0.92);
      } else if (kind === 3) { // descending warble
        f0 = base * (1.12 - i * 0.06); f1 = f0 * 0.86;
      } else { // simple chirps
        f0 = base * (0.95 + Math.random() * 0.2); f1 = f0 * 1.22;
      }
      osc.frequency.setValueAtTime(f0, tt);
      osc.frequency.exponentialRampToValueAtTime(Math.max(300, f1), tt + dur * 0.85);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, tt);
      g.gain.exponentialRampToValueAtTime(1, tt + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, tt + dur);
      osc.connect(g);
      g.connect(out);
      osc.start(tt);
      osc.stop(tt + dur + 0.03);
      tt += dur + (kind === 2 ? 0.1 : 0.045 + Math.random() * 0.04);
    }
    setTimeout(() => { try { out.disconnect(); pan && pan.disconnect(); } catch (e) {} }, (tt - t + 0.5) * 1000);
  }

  /** FM bell. pitch index 0..8 into D major pentatonic; level 0..1 */
  chime(pitchIndex = 0, level = 0.6, pan = 0, bright = 1) {
    if (!this.ctx || this.ctx.state !== 'running' || this.muted) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + 0.02;
    const f = PENTA[((pitchIndex % PENTA.length) + PENTA.length) % PENTA.length] * (pitchIndex >= PENTA.length ? 2 : 1);
    const out = ctx.createGain();
    out.gain.value = 0.075 * level;
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (p) p.pan.value = pan;
    out.connect(p || this.master);
    if (p) { p.connect(this.master); p.connect(this.reverb); }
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
      mod.connect(modG);
      modG.connect(car.frequency);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(q.amp, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + q.decay);
      car.connect(g);
      g.connect(out);
      car.start(t);
      mod.start(t);
      car.stop(t + q.decay + 0.1);
      mod.stop(t + q.decay + 0.1);
    }
    setTimeout(() => { try { out.disconnect(); p && p.disconnect(); } catch (e) {} }, 4200);
  }

  /** Night crickets: a tiny train of high, dry pulses with a slow random pan. */
  _cricket(t) {
    const ctx = this.ctx;
    const out = ctx.createGain();
    out.gain.value = 0.008 + Math.random() * 0.011;
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (pan) pan.pan.value = Math.random() * 1.9 - 0.95;
    out.connect(pan || this.master);
    if (pan) { pan.connect(this.master); pan.connect(this.reverb); }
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
      osc.connect(g);
      g.connect(out);
      osc.start(tt);
      osc.stop(tt + 0.05);
      tt += gap;
    }
    setTimeout(() => { try { out.disconnect(); pan && pan.disconnect(); } catch (e) {} }, (tt - t + 0.6) * 1000);
  }

  /** A single raindrop tapping on leaves (short resonant noise ping). */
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
    const peak = (0.012 + Math.random() * 0.03) * level;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.035 + Math.random() * 0.03);
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (pan) pan.pan.value = Math.random() * 1.8 - 0.9;
    src.connect(bp); bp.connect(g); g.connect(pan || this.master);
    if (pan) { pan.connect(this.master); pan.connect(this.reverb); }
    src.start(t, Math.random() * 5, 0.09);
    setTimeout(() => { try { g.disconnect(); pan && pan.disconnect(); } catch (e) {} }, 320);
  }

  /** Thunder: a low rolling rumble with a short brighter crack, optionally delayed. */
  thunder(strength = 1, delay = 0) {
    if (!this.ctx || this.ctx.state !== 'running' || this.muted || !this.noiseBuf) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + Math.max(0, delay) + 0.03;
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (pan) pan.pan.value = Math.random() * 1.2 - 0.6;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf; src.loop = true; src.playbackRate.value = 0.42;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(460, t);
    lp.frequency.exponentialRampToValueAtTime(70, t + 1.7);
    lp.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.5 * strength, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.16 * strength, t + 0.4);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.8);
    src.connect(lp); lp.connect(g); g.connect(pan || this.master);
    if (pan) { pan.connect(this.master); pan.connect(this.reverb); }
    src.start(t, Math.random() * 3, 3.0);

    const csrc = ctx.createBufferSource();
    csrc.buffer = this.noiseBuf; csrc.playbackRate.value = 1.3;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 850; bp.Q.value = 0.5;
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.0001, t);
    cg.gain.exponentialRampToValueAtTime(0.16 * strength, t + 0.012);
    cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
    csrc.connect(bp); bp.connect(cg); cg.connect(pan || this.master);
    csrc.start(t, Math.random() * 3, 0.42);
    setTimeout(() => { try { g.disconnect(); cg.disconnect(); pan && pan.disconnect(); } catch (e) {} }, 3400);
  }

  /** A goat kid's bleat: a bright, vibrato "meh-eh-eh". */
  bleat(strength = 1) {
    if (!this.ctx || this.ctx.state !== 'running' || this.muted) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + 0.02;
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (pan) pan.pan.value = Math.random() * 1.2 - 0.6;
    const out = ctx.createGain();
    const dur = 0.5 + Math.random() * 0.18;
    out.gain.setValueAtTime(0.0001, t);
    out.gain.linearRampToValueAtTime(0.07 * strength, t + 0.05);
    out.gain.setValueAtTime(0.066 * strength, t + dur * 0.6);
    out.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.12);

    // vibrato gives the bleat its "eh-eh-eh" wobble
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
    lp.connect(out); out.connect(pan || this.master);
    if (pan) { pan.connect(this.master); pan.connect(this.reverb); }
    setTimeout(() => { try { out.disconnect(); pan && pan.disconnect(); } catch (e) {} }, 1400);
  }

  /** A chicken's bright, clipped clucks. */
  cluck(strength = 1) {
    if (!this.ctx || this.ctx.state !== 'running' || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime + 0.02;
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (pan) pan.pan.value = Math.random() * 1.2 - 0.6;
    const out = ctx.createGain(); out.gain.value = 0.5 * strength;
    out.connect(pan || this.master); if (pan) { pan.connect(this.master); pan.connect(this.reverb); }
    const n = 2 + (Math.random() < 0.5 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const t0 = t + i * (0.115 + Math.random() * 0.03);
      const o = ctx.createOscillator(); o.type = 'square';
      const base = 720 + Math.random() * 120;
      o.frequency.setValueAtTime(base * 0.7, t0);
      o.frequency.exponentialRampToValueAtTime(base * 1.25, t0 + 0.03);
      o.frequency.exponentialRampToValueAtTime(base * 0.6, t0 + 0.09);
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1500; bp.Q.value = 1.6;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(0.05 * strength, t0 + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.1);
      o.connect(bp); bp.connect(g); g.connect(out); o.start(t0); o.stop(t0 + 0.14);
    }
  }

  /** A cow's low, gentle moo. */
  moo(strength = 1) {
    if (!this.ctx || this.ctx.state !== 'running' || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime + 0.02, dur = 0.75 + Math.random() * 0.2;
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (pan) pan.pan.value = Math.random() * 1.2 - 0.6;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 620; lp.Q.value = 2;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, t); out.gain.linearRampToValueAtTime(0.085 * strength, t + 0.12);
    out.gain.setValueAtTime(0.075 * strength, t + dur * 0.6); out.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.2);
    const base = 148 + Math.random() * 16;
    for (const [mul, lvl] of [[1, 1], [2, 0.35], [0.5, 0.5]]) {
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(base * mul * 0.86, t);
      o.frequency.exponentialRampToValueAtTime(base * mul * 1.08, t + 0.22);
      o.frequency.exponentialRampToValueAtTime(base * mul * 0.72, t + dur);
      const g = ctx.createGain(); g.gain.value = lvl; o.connect(g); g.connect(lp); o.start(t); o.stop(t + dur + 0.25);
    }
    lp.connect(out); out.connect(pan || this.master); if (pan) { pan.connect(this.master); pan.connect(this.reverb); }
  }

  /** Dropping someone into the river: a bright splash and a scatter of droplets. */
  splash(strength = 1) {
    if (!this.ctx || this.ctx.state !== 'running' || this.muted || !this.noiseBuf) return;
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
    g.gain.exponentialRampToValueAtTime(0.22 * strength, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
    src.connect(bp); bp.connect(g); g.connect(this.master);
    const wet = ctx.createGain(); wet.gain.value = 0.4; g.connect(wet); wet.connect(this.reverb);
    src.start(t, Math.random() * 4, 0.7);
    for (let i = 0; i < 4; i++) {
      const dt = 0.12 + Math.random() * 0.4;
      this._drip(t + dt, 0.9);
    }
    setTimeout(() => { try { g.disconnect(); wet.disconnect(); } catch (e) {} }, 900);
  }

  /** A heavy log thumping into the grass. */
  thunk(strength = 1) {
    if (!this.ctx || this.ctx.state !== 'running' || this.muted || !this.noiseBuf) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + 0.01;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(128, t);
    o.frequency.exponentialRampToValueAtTime(52, t + 0.16);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.2 * strength, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + 0.3);
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.playbackRate.value = 0.8;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 520; bp.Q.value = 1.4;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.0001, t);
    ng.gain.exponentialRampToValueAtTime(0.11 * strength, t + 0.008);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    src.connect(bp); bp.connect(ng); ng.connect(this.master);
    src.start(t, Math.random() * 4, 0.12);
    setTimeout(() => { try { g.disconnect(); ng.disconnect(); } catch (e) {} }, 500);
  }

  /** The idol waking: a low, warm swell under the chimes. */
  swell() {
    if (!this.ctx || this.ctx.state !== 'running' || this.muted) return;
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
    lp.connect(out); out.connect(this.master);
    const wet = ctx.createGain(); wet.gain.value = 0.7; out.connect(wet); wet.connect(this.reverb);
    setTimeout(() => { try { out.disconnect(); wet.disconnect(); } catch (e) {} }, 4000);
  }

  /** Soft grass footfall: a short band-passed noise puff with a tiny low thud. */
  footstep(running = false, level = 1) {
    if (!this.ctx || this.ctx.state !== 'running' || this.muted || !this.noiseBuf) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + 0.008;
    const dur = running ? 0.11 : 0.085;
    const peak = (running ? 0.085 : 0.06) * level;

    // grassy scuff
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.playbackRate.value = running ? 1.35 + Math.random() * 0.4 : 0.95 + Math.random() * 0.3;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = running ? 820 + Math.random() * 320 : 560 + Math.random() * 240;
    bp.Q.value = 0.8;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 140;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.014);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(bp); bp.connect(hp); hp.connect(g); g.connect(this.master);
    src.start(t, Math.random() * 5.5, dur + 0.04);

    // soft thud of weight landing
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(running ? 92 : 76, t);
    o.frequency.exponentialRampToValueAtTime(46, t + dur);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.0001, t);
    og.gain.exponentialRampToValueAtTime(peak * 1.15, t + 0.016);
    og.gain.exponentialRampToValueAtTime(0.0001, t + dur * 1.1);
    o.connect(og); og.connect(this.master);
    o.start(t); o.stop(t + dur + 0.06);
    setTimeout(() => { try { g.disconnect(); og.disconnect(); } catch (e) {} }, 500);
  }

  /** Called every frame; drives scheduling and ties the pad to the prayer level. */
  update(dt, time) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;

    // weather beds: rain hiss and low storm rumble ease toward the weather channels
    if (this.rainGain && (Math.abs(this.rain - this._lastRain) > 0.004 || Math.abs(this.storm - this._lastStorm) > 0.004)) {
      this._lastRain = this.rain;
      this._lastStorm = this.storm;
      this.rainGain.gain.setTargetAtTime(Math.max(0.0001, 0.115 * this.rain * (0.72 + 0.4 * this.storm)), t, 0.45);
      this.rumbleGain.gain.setTargetAtTime(Math.max(0.0001, 0.13 * this.storm), t, 0.6);
    }
    // individual raindrops tapping on leaves
    if (this.rain > 0.15) {
      if (this._nextDrip === 0) this._nextDrip = t + 0.05;
      if (t >= this._nextDrip) {
        this._drip(t + 0.01, this.rain);
        this._nextDrip = t + (0.05 + Math.random() * 0.12) / (0.35 + this.rain * (0.8 + 0.6 * this.storm));
      }
    } else {
      this._nextDrip = 0;
    }

    // birds: sparse by day, rare after dark or in the rain (most are sheltering)
    const hush = Math.min(1, this.rain * 1.25);
    if (this._nextBird === 0) this._nextBird = t + 1.5 + Math.random() * 3;
    if (t >= this._nextBird) {
      if (Math.random() > Math.min(1, this.night * 0.88 + hush * 0.9)) {
        this._bird(t + 0.03);
        // sometimes a second bird answers
        if (Math.random() < 0.35) this._bird(t + 0.35 + Math.random() * 0.7);
      }
      this._nextBird = t + 2.2 + Math.random() * 5.5 + this.night * 7 + hush * 6;
    }

    // crickets: start at dusk, thicken through the night, thin out at dawn; quiet in rain
    if (this.night > 0.12 && this.rain < 0.35) {
      if (this._nextCricket === 0) this._nextCricket = t + 0.4;
      if (t >= this._nextCricket) {
        this._cricket(t + 0.02);
        const rate = 0.35 + this.night * 2.4;
        this._nextCricket = t + (0.45 + Math.random() * 0.9) / rate;
      }
    } else {
      this._nextCricket = 0;
    }

    // gusts push wind + rustle
    if (this._nextGust === 0) this._nextGust = t + 2 + Math.random() * 4;
    if (t >= this._nextGust) {
      const amp = 0.08 + Math.random() * 0.12;
      const dur = 1.5 + Math.random() * 2.5;
      this.windGain.gain.cancelScheduledValues(t);
      this.windGain.gain.setTargetAtTime(0.16 + amp, t, dur * 0.3);
      this.windGain.gain.setTargetAtTime(0.16, t + dur, dur * 0.5);
      this.rustleGain.gain.cancelScheduledValues(t);
      this.rustleGain.gain.setTargetAtTime(0.016 + amp * 0.16, t, dur * 0.3);
      this.rustleGain.gain.setTargetAtTime(0.016, t + dur, dur * 0.5);
      this._nextGust = t + 3.5 + Math.random() * 5;
    }

    // prayer opens the pad up: brighter filter, shimmering halo
    const target = this.prayer * (this.muted ? 0 : 1);
    const k = 1 - Math.exp(-1.1 * dt);
    this._haloLevel = (this._haloLevel ?? 0) + (target - (this._haloLevel ?? 0)) * k;
    const h = this._haloLevel;
    this.halo.gain.value = h * 0.045;
    // the pad goes a little darker and rounder after dark
    this.padFilter.frequency.value = (820 + h * 1350) * (1 - 0.32 * this.night) + Math.sin(time * 0.13) * 90;
  }

  setPrayer(level) {
    this.prayer = Math.max(0, Math.min(1, level));
  }

  /** 0 = full day, 1 = deep night (drives crickets, birds and pad colour). */
  setNight(level) {
    this.night = Math.max(0, Math.min(1, level));
  }

  /** Weather channels 0..1: rain hiss + drops, storm rumble/wind; birds and crickets hush. */
  setWeather(rain = 0, storm = 0) {
    this.rain = Math.max(0, Math.min(1, rain));
    this.storm = Math.max(0, Math.min(1, storm));
  }

  setMuted(m) {
    this.muted = m;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const target = m ? 0.0001 : this.volume;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(target, t, 0.25);
  }
}
