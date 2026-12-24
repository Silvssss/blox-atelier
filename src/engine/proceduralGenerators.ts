import { GarmentType, Layer } from '../types';
import {
  TEMPLATE_HEIGHT,
  TEMPLATE_WIDTH,
  UV_FACE_MAP,
  UV_FACES,
} from './robloxUV';
import { createLayer } from './layerEngine';
import { hexToRgb } from './colorUtils';

export type ShadingStyle = 'hoodie' | 'tshirt' | 'jacket' | 'denim' | 'cargo';
export type FabricStyle =
  | 'denim'
  | 'cotton'
  | 'plaid'
  | 'stripes'
  | 'camo'
  | 'carbon'
  | 'checker'
  | 'gradient';
export type StampStyle =
  | 'hoodie_cords'
  | 'kangaroo_pocket'
  | 'zipper'
  | 'polo_collar'
  | 'cuffs_hem'
  | 'varsity_stripes'
  | 'jeans_pockets'
  | 'belt_buckle'
  | 'cargo_pockets'
  | 'sneakers';
export type CutoutStyle =
  | 'neck_crew'
  | 'neck_v'
  | 'sleeves_short'
  | 'sleeves_none'
  | 'crop_top'
  | 'shorts'
  | 'ripped_knees';

/**
 * Generates a realistic Auto-Shading & Folds layer (Multiply, clipped to layers below).
 */
export function generateShadingLayer(
  style: ShadingStyle,
  intensity = 0.65
): Layer {
  const names: Record<ShadingStyle, string> = {
    hoodie: 'Sombreado · Hoodie',
    tshirt: 'Sombreado · Camiseta',
    jacket: 'Sombreado · Chaqueta',
    denim: 'Sombreado · Jeans',
    cargo: 'Sombreado · Cargo',
  };

  const layer = createLayer(names[style], {
    blendMode: 'multiply',
    opacity: intensity,
    clipToBelow: true,
  });
  const ctx = layer.canvas.getContext('2d')!;

  // Fill white base (neutral in multiply mode) inside every UV face
  ctx.fillStyle = '#ffffff';
  for (const f of UV_FACES) {
    ctx.fillRect(f.x, f.y, f.w, f.h);
  }

  const drawSoftFold = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    width: number,
    darkness: number
  ) => {
    ctx.save();
    ctx.lineCap = 'round';
    for (let pass = 3; pass >= 1; pass--) {
      ctx.strokeStyle = `rgba(18, 22, 32, ${(darkness / pass) * 0.45})`;
      ctx.lineWidth = width * pass * 0.7;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo(
        (x1 + x2) / 2,
        (y1 + y2) / 2 + width * 0.35,
        x2,
        y2
      );
      ctx.stroke();
    }
    ctx.restore();
  };

  // Ambient occlusion gradients on all 128-tall faces
  for (const f of UV_FACES) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(f.x, f.y, f.w, f.h);
    ctx.clip();

    // Vertical ambient light (slightly darker near bottom hem and very top crease)
    const vGrad = ctx.createLinearGradient(f.x, f.y, f.x, f.y + f.h);
    vGrad.addColorStop(0, 'rgba(30,36,48,0.22)');
    vGrad.addColorStop(0.14, 'rgba(255,255,255,0)');
    vGrad.addColorStop(0.8, 'rgba(255,255,255,0)');
    vGrad.addColorStop(1, 'rgba(15,20,30,0.34)');
    ctx.fillStyle = vGrad;
    ctx.fillRect(f.x, f.y, f.w, f.h);

    // Side cylindrical shading (gives 3D depth to flat Roblox cubes!)
    const hGrad = ctx.createLinearGradient(f.x, f.y, f.x + f.w, f.y);
    hGrad.addColorStop(0, 'rgba(20,24,35,0.20)');
    hGrad.addColorStop(0.18, 'rgba(255,255,255,0)');
    hGrad.addColorStop(0.82, 'rgba(255,255,255,0)');
    hGrad.addColorStop(1, 'rgba(20,24,35,0.20)');
    ctx.fillStyle = hGrad;
    ctx.fillRect(f.x, f.y, f.w, f.h);

    if (f.part === 'torso' && (f.side === 'FRONT' || f.side === 'BACK')) {
      if (style === 'hoodie') {
        // Deep diagonal drape folds near waist and chest
        drawSoftFold(f.x + 12, f.y + 38, f.x + 48, f.y + 58, 7, 0.42);
        drawSoftFold(f.x + f.w - 12, f.y + 42, f.x + f.w - 46, f.y + 62, 7, 0.42);
        drawSoftFold(f.x + 18, f.y + 92, f.x + 110, f.y + 98, 6, 0.48);
        drawSoftFold(f.x + 26, f.y + 108, f.x + 102, f.y + 112, 5, 0.45);
        // Underarm shadows
        drawSoftFold(f.x + 4, f.y + 12, f.x + 22, f.y + 44, 9, 0.45);
        drawSoftFold(f.x + f.w - 4, f.y + 12, f.x + f.w - 22, f.y + 44, 9, 0.45);
      } else if (style === 'tshirt') {
        drawSoftFold(f.x + 14, f.y + 52, f.x + 54, f.y + 62, 5, 0.28);
        drawSoftFold(f.x + f.w - 14, f.y + 58, f.x + f.w - 50, f.y + 72, 5, 0.28);
        drawSoftFold(f.x + 22, f.y + 102, f.x + 96, f.y + 108, 4, 0.32);
      } else if (style === 'jacket') {
        // Structured vertical panel seams
        ctx.strokeStyle = 'rgba(15,20,30,0.35)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(f.x + 28, f.y);
        ctx.lineTo(f.x + 28, f.y + f.h);
        ctx.moveTo(f.x + f.w - 28, f.y);
        ctx.lineTo(f.x + f.w - 28, f.y + f.h);
        ctx.stroke();
        drawSoftFold(f.x + 8, f.y + 84, f.x + 44, f.y + 94, 5, 0.32);
        drawSoftFold(f.x + f.w - 8, f.y + 84, f.x + f.w - 44, f.y + 94, 5, 0.32);
      } else if (style === 'denim' || style === 'cargo') {
        // Hip / crotch crease shadows
        drawSoftFold(f.x + 10, f.y + 88, f.x + 60, f.y + 114, 6, 0.38);
        drawSoftFold(f.x + f.w - 10, f.y + 88, f.x + f.w - 60, f.y + 114, 6, 0.38);
      }
    }

    // Limb creases (elbows for shirts, knees & ankles for pants)
    if (f.part !== 'torso' && f.h === 128) {
      if (style === 'hoodie' || style === 'cargo') {
        // Baggy creases at elbow/knee and cuff
        drawSoftFold(f.x + 6, f.y + 52, f.x + f.w - 6, f.y + 58, 5, 0.45);
        drawSoftFold(f.x + 8, f.y + 66, f.x + f.w - 8, f.y + 62, 5, 0.38);
        drawSoftFold(f.x + 6, f.y + 98, f.x + f.w - 6, f.y + 104, 5, 0.45);
        drawSoftFold(f.x + 6, f.y + 112, f.x + f.w - 6, f.y + 110, 4, 0.4);
      } else if (style === 'denim') {
        // Whiskers & knee bends
        drawSoftFold(f.x + 8, f.y + 18, f.x + f.w - 8, f.y + 24, 3, 0.34);
        drawSoftFold(f.x + 6, f.y + 58, f.x + f.w - 6, f.y + 64, 5, 0.42);
        drawSoftFold(f.x + 10, f.y + 72, f.x + f.w - 10, f.y + 68, 4, 0.34);
        drawSoftFold(f.x + 6, f.y + 104, f.x + f.w - 6, f.y + 108, 4, 0.38);
      } else {
        drawSoftFold(f.x + 8, f.y + 58, f.x + f.w - 8, f.y + 62, 4, 0.3);
        drawSoftFold(f.x + 8, f.y + 98, f.x + f.w - 8, f.y + 102, 4, 0.28);
      }
    }

    ctx.restore();
  }

  return layer;
}

/**
 * Draws a procedural fabric texture onto a target canvas inside the specified body part group.
 */
export function renderFabricTexture(
  canvas: HTMLCanvasElement,
  style: FabricStyle,
  primaryHex: string,
  secondaryHex: string,
  targetGroup: 'all' | 'torso' | 'limbs' = 'all'
) {
  const ctx = canvas.getContext('2d')!;
  const faces = UV_FACES.filter((f) => {
    if (targetGroup === 'all') return true;
    if (targetGroup === 'torso') return f.part === 'torso';
    return f.part !== 'torso';
  });

  const c1 = hexToRgb(primaryHex);
  const c2 = hexToRgb(secondaryHex);

  for (const f of faces) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(f.x, f.y, f.w, f.h);
    ctx.clip();

    if (style === 'gradient') {
      const g = ctx.createLinearGradient(f.x, f.y, f.x, f.y + f.h);
      g.addColorStop(0, primaryHex);
      g.addColorStop(1, secondaryHex);
      ctx.fillStyle = g;
      ctx.fillRect(f.x, f.y, f.w, f.h);
    } else if (style === 'stripes') {
      ctx.fillStyle = primaryHex;
      ctx.fillRect(f.x, f.y, f.w, f.h);
      ctx.fillStyle = secondaryHex;
      for (let x = f.x; x < f.x + f.w; x += 8) {
        ctx.fillRect(x, f.y, 2, f.h);
      }
    } else if (style === 'checker') {
      const sz = 12;
      for (let y = f.y; y < f.y + f.h; y += sz) {
        for (let x = f.x; x < f.x + f.w; x += sz) {
          const even = (Math.floor((x - f.x) / sz) + Math.floor((y - f.y) / sz)) % 2 === 0;
          ctx.fillStyle = even ? primaryHex : secondaryHex;
          ctx.fillRect(x, y, sz, sz);
        }
      }
    } else if (style === 'plaid') {
      ctx.fillStyle = primaryHex;
      ctx.fillRect(f.x, f.y, f.w, f.h);
      ctx.fillStyle = `rgba(${c2.r},${c2.g},${c2.b},0.55)`;
      for (let x = f.x; x < f.x + f.w; x += 24) {
        ctx.fillRect(x, f.y, 8, f.h);
        ctx.fillRect(x + 12, f.y, 2, f.h);
      }
      for (let y = f.y; y < f.y + f.h; y += 24) {
        ctx.fillRect(f.x, y, f.w, 8);
        ctx.fillRect(f.x, y + 12, f.w, 2);
      }
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      for (let x = f.x + 16; x < f.x + f.w; x += 24) ctx.fillRect(x, f.y, 1, f.h);
      for (let y = f.y + 16; y < f.y + f.h; y += 24) ctx.fillRect(f.x, y, f.w, 1);
    } else if (style === 'carbon') {
      ctx.fillStyle = primaryHex;
      ctx.fillRect(f.x, f.y, f.w, f.h);
      for (let y = f.y; y < f.y + f.h; y += 4) {
        for (let x = f.x; x < f.x + f.w; x += 6) {
          const offset = ((y - f.y) / 4) % 2 === 0 ? 0 : 3;
          ctx.fillStyle = secondaryHex;
          ctx.fillRect(x + offset, y, 3, 2);
          ctx.fillStyle = 'rgba(255,255,255,0.08)';
          ctx.fillRect(x + offset, y, 3, 1);
        }
      }
    } else if (style === 'camo') {
      ctx.fillStyle = primaryHex;
      ctx.fillRect(f.x, f.y, f.w, f.h);
      // Deterministic organic camo patches
      let seed = f.x * 31 + f.y * 17 + 13;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };
      const darkHex = `rgb(${Math.max(0, c1.r - 35)},${Math.max(0, c1.g - 35)},${Math.max(0, c1.b - 35)})`;
      const midHex = `rgb(${Math.round((c1.r + c2.r) / 2)},${Math.round((c1.g + c2.g) / 2)},${Math.round((c1.b + c2.b) / 2)})`;
      const tones = [secondaryHex, darkHex, midHex];
      for (let i = 0; i < 24; i++) {
        ctx.fillStyle = tones[i % tones.length];
        const cx = f.x + rand() * f.w;
        const cy = f.y + rand() * f.h;
        const rx = 8 + rand() * 18;
        const ry = 6 + rand() * 14;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (style === 'denim' || style === 'cotton') {
      // Pixel-level twill denim weave or soft cotton knit
      const img = ctx.createImageData(f.w, f.h);
      const d = img.data;
      for (let py = 0; py < f.h; py++) {
        for (let px = 0; px < f.w; px++) {
          const idx = (py * f.w + px) * 4;
          const noise = ((Math.sin((px + f.x) * 12.9898 + (py + f.y) * 78.233) * 43758.5453) % 1 + 1) % 1;
          let delta = 0;
          if (style === 'denim') {
            const twill = (px + py) % 4 === 0 ? 14 : (px + py) % 4 === 2 ? -10 : 0;
            const fadeCenter =
              f.h === 128 ? Math.max(0, 1 - Math.abs(px / f.w - 0.5) * 2.2) * 18 : 0;
            delta = twill + (noise - 0.5) * 16 + fadeCenter;
          } else {
            const knit = py % 2 === 0 ? 4 : -4;
            delta = knit + (noise - 0.5) * 10;
          }
          d[idx] = Math.max(0, Math.min(255, c1.r + delta));
          d[idx + 1] = Math.max(0, Math.min(255, c1.g + delta));
          d[idx + 2] = Math.max(0, Math.min(255, c1.b + delta));
          d[idx + 3] = 255;
        }
      }
      ctx.putImageData(img, f.x, f.y);
    }

    ctx.restore();
  }
}

/**
 * Stamps anatomically accurate, crisp clothing details onto a layer canvas.
 */
export function applyClothingStamp(
  canvas: HTMLCanvasElement,
  stamp: StampStyle,
  accentColor: string,
  secondaryColor = '#e2e8f0'
) {
  const ctx = canvas.getContext('2d')!;
  const tf = UV_FACE_MAP.torso_front;
  const tb = UV_FACE_MAP.torso_back;
  const tr = UV_FACE_MAP.torso_r;
  const tl = UV_FACE_MAP.torso_l;
  const tu = UV_FACE_MAP.torso_up;

  ctx.save();

  if (stamp === 'hoodie_cords') {
    // Draw hood resting on back of torso
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.moveTo(tb.x + 18, tb.y);
    ctx.quadraticCurveTo(tb.x + 64, tb.y + 48, tb.x + 110, tb.y);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(tb.x + 22, tb.y);
    ctx.quadraticCurveTo(tb.x + 64, tb.y + 42, tb.x + 106, tb.y);
    ctx.stroke();

    // Front collar overlap & metal eyelets
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(tf.x + 64, tf.y - 2, 26, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();

    // Eyelets
    for (const dx of [-11, 11]) {
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.arc(tf.x + 64 + dx, tf.y + 22, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(tf.x + 64 + dx, tf.y + 22, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Drawstrings with aglets
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(tf.x + 54, tf.y + 24);
    ctx.quadraticCurveTo(tf.x + 51, tf.y + 44, tf.x + 53, tf.y + 58);
    ctx.moveTo(tf.x + 76, tf.y + 24);
    ctx.quadraticCurveTo(tf.x + 79, tf.y + 42, tf.x + 77, tf.y + 56);
    ctx.stroke();

    ctx.strokeStyle = secondaryColor;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(tf.x + 53, tf.y + 23);
    ctx.quadraticCurveTo(tf.x + 50, tf.y + 43, tf.x + 52, tf.y + 57);
    ctx.moveTo(tf.x + 75, tf.y + 23);
    ctx.quadraticCurveTo(tf.x + 78, tf.y + 41, tf.x + 76, tf.y + 55);
    ctx.stroke();

    // Metallic aglets
    ctx.fillStyle = accentColor;
    ctx.fillRect(tf.x + 50.5, tf.y + 54, 3, 6);
    ctx.fillRect(tf.x + 74.5, tf.y + 52, 3, 6);
  } else if (stamp === 'kangaroo_pocket') {
    const px = tf.x + 22;
    const py = tf.y + 82;
    const pw = 84;
    const ph = 34;

    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.beginPath();
    ctx.moveTo(px + 12, py);
    ctx.lineTo(px + pw - 12, py);
    ctx.lineTo(px + pw, py + 15);
    ctx.lineTo(px + pw, py + ph);
    ctx.lineTo(px, py + ph);
    ctx.lineTo(px, py + 15);
    ctx.closePath();
    ctx.fill();

    // Stitching outline
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([3, 2]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Dark side openings
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(px + 12, py + 1);
    ctx.lineTo(px, py + 16);
    ctx.moveTo(px + pw - 12, py + 1);
    ctx.lineTo(px + pw, py + 16);
    ctx.stroke();
  } else if (stamp === 'zipper') {
    const cx = tf.x + 64;
    // Backing tape
    ctx.fillStyle = 'rgba(10,12,16,0.6)';
    ctx.fillRect(cx - 4, tf.y + 8, 8, tf.h - 8);
    // Metallic teeth
    ctx.fillStyle = secondaryColor;
    for (let y = tf.y + 10; y < tf.y + tf.h; y += 4) {
      ctx.fillRect(cx - 2.5, y, 2, 2);
      ctx.fillRect(cx + 0.5, y + 2, 2, 2);
    }
    // Pull tab
    ctx.fillStyle = accentColor;
    ctx.fillRect(cx - 3.5, tf.y + 18, 7, 6);
    ctx.fillRect(cx - 2, tf.y + 24, 4, 8);
  } else if (stamp === 'polo_collar') {
    const cx = tf.x + 64;
    // Collar flaps
    ctx.fillStyle = accentColor;
    ctx.beginPath();
    ctx.moveTo(cx - 26, tf.y);
    ctx.lineTo(cx, tf.y + 18);
    ctx.lineTo(cx - 18, tf.y + 26);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(cx + 26, tf.y);
    ctx.lineTo(cx, tf.y + 18);
    ctx.lineTo(cx + 18, tf.y + 26);
    ctx.closePath();
    ctx.fill();

    // Placket & 3 buttons
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(cx - 5, tf.y + 14, 10, 32);
    ctx.fillStyle = secondaryColor;
    for (const dy of [22, 31, 40]) {
      ctx.beginPath();
      ctx.arc(cx, tf.y + dy, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (stamp === 'cuffs_hem' || stamp === 'varsity_stripes') {
    const torsoBandFaces = [tr, tf, tl, tb];
    for (const f of torsoBandFaces) {
      // Bottom ribbed waist band
      ctx.fillStyle = accentColor;
      ctx.fillRect(f.x, f.y + f.h - 14, f.w, 14);
      if (stamp === 'varsity_stripes') {
        ctx.fillStyle = secondaryColor;
        ctx.fillRect(f.x, f.y + f.h - 10, f.w, 2.5);
        ctx.fillRect(f.x, f.y + f.h - 5, f.w, 2.5);
      } else {
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        for (let x = f.x + 2; x < f.x + f.w; x += 4) {
          ctx.fillRect(x, f.y + f.h - 14, 1.5, 14);
        }
      }
    }
    // Sleeve cuffs
    const armSideFaces = UV_FACES.filter(
      (f) => f.part !== 'torso' && f.h === 128
    );
    for (const f of armSideFaces) {
      ctx.fillStyle = accentColor;
      ctx.fillRect(f.x, f.y + f.h - 16, f.w, 16);
      if (stamp === 'varsity_stripes') {
        ctx.fillStyle = secondaryColor;
        ctx.fillRect(f.x, f.y + f.h - 12, f.w, 2.5);
        ctx.fillRect(f.x, f.y + f.h - 6, f.w, 2.5);
      } else {
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        for (let x = f.x + 2; x < f.x + f.w; x += 4) {
          ctx.fillRect(x, f.y + f.h - 16, 1.5, 16);
        }
      }
    }
  } else if (stamp === 'belt_buckle') {
    const bandFaces = [tr, tf, tl, tb];
    for (const f of bandFaces) {
      // Anatomically accurate waist band sits near bottom of torso (y + 92..106)
      ctx.fillStyle = '#18181b';
      ctx.fillRect(f.x, f.y + 92, f.w, 13);
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(f.x, f.y + 93, f.w, 2);
      // Belt loops
      ctx.fillStyle = accentColor;
      for (let x = f.x + 12; x < f.x + f.w - 8; x += 36) {
        ctx.fillRect(x, f.y + 90, 6, 17);
      }
    }
    // Metallic buckle on front center waist
    const cx = tf.x + 64;
    ctx.strokeStyle = secondaryColor;
    ctx.lineWidth = 3;
    ctx.strokeRect(cx - 10, tf.y + 92, 20, 13);
    ctx.fillStyle = secondaryColor;
    ctx.fillRect(cx - 1.5, tf.y + 92, 3, 13);
  } else if (stamp === 'jeans_pockets') {
    // Front fly + hip pockets at lower torso (y + 104..128) + upper leg pockets
    const cx = tf.x + 64;
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([3, 2]);
    // Fly J-stitch on lower torso
    ctx.beginPath();
    ctx.moveTo(cx, tf.y + 105);
    ctx.lineTo(cx, tf.y + 127);
    ctx.moveTo(cx + 8, tf.y + 105);
    ctx.lineTo(cx + 8, tf.y + 122);
    ctx.quadraticCurveTo(cx + 8, tf.y + 127, cx, tf.y + 127);
    ctx.stroke();

    // Hip front curved pockets
    ctx.beginPath();
    ctx.arc(tf.x + 2, tf.y + 106, 22, 0, Math.PI * 0.45);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(tf.x + tf.w - 2, tf.y + 106, 22, Math.PI * 0.55, Math.PI);
    ctx.stroke();

    // Back pockets on upper back legs (right_back & left_back)
    for (const id of ['right_back', 'left_back']) {
      const bf = UV_FACE_MAP[id];
      const px = bf.x + 12;
      const py = bf.y + 4;
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + 40, py);
      ctx.lineTo(px + 38, py + 24);
      ctx.lineTo(px + 20, py + 32);
      ctx.lineTo(px + 2, py + 24);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Copper rivets
    ctx.fillStyle = '#d97706';
    for (const [rx, ry] of [
      [tf.x + 22, tf.y + 109],
      [tf.x + tf.w - 22, tf.y + 109],
    ]) {
      ctx.beginPath();
      ctx.arc(rx, ry, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (stamp === 'cargo_pockets') {
    // Outer side of right leg (right_r) and outer side of left leg (left_l)
    const outerFaces = [UV_FACE_MAP.right_r, UV_FACE_MAP.left_l];
    for (const f of outerFaces) {
      const px = f.x + 8;
      const py = f.y + 34;
      const pw = f.w - 16;
      const ph = 42;
      // Pocket body
      ctx.fillStyle = 'rgba(0,0,0,0.24)';
      ctx.fillRect(px, py, pw, ph);
      // Flap
      ctx.fillStyle = accentColor;
      ctx.fillRect(px - 1, py, pw + 2, 13);
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(px - 1, py + 13, pw + 2, 3);
      // Stitch outline
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.setLineDash([2, 2]);
      ctx.strokeRect(px + 1, py + 1, pw - 2, ph - 2);
      ctx.setLineDash([]);
      // Buckle strap
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(px + pw / 2 - 4, py + 8, 8, 12);
      ctx.fillStyle = secondaryColor;
      ctx.fillRect(px + pw / 2 - 2.5, py + 11, 5, 4);
    }
  } else if (stamp === 'sneakers') {
    // Sneakers on bottom 24px of all leg faces + shoe soles on DOWN
    const legSideFaces = UV_FACES.filter(
      (f) => f.part !== 'torso' && f.h === 128
    );
    for (const f of legSideFaces) {
      const shoeTop = f.y + f.h - 26;
      // Upper sneaker body
      ctx.fillStyle = accentColor;
      ctx.fillRect(f.x, shoeTop, f.w, 18);
      // Midsole white strip
      ctx.fillStyle = secondaryColor;
      ctx.fillRect(f.x, f.y + f.h - 8, f.w, 6);
      // Outsole dark rubber
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(f.x, f.y + f.h - 2, f.w, 2);

      // Front laces
      if (f.side === 'FRONT') {
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.fillRect(f.x + 18, shoeTop + 2, 28, 14);
        ctx.fillStyle = secondaryColor;
        for (let ly = shoeTop + 4; ly < shoeTop + 15; ly += 4) {
          ctx.fillRect(f.x + 20, ly, 24, 2);
        }
      }
      // Side stripe swoosh accent
      if (f.id === 'right_r' || f.id === 'left_l') {
        ctx.fillStyle = secondaryColor;
        ctx.beginPath();
        ctx.moveTo(f.x + 10, shoeTop + 13);
        ctx.lineTo(f.x + 54, shoeTop + 6);
        ctx.lineTo(f.x + 50, shoeTop + 14);
        ctx.closePath();
        ctx.fill();
      }
    }
    // Shoe soles
    for (const id of ['right_down', 'left_down']) {
      const f = UV_FACE_MAP[id];
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(f.x, f.y, f.w, f.h);
      ctx.strokeStyle = secondaryColor;
      ctx.lineWidth = 3;
      ctx.strokeRect(f.x + 5, f.y + 5, f.w - 10, f.h - 10);
    }
  }

  // Keep clean collar opening on torso_up if hoodie/polo
  if (stamp === 'hoodie_cords' || stamp === 'polo_collar') {
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(tu.x + 64, tu.y + 32, 26, 20, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Smart Silhouette Cutout: cleanly erases transparent areas so avatar skin shows through properly.
 */
export function applySmartCutout(
  layers: Layer[],
  cutout: CutoutStyle,
  _garment: GarmentType
) {
  const tf = UV_FACE_MAP.torso_front;
  const tu = UV_FACE_MAP.torso_up;

  for (const layer of layers) {
    if (layer.locked) continue;
    const ctx = layer.canvas.getContext('2d')!;
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = '#000000';

    if (cutout === 'neck_crew') {
      // Crew neck on Torso Front + neck hole on Torso Up
      ctx.beginPath();
      ctx.ellipse(tf.x + 64, tf.y, 26, 18, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(tu.x + 64, tu.y + 36, 24, 22, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (cutout === 'neck_v') {
      ctx.beginPath();
      ctx.moveTo(tf.x + 40, tf.y);
      ctx.lineTo(tf.x + 88, tf.y);
      ctx.lineTo(tf.x + 64, tf.y + 30);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(tu.x + 64, tu.y + 36, 22, 20, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (cutout === 'sleeves_short') {
      // Erase lower 74px of all limb side faces + hands (DOWN)
      for (const f of UV_FACES) {
        if (f.part === 'torso') continue;
        if (f.side === 'DOWN') {
          ctx.clearRect(f.x, f.y, f.w, f.h);
        } else if (f.h === 128) {
          ctx.clearRect(f.x, f.y + 54, f.w, f.h - 54);
        }
      }
    } else if (cutout === 'sleeves_none') {
      // Tank top: clear all arm faces completely
      for (const f of UV_FACES) {
        if (f.part !== 'torso') {
          ctx.clearRect(f.x, f.y, f.w, f.h);
        }
      }
    } else if (cutout === 'crop_top') {
      // Clear bottom 32px of torso side faces + torso_down
      for (const f of UV_FACES) {
        if (f.part !== 'torso') continue;
        if (f.side === 'DOWN') {
          ctx.clearRect(f.x, f.y, f.w, f.h);
        } else if (f.h === 128) {
          ctx.clearRect(f.x, f.y + f.h - 32, f.w, 32);
        }
      }
    } else if (cutout === 'shorts') {
      // Clear lower 72px of legs + feet
      for (const f of UV_FACES) {
        if (f.part === 'torso') continue;
        if (f.side === 'DOWN') {
          ctx.clearRect(f.x, f.y, f.w, f.h);
        } else if (f.h === 128) {
          ctx.clearRect(f.x, f.y + 56, f.w, f.h - 56);
        }
      }
    } else if (cutout === 'ripped_knees') {
      // Ripped holes on Front of both legs around knee height (y + 54..70)
      for (const id of ['right_front', 'left_front']) {
        const f = UV_FACE_MAP[id];
        ctx.beginPath();
        ctx.ellipse(f.x + 32, f.y + 62, 20, 7, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(f.x + 30, f.y + 74, 14, 3.5, 0.08, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }
}

export function clearCanvasCompletely(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d');
  if (ctx) ctx.clearRect(0, 0, TEMPLATE_WIDTH, TEMPLATE_HEIGHT);
}
