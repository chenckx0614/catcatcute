import type { AmbientSoundId, AudioSettings } from '../types';

type CatVoiceClip = 'meow_cute' | 'meow_soft' | 'meow_playful' | 'purr_loop' | 'purr_pet';

const BASE_URL = import.meta.env.BASE_URL;

const CLIP_URLS: Record<CatVoiceClip, string> = {
  meow_cute: `${BASE_URL}sounds/meow_cute.mp3`,
  meow_soft: `${BASE_URL}sounds/meow_soft.ogg`,
  meow_playful: `${BASE_URL}sounds/meow_playful.mp3`,
  purr_loop: `${BASE_URL}sounds/purr_loop.mp3`,
  purr_pet: `${BASE_URL}sounds/purr_pet.mp3`,
};

/**
 * Hybrid Real-Recording + Web Audio API Sound Engine.
 * - Uses genuine recorded cat meows and warm purring loops from /public/sounds/
 *   with subtle natural pitch variation (+/- 6%) so every interaction feels alive.
 * - Pairs real feline purring with laptop-speaker-friendly warm EQ + ambient rain/fireplace.
 * - Gracefully falls back to synthesized tones if any clip hasn't finished decoding yet.
 */
class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;

  // Decoded real cat audio buffers
  private buffers = new Map<CatVoiceClip, AudioBuffer>();
  private loadingStarted = false;

  // Continuous ambient channels
  private purrAmbientGain: GainNode | null = null;
  private purrPetGain: GainNode | null = null;
  private purrSourceStarted = false;
  private purrPetSourceStarted = false;
  private rainGain: GainNode | null = null;
  private fireplaceGain: GainNode | null = null;

  private crackleTimer: number | null = null;
  private raindropTimer: number | null = null;
  private lastMeowAt = 0;
  private initialized = false;

  private settings: AudioSettings = {
    muted: false,
    masterVolume: 0.78,
    ambient: { purr: false, rain: false, fireplace: false },
    ambientVolumes: { purr: 0.82, rain: 0.55, fireplace: 0.5 },
    sfxEnabled: true,
  };
  private pettingPurrActive = false;

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.setupGraph();
      void this.preloadRealCatClips();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  private async preloadRealCatClips(): Promise<void> {
    if (this.loadingStarted || !this.ctx) return;
    this.loadingStarted = true;
    const ctx = this.ctx;

    await Promise.all(
      (Object.keys(CLIP_URLS) as CatVoiceClip[]).map(async (key) => {
        try {
          const res = await fetch(CLIP_URLS[key]);
          if (!res.ok) return;
          const arr = await res.arrayBuffer();
          const decoded = await ctx.decodeAudioData(arr);
          this.buffers.set(key, decoded);
          if (key === 'purr_loop') this.startRealPurrLoop();
          if (key === 'purr_pet') this.startRealPetPurrLoop();
        } catch {
          // Silently fall back to procedural layer if decoding fails
        }
      })
    );
  }

  private startRealPurrLoop(): void {
    if (this.purrSourceStarted || !this.ctx || !this.purrAmbientGain) return;
    const buf = this.buffers.get('purr_loop');
    if (!buf) return;
    this.purrSourceStarted = true;

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    // Trim tiny edge silence for seamless organic purr loop
    src.loopStart = 0.25;
    src.loopEnd = Math.max(1.5, buf.duration - 0.25);

    // Gentle warmth boost around 140-360Hz so laptop speakers reproduce real purr richly
    const warmth = this.ctx.createBiquadFilter();
    warmth.type = 'peaking';
    warmth.frequency.value = 220;
    warmth.Q.value = 0.9;
    warmth.gain.value = 4.5;

    const softLp = this.ctx.createBiquadFilter();
    softLp.type = 'lowpass';
    softLp.frequency.value = 1800;

    src.connect(warmth);
    warmth.connect(softLp);
    softLp.connect(this.purrAmbientGain);
    src.start();
  }

  private startRealPetPurrLoop(): void {
    if (this.purrPetSourceStarted || !this.ctx || !this.purrPetGain) return;
    const buf = this.buffers.get('purr_pet') ?? this.buffers.get('purr_loop');
    if (!buf) return;
    this.purrPetSourceStarted = true;

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.loopStart = 0.15;
    src.loopEnd = Math.max(1.0, buf.duration - 0.15);

    const warmth = this.ctx.createBiquadFilter();
    warmth.type = 'peaking';
    warmth.frequency.value = 260;
    warmth.Q.value = 0.85;
    warmth.gain.value = 5.0;

    src.connect(warmth);
    warmth.connect(this.purrPetGain);
    src.start();
  }

  private createNoiseBuffer(type: 'pink' | 'brown', seconds = 4): AudioBuffer {
    const ctx = this.ctx!;
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);

    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      if (type === 'pink') {
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
        for (let i = 0; i < length; i++) {
          const white = Math.random() * 2 - 1;
          b0 = 0.99886 * b0 + white * 0.0555179;
          b1 = 0.99332 * b1 + white * 0.0750759;
          b2 = 0.96900 * b2 + white * 0.1538520;
          b3 = 0.86650 * b3 + white * 0.3104856;
          b4 = 0.55000 * b4 + white * 0.5329522;
          b5 = -0.7616 * b5 - white * 0.0168980;
          data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.055;
          b6 = white * 0.115926;
        }
      } else {
        let lastOut = 0;
        for (let i = 0; i < length; i++) {
          const white = Math.random() * 2 - 1;
          lastOut = (lastOut + 0.02 * white) / 1.02;
          data[i] = lastOut * 2.4;
        }
      }
    }
    return buffer;
  }

  private setupGraph(): void {
    if (!this.ctx || this.initialized) return;
    const ctx = this.ctx;

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.settings.muted ? 0 : this.settings.masterVolume;
    this.masterGain.connect(ctx.destination);

    const pinkBuffer = this.createNoiseBuffer('pink', 5);
    const brownBuffer = this.createNoiseBuffer('brown', 5);

    // 1) Real Cat Purring Channels (ambient loop + interactive petting purr boost)
    this.purrAmbientGain = ctx.createGain();
    this.purrAmbientGain.gain.value = 0;
    this.purrAmbientGain.connect(this.masterGain);

    this.purrPetGain = ctx.createGain();
    this.purrPetGain.gain.value = 0;
    this.purrPetGain.connect(this.masterGain);

    // 2) Gentle Rain (layered pink noise + organic droplets)
    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0;
    this.rainGain.connect(this.masterGain);

    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = pinkBuffer;
    rainSrc.loop = true;

    const rainLp = ctx.createBiquadFilter();
    rainLp.type = 'lowpass';
    rainLp.frequency.value = 2200;

    const rainHp = ctx.createBiquadFilter();
    rainHp.type = 'highpass';
    rainHp.frequency.value = 320;

    rainSrc.connect(rainHp);
    rainHp.connect(rainLp);
    rainLp.connect(this.rainGain);
    rainSrc.start();

    // 3) Warm Fireplace / Cozy Brown Noise
    this.fireplaceGain = ctx.createGain();
    this.fireplaceGain.gain.value = 0;
    this.fireplaceGain.connect(this.masterGain);

    const fireSrc = ctx.createBufferSource();
    fireSrc.buffer = brownBuffer;
    fireSrc.loop = true;

    const fireLp = ctx.createBiquadFilter();
    fireLp.type = 'lowpass';
    fireLp.frequency.value = 460;

    fireSrc.connect(fireLp);
    fireLp.connect(this.fireplaceGain);
    fireSrc.start();

    this.raindropTimer = window.setInterval(() => {
      if (!this.ctx || !this.rainGain || this.ctx.state !== 'running') return;
      if (!this.settings.ambient.rain || this.settings.muted) return;
      if (Math.random() > 0.45) return;
      this.spawnSoftDrop();
    }, 260);

    this.crackleTimer = window.setInterval(() => {
      if (!this.ctx || !this.fireplaceGain || this.ctx.state !== 'running') return;
      if (!this.settings.ambient.fireplace || this.settings.muted) return;
      if (Math.random() > 0.32) return;
      this.spawnSoftCrackle();
    }, 340);

    this.initialized = true;
    this.applySettings(this.settings);
  }

  private spawnSoftDrop(): void {
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    const freq = 900 + Math.random() * 1400;
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.35, now + 0.035);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.015 * Math.random(), now + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
    osc.connect(g);
    g.connect(this.rainGain!);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  private spawnSoftCrackle(): void {
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const buf = ctx.createBuffer(1, 320, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / 60);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1800 + Math.random() * 1800;
    bp.Q.value = 2.0;
    const g = ctx.createGain();
    g.gain.value = 0.06 + Math.random() * 0.08;
    src.connect(bp);
    bp.connect(g);
    g.connect(this.fireplaceGain!);
    src.start(now);
  }

  public applySettings(next: AudioSettings): void {
    this.settings = next;
    const anyAmbient = next.ambient.purr || next.ambient.rain || next.ambient.fireplace;
    if (anyAmbient && !next.muted) {
      this.unlock();
    }
    if (!this.ctx || !this.initialized) return;

    const now = this.ctx.currentTime;
    this.masterGain!.gain.setTargetAtTime(
      next.muted ? 0 : next.masterVolume,
      now,
      0.08
    );

    const targets: Record<AmbientSoundId, GainNode | null> = {
      purr: this.purrAmbientGain,
      rain: this.rainGain,
      fireplace: this.fireplaceGain,
    };

    const baseScale: Record<AmbientSoundId, number> = {
      purr: 0.95,
      rain: 0.42,
      fireplace: 0.55,
    };

    (Object.keys(targets) as AmbientSoundId[]).forEach((id) => {
      const node = targets[id];
      if (!node) return;
      const val = next.ambient[id] ? next.ambientVolumes[id] * baseScale[id] : 0;
      node.gain.setTargetAtTime(val, now, 0.22);
    });

    this.updatePurrBoost();
  }

  public setPettingPurr(active: boolean): void {
    this.pettingPurrActive = active;
    if (active && !this.settings.muted && this.settings.sfxEnabled) {
      this.unlock();
    }
    this.updatePurrBoost();
  }

  private updatePurrBoost(): void {
    if (!this.ctx || !this.purrPetGain) return;
    const now = this.ctx.currentTime;
    const shouldBoost =
      this.pettingPurrActive && !this.settings.muted && this.settings.sfxEnabled;
    this.purrPetGain.gain.setTargetAtTime(shouldBoost ? 0.92 : 0, now, 0.16);
  }

  private playBufferClip(clip: CatVoiceClip, rate: number, gainLevel: number): boolean {
    if (!this.ctx || !this.masterGain) return false;
    const buf = this.buffers.get(clip);
    if (!buf) return false;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;

    // Subtle high-shelf smoothing so recordings feel warm & intimate
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 5400;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(gainLevel, now + 0.02);
    const dur = buf.duration / Math.max(rate, 0.5);
    g.gain.setValueAtTime(gainLevel, now + Math.max(0.04, dur - 0.08));
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur + 0.02);

    src.connect(tone);
    tone.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    return true;
  }

  /**
   * Plays an expressive, natural real cat vocalization with subtle organic pitch randomization.
   */
  public playMeow(variant: 'happy' | 'chirp' | 'grumpy' | 'treat' = 'happy'): void {
    if (this.settings.muted || !this.settings.sfxEnabled) return;
    const nowMs = performance.now();
    // Prevent overlapping rapid-fire vocalizations
    if (nowMs - this.lastMeowAt < 320) return;
    this.lastMeowAt = nowMs;

    this.unlock();
    if (!this.ctx || !this.masterGain) return;

    const jitter = 0.95 + Math.random() * 0.11;
    let played = false;

    if (variant === 'happy') {
      const pick: CatVoiceClip = Math.random() > 0.4 ? 'meow_cute' : 'meow_soft';
      played = this.playBufferClip(pick, jitter * (pick === 'meow_cute' ? 1.02 : 1.05), 0.72);
    } else if (variant === 'chirp') {
      played = this.playBufferClip('meow_soft', 1.12 * jitter, 0.62);
    } else if (variant === 'treat') {
      played = this.playBufferClip('meow_cute', 1.06 * jitter, 0.76);
    } else {
      // Feisty protest meow when belly is touched
      played = this.playBufferClip('meow_playful', 0.96 * jitter, 0.72);
    }

    // Immediate fallback if buffers are still decoding on the very first click
    if (!played) {
      this.playSynthMeowFallback(variant === 'grumpy' ? 'grumpy' : 'happy');
    }
  }

  private playSynthMeowFallback(variant: 'happy' | 'grumpy'): void {
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filt = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = variant === 'grumpy' ? 'sawtooth' : 'triangle';
    filt.type = 'bandpass';
    filt.Q.value = 3.0;
    osc.frequency.setValueAtTime(variant === 'grumpy' ? 420 : 540, now);
    osc.frequency.exponentialRampToValueAtTime(variant === 'grumpy' ? 280 : 780, now + 0.14);
    osc.frequency.exponentialRampToValueAtTime(variant === 'grumpy' ? 240 : 560, now + 0.32);
    filt.frequency.setValueAtTime(1250, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);
    osc.connect(filt);
    filt.connect(gain);
    gain.connect(this.masterGain!);
    osc.start(now);
    osc.stop(now + 0.36);
  }

  public playMunch(): void {
    if (this.settings.muted || !this.settings.sfxEnabled) return;
    this.unlock();
    if (!this.ctx || !this.masterGain) return;

    const ctx = this.ctx;
    [0, 0.28, 0.56, 0.88].forEach((delay) => {
      const now = ctx.currentTime + delay;
      const buf = ctx.createBuffer(1, 2200, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) {
        d[i] = (Math.random() * 2 - 1) * Math.exp(-i / 480);
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1250 + Math.random() * 650;
      bp.Q.value = 1.5;
      const g = ctx.createGain();
      g.gain.value = 0.22;
      src.connect(bp);
      bp.connect(g);
      g.connect(this.masterGain!);
      src.start(now);
    });
  }

  public playChime(): void {
    if (this.settings.muted) return;
    this.unlock();
    if (!this.ctx || !this.masterGain) return;
    const ctx = this.ctx;
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, idx) => {
      const now = ctx.currentTime + idx * 0.14;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.14, now + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 1.1);
      osc.connect(g);
      g.connect(this.masterGain!);
      osc.start(now);
      osc.stop(now + 1.15);
    });
  }

  public playGlassTap(): void {
    if (this.settings.muted || !this.settings.sfxEnabled) return;
    this.unlock();
    if (!this.ctx || !this.masterGain) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(980, now);
    osc.frequency.exponentialRampToValueAtTime(620, now + 0.032);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.035, now + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.038);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.045);
  }

  public dispose(): void {
    if (this.crackleTimer) clearInterval(this.crackleTimer);
    if (this.raindropTimer) clearInterval(this.raindropTimer);
    void this.ctx?.close();
    this.ctx = null;
    this.initialized = false;
  }
}

export const soundEngine = new SoundEngine();
