// Procedural Web Audio API synthesizer for crisp voxel dungeon sound effects

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  init() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
  }

  _tone(freqStart, freqEnd, duration, type = 'square', gainPeak = 0.14, delay = 0) {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  _noise(duration, gainPeak = 0.12, highpass = 600) {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const bufferSize = Math.floor(this.ctx.sampleRate * duration);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = highpass;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(gainPeak, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    source.start(now);
  }

  swing(combo = 0) {
    this.init();
    const pitch = 240 + combo * 55;
    this._noise(0.09, 0.09, 1000);
    this._tone(pitch, pitch * 0.45, 0.09, 'triangle', 0.11);
  }

  hit(isCrit = false) {
    this.init();
    if (isCrit) {
      this._tone(520, 180, 0.14, 'sawtooth', 0.18);
      this._tone(880, 1240, 0.11, 'square', 0.12, 0.03);
    } else {
      this._tone(190, 75, 0.1, 'square', 0.14);
      this._noise(0.06, 0.1, 400);
    }
  }

  bow() {
    this.init();
    this._tone(420, 680, 0.07, 'triangle', 0.1);
    this._noise(0.05, 0.06, 1800);
  }

  roll() {
    this.init();
    this._noise(0.14, 0.08, 350);
    this._tone(210, 120, 0.13, 'sine', 0.08);
  }

  hurt() {
    this.init();
    this._tone(170, 62, 0.18, 'sawtooth', 0.18);
  }

  emerald() {
    this.init();
    this._tone(740, 990, 0.08, 'sine', 0.11);
    this._tone(1120, 1480, 0.09, 'sine', 0.09, 0.05);
  }

  loot(rarity = 'common') {
    this.init();
    if (rarity === 'mythic') {
      this._tone(440, 440, 0.14, 'sawtooth', 0.14, 0);
      this._tone(554, 554, 0.14, 'triangle', 0.16, 0.08);
      this._tone(659, 659, 0.16, 'triangle', 0.18, 0.16);
      this._tone(880, 880, 0.22, 'triangle', 0.2, 0.24);
      this._tone(1318, 1318, 0.38, 'sine', 0.18, 0.34);
    } else if (rarity === 'unique') {
      this._tone(523, 523, 0.12, 'triangle', 0.16, 0);
      this._tone(659, 659, 0.12, 'triangle', 0.16, 0.09);
      this._tone(784, 784, 0.14, 'triangle', 0.17, 0.18);
      this._tone(1046, 1046, 0.28, 'triangle', 0.18, 0.28);
    } else if (rarity === 'rare') {
      this._tone(587, 587, 0.1, 'triangle', 0.14, 0);
      this._tone(880, 880, 0.18, 'triangle', 0.15, 0.08);
    } else {
      this._tone(440, 660, 0.12, 'triangle', 0.12);
    }
  }

  potion() {
    this.init();
    this._tone(360, 720, 0.16, 'sine', 0.14);
    this._tone(540, 980, 0.16, 'sine', 0.12, 0.1);
  }

  shockwave() {
    this.init();
    this._noise(0.24, 0.18, 220);
    this._tone(320, 58, 0.28, 'sawtooth', 0.18);
  }

  explode() {
    this.init();
    this._noise(0.38, 0.24, 120);
    this._tone(140, 32, 0.35, 'sawtooth', 0.22);
  }

  levelUp() {
    this.init();
    [523, 659, 784, 1046].forEach((freq, i) => {
      this._tone(freq, freq, 0.16, 'square', 0.1, i * 0.08);
    });
  }

  click() {
    this.init();
    this._tone(520, 400, 0.045, 'triangle', 0.08);
  }
}

export const sfx = new SoundEngine();
