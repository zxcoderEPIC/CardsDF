class TacticalAudio {
  private ctx: AudioContext | null = null;
  private muted = false;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  private getContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType = 'square',
    gainLevel = 0.05,
    delay = 0
  ): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const startTime = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(gainLevel, startTime + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  public playClick(): void {
    this.tone(520, 0.045, 'square', 0.035);
  }

  public playSupply(): void {
    this.tone(440, 0.07, 'triangle', 0.05, 0);
    this.tone(660, 0.09, 'triangle', 0.05, 0.06);
  }

  public playPullStart(): void {
    this.tone(240, 0.08, 'sawtooth', 0.04, 0);
    this.tone(320, 0.08, 'sawtooth', 0.04, 0.07);
    this.tone(440, 0.12, 'triangle', 0.05, 0.14);
  }

  public playCardReveal(stars: number): void {
    const base = 360 + stars * 70;
    this.tone(base, 0.09, 'triangle', 0.055, 0);
    if (stars >= 3) {
      this.tone(base * 1.25, 0.12, 'triangle', 0.06, 0.07);
      this.tone(base * 1.5, 0.18, 'sine', 0.06, 0.14);
    }
  }

  public playVictory(): void {
    this.tone(392, 0.09, 'triangle', 0.05, 0);
    this.tone(523.25, 0.09, 'triangle', 0.05, 0.08);
    this.tone(659.25, 0.16, 'triangle', 0.06, 0.16);
  }

  public playDefeat(): void {
    this.tone(300, 0.11, 'sawtooth', 0.04, 0);
    this.tone(220, 0.18, 'sawtooth', 0.04, 0.1);
  }

  public playCardDeal(): void {
    this.tone(520, 0.04, 'triangle', 0.04, 0);
    this.tone(360, 0.045, 'triangle', 0.03, 0.025);
  }
}

export const tacticalAudio = new TacticalAudio();
