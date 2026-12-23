export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  private roadGain: GainNode | null = null;
  private roadFilter: BiquadFilterNode | null = null;

  private hornOsc1: OscillatorNode | null = null;
  private hornOsc2: OscillatorNode | null = null;
  private hornGain: GainNode | null = null;

  private muted = false;
  private initialized = false;

  public init(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.35;
      master.connect(ctx.destination);
      this.masterGain = master;

      // Smooth 4-cylinder engine synth
      const engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 180;
      engineFilter.Q.value = 1.4;

      const engineGain = ctx.createGain();
      engineGain.gain.value = 0.08;

      const osc1 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc1.frequency.value = 55;

      const osc2 = ctx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.value = 110;

      osc1.connect(engineFilter);
      osc2.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(master);

      osc1.start();
      osc2.start();

      this.engineOsc1 = osc1;
      this.engineOsc2 = osc2;
      this.engineFilter = engineFilter;
      this.engineGain = engineGain;

      // Procedural tire/wind road noise
      const bufferSize = ctx.sampleRate * 2;
      const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuffer;
      noise.loop = true;

      const roadFilter = ctx.createBiquadFilter();
      roadFilter.type = 'bandpass';
      roadFilter.frequency.value = 320;
      roadFilter.Q.value = 0.7;

      const roadGain = ctx.createGain();
      roadGain.gain.value = 0;

      noise.connect(roadFilter);
      roadFilter.connect(roadGain);
      roadGain.connect(master);
      noise.start();

      this.roadFilter = roadFilter;
      this.roadGain = roadGain;

      // Dual-tone car horn
      const hornGain = ctx.createGain();
      hornGain.gain.value = 0;
      const h1 = ctx.createOscillator();
      h1.type = 'sawtooth';
      h1.frequency.value = 415;
      const h2 = ctx.createOscillator();
      h2.type = 'sawtooth';
      h2.frequency.value = 523;
      const hornFilter = ctx.createBiquadFilter();
      hornFilter.type = 'lowpass';
      hornFilter.frequency.value = 1400;

      h1.connect(hornFilter);
      h2.connect(hornFilter);
      hornFilter.connect(hornGain);
      hornGain.connect(master);
      h1.start();
      h2.start();

      this.hornOsc1 = h1;
      this.hornOsc2 = h2;
      this.hornGain = hornGain;

      this.initialized = true;
    } catch {
      // Audio unavailable
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.35, this.ctx.currentTime, 0.04);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public update(
    rpm: number,
    throttle: number,
    speedKmh: number,
    hornActive: boolean,
    driftSlip = 0,
    maxRpm = 6500,
  ): void {
    if (!this.initialized || !this.ctx) return;
    const t = this.ctx.currentTime;

    const topRpm = Math.max(3200, Math.min(7800, maxRpm));
    const clampedRpm = Math.max(700, Math.min(topRpm, rpm));
    const rpmNorm = clampedRpm / topRpm;
    const baseFreq = 26 + rpmNorm * (topRpm > 6800 ? 128 : 106);

    if (this.engineOsc1 && this.engineOsc2 && this.engineFilter && this.engineGain) {
      this.engineOsc1.frequency.setTargetAtTime(baseFreq, t, 0.035);
      this.engineOsc2.frequency.setTargetAtTime(baseFreq * (topRpm > 6800 ? 2.5 : 2.005), t, 0.035);
      this.engineFilter.frequency.setTargetAtTime(
        170 + rpmNorm * (topRpm > 6800 ? 680 : 520) + throttle * 310,
        t,
        0.045,
      );
      this.engineGain.gain.setTargetAtTime(0.07 + throttle * 0.095 + rpmNorm * 0.03, t, 0.045);
    }

    if (this.roadGain && this.roadFilter) {
      const speedNorm = Math.min(1, Math.abs(speedKmh) / 150);
      const slipBoost = Math.min(1, Math.max(0, driftSlip));
      this.roadGain.gain.setTargetAtTime(speedNorm * speedNorm * 0.14 + slipBoost * 0.13, t, 0.06);
      this.roadFilter.frequency.setTargetAtTime(240 + speedNorm * 650 + slipBoost * 980, t, 0.06);
    }

    if (this.hornGain) {
      this.hornGain.gain.setTargetAtTime(hornActive ? 0.18 : 0, t, 0.02);
    }
  }

  public playShiftPop(intensity = 0.7): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const level = Math.min(1, Math.max(0.25, intensity));

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(165 * (0.9 + level * 0.25), t);
    osc.frequency.exponentialRampToValueAtTime(48, t + 0.085);
    g.gain.setValueAtTime(0.18 * level, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.095);
  }

  public playBlinkerTick(on: boolean): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(on ? 1250 : 920, t);
    g.gain.setValueAtTime(0.09, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.028);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.03);
  }

  public playAlertChime(isViolation: boolean): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    if (isViolation) {
      osc.frequency.setValueAtTime(480, t);
      osc.frequency.setValueAtTime(340, t + 0.11);
    } else {
      osc.frequency.setValueAtTime(660, t);
      osc.frequency.setValueAtTime(880, t + 0.09);
    }
    g.gain.setValueAtTime(0.11, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.26);
  }

  public playBump(intensity = 0.6): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const level = Math.min(1, Math.max(0.2, intensity));

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(115 * (0.8 + level * 0.4), t);
    osc.frequency.exponentialRampToValueAtTime(28, t + 0.22);
    g.gain.setValueAtTime(0.36 * level, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.25);
  }

  public playCountdownBeep(isGo: boolean): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = isGo ? 'sawtooth' : 'triangle';
    if (isGo) {
      osc.frequency.setValueAtTime(880, t);
      osc.frequency.setValueAtTime(1174.66, t + 0.11);
      g.gain.setValueAtTime(0.22, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.38);
    } else {
      osc.frequency.setValueAtTime(440, t);
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.16);
    }
  }

  public playFinishFanfare(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      const start = t + idx * 0.085;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      g.gain.setValueAtTime(0.14, start);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.28);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(start);
      osc.stop(start + 0.3);
    });
  }

  public dispose(): void {
    try {
      this.engineOsc1?.stop();
      this.engineOsc2?.stop();
      this.hornOsc1?.stop();
      this.hornOsc2?.stop();
      void this.ctx?.close();
    } catch {
      // Ignore cleanup errors
    }
    this.initialized = false;
  }
}
