/**
 * Zero-asset Web Audio API synthesizer for CouchCord console navigation SFX.
 */
class ConsoleAudio {
  private ctx: AudioContext | null = null;
  public enabled = true;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctor) {
        this.ctx = new Ctor();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    type: OscillatorType = 'sine',
    duration = 0.08,
    vol = 0.05,
    delay = 0
  ): void {
    if (!this.enabled) return;
    try {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(vol, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    } catch {
      // Audio playback blocked before user gesture
    }
  }

  nav(): void {
    this.playTone(440, 'sine', 0.045, 0.028);
  }

  tab(): void {
    this.playTone(520, 'triangle', 0.06, 0.04);
    this.playTone(660, 'triangle', 0.06, 0.032, 0.03);
  }

  select(): void {
    this.playTone(587.33, 'sine', 0.07, 0.045);
    this.playTone(880, 'sine', 0.09, 0.045, 0.04);
  }

  joinVoice(): void {
    this.playTone(440, 'sine', 0.11, 0.06, 0);
    this.playTone(554.37, 'sine', 0.11, 0.06, 0.07);
    this.playTone(659.25, 'sine', 0.16, 0.07, 0.14);
  }

  leaveVoice(): void {
    this.playTone(587.33, 'sine', 0.1, 0.055, 0);
    this.playTone(440, 'sine', 0.14, 0.055, 0.08);
  }

  mute(isMuted: boolean): void {
    if (isMuted) {
      this.playTone(480, 'triangle', 0.07, 0.045, 0);
      this.playTone(360, 'triangle', 0.09, 0.045, 0.05);
    } else {
      this.playTone(360, 'triangle', 0.07, 0.045, 0);
      this.playTone(520, 'triangle', 0.09, 0.045, 0.05);
    }
  }

  incomingCall(): void {
    this.playTone(587.33, 'sine', 0.1, 0.05, 0);
    this.playTone(783.99, 'sine', 0.12, 0.05, 0.09);
  }
}

export const sfx = new ConsoleAudio();
