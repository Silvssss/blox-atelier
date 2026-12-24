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
