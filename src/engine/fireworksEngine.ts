import { FireworkAudioEngine } from '../audio/fireworkAudio';
import {
  FireworkColor,
  SHELL_PALETTES,
  TextPaletteId,
  getTextPalette,
} from './palettes';
import { sampleFireworkText } from './textSampler';

type ShellStyle = 'peony' | 'chrysanthemum' | 'willow' | 'doubleRing' | 'palm' | 'heart';

interface Rocket {
  x: number;
  y: number;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  vx: number;
  vy: number;
  elapsed: number;
  duration: number;
  size: number;
  style: ShellStyle;
  colors: FireworkColor[];
  secondary: FireworkColor[];
  flash: FireworkColor;
  kind: 'normal' | 'text';
  textPayload?: {
    text: string;
    paletteId: TextPaletteId;
  };
  trailTimer: number;
}

interface SparkParticle {
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
  drag: number;
  gravity: number;
  color: FireworkColor;
  secondary?: FireworkColor;
  twinkle: boolean;
  twinklePhase: number;
  crackle?: boolean;
  crackleDone?: boolean;
  fadePow: number;
  emberTrail?: boolean;
}

interface TextParticle {
  originX: number;
  originY: number;
  targetX: number;
  targetY: number;
  x: number;
  y: number;
  age: number;
  expandTime: number;
  holdEndTime: number;
  dissolveEndTime: number;
  size: number;
  color: FireworkColor;
  twinklePhase: number;
  twinkleSpeed: number;
  swayAmp: number;
  swayPhase: number;
  driftVx: number;
  driftVy: number;
  released: boolean;
  trailAccum: number;
}

interface SkyFlash {
  x: number;
  y: number;
  radius: number;
  color: FireworkColor;
  alpha: number;
  decay: number;
}

interface StarPoint {
  xNorm: number;
  yNorm: number;
  radius: number;
  baseAlpha: number;
  phase: number;
  speed: number;
}

interface BackdropStats {
  horizonY: number;
  photoDrawX: number;
  photoDrawY: number;
  photoDrawW: number;
  photoDrawH: number;
}

const PHOTO_SRC = '/src/assets/images/huxinting_new_angle_midnight_1798709556424.jpg';
/** Vertical ratio of the lake horizon line inside the new-angle Huxinting midnight scene */
const PHOTO_HORIZON_RATIO = 0.618;

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function easeOutBack(t: number): number {
  const c1 = 1.08;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

/** Pre-rendered radial glow sprite cache keyed by quantized RGB string */
function makeGlowSprite(r: number, g: number, b: number): HTMLCanvasElement {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, `rgba(255, 255, 255, 0.96)`);
  grad.addColorStop(0.14, `rgba(${Math.min(255, r + 40)}, ${Math.min(255, g + 40)}, ${Math.min(255, b + 40)}, 0.85)`);
  grad.addColorStop(0.36, `rgba(${r}, ${g}, ${b}, 0.42)`);
  grad.addColorStop(0.7, `rgba(${r}, ${g}, ${b}, 0.11)`);
  grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return c;
}

export interface EngineCallbacks {
  onPhotoReady?: () => void;
  onActiveTextChange?: (text: string | null) => void;
}

export class TaichungFireworksEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private audio: FireworkAudioEngine;
  private callbacks: EngineCallbacks;

  private backdropCanvas = document.createElement('canvas');
  private trailsCanvas = document.createElement('canvas');
  private textCanvas = document.createElement('canvas');
  private reflectCanvas = document.createElement('canvas');

  private trailsCtx: CanvasRenderingContext2D;
  private textCtx: CanvasRenderingContext2D;
  private reflectCtx: CanvasRenderingContext2D;

  private photoImg = new Image();
  private photoLoaded = false;

  private width = 1280;
  private height = 720;
  private dpr = 1;
  private stats: BackdropStats = {
    horizonY: 430,
    photoDrawX: 0,
    photoDrawY: 0,
    photoDrawW: 1280,
    photoDrawH: 720,
  };

  private rockets: Rocket[] = [];
  private sparks: SparkParticle[] = [];
  private textParticles: TextParticle[] = [];
  private flashes: SkyFlash[] = [];
  private glowCache = new Map<string, HTMLCanvasElement>();
  private stars: StarPoint[] = [];

  private rafId: number | null = null;
  private lastTs = 0;
  private elapsed = 0;
  private autoShow = true;
  private nextAutoLaunch = 1.6;
  private activeTextUntil = 0;
  private activeTextLabel: string | null = null;
  private textGlowCenter: { x: number; y: number; w: number; h: number; color: FireworkColor; alpha: number } | null = null;
  private reducedMotion = false;
  private disposed = false;

  constructor(canvas: HTMLCanvasElement, audio: FireworkAudioEngine, callbacks: EngineCallbacks = {}) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    this.ctx = ctx;
    this.audio = audio;
    this.callbacks = callbacks;

    this.trailsCtx = this.trailsCanvas.getContext('2d')!;
    this.textCtx = this.textCanvas.getContext('2d')!;
    this.reflectCtx = this.reflectCanvas.getContext('2d')!;

    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

    this.initStars();
    this.loadPhoto();
    this.resize();

    // Sync subtle accent fireworks with music beats when autoShow is on
    this.audio.onBeat((intensity) => {
      if (!this.autoShow || this.disposed) return;
      if (this.elapsed < this.activeTextUntil - 0.6) return;
      if (intensity >= 0.85 && Math.random() < 0.42 && this.rockets.length < 4) {
        this.launchRandomShell(0.75 + Math.random() * 0.4);
      }
    });

    this.lastTs = performance.now();
    this.loop(this.lastTs);
  }

  private initStars(): void {
    this.stars = [];
    for (let i = 0; i < 68; i++) {
      this.stars.push({
        xNorm: Math.random(),
        yNorm: Math.random() * 0.46,
        radius: 0.6 + Math.random() * 1.15,
        baseAlpha: 0.16 + Math.random() * 0.44,
        phase: Math.random() * Math.PI * 2,
        speed: 0.7 + Math.random() * 1.8,
      });
    }
  }

  private loadPhoto(): void {
    this.photoImg.crossOrigin = 'anonymous';
    this.photoImg.onload = () => {
      this.photoLoaded = true;
      this.prepareBackdrop();
      this.callbacks.onPhotoReady?.();
    };
    this.photoImg.src = PHOTO_SRC;
  }

  private getGlowSprite(color: FireworkColor): HTMLCanvasElement {
    const rq = Math.round(color.r / 16) * 16;
    const gq = Math.round(color.g / 16) * 16;
    const bq = Math.round(color.b / 16) * 16;
    const key = `${rq},${gq},${bq}`;
    let sprite = this.glowCache.get(key);
    if (!sprite) {
      sprite = makeGlowSprite(clamp(rq, 0, 255), clamp(gq, 0, 255), clamp(bq, 0, 255));
      this.glowCache.set(key, sprite);
    }
    return sprite;
  }

  public setAutoShow(enabled: boolean): void {
    this.autoShow = enabled;
    if (enabled) {
      this.nextAutoLaunch = this.elapsed + 0.5;
    }
  }

  public resize(): void {
    const w = Math.max(320, window.innerWidth);
    const h = Math.max(400, window.innerHeight);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = w;
    this.height = h;

    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // Offscreen logical sky buffers (use 1x on high-res mobile or up to 1.5x for silky speed)
    const fxScale = Math.min(this.dpr, w > 1200 ? 1.25 : 1.5);
    for (const c of [this.trailsCanvas, this.textCanvas]) {
      c.width = Math.round(w * fxScale);
      c.height = Math.round(h * fxScale);
    }
    this.trailsCtx.setTransform(fxScale, 0, 0, fxScale, 0, 0);
    this.textCtx.setTransform(fxScale, 0, 0, fxScale, 0, 0);

    // Slightly softer reflection buffer gives authentic liquid optical diffusion
    this.reflectCanvas.width = Math.round(w * 0.72);
    this.reflectCanvas.height = Math.round(h * 0.45);

    this.prepareBackdrop();
  }

  /**
   * Night-grades the attached Taichung Park Huxinting photo once per resize:
   * - Darkens bright cool twilight sky pixels into a deep starry midnight blue-black
   * - Preserves warm amber illumination of 湖心亭, wooden beams, golden lamps, and reflections
   * - Aligns the water horizon seamlessly and masks the bottom-left watermark softly
   */
  private prepareBackdrop(): void {
    const w = this.width;
    const h = this.height;
    this.backdropCanvas.width = Math.round(w * Math.min(this.dpr, 1.5));
    this.backdropCanvas.height = Math.round(h * Math.min(this.dpr, 1.5));
    const bw = this.backdropCanvas.width;
    const bh = this.backdropCanvas.height;
    const bctx = this.backdropCanvas.getContext('2d', { willReadFrequently: true });
    if (!bctx) return;

    // Fallback midnight sky gradient before photo loads
    const skyBase = bctx.createLinearGradient(0, 0, 0, bh);
    skyBase.addColorStop(0, '#040712');
    skyBase.addColorStop(0.55, '#0b142a');
    skyBase.addColorStop(0.62, '#111622');
    skyBase.addColorStop(1, '#04060d');
    bctx.fillStyle = skyBase;
    bctx.fillRect(0, 0, bw, bh);

    if (!this.photoLoaded || this.photoImg.naturalWidth === 0) {
      this.stats.horizonY = h * 0.62;
      return;
    }

    const iw = this.photoImg.naturalWidth;
    const ih = this.photoImg.naturalHeight;
    // Exact crisp cover framing with the iconic Huxinting pavilion balanced on left-mid
    const scale = Math.max(bw / iw, bh / ih);
    const drawW = iw * scale;
    const drawH = ih * scale;
    const drawX = (bw - drawW) * 0.42;
    const desiredHorizonPx = bh * (w / h > 1.35 ? 0.625 : 0.615);
    const idealDrawY = desiredHorizonPx - drawH * PHOTO_HORIZON_RATIO;
    const minDrawY = bh - drawH;
    const drawY = clamp(idealDrawY, minDrawY, 0);

    const scaleToCss = w / bw;
    this.stats = {
      horizonY: clamp((drawY + drawH * PHOTO_HORIZON_RATIO) * scaleToCss, h * 0.54, h * 0.68),
      photoDrawX: drawX * scaleToCss,
      photoDrawY: drawY * scaleToCss,
      photoDrawW: drawW * scaleToCss,
      photoDrawH: drawH * scaleToCss,
    };

    bctx.drawImage(this.photoImg, drawX, drawY, drawW, drawH);

    // Subtle photographic night polish: preserves original starry sky & city glow while
    // adding slight contrast richness so additive fireworks and reflections look luminous
    const skyShade = bctx.createLinearGradient(0, 0, 0, bh * 0.54);
    skyShade.addColorStop(0, 'rgba(3, 6, 16, 0.34)');
    skyShade.addColorStop(0.55, 'rgba(5, 10, 24, 0.14)');
    skyShade.addColorStop(1, 'rgba(5, 10, 24, 0)');
    bctx.fillStyle = skyShade;
    bctx.fillRect(0, 0, bw, bh * 0.54);

    // Gentle dark foreground lake vignette so the floating control dock reads effortlessly
    const bottomVignette = bctx.createLinearGradient(0, bh * 0.78, 0, bh);
    bottomVignette.addColorStop(0, 'rgba(4, 7, 15, 0)');
    bottomVignette.addColorStop(0.62, 'rgba(4, 7, 15, 0.36)');
    bottomVignette.addColorStop(1, 'rgba(4, 7, 15, 0.78)');
    bctx.fillStyle = bottomVignette;
    bctx.fillRect(0, bh * 0.78, bw, bh * 0.22);
  }

  /** Click/tap anywhere on the canvas to launch a layered firework to that exact sky point */
  public launchAt(clientX: number, clientY: number): void {
    const rect = this.canvas.getBoundingClientRect();
    const x = clamp(clientX - rect.left, this.width * 0.06, this.width * 0.94);
    const rawY = clientY - rect.top;
    // If clicking near or on the lake water, aim high into the sky directly above that spot
    const targetY =
      rawY > this.stats.horizonY - 40
        ? clamp(this.stats.horizonY * (0.28 + Math.random() * 0.34), 60, this.stats.horizonY - 70)
        : clamp(rawY, 55, this.stats.horizonY - 45);

    const styles: ShellStyle[] = ['peony', 'chrysanthemum', 'willow', 'doubleRing', 'palm'];
    const style = Math.random() < 0.08 ? 'heart' : pick(styles);
    this.spawnRocket(x, targetY, style, 0.95 + Math.random() * 0.32);
  }

  public launchRandomShell(size = 0.9 + Math.random() * 0.35): void {
    const x = this.width * (0.14 + Math.random() * 0.72);
    const targetY = this.stats.horizonY * (0.22 + Math.random() * 0.4);
    const styles: ShellStyle[] = ['peony', 'chrysanthemum', 'willow', 'doubleRing', 'palm'];
    const style = pick(styles);
    this.spawnRocket(x, targetY, style, size);
  }

  /** Launch a celebratory multi-shell volley across the lake sky */
  public launchFinaleSalute(): void {
    const count = 5;
    for (let i = 0; i < count; i++) {
      window.setTimeout(() => {
        if (this.disposed) return;
        const x = this.width * (0.16 + (i / (count - 1)) * 0.68 + (Math.random() - 0.5) * 0.05);
        const y = this.stats.horizonY * (0.2 + (i % 2) * 0.16 + Math.random() * 0.08);
        const style: ShellStyle = i === 2 ? 'willow' : i % 2 === 0 ? 'chrysanthemum' : 'doubleRing';
        this.spawnRocket(x, y, style, i === 2 ? 1.32 : 1.08);
      }, i * 240);
    }
  }

  /** Launches a grand ceremonial shell that blooms into crisp, readable Traditional Chinese text */
  public launchTextFirework(rawText: string, paletteId: TextPaletteId = 'gold'): void {
    const cleaned = rawText.trim() || '2027 新年快樂';
    const palette = getTextPalette(paletteId);

    // Clear previous distant text gently so the new message reads unmistakably
    for (const tp of this.textParticles) {
      if (!tp.released && tp.age < tp.holdEndTime - 0.2) {
        tp.holdEndTime = Math.min(tp.holdEndTime, tp.age + 0.28);
        tp.dissolveEndTime = tp.holdEndTime + 1.5;
      }
    }

    const centerX = this.width * 0.5;
    // Place comfortably inside clear dark sky above the pavilion roof & horizon line
    const targetY = clamp(this.stats.horizonY * 0.44, this.height * 0.22, this.stats.horizonY - 115);

    this.activeTextUntil = this.elapsed + 7.2;
    this.activeTextLabel = cleaned;
    this.callbacks.onActiveTextChange?.(cleaned);

    const startX = centerX + (Math.random() - 0.5) * 28;
    const startY = this.stats.horizonY + 8;
    const duration = 0.92;

    this.rockets.push({
      x: startX,
      y: startY,
      startX,
      startY,
      targetX: centerX,
      targetY,
      vx: 0,
      vy: 0,
      elapsed: 0,
      duration,
      size: 1.35,
      style: 'willow',
      colors: palette.colors,
      secondary: palette.companion,
      flash: palette.flash,
      kind: 'text',
      textPayload: {
        text: cleaned,
        paletteId,
      },
      trailTimer: 0,
    });

    this.audio.playLaunch(0.5, 1.15);

    // Two subtle framing companion shells on far left & right for true depth without covering the text
    window.setTimeout(() => {
      if (this.disposed) return;
      this.spawnRocket(
        this.width * 0.14,
        this.stats.horizonY * 0.5,
        'willow',
        0.78,
        palette.companion,
        palette.colors
      );
      this.spawnRocket(
        this.width * 0.86,
        this.stats.horizonY * 0.46,
        'willow',
        0.78,
        palette.companion,
        palette.colors
      );
    }, 340);
  }

  private spawnRocket(
    targetX: number,
    targetY: number,
    style: ShellStyle,
    size: number,
    customPrimary?: FireworkColor[],
    customSecondary?: FireworkColor[]
  ): void {
    const pal = pick(SHELL_PALETTES);
    const startX = clamp(targetX + (Math.random() - 0.5) * 70, this.width * 0.08, this.width * 0.92);
    const startY = this.stats.horizonY + 10;
    const duration = 0.68 + Math.random() * 0.28 + (1 - targetY / this.height) * 0.22;

    this.rockets.push({
      x: startX,
      y: startY,
      startX,
      startY,
      targetX,
      targetY,
      vx: 0,
      vy: 0,
      elapsed: 0,
      duration,
      size,
      style,
      colors: customPrimary ?? pal.primary,
      secondary: customSecondary ?? pal.secondary,
      flash: customPrimary?.[0] ?? pal.flash,
      kind: 'normal',
      trailTimer: 0,
    });

    this.audio.playLaunch(targetX / this.width, clamp(size * 0.72, 0.45, 1.1));
  }

  private burstNormalShell(rocket: Rocket): void {
    const { targetX: x, targetY: y, size, style, colors, secondary, flash } = rocket;
    const xNorm = clamp(x / this.width, 0, 1);

    this.flashes.push({
      x,
      y,
      radius: 170 * size,
      color: flash,
      alpha: 0.42,
      decay: 1.65,
    });

    if (style === 'palm') {
      this.audio.playBurst(xNorm, size, 'crackle');
    } else if (style === 'willow') {
      this.audio.playBurst(xNorm, size, 'willow');
    } else {
      this.audio.playBurst(xNorm, size, 'standard');
    }

    const baseSpeed = (145 + Math.random() * 48) * size;

    if (style === 'heart') {
      const count = 92;
      for (let i = 0; i < count; i++) {
        const t = (i / count) * Math.PI * 2;
        const hx = 16 * Math.pow(Math.sin(t), 3);
        const hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
        const speedScale = (baseSpeed / 18) * (0.94 + Math.random() * 0.12);
        this.sparks.push({
          x,
          y,
          prevX: x,
          prevY: y,
          vx: hx * speedScale,
          vy: hy * speedScale,
          age: 0,
          life: 1.9 + Math.random() * 0.45,
          size: 3.1 + Math.random() * 1.4,
          drag: 0.96,
          gravity: 34,
          color: { r: 255, g: 132, b: 176 },
          secondary: { r: 255, g: 222, b: 235 },
          twinkle: true,
          twinklePhase: Math.random() * Math.PI * 2,
          fadePow: 1.35,
        });
      }
      return;
    }

    if (style === 'willow') {
      const count = Math.round(98 * size);
      const gold = { r: 255, g: 214, b: 122 };
      const amber = { r: 255, g: 176, b: 78 };
      for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = baseSpeed * (0.28 + Math.pow(Math.random(), 0.55) * 0.72);
        this.sparks.push({
          x,
          y,
          prevX: x,
          prevY: y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed * 0.88,
          age: 0,
          life: 2.35 + Math.random() * 0.95,
          size: 2.5 + Math.random() * 1.4,
          drag: 0.965,
          gravity: 66,
          color: Math.random() < 0.7 ? gold : amber,
          secondary: { r: 255, g: 248, b: 216 },
          twinkle: Math.random() < 0.48,
          twinklePhase: Math.random() * Math.PI * 2,
          fadePow: 1.2,
          emberTrail: true,
        });
      }
      return;
    }

    if (style === 'doubleRing') {
      const outerCount = Math.round(80 * size);
      for (let i = 0; i < outerCount; i++) {
        const angle = (i / outerCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.04;
        const speed = baseSpeed * (0.96 + Math.random() * 0.08);
        this.sparks.push({
          x,
          y,
          prevX: x,
          prevY: y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          age: 0,
          life: 1.65 + Math.random() * 0.4,
          size: 3.1 + Math.random() * 1.2,
          drag: 0.96,
          gravity: 56,
          color: pick(colors),
          secondary: pick(secondary),
          twinkle: true,
          twinklePhase: Math.random() * Math.PI * 2,
          fadePow: 1.4,
        });
      }
      const innerCount = Math.round(52 * size);
      for (let i = 0; i < innerCount; i++) {
        const angle = (i / innerCount) * Math.PI * 2;
        const speed = baseSpeed * 0.54 * (0.92 + Math.random() * 0.14);
        this.sparks.push({
          x,
          y,
          prevX: x,
          prevY: y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          age: 0,
          life: 1.35 + Math.random() * 0.35,
          size: 3.0 + Math.random() * 1.1,
          drag: 0.958,
          gravity: 48,
          color: pick(secondary),
          twinkle: true,
          twinklePhase: Math.random() * Math.PI * 2,
          fadePow: 1.5,
        });
      }
      return;
    }

    if (style === 'palm') {
      const arms = 11 + Math.floor(Math.random() * 4);
      for (let i = 0; i < arms; i++) {
        const angle = (i / arms) * Math.PI * 2 + (Math.random() - 0.5) * 0.14;
        const speed = baseSpeed * (0.92 + Math.random() * 0.22);
        const layers = 4;
        for (let l = 0; l < layers; l++) {
          const factor = 0.62 + (l / layers) * 0.42;
          this.sparks.push({
            x,
            y,
            prevX: x,
            prevY: y,
            vx: Math.cos(angle) * speed * factor,
            vy: Math.sin(angle) * speed * factor,
            age: 0,
            life: 1.25 + l * 0.18 + Math.random() * 0.25,
            size: 3.8 + (l === layers - 1 ? 1.2 : 0),
            drag: 0.955,
            gravity: 68,
            color: pick(colors),
            secondary: { r: 255, g: 245, b: 205 },
            twinkle: true,
            twinklePhase: Math.random() * Math.PI * 2,
            crackle: l === layers - 1,
            crackleDone: false,
            fadePow: 1.25,
          });
        }
      }
      return;
    }

    // Default: lush Peony or Chrysanthemum with realistic spherical velocity distribution
    const count = Math.round((style === 'chrysanthemum' ? 118 : 96) * size);
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      // Bias slightly toward outer shell edge for crisp hollow spherical look
      const radial = style === 'chrysanthemum' ? 0.35 + Math.pow(Math.random(), 0.42) * 0.72 : 0.42 + Math.pow(Math.random(), 0.48) * 0.64;
      const speed = baseSpeed * radial;
      const color = i % 5 === 0 ? pick(secondary) : pick(colors);
      this.sparks.push({
        x,
        y,
        prevX: x,
        prevY: y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        age: 0,
        life: (style === 'chrysanthemum' ? 1.85 : 1.48) + Math.random() * 0.52,
        size: 2.7 + Math.random() * 1.5,
        drag: style === 'chrysanthemum' ? 0.968 : 0.956,
        gravity: style === 'chrysanthemum' ? 58 : 48,
        color,
        secondary: pick(secondary),
        twinkle: Math.random() < 0.45,
        twinklePhase: Math.random() * Math.PI * 2,
        fadePow: style === 'chrysanthemum' ? 1.25 : 1.45,
      });
    }
  }

  private burstTextShell(rocket: Rocket): void {
    const payload = rocket.textPayload;
    if (!payload) return;
    const palette = getTextPalette(payload.paletteId);
    const { targetX: cx, targetY: cy } = rocket;

    const layout = sampleFireworkText(payload.text, this.width, this.stats.horizonY - 24);
    if (layout.points.length === 0) return;

    this.audio.playTextBloom(0.5);

    // Grand warm sky bloom behind the newly exploded characters
    this.flashes.push({
      x: cx,
      y: cy,
      radius: Math.max(layout.width * 0.68, 280),
      color: palette.flash,
      alpha: 0.46,
      decay: 1.25,
    });

    this.textGlowCenter = {
      x: cx,
      y: cy,
      w: layout.width,
      h: layout.height,
      color: palette.flash,
      alpha: 1,
    };

    // Tiny celebratory outer halo ring of delicate gold sparks around the burst apex
    for (let i = 0; i < 42; i++) {
      const a = (i / 42) * Math.PI * 2;
      const spd = (150 + Math.random() * 85) * (this.width < 640 ? 0.72 : 1.0);
      this.sparks.push({
        x: cx,
        y: cy,
        prevX: cx,
        prevY: cy,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd * 0.65,
        age: 0,
        life: 1.2 + Math.random() * 0.4,
        size: 2.2 + Math.random() * 1.1,
        drag: 0.94,
        gravity: 38,
        color: pick(palette.companion),
        twinkle: true,
        twinklePhase: Math.random() * Math.PI * 2,
        fadePow: 1.7,
      });
    }

    // Create crisp, readable glyph stars with 4-phase lifecycle:
    // 1. Expand outward from burst apex (0.48 - 0.66s)
    // 2. Hold razor-clear & gently shimmering (3.8 - 4.4s)
    // 3. Staggered organic wind drift & falling ember dissolve (2.1 - 3.0s)
    const isMobile = this.width < 640;
    const baseSize = isMobile ? 2.45 : 3.05;

    const newTextParticles: TextParticle[] = [];
    for (let i = 0; i < layout.points.length; i++) {
      const p = layout.points[i];
      let color: FireworkColor;
      if (payload.paletteId === 'rainbow') {
        const idx = p.xRatio * (palette.colors.length - 1);
        const i0 = Math.floor(idx);
        const i1 = Math.min(palette.colors.length - 1, i0 + 1);
        const f = idx - i0;
        color = {
          r: Math.round(lerp(palette.colors[i0].r, palette.colors[i1].r, f)),
          g: Math.round(lerp(palette.colors[i0].g, palette.colors[i1].g, f)),
          b: Math.round(lerp(palette.colors[i0].b, palette.colors[i1].b, f)),
        };
      } else {
        color = palette.colors[Math.floor(Math.random() * palette.colors.length)];
      }

      const expandTime = 0.46 + p.edgeWeight * 0.18 + Math.random() * 0.08;
      // Outer edges release slightly earlier for an organic breeze-dissolving look
      const holdDuration = 3.9 + (1 - p.edgeWeight) * 0.48 + Math.random() * 0.42;
      const dissolveDuration = 1.95 + Math.random() * 1.15;

      newTextParticles.push({
        originX: cx + (Math.random() - 0.5) * 14,
        originY: cy + (Math.random() - 0.5) * 14,
        targetX: cx + p.dx,
        targetY: cy + p.dy,
        x: cx,
        y: cy,
        age: 0,
        expandTime,
        holdEndTime: expandTime + holdDuration,
        dissolveEndTime: expandTime + holdDuration + dissolveDuration,
        size: baseSize + Math.random() * 0.7,
        color,
        twinklePhase: Math.random() * Math.PI * 2,
        twinkleSpeed: 3.4 + Math.random() * 4.5,
        swayAmp: 0.45 + Math.random() * 0.65,
        swayPhase: Math.random() * Math.PI * 2,
        driftVx: (Math.random() - 0.42) * 34 + (p.dx / Math.max(1, layout.width)) * 22,
        driftVy: 12 + Math.random() * 24,
        released: false,
        trailAccum: 0,
      });
    }

    this.textParticles = newTextParticles;
    this.activeTextUntil = this.elapsed + 6.9;
  }

  private loop = (ts: number): void => {
    if (this.disposed) return;
    const dt = Math.min(0.05, Math.max(0.001, (ts - this.lastTs) / 1000));
    this.lastTs = ts;
    this.elapsed += dt;

    this.update(dt);
    this.render();

    this.rafId = window.requestAnimationFrame(this.loop);
  };

  private update(dt: number): void {
    // Ambient auto-show (respectfully pauses clutter while a Chinese text message is glowing!)
    if (this.autoShow && !this.reducedMotion && this.elapsed >= this.nextAutoLaunch) {
      const textBusy = this.elapsed < this.activeTextUntil - 0.6;
      if (textBusy) {
        this.nextAutoLaunch = this.elapsed + 0.9;
      } else {
        this.launchRandomShell(0.84 + Math.random() * 0.4);
        if (Math.random() < 0.28) {
          // Occasional paired twin shell across the lake!
          window.setTimeout(() => {
            if (!this.disposed && this.elapsed >= this.activeTextUntil - 0.5) {
              this.launchRandomShell(0.76 + Math.random() * 0.3);
            }
          }, 340);
        }
        this.nextAutoLaunch = this.elapsed + 1.8 + Math.random() * 1.9;
      }
    }

    if (this.activeTextLabel && this.elapsed > this.activeTextUntil + 1.2 && this.textParticles.length === 0) {
      this.activeTextLabel = null;
      this.callbacks.onActiveTextChange?.(null);
    }

    // Update rising rockets
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.elapsed += dt;
      const t = clamp(r.elapsed / r.duration, 0, 1);
      const ease = 1 - Math.pow(1 - t, 2.25);

      const prevX = r.x;
      const prevY = r.y;
      r.x = lerp(r.startX, r.targetX, t) + Math.sin(t * Math.PI) * (r.kind === 'text' ? 0 : 8);
      r.y = lerp(r.startY, r.targetY, ease);
      r.vx = (r.x - prevX) / dt;
      r.vy = (r.y - prevY) / dt;

      // Golden ascending rocket sparks
      r.trailTimer += dt;
      if (r.trailTimer >= 0.016) {
        r.trailTimer = 0;
        const tailCount = r.kind === 'text' ? 3 : 2;
        for (let k = 0; k < tailCount; k++) {
          this.sparks.push({
            x: r.x + (Math.random() - 0.5) * 3,
            y: r.y + Math.random() * 4,
            prevX: r.x,
            prevY: r.y,
            vx: (Math.random() - 0.5) * 28,
            vy: 30 + Math.random() * 55,
            age: 0,
            life: 0.28 + Math.random() * 0.22,
            size: r.kind === 'text' ? 2.5 : 1.9,
            drag: 0.94,
            gravity: 60,
            color: r.kind === 'text' ? { r: 255, g: 226, b: 148 } : { r: 255, g: 210, b: 138 },
            twinkle: false,
            twinklePhase: 0,
            fadePow: 1.5,
          });
        }
      }

      if (t >= 1) {
        if (r.kind === 'text') {
          this.burstTextShell(r);
        } else {
          this.burstNormalShell(r);
        }
        this.rockets.splice(i, 1);
      }
    }

    // Update sky flashes
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i];
      f.alpha -= f.decay * dt;
      if (f.alpha <= 0.005) this.flashes.splice(i, 1);
    }

    // Update regular firework sparks
    const dragPow = dt * 60;
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const p = this.sparks[i];
      p.age += dt;
      if (p.age >= p.life || p.y > this.stats.horizonY + 26) {
        this.sparks.splice(i, 1);
        continue;
      }

      p.prevX = p.x;
      p.prevY = p.y;
      const damp = Math.pow(p.drag, dragPow);
      p.vx *= damp;
      p.vy *= damp;
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      // Secondary palm crackling bursts
      if (p.crackle && !p.crackleDone && p.age > p.life * 0.56) {
        p.crackleDone = true;
        for (let c = 0; c < 6; c++) {
          const a = Math.random() * Math.PI * 2;
          const spd = 25 + Math.random() * 52;
          this.sparks.push({
            x: p.x,
            y: p.y,
            prevX: p.x,
            prevY: p.y,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            age: 0,
            life: 0.36 + Math.random() * 0.25,
            size: 2.0,
            drag: 0.92,
            gravity: 52,
            color: { r: 255, g: 242, b: 196 },
            twinkle: true,
            twinklePhase: Math.random() * Math.PI * 2,
            fadePow: 1.6,
          });
        }
      }

      // Faint trailing glitter on golden willows
      if (p.emberTrail && Math.random() < 0.08 && this.sparks.length < 2800) {
        this.sparks.push({
          x: p.x,
          y: p.y,
          prevX: p.x,
          prevY: p.y,
          vx: (Math.random() - 0.5) * 14,
          vy: (Math.random() - 0.5) * 14 + 12,
          age: 0,
          life: 0.35 + Math.random() * 0.3,
          size: 1.25,
          drag: 0.94,
          gravity: 24,
          color: p.color,
          twinkle: true,
          twinklePhase: Math.random() * Math.PI * 2,
          fadePow: 1.8,
        });
      }
    }

    // Update text firework particles (crisp glyph hold -> graceful falling ember dissolve)
    for (let i = this.textParticles.length - 1; i >= 0; i--) {
      const tp = this.textParticles[i];
      tp.age += dt;
      if (tp.age >= tp.dissolveEndTime || tp.y > this.stats.horizonY + 12) {
        this.textParticles.splice(i, 1);
        continue;
      }

      if (tp.age < tp.expandTime) {
        const u = clamp(tp.age / tp.expandTime, 0, 1);
        const eased = u < 0.85 ? easeOutCubic(u / 0.85) : easeOutBack(u);
        tp.x = lerp(tp.originX, tp.targetX, eased);
        tp.y = lerp(tp.originY, tp.targetY, eased);
      } else if (tp.age < tp.holdEndTime) {
        // Gentle buoyant hover so Traditional Chinese characters stay unmistakably crisp!
        const swayX = Math.sin(this.elapsed * 1.45 + tp.swayPhase) * tp.swayAmp;
        const swayY = Math.cos(this.elapsed * 1.15 + tp.swayPhase * 1.3) * tp.swayAmp * 0.7;
        tp.x = tp.targetX + swayX;
        tp.y = tp.targetY + swayY;
      } else {
        // Organic breeze & gravity release
        tp.released = true;
        tp.driftVy += 42 * dt;
        tp.driftVx *= Math.pow(0.985, dragPow);
        tp.x += tp.driftVx * dt;
        tp.y += tp.driftVy * dt;

        // Shed delicate golden trailing dust onto trailsCanvas while slowly vanishing
        tp.trailAccum += dt;
        if (tp.trailAccum > 0.14 && Math.random() < 0.25 && this.sparks.length < 2800) {
          tp.trailAccum = 0;
          this.sparks.push({
            x: tp.x,
            y: tp.y,
            prevX: tp.x,
            prevY: tp.y,
            vx: tp.driftVx * 0.25 + (Math.random() - 0.5) * 14,
            vy: tp.driftVy * 0.3 + 12,
            age: 0,
            life: 0.45 + Math.random() * 0.35,
            size: 1.45,
            drag: 0.94,
            gravity: 34,
            color: {
              r: Math.min(255, tp.color.r + 10),
              g: Math.max(120, tp.color.g - 25),
              b: Math.max(60, tp.color.b - 35),
            },
            twinkle: true,
            twinklePhase: Math.random() * Math.PI * 2,
            fadePow: 1.8,
          });
        }
      }
    }

    if (this.textGlowCenter) {
      if (this.textParticles.length === 0) {
        this.textGlowCenter.alpha -= dt * 0.85;
        if (this.textGlowCenter.alpha <= 0.01) this.textGlowCenter = null;
      }
    }
  }

  private render(): void {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const horizonY = this.stats.horizonY;

    // 1. Draw crisp night-graded Taichung Huxinting backdrop
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(this.backdropCanvas, 0, 0, w, h);

    // 2. Subtle twinkling stars in upper sky
    for (const s of this.stars) {
      const a = s.baseAlpha * (0.62 + 0.38 * Math.sin(this.elapsed * s.speed + s.phase));
      ctx.fillStyle = `rgba(235, 242, 255, ${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(s.xNorm * w, s.yNorm * h, s.radius, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3. Soft warm breathing glow over the iconic Huxinting pavilion windows
    const pavPulse = 0.055 + 0.022 * Math.sin(this.elapsed * 1.15);
    const pavX = this.stats.photoDrawX + this.stats.photoDrawW * 0.27;
    const pavY = this.stats.photoDrawY + this.stats.photoDrawH * 0.55;
    const pavRad = this.stats.photoDrawW * 0.19;
    const pavGrad = ctx.createRadialGradient(pavX, pavY, 0, pavX, pavY, pavRad);
    pavGrad.addColorStop(0, `rgba(255, 206, 118, ${pavPulse.toFixed(3)})`);
    pavGrad.addColorStop(1, 'rgba(255, 190, 96, 0)');
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = pavGrad;
    ctx.fillRect(0, 0, w, h);

    // 4. Atmospheric sky illumination flashes from active firework bursts
    for (const f of this.flashes) {
      const fg = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.radius * 1.85);
      fg.addColorStop(0, `rgba(${f.color.r}, ${f.color.g}, ${f.color.b}, ${(f.alpha * 0.48).toFixed(3)})`);
      fg.addColorStop(0.45, `rgba(${f.color.r}, ${f.color.g}, ${f.color.b}, ${(f.alpha * 0.16).toFixed(3)})`);
      fg.addColorStop(1, `rgba(${f.color.r}, ${f.color.g}, ${f.color.b}, 0)`);
      ctx.fillStyle = fg;
      ctx.fillRect(0, 0, w, horizonY + 80);
    }

    // 5. Render long-exposure firework trails buffer (trailsCanvas)
    const tctx = this.trailsCtx;
    tctx.globalCompositeOperation = 'destination-out';
    tctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    tctx.fillRect(0, 0, w, h);

    tctx.globalCompositeOperation = 'lighter';

    // Rockets
    for (const r of this.rockets) {
      const sprite = this.getGlowSprite({ r: 255, g: 232, b: 168 });
      const s = r.kind === 'text' ? 22 : 14;
      tctx.drawImage(sprite, r.x - s / 2, r.y - s / 2, s, s);
      tctx.fillStyle = 'rgba(255, 250, 232, 0.95)';
      tctx.beginPath();
      tctx.arc(r.x, r.y, r.kind === 'text' ? 2.4 : 1.7, 0, Math.PI * 2);
      tctx.fill();
    }

    // Spark particles with motion streak + glowing sprite core
    for (const p of this.sparks) {
      const lifeRatio = 1 - p.age / p.life;
      if (lifeRatio <= 0) continue;
      let alpha = Math.pow(lifeRatio, p.fadePow);
      if (p.twinkle) {
        const flicker = 0.55 + 0.45 * Math.sin(this.elapsed * 22 + p.twinklePhase);
        alpha *= flicker;
      }

      const c = p.secondary && lifeRatio < 0.38 ? p.secondary : p.color;

      // Crisp silky light streak
      tctx.strokeStyle = `rgba(${c.r}, ${c.g}, ${c.b}, ${(alpha * 0.72).toFixed(3)})`;
      tctx.lineWidth = Math.max(0.8, p.size * 0.62 * lifeRatio);
      tctx.lineCap = 'round';
      tctx.beginPath();
      tctx.moveTo(p.prevX, p.prevY);
      tctx.lineTo(p.x, p.y);
      tctx.stroke();

      // Additive bloom sprite
      const sprite = this.getGlowSprite(c);
      const drawSize = p.size * (4.4 + lifeRatio * 2.2);
      tctx.globalAlpha = clamp(alpha * 0.88, 0, 1);
      tctx.drawImage(sprite, p.x - drawSize / 2, p.y - drawSize / 2, drawSize, drawSize);
      tctx.globalAlpha = 1;
    }

    // 6. Render ultra-crisp Chinese text firework layer (textCanvas, cleared cleanly each frame)
    const txCtx = this.textCtx;
    txCtx.clearRect(0, 0, w, h);

    // Subtle dark atmospheric contrast cushion ONLY while text is glowing so intricate Chinese strokes pop razor-sharp
    if (this.textGlowCenter && this.textParticles.length > 0) {
      const tg = this.textGlowCenter;
      ctx.globalCompositeOperation = 'source-over';
      const pad = Math.max(tg.w * 0.38, 120);
      const scrim = ctx.createRadialGradient(tg.x, tg.y, 10, tg.x, tg.y, tg.w * 0.56 + pad * 0.45);
      const activeRatio = clamp((this.activeTextUntil - this.elapsed) / 1.4, 0, 1);
      scrim.addColorStop(0, `rgba(4, 7, 16, ${(0.34 * activeRatio).toFixed(3)})`);
      scrim.addColorStop(1, 'rgba(4, 7, 16, 0)');
      ctx.fillStyle = scrim;
      ctx.fillRect(0, 0, w, horizonY);
    }

    txCtx.globalCompositeOperation = 'lighter';
    for (const tp of this.textParticles) {
      let alpha = 1;
      if (tp.age < tp.expandTime) {
        const u = tp.age / tp.expandTime;
        alpha = clamp(0.35 + u * 0.72, 0, 1);
      } else if (tp.age >= tp.holdEndTime) {
        const dRatio = (tp.age - tp.holdEndTime) / Math.max(0.01, tp.dissolveEndTime - tp.holdEndTime);
        alpha = Math.pow(clamp(1 - dRatio, 0, 1), 1.35);
      }

      const twinkle = 0.78 + 0.22 * Math.sin(this.elapsed * tp.twinkleSpeed + tp.twinklePhase);
      const finalAlpha = clamp(alpha * twinkle, 0, 1);
      if (finalAlpha <= 0.02) continue;

      // Soft colored additive halo
      const sprite = this.getGlowSprite(tp.color);
      const haloSize = tp.size * (tp.age < tp.holdEndTime ? 4.4 : 3.6);
      txCtx.globalAlpha = finalAlpha * 0.62;
      txCtx.drawImage(sprite, tp.x - haloSize / 2, tp.y - haloSize / 2, haloSize, haloSize);

      // Sharp luminous white-hot bead center (essential for crisp Chinese strokes!)
      txCtx.globalAlpha = finalAlpha;
      txCtx.fillStyle = `rgba(255, 252, 240, 0.96)`;
      txCtx.beginPath();
      txCtx.arc(tp.x, tp.y, tp.size * 0.56, 0, Math.PI * 2);
      txCtx.fill();
    }
    txCtx.globalAlpha = 1;

    // 7. Composite sky fireworks onto main canvas
    ctx.globalCompositeOperation = 'screen';
    ctx.drawImage(this.trailsCanvas, 0, 0, w, h);
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(this.textCanvas, 0, 0, w, h);

    // 8. Real-time rippling lake reflection on Taichung Park water (y >= horizonY)!
    const waterH = Math.max(10, h - horizonY);
    const rw = this.reflectCanvas.width;
    const rh = this.reflectCanvas.height;
    const rctx = this.reflectCtx;

    // Combine sky trails + crisp text into a softly scaled inverted reflection source
    rctx.clearRect(0, 0, rw, rh);
    rctx.save();
    rctx.translate(0, rh);
    rctx.scale(1, -1);
    const sourceH = Math.min(horizonY, h * 0.64);
    rctx.globalCompositeOperation = 'source-over';
    rctx.drawImage(this.trailsCanvas, 0, 0, this.trailsCanvas.width, (sourceH / h) * this.trailsCanvas.height, 0, 0, rw, rh);
    rctx.globalCompositeOperation = 'lighter';
    rctx.drawImage(this.textCanvas, 0, 0, this.textCanvas.width, (sourceH / h) * this.textCanvas.height, 0, 0, rw, rh);
    rctx.restore();

    // Slice-by-slice sinusoidal water ripple mapping directly onto the lake surface!
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, horizonY, w, waterH);
    ctx.clip();
    ctx.globalCompositeOperation = 'screen';

    const sliceHeight = 3;
    const time = this.elapsed;
    for (let dy = 0; dy < waterH; dy += sliceHeight) {
      const progress = dy / waterH; // 0 at shoreline -> 1 at foreground
      const srcY = Math.floor(progress * (rh - 2));
      const srcH = Math.max(1, Math.ceil((sliceHeight / waterH) * rh) + 1);

      // Gentle liquid horizontal wave ripple increasing slightly toward foreground
      const waveAmp = 1.6 + progress * 9.5;
      const offsetX =
        Math.sin(dy * 0.14 - time * 2.4) * waveAmp +
        Math.sin(dy * 0.055 + time * 1.35) * (waveAmp * 0.45);

      // Strongest near the shoreline reflections, softly diffusing deeper into the lake
      const alpha = (0.58 * (1 - progress * 0.56)) * (0.9 + 0.1 * Math.sin(dy * 0.22 - time * 3.1));
      ctx.globalAlpha = clamp(alpha, 0.08, 0.62);
      ctx.drawImage(this.reflectCanvas, 0, srcY, rw, srcH, offsetX, horizonY + dy, w, sliceHeight + 0.6);
    }

    // Subtle horizontal shimmer highlight right along the lake surface edge
    ctx.globalAlpha = 1;
    const shoreShimmer = ctx.createLinearGradient(0, horizonY, 0, horizonY + 18);
    shoreShimmer.addColorStop(0, 'rgba(255, 224, 158, 0.14)');
    shoreShimmer.addColorStop(1, 'rgba(255, 224, 158, 0)');
    ctx.fillStyle = shoreShimmer;
    ctx.fillRect(0, horizonY, w, 18);

    ctx.restore();
    ctx.globalCompositeOperation = 'source-over';
  }

  public dispose(): void {
    this.disposed = true;
    this.audio.onBeat(null);
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.glowCache.clear();
  }
}
