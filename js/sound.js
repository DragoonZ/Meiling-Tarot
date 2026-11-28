/**
 * 美灵塔罗 · Web Audio API 声景与仪式音效引擎
 * 零外部音频依赖，合成空灵星辰风铃、洗牌丝绒声与翻牌和弦
 */

(function (global) {
  'use strict';

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.enabled = true;
      try {
        const saved = localStorage.getItem('meiling_tarot_sound');
        if (saved !== null) this.enabled = saved === '1';
      } catch (_) {}
    }

    ensureContext() {
      if (!this.enabled) return null;
      const AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return null;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    setEnabled(flag) {
      this.enabled = Boolean(flag);
      try {
        localStorage.setItem('meiling_tarot_sound', this.enabled ? '1' : '0');
      } catch (_) {}
      if (this.enabled) {
        this.playChime(659.25, 0.25, 0.08);
      }
    }

    toggle() {
      this.setEnabled(!this.enabled);
      return this.enabled;
    }

    playChime(freq = 528, duration = 0.65, peakGain = 0.1, delay = 0) {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime + delay;

      const osc = ctx.createOscillator();
      const harmonic = ctx.createOscillator();
      const gain = ctx.createGain();
      const harmonicGain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);

      harmonic.type = 'triangle';
      harmonic.frequency.setValueAtTime(freq * 2, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      harmonicGain.gain.setValueAtTime(0.0001, now);
      harmonicGain.gain.exponentialRampToValueAtTime(peakGain * 0.22, now + 0.015);
      harmonicGain.gain.exponentialRampToValueAtTime(0.0001, now + duration * 0.6);

      osc.connect(gain);
      harmonic.connect(harmonicGain);
      harmonicGain.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      harmonic.start(now);
      osc.stop(now + duration + 0.05);
      harmonic.stop(now + duration + 0.05);
    }

    playShuffle() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      // Soft pentatonic shimmer cascade simulating velvet deck swirl
      const notes = [392.0, 440.0, 523.25, 587.33, 659.25, 783.99];
      notes.forEach((f, idx) => {
        this.playChime(f, 0.42, 0.045, idx * 0.075);
      });
    }

    playPick(slotIndex = 0) {
      const scale = [523.25, 587.33, 659.25, 783.99, 880.0];
      const base = scale[slotIndex % scale.length];
      this.playChime(base, 0.55, 0.085, 0);
      this.playChime(base * 1.5, 0.4, 0.035, 0.06);
    }

    playFlip(isReversed = false) {
      // Warm mystic chord; slightly darker minor-sixth shimmer for reversed
      const chord = isReversed
        ? [440.0, 523.25, 659.25]
        : [523.25, 659.25, 783.99];
      chord.forEach((f, idx) => {
        this.playChime(f, 0.9, 0.06, idx * 0.055);
      });
    }

    playComplete() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((f, idx) => {
        this.playChime(f, 1.15, 0.065, idx * 0.09);
      });
    }
  }

  global.MeilingSound = new SoundEngine();
})(window);
