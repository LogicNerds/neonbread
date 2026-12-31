// Web Audio: chiptune-ish SFX, Elijah's music (title track on the title/new-game screens, a background loop in play),
// a siren that runs while there's Heat, and an engine hum while driving.
import { MUTE_KEY } from './config.js';
import { lsGet, lsSet } from './state.js';

export const Snd = {
  ctx: null, master: null, sfxBus: null, musBus: null, unlocked: false,
  muted: lsGet(MUTE_KEY) === '1',
  // music vs sound effects: -1 = all music, 0 = the normal mix, +1 = all sound effects (pause menu slider)
  mix: Math.max(-1, Math.min(1, parseFloat(lsGet('copsrobbers_mix')) || 0)),
  music: { on: false, next: 0, step: 0, timer: 0 },
  // the real music: mp3s streamed through the music bus (so the mute and mix apply on phones too)
  // the background loop is cut beat-to-beat (0:28 -> 2:55 of the original) and looped sample-exact through Web Audio
  TRACKS: { title: { src: 'audio/title.mp3', vol: 1.0 }, game: { src: 'audio/game.mp3', vol: 0.75, buffer: true, loopLen: 146.82425 } },
  tr: {}, want: null, cur: null,
  // recorded sound effects (Elijah's): decoded once on unlock. vol = level against the synth sounds. Missing = synth fallback.
  SAMPLES: { pistol: { src: 'audio/sfx/pistol.mp3', vol: 0.35 }, smg: { src: 'audio/sfx/smg.mp3', vol: 0.28 }, shotgun: { src: 'audio/sfx/shotgun.mp3', vol: 0.4 },
    silenced: { src: 'audio/sfx/silenced.mp3', vol: 0.4 }, reload: { src: 'audio/sfx/reload.mp3', vol: 0.4 }, empty: { src: 'audio/sfx/empty.mp3', vol: 0.35 },
    splat: { src: 'audio/sfx/splat.mp3', vol: 0.45 },
    horn1: { src: 'audio/sfx/horn1.mp3', vol: 0.35 }, horn2: { src: 'audio/sfx/horn2.mp3', vol: 0.35 }, horn3: { src: 'audio/sfx/horn3.mp3', vol: 0.35 },
    // loops: loop = exact loop length in seconds (cut to repeat seamlessly; the siren is one full wail + yelp cycle)
    caralarm: { src: 'audio/sfx/caralarm.mp3', vol: 1, loop: 14.90425 }, bellalarm: { src: 'audio/sfx/bellalarm.mp3', vol: 1, loop: 4.48 },
    siren: { src: 'audio/sfx/siren.mp3', vol: 1, loop: 8.002 }, engine: { src: 'audio/sfx/engine.mp3', vol: 1, loop: 0.843333 } },
  smp: {},
  siren: null, engine: null,
  unlock() {
    if (this.unlocked) { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => { }); return; }
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.master = this.ctx.createGain(); this.master.gain.value = this.muted ? 0 : 0.6; this.master.connect(this.ctx.destination);
      this.sfxBus = this.ctx.createGain(); this.sfxBus.gain.value = this.mixK().sfx; this.sfxBus.connect(this.master);
      this.musBus = this.ctx.createGain(); this.musBus.gain.value = 0.32 * this.mixK().mus; this.musBus.connect(this.master);
      this.unlocked = true;
      this.applyTrack();
      this.loadSamples();
    } catch (e) { }
  },
  // switch music: 'title', 'game' or null. Before the first tap it just remembers, and starts on unlock
  playTrack(name) { this.want = name; this.applyTrack(); },
  applyTrack() {
    if (!this.ctx || this.cur === this.want) return;
    const now = this.ctx.currentTime;
    for (const k in this.tr) if (k !== this.want) { const t = this.tr[k]; t.g.gain.setTargetAtTime(0, now, 0.35); clearTimeout(t.stop); t.stop = setTimeout(() => { if (this.cur !== k) this.halt(t); }, 1800); }
    this.cur = this.want; if (!this.want) return;
    let t = this.tr[this.want];
    if (!t) {
      const T = this.TRACKS[this.want], g = this.ctx.createGain(); g.gain.value = 0; g.connect(this.musBus);
      t = this.tr[this.want] = { g, vol: T.vol, stop: 0, buffer: !!T.buffer, loopLen: T.loopLen, name: this.want, offset: 0 };
      if (T.buffer) this.loadBuf(t, T.src);
      else { const a = t.a = new Audio(T.src); a.loop = true; a.preload = 'auto'; try { this.ctx.createMediaElementSource(a).connect(g); } catch (e) { } }
    }
    clearTimeout(t.stop);
    if (t.buffer) this.go(t);
    else { if (this.want === 'title' && t.a.paused) t.a.currentTime = 0; t.a.play().catch(() => { }); }
    t.g.gain.setTargetAtTime(t.vol, now, 0.5);
  },
  loadSamples() {
    for (const k in this.SAMPLES) fetch(this.SAMPLES[k].src).then(r => r.arrayBuffer()).then(b => new Promise((ok, no) => this.ctx.decodeAudioData(b, ok, no))).then(buf => {
      const d = buf.getChannelData(0); let lead = 0; const lim = Math.min(d.length, Math.floor(buf.sampleRate * 0.08));
      while (lead < lim && Math.abs(d[lead]) < 0.003) lead++;   // skip the MP3 encoder's silence so the shot lands on the trigger
      if (lead >= lim) lead = 0;
      this.smp[k] = { buf, at: lead / buf.sampleRate };
    }).catch(() => { });
  },
  // play a recorded effect with a touch of pitch variety so rapid fire doesn't sound copy-pasted. false = not loaded
  sample(name, v) {
    const S = this.smp[name]; if (!S || this.SAMPLES[name].loop) return false;
    const src = this.ctx.createBufferSource(), g = this.ctx.createGain();
    src.buffer = S.buf; src.playbackRate.value = 0.96 + Math.random() * 0.08; g.gain.value = this.SAMPLES[name].vol * v;
    src.connect(g); g.connect(this.sfxBus); src.start(0, S.at);
    return true;
  },
  // buffer tracks: decoded once, then looped exactly between loopStart and loopEnd
  loadBuf(t, src) {
    fetch(src).then(r => r.arrayBuffer()).then(b => new Promise((ok, no) => this.ctx.decodeAudioData(b, ok, no))).then(buf => {
      // some browsers keep the MP3 encoder's little silence at the front: start the loop where the music starts
      const d = buf.getChannelData(0); let lead = 0; const lim = Math.min(d.length, Math.floor(buf.sampleRate * 0.15));
      while (lead < lim && Math.abs(d[lead]) < 0.0015) lead++;
      if (lead >= lim) lead = 0;
      t.buf = buf; t.ls = lead / buf.sampleRate; t.le = Math.min(buf.duration, t.ls + (t.loopLen || buf.duration));
      if (this.cur === t.name) this.go(t);
    }).catch(() => { });
  },
  go(t) {
    if (!t.buffer) { t.a.play().catch(() => { }); return; }
    if (!t.buf || t.src) return;
    const s = this.ctx.createBufferSource(); s.buffer = t.buf; s.loop = true; s.loopStart = t.ls; s.loopEnd = t.le; s.connect(t.g);
    const len = t.le - t.ls; s.start(0, t.ls + (t.offset % len)); t.src = s; t.startAt = this.ctx.currentTime - (t.offset % len);
  },
  halt(t) {
    if (!t.buffer) { t.a.pause(); return; }
    if (!t.src) return;
    const len = t.le - t.ls; t.offset = (this.ctx.currentTime - t.startAt) % len;
    try { t.src.stop(); } catch (e) { } t.src.disconnect(); t.src = null;
  },
  // the tab went to the background: pause the music (phones keep <audio> playing otherwise)
  pauseAll(on) { for (const k in this.tr) { const t = this.tr[k]; if (on) this.halt(t); else if (k === this.cur) this.go(t); } },
  mixK() { const m = this.mix; return { mus: m > 0 ? 1 - m : 1, sfx: m < 0 ? 1 + m : 1 }; },
  setMix(v) {
    this.mix = Math.max(-1, Math.min(1, Math.round(v * 20) / 20)); lsSet('copsrobbers_mix', String(this.mix));
    if (!this.ctx) return; const k = this.mixK(), t = this.ctx.currentTime;
    this.musBus.gain.setTargetAtTime(0.32 * k.mus, t, 0.03); this.sfxBus.gain.setTargetAtTime(k.sfx, t, 0.03);
  },
  setMuted(m) {
    this.muted = m; lsSet(MUTE_KEY, m ? '1' : '0');
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.6, this.ctx.currentTime, 0.02);
  },
  tone(f0, f1, dur, type = 'square', vol = 0.2, delay = 0, bus) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay, o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(bus || this.sfxBus); o.start(t); o.stop(t + dur + 0.02);
  },
  noiseBuf: null,
  noise(dur, vol = 0.3, freq = 1200, delay = 0, type = 'lowpass', bus) {
    if (!this.ctx) return;
    if (!this.noiseBuf) {
      const n = this.ctx.sampleRate * 2, b = this.ctx.createBuffer(1, n, this.ctx.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = b;
    }
    const t = this.ctx.currentTime + delay, s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq;
    const g = this.ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(bus || this.sfxBus); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  },
  // vol scales with distance from the listener: k in 0..1
  sfx(name, k = 1) {
    if (!this.ctx || k <= 0.02) return;
    const v = Math.min(1, k);
    if (this.SAMPLES[name] && this.sample(name, v)) return;
    switch (name) {
      case 'select': this.tone(660, 880, 0.06, 'square', 0.08); break;
      case 'back': this.tone(500, 330, 0.07, 'square', 0.08); break;
      case 'deny': this.tone(200, 140, 0.12, 'square', 0.1); break;
      case 'pistol': this.noise(0.18, 0.45 * v, 2000); this.tone(420, 90, 0.12, 'square', 0.16 * v); break;
      case 'smg': this.noise(0.08, 0.32 * v, 2600); this.tone(600, 180, 0.05, 'square', 0.09 * v); break;
      case 'shotgun': this.noise(0.45, 0.6 * v, 1000); this.tone(150, 40, 0.3, 'sawtooth', 0.26 * v); break;
      case 'copgun': this.noise(0.16, 0.3 * v, 1600); this.tone(380, 110, 0.1, 'square', 0.1 * v); break;
      case 'punch': this.noise(0.08, 0.35 * v, 600); this.tone(140, 60, 0.08, 'square', 0.15 * v); break;
      case 'whiff': this.noise(0.12, 0.12 * v, 900, 0, 'bandpass'); break;
      case 'silenced': this.noise(0.12, 0.12 * v, 900, 0, 'bandpass'); break;   // until the recording loads
      case 'hit': this.noise(0.1, 0.3 * v, 500); this.tone(180, 70, 0.1, 'square', 0.1 * v); break;
      case 'hurt': this.tone(300, 80, 0.2, 'sawtooth', 0.2); this.noise(0.12, 0.2, 500); break;
      case 'splat': this.noise(0.25, 0.35 * v, 380); this.tone(170, 50, 0.18, 'square', 0.12 * v); break;
      case 'crash': this.noise(0.6, 0.6 * v, 520); this.tone(90, 30, 0.5, 'sawtooth', 0.25 * v); for (let i = 0; i < 3; i++) this.tone(1800 + i * 350, 1200, 0.08, 'triangle', 0.06 * v, i * 0.04); break;
      case 'bump': this.noise(0.15, 0.3 * v, 400); break;
      case 'splash': this.noise(0.5, 0.35 * v, 900); this.noise(0.25, 0.2 * v, 2600, 0.12, 'highpass'); break;
      case 'boom': this.noise(1.4, 0.8 * v, 240); this.tone(110, 28, 1.0, 'sawtooth', 0.32 * v); break;
      case 'glass': for (let i = 0; i < 5; i++) this.tone(2400 + Math.random() * 1500, 1800, 0.08, 'triangle', 0.08 * v, i * 0.03); break;
      case 'cash': [988, 1319].forEach((f, i) => this.tone(f, f, 0.08, 'square', 0.1, i * 0.07)); break;
      case 'pickup': [660, 990, 1320].forEach((f, i) => this.tone(f, f, 0.06, 'square', 0.1, i * 0.05)); break;
      case 'door': this.tone(220, 180, 0.08, 'square', 0.08); this.noise(0.1, 0.12, 700, 0.06); break;
      case 'alarm': for (let i = 0; i < 6; i++) this.tone(i % 2 ? 950 : 1250, i % 2 ? 950 : 1250, 0.16, 'square', 0.08, i * 0.17); break;
      case 'pin': this.tone(1500, 1700, 0.05, 'square', 0.1); this.noise(0.04, 0.15, 4000, 0.03, 'highpass'); break;
      case 'pinfail': this.tone(300, 160, 0.15, 'square', 0.12); this.noise(0.08, 0.2, 800); break;
      case 'click': this.tone(1400, 1200, 0.03, 'square', 0.06); break;
      case 'empty': this.tone(1300, 1100, 0.03, 'square', 0.07); break;
      case 'reload': this.tone(800, 500, 0.05, 'square', 0.07); this.tone(500, 900, 0.05, 'square', 0.07, 0.25); break;
      case 'star': this.tone(880, 1320, 0.12, 'square', 0.1); break;
      case 'clear': [523, 659, 784, 1047].forEach((f, i) => this.tone(f, f, 0.12, 'square', 0.12, i * 0.09)); break;
      case 'fail': [392, 330, 262, 196].forEach((f, i) => this.tone(f, f * 0.97, 0.26, 'square', 0.13, i * 0.22)); break;
      case 'type': this.tone(900 + Math.random() * 200, 900, 0.02, 'square', 0.025); break;
      case 'horn1': case 'horn2': case 'horn3':
      case 'horn': this.tone(233, 233, 0.5, 'sawtooth', 0.1 * v); this.tone(294, 294, 0.5, 'sawtooth', 0.08 * v); break;
      case 'scream': this.tone(900, 1300, 0.25, 'sawtooth', 0.05 * v); this.tone(1300, 700, 0.3, 'sawtooth', 0.05 * v, 0.25); break;
    }
  },

  // ---- siren: two tones swapping while Heat > 0. level 0 stops it.
  // a looping recorded sound (siren / engine) on its own gain, silent until set
  loopSrc(name) {
    const S = this.smp[name]; if (!S) return null;
    const src = this.ctx.createBufferSource(), g = this.ctx.createGain();
    src.buffer = S.buf; src.loop = true; src.loopStart = S.at; src.loopEnd = Math.min(S.buf.duration, S.at + this.SAMPLES[name].loop);
    g.gain.value = 0; src.connect(g); g.connect(this.sfxBus); src.start(0, S.at);
    return { src, g };
  },
  // ---- other looping recordings (alarms): on, volume, off. Volume is set every frame by whoever owns the loop.
  loops: {},
  loopOn(name) {
    if (!this.ctx || this.loops[name]) return !!this.loops[name];
    const L = this.loopSrc(name); if (!L) return false;
    this.loops[name] = L; return true;
  },
  loopVol(name, v) { const L = this.loops[name]; if (L) L.g.gain.setTargetAtTime(Math.max(0, v), this.ctx.currentTime, 0.15); },
  loopOff(name) {
    const L = this.loops[name]; if (!L) return; delete this.loops[name];
    L.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.25); setTimeout(() => { try { L.src.stop(); } catch (e) { } }, 1500);
  },
  quietLoops() { for (const k in this.loops) this.loopVol(k, 0); },   // menus / pause: silent until play sets them again
  setSiren(level, near) {
    if (!this.ctx) return;
    if (level <= 0) { if (this.siren) { const s = this.siren; this.siren = null; s.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.3); setTimeout(() => { try { if (s.src) s.src.stop(); else { s.o.stop(); s.l.stop(); } } catch (e) { } }, 1500); } return; }
    if (!this.siren && this.smp.siren) this.siren = this.loopSrc('siren');   // Elijah's siren: starts on the wail each time the cops light you up
    if (this.siren && this.siren.src) { this.siren.g.gain.setTargetAtTime(0.05 + 0.2 * near, this.ctx.currentTime, 0.2); return; }
    if (!this.siren) {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain(), l = this.ctx.createOscillator(), lg = this.ctx.createGain();
      o.type = 'square'; o.frequency.value = 760; l.type = 'square'; l.frequency.value = 1.6; lg.gain.value = 170;
      l.connect(lg); lg.connect(o.frequency); g.gain.value = 0; o.connect(g); g.connect(this.sfxBus); o.start(); l.start();
      this.siren = { o, g, l };
    }
    this.siren.g.gain.setTargetAtTime(0.018 + 0.05 * near, this.ctx.currentTime, 0.2);
  },
  // ---- engine hum: k = speed 0..1, on = in a car
  setEngine(on, k) {
    if (!this.ctx) return;
    if (!on) { if (this.engine) { this.engine.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08); } return; }
    if ((!this.engine || !this.engine.src) && this.smp.engine) {   // the recording replaces the synth hum once it's loaded
      if (this.engine && !this.engine.src) { const e = this.engine; e.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05); setTimeout(() => { try { e.o.stop(); } catch (x) { } }, 400); }
      this.engine = this.loopSrc('engine');
    }
    if (this.engine && this.engine.src) {   // idle to redline: pitch up with speed, a bit louder
      const t = this.ctx.currentTime;
      this.engine.src.playbackRate.setTargetAtTime(0.8 + k * 1.0, t, 0.1);
      this.engine.g.gain.setTargetAtTime(0.14 + k * 0.12, t, 0.08);
      return;
    }
    if (!this.engine) {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain(), f = this.ctx.createBiquadFilter();
      o.type = 'sawtooth'; o.frequency.value = 40; f.type = 'lowpass'; f.frequency.value = 400; g.gain.value = 0;
      o.connect(f); f.connect(g); g.connect(this.sfxBus); o.start(); this.engine = { o, g, f };
    }
    const t = this.ctx.currentTime;
    this.engine.o.frequency.setTargetAtTime(38 + k * 70, t, 0.08);
    this.engine.f.frequency.setTargetAtTime(300 + k * 700, t, 0.08);
    this.engine.g.gain.setTargetAtTime(0.05 + k * 0.05, t, 0.08);
  },

  // ---- placeholder music: a dark minor loop, 92 bpm, scheduled ahead
  // gameplay music is the background loop now (the old synth loop below is kept but unused)
  startMusic() { this.playTrack('game'); },
  stopMusic() { this.playTrack(null); },
  tick() {
    if (!this.music.on) return;
    const spb = 60 / 92 / 4; // 16th notes
    // A minor: Am - F - G - Em (bass roots), 16 steps per bar
    const roots = [55, 43.65, 49, 41.2];
    while (this.music.next < this.ctx.currentTime + 0.25) {
      const s = this.music.step, bar = Math.floor(s / 16) % 4, st = s % 16, t0 = this.music.next - this.ctx.currentTime;
      const r = roots[bar];
      if (st % 4 === 0 || st === 6 || st === 14) this.tone(r, r * 0.99, spb * 1.8, 'sawtooth', 0.22, t0, this.musBus);
      if (st === 0 || st === 8 || st === 10) { this.tone(110, 40, 0.18, 'sine', 0.5, t0, this.musBus); }
      if (st === 4 || st === 12) this.noise(0.18, 0.28, 1800, t0, 'bandpass', this.musBus);
      if (st % 2 === 0) this.noise(0.04, 0.07, 7000, t0, 'highpass', this.musBus);
      // a sparse, sad lead every other bar
      const lead = [[0, 440], [3, 523], [6, 494], [10, 392]];
      if (Math.floor(s / 16) % 2 === 1) for (const [p, f] of lead) if (st === p) this.tone(f * (bar === 1 ? 0.8 : bar === 3 ? 0.75 : 1), f * 0.98, spb * 3, 'triangle', 0.09, t0, this.musBus);
      this.music.step++; this.music.next += spb;
    }
    this.music.timer = setTimeout(() => this.tick(), 60);
  },
};
