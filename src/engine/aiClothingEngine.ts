import { GarmentType } from '../types';
import {
  CutoutStyle,
  FabricStyle,
  ShadingStyle,
  StampStyle,
} from './proceduralGenerators';
import {
  TEMPLATE_HEIGHT,
  TEMPLATE_WIDTH,
  UV_FACE_MAP,
  UV_FACES,
} from './robloxUV';
import { createBlankCanvas } from './layerEngine';
import { rgbToHex } from './colorUtils';

export type AIProviderId = 'local' | 'gemini' | 'openai' | 'ollama' | 'custom';

export interface AIProviderConfig {
  provider: AIProviderId;
  apiKey: string;
  model: string;
  baseUrl: string;
}

export const DEFAULT_AI_CONFIG: AIProviderConfig = {
  provider: 'local',
  apiKey: '',
  model: 'gemini-2.5-flash',
  baseUrl: 'http://localhost:11434/v1',
};

export interface AIClothingPlan {
  mode: 'create' | 'add-details';
  primaryColor?: string;
  secondaryColor?: string;
  fabric?: FabricStyle;
  fabricTarget?: 'all' | 'torso' | 'limbs';
  shading?: ShadingStyle;
  stamps?: StampStyle[];
  cutouts?: CutoutStyle[];
  stickerIds?: string[];
  frontText?: string;
  backText?: string;
  fx?: Array<'outline' | 'grunge' | 'shadow'>;
  stripesAccent?: boolean;
  /** Optional normalized boxes returned by Vision AI for anthropomorphic 3D adaptation */
  anatomyCalibration?: Partial<AnatomicalRegions>;
}

export interface AIResponseResult {
  explanation: string;
  plan: AIClothingPlan;
  providerUsed: string;
}

export interface NormRect {
  x: number; // 0..1
  y: number; // 0..1
  w: number; // 0..1
  h: number; // 0..1
}

export interface AnatomicalRegions {
  torso: NormRect;
  rightLimb: NormRect; // Viewer's LEFT side of image (avatar's right)
  leftLimb: NormRect; // Viewer's RIGHT side of image (avatar's left)
}

export type ReferencePresetMode = 'full-3d' | 'upper-body' | 'flat-garment';

/**
 * Default normalized capture regions for adapting an anthropomorphic 3D model or garment photo.
 */
export function getPresetAnatomyRegions(
  mode: ReferencePresetMode,
  garment: GarmentType
): AnatomicalRegions {
  if (garment === 'pants') {
    if (mode === 'flat-garment') {
      return {
        torso: { x: 0.24, y: 0.08, w: 0.52, h: 0.24 },
        rightLimb: { x: 0.22, y: 0.28, w: 0.27, h: 0.66 },
        leftLimb: { x: 0.51, y: 0.28, w: 0.27, h: 0.66 },
      };
    }
    // Full 3D anthropomorphic character -> lower half hips + legs
    return {
      torso: { x: 0.34, y: 0.44, w: 0.32, h: 0.14 },
      rightLimb: { x: 0.32, y: 0.54, w: 0.17, h: 0.40 },
      leftLimb: { x: 0.51, y: 0.54, w: 0.17, h: 0.40 },
    };
  }

  // SHIRT presets
  if (mode === 'flat-garment') {
    return {
      torso: { x: 0.28, y: 0.12, w: 0.44, h: 0.78 },
      rightLimb: { x: 0.06, y: 0.16, w: 0.22, h: 0.68 },
      leftLimb: { x: 0.72, y: 0.16, w: 0.22, h: 0.68 },
    };
  }
  if (mode === 'upper-body') {
    return {
      torso: { x: 0.31, y: 0.30, w: 0.38, h: 0.62 },
      rightLimb: { x: 0.12, y: 0.32, w: 0.19, h: 0.60 },
      leftLimb: { x: 0.69, y: 0.32, w: 0.19, h: 0.60 },
    };
  }
  // Default: full-body 3D anthropomorphic character (head top ~0..22%, torso ~22..54%, arms beside torso)
  return {
    torso: { x: 0.34, y: 0.23, w: 0.32, h: 0.31 },
    rightLimb: { x: 0.16, y: 0.24, w: 0.18, h: 0.33 },
    leftLimb: { x: 0.66, y: 0.24, w: 0.18, h: 0.33 },
  };
}

/**
 * Automatically detects the foreground silhouette bounding box of a character image
 * (ignoring transparent or solid studio backgrounds) and computes fitted anatomical boxes.
 */
export function autoDetectCharacterRegions(
  img: HTMLImageElement,
  mode: ReferencePresetMode,
  garment: GarmentType,
  bgTolerance = 32
): AnatomicalRegions {
  const sw = Math.min(256, img.naturalWidth || img.width);
  const sh = Math.min(256, img.naturalHeight || img.height);
  const c = document.createElement('canvas');
  c.width = sw;
  c.height = sh;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(img, 0, 0, sw, sh);
  const data = ctx.getImageData(0, 0, sw, sh).data;

  // Sample corner pixel as background
  const bgR = data[0];
  const bgG = data[1];
  const bgB = data[2];
  const bgA = data[3];

  let minX = sw,
    minY = sh,
    maxX = 0,
    maxY = 0;
  let fgCount = 0;

  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      const p = (y * sw + x) * 4;
      const a = data[p + 3];
      if (a < 25) continue;
      const isBg =
        bgA > 200 &&
        Math.abs(data[p] - bgR) +
          Math.abs(data[p + 1] - bgG) +
          Math.abs(data[p + 2] - bgB) <=
          bgTolerance * 3;
      if (!isBg) {
        fgCount++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  const base = getPresetAnatomyRegions(mode, garment);
  if (fgCount < sw * sh * 0.04 || maxX <= minX || maxY <= minY) {
    return base;
  }

  // Map normalized preset boxes inside the detected foreground bounding box
  const bx = minX / sw;
  const by = minY / sh;
  const bw = (maxX - minX) / sw;
  const bh = (maxY - minY) / sh;

  const project = (r: NormRect): NormRect => ({
    x: Math.max(0, Math.min(0.95, bx + r.x * bw)),
    y: Math.max(0, Math.min(0.95, by + r.y * bh)),
    w: Math.max(0.05, Math.min(1, r.w * bw)),
    h: Math.max(0.05, Math.min(1, r.h * bh)),
  });

  return {
    torso: project(base.torso),
    rightLimb: project(base.rightLimb),
    leftLimb: project(base.leftLimb),
  };
}

/**
 * Projects an uploaded anthropomorphic 3D model or garment photo directly onto the exact
 * Roblox 585x559 UV template canvas, with background cleanup and seamless wrap around sides & back!
 */
export function adaptImageToRobloxUV(
  img: HTMLImageElement,
  garment: GarmentType,
  regions: AnatomicalRegions,
  options: {
    removeBg: boolean;
    bgTolerance: number;
    autoWrapSides: boolean;
    mirrorLimbsFromBest: boolean;
    cleanCollar: boolean;
  }
): { canvas: HTMLCanvasElement; dominantColor: string; accentColor: string } {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;

  // Step 1: Prepare cleaned source canvas (optionally flood-fill remove solid studio background)
  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = iw;
  srcCanvas.height = ih;
  const sctx = srcCanvas.getContext('2d')!;
  sctx.drawImage(img, 0, 0, iw, ih);

  if (options.removeBg) {
    const imgData = sctx.getImageData(0, 0, iw, ih);
    const d = imgData.data;
    const bgR = d[0];
    const bgG = d[1];
    const bgB = d[2];
    const bgA = d[3];

    if (bgA > 20) {
      const visited = new Uint8Array(iw * ih);
      const stack: number[] = [];
      const tol = options.bgTolerance * 3;

      const tryPush = (x: number, y: number) => {
        const idx = y * iw + x;
        if (visited[idx]) return;
        const p = idx * 4;
        const diff =
          Math.abs(d[p] - bgR) +
          Math.abs(d[p + 1] - bgG) +
          Math.abs(d[p + 2] - bgB);
        if (diff <= tol) {
          visited[idx] = 1;
          stack.push(idx);
        }
      };

      for (let x = 0; x < iw; x++) {
        tryPush(x, 0);
        tryPush(x, ih - 1);
      }
      for (let y = 0; y < ih; y++) {
        tryPush(0, y);
        tryPush(iw - 1, y);
      }

      while (stack.length > 0) {
        const idx = stack.pop()!;
        d[idx * 4 + 3] = 0;
        const x = idx % iw;
        const y = (idx - x) / iw;
        if (x > 0) tryPush(x - 1, y);
        if (x < iw - 1) tryPush(x + 1, y);
        if (y > 0) tryPush(x, y - 1);
        if (y < ih - 1) tryPush(x, y + 1);
      }
      sctx.putImageData(imgData, 0, 0);
    }
  }

  // Helper to sample dominant color inside a normalized region
  const sampleRegionPalette = (rect: NormRect) => {
    const sx = Math.max(0, Math.floor(rect.x * iw));
    const sy = Math.max(0, Math.floor(rect.y * ih));
    const sw = Math.max(4, Math.floor(rect.w * iw));
    const sh = Math.max(4, Math.floor(rect.h * ih));
    const data = sctx.getImageData(sx, sy, Math.min(sw, iw - sx), Math.min(sh, ih - sy)).data;
    let rSum = 0,
      gSum = 0,
      bSum = 0,
      count = 0;
    let bestSat = -1,
      accR = 14,
      accG = 165,
      accB = 233;

    for (let i = 0; i < data.length; i += 16) {
      if (data[i + 3] < 160) continue;
      const r = data[i],
        g = data[i + 1],
        b = data[i + 2];
      rSum += r;
      gSum += g;
      bSum += b;
      count++;
      const sat = Math.max(r, g, b) - Math.min(r, g, b);
      if (sat > bestSat) {
        bestSat = sat;
        accR = r;
        accG = g;
        accB = b;
      }
    }
    const dom =
      count > 0
        ? rgbToHex(rSum / count, gSum / count, bSum / count)
        : '#1e293b';
    const acc = bestSat > 25 ? rgbToHex(accR, accG, accB) : '#38bdf8';
    return { dom, acc };
  };

  const torsoColors = sampleRegionPalette(regions.torso);
  const out = createBlankCanvas();
  const ctx = out.getContext('2d')!;

  const drawCroppedIntoFace = (
    norm: NormRect,
    faceId: string,
    opts?: { flipX?: boolean; fillBase?: string; yStartOffset?: number }
  ) => {
    const f = UV_FACE_MAP[faceId];
    if (!f) return;
    const sx = Math.max(0, norm.x * iw);
    const sy = Math.max(0, norm.y * ih);
    const sw = Math.max(2, Math.min(iw - sx, norm.w * iw));
    const sh = Math.max(2, Math.min(ih - sy, norm.h * ih));
    const yOff = opts?.yStartOffset ?? 0;

    ctx.save();
    ctx.beginPath();
    ctx.rect(f.x, f.y + yOff, f.w, f.h - yOff);
    ctx.clip();

    if (opts?.fillBase) {
      ctx.fillStyle = opts.fillBase;
      ctx.fillRect(f.x, f.y + yOff, f.w, f.h - yOff);
    }

    if (opts?.flipX) {
      ctx.translate(f.x + f.w, f.y + yOff);
      ctx.scale(-1, 1);
      ctx.drawImage(srcCanvas, sx, sy, sw, sh, 0, 0, f.w, f.h - yOff);
    } else {
      ctx.drawImage(srcCanvas, sx, sy, sw, sh, f.x, f.y + yOff, f.w, f.h - yOff);
    }
    ctx.restore();
  };

  // Helper: fill a strip cleanly with edge slice stretched for seamless side/back continuation
  const drawEdgeWrap = (
    norm: NormRect,
    faceId: string,
    edge: 'left' | 'right' | 'center' | 'top' | 'bottom',
    yOff = 0
  ) => {
    const f = UV_FACE_MAP[faceId];
    if (!f) return;
    let slice: NormRect = { ...norm };
    if (edge === 'left') {
      slice = { x: norm.x, y: norm.y, w: Math.max(0.03, norm.w * 0.22), h: norm.h };
    } else if (edge === 'right') {
      slice = {
        x: norm.x + norm.w * 0.78,
        y: norm.y,
        w: Math.max(0.03, norm.w * 0.22),
        h: norm.h,
      };
    } else if (edge === 'top') {
      slice = { x: norm.x, y: norm.y, w: norm.w, h: Math.max(0.03, norm.h * 0.22) };
    } else if (edge === 'bottom') {
      slice = {
        x: norm.x,
        y: norm.y + norm.h * 0.78,
        w: norm.w,
        h: Math.max(0.03, norm.h * 0.22),
      };
    } else {
      slice = {
        x: norm.x + norm.w * 0.12,
        y: norm.y,
        w: norm.w * 0.76,
        h: norm.h,
      };
    }
    drawCroppedIntoFace(slice, faceId, {
      fillBase: torsoColors.dom,
      yStartOffset: yOff,
    });
  };

  // --- 1. PROJECT TORSO ---
  const torsoYOff = garment === 'pants' ? 90 : 0;
  drawCroppedIntoFace(regions.torso, 'torso_front', {
    fillBase: torsoColors.dom,
    yStartOffset: torsoYOff,
  });

  if (options.autoWrapSides) {
    drawEdgeWrap(regions.torso, 'torso_r', 'left', torsoYOff);
    drawEdgeWrap(regions.torso, 'torso_l', 'right', torsoYOff);
    // For Back: blend dominant cloth base + subtle mirrored center texture so back never looks blank or weirdly duplicated with front logos
    const tb = UV_FACE_MAP.torso_back;
    ctx.save();
    ctx.fillStyle = torsoColors.dom;
    ctx.fillRect(tb.x, tb.y + torsoYOff, tb.w, tb.h - torsoYOff);
    ctx.globalAlpha = 0.28;
    drawEdgeWrap(regions.torso, 'torso_back', 'center', torsoYOff);
    ctx.restore();

    if (garment === 'shirt') {
      drawEdgeWrap(regions.torso, 'torso_up', 'top', 0);
    }
    drawEdgeWrap(regions.torso, 'torso_down', 'bottom', 0);
  }

  // --- 2. PROJECT RIGHT & LEFT LIMBS ---
  const rLimbRect = regions.rightLimb;
  const lLimbRect = options.mirrorLimbsFromBest ? regions.rightLimb : regions.leftLimb;
  const lFlip = options.mirrorLimbsFromBest;
  const limbPalette = sampleRegionPalette(rLimbRect);

  // Right limb (viewer's left)
  drawCroppedIntoFace(rLimbRect, 'right_front', { fillBase: limbPalette.dom });
  if (options.autoWrapSides) {
    drawCroppedIntoFace(rLimbRect, 'right_r', { fillBase: limbPalette.dom });
    drawCroppedIntoFace(rLimbRect, 'right_back', {
      fillBase: limbPalette.dom,
      flipX: true,
    });
    drawCroppedIntoFace(rLimbRect, 'right_l', {
      fillBase: limbPalette.dom,
      flipX: true,
    });
    drawEdgeWrap(rLimbRect, 'right_up', 'top', 0);
    drawEdgeWrap(rLimbRect, 'right_down', 'bottom', 0);
  }

  // Left limb (viewer's right)
  drawCroppedIntoFace(lLimbRect, 'left_front', {
    fillBase: limbPalette.dom,
    flipX: lFlip,
  });
  if (options.autoWrapSides) {
    drawCroppedIntoFace(lLimbRect, 'left_l', {
      fillBase: limbPalette.dom,
      flipX: lFlip,
    });
    drawCroppedIntoFace(lLimbRect, 'left_back', {
      fillBase: limbPalette.dom,
      flipX: !lFlip,
    });
    drawCroppedIntoFace(lLimbRect, 'left_r', {
      fillBase: limbPalette.dom,
      flipX: !lFlip,
    });
    drawEdgeWrap(lLimbRect, 'left_up', 'top', 0);
    drawEdgeWrap(lLimbRect, 'left_down', 'bottom', 0);
  }

  // Optional clean collar cut for shirts so avatar neck skin shows naturally
  if (garment === 'shirt' && options.cleanCollar) {
    const tf = UV_FACE_MAP.torso_front;
    const tu = UV_FACE_MAP.torso_up;
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.ellipse(tf.x + 64, tf.y, 24, 15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(tu.x + 64, tu.y + 36, 22, 20, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Keep dead space 100% transparent
  const maskCanvas = createBlankCanvas();
  const mctx = maskCanvas.getContext('2d')!;
  for (const f of UV_FACES) {
    mctx.drawImage(out, f.x, f.y, f.w, f.h, f.x, f.y, f.w, f.h);
  }

  return {
    canvas: maskCanvas,
    dominantColor: torsoColors.dom,
    accentColor: torsoColors.acc,
  };
}

/**
 * Local Offline Spanish/English AI Designer — converts natural language prompts into an executable multi-layer clothing plan!
 */
export function runLocalClothingAI(
  prompt: string,
  garment: GarmentType,
  currentPrimary: string,
  currentSecondary: string
): AIResponseResult {
  const p = prompt.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  const isDetailsOnly =
    /(agrega|anade|ponle|pon|mejora|detalles|decora|solo|encima|add|detail)/.test(p) &&
    !/(crea|haz|disena|genera|nuevo|nueva|desde cero|create|make)/.test(p);

  const colorMap: Array<[RegExp, string]> = [
    [/\b(negro|negra|oscuro|oscura|black|dark)\b/, '#14171c'],
    [/\b(blanco|blanca|white|crema)\b/, '#f8fafc'],
    [/\b(rojo|roja|carmesi|red|crimson)\b/, '#dc2626'],
    [/\b(azul marino|navy)\b/, '#1e3a8a'],
    [/\b(azul|blue|celeste)\b/, '#2563eb'],
    [/\b(cian|cyan|turquesa|neon azul)\b/, '#06b6d4'],
    [/\b(verde|militar|oliva|green|olive)\b/, '#16a34a'],
    [/\b(amarillo|dorado|oro|yellow|gold)\b/, '#f59e0b'],
    [/\b(naranja|orange)\b/, '#f97316'],
    [/\b(morado|violeta|purpura|purple)\b/, '#7c3aed'],
    [/\b(rosa|rosado|magenta|pink)\b/, '#ec4899'],
    [/\b(gris|plomo|gray|grey|silver|plateado)\b/, '#475569'],
    [/\b(cafe|marron|cuero|brown)\b/, '#78350f'],
  ];

  const foundColors: string[] = [];
  for (const [rx, hex] of colorMap) {
    if (rx.test(p) && !foundColors.includes(hex)) {
      foundColors.push(hex);
    }
  }

  const primaryColor = foundColors[0] ?? (isDetailsOnly ? currentPrimary : '#1b2029');
  const secondaryColor = foundColors[1] ?? (isDetailsOnly ? currentSecondary : '#0ea5e9');

  const plan: AIClothingPlan = {
    mode: isDetailsOnly ? 'add-details' : 'create',
    primaryColor,
    secondaryColor,
    stamps: [],
    cutouts: [],
    stickerIds: [],
    fx: [],
  };

  // Fabric detection
  if (/(denim|mezclilla|jean|vaquero)/.test(p)) plan.fabric = 'denim';
  else if (/(cuadro|tartan|escoces|plaid|franela)/.test(p)) plan.fabric = 'plaid';
  else if (/(raya|beisbol|futbol|deportiv|stripe|jersey)/.test(p)) plan.fabric = 'stripes';
  else if (/(camuflaj|militar|camo|ejercito)/.test(p)) plan.fabric = 'camo';
  else if (/(carbon|cyber|techwear|futurist|armadura|robot)/.test(p)) plan.fabric = 'carbon';
  else if (/(ajedrez|checker|cuadricul|skate)/.test(p)) plan.fabric = 'checker';
  else if (/(degradad|gradient|arcoiris|ombre)/.test(p)) plan.fabric = 'gradient';
  else if (!isDetailsOnly) plan.fabric = 'cotton';

  // Shading detection
  if (/(hoodie|sudadera|buzo|capucha)/.test(p)) plan.shading = 'hoodie';
  else if (/(chaqueta|chamarra|jacket|varsity|abrigo|armadura)/.test(p)) plan.shading = 'jacket';
  else if (/(cargo|tactic|holgad)/.test(p)) plan.shading = 'cargo';
  else if (/(jean|denim|pantalon)/.test(p) || garment === 'pants') plan.shading = 'denim';
  else if (!isDetailsOnly) plan.shading = 'tshirt';

  // Stamps / details detection
  if (/(hoodie|sudadera|capucha|cordon)/.test(p)) {
    plan.stamps!.push('hoodie_cords');
  }
  if (/(canguro|bolsillo frontal|hoodie|sudadera)/.test(p) && garment === 'shirt') {
    plan.stamps!.push('kangaroo_pocket');
  }
  if (/(cremallera|cierre|zipper|chaqueta|techwear)/.test(p)) {
    plan.stamps!.push('zipper');
  }
  if (/(polo|cuello|boton|camisa formal)/.test(p)) {
    plan.stamps!.push('polo_collar');
  }
  if (/(varsity|universitari|colegial)/.test(p)) {
    plan.stamps!.push('varsity_stripes');
  } else if (/(puno|elastico|hoodie|sudadera|chaqueta|streetwear)/.test(p) && garment === 'shirt') {
    plan.stamps!.push('cuffs_hem');
  }
  if (/(cinturon|hebilla|belt|pantalon|jean|cargo)/.test(p) && garment === 'pants') {
    plan.stamps!.push('belt_buckle');
  }
  if (/(jean|denim|bolsillos)/.test(p) && garment === 'pants') {
    plan.stamps!.push('jeans_pockets');
  }
  if (/(cargo|tactic|correa)/.test(p) && garment === 'pants') {
    plan.stamps!.push('cargo_pockets');
  }
  if (/(zapatilla|tenis|zapato|bota|sneaker)/.test(p)) {
    plan.stamps!.push('sneakers');
  }

  // Cutouts detection
  if (/(manga corta|verano|camiseta|playera|polo|futbol)/.test(p) && garment === 'shirt') {
    plan.cutouts!.push('sleeves_short');
  }
  if (/(sin mangas|tank|musculosa|chaleco)/.test(p) && garment === 'shirt') {
    plan.cutouts!.push('sleeves_none');
  }
  if (/(crop|corto|ombligo)/.test(p) && garment === 'shirt') {
    plan.cutouts!.push('crop_top');
  }
  if (/(cuello en v|cuello v|escote v)/.test(p)) {
    plan.cutouts!.push('neck_v');
  } else if (!isDetailsOnly && garment === 'shirt') {
    plan.cutouts!.push('neck_crew');
  }
  if (/(short|bermuda|pantalon corto)/.test(p) && garment === 'pants') {
    plan.cutouts!.push('shorts');
  }
  if (/(roto|rasgado|ripped|rodilla)/.test(p) && garment === 'pants') {
    plan.cutouts!.push('ripped_knees');
  }

  // Stickers detection
  if (/(rayo|cyber|electric|neon)/.test(p)) plan.stickerIds!.push('cyber-bolt');
  if (/(estrella|y2k|brillo|star)/.test(p)) plan.stickerIds!.push('y2k-star');
  if (/(corona|rey|vip|king)/.test(p)) plan.stickerIds!.push('crown-vip');
  if (/(calavera|skull|gotico|rock|dark)/.test(p)) plan.stickerIds!.push('skull-street');
  if (/(llama|fuego|racing|flame|moto)/.test(p)) plan.stickerIds!.push('racing-flames');
  if (/(codigo|techwear|barcode|futurist)/.test(p)) plan.stickerIds!.push('tech-barcode');
  if (/(corazon|pixel|gamer|amor)/.test(p)) plan.stickerIds!.push('pixel-heart');
  if (/(saturno|espacio|galaxia|planeta)/.test(p)) plan.stickerIds!.push('saturn-planet');
  if (/(ala|angel|wing)/.test(p)) plan.stickerIds!.push('angel-wings');
  if (/(escudo|varsity|equipo|shield)/.test(p)) plan.stickerIds!.push('varsity-shield');

  // FX detection
  if (/(vintage|desgast|grunge|viejo|usado|urbano)/.test(p)) plan.fx!.push('grunge');
  if (/(contorno|borde|outline)/.test(p)) plan.fx!.push('outline');
  if (/(sombra|profundidad|3d)/.test(p)) plan.fx!.push('shadow');
  if (/(neon|cyber|streetwear|franja|racing)/.test(p)) plan.stripesAccent = true;

  // Quoted text extraction e.g. texto "ROBLOX"
  const quoteMatch = prompt.match(/["'«]([^"'»]{1,18})["'»]/);
  if (quoteMatch) {
    plan.frontText = quoteMatch[1].toUpperCase();
  }

  // Fallback smart details if user asked generically for details
  if (
    isDetailsOnly &&
    plan.stamps!.length === 0 &&
    plan.stickerIds!.length === 0 &&
    plan.fx!.length === 0
  ) {
    if (garment === 'shirt') {
      plan.stamps!.push('cuffs_hem', 'zipper');
      plan.shading = 'hoodie';
      plan.stripesAccent = true;
    } else {
      plan.stamps!.push('belt_buckle', 'cargo_pockets', 'sneakers');
      plan.shading = 'cargo';
    }
  }

  const summaryParts: string[] = [];
  if (plan.fabric) summaryParts.push(`tela ${plan.fabric}`);
  if (plan.shading) summaryParts.push(`sombreado ${plan.shading}`);
  if (plan.stamps?.length) summaryParts.push(`${plan.stamps.length} estampa(s) anatómica(s)`);
  if (plan.stickerIds?.length) summaryParts.push(`${plan.stickerIds.length} sticker(s)`);
  if (plan.cutouts?.length) summaryParts.push(`recortes transparentes`);
  if (plan.fx?.length) summaryParts.push(`FX (${plan.fx.join(', ')})`);

  return {
    providerUsed: 'IA Local BloxAtelier (Offline)',
    explanation: `Plan listo para ${garment === 'shirt' ? 'Camisa' : 'Pantalón'}: aplicaré ${
      summaryParts.length > 0 ? summaryParts.join(', ') : 'nuevos detalles y acabado'
    } usando ${primaryColor.toUpperCase()} y ${secondaryColor.toUpperCase()}.`,
    plan,
  };
}

const SYSTEM_PROMPT_JSON = `Eres un director de arte experto en ropa clásica 2D de Roblox (585x559).
Responde SIEMPRE en JSON válido (sin texto fuera del JSON) con esta estructura exacta:
{
  "explanation": "Explicación breve en español de qué diseño o detalles aplicarás y por qué quedarán bien en Roblox R6/R15.",
  "plan": {
    "mode": "create" | "add-details",
    "primaryColor": "#rrggbb",
    "secondaryColor": "#rrggbb",
    "fabric": "cotton" | "denim" | "plaid" | "stripes" | "camo" | "carbon" | "checker" | "gradient",
    "shading": "hoodie" | "tshirt" | "jacket" | "denim" | "cargo",
    "stamps": ["hoodie_cords"|"kangaroo_pocket"|"zipper"|"polo_collar"|"cuffs_hem"|"varsity_stripes"|"belt_buckle"|"jeans_pockets"|"cargo_pockets"|"sneakers"],
    "cutouts": ["neck_crew"|"neck_v"|"sleeves_short"|"sleeves_none"|"crop_top"|"shorts"|"ripped_knees"],
    "stickerIds": ["cyber-bolt"|"y2k-star"|"crown-vip"|"skull-street"|"racing-flames"|"tech-barcode"|"pixel-heart"|"saturn-planet"|"angel-wings"|"varsity-shield"],
    "frontText": "opcional max 12 chars",
    "backText": "opcional max 12 chars",
    "fx": ["outline"|"grunge"|"shadow"],
    "stripesAccent": true | false,
    "anatomyCalibration": {
      "torso": {"x":0.34,"y":0.23,"w":0.32,"h":0.31},
      "rightLimb": {"x":0.16,"y":0.24,"w":0.18,"h":0.33},
      "leftLimb": {"x":0.66,"y":0.24,"w":0.18,"h":0.33}
    }
  }
}
Omite campos que no necesites. Si recibes una imagen de un personaje/modelo 3D antropomórfico, incluye "anatomyCalibration" con las cajas normalizadas (0..1) donde está el torso y las extremidades de esa imagen.`;

function extractJsonBlock(text: string): any {
  const cleaned = text.replace(/```json/gi, '').replace(/```/g, '').trim();
  const first = cleaned.indexOf('{');
  const last = cleaned.lastIndexOf('}');
  if (first === -1 || last === -1) throw new Error('La IA no devolvió JSON válido.');
  return JSON.parse(cleaned.slice(first, last + 1));
}

/**
 * Calls the user's configured AI provider (Local, Google Gemini, OpenAI, Ollama Local, or Custom OpenAI-compatible).
 */
export async function askClothingAI(
  config: AIProviderConfig,
  prompt: string,
  garment: GarmentType,
  currentPrimary: string,
  currentSecondary: string,
  imageDataUrl?: string | null
): Promise<AIResponseResult> {
  if (config.provider === 'local') {
    return runLocalClothingAI(prompt, garment, currentPrimary, currentSecondary);
  }

  const userText = `Prenda actual en edición: ${
    garment === 'shirt' ? 'Camisa (Shirt 585x559)' : 'Pantalón (Pants 585x559)'
  }. Color principal actual: ${currentPrimary}, secundario: ${currentSecondary}.\nSolicitud del usuario: ${prompt}`;

  if (config.provider === 'gemini') {
    if (!config.apiKey.trim()) {
      throw new Error('Ingresa tu API Key de Google Gemini en la pestaña Config IA.');
    }
    const model = config.model.trim() || 'gemini-2.5-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(config.apiKey.trim())}`;

    const parts: any[] = [{ text: `${SYSTEM_PROMPT_JSON}\n\n${userText}` }];
    if (imageDataUrl && imageDataUrl.includes('base64,')) {
      const [meta, b64] = imageDataUrl.split('base64,');
      const mimeMatch = meta.match(/data:([^;]+);/);
      parts.push({
        inline_data: {
          mime_type: mimeMatch ? mimeMatch[1] : 'image/png',
          data: b64,
        },
      });
    }

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.5 },
      }),
    });
    if (!res.ok) {
      const errTxt = await res.text();
      throw new Error(`Error Gemini (${res.status}): ${errTxt.slice(0, 180)}`);
    }
    const data = await res.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const parsed = extractJsonBlock(rawText);
    return {
      explanation: parsed.explanation || 'Plan generado con Google Gemini.',
      plan: parsed.plan || { mode: 'add-details' },
      providerUsed: `Google Gemini (${model})`,
    };
  }

  // OpenAI, Ollama Local, or Custom OpenAI-compatible endpoint
  const endpointBase =
    config.provider === 'openai'
      ? 'https://api.openai.com/v1'
      : config.baseUrl.replace(/\/+$/, '');
  const model =
    config.model.trim() ||
    (config.provider === 'openai' ? 'gpt-4o-mini' : 'llama3.2');

  if (config.provider === 'openai' && !config.apiKey.trim()) {
    throw new Error('Ingresa tu API Key de OpenAI en la pestaña Config IA.');
  }

  const userContent: any =
    imageDataUrl && config.provider !== 'ollama'
      ? [
          { type: 'text', text: userText },
          { type: 'image_url', image_url: { url: imageDataUrl } },
        ]
      : userText;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (config.apiKey.trim()) {
    headers.Authorization = `Bearer ${config.apiKey.trim()}`;
  }

  const res = await fetch(`${endpointBase}/chat/completions`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model,
      temperature: 0.5,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT_JSON },
        { role: 'user', content: userContent },
      ],
    }),
  });

  if (!res.ok) {
    const errTxt = await res.text();
    throw new Error(`Error API (${res.status}): ${errTxt.slice(0, 180)}`);
  }

  const data = await res.json();
  const rawText = data?.choices?.[0]?.message?.content || '';
  const parsed = extractJsonBlock(rawText);
  return {
    explanation: parsed.explanation || `Plan generado con ${model}.`,
    plan: parsed.plan || { mode: 'add-details' },
    providerUsed: `${config.provider.toUpperCase()} (${model})`,
  };
}
