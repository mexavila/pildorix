// Original synthesized audio for Pildorix: sound effects and a looping chiptune-style
// track written in code (no third-party assets).

const NOTE = {
  C3: 130.81, D3: 146.83, E3: 164.81, F3: 174.61, G3: 196.0, A3: 220.0, B3: 246.94,
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.0, A4: 440.0, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.25, G5: 783.99,
};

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
    this.tempo = 120; // bpm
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
    this.musicBus.gain.value = this.musicOn ? 0.22 : 0;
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
    if (this.musicOn) this.startMusic();
  }

  setMusic(on) {
    this.musicOn = on;
    if (this.musicBus) this.musicBus.gain.setTargetAtTime(on ? 0.22 : 0, this.ctx.currentTime, 0.05);
    if (on) this.startMusic();
    else this.stopMusic();
  }

  setSfx(on) {
    this.sfxOn = on;
    if (this.sfxBus) this.sfxBus.gain.setTargetAtTime(on ? 0.5 : 0, this.ctx.currentTime, 0.02);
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

  // --------- music: a tiny original loop (bass + arpeggio + kick)
  startMusic() {
    if (!this._init() || this.playing) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    this.playing = true;
    this.step = 0;
    this.nextTime = this.ctx.currentTime + 0.05;
    this._schedule();
  }

  stopMusic() {
    this.playing = false;
    clearTimeout(this.timer);
  }

  _schedule() {
    if (!this.playing) return;
    const stepDur = 60 / this.tempo / 4; // 16th notes
    // Am - F - C - G progression (original, 2 bars per chord)
    const bass = [
      NOTE.A3, NOTE.A3, NOTE.A3, NOTE.A3, NOTE.A3, NOTE.A3, NOTE.A3, NOTE.A3,
      NOTE.F3, NOTE.F3, NOTE.F3, NOTE.F3, NOTE.F3, NOTE.F3, NOTE.F3, NOTE.F3,
      NOTE.C3, NOTE.C3, NOTE.C3, NOTE.C3, NOTE.C3, NOTE.C3, NOTE.C3, NOTE.C3,
      NOTE.G3, NOTE.G3, NOTE.G3, NOTE.G3, NOTE.G3, NOTE.G3, NOTE.G3, NOTE.G3,
    ];
    const arp = [NOTE.A4, NOTE.C5, NOTE.E5, NOTE.C5, NOTE.F4, NOTE.A4, NOTE.C5, NOTE.A4,
    NOTE.C4, NOTE.E4, NOTE.G4, NOTE.E4, NOTE.G3, NOTE.B3, NOTE.D4, NOTE.B3];
    const len = 32;
    while (this.nextTime < this.ctx.currentTime + 0.15) {
      const s = this.step % len;
      const t = this.nextTime;
      const b = bass[s];
      if (s % 2 === 0) {
        this._musicTone(b, t, stepDur * 1.8, 'triangle', 0.5);
      }
      if (s % 4 === 0) this._kick(t);
      if (s % 2 === 1) {
        const a = arp[(s / 2) % arp.length | 0];
        this._musicTone(a, t, stepDur * 1.1, 'square', 0.22);
      }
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
    g.gain.exponentialRampToValueAtTime(vol * 0.5, t + 0.01);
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
}
