import { Layer } from '../types';
import {
  TEMPLATE_HEIGHT,
  TEMPLATE_WIDTH,
  UV_FACES,
} from './robloxUV';
import { createBlankCanvas, createLayer } from './layerEngine';
import { hexToRgb } from './colorUtils';

export interface BuiltInSticker {
  id: string;
  name: string;
  category: string;
  svg: (primary: string, secondary: string) => string;
}

/**
 * 10 crisp built-in streetwear & gaming vector decals that color-adapt to user's active colors!
 */
export const BUILTIN_STICKERS: BuiltInSticker[] = [
  {
    id: 'cyber-bolt',
    name: 'Rayo Cyber',
    category: 'Streetwear',
    svg: (c1, c2) =>
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><path d="M74 8L24 72h34L44 120l60-68H68L74 8z" fill="${c1}" stroke="${c2}" stroke-width="6" stroke-linejoin="round"/></svg>`,
  },
  {
    id: 'y2k-star',
    name: 'Estrella Y2K',
    category: 'Y2K',
    svg: (c1, c2) =>
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><path d="M64 6C67 42 86 61 122 64C86 67 67 86 64 122C61 86 42 67 6 64C42 61 61 42 64 6Z" fill="${c1}" stroke="${c2}" stroke-width="5"/><circle cx="64" cy="64" r="10" fill="${c2}"/></svg>`,
  },
  {
    id: 'crown-vip',
    name: 'Corona VIP',
    category: 'Clásico',
    svg: (c1, c2) =>
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><path d="M16 96L10 38l30 24L64 24l24 38 30-24-6 58H16z" fill="${c1}" stroke="${c2}" stroke-width="6" stroke-linejoin="round"/><rect x="18" y="96" width="92" height="14" rx="4" fill="${c2}"/></svg>`,
  },
  {
    id: 'skull-street',
    name: 'Calavera Urbana',
    category: 'Streetwear',
    svg: (c1, c2) =>
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><path d="M64 14C34 14 18 34 18 58c0 16 8 28 18 34v18h56V92c10-6 18-18 18-34 0-24-16-44-46-44z" fill="${c1}" stroke="${c2}" stroke-width="5"/><circle cx="46" cy="58" r="11" fill="#0f172a"/><circle cx="82" cy="58" r="11" fill="#0f172a"/><path d="M58 80l6-10 6 10z" fill="#0f172a"/><path d="M48 96v14M64 96v14M80 96v14" stroke="#0f172a" stroke-width="5"/></svg>`,
  },
  {
    id: 'racing-flames',
    name: 'Llamas Racing',
    category: 'Y2K',
    svg: (c1, c2) =>
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><path d="M64 10c14 22 4 36 16 44 8-10 18-18 16-32 16 18 22 44 12 68-8 18-24 28-44 28S24 108 18 86C12 62 24 42 36 30c-2 14 6 20 12 22C44 36 52 20 64 10z" fill="${c1}" stroke="${c2}" stroke-width="5" stroke-linejoin="round"/><path d="M64 56c10 14 18 28 12 44-4 10-12 14-18 14-10 0-18-8-18-20 0-14 12-26 24-38z" fill="${c2}"/></svg>`,
  },
  {
    id: 'tech-barcode',
    name: 'Código Techwear',
    category: 'Techwear',
    svg: (c1, c2) =>
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><rect x="8" y="24" width="112" height="80" rx="6" fill="none" stroke="${c2}" stroke-width="4"/><g fill="${c1}"><rect x="18" y="34" width="6" height="44"/><rect x="28" y="34" width="3" height="44"/><rect x="35" y="34" width="9" height="44"/><rect x="48" y="34" width="4" height="44"/><rect x="56" y="34" width="10" height="44"/><rect x="70" y="34" width="3" height="44"/><rect x="77" y="34" width="7" height="44"/><rect x="88" y="34" width="4" height="44"/><rect x="96" y="34" width="12" height="44"/></g><text x="64" y="96" font-family="monospace" font-size="13" font-weight="bold" fill="${c2}" text-anchor="middle">BLOX//2026</text></svg>`,
  },
  {
    id: 'pixel-heart',
    name: 'Corazón Pixel',
    category: 'Gaming',
    svg: (c1, c2) =>
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" shape-rendering="crispEdges"><path d="M24 24h24v16h16v-16h24v16h16v32H88v16H72v16H56V88H40V72H24V40h0z" fill="${c1}" stroke="${c2}" stroke-width="6"/><rect x="36" y="38" width="12" height="12" fill="${c2}"/></svg>`,
  },
  {
    id: 'saturn-planet',
    name: 'Saturno Cosmic',
    category: 'Y2K',
    svg: (c1, c2) =>
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><circle cx="64" cy="64" r="30" fill="${c1}" stroke="${c2}" stroke-width="5"/><ellipse cx="64" cy="64" rx="56" ry="16" transform="rotate(-22 64 64)" fill="none" stroke="${c2}" stroke-width="7"/></svg>`,
  },
  {
    id: 'angel-wings',
    name: 'Alas Espalda',
    category: 'Streetwear',
    svg: (c1, c2) =>
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><path d="M58 64C44 36 16 24 8 28c6 14 14 20 26 26-14 2-20 8-24 14 12 4 22 4 32 4-10 8-14 16-14 24 14-4 26-14 30-32z" fill="${c1}" stroke="${c2}" stroke-width="4" stroke-linejoin="round"/><path d="M70 64c14-28 42-40 50-36-6 14-14 20-26 26 14 2 20 8 24 14-12 4-22 4-32 4 10 8 14 16 14 24-14-4-26-14-30-32z" fill="${c1}" stroke="${c2}" stroke-width="4" stroke-linejoin="round"/></svg>`,
  },
  {
    id: 'varsity-shield',
    name: 'Escudo Varsity',
    category: 'Universitario',
    svg: (c1, c2) =>
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><path d="M20 18h88v46c0 28-20 44-44 52-24-8-44-24-44-52V18z" fill="${c1}" stroke="${c2}" stroke-width="7" stroke-linejoin="round"/><path d="M64 34l8 16 18 3-13 12 3 18-16-8-16 8 3-18-13-12 18-3z" fill="${c2}"/></svg>`,
  },
];

export function stickerToDataUrl(
  sticker: BuiltInSticker,
  primaryHex: string,
  secondaryHex: string
): string {
  const raw = sticker.svg(primaryHex, secondaryHex);
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(raw);
}

/**
 * Layer FX: Add crisp pixel outline around opaque shapes on the active layer.
 */
export function applyOutlineFxToCanvas(
  canvas: HTMLCanvasElement,
  outlineHex: string,
  thickness = 2
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const src = ctx.getImageData(0, 0, TEMPLATE_WIDTH, TEMPLATE_HEIGHT);
  const out = new ImageData(
    new Uint8ClampedArray(src.data),
    TEMPLATE_WIDTH,
    TEMPLATE_HEIGHT
  );
  const rgb = hexToRgb(outlineHex);
  const w = TEMPLATE_WIDTH;
  const h = TEMPLATE_HEIGHT;
  const d = src.data;
  const od = out.data;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      if (d[idx + 3] > 40) continue; // Already painted pixel

      let nearOpaque = false;
      for (let dy = -thickness; dy <= thickness && !nearOpaque; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= h) continue;
        for (let dx = -thickness; dx <= thickness; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= w) continue;
          if (dx * dx + dy * dy > thickness * thickness + 1) continue;
          if (d[(ny * w + nx) * 4 + 3] > 80) {
            nearOpaque = true;
            break;
          }
        }
      }

      if (nearOpaque) {
        od[idx] = rgb.r;
        od[idx + 1] = rgb.g;
        od[idx + 2] = rgb.b;
        od[idx + 3] = 255;
      }
    }
  }
  ctx.putImageData(out, 0, 0);
}

/**
 * Layer FX: Vintage / Streetwear Distressed Grunge speckles & fade.
 */
export function applyVintageGrungeFx(canvas: HTMLCanvasElement, strength = 0.35) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const img = ctx.getImageData(0, 0, TEMPLATE_WIDTH, TEMPLATE_HEIGHT);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 20) continue;
    const px = (i / 4) % TEMPLATE_WIDTH;
    const py = Math.floor(i / 4 / TEMPLATE_WIDTH);
    const n1 = Math.abs(Math.sin(px * 12.9898 + py * 78.233) * 43758.5453) % 1;
    const n2 = Math.abs(Math.sin(px * 0.14 + py * 0.21) * 19.3) % 1;
    if (n1 > 1 - strength * 0.28 && n2 > 0.45) {
      const lift = 36 + n1 * 45;
      d[i] = Math.min(255, d[i] + lift);
      d[i + 1] = Math.min(255, d[i + 1] + lift);
      d[i + 2] = Math.min(255, d[i + 2] + lift);
    } else if (n1 < strength * 0.16) {
      d[i] = Math.max(0, d[i] - 28);
      d[i + 1] = Math.max(0, d[i + 1] - 28);
      d[i + 2] = Math.max(0, d[i + 2] - 28);
    }
  }
  ctx.putImageData(img, 0, 0);
}

/**
 * Layer FX: Soft Drop Shadow behind painted strokes on a layer.
 */
export function applyDropShadowFx(canvas: HTMLCanvasElement) {
  const temp = createBlankCanvas();
  temp.getContext('2d')!.drawImage(canvas, 0, 0);
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, TEMPLATE_WIDTH, TEMPLATE_HEIGHT);
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
  ctx.shadowBlur = 6;
  ctx.shadowOffsetX = 2;
  ctx.shadowOffsetY = 3;
  ctx.drawImage(temp, 0, 0);
  ctx.restore();
}

/**
 * Layer FX: Invert RGB colors of painted pixels on a layer.
 */
export function applyInvertColorsFx(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const img = ctx.getImageData(0, 0, TEMPLATE_WIDTH, TEMPLATE_HEIGHT);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    d[i] = 255 - d[i];
    d[i + 1] = 255 - d[i + 1];
    d[i + 2] = 255 - d[i + 2];
  }
  ctx.putImageData(img, 0, 0);
}

/**
 * Layer FX: Flip each UV face horizontally inside the active layer.
 */
export function flipLayerFacesHorizontally(canvas: HTMLCanvasElement) {
  const temp = createBlankCanvas();
  temp.getContext('2d')!.drawImage(canvas, 0, 0);
  const ctx = canvas.getContext('2d')!;
  for (const f of UV_FACES) {
    ctx.save();
    ctx.clearRect(f.x, f.y, f.w, f.h);
    ctx.translate(f.x + f.w, f.y);
    ctx.scale(-1, 1);
    ctx.drawImage(temp, f.x, f.y, f.w, f.h, 0, 0, f.w, f.h);
    ctx.restore();
  }
}

/**
 * Merge all visible layers into one single raster layer.
 */
export function mergeVisibleLayersToNew(layers: Layer[]): Layer {
  const merged = createLayer('Capas Combinadas');
  const ctx = merged.canvas.getContext('2d')!;
  const temp = createBlankCanvas();
  const tctx = temp.getContext('2d')!;

  for (let i = 0; i < layers.length; i++) {
    const l = layers[i];
    if (!l.visible || l.opacity <= 0) continue;
    if (l.clipToBelow && i > 0) {
      tctx.clearRect(0, 0, TEMPLATE_WIDTH, TEMPLATE_HEIGHT);
      tctx.globalCompositeOperation = 'source-over';
      tctx.drawImage(merged.canvas, 0, 0);
      tctx.globalCompositeOperation = 'source-in';
      tctx.drawImage(l.canvas, 0, 0);
      ctx.save();
      ctx.globalAlpha = l.opacity;
      ctx.globalCompositeOperation = l.blendMode;
      ctx.drawImage(temp, 0, 0);
      ctx.restore();
    } else {
      ctx.save();
      ctx.globalAlpha = l.opacity;
      ctx.globalCompositeOperation = l.blendMode;
      ctx.drawImage(l.canvas, 0, 0);
      ctx.restore();
    }
  }
  return merged;
}

/**
 * Create a watermarked 585x559 preview PNG so creators can share templates safely on Discord/Twitter without theft.
 */
export function buildWatermarkedPreviewCanvas(
  sourceCanvas: HTMLCanvasElement,
  watermarkText = 'BLOXATELIER PREVIEW'
): HTMLCanvasElement {
  const out = createBlankCanvas();
  const ctx = out.getContext('2d')!;
  ctx.fillStyle = '#111419';
  ctx.fillRect(0, 0, TEMPLATE_WIDTH, TEMPLATE_HEIGHT);
  ctx.drawImage(sourceCanvas, 0, 0);

  ctx.save();
  ctx.translate(TEMPLATE_WIDTH / 2, TEMPLATE_HEIGHT / 2);
  ctx.rotate(-Math.PI / 6);
  ctx.font = '700 22px "Space Grotesk", sans-serif';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.textAlign = 'center';
  for (let y = -420; y <= 420; y += 92) {
    for (let x = -420; x <= 420; x += 270) {
      ctx.fillText(watermarkText, x, y);
    }
  }
  ctx.restore();
  return out;
}

/**
 * Generate a 1000x1000 HD Promo Showcase Card featuring the 3D avatar render + title + Roblox badge!
 */
export function buildPromoShowcaseCard(
  avatarDataUrl: string,
  title: string,
  subtitle = 'BloxAtelier Studio · 2D Classic Outfit'
): Promise<string> {
  return new Promise((resolve) => {
    const c = document.createElement('canvas');
    c.width = 1000;
    c.height = 1000;
    const ctx = c.getContext('2d')!;

    // Sleek studio radial backdrop
    const bg = ctx.createRadialGradient(500, 420, 40, 500, 500, 680);
    bg.addColorStop(0, '#1f2937');
    bg.addColorStop(0.65, '#11161e');
    bg.addColorStop(1, '#090c10');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 1000, 1000);

    // Subtle geometric accent framing
    ctx.strokeStyle = 'rgba(14, 165, 233, 0.35)';
    ctx.lineWidth = 3;
    ctx.strokeRect(36, 36, 928, 928);

    // Corner badges
    ctx.fillStyle = 'rgba(14, 165, 233, 0.16)';
    ctx.fillRect(62, 62, 230, 38);
    ctx.fillStyle = '#38bdf8';
    ctx.font = '700 17px "JetBrains Mono", monospace';
    ctx.fillText('ROBLOX 585×559', 82, 87);

    const img = new Image();
    img.onload = () => {
      // Fit 3D avatar nicely centered
      const maxH = 720;
      const scale = Math.min(820 / img.width, maxH / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      ctx.drawImage(img, (1000 - dw) / 2, 100 + (maxH - dh) / 2, dw, dh);

      // Bottom title banner
      const grad = ctx.createLinearGradient(0, 760, 0, 1000);
      grad.addColorStop(0, 'rgba(9,12,16,0)');
      grad.addColorStop(0.5, 'rgba(9,12,16,0.86)');
      grad.addColorStop(1, 'rgba(9,12,16,0.98)');
      ctx.fillStyle = grad;
      ctx.fillRect(38, 760, 924, 202);

      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 46px "Space Grotesk", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(title.toUpperCase(), 500, 882);

      ctx.fillStyle = '#94a3b8';
      ctx.font = '500 20px "Inter", sans-serif';
      ctx.fillText(subtitle, 500, 922);

      resolve(c.toDataURL('image/png'));
    };
    img.onerror = () => resolve(avatarDataUrl);
    img.src = avatarDataUrl;
  });
}

// =============================================================================
// PAINT.NET-STYLE RASTER ADJUSTMENTS, FILTERS, CLONE STAMP, BLUR BRUSH & WAND
// =============================================================================

export interface PixelSelectionMask {
  mask: Uint8Array; // length TEMPLATE_WIDTH * TEMPLATE_HEIGHT (1 = selected, 0 = unselected)
  bounds: { x: number; y: number; w: number; h: number };
}

/**
 * Paint.NET Brightness (-100..100) & Contrast (-100..100) adjustment!
 * Respects an optional selection mask so you can brighten/contrast ONLY the selected zone.
 */
export function applyBrightnessContrastFx(
  canvas: HTMLCanvasElement,
  brightness: number,
  contrast: number,
  selectionMask?: Uint8Array | null
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const img = ctx.getImageData(0, 0, TEMPLATE_WIDTH, TEMPLATE_HEIGHT);
  const d = img.data;
  const bOff = (brightness / 100) * 110;
  const cVal = (contrast / 100) * 255;
  const cFactor = (259 * (cVal + 255)) / (255 * (259 - cVal));

  for (let p = 0; p < TEMPLATE_WIDTH * TEMPLATE_HEIGHT; p++) {
    if (selectionMask && !selectionMask[p]) continue;
    const i = p * 4;
    if (d[i + 3] === 0) continue;
    for (let c = 0; c < 3; c++) {
      let v = d[i + c] + bOff;
      v = cFactor * (v - 128) + 128;
      d[i + c] = Math.max(0, Math.min(255, Math.round(v)));
    }
  }
  ctx.putImageData(img, 0, 0);
}

/**
 * Paint.NET Gaussian-style separable Blur (radius 1..8 px) with alpha-premultiplication
 * so transparent edges never pick up dark halos!
 */
export function applyGaussianBlurFx(
  canvas: HTMLCanvasElement,
  radius = 2,
  selectionMask?: Uint8Array | null
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const r = Math.max(1, Math.min(8, Math.round(radius)));
  const w = TEMPLATE_WIDTH;
  const h = TEMPLATE_HEIGHT;
  const srcImg = ctx.getImageData(0, 0, w, h);
  const src = srcImg.data;
  const tmp = new Float32Array(src.length);
  const out = new Uint8ClampedArray(src);

  // Build triangular/Gaussian weights
  const weights: number[] = [];
  let wTotal = 0;
  const sigma = Math.max(0.8, r * 0.55);
  for (let k = -r; k <= r; k++) {
    const wt = Math.exp(-(k * k) / (2 * sigma * sigma));
    weights.push(wt);
    wTotal += wt;
  }
  for (let k = 0; k < weights.length; k++) weights[k] /= wTotal;

  // Horizontal pass (premultiplied RGB)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let pr = 0,
        pg = 0,
        pb = 0,
        pa = 0;
      for (let k = -r; k <= r; k++) {
        const sx = Math.max(0, Math.min(w - 1, x + k));
        const si = (y * w + sx) * 4;
        const wt = weights[k + r];
        const a = src[si + 3] / 255;
        pr += src[si] * a * wt;
        pg += src[si + 1] * a * wt;
        pb += src[si + 2] * a * wt;
        pa += src[si + 3] * wt;
      }
      const di = (y * w + x) * 4;
      tmp[di] = pr;
      tmp[di + 1] = pg;
      tmp[di + 2] = pb;
      tmp[di + 3] = pa;
    }
  }

  // Vertical pass
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      if (selectionMask && !selectionMask[p]) continue;
      let pr = 0,
        pg = 0,
        pb = 0,
        pa = 0;
      for (let k = -r; k <= r; k++) {
        const sy = Math.max(0, Math.min(h - 1, y + k));
        const si = (sy * w + x) * 4;
        const wt = weights[k + r];
        pr += tmp[si] * wt;
        pg += tmp[si + 1] * wt;
        pb += tmp[si + 2] * wt;
        pa += tmp[si + 3] * wt;
      }
      const di = p * 4;
      if (pa < 2) {
        out[di] = out[di + 1] = out[di + 2] = out[di + 3] = 0;
      } else {
        const invA = 255 / pa;
        out[di] = Math.max(0, Math.min(255, Math.round(pr * invA)));
        out[di + 1] = Math.max(0, Math.min(255, Math.round(pg * invA)));
        out[di + 2] = Math.max(0, Math.min(255, Math.round(pb * invA)));
        out[di + 3] = Math.max(0, Math.min(255, Math.round(pa)));
      }
    }
  }

  ctx.putImageData(new ImageData(out, w, h), 0, 0);
}

/**
 * Paint.NET Sharpen / Wrinkle Detail Boost (amount 0.1..1.2).
 */
export function applySharpenFx(
  canvas: HTMLCanvasElement,
  amount = 0.55,
  selectionMask?: Uint8Array | null
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = TEMPLATE_WIDTH;
  const h = TEMPLATE_HEIGHT;
  const img = ctx.getImageData(0, 0, w, h);
  const src = new Uint8ClampedArray(img.data);
  const dst = img.data;

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const p = y * w + x;
      if (selectionMask && !selectionMask[p]) continue;
      const idx = p * 4;
      if (src[idx + 3] < 40) continue;
      for (let c = 0; c < 3; c++) {
        const center = src[idx + c];
        const avg =
          (src[((y - 1) * w + x) * 4 + c] +
            src[((y + 1) * w + x) * 4 + c] +
            src[(y * w + x - 1) * 4 + c] +
            src[(y * w + x + 1) * 4 + c]) *
          0.25;
        dst[idx + c] = Math.max(0, Math.min(255, Math.round(center + (center - avg) * amount)));
      }
    }
  }
  ctx.putImageData(img, 0, 0);
}

/**
 * Paint.NET Auto-Level (stretches luminance histogram gently to revive washed-out or dark scans).
 */
export function applyAutoLevelsFx(
  canvas: HTMLCanvasElement,
  selectionMask?: Uint8Array | null
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = TEMPLATE_WIDTH;
  const h = TEMPLATE_HEIGHT;
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;

  const lums: number[] = [];
  for (let p = 0; p < w * h; p++) {
    if (selectionMask && !selectionMask[p]) continue;
    const i = p * 4;
    if (d[i + 3] < 80) continue;
    lums.push(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
  }
  if (lums.length < 30) return;
  lums.sort((a, b) => a - b);
  const lo = lums[Math.floor(lums.length * 0.02)];
  const hi = lums[Math.min(lums.length - 1, Math.floor(lums.length * 0.98))];
  if (hi - lo < 12) return;

  const scale = 235 / (hi - lo);
  for (let p = 0; p < w * h; p++) {
    if (selectionMask && !selectionMask[p]) continue;
    const i = p * 4;
    if (d[i + 3] === 0) continue;
    for (let c = 0; c < 3; c++) {
      d[i + c] = Math.max(0, Math.min(255, Math.round((d[i + c] - lo) * scale + 8)));
    }
  }
  ctx.putImageData(img, 0, 0);
}

/**
 * Paint.NET Edge Feather / Anti-alias smooth pass for jagged cutout edges.
 */
export function applySmoothEdgesFx(
  canvas: HTMLCanvasElement,
  selectionMask?: Uint8Array | null
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = TEMPLATE_WIDTH;
  const h = TEMPLATE_HEIGHT;
  const img = ctx.getImageData(0, 0, w, h);
  const src = new Uint8ClampedArray(img.data);
  const dst = img.data;

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const p = y * w + x;
      if (selectionMask && !selectionMask[p]) continue;
      const i = p * 4;
      const aC = src[i + 3];
      let aMin = aC;
      let aMax = aC;
      let aSum = aC * 2;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const na = src[((y + dy) * w + (x + dx)) * 4 + 3];
          if (na < aMin) aMin = na;
          if (na > aMax) aMax = na;
          aSum += na;
        }
      }
      // Only smooth pixels along alpha boundaries (keeps interior details 100% sharp!)
      if (aMax - aMin > 45) {
        dst[i + 3] = Math.round(aSum / 10);
      }
    }
  }
  ctx.putImageData(img, 0, 0);
}

/**
 * Paint.NET Clone Stamp stroke: copies textured pixels seamlessly from (srcX, srcY) offset into targetCanvas!
 */
export function applyCloneStampSegment(
  targetCanvas: HTMLCanvasElement,
  sourceCanvas: HTMLCanvasElement,
  offsetX: number,
  offsetY: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  size: number,
  opacity: number
) {
  const ctx = targetCanvas.getContext('2d');
  if (!ctx) return;
  const radius = Math.max(2, size / 2);
  const dist = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.max(1, Math.ceil(dist / Math.max(1, radius * 0.35)));

  const stamp = document.createElement('canvas');
  const dSize = Math.ceil(radius * 2 + 2);
  stamp.width = dSize;
  stamp.height = dSize;
  const sctx = stamp.getContext('2d')!;

  for (let s = 0; s <= steps; s++) {
    const t = steps === 0 ? 0 : s / steps;
    const cx = x0 + (x1 - x0) * t;
    const cy = y0 + (y1 - y0) * t;
    const sx = cx + offsetX;
    const sy = cy + offsetY;

    sctx.clearRect(0, 0, dSize, dSize);
    sctx.save();
    sctx.globalCompositeOperation = 'source-over';
    sctx.drawImage(
      sourceCanvas,
      sx - radius,
      sy - radius,
      radius * 2,
      radius * 2,
      1,
      1,
      radius * 2,
      radius * 2
    );
    // Soft circular brush mask so cloned textures blend seamlessly!
    sctx.globalCompositeOperation = 'destination-in';
    const grad = sctx.createRadialGradient(
      radius + 1,
      radius + 1,
      radius * 0.4,
      radius + 1,
      radius + 1,
      radius
    );
    grad.addColorStop(0, 'rgba(0,0,0,1)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    sctx.fillStyle = grad;
    sctx.fillRect(0, 0, dSize, dSize);
    sctx.restore();

    ctx.save();
    ctx.globalAlpha = opacity;
    ctx.drawImage(stamp, cx - radius - 1, cy - radius - 1);
    ctx.restore();
  }
}

/**
 * Paint.NET Local Blur / Soften Brush stroke for blending seams and rough edges!
 */
export function applyBlurBrushSegment(
  canvas: HTMLCanvasElement,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  size: number,
  opacity: number
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const radius = Math.max(3, Math.round(size / 2));
  const dist = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.max(1, Math.ceil(dist / Math.max(2, radius * 0.45)));

  const w = TEMPLATE_WIDTH;
  const h = TEMPLATE_HEIGHT;

  for (let s = 0; s <= steps; s++) {
    const t = steps === 0 ? 0 : s / steps;
    const cx = Math.round(x0 + (x1 - x0) * t);
    const cy = Math.round(y0 + (y1 - y0) * t);

    const bx0 = Math.max(1, cx - radius);
    const by0 = Math.max(1, cy - radius);
    const bx1 = Math.min(w - 2, cx + radius);
    const by1 = Math.min(h - 2, cy + radius);
    const bw = bx1 - bx0 + 1;
    const bh = by1 - by0 + 1;
    if (bw < 3 || bh < 3) continue;

    const patch = ctx.getImageData(bx0 - 1, by0 - 1, bw + 2, bh + 2);
    const src = new Uint8ClampedArray(patch.data);
    const dst = patch.data;
    const pw = bw + 2;
    const r2 = radius * radius;
    const blend = Math.max(0.15, Math.min(0.85, opacity * 0.65));

    for (let py = 1; py <= bh; py++) {
      const dy = by0 + py - 1 - cy;
      for (let px = 1; px <= bw; px++) {
        const dx = bx0 + px - 1 - cx;
        const d2 = dx * dx + dy * dy;
        if (d2 > r2) continue;
        const falloff = (1 - Math.sqrt(d2) / radius) * blend;
        const idx = (py * pw + px) * 4;
        if (src[idx + 3] < 8) continue;

        let r = 0,
          g = 0,
          b = 0,
          a = 0;
        for (let ky = -1; ky <= 1; ky++) {
          for (let kx = -1; kx <= 1; kx++) {
            const ki = ((py + ky) * pw + (px + kx)) * 4;
            r += src[ki];
            g += src[ki + 1];
            b += src[ki + 2];
            a += src[ki + 3];
          }
        }
        dst[idx] = Math.round(src[idx] * (1 - falloff) + (r / 9) * falloff);
        dst[idx + 1] = Math.round(src[idx + 1] * (1 - falloff) + (g / 9) * falloff);
        dst[idx + 2] = Math.round(src[idx + 2] * (1 - falloff) + (b / 9) * falloff);
        dst[idx + 3] = Math.round(src[idx + 3] * (1 - falloff) + (a / 9) * falloff);
      }
    }
    ctx.putImageData(patch, bx0 - 1, by0 - 1);
  }
}

/**
 * Paint.NET Magic Wand flood selection (tolerance 5..100) on the active layer!
 */
export function computeMagicWandMask(
  canvas: HTMLCanvasElement,
  startX: number,
  startY: number,
  tolerance = 28
): PixelSelectionMask | null {
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const w = TEMPLATE_WIDTH;
  const h = TEMPLATE_HEIGHT;
  const sx = Math.max(0, Math.min(w - 1, Math.floor(startX)));
  const sy = Math.max(0, Math.min(h - 1, Math.floor(startY)));
  const data = ctx.getImageData(0, 0, w, h).data;

  const si = (sy * w + sx) * 4;
  const tr = data[si];
  const tg = data[si + 1];
  const tb = data[si + 2];
  const ta = data[si + 3];

  const mask = new Uint8Array(w * h);
  const visited = new Uint8Array(w * h);
  const stack = new Int32Array(w * h);
  let sp = 0;
  const startIdx = sy * w + sx;
  stack[sp++] = startIdx;
  visited[startIdx] = 1;

  const tolSq = (tolerance * 2.55) * (tolerance * 2.55);
  let minX = sx,
    maxX = sx,
    minY = sy,
    maxY = sy;
  let count = 0;

  while (sp > 0) {
    const p = stack[--sp];
    const x = p % w;
    const y = (p - x) / w;
    const i = p * 4;

    const dr = data[i] - tr;
    const dg = data[i + 1] - tg;
    const db = data[i + 2] - tb;
    const da = data[i + 3] - ta;
    const distSq = dr * dr + dg * dg + db * db + da * da;
    if (distSq > tolSq) continue;

    mask[p] = 1;
    count++;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;

    if (x > 0 && !visited[p - 1]) {
      visited[p - 1] = 1;
      stack[sp++] = p - 1;
    }
    if (x + 1 < w && !visited[p + 1]) {
      visited[p + 1] = 1;
      stack[sp++] = p + 1;
    }
    if (y > 0 && !visited[p - w]) {
      visited[p - w] = 1;
      stack[sp++] = p - w;
    }
    if (y + 1 < h && !visited[p + w]) {
      visited[p + w] = 1;
      stack[sp++] = p + w;
    }
  }

  if (count === 0) return null;
  return {
    mask,
    bounds: { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 },
  };
}

/**
 * Rasterizes a polygon (Lasso) or rectangle into a PixelSelectionMask.
 */
export function buildPolygonSelectionMask(
  points: Array<{ x: number; y: number }>
): PixelSelectionMask | null {
  if (points.length < 3) return null;
  const w = TEMPLATE_WIDTH;
  const h = TEMPLATE_HEIGHT;
  const tmp = createBlankCanvas();
  const ctx = tmp.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) {
    ctx.lineTo(points[i].x, points[i].y);
  }
  ctx.closePath();
  ctx.fill();

  const d = ctx.getImageData(0, 0, w, h).data;
  const mask = new Uint8Array(w * h);
  let minX = w,
    minY = h,
    maxX = -1,
    maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      if (d[p * 4 + 3] > 127) {
        mask[p] = 1;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) return null;
  return {
    mask,
    bounds: { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 },
  };
}

export function buildRectSelectionMask(
  x: number,
  y: number,
  rw: number,
  rh: number
): PixelSelectionMask | null {
  const w = TEMPLATE_WIDTH;
  const h = TEMPLATE_HEIGHT;
  const x0 = Math.max(0, Math.min(w - 1, Math.floor(Math.min(x, x + rw))));
  const y0 = Math.max(0, Math.min(h - 1, Math.floor(Math.min(y, y + rh))));
  const x1 = Math.max(0, Math.min(w, Math.ceil(Math.max(x, x + rw))));
  const y1 = Math.max(0, Math.min(h, Math.ceil(Math.max(y, y + rh))));
  if (x1 - x0 < 2 || y1 - y0 < 2) return null;
  const mask = new Uint8Array(w * h);
  for (let py = y0; py < y1; py++) {
    for (let px = x0; px < x1; px++) {
      mask[py * w + px] = 1;
    }
  }
  return {
    mask,
    bounds: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 },
  };
}
