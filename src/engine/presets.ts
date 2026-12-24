import { GarmentState, TextOverlayItem } from '../types';
import { createLayer, fillPartGroup } from './layerEngine';
import {
  applyClothingStamp,
  applySmartCutout,
  generateShadingLayer,
  renderFabricTexture,
} from './proceduralGenerators';
import { UV_FACE_MAP, UV_FACES } from './robloxUV';

export interface OutfitPreset {
  id: string;
  name: string;
  category: string;
  description: string;
  build: () => { shirt: GarmentState; pants: GarmentState };
}

function buildBlankState(): GarmentState {
  const base = createLayer('Capa Base');
  return {
    layers: [base],
    activeLayerId: base.id,
    decals: [],
    texts: [],
  };
}

/** In Roblox Classic Pants, keep upper chest (top 90px of torso + torso_up) transparent so it never peeks through shirt collars */
function trimPantsUpperTorso(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')!;
  const tu = UV_FACE_MAP.torso_up;
  ctx.clearRect(tu.x, tu.y, tu.w, tu.h);
  for (const id of ['torso_r', 'torso_front', 'torso_l', 'torso_back']) {
    const f = UV_FACE_MAP[id];
    ctx.clearRect(f.x, f.y, f.w, 90);
  }
}

/** Preset 1: Cyber Streetwear Hoodie + Cargo Táctico (Default showcase!) */
function buildCyberStreetwear(): { shirt: GarmentState; pants: GarmentState } {
  // --- SHIRT ---
  const base = createLayer('Tela Base · Algodón');
  renderFabricTexture(base.canvas, 'cotton', '#1b2029', '#252c38', 'all');

  const accents = createLayer('Franjas y Detalles');
  const actx = accents.canvas.getContext('2d')!;
  // Chest horizontal tech band across torso R -> FRONT -> L -> BACK
  for (const id of ['torso_r', 'torso_front', 'torso_l', 'torso_back']) {
    const f = UV_FACE_MAP[id];
    actx.fillStyle = '#0ea5e9';
    actx.fillRect(f.x, f.y + 52, f.w, 6);
    actx.fillStyle = '#f8fafc';
    actx.fillRect(f.x, f.y + 60, f.w, 2);
  }
  // Dual racing stripes on outer arms
  for (const id of ['right_r', 'left_l']) {
    const f = UV_FACE_MAP[id];
    actx.fillStyle = '#0ea5e9';
    actx.fillRect(f.x + 25, f.y, 6, f.h - 16);
    actx.fillStyle = '#f59e0b';
    actx.fillRect(f.x + 33, f.y, 3, f.h - 16);
  }

  const details = createLayer('Capucha, Bolsillo y Puños');
  applyClothingStamp(details.canvas, 'cuffs_hem', '#0f131a', '#0ea5e9');
  applyClothingStamp(details.canvas, 'kangaroo_pocket', '#0ea5e9', '#f8fafc');
  applyClothingStamp(details.canvas, 'hoodie_cords', '#f59e0b', '#e2e8f0');

  const shading = generateShadingLayer('hoodie', 0.68);
  applySmartCutout([base, accents, details], 'neck_crew', 'shirt');

  const texts: TextOverlayItem[] = [
    {
      id: 'txt_cyber_front',
      text: 'ATELIER//01',
      x: UV_FACE_MAP.torso_front.x + 64,
      y: UV_FACE_MAP.torso_front.y + 42,
      fontSize: 14,
      fontFamily: '"Space Grotesk", sans-serif',
      color: '#f8fafc',
      strokeColor: '#0f172a',
      strokeWidth: 1,
      rotation: 0,
      bold: true,
      clipFaceId: 'torso_front',
    },
    {
      id: 'txt_cyber_back',
      text: 'BLOX',
      x: UV_FACE_MAP.torso_back.x + 64,
      y: UV_FACE_MAP.torso_back.y + 84,
      fontSize: 28,
      fontFamily: '"Space Grotesk", sans-serif',
      color: '#e2e8f0',
      strokeColor: '#0ea5e9',
      strokeWidth: 1.5,
      rotation: 0,
      bold: true,
      clipFaceId: 'torso_back',
    },
  ];

  // --- PANTS ---
  const pBase = createLayer('Tela Cargo · Carbón');
  renderFabricTexture(pBase.canvas, 'cotton', '#20262e', '#171b22', 'all');
  trimPantsUpperTorso(pBase.canvas);

  const pDetails = createLayer('Cinturón, Bolsillos y Zapatillas');
  applyClothingStamp(pDetails.canvas, 'belt_buckle', '#2d3748', '#f59e0b');
  applyClothingStamp(pDetails.canvas, 'cargo_pockets', '#151920', '#0ea5e9');
  applyClothingStamp(pDetails.canvas, 'sneakers', '#0f172a', '#f8fafc');

  const pShading = generateShadingLayer('cargo', 0.65);

  return {
    shirt: {
      layers: [base, accents, details, shading],
      activeLayerId: accents.id,
      decals: [],
      texts,
    },
    pants: {
      layers: [pBase, pDetails, pShading],
      activeLayerId: pBase.id,
      decals: [],
      texts: [],
    },
  };
}

/** Preset 2: Baseball Retro Jersey + Jeans Denim */
function buildBaseballRetro(): { shirt: GarmentState; pants: GarmentState } {
  const base = createLayer('Tela Rayas Beisbol');
  renderFabricTexture(base.canvas, 'stripes', '#f8fafc', '#1e3a8a', 'torso');
  renderFabricTexture(base.canvas, 'cotton', '#1e3a8a', '#172554', 'limbs');

  const details = createLayer('Botones y Puños');
  applyClothingStamp(details.canvas, 'polo_collar', '#b91c1c', '#f8fafc');
  applyClothingStamp(details.canvas, 'varsity_stripes', '#1e3a8a', '#f8fafc');
  // Center vertical placket line on torso_front
  const dctx = details.canvas.getContext('2d')!;
  const tf = UV_FACE_MAP.torso_front;
  dctx.fillStyle = '#b91c1c';
  dctx.fillRect(tf.x + 62.5, tf.y + 18, 3, tf.h - 32);

  const shading = generateShadingLayer('tshirt', 0.52);
  applySmartCutout([base, details], 'neck_v', 'shirt');
  applySmartCutout([base, details], 'sleeves_short', 'shirt');

  const texts: TextOverlayItem[] = [
    {
      id: 'txt_bb_front',
      text: 'ROBLOX',
      x: tf.x + 64,
      y: tf.y + 46,
      fontSize: 20,
      fontFamily: '"Space Grotesk", sans-serif',
      color: '#b91c1c',
      strokeColor: '#ffffff',
      strokeWidth: 2,
      rotation: -5,
      bold: true,
      clipFaceId: 'torso_front',
    },
    {
      id: 'txt_bb_back',
      text: '24',
      x: UV_FACE_MAP.torso_back.x + 64,
      y: UV_FACE_MAP.torso_back.y + 68,
      fontSize: 52,
      fontFamily: '"Space Grotesk", sans-serif',
      color: '#1e3a8a',
      strokeColor: '#ffffff',
      strokeWidth: 2.5,
      rotation: 0,
      bold: true,
      clipFaceId: 'torso_back',
    },
  ];

  // Denim Jeans
  const pBase = createLayer('Mezclilla Denim');
  renderFabricTexture(pBase.canvas, 'denim', '#2b548a', '#1e3a5f', 'all');
  trimPantsUpperTorso(pBase.canvas);

  const pDetails = createLayer('Bolsillos, Cinturón y Zapatillas');
  applyClothingStamp(pDetails.canvas, 'belt_buckle', '#254a78', '#fbbf24');
  applyClothingStamp(pDetails.canvas, 'jeans_pockets', '#d97706', '#f8fafc');
  applyClothingStamp(pDetails.canvas, 'sneakers', '#b91c1c', '#ffffff');

  const pShading = generateShadingLayer('denim', 0.6);

  return {
    shirt: {
      layers: [base, details, shading],
      activeLayerId: base.id,
      decals: [],
      texts,
    },
    pants: {
      layers: [pBase, pDetails, pShading],
      activeLayerId: pBase.id,
      decals: [],
      texts: [],
    },
  };
}

/** Preset 3: Varsity Jacket + Street Jeans */
function buildVarsityOutfit(): { shirt: GarmentState; pants: GarmentState } {
  const base = createLayer('Chaqueta Varsity');
  renderFabricTexture(base.canvas, 'cotton', '#881337', '#6b102d', 'torso');
  renderFabricTexture(base.canvas, 'cotton', '#fef3c7', '#fde68a', 'limbs');

  const details = createLayer('Rayas y Cremallera');
  applyClothingStamp(details.canvas, 'varsity_stripes', '#881337', '#fef3c7');
  applyClothingStamp(details.canvas, 'zipper', '#f59e0b', '#fef3c7');
  // Embroidered chest letter patch
  const ctx = details.canvas.getContext('2d')!;
  const tf = UV_FACE_MAP.torso_front;
  ctx.fillStyle = '#fef3c7';
  ctx.fillRect(tf.x + 80, tf.y + 32, 26, 28);
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 2;
  ctx.strokeRect(tf.x + 80, tf.y + 32, 26, 28);

  const shading = generateShadingLayer('jacket', 0.62);
  applySmartCutout([base, details], 'neck_crew', 'shirt');

  const texts: TextOverlayItem[] = [
    {
      id: 'txt_var_patch',
      text: 'B',
      x: tf.x + 93,
      y: tf.y + 47,
      fontSize: 20,
      fontFamily: '"Space Grotesk", sans-serif',
      color: '#881337',
      strokeColor: '#fef3c7',
      strokeWidth: 0,
      rotation: 0,
      bold: true,
      clipFaceId: 'torso_front',
    },
  ];

  // Dark Ripped Jeans
  const pBase = createLayer('Denim Oscuro');
  renderFabricTexture(pBase.canvas, 'denim', '#1e293b', '#0f172a', 'all');
  trimPantsUpperTorso(pBase.canvas);
  const pDetails = createLayer('Detalles y Zapatillas');
  applyClothingStamp(pDetails.canvas, 'belt_buckle', '#334155', '#e2e8f0');
  applyClothingStamp(pDetails.canvas, 'jeans_pockets', '#94a3b8', '#f8fafc');
  applyClothingStamp(pDetails.canvas, 'sneakers', '#f8fafc', '#881337');
  const pShading = generateShadingLayer('denim', 0.62);
  applySmartCutout([pBase, pDetails], 'ripped_knees', 'pants');

  return {
    shirt: {
      layers: [base, details, shading],
      activeLayerId: base.id,
      decals: [],
      texts,
    },
    pants: {
      layers: [pBase, pDetails, pShading],
      activeLayerId: pBase.id,
      decals: [],
      texts: [],
    },
  };
}

/** Preset 4: Techwear Carbono & Neón */
function buildTechwear(): { shirt: GarmentState; pants: GarmentState } {
  const base = createLayer('Fibra de Carbono');
  renderFabricTexture(base.canvas, 'carbon', '#14171c', '#232a35', 'all');

  const neon = createLayer('Líneas Neón Cian');
  const ctx = neon.canvas.getContext('2d')!;
  for (const f of UV_FACES) {
    if (f.h === 128) {
      ctx.fillStyle = '#06b6d4';
      ctx.fillRect(f.x, f.y + 24, f.w, 3);
      ctx.fillStyle = 'rgba(6, 182, 212, 0.35)';
      ctx.fillRect(f.x, f.y + 27, f.w, 3);
    }
  }

  const details = createLayer('Cremallera Táctica');
  applyClothingStamp(details.canvas, 'zipper', '#06b6d4', '#cbd5e1');
  applyClothingStamp(details.canvas, 'cuffs_hem', '#0b0e12', '#06b6d4');
  const shading = generateShadingLayer('jacket', 0.55);
  applySmartCutout([base, neon, details], 'neck_crew', 'shirt');

  const pBase = createLayer('Pantalón Carbono');
  renderFabricTexture(pBase.canvas, 'carbon', '#14171c', '#1e242e', 'all');
  trimPantsUpperTorso(pBase.canvas);
  const pDetails = createLayer('Cargo y Botas');
  applyClothingStamp(pDetails.canvas, 'cargo_pockets', '#0b0e12', '#06b6d4');
  applyClothingStamp(pDetails.canvas, 'sneakers', '#090b0f', '#06b6d4');
  const pShading = generateShadingLayer('cargo', 0.58);

  return {
    shirt: {
      layers: [base, neon, details, shading],
      activeLayerId: neon.id,
      decals: [],
      texts: [],
    },
    pants: {
      layers: [pBase, pDetails, pShading],
      activeLayerId: pBase.id,
      decals: [],
      texts: [],
    },
  };
}

/** Preset 5: Camuflaje Urbano + Shorts */
function buildCamoStreet(): { shirt: GarmentState; pants: GarmentState } {
  const base = createLayer('Camuflaje Táctico');
  renderFabricTexture(base.canvas, 'camo', '#3f4f3c', '#748269', 'all');
  const details = createLayer('Cuello y Puños');
  applyClothingStamp(details.canvas, 'cuffs_hem', '#1c241b', '#d97706');
  const shading = generateShadingLayer('tshirt', 0.55);
  applySmartCutout([base, details], 'neck_crew', 'shirt');
  applySmartCutout([base, details], 'sleeves_short', 'shirt');

  const pBase = createLayer('Shorts Carbón');
  fillPartGroup(pBase.canvas, 'all', '#1e2329');
  trimPantsUpperTorso(pBase.canvas);
  const pDetails = createLayer('Cinturón y Cargo');
  applyClothingStamp(pDetails.canvas, 'belt_buckle', '#2d3540', '#d97706');
  applyClothingStamp(pDetails.canvas, 'cargo_pockets', '#161a1f', '#d97706');
  const pShading = generateShadingLayer('cargo', 0.55);
  applySmartCutout([pBase, pDetails], 'shorts', 'pants');

  return {
    shirt: {
      layers: [base, details, shading],
      activeLayerId: base.id,
      decals: [],
      texts: [],
    },
    pants: {
      layers: [pBase, pDetails, pShading],
      activeLayerId: pBase.id,
      decals: [],
      texts: [],
    },
  };
}

export const OUTFIT_PRESETS: OutfitPreset[] = [
  {
    id: 'cyber-streetwear',
    name: 'Sudadera Cyber + Cargo',
    category: 'Streetwear',
    description: 'Hoodie con capucha, bolsillo canguro, sombreado y cargo con zapatillas.',
    build: buildCyberStreetwear,
  },
  {
    id: 'baseball-retro',
    name: 'Jersey Beisbol + Denim',
    category: 'Clásico',
    description: 'Camiseta rayada manga corta con dorsal + jeans azul y zapatillas rojas.',
    build: buildBaseballRetro,
  },
  {
    id: 'varsity-jacket',
    name: 'Varsity + Jeans Rotos',
    category: 'Universitario',
    description: 'Chaqueta universitaria bicolor con cremallera + jeans rotos en rodillas.',
    build: buildVarsityOutfit,
  },
  {
    id: 'techwear-carbon',
    name: 'Techwear Carbono',
    category: 'Futurista',
    description: 'Textura fibra de carbono, franjas cian y bolsillos tácticos.',
    build: buildTechwear,
  },
  {
    id: 'camo-summer',
    name: 'Camuflaje + Shorts',
    category: 'Verano',
    description: 'Camiseta camo manga corta + bermudas cargo con transparencia limpia.',
    build: buildCamoStreet,
  },
  {
    id: 'blank-canvas',
    name: 'Lienzo en Blanco',
    category: 'Desde Cero',
    description: 'Plantilla 585×559 vacía lista para pintar desde cero.',
    build: () => ({ shirt: buildBlankState(), pants: buildBlankState() }),
  },
];
