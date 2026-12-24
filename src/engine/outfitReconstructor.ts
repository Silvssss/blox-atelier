import { UV_FACE_MAP, UV_FACES } from './robloxUV';
import { createBlankCanvas } from './layerEngine';
import { hexToRgb, rgbToHex } from './colorUtils';
import { AnatomicalRegions, CharacterPoseMode } from './aiClothingEngine';

function shiftColorBrightness(hex: string, delta: number): string {
  const { r, g, b } = hexToRgb(hex);
  return rgbToHex(
    Math.max(0, Math.min(255, r + delta)),
    Math.max(0, Math.min(255, g + delta)),
    Math.max(0, Math.min(255, b + delta))
  );
}

export type UpperGarmentStyle =
  | 'vest_corset'
  | 'crop_top'
  | 'hoodie'
  | 'jacket'
  | 'dress_shirt'
  | 'tshirt'
  | 'sweater';

export type NecklineStyle =
  | 'collar_bow'
  | 'sweetheart'
  | 'v_neck'
  | 'crew'
  | 'collared'
  | 'strapless';

export type SleeveStyle =
  | 'long_gloves'
  | 'long_sleeve'
  | 'short_sleeve'
  | 'off_shoulder'
  | 'sleeveless';

export type BottomGarmentStyle =
  | 'shorts_stockings'
  | 'skirt_socks'
  | 'jeans'
  | 'cargo_pants'
  | 'shorts';

export interface DetectedOutfitBlueprint {
  upperStyle: UpperGarmentStyle;
  neckline: NecklineStyle;
  sleeveStyle: SleeveStyle;
  bottomStyle: BottomGarmentStyle;
  primaryFabric: string;
  secondaryFabric: string;
  trimColor: string;
  accentColor: string;
  shoeColor: string;
  bodyColor: string;
  cropHeight: number; // 0.56..1.0 on torso height
  gloveStartY: number; // 0.16..0.72 on arm height
  stockingStartY: number; // 0.16..0.72 on leg height
  accessories: {
    bowTie: boolean;
    collarTrim: boolean;
    chestBadge: boolean;
    laceTrim: boolean;
    frontButtonsOrLace: boolean;
    waistBelt: boolean;
    thighGarters: boolean;
    bootsOrShoes: boolean;
  };
  summary: string;
}

export const UPPER_STYLE_LABELS: Record<UpperGarmentStyle, string> = {
  vest_corset: 'Chaleco / Corsé ajustado',
  crop_top: 'Top corto (Crop Top)',
  hoodie: 'Hoodie / Sudadera',
  jacket: 'Chaqueta / Blazer',
  dress_shirt: 'Camisa / Blusa formal',
  tshirt: 'Camiseta clásica',
  sweater: 'Suéter tejido',
};

export const NECKLINE_LABELS: Record<NecklineStyle, string> = {
  collar_bow: 'Cuello + Moño',
  sweetheart: 'Escote corazón / V',
  v_neck: 'Cuello en V',
  crew: 'Cuello redondo',
  collared: 'Cuello solapa',
  strapless: 'Hombros descubiertos',
};

export const SLEEVE_LABELS: Record<SleeveStyle, string> = {
  long_gloves: 'Guantes largos con puño',
  long_sleeve: 'Manga larga completa',
  short_sleeve: 'Manga corta',
  off_shoulder: 'Manga caída (hombro libre)',
  sleeveless: 'Sin mangas',
};

export const BOTTOM_STYLE_LABELS: Record<BottomGarmentStyle, string> = {
  shorts_stockings: 'Short / Body + Medias altas',
  skirt_socks: 'Falda plisada + Medias',
  jeans: 'Jeans / Pantalón largo',
  cargo_pants: 'Pantalón cargo táctico',
  shorts: 'Shorts / Bermudas',
};

function isPixelSkin(
  r: number,
  g: number,
  b: number,
  bodyRgb: { r: number; g: number; b: number }
): boolean {
  const dist = Math.hypot(r - bodyRgb.r, g - bodyRgb.g, b - bodyRgb.b);
  if (dist < 48) return true;
  // Also catch shaded/lit versions of the same warm skin hue
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  const bodyLum = 0.299 * bodyRgb.r + 0.587 * bodyRgb.g + 0.114 * bodyRgb.b;
  if (lum < 48 || bodyLum < 48) return false;
  const rn = r / lum,
    gn = g / lum,
    bn = b / lum;
  const brn = bodyRgb.r / bodyLum,
    bgn = bodyRgb.g / bodyLum,
    bbn = bodyRgb.b / bodyLum;
  const chromaDist = Math.hypot(rn - brn, gn - bgn, bn - bbn);
  return chromaDist < 0.2 && lum > bodyLum * 0.45 && lum < bodyLum * 1.48;
}

function isPixelBg(
  r: number,
  g: number,
  b: number,
  a: number,
  bg: { r: number; g: number; b: number; a: number }
): boolean {
  if (a < 50) return true;
  if (bg.a < 200) return false;
  return (
    Math.abs(r - bg.r) + Math.abs(g - bg.g) + Math.abs(b - bg.b) <= 58
  );
}

/**
 * Analyzes a 3D character render (from a real .glb/.obj/.fbx model OR Front/Back PNGs)
 * and identifies WHAT clothing pieces, cuts, accessories, and exact fabric colors the character wears!
 */
export function analyzeOutfitBlueprint(
  frontImg: HTMLImageElement,
  regions: AnatomicalRegions,
  pose: CharacterPoseMode,
  bodyColor: string,
  meshNames: string[] = []
): DetectedOutfitBlueprint {
  const w = Math.min(360, frontImg.naturalWidth || frontImg.width);
  const h = Math.min(440, frontImg.naturalHeight || frontImg.height);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(frontImg, 0, 0, w, h);
  const imgData = ctx.getImageData(0, 0, w, h).data;
  const bg = { r: imgData[0], g: imgData[1], b: imgData[2], a: imgData[3] };
  const bodyRgb = hexToRgb(bodyColor);

  const sampleBand = (
    rx: number,
    ry: number,
    rw: number,
    rh: number
  ): {
    skinRatio: number;
    fabricRatio: number;
    lightTrimRatio: number;
    dominantFabric: string | null;
    brightColor: string | null;
    accentColor: string | null;
    avgLum: number;
  } => {
    const sx = Math.max(0, Math.floor(rx * w));
    const sy = Math.max(0, Math.floor(ry * h));
    const sw = Math.max(2, Math.min(w - sx, Math.floor(rw * w)));
    const sh = Math.max(2, Math.min(h - sy, Math.floor(rh * h)));

    let fg = 0,
      skin = 0,
      fabric = 0,
      lightTrim = 0;
    let fabR = 0,
      fabG = 0,
      fabB = 0;
    let trimR = 0,
      trimG = 0,
      trimB = 0;
    let bestSat = 0,
      accR = 203,
      accG = 213,
      accB = 225;
    let lumSum = 0;

    for (let y = sy; y < sy + sh; y++) {
      for (let x = sx; x < sx + sw; x++) {
        const i = (y * w + x) * 4;
        const r = imgData[i],
          g = imgData[i + 1],
          b = imgData[i + 2],
          a = imgData[i + 3];
        if (isPixelBg(r, g, b, a, bg)) continue;
        fg++;
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        lumSum += lum;

        if (isPixelSkin(r, g, b, bodyRgb)) {
          skin++;
        } else {
          const sat = Math.max(r, g, b) - Math.min(r, g, b);
          if (lum > 185 && sat < 45) {
            lightTrim++;
            trimR += r;
            trimG += g;
            trimB += b;
          } else {
            fabric++;
            fabR += r;
            fabG += g;
            fabB += b;
            if (sat > bestSat && lum > 55) {
              bestSat = sat;
              accR = r;
              accG = g;
              accB = b;
            }
          }
        }
      }
    }

    const total = Math.max(1, fg);
    return {
      skinRatio: skin / total,
      fabricRatio: fabric / total,
      lightTrimRatio: lightTrim / total,
      dominantFabric:
        fabric >= 6 ? rgbToHex(fabR / fabric, fabG / fabric, fabB / fabric) : null,
      brightColor:
        lightTrim >= 4
          ? rgbToHex(trimR / lightTrim, trimG / lightTrim, trimB / lightTrim)
          : null,
      accentColor: bestSat > 24 ? rgbToHex(accR, accG, accB) : null,
      avgLum: lumSum / total,
    };
  };

  // --- 1. ANALYZE TORSO BANDS ---
  const t = regions.torso;
  const collarBand = sampleBand(t.x + t.w * 0.2, t.y, t.w * 0.6, t.h * 0.22);
  const upperChestBand = sampleBand(t.x + t.w * 0.24, t.y + t.h * 0.14, t.w * 0.52, t.h * 0.22);
  const midTorsoBand = sampleBand(t.x + t.w * 0.12, t.y + t.h * 0.24, t.w * 0.76, t.h * 0.44);
  const lowerWaistBand = sampleBand(t.x + t.w * 0.22, t.y + t.h * 0.68, t.w * 0.56, t.h * 0.30);
  const badgeSpot = sampleBand(t.x + t.w * 0.56, t.y + t.h * 0.24, t.w * 0.28, t.h * 0.24);

  // --- 2. ANALYZE ARMS (handle T-Pose horizontally vs vertical) ---
  const rArm = regions.rightLimb;
  let armShoulderSkin = 0;
  let armLowerFabric = 0;
  let armFabricColor: string | null = null;
  let armTrimColor: string | null = null;
  let detectedGloveStartY = 0.28;

  if (pose === 't-pose') {
    // In Front T-Pose, rightLimb extends left: shoulder is at right edge (x + w), hand is at left edge (x)
    const shoulderPart = sampleBand(rArm.x + rArm.w * 0.68, rArm.y, rArm.w * 0.3, rArm.h);
    const midPart = sampleBand(rArm.x + rArm.w * 0.32, rArm.y, rArm.w * 0.36, rArm.h);
    const wristPart = sampleBand(rArm.x + rArm.w * 0.04, rArm.y, rArm.w * 0.3, rArm.h);
    armShoulderSkin = shoulderPart.skinRatio;
    armLowerFabric = Math.max(midPart.fabricRatio, wristPart.fabricRatio);
    armFabricColor = midPart.dominantFabric || wristPart.dominantFabric || shoulderPart.dominantFabric;
    armTrimColor = midPart.brightColor || shoulderPart.brightColor;
    if (armShoulderSkin > 0.38 && armLowerFabric > 0.35) {
      detectedGloveStartY = midPart.skinRatio > 0.45 ? 0.52 : 0.28;
    }
  } else {
    const shoulderPart = sampleBand(rArm.x, rArm.y, rArm.w, rArm.h * 0.32);
    const midPart = sampleBand(rArm.x, rArm.y + rArm.h * 0.32, rArm.w, rArm.h * 0.36);
    const wristPart = sampleBand(rArm.x, rArm.y + rArm.h * 0.68, rArm.w, rArm.h * 0.3);
    armShoulderSkin = shoulderPart.skinRatio;
    armLowerFabric = Math.max(midPart.fabricRatio, wristPart.fabricRatio);
    armFabricColor = midPart.dominantFabric || wristPart.dominantFabric || shoulderPart.dominantFabric;
    armTrimColor = midPart.brightColor || shoulderPart.brightColor;
    if (armShoulderSkin > 0.38 && armLowerFabric > 0.35) {
      detectedGloveStartY = midPart.skinRatio > 0.45 ? 0.52 : 0.28;
    }
  }

  // --- 3. ANALYZE LEGS (below torso/hips) ---
  const legTopY = Math.min(0.84, t.y + t.h * 1.08);
  const legH = Math.max(0.14, 0.96 - legTopY);
  const legX = Math.max(0.05, t.x - t.w * 0.08);
  const legW = Math.min(0.9, t.w * 1.16);
  const upperThighBand = sampleBand(legX, legTopY + legH * 0.12, legW, legH * 0.24);
  const midLegBand = sampleBand(legX, legTopY + legH * 0.40, legW, legH * 0.34);
  const footBand = sampleBand(legX, legTopY + legH * 0.74, legW, legH * 0.24);

  // --- 4. COMBINE WITH 3D MESH / MATERIAL NAMES IF A 3D MODEL FILE WAS UPLOADED ---
  const meshText = meshNames.join(' ').toLowerCase();

  let upperStyle: UpperGarmentStyle = 'tshirt';
  let neckline: NecklineStyle = 'crew';
  let sleeveStyle: SleeveStyle = 'long_sleeve';
  let bottomStyle: BottomGarmentStyle = 'jeans';
  let cropHeight = 1.0;

  // Determine Upper Garment Style
  if (/(hoodie|sweatshirt|capucha|sudadera)/.test(meshText)) {
    upperStyle = 'hoodie';
    neckline = 'crew';
  } else if (/(jacket|blazer|coat|chaqueta|varsity)/.test(meshText)) {
    upperStyle = 'jacket';
    neckline = 'collared';
  } else if (/(corset|vest|bodysuit|bunny|maid|chaleco|busto)/.test(meshText)) {
    upperStyle = 'vest_corset';
    neckline = collarBand.lightTrimRatio > 0.08 ? 'collar_bow' : 'sweetheart';
    cropHeight = lowerWaistBand.skinRatio > 0.28 ? 0.78 : 0.96;
  } else if (/(crop|top|halter)/.test(meshText)) {
    upperStyle = 'crop_top';
    neckline = 'v_neck';
    cropHeight = 0.72;
  } else if (/(sweater|knit|jersey|sueter)/.test(meshText)) {
    upperStyle = 'sweater';
    neckline = 'crew';
  } else if (/(shirt|blouse|camisa|polo)/.test(meshText)) {
    upperStyle = 'dress_shirt';
    neckline = 'collared';
  } else {
    // Visual heuristics from torso skin/trim ratios!
    const hasExposedMidriff = lowerWaistBand.skinRatio > 0.22;
    const hasOpenChest = upperChestBand.skinRatio > 0.22;
    const hasWhiteCollar = collarBand.lightTrimRatio > 0.07;

    if (hasOpenChest || (hasWhiteCollar && hasExposedMidriff) || (armShoulderSkin > 0.34 && midTorsoBand.fabricRatio > 0.35)) {
      upperStyle = 'vest_corset';
      neckline = hasWhiteCollar ? 'collar_bow' : 'sweetheart';
      cropHeight = hasExposedMidriff ? 0.80 : 0.96;
    } else if (hasExposedMidriff) {
      upperStyle = 'crop_top';
      neckline = hasOpenChest ? 'v_neck' : 'crew';
      cropHeight = 0.74;
    } else if (hasWhiteCollar) {
      upperStyle = 'jacket';
      neckline = 'collared';
    } else {
      upperStyle = 'tshirt';
      neckline = 'crew';
    }
  }

  // Determine Sleeve Style
  if (/(glove|guante|opera|mitten)/.test(meshText)) {
    sleeveStyle = 'long_gloves';
  } else if (/(sleeveless|tank|strapless)/.test(meshText)) {
    sleeveStyle = 'sleeveless';
  } else if (armShoulderSkin > 0.32 && armLowerFabric > 0.28) {
    sleeveStyle = 'long_gloves';
  } else if (armShoulderSkin < 0.25 && armLowerFabric < 0.22) {
    sleeveStyle = 'short_sleeve';
  } else if (armShoulderSkin > 0.55 && armLowerFabric < 0.2) {
    sleeveStyle = 'sleeveless';
  } else {
    sleeveStyle = 'long_sleeve';
  }

  // Determine Bottom Style
  let stockingStartY = 0.32;
  if (/(skirt|falda|pleat|ruffle)/.test(meshText)) {
    bottomStyle = 'skirt_socks';
    stockingStartY = 0.38;
  } else if (/(stocking|thigh|tights|media|legging|garter|bunny)/.test(meshText)) {
    bottomStyle = 'shorts_stockings';
    stockingStartY = upperThighBand.skinRatio > 0.3 ? 0.30 : 0.22;
  } else if (/(cargo|tactic)/.test(meshText)) {
    bottomStyle = 'cargo_pants';
  } else if (/(short|bermuda)/.test(meshText) && midLegBand.skinRatio > 0.45) {
    bottomStyle = 'shorts';
  } else if (upperThighBand.skinRatio > 0.2 && midLegBand.fabricRatio > 0.32) {
    bottomStyle = 'shorts_stockings';
    stockingStartY = 0.28;
  } else if (midLegBand.skinRatio > 0.42) {
    bottomStyle = 'shorts';
  } else {
    bottomStyle = 'jeans';
  }

  // Determine Colors
  const primaryFabric =
    midTorsoBand.dominantFabric || armFabricColor || '#171a22';
  const secondaryFabric =
    midLegBand.dominantFabric || armFabricColor || primaryFabric;
  const trimColor =
    collarBand.brightColor ||
    armTrimColor ||
    upperThighBand.brightColor ||
    '#eef2f7';
  const accentColor =
    badgeSpot.brightColor ||
    badgeSpot.accentColor ||
    midTorsoBand.accentColor ||
    '#cbd5e1';
  const shoeColor =
    footBand.dominantFabric || shiftColorBrightness(secondaryFabric, -18);

  // Accessories
  const hasBow =
    /(bow|tie|ribbon|mono|corbatin)/.test(meshText) ||
    (upperStyle === 'vest_corset' && collarBand.lightTrimRatio > 0.05);
  const hasCollarTrim =
    /(collar|lapel|cuello)/.test(meshText) ||
    collarBand.lightTrimRatio > 0.05 ||
    upperStyle === 'vest_corset' ||
    upperStyle === 'dress_shirt';
  const hasBadge =
    /(badge|emblem|tag|pin|logo|placa)/.test(meshText) ||
    badgeSpot.lightTrimRatio > 0.06 ||
    Boolean(badgeSpot.accentColor);
  const hasLace =
    /(lace|frill|ruffle|encaje|cuff)/.test(meshText) ||
    collarBand.lightTrimRatio > 0.06 ||
    Boolean(armTrimColor) ||
    upperStyle === 'vest_corset' ||
    bottomStyle === 'shorts_stockings' ||
    bottomStyle === 'skirt_socks';
  const hasBelt =
    /(belt|buckle|waist|cinturon)/.test(meshText) ||
    bottomStyle === 'jeans' ||
    bottomStyle === 'cargo_pants' ||
    bottomStyle === 'skirt_socks';
  const hasGarters =
    /(garter|strap|harness|liga)/.test(meshText) ||
    bottomStyle === 'skirt_socks';

  const blueprint: DetectedOutfitBlueprint = {
    upperStyle,
    neckline,
    sleeveStyle,
    bottomStyle,
    primaryFabric,
    secondaryFabric,
    trimColor,
    accentColor,
    shoeColor,
    bodyColor,
    cropHeight,
    gloveStartY: detectedGloveStartY,
    stockingStartY,
    accessories: {
      bowTie: hasBow,
      collarTrim: hasCollarTrim,
      chestBadge: hasBadge,
      laceTrim: hasLace,
      frontButtonsOrLace:
        upperStyle === 'vest_corset' ||
        upperStyle === 'dress_shirt' ||
        upperStyle === 'jacket',
      waistBelt: hasBelt,
      thighGarters: hasGarters,
      bootsOrShoes: true,
    },
    summary: '',
  };

  blueprint.summary = buildBlueprintSummary(blueprint);
  return blueprint;
}

export function buildBlueprintSummary(bp: DetectedOutfitBlueprint): string {
  const extras: string[] = [];
  if (bp.accessories.bowTie) extras.push('moño');
  if (bp.accessories.collarTrim) extras.push('cuello');
  if (bp.accessories.chestBadge) extras.push('placa/insignia');
  if (bp.accessories.laceTrim) extras.push('encaje/puños');
  if (bp.accessories.waistBelt) extras.push('cinturón');
  if (bp.accessories.thighGarters) extras.push('ligas');
  return `${UPPER_STYLE_LABELS[bp.upperStyle]} · ${SLEEVE_LABELS[bp.sleeveStyle]} · ${
    BOTTOM_STYLE_LABELS[bp.bottomStyle]
  }${extras.length ? ` (${extras.join(', ')})` : ''}`;
}

/**
 * Draws a scalloped 2D lace trim horizontally across [x, x+w] at y.
 */
function drawScallopedLace(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  color: string,
  radius = 3.5,
  direction: 'up' | 'down' = 'up'
) {
  ctx.save();
  // Soft drop contact shadow beneath lace onto fabric
  ctx.fillStyle = 'rgba(0,0,0,0.34)';
  ctx.fillRect(x, direction === 'up' ? y + 2 : y - 4, w, 2.5);

  ctx.fillStyle = color;
  ctx.strokeStyle = 'rgba(0,0,0,0.42)';
  ctx.lineWidth = 0.85;
  ctx.fillRect(x, y - 2, w, 4.2);

  const step = radius * 2;
  const count = Math.ceil(w / step);
  for (let i = 0; i < count; i++) {
    const cx = x + i * step + radius;
    ctx.beginPath();
    if (direction === 'up') {
      ctx.arc(cx, y - 2, radius, Math.PI, 0);
    } else {
      ctx.arc(cx, y + 2.2, radius, 0, Math.PI);
    }
    ctx.fill();
    ctx.stroke();

    // Subtle delicate lace eyelet pinhole
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.arc(cx, direction === 'up' ? y - 2.6 : y + 2.6, 0.85, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = color;
  }
  ctx.restore();
}

/**
 * Draws rich 2D Roblox Catalog cylindrical fabric shading + subtle cloth fold creases!
 */
function drawFabricShadeOverlay(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  strength = 0.28
) {
  ctx.save();
  // Cylindrical side wrap ambient occlusion + central highlight
  const hGrad = ctx.createLinearGradient(x, y, x + w, y);
  hGrad.addColorStop(0, `rgba(0,0,0,${strength * 1.15})`);
  hGrad.addColorStop(0.14, `rgba(0,0,0,${strength * 0.35})`);
  hGrad.addColorStop(0.32, 'rgba(255,255,255,0.09)');
  hGrad.addColorStop(0.5, 'rgba(255,255,255,0.13)');
  hGrad.addColorStop(0.68, 'rgba(255,255,255,0.06)');
  hGrad.addColorStop(0.86, `rgba(0,0,0,${strength * 0.35})`);
  hGrad.addColorStop(1, `rgba(0,0,0,${strength * 1.15})`);
  ctx.fillStyle = hGrad;
  ctx.fillRect(x, y, w, h);

  // Vertical top studio sheen & bottom hem shadow
  const vGrad = ctx.createLinearGradient(x, y, x, y + h);
  vGrad.addColorStop(0, 'rgba(255,255,255,0.10)');
  vGrad.addColorStop(0.35, 'rgba(255,255,255,0.02)');
  vGrad.addColorStop(0.72, 'rgba(0,0,0,0.04)');
  vGrad.addColorStop(1, `rgba(0,0,0,${strength * 0.95})`);
  ctx.fillStyle = vGrad;
  ctx.fillRect(x, y, w, h);

  // Subtle diagonal tension fold lines (gives authentic pro Roblox clothing feel!)
  if (h >= 36 && w >= 48) {
    ctx.strokeStyle = 'rgba(0,0,0,0.16)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x + w * 0.12, y + h * 0.32);
    ctx.quadraticCurveTo(x + w * 0.34, y + h * 0.38, x + w * 0.44, y + h * 0.44);
    ctx.moveTo(x + w * 0.88, y + h * 0.32);
    ctx.quadraticCurveTo(x + w * 0.66, y + h * 0.38, x + w * 0.56, y + h * 0.44);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255,255,255,0.07)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(x + w * 0.14, y + h * 0.30);
    ctx.quadraticCurveTo(x + w * 0.34, y + h * 0.36, x + w * 0.43, y + h * 0.42);
    ctx.moveTo(x + w * 0.86, y + h * 0.30);
    ctx.quadraticCurveTo(x + w * 0.66, y + h * 0.36, x + w * 0.57, y + h * 0.42);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Synthesizes 100% CLEAN, ZERO-BUG, VECTOR-SHARP, SEAM-ALIGNED 585x559 ROBLOX R6
 * Classic Shirt AND Pants directly from a DetectedOutfitBlueprint!
 * Zero stretched photos, zero blurry side smears, zero gray alpha halos — 100% upload-ready!
 */
export function synthesizeCleanR6Outfit(
  bp: DetectedOutfitBlueprint
): {
  shirtCanvas: HTMLCanvasElement;
  pantsCanvas: HTMLCanvasElement;
} {
  const shirt = createBlankCanvas();
  const sctx = shirt.getContext('2d')!;
  const pants = createBlankCanvas();
  const pctx = pants.getContext('2d')!;

  const fab1 = bp.primaryFabric;
  const fab1Dark = shiftColorBrightness(fab1, -24);
  const fab1Light = shiftColorBrightness(fab1, 22);
  const fab2 = bp.secondaryFabric;
  const fab2Dark = shiftColorBrightness(fab2, -22);
  const trim = bp.trimColor;
  const trimDark = shiftColorBrightness(trim, -26);
  const acc = bp.accentColor;
  const shoe = bp.shoeColor;
  const shoeLight = shiftColorBrightness(shoe, 28);

  const tf = UV_FACE_MAP.torso_front;
  const tb = UV_FACE_MAP.torso_back;
  const tr = UV_FACE_MAP.torso_r;
  const tl = UV_FACE_MAP.torso_l;
  const tu = UV_FACE_MAP.torso_up;
  const td = UV_FACE_MAP.torso_down;

  const hemY = Math.round(tf.h * Math.max(0.56, Math.min(1.0, bp.cropHeight)));

  // =========================================================================
  // 1. SYNTHESIZE CLEAN R6 SHIRT TORSO (FRONT, BACK, DER, IZQ, UP, DOWN)
  // =========================================================================
  const drawClipped = (
    ctx: CanvasRenderingContext2D,
    faceId: string,
    fn: (f: { x: number; y: number; w: number; h: number }) => void
  ) => {
    const f = UV_FACE_MAP[faceId];
    if (!f) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(f.x, f.y, f.w, f.h);
    ctx.clip();
    fn(f);
    ctx.restore();
  };

  // --- TORSO FRONT ---
  drawClipped(sctx, 'torso_front', (f) => {
    const cx = f.x + 64;
    const isCorset = bp.upperStyle === 'vest_corset';
    const isCrop = bp.upperStyle === 'crop_top';
    const isJacket = bp.upperStyle === 'jacket';
    const isHoodie = bp.upperStyle === 'hoodie';
    const isDressShirt = bp.upperStyle === 'dress_shirt';

    // Base torso fabric shape
    sctx.fillStyle = fab1;
    if (isCorset || isCrop) {
      // Sculpted V-hem / corset bottom edge!
      sctx.beginPath();
      sctx.moveTo(f.x, f.y);
      sctx.lineTo(f.x + f.w, f.y);
      sctx.lineTo(f.x + f.w, f.y + hemY - (isCorset ? 6 : 0));
      if (isCorset) {
        sctx.quadraticCurveTo(cx + 28, f.y + hemY + 4, cx, f.y + Math.min(126, hemY + 14));
        sctx.quadraticCurveTo(cx - 28, f.y + hemY + 4, f.x, f.y + hemY - 6);
      } else {
        // Pointed crop hem
        sctx.lineTo(cx + 16, f.y + hemY);
        sctx.lineTo(cx, f.y + hemY - 12);
        sctx.lineTo(cx - 16, f.y + hemY);
        sctx.lineTo(f.x, f.y + hemY);
      }
      sctx.closePath();
      sctx.fill();
    } else {
      sctx.fillRect(f.x, f.y, f.w, f.h);
    }

    // Crisp cylindrical cloth shading
    drawFabricShadeOverlay(sctx, f.x, f.y, f.w, Math.min(f.h, hemY + 14), 0.3);

    // Garment-specific structured tailoring details
    if (isCorset) {
      // Princess seams + subtle bust contour lines on fabric
      sctx.strokeStyle = fab1Dark;
      sctx.lineWidth = 2;
      sctx.beginPath();
      sctx.moveTo(cx - 28, f.y + 34);
      sctx.quadraticCurveTo(cx - 22, f.y + 62, cx - 26, f.y + hemY - 6);
      sctx.moveTo(cx + 28, f.y + 34);
      sctx.quadraticCurveTo(cx + 22, f.y + 62, cx + 26, f.y + hemY - 6);
      sctx.stroke();

      // Soft upper bust sheen highlights
      for (const dir of [-1, 1]) {
        const g = sctx.createRadialGradient(
          cx + dir * 24,
          f.y + 46,
          2,
          cx + dir * 24,
          f.y + 46,
          22
        );
        g.addColorStop(0, 'rgba(255,255,255,0.13)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        sctx.fillStyle = g;
        sctx.beginPath();
        sctx.arc(cx + dir * 24, f.y + 46, 22, 0, Math.PI * 2);
        sctx.fill();
      }

      // Clean white/trim outline along bottom hem
      if (bp.accessories.laceTrim) {
        sctx.strokeStyle = trim;
        sctx.lineWidth = 2.2;
        sctx.beginPath();
        sctx.moveTo(f.x, f.y + hemY - 6);
        sctx.quadraticCurveTo(cx - 28, f.y + hemY + 4, cx, f.y + Math.min(126, hemY + 14));
        sctx.quadraticCurveTo(cx + 28, f.y + hemY + 4, f.x + f.w, f.y + hemY - 6);
        sctx.stroke();
      }
    } else if (isJacket) {
      // Inner undershirt panel in center
      sctx.fillStyle = trim;
      sctx.fillRect(cx - 16, f.y, 32, f.h);
      drawFabricShadeOverlay(sctx, cx - 16, f.y, 32, f.h, 0.16);
      // Tailored jacket lapels
      sctx.fillStyle = fab1Light;
      sctx.strokeStyle = fab1Dark;
      sctx.lineWidth = 1.6;
      for (const dir of [-1, 1]) {
        sctx.beginPath();
        sctx.moveTo(cx + dir * 16, f.y);
        sctx.lineTo(cx + dir * 38, f.y + 18);
        sctx.lineTo(cx + dir * 26, f.y + 52);
        sctx.lineTo(cx + dir * 16, f.y + 62);
        sctx.closePath();
        sctx.fill();
        sctx.stroke();
      }
    } else if (isHoodie) {
      // Kangaroo pocket + drawstrings + ribbed hem
      sctx.fillStyle = fab1Dark;
      sctx.fillRect(f.x, f.y + 114, f.w, 14);
      sctx.strokeStyle = 'rgba(0,0,0,0.28)';
      for (let rx = f.x + 3; rx < f.x + f.w; rx += 5) {
        sctx.beginPath();
        sctx.moveTo(rx, f.y + 114);
        sctx.lineTo(rx, f.y + 128);
        sctx.stroke();
      }
      // Pocket
      sctx.fillStyle = shiftColorBrightness(fab1, -10);
      sctx.strokeStyle = fab1Dark;
      sctx.lineWidth = 1.8;
      sctx.beginPath();
      sctx.moveTo(cx - 34, f.y + 74);
      sctx.lineTo(cx + 34, f.y + 74);
      sctx.lineTo(cx + 42, f.y + 112);
      sctx.lineTo(cx - 42, f.y + 112);
      sctx.closePath();
      sctx.fill();
      sctx.stroke();
      // Drawstrings
      sctx.strokeStyle = trim;
      sctx.lineWidth = 2.4;
      sctx.beginPath();
      sctx.moveTo(cx - 10, f.y + 14);
      sctx.lineTo(cx - 12, f.y + 52);
      sctx.moveTo(cx + 10, f.y + 14);
      sctx.lineTo(cx + 12, f.y + 52);
      sctx.stroke();
    } else if (isDressShirt) {
      // Center button placket
      sctx.fillStyle = fab1Light;
      sctx.fillRect(cx - 7, f.y + 14, 14, f.h - 14);
      sctx.strokeStyle = fab1Dark;
      sctx.lineWidth = 1.2;
      sctx.strokeRect(cx - 7, f.y + 14, 14, f.h - 14);
    } else if (bp.upperStyle === 'sweater') {
      // Soft horizontal knit bands + ribbed hem
      sctx.strokeStyle = 'rgba(255,255,255,0.06)';
      sctx.lineWidth = 1.5;
      for (let ry = f.y + 6; ry < f.y + 112; ry += 6) {
        sctx.beginPath();
        sctx.moveTo(f.x, ry);
        sctx.lineTo(f.x + f.w, ry);
        sctx.stroke();
      }
      sctx.fillStyle = fab1Dark;
      sctx.fillRect(f.x, f.y + 114, f.w, 14);
    }

    // Center front buttons / lacing detail
    if (bp.accessories.frontButtonsOrLace && !isHoodie) {
      if (isCorset) {
        // Vertical corset seam + crisp tiny buttons/studs
        sctx.strokeStyle = fab1Dark;
        sctx.lineWidth = 1.5;
        sctx.beginPath();
        sctx.moveTo(cx, f.y + 42);
        sctx.lineTo(cx, f.y + Math.min(122, hemY + 10));
        sctx.stroke();
        for (let by = f.y + 52; by <= f.y + Math.min(114, hemY); by += 14) {
          sctx.fillStyle = acc;
          sctx.beginPath();
          sctx.arc(cx, by, 2.3, 0, Math.PI * 2);
          sctx.fill();
        }
      } else {
        for (let by = f.y + 28; by <= f.y + 112; by += 18) {
          sctx.fillStyle = acc;
          sctx.beginPath();
          sctx.arc(cx, by, 2.6, 0, Math.PI * 2);
          sctx.fill();
          sctx.strokeStyle = 'rgba(0,0,0,0.4)';
          sctx.lineWidth = 0.8;
          sctx.stroke();
        }
      }
    }

    // --- CLEAN TRANSPARENT NECKLINE CUTOUT (ZERO GRAY HALO!) ---
    sctx.save();
    sctx.globalCompositeOperation = 'destination-out';
    if (bp.neckline === 'strapless') {
      // Bare shoulders + sweetheart top edge
      sctx.fillRect(f.x, f.y, f.w, 28);
    } else if (bp.neckline === 'sweetheart' || bp.neckline === 'collar_bow') {
      // Deep clean sweetheart / V chest window + bare upper shoulders for vest/corset
      if (isCorset) {
        // Expose clean shoulder triangles on top-left and top-right if bare-shoulder style
        if (bp.sleeveStyle === 'long_gloves' || bp.sleeveStyle === 'sleeveless') {
          sctx.beginPath();
          sctx.moveTo(f.x, f.y);
          sctx.lineTo(f.x + 28, f.y);
          sctx.quadraticCurveTo(f.x + 14, f.y + 26, f.x, f.y + 30);
          sctx.closePath();
          sctx.fill();

          sctx.beginPath();
          sctx.moveTo(f.x + f.w, f.y);
          sctx.lineTo(f.x + f.w - 28, f.y);
          sctx.quadraticCurveTo(f.x + f.w - 14, f.y + 26, f.x + f.w, f.y + 30);
          sctx.closePath();
          sctx.fill();
        }
      }
      // Clean sweetheart / keyhole V chest opening
      sctx.beginPath();
      sctx.moveTo(cx - 26, f.y);
      sctx.lineTo(cx + 26, f.y);
      sctx.quadraticCurveTo(cx + 16, f.y + 26, cx, f.y + 42);
      sctx.quadraticCurveTo(cx - 16, f.y + 26, cx - 26, f.y);
      sctx.closePath();
      sctx.fill();
    } else if (bp.neckline === 'v_neck') {
      sctx.beginPath();
      sctx.moveTo(cx - 24, f.y);
      sctx.lineTo(cx + 24, f.y);
      sctx.lineTo(cx, f.y + 30);
      sctx.closePath();
      sctx.fill();
    } else {
      // Crisp crew / collared neck cut
      sctx.beginPath();
      sctx.ellipse(cx, f.y, 24, 14, 0, 0, Math.PI * 2);
      sctx.fill();
    }
    sctx.restore();

    // --- CRISP WHITE COLLAR / TRIM LAPELS OVER NECKLINE ---
    if (bp.accessories.collarTrim) {
      sctx.fillStyle = trim;
      sctx.strokeStyle = trimDark;
      sctx.lineWidth = 1.4;
      if (bp.neckline === 'collar_bow' || bp.neckline === 'sweetheart') {
        // Crisp formal winged collar points framing the chest window
        for (const dir of [-1, 1]) {
          sctx.beginPath();
          sctx.moveTo(cx + dir * 6, f.y + 2);
          sctx.lineTo(cx + dir * 32, f.y + 1);
          sctx.lineTo(cx + dir * 24, f.y + 20);
          sctx.lineTo(cx + dir * 10, f.y + 12);
          sctx.closePath();
          sctx.fill();
          sctx.stroke();
        }
        // Optional crisp white sweetheart trim along the vest V-edge
        if (bp.accessories.laceTrim) {
          sctx.strokeStyle = trim;
          sctx.lineWidth = 2.4;
          sctx.beginPath();
          sctx.moveTo(cx - 25, f.y + 8);
          sctx.quadraticCurveTo(cx - 16, f.y + 28, cx, f.y + 42);
          sctx.quadraticCurveTo(cx + 16, f.y + 28, cx + 25, f.y + 8);
          sctx.stroke();
        }
      } else {
        // Classic shirt/polo collar
        for (const dir of [-1, 1]) {
          sctx.beginPath();
          sctx.moveTo(cx, f.y + 12);
          sctx.lineTo(cx + dir * 26, f.y + 2);
          sctx.lineTo(cx + dir * 22, f.y + 24);
          sctx.closePath();
          sctx.fill();
          sctx.stroke();
        }
      }
    }

    // --- CRISP 2D BOW TIE ---
    if (bp.accessories.bowTie) {
      const by = f.y + 10;
      sctx.fillStyle = fab1;
      sctx.strokeStyle = trim;
      sctx.lineWidth = 1.3;
      // Left & right bow wings
      for (const dir of [-1, 1]) {
        sctx.beginPath();
        sctx.moveTo(cx, by);
        sctx.lineTo(cx + dir * 17, by - 7);
        sctx.quadraticCurveTo(cx + dir * 20, by, cx + dir * 17, by + 7);
        sctx.closePath();
        sctx.fill();
        sctx.stroke();
      }
      // Center knot
      sctx.fillStyle = fab1Light;
      sctx.beginPath();
      sctx.roundRect(cx - 4.5, by - 4.5, 9, 9, 2.5);
      sctx.fill();
      sctx.stroke();
    }

    // --- CRISP CHEST BADGE / NAMEPLATE ---
    if (bp.accessories.chestBadge) {
      const bx = f.x + 86;
      const by = f.y + 40;
      sctx.fillStyle = acc;
      sctx.strokeStyle = 'rgba(0,0,0,0.45)';
      sctx.lineWidth = 1.2;
      sctx.beginPath();
      sctx.roundRect(bx, by, 24, 10, 2);
      sctx.fill();
      sctx.stroke();
      // Subtle glossy bar inside badge
      sctx.fillStyle = 'rgba(255,255,255,0.55)';
      sctx.fillRect(bx + 3, by + 2.5, 16, 2);
      sctx.fillStyle = 'rgba(0,0,0,0.35)';
      sctx.fillRect(bx + 3, by + 6, 12, 1.5);
    }
  });

  // --- TORSO BACK (100% CLEAN & SYMMETRICAL!) ---
  drawClipped(sctx, 'torso_back', (f) => {
    const cx = f.x + 64;
    const isCorset = bp.upperStyle === 'vest_corset';
    const isCrop = bp.upperStyle === 'crop_top';
    const backBottomY = isCorset || isCrop ? hemY : f.h;

    sctx.fillStyle = fab1;
    sctx.fillRect(f.x, f.y, f.w, backBottomY);
    drawFabricShadeOverlay(sctx, f.x, f.y, f.w, backBottomY, 0.3);

    // Clean bare shoulders / open-back trim if corset with sleeveless/gloves
    if (isCorset && (bp.sleeveStyle === 'long_gloves' || bp.sleeveStyle === 'sleeveless')) {
      sctx.save();
      sctx.globalCompositeOperation = 'destination-out';
      sctx.beginPath();
      sctx.moveTo(f.x, f.y);
      sctx.lineTo(f.x + 28, f.y);
      sctx.quadraticCurveTo(f.x + 14, f.y + 26, f.x, f.y + 30);
      sctx.closePath();
      sctx.fill();
      sctx.beginPath();
      sctx.moveTo(f.x + f.w, f.y);
      sctx.lineTo(f.x + f.w - 28, f.y);
      sctx.quadraticCurveTo(f.x + f.w - 14, f.y + 26, f.x + f.w, f.y + 30);
      sctx.closePath();
      sctx.fill();
      sctx.restore();
    }

    // Back collar band
    if (bp.accessories.collarTrim) {
      sctx.fillStyle = trim;
      sctx.fillRect(cx - 26, f.y, 52, 9);
      sctx.fillStyle = trimDark;
      sctx.fillRect(cx - 26, f.y + 8, 52, 2);
    }

    // Back corset seams / lacing or hoodie hood
    if (isCorset) {
      sctx.strokeStyle = fab1Dark;
      sctx.lineWidth = 1.8;
      sctx.beginPath();
      sctx.moveTo(cx, f.y + 12);
      sctx.lineTo(cx, f.y + backBottomY - 6);
      sctx.moveTo(cx - 26, f.y + 22);
      sctx.lineTo(cx - 22, f.y + backBottomY - 6);
      sctx.moveTo(cx + 26, f.y + 22);
      sctx.lineTo(cx + 22, f.y + backBottomY - 6);
      sctx.stroke();

      if (bp.accessories.laceTrim) {
        sctx.fillStyle = trim;
        sctx.fillRect(f.x, f.y + backBottomY - 3, f.w, 3);
      }
    } else if (bp.upperStyle === 'hoodie') {
      // Crisp folded hood resting on upper back!
      sctx.fillStyle = fab1Dark;
      sctx.beginPath();
      sctx.roundRect(cx - 42, f.y, 84, 44, [0, 0, 18, 18]);
      sctx.fill();
      sctx.fillStyle = fab1;
      sctx.beginPath();
      sctx.roundRect(cx - 38, f.y, 76, 38, [0, 0, 15, 15]);
      sctx.fill();
      sctx.fillStyle = fab1Dark;
      sctx.fillRect(f.x, f.y + 114, f.w, 14);
    } else if (bp.upperStyle === 'sweater') {
      sctx.fillStyle = fab1Dark;
      sctx.fillRect(f.x, f.y + 114, f.w, 14);
    }
  });

  // --- TORSO SIDES (DER & IZQ) — ZERO STRETCHED SMEARS! EXACT SEAM HEIGHT! ---
  const sideTopY =
    bp.upperStyle === 'vest_corset' &&
    (bp.sleeveStyle === 'long_gloves' || bp.sleeveStyle === 'sleeveless')
      ? 30
      : 0;
  const sideBotY =
    bp.upperStyle === 'vest_corset'
      ? hemY - 6
      : bp.upperStyle === 'crop_top'
      ? hemY
      : 128;

  for (const sideId of ['torso_r', 'torso_l']) {
    drawClipped(sctx, sideId, (f) => {
      sctx.fillStyle = fab1;
      sctx.fillRect(f.x, f.y + sideTopY, f.w, sideBotY - sideTopY);
      drawFabricShadeOverlay(sctx, f.x, f.y + sideTopY, f.w, sideBotY - sideTopY, 0.25);

      // Subtle vertical side seam
      sctx.strokeStyle = fab1Dark;
      sctx.lineWidth = 1.5;
      sctx.beginPath();
      sctx.moveTo(f.x + 32, f.y + sideTopY);
      sctx.lineTo(f.x + 32, f.y + sideBotY);
      sctx.stroke();

      if (bp.accessories.laceTrim && (bp.upperStyle === 'vest_corset' || bp.upperStyle === 'crop_top')) {
        sctx.fillStyle = trim;
        sctx.fillRect(f.x, f.y + sideBotY - 3, f.w, 3);
      }
      if (bp.upperStyle === 'hoodie' || bp.upperStyle === 'sweater') {
        sctx.fillStyle = fab1Dark;
        sctx.fillRect(f.x, f.y + 114, f.w, 14);
      }
    });
  }

  // --- TORSO UP (SHOULDERS + CLEAN ROUND NECK HOLE) ---
  drawClipped(sctx, 'torso_up', (f) => {
    const bareShoulders =
      bp.neckline === 'strapless' ||
      (bp.upperStyle === 'vest_corset' &&
        (bp.sleeveStyle === 'long_gloves' || bp.sleeveStyle === 'sleeveless'));
    if (!bareShoulders) {
      sctx.fillStyle = fab1;
      sctx.fillRect(f.x, f.y, f.w, f.h);
      drawFabricShadeOverlay(sctx, f.x, f.y, f.w, f.h, 0.18);
    } else if (bp.accessories.collarTrim) {
      // Crisp collar ring around neck only
      sctx.strokeStyle = trim;
      sctx.lineWidth = 6;
      sctx.beginPath();
      sctx.arc(f.x + 64, f.y + 32, 23, 0, Math.PI * 2);
      sctx.stroke();
    }
    // Always cut clean transparent neck hole in center of torso_up
    sctx.save();
    sctx.globalCompositeOperation = 'destination-out';
    sctx.beginPath();
    sctx.arc(f.x + 64, f.y + 32, 19, 0, Math.PI * 2);
    sctx.fill();
    sctx.restore();
  });

  // --- TORSO DOWN (CLEAN SOLID ONLY IF FULL-LENGTH SHIRT) ---
  if (bp.upperStyle !== 'vest_corset' && bp.upperStyle !== 'crop_top') {
    drawClipped(sctx, 'torso_down', (f) => {
      sctx.fillStyle = fab1Dark;
      sctx.fillRect(f.x, f.y, f.w, f.h);
    });
  }

  // =========================================================================
  // 2. SYNTHESIZE CLEAN R6 ARMS (ALL 4 FACES PIXEL-LOCKED FOR 0 SEAMS!)
  // =========================================================================
  const armFaces = [
    'right_front',
    'right_back',
    'right_r',
    'right_l',
    'left_front',
    'left_back',
    'left_l',
    'left_r',
  ];
  const armCapsTop = ['right_up', 'left_up'];
  const armCapsBot = ['right_down', 'left_down'];

  const gloveY = Math.round(128 * Math.max(0.16, Math.min(0.75, bp.gloveStartY)));
  const sleeveColor =
    bp.sleeveStyle === 'long_gloves' ? fab2 : fab1;
  const sleeveDark = shiftColorBrightness(sleeveColor, -24);

  for (const fId of armFaces) {
    drawClipped(sctx, fId, (f) => {
      if (bp.sleeveStyle === 'sleeveless') return;

      if (bp.sleeveStyle === 'long_gloves') {
        // Bare transparent upper arm -> crisp cuff/lace trim -> full shaded glove to wrist!
        sctx.fillStyle = sleeveColor;
        sctx.fillRect(f.x, f.y + gloveY, f.w, f.h - gloveY);
        drawFabricShadeOverlay(sctx, f.x, f.y + gloveY, f.w, f.h - gloveY, 0.28);

        // Subtle elbow/wrist crease folds
        sctx.strokeStyle = 'rgba(255,255,255,0.08)';
        sctx.lineWidth = 1.4;
        sctx.beginPath();
        sctx.moveTo(f.x + 6, f.y + gloveY + 26);
        sctx.quadraticCurveTo(f.x + 32, f.y + gloveY + 30, f.x + 58, f.y + gloveY + 26);
        sctx.stroke();

        // Crisp trim/lace top edge of long gloves
        if (bp.accessories.laceTrim) {
          drawScallopedLace(sctx, f.x, f.y + gloveY + 2, f.w, trim, 3.2, 'up');
        } else {
          sctx.fillStyle = trim;
          sctx.fillRect(f.x, f.y + gloveY, f.w, 5);
          sctx.fillStyle = trimDark;
          sctx.fillRect(f.x, f.y + gloveY + 5, f.w, 1.5);
        }
        // Wrist cuff line
        sctx.fillStyle = sleeveDark;
        sctx.fillRect(f.x, f.y + f.h - 4, f.w, 4);
      } else if (bp.sleeveStyle === 'short_sleeve') {
        const endY = 54;
        sctx.fillStyle = sleeveColor;
        sctx.fillRect(f.x, f.y, f.w, endY);
        drawFabricShadeOverlay(sctx, f.x, f.y, f.w, endY, 0.26);
        sctx.fillStyle = bp.accessories.laceTrim ? trim : sleeveDark;
        sctx.fillRect(f.x, f.y + endY - 5, f.w, 5);
      } else if (bp.sleeveStyle === 'off_shoulder') {
        const startY = 22;
        sctx.fillStyle = sleeveColor;
        sctx.fillRect(f.x, f.y + startY, f.w, f.h - startY - 10);
        drawFabricShadeOverlay(sctx, f.x, f.y + startY, f.w, f.h - startY - 10, 0.26);
        sctx.fillStyle = trim;
        sctx.fillRect(f.x, f.y + startY, f.w, 4);
        sctx.fillRect(f.x, f.y + f.h - 16, f.w, 6);
      } else {
        // Long sleeve
        sctx.fillStyle = sleeveColor;
        sctx.fillRect(f.x, f.y, f.w, f.h - 14);
        drawFabricShadeOverlay(sctx, f.x, f.y, f.w, f.h - 14, 0.26);
        sctx.fillStyle = bp.accessories.laceTrim ? trim : sleeveDark;
        sctx.fillRect(f.x, f.y + f.h - 24, f.w, 10);
      }
    });
  }

  for (const fId of armCapsTop) {
    if (bp.sleeveStyle === 'long_sleeve' || bp.sleeveStyle === 'short_sleeve') {
      drawClipped(sctx, fId, (f) => {
        sctx.fillStyle = sleeveColor;
        sctx.fillRect(f.x, f.y, f.w, f.h);
        drawFabricShadeOverlay(sctx, f.x, f.y, f.w, f.h, 0.2);
      });
    }
  }
  for (const fId of armCapsBot) {
    if (bp.sleeveStyle === 'long_gloves') {
      drawClipped(sctx, fId, (f) => {
        sctx.fillStyle = sleeveDark;
        sctx.fillRect(f.x, f.y, f.w, f.h);
      });
    }
  }

  // =========================================================================
  // 3. SYNTHESIZE CLEAN R6 PANTS (WAIST + BOTH LEGS, 0 SEAMS!)
  // =========================================================================
  const legFaces = [
    'right_front',
    'right_back',
    'right_r',
    'right_l',
    'left_front',
    'left_back',
    'left_l',
    'left_r',
  ];
  const legCapsBot = ['right_down', 'left_down'];
  const stockY = Math.round(128 * Math.max(0.18, Math.min(0.76, bp.stockingStartY)));
  const isSkirt = bp.bottomStyle === 'skirt_socks';
  const isShortsStockings = bp.bottomStyle === 'shorts_stockings';
  const isJeans = bp.bottomStyle === 'jeans';
  const isCargo = bp.bottomStyle === 'cargo_pants';
  const isShorts = bp.bottomStyle === 'shorts';

  // --- LOWER TORSO WAISTBAND (y+94..128 so it NEVER pokes through shirt collar!) ---
  const waistStartY = isSkirt ? 88 : 94;
  for (const fId of ['torso_front', 'torso_back', 'torso_r', 'torso_l']) {
    drawClipped(pctx, fId, (f) => {
      const y0 = f.y + waistStartY;
      const wh = f.h - waistStartY;
      pctx.fillStyle = isShortsStockings ? fab1 : fab2;
      pctx.fillRect(f.x, y0, f.w, wh);
      drawFabricShadeOverlay(pctx, f.x, y0, f.w, wh, 0.25);

      if (isSkirt) {
        // Pleated skirt knife folds + contrast bottom ruffle trim!
        for (let px = f.x + 8; px < f.x + f.w; px += 14) {
          pctx.fillStyle = 'rgba(0,0,0,0.34)';
          pctx.fillRect(px, y0 + 8, 3, wh - 8);
          pctx.fillStyle = 'rgba(255,255,255,0.08)';
          pctx.fillRect(px + 3, y0 + 8, 2, wh - 8);
        }
        pctx.fillStyle = trim;
        pctx.fillRect(f.x, f.y + f.h - 5, f.w, 5);
      }

      if (bp.accessories.waistBelt) {
        pctx.fillStyle = shiftColorBrightness(fab2, -30);
        pctx.fillRect(f.x, y0, f.w, 9);
        pctx.strokeStyle = 'rgba(255,255,255,0.16)';
        pctx.lineWidth = 1;
        pctx.strokeRect(f.x, y0 + 0.5, f.w, 8);
        if (fId === 'torso_front') {
          // Metallic belt buckle
          pctx.fillStyle = acc;
          pctx.fillRect(f.x + 56, y0 - 1, 16, 11);
          pctx.fillStyle = '#0f1114';
          pctx.fillRect(f.x + 59, y0 + 2, 10, 5);
        }
      }
    });
  }
  drawClipped(pctx, 'torso_down', (f) => {
    pctx.fillStyle = isShortsStockings ? fab1Dark : fab2Dark;
    pctx.fillRect(f.x, f.y, f.w, f.h);
  });

  // --- BOTH R6 LEGS ---
  for (const fId of legFaces) {
    drawClipped(pctx, fId, (f) => {
      if (isShortsStockings || isSkirt) {
        // Upper short/skirt hem at top of legs (y = 0..18 for skirt, 0..8 for bodysuit/shorts)
        const upperHem = isSkirt ? 20 : 8;
        pctx.fillStyle = isShortsStockings ? fab1 : fab2;
        pctx.fillRect(f.x, f.y, f.w, upperHem);
        if (isSkirt) {
          for (let px = f.x + 6; px < f.x + f.w; px += 12) {
            pctx.fillStyle = 'rgba(0,0,0,0.34)';
            pctx.fillRect(px, f.y, 3, upperHem);
          }
          drawScallopedLace(pctx, f.x, f.y + upperHem - 2, f.w, trim, 3, 'down');
        } else {
          drawFabricShadeOverlay(pctx, f.x, f.y, f.w, upperHem, 0.22);
        }

        // Optional crisp thigh garter / strap on bare upper thigh (above stockings!)
        if (bp.accessories.thighGarters && stockY > 26) {
          const gy = f.y + Math.round((upperHem + stockY) * 0.52);
          pctx.fillStyle = '#14171d';
          pctx.fillRect(f.x, gy - 2.5, f.w, 5);
          pctx.fillStyle = acc;
          for (let gx = f.x + 8; gx < f.x + f.w; gx += 16) {
            pctx.beginPath();
            pctx.arc(gx, gy, 1.8, 0, Math.PI * 2);
            pctx.fill();
          }
        }

        // Thigh-high stockings / socks from stockY down to ankle/shoe!
        const shoeTopY = bp.accessories.bootsOrShoes ? 104 : 128;
        pctx.fillStyle = fab2;
        pctx.fillRect(f.x, f.y + stockY, f.w, shoeTopY - stockY);
        drawFabricShadeOverlay(pctx, f.x, f.y + stockY, f.w, shoeTopY - stockY, 0.3);

        // Optional stylish stripes on skirt_socks
        if (isSkirt) {
          pctx.fillStyle = trim;
          for (let sy = f.y + stockY + 12; sy < f.y + shoeTopY - 8; sy += 14) {
            pctx.fillRect(f.x, sy, f.w, 5);
          }
        }

        // Crisp lace/contrast top band on stockings
        if (bp.accessories.laceTrim) {
          drawScallopedLace(pctx, f.x, f.y + stockY + 2, f.w, trim, 3.2, 'up');
        } else {
          pctx.fillStyle = trim;
          pctx.fillRect(f.x, f.y + stockY, f.w, 5);
        }

        // Crisp Boots / Shoes at bottom of legs
        if (bp.accessories.bootsOrShoes) {
          pctx.fillStyle = shoe;
          pctx.fillRect(f.x, f.y + shoeTopY, f.w, f.h - shoeTopY);
          drawFabricShadeOverlay(pctx, f.x, f.y + shoeTopY, f.w, f.h - shoeTopY, 0.28);
          // Shoe cuff + glossy toe highlight + thick sole
          pctx.fillStyle = shoeLight;
          pctx.fillRect(f.x, f.y + shoeTopY, f.w, 3);
          pctx.fillStyle = '#090b0f';
          pctx.fillRect(f.x, f.y + f.h - 6, f.w, 6);
          if (fId.endsWith('_front')) {
            // Crisp shoelaces / glossy strap on front of shoe
            pctx.fillStyle = trim;
            for (let ly = f.y + shoeTopY + 5; ly <= f.y + shoeTopY + 13; ly += 4) {
              pctx.fillRect(f.x + 22, ly, 20, 1.8);
            }
          }
        }
      } else if (isShorts) {
        const shortEnd = 52;
        pctx.fillStyle = fab2;
        pctx.fillRect(f.x, f.y, f.w, shortEnd);
        drawFabricShadeOverlay(pctx, f.x, f.y, f.w, shortEnd, 0.25);
        pctx.fillStyle = fab2Dark;
        pctx.fillRect(f.x, f.y + shortEnd - 5, f.w, 5);
        if (bp.accessories.bootsOrShoes) {
          pctx.fillStyle = trim;
          pctx.fillRect(f.x, f.y + 92, f.w, 16);
          pctx.fillStyle = shoe;
          pctx.fillRect(f.x, f.y + 108, f.w, 20);
          pctx.fillStyle = '#0b0d11';
          pctx.fillRect(f.x, f.y + 122, f.w, 6);
        }
      } else {
        // Jeans or Cargo Pants
        const shoeTopY = bp.accessories.bootsOrShoes ? 108 : 128;
        pctx.fillStyle = fab2;
        pctx.fillRect(f.x, f.y, f.w, shoeTopY);
        drawFabricShadeOverlay(pctx, f.x, f.y, f.w, shoeTopY, 0.28);

        // Denim knee highlight or Cargo side pockets
        if (isJeans && fId.endsWith('_front')) {
          const g = pctx.createRadialGradient(f.x + 32, f.y + 52, 4, f.x + 32, f.y + 52, 26);
          g.addColorStop(0, 'rgba(255,255,255,0.12)');
          g.addColorStop(1, 'rgba(255,255,255,0)');
          pctx.fillStyle = g;
          pctx.fillRect(f.x + 6, f.y + 24, 52, 56);
        }
        if (isCargo && (fId === 'right_r' || fId === 'left_l')) {
          pctx.fillStyle = fab2Dark;
          pctx.fillRect(f.x + 12, f.y + 34, 40, 32);
          pctx.fillStyle = shiftColorBrightness(fab2, 8);
          pctx.fillRect(f.x + 12, f.y + 34, 40, 10);
          pctx.strokeStyle = 'rgba(0,0,0,0.4)';
          pctx.strokeRect(f.x + 12, f.y + 34, 40, 32);
        }
        // Cuff hem
        pctx.fillStyle = fab2Dark;
        pctx.fillRect(f.x, f.y + shoeTopY - 4, f.w, 4);

        if (bp.accessories.bootsOrShoes) {
          pctx.fillStyle = shoe;
          pctx.fillRect(f.x, f.y + shoeTopY, f.w, f.h - shoeTopY);
          drawFabricShadeOverlay(pctx, f.x, f.y + shoeTopY, f.w, f.h - shoeTopY, 0.25);
          pctx.fillStyle = '#090b0f';
          pctx.fillRect(f.x, f.y + f.h - 5, f.w, 5);
        }
      }
    });
  }

  for (const fId of legCapsBot) {
    if (bp.accessories.bootsOrShoes) {
      drawClipped(pctx, fId, (f) => {
        pctx.fillStyle = '#0b0d12';
        pctx.fillRect(f.x, f.y, f.w, f.h);
      });
    }
  }

  // Final strict 18-face UV clip on both garments
  const maskCanvas = (src: HTMLCanvasElement): HTMLCanvasElement => {
    const out = createBlankCanvas();
    const octx = out.getContext('2d')!;
    for (const f of UV_FACES) {
      octx.drawImage(src, f.x, f.y, f.w, f.h, f.x, f.y, f.w, f.h);
    }
    return out;
  };

  return {
    shirtCanvas: maskCanvas(shirt),
    pantsCanvas: maskCanvas(pants),
  };
}
