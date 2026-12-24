import { GarmentType, UVFace } from '../types';

/** Official Roblox Classic Shirt & Pants template dimensions */
export const TEMPLATE_WIDTH = 585;
export const TEMPLATE_HEIGHT = 559;

/**
 * Pixel-exact Roblox Classic Clothing (585x559) UV Face definitions.
 * Verified against Roblox Creator Hub official Shirt/Pants template.
 */
export const UV_FACES: UVFace[] = [
  // TORSO (Top cross)
  {
    id: 'torso_up',
    part: 'torso',
    side: 'UP',
    x: 231,
    y: 8,
    w: 128,
    h: 64,
    shirtLabel: 'Torso · Arriba (Hombros)',
    pantsLabel: 'Cintura · Arriba',
    shortLabel: 'ARRIBA',
    color: '#0ea5e9',
  },
  {
    id: 'torso_r',
    part: 'torso',
    side: 'R',
    x: 165,
    y: 74,
    w: 64,
    h: 128,
    shirtLabel: 'Torso · Costado Der.',
    pantsLabel: 'Cadera · Costado Der.',
    shortLabel: 'DER',
    color: '#0284c7',
  },
  {
    id: 'torso_front',
    part: 'torso',
    side: 'FRONT',
    x: 231,
    y: 74,
    w: 128,
    h: 128,
    shirtLabel: 'Torso · Frente (Pecho)',
    pantsLabel: 'Cadera · Frente',
    shortLabel: 'FRENTE',
    color: '#38bdf8',
  },
  {
    id: 'torso_l',
    part: 'torso',
    side: 'L',
    x: 361,
    y: 74,
    w: 64,
    h: 128,
    shirtLabel: 'Torso · Costado Izq.',
    pantsLabel: 'Cadera · Costado Izq.',
    shortLabel: 'IZQ',
    color: '#0284c7',
  },
  {
    id: 'torso_back',
    part: 'torso',
    side: 'BACK',
    x: 427,
    y: 74,
    w: 128,
    h: 128,
    shirtLabel: 'Torso · Espalda',
    pantsLabel: 'Cadera · Espalda',
    shortLabel: 'ESPALDA',
    color: '#0369a1',
  },
  {
    id: 'torso_down',
    part: 'torso',
    side: 'DOWN',
    x: 231,
    y: 204,
    w: 128,
    h: 64,
    shirtLabel: 'Torso · Abajo',
    pantsLabel: 'Cadera · Abajo',
    shortLabel: 'ABAJO',
    color: '#0ea5e9',
  },

  // RIGHT LIMB (Bottom-left group on template = Avatar's Right Arm / Right Leg)
  {
    id: 'right_up',
    part: 'rightLimb',
    side: 'UP',
    x: 217,
    y: 289,
    w: 64,
    h: 64,
    shirtLabel: 'Brazo Der. · Hombro',
    pantsLabel: 'Pierna Der. · Arriba',
    shortLabel: 'ARR',
    color: '#f59e0b',
  },
  {
    id: 'right_l',
    part: 'rightLimb',
    side: 'L',
    x: 19,
    y: 355,
    w: 64,
    h: 128,
    shirtLabel: 'Brazo Der. · Interior',
    pantsLabel: 'Pierna Der. · Interior',
    shortLabel: 'INT',
    color: '#b45309',
  },
  {
    id: 'right_back',
    part: 'rightLimb',
    side: 'BACK',
    x: 85,
    y: 355,
    w: 64,
    h: 128,
    shirtLabel: 'Brazo Der. · Atrás',
    pantsLabel: 'Pierna Der. · Atrás',
    shortLabel: 'ATRÁS',
    color: '#d97706',
  },
  {
    id: 'right_r',
    part: 'rightLimb',
    side: 'R',
    x: 151,
    y: 355,
    w: 64,
    h: 128,
    shirtLabel: 'Brazo Der. · Exterior',
    pantsLabel: 'Pierna Der. · Exterior',
    shortLabel: 'EXT',
    color: '#f59e0b',
  },
  {
    id: 'right_front',
    part: 'rightLimb',
    side: 'FRONT',
    x: 217,
    y: 355,
    w: 64,
    h: 128,
    shirtLabel: 'Brazo Der. · Frente',
    pantsLabel: 'Pierna Der. · Frente',
    shortLabel: 'FRENTE',
    color: '#fbbf24',
  },
  {
    id: 'right_down',
    part: 'rightLimb',
    side: 'DOWN',
    x: 217,
    y: 485,
    w: 64,
    h: 64,
    shirtLabel: 'Brazo Der. · Mano',
    pantsLabel: 'Pierna Der. · Suela',
    shortLabel: 'ABJ',
    color: '#f59e0b',
  },

  // LEFT LIMB (Bottom-right group on template = Avatar's Left Arm / Left Leg)
  {
    id: 'left_up',
    part: 'leftLimb',
    side: 'UP',
    x: 308,
    y: 289,
    w: 64,
    h: 64,
    shirtLabel: 'Brazo Izq. · Hombro',
    pantsLabel: 'Pierna Izq. · Arriba',
    shortLabel: 'ARR',
    color: '#10b981',
  },
  {
    id: 'left_front',
    part: 'leftLimb',
    side: 'FRONT',
    x: 308,
    y: 355,
    w: 64,
    h: 128,
    shirtLabel: 'Brazo Izq. · Frente',
    pantsLabel: 'Pierna Izq. · Frente',
    shortLabel: 'FRENTE',
    color: '#34d399',
  },
  {
    id: 'left_l',
    part: 'leftLimb',
    side: 'L',
    x: 374,
    y: 355,
    w: 64,
    h: 128,
    shirtLabel: 'Brazo Izq. · Exterior',
    pantsLabel: 'Pierna Izq. · Exterior',
    shortLabel: 'EXT',
    color: '#10b981',
  },
  {
    id: 'left_back',
    part: 'leftLimb',
    side: 'BACK',
    x: 440,
    y: 355,
    w: 64,
    h: 128,
    shirtLabel: 'Brazo Izq. · Atrás',
    pantsLabel: 'Pierna Izq. · Atrás',
    shortLabel: 'ATRÁS',
    color: '#059669',
  },
  {
    id: 'left_r',
    part: 'leftLimb',
    side: 'R',
    x: 506,
    y: 355,
    w: 64,
    h: 128,
    shirtLabel: 'Brazo Izq. · Interior',
    pantsLabel: 'Pierna Izq. · Interior',
    shortLabel: 'INT',
    color: '#047857',
  },
  {
    id: 'left_down',
    part: 'leftLimb',
    side: 'DOWN',
    x: 308,
    y: 485,
    w: 64,
    h: 64,
    shirtLabel: 'Brazo Izq. · Mano',
    pantsLabel: 'Pierna Izq. · Suela',
    shortLabel: 'ABJ',
    color: '#10b981',
  },
];

export const UV_FACE_MAP: Record<string, UVFace> = Object.fromEntries(
  UV_FACES.map((f) => [f.id, f])
);

export function getFaceLabel(face: UVFace, garment: GarmentType): string {
  return garment === 'shirt' ? face.shirtLabel : face.pantsLabel;
}

/** Find which UV face contains canvas pixel (x, y) */
export function getFaceAtPoint(x: number, y: number): UVFace | null {
  for (const f of UV_FACES) {
    if (x >= f.x && x < f.x + f.w && y >= f.y && y < f.y + f.h) {
      return f;
    }
  }
  return null;
}

/**
 * Exact anatomical mirror pairs between Right Limb and Left Limb.
 * Note: Right outer side ('right_r') mirrors to Left outer side ('left_l'),
 * and Right inner side ('right_l') mirrors to Left inner side ('left_r').
 */
export const LIMB_MIRROR_PAIRS: Array<[string, string]> = [
  ['right_front', 'left_front'],
  ['right_back', 'left_back'],
  ['right_r', 'left_l'],
  ['right_l', 'left_r'],
  ['right_up', 'left_up'],
  ['right_down', 'left_down'],
];

/** Find the nearest UV face to (x, y) within a margin (helps fast strokes near edges) */
export function getNearestFace(x: number, y: number, maxDist = 28): UVFace | null {
  const exact = getFaceAtPoint(x, y);
  if (exact) return exact;
  let best: UVFace | null = null;
  let bestD = maxDist;
  for (const f of UV_FACES) {
    const cx = Math.max(f.x, Math.min(f.x + f.w, x));
    const cy = Math.max(f.y, Math.min(f.y + f.h, y));
    const d = Math.hypot(x - cx, y - cy);
    if (d <= bestD) {
      bestD = d;
      best = f;
    }
  }
  return best;
}

/**
 * Mirror any coordinate (x, y) relative to a known limb UV face onto its anatomical pair face.
 * Works even if the brush overshoots slightly outside the face boundary during fast strokes!
 */
export function getLimbMirroredPointForFace(
  x: number,
  y: number,
  face: UVFace
): { x: number; y: number; face: UVFace } | null {
  if (face.part === 'torso') return null;
  for (const [rId, lId] of LIMB_MIRROR_PAIRS) {
    if (face.id === rId || face.id === lId) {
      const targetId = face.id === rId ? lId : rId;
      const target = UV_FACE_MAP[targetId];
      const localX = x - face.x;
      const localY = y - face.y;
      return {
        x: target.x + (target.w - localX),
        y: target.y + localY,
        face: target,
      };
    }
  }
  return null;
}

/**
 * Given a point (x, y) inside one limb, return the mirrored point on the opposite limb.
 */
export function getLimbMirroredPoint(
  x: number,
  y: number
): { x: number; y: number; face: UVFace } | null {
  const face = getFaceAtPoint(x, y);
  if (!face || face.part === 'torso') return null;
  return getLimbMirroredPointForFace(x, y, face);
}

/**
 * Mirror any coordinate (x, y) relative to a known torso UV face.
 * Works even when brush drags slightly past the border during fast movement.
 */
export function getTorsoMirroredPointForFace(
  x: number,
  y: number,
  face: UVFace
): { x: number; y: number; face: UVFace } | null {
  if (face.part !== 'torso') return null;

  if (
    face.id === 'torso_front' ||
    face.id === 'torso_back' ||
    face.id === 'torso_up' ||
    face.id === 'torso_down'
  ) {
    const localX = x - face.x;
    return {
      x: face.x + (face.w - localX),
      y,
      face,
    };
  }

  if (face.id === 'torso_r' || face.id === 'torso_l') {
    const target = UV_FACE_MAP[face.id === 'torso_r' ? 'torso_l' : 'torso_r'];
    const localX = x - face.x;
    return {
      x: target.x + (target.w - localX),
      y: target.y + (y - face.y),
      face: target,
    };
  }
  return null;
}

/**
 * Given a point (x, y) inside Torso Front/Back/Up/Down, mirror horizontally across torso center,
 * or map Torso R <-> Torso L.
 */
export function getTorsoMirroredPoint(
  x: number,
  y: number
): { x: number; y: number; face: UVFace } | null {
  const face = getFaceAtPoint(x, y);
  if (!face || face.part !== 'torso') return null;
  return getTorsoMirroredPointForFace(x, y, face);
}

/**
 * Horizontal seam chains around each body part (for wrap painting & seam checking).
 * Order goes left-to-right across the wrap strip.
 */
export const SEAM_CHAINS: Array<{
  partName: string;
  faces: string[];
}> = [
  {
    partName: 'Torso',
    faces: ['torso_r', 'torso_front', 'torso_l', 'torso_back'],
  },
  {
    partName: 'Extremidad Der.',
    faces: ['right_l', 'right_back', 'right_r', 'right_front'],
  },
  {
    partName: 'Extremidad Izq.',
    faces: ['left_front', 'left_l', 'left_back', 'left_r'],
  },
];

/**
 * Precomputed boolean mask (585*559) of valid UV pixels vs dead space.
 * Allow a 1px bleed margin outside faces optionally when exporting or strictly inside.
 */
let _uvMaskCache: Uint8Array | null = null;
export function getUVMask(bleedPx = 0): Uint8Array {
  if (bleedPx === 0 && _uvMaskCache) return _uvMaskCache;
  const mask = new Uint8Array(TEMPLATE_WIDTH * TEMPLATE_HEIGHT);
  for (const f of UV_FACES) {
    const x0 = Math.max(0, f.x - bleedPx);
    const y0 = Math.max(0, f.y - bleedPx);
    const x1 = Math.min(TEMPLATE_WIDTH, f.x + f.w + bleedPx);
    const y1 = Math.min(TEMPLATE_HEIGHT, f.y + f.h + bleedPx);
    for (let y = y0; y < y1; y++) {
      const row = y * TEMPLATE_WIDTH;
      for (let x = x0; x < x1; x++) {
        mask[row + x] = 1;
      }
    }
  }
  if (bleedPx === 0) _uvMaskCache = mask;
  return mask;
}

/**
 * Draw the labeled Roblox UV template guide onto an overlay canvas context.
 */
export function drawTemplateOverlay(
  ctx: CanvasRenderingContext2D,
  garment: GarmentType,
  options: {
    showDeadSpaceShade: boolean;
    showLabels: boolean;
    showR15Lines: boolean;
    hoveredFaceId: string | null;
    lockedFaceId: string | null;
  }
) {
  ctx.clearRect(0, 0, TEMPLATE_WIDTH, TEMPLATE_HEIGHT);

  // 1. Shade dead space subtly so user immediately sees active vs unused pixels
  if (options.showDeadSpaceShade) {
    ctx.save();
    ctx.fillStyle = 'rgba(12, 15, 20, 0.72)';
    ctx.fillRect(0, 0, TEMPLATE_WIDTH, TEMPLATE_HEIGHT);
    ctx.globalCompositeOperation = 'destination-out';
    for (const f of UV_FACES) {
      ctx.fillRect(f.x, f.y, f.w, f.h);
    }
    ctx.restore();
  }

  // 2. Draw outlines, R15 articulation lines, and labels for each face
  for (const f of UV_FACES) {
    const isHovered = options.hoveredFaceId === f.id;
    const isLocked = options.lockedFaceId === f.id;

    // Subtle fill highlight if hovered or locked
    if (isLocked) {
      ctx.fillStyle = 'rgba(14, 165, 233, 0.14)';
      ctx.fillRect(f.x, f.y, f.w, f.h);
    } else if (isHovered) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.07)';
      ctx.fillRect(f.x, f.y, f.w, f.h);
    }

    // Face crisp border (sits 0.5px outside so it doesn't clutter inside)
    ctx.save();
    ctx.strokeStyle = isLocked
      ? '#38bdf8'
      : isHovered
      ? '#ffffff'
      : f.color + 'aa';
    ctx.lineWidth = isLocked ? 2 : 1;
    ctx.strokeRect(f.x + 0.5, f.y + 0.5, f.w - 1, f.h - 1);
    ctx.restore();

    // R15 articulation cut lines (UpperTorso 96px / LowerTorso 32px; UpperLimb 64px / LowerLimb 48px / Hand-Foot 16px)
    if (options.showR15Lines && f.h === 128) {
      ctx.save();
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.7)';
      ctx.lineWidth = 1;
      if (f.part === 'torso') {
        // Waist line at y + 96
        const waistY = f.y + 96.5;
        ctx.beginPath();
        ctx.moveTo(f.x, waistY);
        ctx.lineTo(f.x + f.w, waistY);
        ctx.stroke();
      } else {
        // Elbow / Knee line at y + 64
        const midY = f.y + 64.5;
        ctx.beginPath();
        ctx.moveTo(f.x, midY);
        ctx.lineTo(f.x + f.w, midY);
        ctx.stroke();
        // Wrist / Ankle line at y + 112
        const endY = f.y + 112.5;
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.5)';
        ctx.beginPath();
        ctx.moveTo(f.x, endY);
        ctx.lineTo(f.x + f.w, endY);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Labels
    if (options.showLabels) {
      ctx.save();
      ctx.font = '600 9px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const label = f.shortLabel;
      const cx = f.x + f.w / 2;
      const cy = f.y + 11;
      const metrics = ctx.measureText(label);
      const padX = 4;
      const bw = metrics.width + padX * 2;
      ctx.fillStyle = 'rgba(15, 18, 24, 0.72)';
      ctx.fillRect(cx - bw / 2, cy - 6.5, bw, 13);
      ctx.fillStyle = isLocked ? '#38bdf8' : '#e2e8f0';
      ctx.fillText(label, cx, cy + 0.5);
      ctx.restore();
    }
  }

  // Group section headers in dead space
  if (options.showLabels) {
    ctx.save();
    ctx.font = '700 11px "Space Grotesk", sans-serif';
    ctx.fillStyle = 'rgba(203, 213, 225, 0.75)';
    ctx.textAlign = 'left';
    ctx.fillText(garment === 'shirt' ? 'TORSO (CAMISA)' : 'CADERA / CINTURA', 18, 28);
    ctx.fillStyle = 'rgba(251, 191, 36, 0.85)';
    ctx.fillText(
      garment === 'shirt' ? 'BRAZO DERECHO (DEL AVATAR)' : 'PIERNA DERECHA',
      19,
      336
    );
    ctx.fillStyle = 'rgba(52, 211, 153, 0.85)';
    ctx.fillText(
      garment === 'shirt' ? 'BRAZO IZQUIERDO (DEL AVATAR)' : 'PIERNA IZQUIERDA',
      382,
      336
    );
    ctx.restore();
  }
}
