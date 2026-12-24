export interface RGB {
  r: number;
  g: number;
  b: number;
}

export interface HSL {
  h: number; // 0..360
  s: number; // 0..100
  l: number; // 0..100
}

export function hexToRgb(hex: string): RGB {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const num = parseInt(full, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((x) => x.toString(16).padStart(2, '0'))
      .join('')
  );
}

export function rgbToHsl(r: number, g: number, b: number): HSL {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      case bn:
        h = (rn - gn) / d + 4;
        break;
    }
    h *= 60;
  }

  return { h, s: s * 100, l: l * 100 };
}

export function hslToRgb(h: number, s: number, l: number): RGB {
  const hn = ((h % 360) + 360) % 360;
  const sn = Math.max(0, Math.min(100, s)) / 100;
  const ln = Math.max(0, Math.min(100, l)) / 100;

  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = ln - c / 2;

  let r1 = 0,
    g1 = 0,
    b1 = 0;
  if (hn < 60) [r1, g1, b1] = [c, x, 0];
  else if (hn < 120) [r1, g1, b1] = [x, c, 0];
  else if (hn < 180) [r1, g1, b1] = [0, c, x];
  else if (hn < 240) [r1, g1, b1] = [0, x, c];
  else if (hn < 300) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];

  return {
    r: Math.round((r1 + m) * 255),
    g: Math.round((g1 + m) * 255),
    b: Math.round((b1 + m) * 255),
  };
}

export function getColorHarmonies(hex: string) {
  const { r, g, b } = hexToRgb(hex);
  const { h, s, l } = rgbToHsl(r, g, b);
  const toHex = (dh: number, ds = 0, dl = 0) => {
    const rgb = hslToRgb(h + dh, Math.max(5, Math.min(100, s + ds)), Math.max(8, Math.min(92, l + dl)));
    return rgbToHex(rgb.r, rgb.g, rgb.b);
  };

  return {
    complementary: [hex, toHex(180), toHex(180, -10, 15), toHex(0, -15, -18)],
    analogous: [toHex(-30), hex, toHex(30), toHex(60, -10, 8)],
    triadic: [hex, toHex(120), toHex(240), toHex(0, -25, 22)],
    shades: [toHex(0, 0, -28), toHex(0, 0, -14), hex, toHex(0, 0, 14), toHex(0, 0, 28)],
  };
}

/**
 * Shift Hue, Saturation, and Lightness of a layer canvas in-place (preserving alpha and shading).
 */
export function applyHslShiftToCanvas(
  canvas: HTMLCanvasElement,
  hueDelta: number,
  satDelta: number,
  lightDelta: number
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    const hsl = rgbToHsl(d[i], d[i + 1], d[i + 2]);
    const rgb = hslToRgb(
      hsl.h + hueDelta,
      Math.max(0, Math.min(100, hsl.s + satDelta)),
      Math.max(0, Math.min(100, hsl.l + lightDelta))
    );
    d[i] = rgb.r;
    d[i + 1] = rgb.g;
    d[i + 2] = rgb.b;
  }
  ctx.putImageData(img, 0, 0);
}

/**
 * Remove solid/white background from an imported decal/sticker image using flood-fill from corners.
 */
export function removeSolidBackgroundFromImage(
  imgEl: HTMLImageElement,
  tolerance = 36
): string {
  const c = document.createElement('canvas');
  c.width = imgEl.naturalWidth || imgEl.width;
  c.height = imgEl.naturalHeight || imgEl.height;
  const ctx = c.getContext('2d');
  if (!ctx) return imgEl.src;
  ctx.drawImage(imgEl, 0, 0);

  const imgData = ctx.getImageData(0, 0, c.width, c.height);
  const data = imgData.data;
  const w = c.width;
  const h = c.height;

  // Sample top-left pixel as background color
  const bgR = data[0];
  const bgG = data[1];
  const bgB = data[2];
  const bgA = data[3];
  if (bgA < 10) return c.toDataURL('image/png');

  const visited = new Uint8Array(w * h);
  const queue: number[] = [];

  const tryPush = (x: number, y: number) => {
    const idx = y * w + x;
    if (visited[idx]) return;
    const p = idx * 4;
    const dist =
      Math.abs(data[p] - bgR) +
      Math.abs(data[p + 1] - bgG) +
      Math.abs(data[p + 2] - bgB);
    if (dist <= tolerance * 3) {
      visited[idx] = 1;
      queue.push(idx);
    }
  };

  for (let x = 0; x < w; x++) {
    tryPush(x, 0);
    tryPush(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    tryPush(0, y);
    tryPush(w - 1, y);
  }

  let head = 0;
  while (head < queue.length) {
    const idx = queue[head++];
    const p = idx * 4;
    data[p + 3] = 0;
    const x = idx % w;
    const y = (idx - x) / w;
    if (x > 0) tryPush(x - 1, y);
    if (x < w - 1) tryPush(x + 1, y);
    if (y > 0) tryPush(x, y - 1);
    if (y < h - 1) tryPush(x, y + 1);
  }

  ctx.putImageData(imgData, 0, 0);
  return c.toDataURL('image/png');
}

export const CURATED_PALETTES: Array<{ name: string; colors: string[] }> = [
  {
    name: 'Streetwear Urbano',
    colors: ['#14161a', '#252a33', '#e2e8f0', '#0ea5e9', '#f97316', '#facc15'],
  },
  {
    name: 'Denim & Clásico',
    colors: ['#1e3a5f', '#2b548a', '#4d7cb8', '#c8a97e', '#8c5332', '#f1f5f9'],
  },
  {
    name: 'Táctico / Cargo',
    colors: ['#1c211d', '#3a4536', '#5c6b54', '#a3987a', '#d97706', '#0f172a'],
  },
  {
    name: 'Pastel Estético',
    colors: ['#f8fafc', '#fde68a', '#fbcfe8', '#bae6fd', '#bbf7d0', '#334155'],
  },
  {
    name: 'Varsity Retro',
    colors: ['#7f1d1d', '#b91c1c', '#fef3c7', '#1e293b', '#f59e0b', '#ffffff'],
  },
];

export const ROBLOX_SKIN_TONES: Array<{ name: string; hex: string }> = [
  { name: 'Clásico Amarillo', hex: '#f5cd30' },
  { name: 'Claro', hex: '#f2d3b3' },
  { name: 'Durazno', hex: '#e8b896' },
  { name: 'Canela', hex: '#c68c5c' },
  { name: 'Bronceado', hex: '#9c6239' },
  { name: 'Oscuro', hex: '#5c3824' },
  { name: 'Maniquí Neutro', hex: '#cbd5e1' },
];
