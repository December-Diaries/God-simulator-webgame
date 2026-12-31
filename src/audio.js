// Background music — the only sound in the game.
//
// The track is a pre-rendered loop from "turning_pages-golden-guild-arcade-610695.mp3":
//   0:00 → 0:10   (the first 10 seconds)
//   1:55 → end    (01:55 → 02:30)
// joined with a 0.8 s equal-power crossfade at the splice, encoded once to
// ./audio/turning-pages-loop.mp3 (44.18 s, 48 kHz stereo, 256 kbps MP3).
//
// It is played through a single HTMLAudioElement with loop = true, so the loop
// restarts at the top automatically. Everything else that used to make noise —
// the procedural tune, bells, animal calls, footsteps, thunks, splashes, weather
// noise — has been removed.
//
// Public API (used by main.js, all safe to call before start()):
//   start()  setMuted(bool)  setVolume(0..1)  pause()
//   describe()  — snapshot for debugging / tests

export const MUSIC = {
  url: './audio/turning-pages-loop.mp3',
  volume: 0.5,     // 0..1 — a gentle background level; raise/lower to taste (the mute button overrides)
  loop: true,
};

export class Soundscape {
  constructor() {
    this.audio = null;
    this.started = false;      // play() has been requested and is audible
    this.muted = false;
    this.volume = MUSIC.volume;
    this.duration = 44.18;     // loop length (seconds) of the pre-rendered edit
  }

  /** Start or resume the background music. Call from a user gesture (Begin / Load / skip). */
  async start() {
    if (typeof Audio === 'undefined') return;
    if (!this.audio) {
      const a = new Audio();
      a.src = new URL(MUSIC.url, document.baseURI).href;
      a.loop = MUSIC.loop;
      a.preload = 'auto';
      a.volume = this.volume;
      a.muted = this.muted;
      a.addEventListener('error', () => console.warn('Background music unavailable', a.error || a.src));
      this.audio = a;
    }
    if (!this.audio.paused) { this.started = true; return; }
    try {
      await this.audio.play();
      this.started = true;
    } catch (err) {
      // Autoplay policy blocked it — the next start() call from a click/keypress resumes it.
      this.started = false;
    }
  }

  pause() { if (this.audio) this.audio.pause(); }

  setMuted(m) {
    this.muted = !!m;
    if (this.audio) this.audio.muted = this.muted;
  }

  /** 0..1 — the loudness knob for the music (the only sound in the game). */
  setVolume(v) {
    const n = Number(v);
    if (Number.isFinite(n)) this.volume = Math.max(0, Math.min(1, n));
    if (this.audio) this.audio.volume = this.volume;
  }

  get playing() { return !!(this.audio && !this.audio.paused); }
  get currentTime() { return this.audio ? this.audio.currentTime : 0; }

  describe() {
    const a = this.audio;
    const dur = a && Number.isFinite(a.duration) && a.duration > 0 ? +a.duration.toFixed(2) : this.duration;
    return {
      started: this.started,
      playing: this.playing,
      paused: a ? a.paused : true,
      muted: this.muted,
      volume: this.volume,
      loop: a ? a.loop : MUSIC.loop,
      currentTime: a ? +a.currentTime.toFixed(2) : 0,
      duration: dur,
      readyState: a ? a.readyState : 0,
      url: a ? a.src : new URL(MUSIC.url, document.baseURI).href,
    };
  }
}
