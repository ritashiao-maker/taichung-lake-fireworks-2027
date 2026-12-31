export type MusicTrackId = 'festive' | 'lakeside' | 'overture' | 'auld' | 'custom';

export interface MusicTrackOption {
  id: MusicTrackId;
  label: string;
  subtitle: string;
}

export const MUSIC_TRACKS: MusicTrackOption[] = [
  { id: 'festive', label: '歡樂跨年', subtitle: '輕快節拍與明亮鐘鈴' },
  { id: 'lakeside', label: '湖畔派對', subtitle: '熱鬧電音倒數律動' },
  { id: 'overture', label: '璀璨序曲', subtitle: '溫暖弦樂與星辰鐘琴' },
  { id: 'auld', label: '友誼地久天長', subtitle: '經典跨年旋律演奏' },
  { id: 'custom', label: '自訂音樂', subtitle: '播放你匯入的音訊檔' },
];

type BeatListener = (intensity: number, step: number) => void;

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * High-craft Web Audio synthesizer providing:
 * 1) Immersive stereo-panned firework SFX with procedural Taichung Lake reverb
 * 2) Three original festive New Year's Eve music arrangements (zero external URL failures)
 * 3) Optional local MP3/WAV/M4A file playback
 */
export class FireworkAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbSend: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private sfxEnabled = true;
  private musicEnabled = false;
  private sfxVolume = 0.85;
  private musicVolume = 0.6;
  private currentTrack: MusicTrackId = 'festive';

  private schedulerTimer: number | null = null;
  private seqStep = 0;
  private beatListener: BeatListener | null = null;

  private customAudioEl: HTMLAudioElement | null = null;
  private customObjectUrl: string | null = null;
  private customFileName = '';

  public onBeat(listener: BeatListener | null): void {
    this.beatListener = listener;
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      this.ctx = new AudioCtx();

      // Master limiter / compressor keeps massive multi-shell finales clean & punchy
      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.value = -10;
      compressor.knee.value = 18;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.18;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.92;

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxEnabled ? this.sfxVolume : 0;

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.musicEnabled ? this.musicVolume : 0;

      // Lush open-lake impulse response reverb
      this.reverbNode = this.ctx.createConvolver();
      this.reverbNode.buffer = this.createLakeReverb(2.6, 2.5);
      this.reverbSend = this.ctx.createGain();
      this.reverbSend.gain.value = 0.42;

      this.sfxGain.connect(compressor);
      this.sfxGain.connect(this.reverbSend);
      this.musicGain.connect(compressor);
      this.musicGain.connect(this.reverbSend);
      this.reverbSend.connect(this.reverbNode);
      this.reverbNode.connect(compressor);

      compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this.noiseBuffer = this.createWhiteNoiseBuffer(3.0);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    if (this.musicEnabled && this.currentTrack !== 'custom' && this.schedulerTimer === null) {
      this.startSequencer();
    }
    if (this.musicEnabled && this.currentTrack === 'custom' && this.customAudioEl) {
      void this.customAudioEl.play().catch(() => {});
    }
  }

  private createWhiteNoiseBuffer(seconds: number): AudioBuffer {
    const ctx = this.ctx!;
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
    }
    return buffer;
  }

  private createLakeReverb(duration: number, decay: number): AudioBuffer {
    const ctx = this.ctx!;
    const length = Math.floor(ctx.sampleRate * duration);
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      let prev = 0;
      for (let i = 0; i < length; i++) {
        const t = i / length;
        // Soft low-passed tail mimics warm acoustic reflections across water & park trees
        const white = Math.random() * 2 - 1;
        prev = prev * 0.62 + white * 0.38;
        data[i] = prev * Math.pow(1 - t, decay);
      }
    }
    return impulse;
  }

  private makePanner(xNorm: number): StereoPannerNode | AudioNode {
    if (!this.ctx || !this.sfxGain) return this.sfxGain!;
    if (typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = Math.max(-0.85, Math.min(0.85, (xNorm - 0.5) * 1.55));
      panner.connect(this.sfxGain);
      return panner;
    }
    return this.sfxGain;
  }

  public setSfxEnabled(enabled: boolean): void {
    this.sfxEnabled = enabled;
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(enabled ? this.sfxVolume : 0, this.ctx.currentTime, 0.04);
    }
  }

  public setSfxVolume(vol: number): void {
    this.sfxVolume = Math.max(0, Math.min(1, vol));
    if (this.sfxGain && this.ctx && this.sfxEnabled) {
      this.sfxGain.gain.setTargetAtTime(this.sfxVolume, this.ctx.currentTime, 0.04);
    }
  }

  public setMusicVolume(vol: number): void {
    this.musicVolume = Math.max(0, Math.min(1, vol));
    if (this.musicGain && this.ctx && this.musicEnabled) {
      this.musicGain.gain.setTargetAtTime(this.musicVolume, this.ctx.currentTime, 0.06);
    }
    if (this.customAudioEl) {
      this.customAudioEl.volume = this.musicVolume;
    }
  }

  public setMusicEnabled(enabled: boolean): void {
    this.musicEnabled = enabled;
    if (enabled) {
      this.unlock();
      if (this.musicGain && this.ctx) {
        this.musicGain.gain.setTargetAtTime(this.musicVolume, this.ctx.currentTime, 0.12);
      }
      if (this.currentTrack === 'custom') {
        this.stopSequencer();
        if (this.customAudioEl) {
          this.customAudioEl.volume = this.musicVolume;
          void this.customAudioEl.play().catch(() => {});
        }
      } else {
        if (this.customAudioEl) this.customAudioEl.pause();
        this.startSequencer();
      }
    } else {
      if (this.musicGain && this.ctx) {
        this.musicGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.18);
      }
      this.stopSequencer();
      if (this.customAudioEl) this.customAudioEl.pause();
    }
  }

  public setTrack(track: MusicTrackId): void {
    this.currentTrack = track;
    this.seqStep = 0;
    if (!this.musicEnabled) return;

    if (track === 'custom') {
      this.stopSequencer();
      if (this.customAudioEl) {
        this.customAudioEl.volume = this.musicVolume;
        void this.customAudioEl.play().catch(() => {});
      }
    } else {
      if (this.customAudioEl) this.customAudioEl.pause();
      this.stopSequencer();
      this.startSequencer();
    }
  }

  public loadCustomAudioFile(file: File): string {
    if (this.customObjectUrl) {
      URL.revokeObjectURL(this.customObjectUrl);
    }
    this.customObjectUrl = URL.createObjectURL(file);
    this.customFileName = file.name.replace(/\.[^/.]+$/, '');

    if (!this.customAudioEl) {
      this.customAudioEl = new Audio();
      this.customAudioEl.loop = true;
    }
    this.customAudioEl.src = this.customObjectUrl;
    this.customAudioEl.volume = this.musicVolume;

    this.currentTrack = 'custom';
    this.musicEnabled = true;
    this.stopSequencer();
    void this.customAudioEl.play().catch(() => {});
    return this.customFileName;
  }

  public getCustomFileName(): string {
    return this.customFileName;
  }

  // -------------------- FIREWORK SFX SYNTHESIS --------------------

  /** Rising mortar launch thump + rushing air whistle */
  public playLaunch(xNorm: number, intensity = 0.7): void {
    if (!this.sfxEnabled || !this.ctx || !this.noiseBuffer || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const dest = this.makePanner(xNorm);

    // 1) Low mortar tube "thoomp"
    const thump = this.ctx.createOscillator();
    const thumpGain = this.ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(118 + Math.random() * 26, now);
    thump.frequency.exponentialRampToValueAtTime(38, now + 0.16);
    thumpGain.gain.setValueAtTime(0.001, now);
    thumpGain.gain.linearRampToValueAtTime(0.2 * intensity, now + 0.012);
    thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    thump.connect(thumpGain);
    thumpGain.connect(dest);
    thump.start(now);
    thump.stop(now + 0.24);

    // 2) Rising air/spark trail whoosh
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(420, now);
    filter.frequency.exponentialRampToValueAtTime(2200 + Math.random() * 900, now + 0.65);
    filter.Q.value = 3.2;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.08 * intensity, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.72);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start(now);
    src.stop(now + 0.78);
  }

  /** Realistic layered shell explosion (sub punch + body roar + crisp crack + lake echo) */
  public playBurst(xNorm: number, size = 1.0, style: 'standard' | 'willow' | 'crackle' = 'standard'): void {
    if (!this.sfxEnabled || !this.ctx || !this.noiseBuffer || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const dest = this.makePanner(xNorm);
    const volScale = Math.min(1.35, 0.52 + size * 0.5);

    // 1) Deep chest-felt aerial shockwave
    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(102 + Math.random() * 22, now);
    sub.frequency.exponentialRampToValueAtTime(28, now + 0.42);
    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.46 * volScale, now + 0.01);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.55 + size * 0.25);
    sub.connect(subGain);
    subGain.connect(dest);
    sub.start(now);
    sub.stop(now + 0.85);

    // 2) Full-body low-pass explosion roar
    const boomSrc = this.ctx.createBufferSource();
    boomSrc.buffer = this.noiseBuffer;
    const boomFilter = this.ctx.createBiquadFilter();
    boomFilter.type = 'lowpass';
    boomFilter.frequency.setValueAtTime(1600 + Math.random() * 700, now);
    boomFilter.frequency.exponentialRampToValueAtTime(160, now + 1.1 + size * 0.4);
    const boomGain = this.ctx.createGain();
    boomGain.gain.setValueAtTime(0.001, now);
    boomGain.gain.linearRampToValueAtTime(0.5 * volScale, now + 0.008);
    boomGain.gain.exponentialRampToValueAtTime(0.001, now + (style === 'willow' ? 1.7 : 1.15) + size * 0.35);
    boomSrc.connect(boomFilter);
    boomFilter.connect(boomGain);
    boomGain.connect(dest);
    boomSrc.start(now, Math.random() * 0.5, 2.2);

    // 3) Crisp pyrotechnic transient snap
    const snapSrc = this.ctx.createBufferSource();
    snapSrc.buffer = this.noiseBuffer;
    const snapFilter = this.ctx.createBiquadFilter();
    snapFilter.type = 'highpass';
    snapFilter.frequency.setValueAtTime(1900, now);
    const snapGain = this.ctx.createGain();
    snapGain.gain.setValueAtTime(0.28 * volScale, now);
    snapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    snapSrc.connect(snapFilter);
    snapFilter.connect(snapGain);
    snapGain.connect(dest);
    snapSrc.start(now, Math.random(), 0.18);

    // 4) Soft delayed lake/city distant rumble echo
    const echoSrc = this.ctx.createBufferSource();
    echoSrc.buffer = this.noiseBuffer;
    const echoFilter = this.ctx.createBiquadFilter();
    echoFilter.type = 'lowpass';
    echoFilter.frequency.setValueAtTime(360, now + 0.24);
    const echoGain = this.ctx.createGain();
    echoGain.gain.setValueAtTime(0.001, now + 0.18);
    echoGain.gain.linearRampToValueAtTime(0.14 * volScale, now + 0.34);
    echoGain.gain.exponentialRampToValueAtTime(0.001, now + 1.9);
    echoSrc.connect(echoFilter);
    echoFilter.connect(echoGain);
    echoGain.connect(dest);
    echoSrc.start(now + 0.16, Math.random(), 1.9);

    if (style === 'crackle') {
      this.playCrackle(xNorm, 14, 0.32);
    } else if (style === 'willow') {
      this.playCrackle(xNorm, 9, 0.6);
    }
  }

  /** Authentic popping chrysanthemum / crackling rain stars */
  public playCrackle(xNorm: number, count = 12, startDelay = 0.22): void {
    if (!this.sfxEnabled || !this.ctx || !this.noiseBuffer || this.ctx.state !== 'running') return;
    const base = this.ctx.currentTime + startDelay;

    for (let i = 0; i < count; i++) {
      const t = base + Math.random() * 0.95;
      const panOffset = Math.max(0.08, Math.min(0.92, xNorm + (Math.random() - 0.5) * 0.32));
      const dest = this.makePanner(panOffset);

      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 2600 + Math.random() * 3400;
      bp.Q.value = 2.6;

      const g = this.ctx.createGain();
      const peak = 0.08 + Math.random() * 0.1;
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(peak, t + 0.003);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.035 + Math.random() * 0.03);

      src.connect(bp);
      bp.connect(g);
      g.connect(dest);
      src.start(t, Math.random() * 1.5, 0.08);
    }
  }

  /** Grand ceremonial bloom + crystalline shimmer for Chinese text fireworks */
  public playTextBloom(xNorm = 0.5): void {
    if (!this.sfxEnabled || !this.ctx || !this.noiseBuffer || this.ctx.state !== 'running') return;
    this.playBurst(xNorm, 1.32, 'willow');
    this.playCrackle(xNorm, 16, 0.48);

    // Subtle glittering high bell/chime halo matching the shining characters
    const now = this.ctx.currentTime;
    const dest = this.makePanner(xNorm);
    const sparkleNotes = [74, 78, 81, 86, 90]; // D major 9 airy shimmer
    sparkleNotes.forEach((midi, idx) => {
      const t = now + 0.08 + idx * 0.09 + Math.random() * 0.06;
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.value = midiToFreq(midi);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.038, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 1.65);
      osc.connect(g);
      g.connect(dest);
      osc.start(t);
      osc.stop(t + 1.75);
    });
  }

  // -------------------- FESTIVE BACKGROUND MUSIC ENGINE --------------------

  private startSequencer(): void {
    if (this.schedulerTimer !== null) return;
    const stepMs =
      this.currentTrack === 'festive'
        ? 235
        : this.currentTrack === 'lakeside'
        ? 220
        : this.currentTrack === 'auld'
        ? 360
        : 295;

    this.playCurrentStep();
    this.schedulerTimer = window.setInterval(() => {
      if (!this.musicEnabled || this.currentTrack === 'custom') {
        this.stopSequencer();
        return;
      }
      if (!this.ctx || this.ctx.state !== 'running') return;
      this.playCurrentStep();
    }, stepMs);
  }

  private stopSequencer(): void {
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
  }

  private playPadChord(midis: number[], durSec: number, gainVal = 0.06): void {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(680, now);
    filter.frequency.linearRampToValueAtTime(1450, now + durSec * 0.45);
    filter.frequency.linearRampToValueAtTime(620, now + durSec);

    const chordGain = this.ctx.createGain();
    chordGain.gain.setValueAtTime(0.001, now);
    chordGain.gain.linearRampToValueAtTime(gainVal, now + Math.min(0.65, durSec * 0.25));
    chordGain.gain.setTargetAtTime(0.0008, now + durSec * 0.72, 0.35);

    filter.connect(chordGain);
    chordGain.connect(this.musicGain);

    for (const midi of midis) {
      const f = midiToFreq(midi);
      for (const detune of [-5, 5]) {
        const osc = this.ctx.createOscillator();
        osc.type = detune < 0 ? 'sawtooth' : 'triangle';
        osc.frequency.value = f;
        osc.detune.value = detune;
        osc.connect(filter);
        osc.start(now);
        osc.stop(now + durSec + 0.9);
      }
    }
  }

  private playChime(midi: number, gainVal = 0.075, decay = 1.45): void {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;
    const freq = midiToFreq(midi);

    const osc1 = this.ctx.createOscillator();
    osc1.type = 'sine';
    osc1.frequency.value = freq;

    const osc2 = this.ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.value = freq * 2;

    const g1 = this.ctx.createGain();
    g1.gain.setValueAtTime(0.001, now);
    g1.gain.linearRampToValueAtTime(gainVal, now + 0.014);
    g1.gain.exponentialRampToValueAtTime(0.0008, now + decay);

    const g2 = this.ctx.createGain();
    g2.gain.setValueAtTime(0.001, now);
    g2.gain.linearRampToValueAtTime(gainVal * 0.22, now + 0.008);
    g2.gain.exponentialRampToValueAtTime(0.0008, now + decay * 0.45);

    osc1.connect(g1);
    osc2.connect(g2);
    g1.connect(this.musicGain);
    g2.connect(this.musicGain);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + decay + 0.15);
    osc2.stop(now + decay + 0.15);
  }

  private playSoftBass(midi: number, durSec: number, gainVal = 0.14): void {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = midiToFreq(midi);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(gainVal, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, now + durSec);
    osc.connect(g);
    g.connect(this.musicGain);
    osc.start(now);
    osc.stop(now + durSec + 0.1);
  }

  private playSoftKick(gainVal = 0.2): void {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(132, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.13);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainVal, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.21);
    osc.connect(g);
    g.connect(this.musicGain);
    osc.start(now);
    osc.stop(now + 0.23);
  }

  private playClap(gainVal = 0.11): void {
    if (!this.ctx || !this.musicGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    // Double micro-burst simulates crisp festive handclap
    for (const offset of [0, 0.011]) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1850 + Math.random() * 400;
      bp.Q.value = 1.4;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now + offset);
      g.gain.linearRampToValueAtTime(gainVal, now + offset + 0.004);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.11);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.musicGain);
      src.start(now + offset, Math.random(), 0.14);
    }
  }

  private playShaker(gainVal = 0.045, bright = false): void {
    if (!this.ctx || !this.musicGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = bright ? 7200 : 5400;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(gainVal, now + 0.005);
    g.gain.exponentialRampToValueAtTime(0.001, now + (bright ? 0.09 : 0.045));
    src.connect(hp);
    hp.connect(g);
    g.connect(this.musicGain);
    src.start(now, Math.random(), 0.11);
  }

  private playBrightPluck(midi: number, gainVal = 0.085, decay = 0.55): void {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;
    const freq = midiToFreq(midi);
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = freq;
    const osc2 = this.ctx.createOscillator();
    osc2.type = 'sawtooth';
    osc2.frequency.value = freq;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(3400, now);
    filter.frequency.exponentialRampToValueAtTime(750, now + decay * 0.85);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(gainVal, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0008, now + decay);

    const g2 = this.ctx.createGain();
    g2.gain.value = 0.28;

    osc.connect(filter);
    osc2.connect(g2);
    g2.connect(filter);
    filter.connect(g);
    g.connect(this.musicGain);

    osc.start(now);
    osc2.start(now);
    osc.stop(now + decay + 0.08);
    osc2.stop(now + decay + 0.08);
  }

  private playCurrentStep(): void {
    const s = this.seqStep++;

    if (this.currentTrack === 'festive') {
      // Bright, joyful 127 BPM New Year's Eve anthem in G major (G - D - Em - C)
      const chords = [
        [55, 59, 62, 67], // G
        [50, 54, 57, 62], // D
        [52, 55, 59, 64], // Em
        [48, 52, 55, 60], // C
      ];
      const bassRoots = [43, 42, 40, 36]; // G - F# - E - C
      // Catchy, sunny uplifting melody (64 eighth-notes = 8 bars)
      const melody: Array<number | null> = [
        79, null, 79, 81, 83, null, 81, 79,
        78, null, 78, 79, 81, null, 74, null,
        76, null, 76, 78, 79, null, 76, 74,
        72, 74, 76, null, 79, null, 78, null,
        79, null, 83, 86, 86, null, 83, 79,
        81, null, 81, 83, 81, null, 78, null,
        76, 79, 83, null, 81, null, 79, 76,
        79, null, 83, null, 86, null, null, null,
      ];

      const bar = Math.floor(s / 8) % 4;
      const pos = s % 8;

      // Joyful pop-festival drum groove
      if (pos % 2 === 0) {
        this.playSoftKick(pos === 0 ? 0.24 : 0.19);
      }
      if (pos === 2 || pos === 6) {
        this.playClap(0.105);
      }
      this.playShaker(pos % 2 === 1 ? 0.055 : 0.025, pos % 2 === 1);

      // Bouncy octave bassline
      if (pos === 0 || pos === 3 || pos === 6) {
        this.playSoftBass(bassRoots[bar] + (pos === 6 ? 12 : 0), 0.28, 0.15);
      }

      // Warm sunny chord stabs + pad on downbeats
      if (pos === 0) {
        this.playPadChord(chords[bar], 1.85, 0.048);
        this.beatListener?.(1.0, s);
      } else if (pos === 4) {
        this.playPadChord(chords[bar], 0.9, 0.032);
        this.beatListener?.(0.65, s);
      }

      // Cheerful bright bell-pluck melody
      const mel = melody[s % melody.length];
      if (mel !== null) {
        this.playBrightPluck(mel, 0.088, 0.58);
        if (pos === 0 || pos === 4) {
          this.playChime(mel + 12, 0.032, 0.72);
        }
      }

      // Sparkling celebratory high sleigh/chime arpeggio
      if (pos % 2 === 1) {
        const arp = chords[bar][(Math.floor(pos / 2) + bar) % 4] + 24;
        this.playChime(arp, 0.026, 0.48);
      }
      return;
    }

    if (this.currentTrack === 'overture') {
      // Warm cinematic New Year's Eve orchestral progression in D major (I - V - vi - IV)
      const chords = [
        [50, 57, 62, 66], // D
        [45, 52, 57, 61], // A
        [47, 54, 59, 62], // Bm
        [43, 50, 55, 59], // G
      ];
      const melody: Array<number | null> = [
        74, null, 78, 81, 86, null, 81, 78,
        76, null, 73, 76, 81, null, 78, 76,
        74, null, 71, 74, 78, null, 74, 71,
        71, null, 74, 79, 81, null, 78, null,
      ];
      const bar = Math.floor(s / 8) % 4;
      const pos = s % 8;
      if (pos === 0) {
        this.playPadChord(chords[bar], 2.5, 0.055);
        this.playSoftBass(chords[bar][0] - 12, 1.9, 0.12);
        this.beatListener?.(1.0, s);
      } else if (pos === 4) {
        this.beatListener?.(0.5, s);
      }
      const mel = melody[s % melody.length];
      if (mel !== null) this.playChime(mel, 0.072, 1.6);
      // Sparkling background harp arpeggio
      const arpNote = chords[bar][pos % 4] + 12;
      this.playChime(arpNote, 0.028, 0.9);
      return;
    }

    if (this.currentTrack === 'auld') {
      // Classic New Year's Eve "友誼地久天長 / Auld Lang Syne" in F major
      const chords = [
        [53, 57, 60, 65], // F
        [48, 55, 60, 64], // C
        [53, 57, 60, 65], // F
        [46, 53, 58, 62], // Bb
        [53, 57, 60, 65], // F
        [48, 55, 60, 64], // C
        [50, 53, 57, 62], // Dm
        [48, 55, 60, 64], // C -> F resolve
      ];
      // 32 eighth-ish steps (4 beats per bar * 8 bars)
      const melody: Array<number | null> = [
        60, 65, null, 65, 65, 69, 67, 65,
        67, null, 69, 67, 65, null, 65, 69,
        72, null, 74, null, 74, null, 72, 69,
        69, 65, 67, null, 65, 67, null, 69,
        74, null, 72, 69, 69, 65, 67, null,
        65, 67, 74, null, 72, 69, 69, 72,
        74, null, 77, null, 72, null, 69, 65,
        67, null, 65, null, 65, null, null, null,
      ];
      const bar = Math.floor(s / 8) % chords.length;
      const pos = s % 8;
      if (pos === 0) {
        this.playPadChord(chords[bar], 2.9, 0.055);
        this.playSoftBass(chords[bar][0] - 12, 2.3, 0.11);
        this.beatListener?.(bar % 2 === 0 ? 0.9 : 0.45, s);
      }
      const mel = melody[s % melody.length];
      if (mel !== null) {
        this.playChime(mel, 0.082, 1.8);
      }
      if (pos === 2 || pos === 4 || pos === 6) {
        this.playChime(chords[bar][(pos / 2) % 4] + 12, 0.025, 0.95);
      }
      return;
    }

    // Track 'lakeside' — upbeat New Year's countdown party groove (C major)
    const chords = [
      [48, 55, 59, 64], // Cmaj7
      [45, 52, 55, 60], // Am7
      [41, 48, 52, 57], // Fmaj7
      [43, 50, 55, 59], // G6
    ];
    const bar = Math.floor(s / 8) % 4;
    const pos = s % 8;
    if (pos % 2 === 0) {
      this.playSoftKick(pos === 0 ? 0.23 : 0.18);
    }
    if (pos === 2 || pos === 6) {
      this.playClap(0.095);
    }
    this.playShaker(pos % 2 === 1 ? 0.05 : 0.02, pos % 2 === 1);
    if (pos === 0) {
      this.playPadChord(chords[bar], 1.75, 0.048);
      this.playSoftBass(chords[bar][0] - 12, 0.45, 0.14);
      this.beatListener?.(1.0, s);
    } else if (pos === 4) {
      this.playSoftBass(chords[bar][0] - 12, 0.42, 0.12);
      this.beatListener?.(0.7, s);
    }
    const penta = [72, 74, 76, 79, 81, 84, 88];
    const note = penta[(s * 3 + bar * 2) % penta.length];
    this.playBrightPluck(note, 0.068, 0.42);
    if (pos === 0 || pos === 3 || pos === 6) {
      this.playChime(note + 12, 0.026, 0.52);
    }
  }

  public dispose(): void {
    this.stopSequencer();
    if (this.customAudioEl) {
      this.customAudioEl.pause();
      this.customAudioEl.src = '';
    }
    if (this.customObjectUrl) {
      URL.revokeObjectURL(this.customObjectUrl);
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
