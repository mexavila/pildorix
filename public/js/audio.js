// Original synthesized audio for Pildorix.
// - Sound effects.
// - One looping chiptune-style track per level group ("lab", "frost", "core", "final")
//   plus a "menu" track. Everything is written in code (no third-party assets).
// - If you generate your own songs (e.g. on Suno) and save them under public/music/,
//   map them in EXTERNAL below and they will loop instead of the synth track.

const NOTE_OFFSETS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** 'A4' / 'C#5' / 'Bb3' -> frequency in Hz. */
export function noteFreq(name) {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  if (!m) return 0;
  const semi = NOTE_OFFSETS[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  const midi = (Number(m[3]) + 1) * 12 + semi;
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/** "C4 E4 . G4" -> array of frequencies (0 = rest). */
function seq(str) {
  return str.trim().split(/\s+/).map((t) => (t === '.' ? 0 : noteFreq(t)));
}

const bars = (...lines) => seq(lines.join(' '));

/** Optional external audio files (place them in public/music/). */
export const EXTERNAL = {
  // menu: 'music/menu.mp3',
  // lab: 'music/lab.mp3',
  // frost: 'music/frost.mp3',
  // core: 'music/core.mp3',
  // final: 'music/final.mp3',
};

export const TRACK_LENGTH = 64; // 4 bars of 16 sixteenth-steps

export const TRACKS = {
  menu: {
    id: 'menu',
    bpm: 100,
    leadType: 'square',
    bass: bars(
      'C2 . . . . . . . C2 . . . G2 . . .',
      'A1 . . . . . . . A1 . . . E2 . . .',
      'F1 . . . . . . . F1 . . . C2 . . .',
      'G1 . . . . . . . G1 . . . D2 . . .'
    ),
    arp: bars(
      'C4 E4 G4 E4 C4 E4 G4 E4 C4 E4 G4 E4 E4 G4 C5 G4',
      'A3 C4 E4 C4 A3 C4 E4 C4 A3 C4 E4 C4 C4 E4 A4 E4',
      'F3 A3 C4 A3 F3 A3 C4 A3 F3 A3 C4 A3 A3 C4 F4 C4',
      'G3 B3 D4 B3 G3 B3 D4 B3 G3 B3 D4 B3 B3 D4 G4 D4'
    ),
    lead: bars(
      'E5 . . . G5 . . . E5 . D5 . C5 . . .',
      'C5 . . . E5 . . . A4 . . . C5 . . .',
      'F5 . . . A5 . . . F5 . E5 . C5 . . .',
      'D5 . . . G5 . . . B4 . . . D5 . E5 .'
    ),
    kick: 'x.......x.......',
    hat: '..x...x...x...x.',
  },
  lab: {
    id: 'lab',
    bpm: 112,
    leadType: 'square',
    bass: bars(
      'C2 . C2 . C2 . C2 . C2 . C2 . G2 . C2 .',
      'A1 . A1 . A1 . A1 . A1 . A1 . E2 . A1 .',
      'F1 . F1 . F1 . F1 . F1 . F1 . C2 . F1 .',
      'G1 . G1 . G1 . G1 . G1 . G1 . D2 . G1 .'
    ),
    arp: bars(
      'C4 E4 G4 E4 C4 E4 G4 E4 C4 E4 G4 E4 E4 G4 C5 G4',
      'A3 C4 E4 C4 A3 C4 E4 C4 A3 C4 E4 C4 C4 E4 A4 E4',
      'F3 A3 C4 A3 F3 A3 C4 A3 F3 A3 C4 A3 A3 C4 F4 C4',
      'G3 B3 D4 B3 G3 B3 D4 B3 G3 B3 D4 B3 B3 D4 G4 D4'
    ),
    lead: bars(
      'C5 . E5 . G5 . E5 . C5 . E5 . G5 . A5 G5',
      'E5 . C5 . A4 . C5 . E5 . A5 . G5 . E5 .',
      'F5 . A5 . C6 . A5 . F5 . A5 . C6 . A5 G5',
      'G5 . D5 . B4 . D5 . G5 . B5 . A5 . G5 .'
    ),
    kick: 'x.......x.......',
    hat: '..x...x...x...x.',
  },
  frost: {
    id: 'frost',
    bpm: 124,
    leadType: 'triangle',
    bass: bars(
      'D2 . . . D2 . . . D2 . . . A2 . . .',
      'Bb1 . . . Bb1 . . . Bb1 . . . F2 . . .',
      'F1 . . . F1 . . . F1 . . . C2 . . .',
      'C2 . . . C2 . . . C2 . . . G2 . . .'
    ),
    arp: bars(
      'D4 F4 A4 F4 D4 F4 A4 F4 D4 F4 A4 F4 A4 D5 F5 D5',
      'Bb3 D4 F4 D4 Bb3 D4 F4 D4 Bb3 D4 F4 D4 D4 F4 Bb4 F4',
      'F3 A3 C4 A3 F3 A3 C4 A3 F3 A3 C4 A3 A3 C4 F4 C4',
      'G3 C4 E4 C4 G3 C4 E4 C4 G3 C4 E4 C4 C4 E4 G4 E4'
    ),
    lead: bars(
      'A5 . F5 . D5 . F5 . A5 . . . G5 . F5 .',
      'F5 . D5 . Bb4 . D5 . F5 . . . E5 . D5 .',
      'C5 . A4 . F4 . A4 . C5 . F5 . E5 . C5 .',
      'E5 . G5 . C5 . E5 . G5 . . . E5 . C5 .'
    ),
    kick: 'x...x...x...x...',
    hat: 'x.x.x.x.x.x.x.x.',
  },
  core: {
    id: 'core',
    bpm: 132,
    leadType: 'square',
    bass: bars(
      'E2 . E2 . E2 . E2 . E2 . E2 . B2 . E2 .',
      'C2 . C2 . C2 . C2 . C2 . C2 . G2 . C2 .',
      'G2 . G2 . G2 . G2 . G2 . G2 . D3 . G2 .',
      'D2 . D2 . D2 . D2 . D2 . D2 . A2 . D2 .'
    ),
    arp: bars(
      'E4 G4 B4 G4 E4 G4 B4 G4 E4 G4 B4 G4 G4 B4 E5 B4',
      'C4 E4 G4 E4 C4 E4 G4 E4 C4 E4 G4 E4 E4 G4 C5 G4',
      'G3 B3 D4 B3 G3 B3 D4 B3 G3 B3 D4 B3 B3 D4 G4 D4',
      'D4 F#4 A4 F#4 D4 F#4 A4 F#4 D4 F#4 A4 F#4 D5 F#5 D5 F#5'
    ),
    lead: bars(
      'B5 . G5 . E5 . G5 . B5 . A5 . G5 . E5 .',
      'E5 . C5 . G4 . C5 . E5 . G5 . E5 . C5 .',
      'D5 . B4 . G4 . B4 . D5 . G5 . F#5 . D5 .',
      'A5 . F#5 . D5 . F#5 . A5 . . . B5 . A5 .'
    ),
    kick: 'x..x..x...x..x..',
    hat: 'x.x.x.x.x.x.x.x.',
  },
  final: {
    id: 'final',
    bpm: 140,
    leadType: 'sawtooth',
    bass: bars(
      'A1 . A1 . A1 . A1 . A1 . A1 . E2 . A1 .',
      'F1 . F1 . F1 . F1 . F1 . F1 . C2 . F1 .',
      'C2 . C2 . C2 . C2 . C2 . C2 . G2 . C2 .',
      'G1 . G1 . G1 . G1 . G1 . G1 . D2 . G1 .'
    ),
    arp: bars(
      'A3 C4 E4 C4 A3 C4 E4 C4 A3 C4 E4 C4 C4 E4 A4 E4',
      'F3 A3 C4 A3 F3 A3 C4 A3 F3 A3 C4 A3 A3 C4 F4 C4',
      'C4 E4 G4 E4 C4 E4 G4 E4 C4 E4 G4 E4 E4 G4 C5 G4',
      'G3 B3 D4 B3 G3 B3 D4 B3 G3 B3 D4 B3 B3 D4 G4 D4'
    ),
    lead: bars(
      'A5 . . E5 A5 . G5 . A5 . . C6 B5 . A5 .',
      'F5 . . C5 F5 . E5 . F5 . . A5 G5 . F5 .',
      'E5 . . C5 E5 . G5 . C6 . B5 . A5 . G5 .',
      'D5 . G5 . B5 . A5 . G5 . F5 . E5 . D5 .'
    ),
    kick: 'x.x.x.x.x.x.x.x.',
    hat: 'x.xxx.xxx.xxx.x.',
  },
};

/** Levels 0-4 lab, 5-9 frost, 10-14 core, 15+ final. */
export function trackForLevel(levelIdx) {
  const l = Number(levelIdx) || 0;
  if (l < 5) return 'lab';
  if (l < 10) return 'frost';
  if (l < 15) return 'core';
  return 'final';
}

export class Audio {
  constructor() {
    this.ctx = null;
    this.musicOn = true;
    this.sfxOn = true;
    this.master = null;
    this.musicBus = null;
    this.sfxBus = null;
    this.timer = null;
    this.step = 0;
    this.nextTime = 0;
    this.playing = false;
    this.started = false;
    this.trackId = 'menu';
    this.fileAudio = null;
  }

  _init() {
    if (this.ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.8;
    this.master.connect(this.ctx.destination);
    this.musicBus = this.ctx.createGain();
    this.musicBus.gain.value = this.musicOn ? 0.24 : 0;
    this.musicBus.connect(this.master);
    this.sfxBus = this.ctx.createGain();
    this.sfxBus.gain.value = this.sfxOn ? 0.5 : 0;
    this.sfxBus.connect(this.master);
    return true;
  }

  /** Browsers need a user gesture before audio can start. */
  unlock() {
    if (!this._init()) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    this.started = true;
    if (this.musicOn) this._begin();
  }

  setMusic(on) {
    this.musicOn = on;
    if (this.musicBus) this.musicBus.gain.setTargetAtTime(on ? 0.24 : 0, this.ctx.currentTime, 0.05);
    if (on) {
      if (this.started) this._begin();
    } else {
      this._halt();
    }
  }

  setSfx(on) {
    this.sfxOn = on;
    if (this.sfxBus) this.sfxBus.gain.setTargetAtTime(on ? 0.5 : 0, this.ctx.currentTime, 0.02);
  }

  /** Change the looping track; switches immediately if music is playing. */
  setTrack(id) {
    if (!TRACKS[id] && !EXTERNAL[id]) id = 'menu';
    if (this.trackId === id) return;
    const wasPlaying = this.playing || this.fileAudio;
    this.trackId = id;
    if (wasPlaying && this.started && this.musicOn) {
      this._halt();
      this._begin();
    }
  }

  // --------- sound effects
  _tone({ freq, dur = 0.12, type = 'square', vol = 0.3, slide = 0, when = 0, bus }) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq * (1 + (Math.random() - 0.5) * 0.04), t0);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(bus || this.sfxBus);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  _noise({ dur = 0.08, vol = 0.2, when = 0 }) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + when;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const g = this.ctx.createGain();
    g.gain.value = vol;
    src.connect(g).connect(this.sfxBus);
    src.start(t0);
  }

  sfx(name) {
    if (!this.sfxOn || !this._init()) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    switch (name) {
      case 'move':
        this._tone({ freq: 420, dur: 0.04, type: 'triangle', vol: 0.12 });
        break;
      case 'rotate':
        this._tone({ freq: 520, dur: 0.07, type: 'triangle', vol: 0.18, slide: 1.6 });
        break;
      case 'drop':
        this._tone({ freq: 180, dur: 0.1, type: 'sine', vol: 0.3, slide: 0.6 });
        break;
      case 'clear':
        this._tone({ freq: 660, dur: 0.11, type: 'square', vol: 0.16 });
        this._tone({ freq: 880, dur: 0.14, type: 'square', vol: 0.14, when: 0.06 });
        this._noise({ dur: 0.1, vol: 0.08 });
        break;
      case 'chain':
        [523, 659, 784, 1046].forEach((f, i) =>
          this._tone({ freq: f, dur: 0.14, type: 'square', vol: 0.15, when: i * 0.06 })
        );
        break;
      case 'virus':
        this._tone({ freq: 300, dur: 0.12, type: 'sawtooth', vol: 0.1, slide: 1.8 });
        break;
      case 'win':
        [523, 659, 784, 1046, 784, 1046].forEach((f, i) =>
          this._tone({ freq: f, dur: 0.18, type: 'square', vol: 0.16, when: i * 0.11 })
        );
        break;
      case 'lose':
        [392, 330, 262, 196].forEach((f, i) =>
          this._tone({ freq: f, dur: 0.28, type: 'triangle', vol: 0.2, when: i * 0.18 })
        );
        break;
      case 'count':
        this._tone({ freq: 660, dur: 0.1, type: 'square', vol: 0.14 });
        break;
      case 'go':
        this._tone({ freq: 990, dur: 0.22, type: 'square', vol: 0.16 });
        break;
      case 'menu':
        this._tone({ freq: 600, dur: 0.06, type: 'triangle', vol: 0.12 });
        break;
      default:
        break;
    }
  }

  // --------- music: one looping track per level group
  startMusic() {
    if (!this._init() || this.playing) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    this.started = true;
    this._begin();
  }

  stopMusic() {
    this._halt();
  }

  _begin() {
    if (!this._init()) return;
    if (this.playing || this.fileAudio) return;
    const external = EXTERNAL[this.trackId];
    if (external) {
      const el = new window.Audio(external);
      el.loop = true;
      el.volume = 0.5;
      el.play().catch(() => { });
      this.fileAudio = el;
      return;
    }
    this.playing = true;
    this.step = 0;
    this.nextTime = this.ctx.currentTime + 0.05;
    this._schedule();
  }

  _halt() {
    this.playing = false;
    clearTimeout(this.timer);
    if (this.fileAudio) {
      try {
        this.fileAudio.pause();
      } catch {
        /* ignore */
      }
      this.fileAudio = null;
    }
  }

  _schedule() {
    if (!this.playing) return;
    const track = TRACKS[this.trackId] || TRACKS.menu;
    const stepDur = 60 / track.bpm / 4; // sixteenth notes
    const len = TRACK_LENGTH;
    while (this.nextTime < this.ctx.currentTime + 0.15) {
      const s = this.step % len;
      const t = this.nextTime;
      const isFinal = track.id === 'final';

      if (track.lead[s]) {
        this._musicTone(track.lead[s], t, stepDur * 1.6, track.leadType, 0.2);
      }
      if (track.arp[s]) {
        this._musicTone(track.arp[s], t, stepDur * 1.1, 'triangle', 0.12);
      }
      if (track.bass[s]) {
        this._musicTone(track.bass[s], t, stepDur * 3.4, isFinal ? 'sawtooth' : 'triangle', 0.4);
      }
      if (track.kick[s % 16] === 'x') this._kick(t);
      if (track.hat[s % 16] === 'x') this._hat(t);

      this.nextTime += stepDur;
      this.step++;
    }
    this.timer = setTimeout(() => this._schedule(), 40);
  }

  _musicTone(freq, t, dur, type, vol) {
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol * 0.5, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(this.musicBus);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  _kick(t) {
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.frequency.setValueAtTime(120, t);
    osc.frequency.exponentialRampToValueAtTime(40, t + 0.12);
    g.gain.setValueAtTime(0.5, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    osc.connect(g).connect(this.musicBus);
    osc.start(t);
    osc.stop(t + 0.16);
  }

  _hat(t) {
    const len = Math.floor(this.ctx.sampleRate * 0.03);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 6000;
    const g = this.ctx.createGain();
    g.gain.value = 0.08;
    src.connect(filter).connect(g).connect(this.musicBus);
    src.start(t);
  }
}
