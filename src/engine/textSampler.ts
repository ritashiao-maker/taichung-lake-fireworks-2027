export interface SampledTextPoint {
  /** Normalized offset relative to the center of the text bounding box (in CSS px) */
  dx: number;
  dy: number;
  /** Normalized horizontal ratio [0..1] for smooth rainbow gradients */
  xRatio: number;
  /** Line index (0 or 1) */
  lineIndex: number;
  /** Relative distance from outer edge for staggered dissolve */
  edgeWeight: number;
}

export interface SampledTextLayout {
  points: SampledTextPoint[];
  lines: string[];
  width: number;
  height: number;
  fontSize: number;
}

/** Visual width estimate: CJK characters take ~1.8x ASCII width */
function getVisualWeight(ch: string): number {
  const code = ch.codePointAt(0) ?? 0;
  if (code === 32 || code === 12288) return 0.55;
  if (code > 0x2e80) return 1.85;
  if (/[A-Z0-9MW]/.test(ch)) return 1.1;
  return 0.82;
}

function getStringWeight(str: string): number {
  let sum = 0;
  for (const ch of str) sum += getVisualWeight(ch);
  return sum;
}

/**
 * Splits celebratory phrases cleanly so Traditional Chinese characters
 * stay large, centered, and easy to read in the night sky.
 * e.g. "2027 新年快樂" -> ["2027", "新年快樂"]
 */
function splitLinesSmart(raw: string): string[] {
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (!cleaned) return ['2027', '新年快樂'];

  // Explicit space splits nicely if there are 2 chunks (like "2027 新年快樂")
  const spaceParts = cleaned.split(' ').filter(Boolean);
  if (spaceParts.length === 2 && getStringWeight(cleaned) > 7.5) {
    return spaceParts;
  }
  if (spaceParts.length >= 3) {
    // Balance into 2 lines
    const half = getStringWeight(cleaned) / 2;
    let line1 = '';
    let line2 = '';
    let w1 = 0;
    for (const part of spaceParts) {
      const pw = getStringWeight(part);
      if (!line1 || Math.abs(w1 + pw - half) <= Math.abs(w1 - half)) {
        line1 = line1 ? `${line1} ${part}` : part;
        w1 += pw + 0.55;
      } else {
        line2 = line2 ? `${line2} ${part}` : part;
      }
    }
    return line2 ? [line1, line2] : [line1];
  }

  // Long single unbroken string (e.g. "祝大家新年快樂平安") -> split into 2 lines
  const chars = Array.from(cleaned);
  const totalWeight = getStringWeight(cleaned);
  if (chars.length >= 5 && totalWeight > 9.5) {
    const target = totalWeight / 2;
    let acc = 0;
    let splitIdx = Math.ceil(chars.length / 2);
    let bestDiff = Infinity;
    for (let i = 1; i < chars.length; i++) {
      acc += getVisualWeight(chars[i - 1]);
      const diff = Math.abs(acc - target);
      if (diff < bestDiff) {
        bestDiff = diff;
        splitIdx = i;
      }
    }
    return [chars.slice(0, splitIdx).join('').trim(), chars.slice(splitIdx).join('').trim()];
  }

  return [cleaned];
}

const TEXT_FONT_STACK = '"Noto Sans TC", "PingFang TC", "Microsoft JhengHei", "Heiti TC", sans-serif';

/**
 * Rasterizes the input string at crisp resolution and samples dense pixel coordinates
 * so even intricate Traditional Chinese characters (like 樂、福、慶、喜、繁) render unmistakably.
 */
export function sampleFireworkText(
  text: string,
  viewportWidth: number,
  skyHeight: number
): SampledTextLayout {
  const lines = splitLinesSmart(text);
  const isMobile = viewportWidth < 640;

  // Target canvas box in CSS pixels strictly inside the clear sky above the lake & pavilion roof
  const maxWidth = Math.min(viewportWidth * (isMobile ? 0.9 : 0.72), 980);
  const maxHeight = Math.min(skyHeight * (lines.length > 1 ? 0.74 : 0.56), isMobile ? 260 : 340);

  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) {
    return { points: [], lines, width: 0, height: 0, fontSize: 64 };
  }

  // Binary-search largest legible font size that fits within (maxWidth x maxHeight)
  let fontSize = lines.length > 1 ? 150 : 185;
  const minFontSize = isMobile ? 38 : 54;
  const lineGapRatio = 1.24;

  const fitsBox = (size: number) => {
    mCtx.font = `700 ${size}px ${TEXT_FONT_STACK}`;
    let widest = 0;
    for (const line of lines) {
      const w = mCtx.measureText(line).width;
      if (w > widest) widest = w;
    }
    const totalH = size * (1 + (lines.length - 1) * lineGapRatio);
    return widest <= maxWidth && totalH <= maxHeight;
  };

  while (fontSize > minFontSize && !fitsBox(fontSize)) {
    fontSize -= 4;
  }

  // Slight generous letter-spacing helps intricate CJK strokes breathe in fireworks!
  const charGap = Math.round(fontSize * (lines.length > 1 ? 0.08 : 0.1));

  const drawLineWithGap = (ctx: CanvasRenderingContext2D, line: string, cx: number, cy: number) => {
    const chars = Array.from(line);
    const widths = chars.map((ch) => ctx.measureText(ch).width);
    const totalW = widths.reduce((a, b) => a + b, 0) + Math.max(0, chars.length - 1) * charGap;
    let x = cx - totalW / 2;
    for (let i = 0; i < chars.length; i++) {
      ctx.fillText(chars[i], x + widths[i] / 2, cy);
      x += widths[i] + charGap;
    }
    return totalW;
  };

  // Compute exact raster dimensions
  mCtx.font = `700 ${fontSize}px ${TEXT_FONT_STACK}`;
  let widestLine = 0;
  for (const line of lines) {
    const chars = Array.from(line);
    const w =
      chars.reduce((acc, ch) => acc + mCtx.measureText(ch).width, 0) +
      Math.max(0, chars.length - 1) * charGap;
    if (w > widestLine) widestLine = w;
  }

  // Scale down font slightly if charGap pushed width over maxWidth
  if (widestLine > maxWidth && widestLine > 0) {
    const ratio = maxWidth / widestLine;
    fontSize = Math.max(minFontSize, Math.floor(fontSize * ratio));
  }

  const padding = Math.ceil(fontSize * 0.25);
  const lineHeight = fontSize * lineGapRatio;
  const totalHeight = fontSize + (lines.length - 1) * lineHeight;
  const canvasW = Math.ceil(Math.min(maxWidth * 1.08, widestLine + padding * 2 + fontSize * 0.2));
  const canvasH = Math.ceil(totalHeight + padding * 2);

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(120, canvasW);
  canvas.height = Math.max(80, canvasH);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return { points: [], lines, width: canvasW, height: canvasH, fontSize };
  }

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // Weight 700 keeps crisp inner counters for dense Traditional Chinese glyphs (樂/福/慶/喜)
  ctx.font = `700 ${fontSize}px ${TEXT_FONT_STACK}`;

  const startY = canvas.height / 2 - ((lines.length - 1) * lineHeight) / 2;
  const lineTopBoundaries: number[] = [];

  for (let i = 0; i < lines.length; i++) {
    const ly = startY + i * lineHeight;
    lineTopBoundaries.push(ly);
    drawLineWithGap(ctx, lines[i], canvas.width / 2, ly);
  }

  const img = ctx.getImageData(0, 0, canvas.width, canvas.height).data;

  // Target particle budget balanced for razor-sharp Chinese legibility AND silky 60fps
  const targetMaxParticles = isMobile ? 1450 : 2350;
  let step = isMobile ? 3 : 3;

  const collectAtStep = (s: number): SampledTextPoint[] => {
    const pts: SampledTextPoint[] = [];
    const halfW = canvas.width / 2;
    const halfH = canvas.height / 2;
    let minX = canvas.width;
    let maxX = 0;

    for (let y = 0; y < canvas.height; y += s) {
      for (let x = 0; x < canvas.width; x += s) {
        const alpha = img[(y * canvas.width + x) * 4 + 3];
        if (alpha > 155) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          let lineIndex = 0;
          if (lines.length > 1) {
            let bestDist = Infinity;
            for (let li = 0; li < lineTopBoundaries.length; li++) {
              const d = Math.abs(y - lineTopBoundaries[li]);
              if (d < bestDist) {
                bestDist = d;
                lineIndex = li;
              }
            }
          }
          pts.push({
            dx: x - halfW,
            dy: y - halfH,
            xRatio: 0,
            lineIndex,
            edgeWeight: 0,
          });
        }
      }
    }

    const spanX = Math.max(1, maxX - minX);
    const maxDist = Math.hypot(halfW, halfH) || 1;
    for (const p of pts) {
      p.xRatio = (p.dx + halfW - minX) / spanX;
      p.edgeWeight = Math.min(1, Math.hypot(p.dx, p.dy) / maxDist);
    }
    return pts;
  };

  let points = collectAtStep(step);
  while (points.length > targetMaxParticles && step < 7) {
    step += 1;
    points = collectAtStep(step);
  }

  // If very short word (e.g. "2027" or "福") had sparse sampling, tighten step for extra richness
  if (points.length < 700 && step > 2) {
    const finer = collectAtStep(step - 1);
    if (finer.length <= targetMaxParticles * 1.1) {
      points = finer;
    }
  }

  return {
    points,
    lines,
    width: canvas.width,
    height: canvas.height,
    fontSize,
  };
}
