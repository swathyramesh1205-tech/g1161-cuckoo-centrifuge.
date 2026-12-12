/**
 * effects.js
 * Procedural Web Audio sound synthesizer (zero copyrighted assets)
 * and 2D Canvas particle/spark/popup/celebration visual effects.
 */

import { clamp } from './physics.js';

export class SoundFX {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.volume = 0.75;
    this.muted = false;
    this.humOsc = null;
    this.humGain = null;
    this.tickTimer = 0;
  }

  unlock() {
    if (typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;
      this.masterGain.connect(this.ctx.destination);
      this._initContinuousHum();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  _initContinuousHum() {
    if (!this.ctx || this.humOsc) return;
    try {
      this.humOsc = this.ctx.createOscillator();
      this.humGain = this.ctx.createGain();
      this.humOsc.type = 'triangle';
      this.humOsc.frequency.value = 55;
      this.humGain.gain.value = 0;
      this.humOsc.connect(this.humGain);
      this.humGain.connect(this.masterGain);
      this.humOsc.start();
    } catch {
      this.humOsc = null;
    }
  }

  setVolume(val) {
    this.volume = clamp(val, 0, 1);
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.02);
    }
  }

  setMuted(isMuted) {
    this.muted = Boolean(isMuted);
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.02);
    }
    if (this.muted && this.humGain && this.ctx) {
      this.humGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.02);
    }
  }

  updateAmbientSpin(avgRPM, isPlaying, dt) {
    if (!this.ctx || !this.humOsc || !this.humGain) return;
    const now = this.ctx.currentTime;
    if (!isPlaying || this.muted || avgRPM < 3) {
      this.humGain.gain.setTargetAtTime(0, now, 0.06);
      return;
    }
    const freq = 48 + avgRPM * 1.15;
    const gain = clamp((avgRPM / 120) * 0.06, 0.008, 0.06);
    this.humOsc.frequency.setTargetAtTime(freq, now, 0.05);
    this.humGain.gain.setTargetAtTime(gain, now, 0.05);

    // Subtle pendulum tick every ~0.9s while running
    this.tickTimer += dt;
    if (this.tickTimer >= 0.92) {
      this.tickTimer = 0;
      this.playPendulumTick();
    }
  }

  _tone({ freq = 440, endFreq = null, duration = 0.12, type = 'sine', gain = 0.15, delay = 0 }) {
    if (!this.ctx || this.muted || !this.masterGain) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + duration);
    }
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  playClick() {
    this.unlock();
    this._tone({ freq: 620, endFreq: 310, duration: 0.055, type: 'triangle', gain: 0.12 });
  }

  playPendulumTick() {
    this._tone({ freq: 920, endFreq: 420, duration: 0.035, type: 'sine', gain: 0.04 });
  }

  playStartup(started) {
    this.unlock();
    if (started) {
      this._tone({ freq: 110, endFreq: 260, duration: 0.24, type: 'sawtooth', gain: 0.1 });
      this._tone({ freq: 330, endFreq: 440, duration: 0.16, type: 'triangle', gain: 0.09, delay: 0.08 });
    } else {
      this._tone({ freq: 240, endFreq: 95, duration: 0.22, type: 'triangle', gain: 0.11 });
    }
  }

  playOreCollected(ringIndex) {
    const notes = [523.25, 659.25, 783.99]; // C5, E5, G5
    const base = notes[ringIndex] || 587.33;
    this._tone({ freq: base, endFreq: base * 1.25, duration: 0.16, type: 'sine', gain: 0.16 });
    this._tone({ freq: base * 1.5, duration: 0.14, type: 'triangle', gain: 0.08, delay: 0.04 });
  }

  playMisSort() {
    this._tone({ freq: 190, endFreq: 115, duration: 0.2, type: 'sawtooth', gain: 0.14 });
  }

  playCuckooWarning() {
    // Classic two-note cuckoo woodwind chime!
    this._tone({ freq: 698.46, duration: 0.14, type: 'sine', gain: 0.18 });
    this._tone({ freq: 523.25, duration: 0.22, type: 'sine', gain: 0.18, delay: 0.16 });
  }

  playCollision() {
    this._tone({ freq: 150, endFreq: 65, duration: 0.26, type: 'square', gain: 0.18 });
    this._tone({ freq: 310, endFreq: 110, duration: 0.18, type: 'sawtooth', gain: 0.12 });
  }

  playThermalShift(isHot) {
    if (isHot) {
      this._tone({ freq: 260, endFreq: 520, duration: 0.28, type: 'triangle', gain: 0.1 });
      this._tone({ freq: 390, endFreq: 780, duration: 0.22, type: 'sine', gain: 0.05, delay: 0.05 });
    } else {
      this._tone({ freq: 520, endFreq: 240, duration: 0.28, type: 'triangle', gain: 0.1 });
      this._tone({ freq: 780, endFreq: 360, duration: 0.22, type: 'sine', gain: 0.05, delay: 0.05 });
    }
  }

  playSyncBonus() {
    this._tone({ freq: 587.33, duration: 0.12, type: 'sine', gain: 0.12 });
    this._tone({ freq: 880.0, duration: 0.16, type: 'triangle', gain: 0.11, delay: 0.06 });
  }

  playLevelComplete() {
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((f, idx) => {
      this._tone({ freq: f, duration: 0.28, type: 'triangle', gain: 0.15, delay: idx * 0.09 });
    });
  }

  playVictory() {
    const fanfare = [523.25, 659.25, 783.99, 1046.5, 987.77, 1046.5, 1318.51];
    fanfare.forEach((f, idx) => {
      this._tone({ freq: f, duration: 0.34, type: 'triangle', gain: 0.16, delay: idx * 0.11 });
    });
  }

  playGameOver() {
    const notes = [330, 293.66, 246.94, 196];
    notes.forEach((f, idx) => {
      this._tone({ freq: f, duration: 0.26, type: 'sawtooth', gain: 0.12, delay: idx * 0.12 });
    });
  }
}

export class EffectsSystem {
  constructor() {
    this.sound = new SoundFX();
    this.sparks = [];
    this.popups = [];
    this.vapors = [];
    this.dustMotes = [];
    this.screenShake = 0;

    for (let i = 0; i < 28; i++) {
      this.dustMotes.push({
        x: Math.random() * 1280,
        y: 80 + Math.random() * 500,
        r: 1 + Math.random() * 2.2,
        vx: -8 + Math.random() * 16,
        vy: -5 - Math.random() * 10,
        alpha: 0.15 + Math.random() * 0.35,
      });
    }
  }

  resetGameplayFX() {
    this.sparks = [];
    this.popups = [];
    this.vapors = [];
    this.screenShake = 0;
  }

  emitThermalVapor(x, y, isHot) {
    this.vapors.push({
      x: x + (Math.random() - 0.5) * 32,
      y: y + (Math.random() - 0.5) * 16,
      vx: (Math.random() - 0.5) * 16,
      vy: isHot ? -28 - Math.random() * 18 : 14 + Math.random() * 14,
      r: isHot ? 6 + Math.random() * 6 : 2.5 + Math.random() * 2.5,
      isHot,
      life: 0.9,
      maxLife: 0.9,
    });
  }

  emitSparks(x, y, color = '#fbbf24', count = 12, speed = 130) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (0.3 + Math.random() * 0.7) * speed;
      this.sparks.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life: 0.35 + Math.random() * 0.35,
        maxLife: 0.7,
        size: 1.8 + Math.random() * 2.5,
        color,
      });
    }
  }

  emitPopup(x, y, text, color = '#fde047') {
    this.popups.push({
      x,
      y,
      text,
      color,
      life: 1.05,
      maxLife: 1.05,
    });
  }

  triggerShake(intensity = 6) {
    this.screenShake = Math.max(this.screenShake, intensity);
  }

  emitVictoryFireworks() {
    const colors = ['#fbbf24', '#fb923c', '#e2e8f0', '#34d399'];
    for (let i = 0; i < 4; i++) {
      const fx = 220 + Math.random() * 840;
      const fy = 150 + Math.random() * 260;
      this.emitSparks(fx, fy, colors[i % colors.length], 22, 190);
    }
  }

  update(dt) {
    if (this.screenShake > 0) {
      this.screenShake = Math.max(0, this.screenShake - dt * 18);
    }

    // Dust motes drift gently in the attic air
    for (const m of this.dustMotes) {
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.y < 75) {
        m.y = 580;
        m.x = Math.random() * 1280;
      }
      if (m.x < 0) m.x = 1280;
      if (m.x > 1280) m.x = 0;
    }

    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy += 120 * dt;
      s.life -= dt;
      if (s.life <= 0) {
        this.sparks.splice(i, 1);
      }
    }

    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i];
      p.y -= 34 * dt;
      p.life -= dt;
      if (p.life <= 0) {
        this.popups.splice(i, 1);
      }
    }

    for (let i = this.vapors.length - 1; i >= 0; i--) {
      const v = this.vapors[i];
      v.x += v.vx * dt;
      v.y += v.vy * dt;
      if (v.isHot) v.r += 7 * dt;
      v.life -= dt;
      if (v.life <= 0) {
        this.vapors.splice(i, 1);
      }
    }
  }

  render(ctx) {
    // Dust motes
    ctx.save();
    for (const m of this.dustMotes) {
      ctx.fillStyle = `rgba(253, 224, 130, ${m.alpha})`;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Thermal steam & frost vapors
    for (const v of this.vapors) {
      const alpha = clamp(v.life / v.maxLife, 0, 1) * (v.isHot ? 0.28 : 0.65);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = v.isHot ? '#fdba74' : '#bae6fd';
      ctx.beginPath();
      ctx.arc(v.x, v.y, v.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Sparks
    for (const s of this.sparks) {
      const alpha = clamp(s.life / s.maxLife, 0, 1);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
      ctx.fill();
    }

    // Floating score/status popups
    ctx.globalAlpha = 1;
    ctx.font = '700 15px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    for (const p of this.popups) {
      const alpha = clamp(p.life / p.maxLife, 0, 1);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#0f0906';
      ctx.fillText(p.text, p.x + 1, p.y + 1);
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, p.x, p.y);
    }
    ctx.restore();
  }
}
