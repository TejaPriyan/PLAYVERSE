export type SoundCue =
  | 'click'
  | 'countdown'
  | 'matchStart'
  | 'playerJoin'
  | 'playerLeave'
  | 'move'
  | 'capture'
  | 'hit'
  | 'explosion'
  | 'boost'
  | 'victory'
  | 'defeat'
  | 'achievement'
  | 'notification'
  | 'error';

class PlayverseAudioEngine {
  private ctx: AudioContext | null = null;
  private unlocked = false;
  public masterVolume = 0.75;
  public sfxVolume = 0.85;
  public musicVolume = 0.0;
  public muted = false;
  private musicInterval: number | null = null;
  private visualListeners = new Set<(cue: SoundCue) => void>();

  public ensureUnlocked(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    this.unlocked = true;
  }

  public onVisualCue(cb: (cue: SoundCue) => void): () => void {
    this.visualListeners.add(cb);
    return () => this.visualListeners.delete(cb);
  }

  public setPreferences(prefs: {
    master?: number;
    sfx?: number;
    music?: number;
    muted?: boolean;
  }): void {
    if (typeof prefs.master === 'number') this.masterVolume = Math.max(0, Math.min(1, prefs.master));
    if (typeof prefs.sfx === 'number') this.sfxVolume = Math.max(0, Math.min(1, prefs.sfx));
    if (typeof prefs.music === 'number') this.musicVolume = Math.max(0, Math.min(1, prefs.music));
    if (typeof prefs.muted === 'boolean') this.muted = prefs.muted;
    this.syncAmbientMusic();
  }

  private syncAmbientMusic(): void {
    if (typeof window === 'undefined') return;
    if (this.muted || this.musicVolume <= 0.02 || this.masterVolume <= 0.02) {
      if (this.musicInterval !== null) {
        window.clearInterval(this.musicInterval);
        this.musicInterval = null;
      }
      return;
    }
    if (this.musicInterval === null) {
      const notes = [220, 261.63, 329.63, 392.0, 329.63, 293.66];
      let step = 0;
      this.musicInterval = window.setInterval(() => {
        if (this.muted || !this.unlocked || !this.ctx || this.ctx.state !== 'running') return;
        const freq = notes[step % notes.length];
        step += 1;
        this.tone(freq, 0.55, 'sine', this.masterVolume * this.musicVolume * 0.14);
      }, 900);
    }
  }

  public play(cue: SoundCue): void {
    for (const cb of this.visualListeners) cb(cue);
    if (this.muted || typeof window === 'undefined') return;
    this.ensureUnlocked();
    if (!this.ctx || this.ctx.state !== 'running') return;

    const gain = this.masterVolume * this.sfxVolume;
    if (gain <= 0.01) return;

    switch (cue) {
      case 'click':
        this.tone(660, 0.045, 'triangle', gain * 0.18);
        break;
      case 'countdown':
        this.tone(523.25, 0.11, 'sine', gain * 0.28);
        break;
      case 'matchStart':
        this.tone(523.25, 0.1, 'triangle', gain * 0.3);
        setTimeout(() => this.tone(659.25, 0.1, 'triangle', gain * 0.3), 90);
        setTimeout(() => this.tone(783.99, 0.22, 'triangle', gain * 0.35), 180);
        break;
      case 'playerJoin':
        this.tone(440, 0.08, 'sine', gain * 0.22);
        setTimeout(() => this.tone(587.33, 0.12, 'sine', gain * 0.24), 70);
        break;
      case 'playerLeave':
        this.tone(440, 0.08, 'sine', gain * 0.2);
        setTimeout(() => this.tone(329.63, 0.12, 'sine', gain * 0.2), 75);
        break;
      case 'move':
        this.tone(540, 0.06, 'sine', gain * 0.22);
        break;
      case 'capture':
        this.tone(330, 0.07, 'sawtooth', gain * 0.24);
        setTimeout(() => this.tone(660, 0.14, 'triangle', gain * 0.28), 60);
        break;
      case 'hit':
        this.tone(190, 0.07, 'square', gain * 0.2);
        break;
      case 'explosion':
        this.tone(110, 0.26, 'sawtooth', gain * 0.32);
        break;
      case 'boost':
        this.tone(480, 0.08, 'sawtooth', gain * 0.2);
        setTimeout(() => this.tone(760, 0.16, 'sawtooth', gain * 0.24), 60);
        break;
      case 'victory':
        [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
          setTimeout(() => this.tone(f, 0.18, 'triangle', gain * 0.32), idx * 105);
        });
        break;
      case 'defeat':
        [392.0, 349.23, 293.66].forEach((f, idx) => {
          setTimeout(() => this.tone(f, 0.2, 'sine', gain * 0.26), idx * 130);
        });
        break;
      case 'achievement':
        [587.33, 783.99, 1174.66].forEach((f, idx) => {
          setTimeout(() => this.tone(f, 0.16, 'sine', gain * 0.3), idx * 95);
        });
        break;
      case 'notification':
        this.tone(740, 0.09, 'sine', gain * 0.24);
        setTimeout(() => this.tone(880, 0.12, 'sine', gain * 0.24), 85);
        break;
      case 'error':
        this.tone(210, 0.16, 'sawtooth', gain * 0.22);
        break;
    }
  }

  private tone(freq: number, durationSec: number, type: OscillatorType, volume: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gainNode = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gainNode.gain.setValueAtTime(Math.max(0.0001, volume), now);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
    osc.connect(gainNode);
    gainNode.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.01);
  }
}

export const soundEngine = new PlayverseAudioEngine();
