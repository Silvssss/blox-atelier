import { GarmentType, Layer } from '../types';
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
import { createBlankCanvas, createLayer } from './layerEngine';
import { hexToRgb, rgbToHex } from './colorUtils';

export type AIProviderId =
  | 'local'
  | 'gemini'
  | 'openai'
  | 'claude'
  | 'openrouter'
  | 'deepseek'
  | 'groq'
  | 'ollama'
  | 'custom';

export interface AIProviderMeta {
  id: AIProviderId;
  label: string;
  shortLabel: string;
  defaultModel: string;
  defaultImageModel?: string;
  modelPresets?: string[];
  imageModelPresets?: string[];
  defaultBaseUrl: string;
  needsKey: boolean;
  supportsVision: boolean;
  supportsImageGen: boolean;
  hint: string;
}

export const AI_PROVIDERS: AIProviderMeta[] = [
  {
    id: 'local',
    label: 'IA Local BloxAtelier (Gratis · Offline)',
    shortLabel: 'IA Local',
    defaultModel: 'blox-local-v3',
    defaultBaseUrl: '',
    needsKey: false,
    supportsVision: false,
    supportsImageGen: false,
    hint: 'Funciona sin internet ni claves API. Incluye proyector T-Pose 3D inteligente y diseñador por texto.',
  },
  {
    id: 'gemini',
    label: 'Google Gemini (3.5 / 3.8 / 4 + Nano Banana 3)',
    shortLabel: 'Gemini',
    defaultModel: 'gemini-3.5-flash-lite',
    defaultImageModel: 'gemini-nano-banana-3',
    modelPresets: [
      'gemini-3.5-flash-lite',
      'gemini-3.8-flash',
      'gemini-4-neon',
      'gemini-4-carbon',
      'gemini-2.5-flash-lite',
    ],
    imageModelPresets: [
      'gemini-nano-banana-3',
      'gemini-nano-banana-2.1',
      'gemini-3.1-flash-image',
      'gemini-3.1-flash-lite-image',
      'gemini-3-pro-image',
    ],
    defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    needsKey: true,
    supportsVision: true,
    supportsImageGen: true,
    hint: 'Modelos actuales 2026: Gemini 3.5/3.8/4 para visión dual (Frente+Espalda) y Nano Banana 3 para texturas con transparencia nativa.',
  },
  {
    id: 'openai',
    label: 'OpenAI ChatGPT / GPT-4o (Visión + Imagen)',
    shortLabel: 'OpenAI',
    defaultModel: 'gpt-4o-mini',
    defaultImageModel: 'gpt-image-1',
    modelPresets: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini', 'gpt-4.1'],
    imageModelPresets: ['gpt-image-1', 'dall-e-3'],
    defaultBaseUrl: 'https://api.openai.com/v1',
    needsKey: true,
    supportsVision: true,
    supportsImageGen: true,
    hint: 'Soporta análisis visual de modelos 3D y generación de imágenes (gpt-image-1).',
  },
  {
    id: 'claude',
    label: 'Anthropic Claude (Visión + Diseño)',
    shortLabel: 'Claude',
    defaultModel: 'claude-sonnet-4-20250514',
    modelPresets: ['claude-sonnet-4-20250514', 'claude-3-5-sonnet-latest', 'claude-3-5-haiku-latest'],
    defaultBaseUrl: 'https://api.anthropic.com/v1',
    needsKey: true,
    supportsVision: true,
    supportsImageGen: false,
    hint: 'Muy preciso describiendo detalles, paletas y calibrando zonas anatómicas.',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter (Multi-IA: Gemini, Claude, GPT, Llama)',
    shortLabel: 'OpenRouter',
    defaultModel: 'google/gemini-3.5-flash-lite',
    modelPresets: ['google/gemini-3.5-flash-lite', 'openai/gpt-4o-mini', 'anthropic/claude-sonnet-4'],
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
    needsKey: true,
    supportsVision: true,
    supportsImageGen: false,
    hint: 'Una sola clave para usar casi cualquier modelo de IA del mundo.',
  },
  {
    id: 'deepseek',
    label: 'DeepSeek (Diseño rápido y económico)',
    shortLabel: 'DeepSeek',
    defaultModel: 'deepseek-chat',
    modelPresets: ['deepseek-chat', 'deepseek-reasoner'],
    defaultBaseUrl: 'https://api.deepseek.com/v1',
    needsKey: true,
    supportsVision: false,
    supportsImageGen: false,
    hint: 'Rápido para crear planes de ropa, estilos y combinaciones de detalles.',
  },
  {
    id: 'groq',
    label: 'Groq (Ultra rápido)',
    shortLabel: 'Groq',
    defaultModel: 'llama-3.3-70b-versatile',
    modelPresets: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant'],
    defaultBaseUrl: 'https://api.groq.com/openai/v1',
    needsKey: true,
    supportsVision: false,
    supportsImageGen: false,
    hint: 'Respuestas en milisegundos con modelos Llama/Qwen.',
  },
  {
    id: 'ollama',
    label: 'Ollama / LM Studio Local (Gratis en tu PC)',
    shortLabel: 'Ollama PC',
    defaultModel: 'llama3.2',
    defaultBaseUrl: 'http://localhost:11434/v1',
    needsKey: false,
    supportsVision: true,
    supportsImageGen: false,
    hint: 'Ejecuta IA 100% gratis en tu propia tarjeta gráfica con Ollama o LM Studio.',
  },
  {
    id: 'custom',
    label: 'Endpoint Personalizado (Compatible OpenAI)',
    shortLabel: 'Custom',
    defaultModel: 'gpt-4o-mini',
    defaultBaseUrl: 'https://api.openai.com/v1',
    needsKey: true,
    supportsVision: true,
    supportsImageGen: false,
    hint: 'Conecta cualquier servidor compatible con /chat/completions.',
  },
];

export interface AIProviderConfig {
  provider: AIProviderId;
  apiKey: string;
  model: string;
  imageModel: string;
  baseUrl: string;
}

export const DEFAULT_AI_CONFIG: AIProviderConfig = {
  provider: 'local',
  apiKey: '',
  model: 'gemini-3.5-flash-lite',
  imageModel: 'gemini-nano-banana-3',
  baseUrl: 'http://localhost:11434/v1',
};

/** Auto-upgrade deprecated Gemini 2.5 saved settings from previous versions */
export function migrateSavedAIConfig(raw: Partial<AIProviderConfig>): AIProviderConfig {
  const merged = { ...DEFAULT_AI_CONFIG, ...raw };
  if (merged.provider === 'gemini') {
    if (
      !merged.model ||
      merged.model === 'gemini-2.5-flash' ||
      merged.model === 'gemini-2.0-flash'
    ) {
      merged.model = 'gemini-3.5-flash-lite';
    } else if (merged.model === 'gemini-2.5-pro') {
      merged.model = 'gemini-3.8-flash';
    }
    if (
      !merged.imageModel ||
      merged.imageModel === 'gemini-2.5-flash-image' ||
      merged.imageModel === 'gemini-2.0-flash-exp-image-generation'
    ) {
      merged.imageModel = 'gemini-nano-banana-3';
    }
  }
  return merged;
}

/** Query live available Gemini models directly from Google API using the user's API key */
export async function fetchAvailableGeminiModels(apiKey: string): Promise<string[]> {
  if (!apiKey.trim()) throw new Error('Ingresa tu API Key de Gemini primero.');
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(
      apiKey.trim()
    )}`
  );
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`No se pudieron listar modelos (${res.status}): ${txt.slice(0, 140)}`);
  }
  const data = await res.json();
  const names: string[] = (data.models || [])
    .filter((m: any) =>
      Array.isArray(m.supportedGenerationMethods) &&
      m.supportedGenerationMethods.includes('generateContent')
    )
    .map((m: any) => String(m.name || '').replace(/^models\//, ''))
    .filter((n: string) => n.startsWith('gemini-'));
  return names;
}

export interface AIClothingPlan {
  mode: 'create' | 'add-details';
  primaryColor?: string;
  secondaryColor?: string;
  bodyColor?: string;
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
  anatomyCalibration?: Partial<AnatomicalRegions>;
  backAnatomyCalibration?: Partial<AnatomicalRegions>;
  outfitBlueprint?: {
    upperStyle?: string;
    neckline?: string;
    sleeveStyle?: string;
    bottomStyle?: string;
    primaryFabric?: string;
    secondaryFabric?: string;
    trimColor?: string;
    accentColor?: string;
    shoeColor?: string;
    cropHeight?: number;
    gloveStartY?: number;
    stockingStartY?: number;
    accessories?: Partial<{
      bowTie: boolean;
      collarTrim: boolean;
      chestBadge: boolean;
      laceTrim: boolean;
      frontButtonsOrLace: boolean;
      waistBelt: boolean;
      thighGarters: boolean;
      bootsOrShoes: boolean;
    }>;
  };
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
  rightLimb: NormRect; // Viewer's LEFT side in Front view (avatar's right)
  leftLimb: NormRect; // Viewer's RIGHT side in Front view (avatar's left)
}

export type CharacterPoseMode = 't-pose' | 'a-pose' | 'vertical-arms' | 'flat-garment';

export interface StylizedAnatomyOptions {
  enabled: boolean;
  bodyColor: string;
  respectBodyTransparency: boolean; // If true, draws shading only (transparent skin) so Roblox avatar body color shows through; if false, paints sampled bodyColor base too
  chestContour: boolean;
  abdomenDetail: boolean;
  navelDetail: boolean;
  collarbones: boolean;
  backContour: boolean;
  intensity: number; // 0.2 .. 1.0
}

/**
 * Preset anatomical regions for T-Pose, A-Pose, Vertical Arms, and Flat Garments!
 * In T-Pose for Shirts, rightLimb & leftLimb are HORIZONTAL rectangles that get rotated ±90° onto vertical Roblox sleeves!
 */
export function getPoseAnatomyRegions(
  pose: CharacterPoseMode,
  garment: GarmentType
): AnatomicalRegions {
  if (garment === 'pants') {
    if (pose === 'flat-garment') {
      return {
        torso: { x: 0.24, y: 0.08, w: 0.52, h: 0.24 },
        rightLimb: { x: 0.22, y: 0.28, w: 0.27, h: 0.66 },
        leftLimb: { x: 0.51, y: 0.28, w: 0.27, h: 0.66 },
      };
    }
    // 3D character hips & legs
    return {
      torso: { x: 0.35, y: 0.48, w: 0.30, h: 0.14 },
      rightLimb: { x: 0.32, y: 0.56, w: 0.18, h: 0.39 },
      leftLimb: { x: 0.50, y: 0.56, w: 0.18, h: 0.39 },
    };
  }

  // SHIRT presets
  if (pose === 't-pose') {
    // Horizontal arms extending left & right from torso shoulders!
    return {
      torso: { x: 0.34, y: 0.32, w: 0.32, h: 0.25 },
      rightLimb: { x: 0.06, y: 0.33, w: 0.28, h: 0.08 },
      leftLimb: { x: 0.66, y: 0.33, w: 0.28, h: 0.08 },
    };
  }
  if (pose === 'a-pose') {
    return {
      torso: { x: 0.34, y: 0.28, w: 0.32, h: 0.28 },
      rightLimb: { x: 0.14, y: 0.30, w: 0.20, h: 0.24 },
      leftLimb: { x: 0.66, y: 0.30, w: 0.20, h: 0.24 },
    };
  }
  if (pose === 'flat-garment') {
    return {
      torso: { x: 0.28, y: 0.12, w: 0.44, h: 0.78 },
      rightLimb: { x: 0.06, y: 0.16, w: 0.22, h: 0.68 },
      leftLimb: { x: 0.72, y: 0.16, w: 0.22, h: 0.68 },
    };
  }
  // vertical-arms
  return {
    torso: { x: 0.34, y: 0.26, w: 0.32, h: 0.30 },
    rightLimb: { x: 0.18, y: 0.27, w: 0.16, h: 0.32 },
    leftLimb: { x: 0.66, y: 0.27, w: 0.16, h: 0.32 },
  };
}

/** Mirrors front-view anatomical boxes horizontally for a back-view reference image */
export function mirrorRegionsForBackView(r: AnatomicalRegions): AnatomicalRegions {
  const flip = (rect: NormRect): NormRect => ({
    x: Math.max(0, Math.min(1 - rect.w, 1 - rect.x - rect.w)),
    y: rect.y,
    w: rect.w,
    h: rect.h,
  });
  return {
    torso: flip(r.torso),
    rightLimb: flip(r.rightLimb),
    leftLimb: flip(r.leftLimb),
  };
}

/**
 * Automatically detects the foreground silhouette bounding box of a 3D character render
 * and fits T-Pose / A-Pose / Pants anatomical boxes precisely around the character!
 * Set isBackView=true when scanning a Back View image so avatar's rightLimb maps to viewer's right side.
 */
export function autoDetectCharacterRegions(
  img: HTMLImageElement,
  pose: CharacterPoseMode,
  garment: GarmentType,
  bgTolerance = 32,
  isBackView = false
): { regions: AnatomicalRegions; detectedPose: CharacterPoseMode } {
  const sw = Math.min(256, img.naturalWidth || img.width);
  const sh = Math.min(256, img.naturalHeight || img.height);
  const c = document.createElement('canvas');
  c.width = sw;
  c.height = sh;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(img, 0, 0, sw, sh);
  const data = ctx.getImageData(0, 0, sw, sh).data;

  const bgR = data[0];
  const bgG = data[1];
  const bgB = data[2];
  const bgA = data[3];

  let minX = sw,
    minY = sh,
    maxX = 0,
    maxY = 0;
  let fgCount = 0;

  // Per-row foreground horizontal bounds so we can pinpoint T-Pose arm row precisely!
  const rowMinX = new Int32Array(sh).fill(sw);
  const rowMaxX = new Int32Array(sh).fill(-1);

  const silhouetteTol = Math.min(bgTolerance, 18) * 3;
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
          silhouetteTol;
      if (!isBg) {
        fgCount++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        if (x < rowMinX[y]) rowMinX[y] = x;
        if (x > rowMaxX[y]) rowMaxX[y] = x;
      }
    }
  }

  if (fgCount < sw * sh * 0.03 || maxX <= minX || maxY <= minY) {
    const fallback = getPoseAnatomyRegions(pose, garment);
    return {
      regions: isBackView ? mirrorRegionsForBackView(fallback) : fallback,
      detectedPose: pose,
    };
  }

  const bx = minX / sw;
  const by = minY / sh;
  const bw = (maxX - minX) / sw;
  const bh = (maxY - minY) / sh;

  // Locate exact row of maximum horizontal span in upper 60% of character (arms row in T-Pose!)
  const upperLimit = Math.min(sh - 1, Math.floor(minY + (maxY - minY) * 0.6));
  let bestArmY = Math.floor(minY + (maxY - minY) * 0.34);
  let bestArmSpan = 0;
  for (let y = minY; y <= upperLimit; y++) {
    if (rowMaxX[y] > rowMinX[y]) {
      const span = rowMaxX[y] - rowMinX[y];
      if (span > bestArmSpan) {
        bestArmSpan = span;
        bestArmY = y;
      }
    }
  }
  const armCenterRelY = (bestArmY - minY) / Math.max(1, maxY - minY);

  // Detect T-Pose automatically if upper silhouette span is wide relative to character height
  const aspect = bestArmSpan / Math.max(1, maxY - minY);
  const detectedPose: CharacterPoseMode =
    pose === 'flat-garment'
      ? 'flat-garment'
      : aspect > 0.72
      ? 't-pose'
      : aspect > 0.54
      ? 'a-pose'
      : 'vertical-arms';

  // Use tightly calibrated fractions inside the detected character bounding box
  let inner: AnatomicalRegions;
  if (garment === 'pants') {
    inner =
      pose === 'flat-garment'
        ? {
            torso: { x: 0.14, y: 0.04, w: 0.72, h: 0.24 },
            rightLimb: { x: 0.08, y: 0.26, w: 0.40, h: 0.72 },
            leftLimb: { x: 0.52, y: 0.26, w: 0.40, h: 0.72 },
          }
        : {
            torso: { x: 0.36, y: Math.min(0.62, armCenterRelY + 0.18), w: 0.28, h: 0.15 },
            rightLimb: { x: 0.34, y: Math.min(0.68, armCenterRelY + 0.25), w: 0.16, h: 0.40 },
            leftLimb: { x: 0.50, y: Math.min(0.68, armCenterRelY + 0.25), w: 0.16, h: 0.40 },
          };
  } else if (pose === 't-pose') {
    const armH = 0.08;
    const armY = Math.max(0.12, armCenterRelY - armH * 0.45);
    const torsoY = Math.max(0.10, armY - 0.03);
    inner = {
      torso: { x: 0.36, y: torsoY, w: 0.28, h: 0.27 },
      rightLimb: { x: 0.04, y: armY, w: 0.32, h: armH },
      leftLimb: { x: 0.64, y: armY, w: 0.32, h: armH },
    };
  } else if (pose === 'a-pose') {
    inner = {
      torso: { x: 0.33, y: Math.max(0.12, armCenterRelY - 0.06), w: 0.34, h: 0.28 },
      rightLimb: { x: 0.08, y: Math.max(0.14, armCenterRelY - 0.04), w: 0.24, h: 0.26 },
      leftLimb: { x: 0.68, y: Math.max(0.14, armCenterRelY - 0.04), w: 0.24, h: 0.26 },
    };
  } else if (pose === 'flat-garment') {
    inner = {
      torso: { x: 0.24, y: 0.06, w: 0.52, h: 0.88 },
      rightLimb: { x: 0.02, y: 0.10, w: 0.22, h: 0.74 },
      leftLimb: { x: 0.76, y: 0.10, w: 0.22, h: 0.74 },
    };
  } else {
    inner = {
      torso: { x: 0.28, y: 0.24, w: 0.44, h: 0.32 },
      rightLimb: { x: 0.08, y: 0.25, w: 0.20, h: 0.34 },
      leftLimb: { x: 0.72, y: 0.25, w: 0.20, h: 0.34 },
    };
  }

  const project = (r: NormRect): NormRect => ({
    x: Math.max(0, Math.min(0.95, bx + r.x * bw)),
    y: Math.max(0, Math.min(0.95, by + r.y * bh)),
    w: Math.max(0.04, Math.min(1, r.w * bw)),
    h: Math.max(0.04, Math.min(1, r.h * bh)),
  });

  const leftBox = project(inner.rightLimb);
  const rightBox = project(inner.leftLimb);

  return {
    regions: {
      torso: project(inner.torso),
      rightLimb: isBackView ? rightBox : leftBox,
      leftLimb: isBackView ? leftBox : rightBox,
    },
    detectedPose,
  };
}

/**
 * Clean solid studio background from a character image via corner flood-fill.
 */
function prepareCleanedSource(
  img: HTMLImageElement,
  removeBg: boolean,
  bgTolerance: number
): HTMLCanvasElement {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  const c = document.createElement('canvas');
  c.width = iw;
  c.height = ih;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(img, 0, 0, iw, ih);

  if (!removeBg) return c;

  const imgData = ctx.getImageData(0, 0, iw, ih);
  const d = imgData.data;
  const bgR = d[0];
  const bgG = d[1];
  const bgB = d[2];
  const bgA = d[3];
  if (bgA < 20) return c;

  const visited = new Uint8Array(iw * ih);
  const stack: number[] = [];
  const tol = bgTolerance * 3;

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
  ctx.putImageData(imgData, 0, 0);
  return c;
}

/**
 * Sample the character's mid-abdomen / body color automatically from the front reference image.
 */
export function sampleCharacterBodyColor(
  img: HTMLImageElement,
  torsoRect: NormRect
): string {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  const c = document.createElement('canvas');
  c.width = iw;
  c.height = ih;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(img, 0, 0);

  const corner = ctx.getImageData(0, 0, 1, 1).data;
  const bgR = corner[0],
    bgG = corner[1],
    bgB = corner[2],
    bgA = corner[3];

  // Scan 3 likely exposed skin/fur zones: upper chest/neck, torso center, and upper thighs/shoulders
  const probes = [
    {
      x: torsoRect.x + torsoRect.w * 0.2,
      y: Math.max(0, torsoRect.y - torsoRect.h * 0.12),
      w: torsoRect.w * 0.6,
      h: torsoRect.h * 0.35,
    },
    {
      x: torsoRect.x + torsoRect.w * 0.18,
      y: torsoRect.y + torsoRect.h * 0.45,
      w: torsoRect.w * 0.64,
      h: torsoRect.h * 0.55,
    },
    {
      x: torsoRect.x + torsoRect.w * 0.12,
      y: Math.min(0.86, torsoRect.y + torsoRect.h * 1.02),
      w: torsoRect.w * 0.76,
      h: Math.min(0.14, torsoRect.h * 0.5),
    },
  ];

  let warmR = 0,
    warmG = 0,
    warmB = 0,
    warmCount = 0;
  let chromaR = 0,
    chromaG = 0,
    chromaB = 0,
    chromaCount = 0;

  for (const box of probes) {
    const sx = Math.max(0, Math.floor(box.x * iw));
    const sy = Math.max(0, Math.floor(box.y * ih));
    const sw = Math.max(4, Math.min(iw - sx, Math.floor(box.w * iw)));
    const sh = Math.max(4, Math.min(ih - sy, Math.floor(box.h * ih)));
    if (sw <= 0 || sh <= 0) continue;
    const data = ctx.getImageData(sx, sy, sw, sh).data;

    for (let i = 0; i < data.length; i += 8) {
      if (data[i + 3] < 180) continue;
      const r = data[i],
        g = data[i + 1],
        b = data[i + 2];
      // Skip studio background
      if (
        bgA > 200 &&
        Math.abs(r - bgR) + Math.abs(g - bgG) + Math.abs(b - bgB) <= 54
      ) {
        continue;
      }
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const spread = Math.max(r, g, b) - Math.min(r, g, b);
      // Skip black clothing, charcoal grays, and pure white lace/bows
      if (lum < 64 || lum > 242 || spread < 18) continue;

      if (r >= g && r - b >= 12) {
        warmR += r;
        warmG += g;
        warmB += b;
        warmCount++;
      } else {
        chromaR += r;
        chromaG += g;
        chromaB += b;
        chromaCount++;
      }
    }
  }

  if (warmCount >= 8) {
    return rgbToHex(warmR / warmCount, warmG / warmCount, warmB / warmCount);
  }
  if (chromaCount >= 8) {
    return rgbToHex(
      chromaR / chromaCount,
      chromaG / chromaCount,
      chromaB / chromaCount
    );
  }
  return '#c68c5c';
}

/**
 * Generates a clean, stylized Roblox character-art body contour & anatomy shading layer
 * (collarbones, torso/chest contour, abdomen & waist definition, navel shadow, back contour)
 * that respects the avatar's body color cleanly!
 */
export function generateStylizedAnatomyLayer(
  garment: GarmentType,
  opts: StylizedAnatomyOptions
): Layer {
  const layer = createLayer('Rasgos Corporales Estilizados', {
    blendMode: opts.respectBodyTransparency ? 'source-over' : 'source-over',
    opacity: opts.intensity,
    clipToBelow: false,
  });
  const ctx = layer.canvas.getContext('2d')!;
  const rgb = hexToRgb(opts.bodyColor);
  // Compute warm harmonized shadow and soft highlight derived directly from the body color
  const shadowDark = `rgba(${Math.max(0, Math.round(rgb.r * 0.48))}, ${Math.max(
    0,
    Math.round(rgb.g * 0.42)
  )}, ${Math.max(0, Math.round(rgb.b * 0.40))}, 0.52)`;
  const shadowSoft = `rgba(${Math.max(0, Math.round(rgb.r * 0.58))}, ${Math.max(
    0,
    Math.round(rgb.g * 0.52)
  )}, ${Math.max(0, Math.round(rgb.b * 0.48))}, 0.30)`;
  const highlightSoft = `rgba(${Math.min(255, rgb.r + 42)}, ${Math.min(
    255,
    rgb.g + 34
  )}, ${Math.min(255, rgb.b + 28)}, 0.32)`;

  const tf = UV_FACE_MAP.torso_front;
  const tb = UV_FACE_MAP.torso_back;

  // Optional body tone base if user wants the body tone baked into the layer
  if (!opts.respectBodyTransparency) {
    ctx.fillStyle = opts.bodyColor;
    if (garment === 'shirt') {
      for (const id of ['torso_front', 'torso_back', 'torso_l', 'torso_r']) {
        const f = UV_FACE_MAP[id];
        ctx.fillRect(f.x, f.y, f.w, f.h);
      }
    } else {
      for (const id of ['torso_front', 'torso_back', 'torso_l', 'torso_r']) {
        const f = UV_FACE_MAP[id];
        ctx.fillRect(f.x, f.y + 90, f.w, f.h - 90);
      }
    }
  }

  ctx.save();
  ctx.beginPath();
  ctx.rect(tf.x, tf.y, tf.w, tf.h);
  ctx.clip();

  const cx = tf.x + 64;

  if (garment === 'shirt') {
    // 1. Clavículas / Neck hollow
    if (opts.collarbones) {
      ctx.strokeStyle = shadowSoft;
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - 34, tf.y + 13);
      ctx.quadraticCurveTo(cx - 16, tf.y + 18, cx - 5, tf.y + 16);
      ctx.moveTo(cx + 34, tf.y + 13);
      ctx.quadraticCurveTo(cx + 16, tf.y + 18, cx + 5, tf.y + 16);
      ctx.stroke();

      // Subtle throat shadow
      const neckGrad = ctx.createRadialGradient(cx, tf.y + 8, 2, cx, tf.y + 10, 18);
      neckGrad.addColorStop(0, shadowSoft);
      neckGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = neckGrad;
      ctx.fillRect(cx - 22, tf.y, 44, 26);
    }

    // 2. Contorno estilizado de pecho / busto (shading + top rim light for 3D depth on flat Roblox torso!)
    if (opts.chestContour) {
      for (const dir of [-1, 1]) {
        const bx = cx + dir * 24;
        const by = tf.y + 44;

        // Soft upper highlight
        const hi = ctx.createRadialGradient(bx, by - 8, 2, bx, by - 4, 22);
        hi.addColorStop(0, highlightSoft);
        hi.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = hi;
        ctx.beginPath();
        ctx.arc(bx, by - 2, 22, 0, Math.PI * 2);
        ctx.fill();

        // Lower contour shading curve
        ctx.strokeStyle = shadowDark;
        ctx.lineWidth = 3.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(bx, by, 21, 0.12 * Math.PI, 0.88 * Math.PI);
        ctx.stroke();

        // Soft diffused shadow beneath contour
        const sh = ctx.createRadialGradient(bx, by + 18, 2, bx, by + 18, 20);
        sh.addColorStop(0, shadowSoft);
        sh.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = sh;
        ctx.fillRect(bx - 22, by + 4, 44, 26);
      }

      // Center sternum vertical shading line
      const centerGrad = ctx.createLinearGradient(cx, tf.y + 24, cx, tf.y + 56);
      centerGrad.addColorStop(0, 'rgba(0,0,0,0)');
      centerGrad.addColorStop(0.5, shadowDark);
      centerGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.strokeStyle = centerGrad;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(cx, tf.y + 24);
      ctx.lineTo(cx, tf.y + 56);
      ctx.stroke();
    }

    // 3. Detalle estilizado de abdomen y cintura (linea alba + obliques + waist taper shading)
    if (opts.abdomenDetail) {
      // Soft side waist contour shading (creates sculpted hourglass/athletic illusion on blocky torso)
      const leftWaist = ctx.createLinearGradient(tf.x, tf.y + 64, tf.x + 28, tf.y + 64);
      leftWaist.addColorStop(0, shadowDark);
      leftWaist.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = leftWaist;
      ctx.fillRect(tf.x, tf.y + 58, 30, 68);

      const rightWaist = ctx.createLinearGradient(
        tf.x + tf.w,
        tf.y + 64,
        tf.x + tf.w - 28,
        tf.y + 64
      );
      rightWaist.addColorStop(0, shadowDark);
      rightWaist.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rightWaist;
      ctx.fillRect(tf.x + tf.w - 30, tf.y + 58, 30, 68);

      // Subtle oblique curves & center abdomen line
      ctx.strokeStyle = shadowSoft;
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx, tf.y + 66);
      ctx.lineTo(cx, tf.y + 92);
      ctx.moveTo(cx - 22, tf.y + 68);
      ctx.quadraticCurveTo(cx - 16, tf.y + 88, cx - 20, tf.y + 110);
      ctx.moveTo(cx + 22, tf.y + 68);
      ctx.quadraticCurveTo(cx + 16, tf.y + 88, cx + 20, tf.y + 110);
      ctx.stroke();

      // Center abdomen soft highlight
      const abHi = ctx.createRadialGradient(cx, tf.y + 84, 3, cx, tf.y + 84, 24);
      abHi.addColorStop(0, highlightSoft);
      abHi.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = abHi;
      ctx.fillRect(cx - 26, tf.y + 60, 52, 48);
    }

    // 4. Detalle de ombligo (navel soft dimple + lower rim highlight)
    if (opts.navelDetail) {
      const ny = tf.y + 100;
      const nGrad = ctx.createRadialGradient(cx, ny, 0.5, cx, ny, 6.5);
      nGrad.addColorStop(0, shadowDark);
      nGrad.addColorStop(0.65, shadowSoft);
      nGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = nGrad;
      ctx.beginPath();
      ctx.ellipse(cx, ny, 4.5, 6.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Tiny crisp center crease + lower highlight
      ctx.strokeStyle = shadowDark;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx, ny - 3);
      ctx.lineTo(cx, ny + 3);
      ctx.stroke();

      ctx.strokeStyle = highlightSoft;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(cx, ny + 2, 4, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
    }
  }
  ctx.restore();

  // 5. Stylized Back Spine & Shoulder Blades Contour
  if (garment === 'shirt' && opts.backContour) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(tb.x, tb.y, tb.w, tb.h);
    ctx.clip();
    const bcx = tb.x + 64;

    ctx.strokeStyle = shadowSoft;
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(bcx, tb.y + 24);
    ctx.lineTo(bcx, tb.y + 104);
    ctx.stroke();

    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(bcx + dir * 28, tb.y + 22);
      ctx.quadraticCurveTo(bcx + dir * 18, tb.y + 42, bcx + dir * 22, tb.y + 56);
      ctx.stroke();
    }
    ctx.restore();
  }

  return layer;
}

function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d > 0.0001) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : d / max;
  return [h, s, max];
}

/**
 * Unwraps a curved/tapered 3D character limb or torso crop into a full-width,
 * edge-to-edge Roblox R6 cubic block!
 * - Eliminates empty side gaps around thin arms, thin legs, and hourglass waists
 * - Smoothly interpolates row spans so clothing details wrap straight onto flat R6 walls
 * - Optionally converts exposed character skin to clean anti-aliased transparency (usable on any R6 avatar)
 * - Optionally applies crisp 2D Roblox clothing contrast & edge sharpening
 */
export function unwrapToBlockyR6(
  srcCanvas: HTMLCanvasElement,
  opts: {
    trimVertical: boolean;
    blockyStrength: number; // 0..1 (1 = 100% edge-to-edge cubic R6 fit)
    skinCutout: boolean;
    bodyColor: string;
    skinTolerance?: number;
    polish2D: boolean;
  }
): HTMLCanvasElement {
  const W = srcCanvas.width;
  const H = srcCanvas.height;

  // Step 1: Optional vertical auto-trim so empty transparent margins at top/bottom don't leave gaps
  let work = srcCanvas;
  if (opts.trimVertical) {
    const rawData = srcCanvas.getContext('2d')!.getImageData(0, 0, W, H).data;
    let topY = H;
    let botY = -1;
    for (let y = 0; y < H; y++) {
      let rowOpaque = 0;
      for (let x = 0; x < W; x++) {
        if (rawData[(y * W + x) * 4 + 3] > 80) rowOpaque++;
      }
      if (rowOpaque >= 3) {
        if (y < topY) topY = y;
        if (y > botY) botY = y;
      }
    }
    if (botY - topY >= 8 && (topY > 0 || botY < H - 1)) {
      const trimmed = document.createElement('canvas');
      trimmed.width = W;
      trimmed.height = H;
      trimmed
        .getContext('2d')!
        .drawImage(srcCanvas, 0, topY, W, botY - topY + 1, 0, 0, W, H);
      work = trimmed;
    }
  }

  const srcData = work.getContext('2d')!.getImageData(0, 0, W, H).data;
  const out = document.createElement('canvas');
  out.width = W;
  out.height = H;
  const outCtx = out.getContext('2d')!;
  const outImg = outCtx.createImageData(W, H);
  const dst = outImg.data;

  // Step 2: Uniform Shape-Preserving R6 Horizontal Fit (NO row-by-row melting/warping!)
  // Collects the outer horizontal bounds of opaque clothing/body pixels and scales the entire
  // garment uniformly so it reaches the R6 block edges while keeping 100% of its real silhouette!
  const leftEdges: number[] = [];
  const rightEdges: number[] = [];

  for (let y = 0; y < H; y++) {
    let rowL = -1;
    let rowR = -1;
    for (let x = 0; x < W; x++) {
      if (srcData[(y * W + x) * 4 + 3] > 85) {
        if (rowL === -1) rowL = x;
        rowR = x;
      }
    }
    if (rowL !== -1 && rowR - rowL >= 3) {
      leftEdges.push(rowL);
      rightEdges.push(rowR);
    }
  }

  const strength = Math.max(0, Math.min(1, opts.blockyStrength));
  const hasSilhouette = leftEdges.length >= 6 && strength > 0.01;

  if (!hasSilhouette) {
    dst.set(srcData);
  } else {
    // Use 8th / 92nd percentiles so isolated 1px fringe pixels don't shrink the garment,
    // while wide bust/shoulder/hip edges fit cleanly edge-to-edge without any shape distortion!
    leftEdges.sort((a, b) => a - b);
    rightEdges.sort((a, b) => a - b);
    const pLow = Math.floor(leftEdges.length * 0.08);
    const pHigh = Math.min(rightEdges.length - 1, Math.floor(rightEdges.length * 0.92));

    const globalL = Math.max(0, leftEdges[pLow] + 0.5);
    const globalR = Math.min(W - 1, rightEdges[pHigh] - 0.5);

    // Cap maximum horizontal magnification to 1.65x so narrow necklines/straps never blow up
    const rawSpan = Math.max(8, globalR - globalL);
    const minAllowedSpan = W / 1.65;
    let fitL = globalL;
    let fitR = globalR;
    if (rawSpan < minAllowedSpan) {
      const mid = (globalL + globalR) * 0.5;
      fitL = Math.max(0, mid - minAllowedSpan * 0.5);
      fitR = Math.min(W - 1, mid + minAllowedSpan * 0.5);
    }

    const srcL = fitL * strength;
    const srcR = W - 1 - (W - 1 - fitR) * strength;
    const span = Math.max(1, srcR - srcL);

    // Uniform bilinear horizontal resample: identical mapping for EVERY row -> 0% silhouette deformation!
    for (let y = 0; y < H; y++) {
      for (let dx = 0; dx < W; dx++) {
        const sx = srcL + (dx / Math.max(1, W - 1)) * span;
        const x0 = Math.max(0, Math.min(W - 1, Math.floor(sx)));
        const x1 = Math.min(W - 1, x0 + 1);
        const f = sx - x0;

        const i0 = (y * W + x0) * 4;
        const i1 = (y * W + x1) * 4;
        const di = (y * W + dx) * 4;

        const a0 = srcData[i0 + 3];
        const a1 = srcData[i1 + 3];
        const outA = a0 + (a1 - a0) * f;

        if (outA < 4) {
          dst[di] = dst[di + 1] = dst[di + 2] = dst[di + 3] = 0;
        } else {
          const w0 = (1 - f) * a0;
          const w1 = f * a1;
          const wTot = w0 + w1 || 1;
          dst[di] = Math.round((srcData[i0] * w0 + srcData[i1] * w1) / wTot);
          dst[di + 1] = Math.round((srcData[i0 + 1] * w0 + srcData[i1 + 1] * w1) / wTot);
          dst[di + 2] = Math.round((srcData[i0 + 2] * w0 + srcData[i1 + 2] * w1) / wTot);
          dst[di + 3] = Math.min(255, Math.round(outA * 1.05));
        }
      }
    }
  }

  // Step 3: Optional Smart Skin-to-Transparent R6 Cutout (preserves dark outfits & white lace cleanly!)
  if (opts.skinCutout) {
    const bodyRgb = hexToRgb(opts.bodyColor);
    const [bH, bS, bV] = rgbToHsv(bodyRgb.r, bodyRgb.g, bodyRgb.b);
    const tol = opts.skinTolerance ?? 42;

    for (let i = 0; i < dst.length; i += 4) {
      const a = dst[i + 3];
      if (a < 15) continue;
      const r = dst[i],
        g = dst[i + 1],
        b = dst[i + 2];
      const [h, s, v] = rgbToHsv(r, g, b);

      // Protect dark clothing (black vests, gloves, stockings) and bright neutral white bows/lace
      if (v < 0.19) continue;
      if (s < 0.13 && v > 0.72 && bS > 0.15) continue;

      const rgbDist = Math.hypot(r - bodyRgb.r, g - bodyRgb.g, b - bodyRgb.b);
      let dH = Math.abs(h - bH);
      if (dH > 180) dH = 360 - dH;

      // Match either close RGB OR shaded/lit version of the exact same skin hue!
      const isChromaSkin =
        bS > 0.1 &&
        dH <= 21 &&
        Math.abs(s - bS) <= 0.25 &&
        v >= Math.max(0.2, bV * 0.46) &&
        v <= Math.min(0.97, bV * 1.48);

      let cutFactor = 0;
      if (rgbDist <= tol * 0.85) {
        cutFactor = 1;
      } else if (rgbDist < tol * 1.35) {
        cutFactor = 1 - (rgbDist - tol * 0.85) / (tol * 0.5);
      }

      if (isChromaSkin) {
        const hueScore = 1 - dH / 21;
        const satScore = 1 - Math.abs(s - bS) / 0.25;
        const chromaCut = Math.min(1, (hueScore * 0.65 + satScore * 0.35) * 1.45);
        cutFactor = Math.max(cutFactor, chromaCut);
      }

      if (cutFactor > 0.05) {
        dst[i + 3] = Math.max(0, Math.round(a * (1 - cutFactor)));
      }
    }

    // Crisp anti-halo pass: eliminate murky semi-transparent skin fringe pixels along clothing borders
    for (let i = 0; i < dst.length; i += 4) {
      const a = dst[i + 3];
      if (a > 0 && a < 95) {
        dst[i + 3] = 0;
      } else if (a >= 185) {
        dst[i + 3] = 255;
      }
    }
  }

  // Step 4: Optional 2D Roblox Crisp Style Polish (gentle unsharp mask + contrast boost on fabric)
  if (opts.polish2D) {
    const snap = new Uint8ClampedArray(dst);
    const amount = 0.28;
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        const idx = (y * W + x) * 4;
        if (snap[idx + 3] < 160) continue;
        for (let c = 0; c < 3; c++) {
          const center = snap[idx + c];
          const avg =
            (snap[((y - 1) * W + x) * 4 + c] +
              snap[((y + 1) * W + x) * 4 + c] +
              snap[(y * W + x - 1) * 4 + c] +
              snap[(y * W + x + 1) * 4 + c]) *
            0.25;
          let sharp = center + (center - avg) * amount;
          sharp = (sharp - 128) * 1.05 + 128;
          dst[idx + c] = Math.max(0, Math.min(255, Math.round(sharp)));
        }
      }
    }
  }

  outCtx.putImageData(outImg, 0, 0);
  return out;
}

/**
 * Builds a clean, smear-free 360° side face by averaging each row's outer edge color
 * on Front and Back and smoothly interpolating horizontally across the side face!
 */
function buildSeamlessSideCanvas(
  frontSrc: HTMLCanvasElement,
  backSrc: HTMLCanvasElement,
  frontSide: 'left' | 'right',
  backSide: 'left' | 'right',
  destW: number,
  destH: number
): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = destW;
  c.height = destH;
  const ctx = c.getContext('2d')!;
  const outImg = ctx.createImageData(destW, destH);
  const dst = outImg.data;

  const fData = frontSrc
    .getContext('2d')!
    .getImageData(0, 0, frontSrc.width, frontSrc.height).data;
  const bData = backSrc
    .getContext('2d')!
    .getImageData(0, 0, backSrc.width, backSrc.height).data;

  const sampleEdgeRow = (
    data: Uint8ClampedArray,
    w: number,
    h: number,
    yNorm: number,
    side: 'left' | 'right'
  ): [number, number, number, number] => {
    const y = Math.max(0, Math.min(h - 1, Math.floor(yNorm * h)));
    const startX = side === 'left' ? 3 : Math.max(0, w - 11);
    const endX = side === 'left' ? Math.min(w - 1, 11) : Math.max(0, w - 3);
    let r = 0,
      g = 0,
      b = 0,
      a = 0,
      cnt = 0;
    for (let x = startX; x <= endX; x++) {
      const i = (y * w + x) * 4;
      a += data[i + 3];
      if (data[i + 3] > 110) {
        r += data[i];
        g += data[i + 1];
        b += data[i + 2];
        cnt++;
      }
    }
    const avgA = a / Math.max(1, endX - startX + 1);
    if (cnt === 0 || avgA < 90) return [0, 0, 0, 0];
    return [r / cnt, g / cnt, b / cnt, 255];
  };

  for (let y = 0; y < destH; y++) {
    const yn = y / Math.max(1, destH - 1);
    const fCol = sampleEdgeRow(fData, frontSrc.width, frontSrc.height, yn, frontSide);
    const bCol = sampleEdgeRow(bData, backSrc.width, backSrc.height, yn, backSide);
    const leftCol = frontSide === 'left' ? bCol : fCol;
    const rightCol = frontSide === 'left' ? fCol : bCol;

    for (let x = 0; x < destW; x++) {
      const t = x / Math.max(1, destW - 1);
      const di = (y * destW + x) * 4;
      const alpha = leftCol[3] * (1 - t) + rightCol[3] * t;
      if (alpha < 110) {
        dst[di] = dst[di + 1] = dst[di + 2] = dst[di + 3] = 0;
      } else {
        const w0 = (1 - t) * leftCol[3];
        const w1 = t * rightCol[3];
        const wt = w0 + w1 || 1;
        // Subtle vertical depth shading across the side wall
        const shade = 0.92 + 0.08 * Math.sin(t * Math.PI);
        dst[di] = Math.round(((leftCol[0] * w0 + rightCol[0] * w1) / wt) * shade);
        dst[di + 1] = Math.round(((leftCol[1] * w0 + rightCol[1] * w1) / wt) * shade);
        dst[di + 2] = Math.round(((leftCol[2] * w0 + rightCol[2] * w1) / wt) * shade);
        dst[di + 3] = 255;
      }
    }
  }
  ctx.putImageData(outImg, 0, 0);
  return c;
}

/**
 * Builds a clean, solid Top or Bottom cap from the dominant edge fabric color
 * (NEVER stretches noisy pixels or head/hand artifacts across ARRIBA / ABAJO / ARR / ABJ!).
 */
function buildSeamlessCapCanvas(
  frontSrc: HTMLCanvasElement,
  backSrc: HTMLCanvasElement,
  edge: 'top' | 'bottom',
  destW: number,
  destH: number
): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = destW;
  c.height = destH;
  const ctx = c.getContext('2d')!;

  const sampleEdgeSolid = (src: HTMLCanvasElement): [number, number, number, number] => {
    const y0 = edge === 'top' ? 3 : Math.max(0, src.height - 9);
    const sh = Math.min(6, src.height - y0);
    const d = src.getContext('2d')!.getImageData(0, y0, src.width, Math.max(1, sh)).data;
    let r = 0,
      g = 0,
      b = 0,
      cnt = 0;
    const total = d.length / 4;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] > 140) {
        r += d[i];
        g += d[i + 1];
        b += d[i + 2];
        cnt++;
      }
    }
    if (cnt < total * 0.6) return [0, 0, 0, 0];
    return [Math.round(r / cnt), Math.round(g / cnt), Math.round(b / cnt), 255];
  };

  const fCol = sampleEdgeSolid(frontSrc);
  const bCol = sampleEdgeSolid(backSrc);
  const chosen = fCol[3] > 0 ? fCol : bCol;
  if (chosen[3] === 0) return c;

  ctx.fillStyle = `rgb(${chosen[0]}, ${chosen[1]}, ${chosen[2]})`;
  ctx.fillRect(0, 0, destW, destH);
  return c;
}

/**
/**
 * Detects the tight horizontal profile bounding box on a Side View (Lat. Der / Lat. Izq)
 * within the exact vertical height band [refRect.y .. refRect.y + refRect.h] of the Front view,
 * ensuring pixel-exact vertical seam alignment with FRENTE & ESPALDA while ignoring head/ponytail!
 */
export function autoDetectSideRegion(
  sideImg: HTMLImageElement,
  verticalRefRect: NormRect,
  bgTolerance = 24
): NormRect {
  const clean = prepareCleanedSource(sideImg, true, bgTolerance);
  const w = clean.width;
  const h = clean.height;
  const data = clean.getContext('2d')!.getImageData(0, 0, w, h).data;

  const y0 = Math.max(0, Math.floor(verticalRefRect.y * h));
  const y1 = Math.min(h - 1, Math.ceil((verticalRefRect.y + verticalRefRect.h) * h));

  const lefts: number[] = [];
  const rights: number[] = [];
  for (let y = y0; y <= y1; y++) {
    let rowL = -1;
    let rowR = -1;
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 90) {
        if (rowL === -1) rowL = x;
        rowR = x;
      }
    }
    if (rowL !== -1 && rowR - rowL >= 4) {
      lefts.push(rowL);
      rights.push(rowR);
    }
  }

  if (lefts.length < 4) {
    return {
      x: 0.34,
      y: verticalRefRect.y,
      w: 0.32,
      h: verticalRefRect.h,
    };
  }

  lefts.sort((a, b) => a - b);
  rights.sort((a, b) => a - b);
  const minX = lefts[Math.floor(lefts.length * 0.08)];
  const maxX = rights[Math.min(rights.length - 1, Math.floor(rights.length * 0.92))];
  const padX = Math.max(2, (maxX - minX) * 0.05);

  const nx = Math.max(0.02, (minX - padX) / w);
  const nw = Math.max(0.12, Math.min(0.96 - nx, (maxX - minX + padX * 2) / w));

  return {
    x: nx,
    y: verticalRefRect.y,
    w: nw,
    h: verticalRefRect.h,
  };
}

/**
 * 4-View (Front + Back + Real Side Right & Side Left) 3D Anthropomorphic Model -> Cubic Roblox R6 585x559 UV Engine!
 * Features:
 * - Supports pure Clothing-Only 3D render passes from .GLB/.OBJ/.FBX Blender Material Slots (ZERO skin bleed!)
 * - True 4-view orthographic side projection onto DER (torso_r), IZQ (torso_l), and outer legs!
 * - Uniform shape-preserving R6 fit (zero row-by-row melting/deformation!)
 * - Automatic T-Pose ±90° arm rotation & Smart Skin-to-Transparent R6 Cutout
 */
export function adaptDualView3DToRobloxUV(
  frontImg: HTMLImageElement,
  backImg: HTMLImageElement | null,
  garment: GarmentType,
  pose: CharacterPoseMode,
  regions: AnatomicalRegions,
  options: {
    removeBg: boolean;
    bgTolerance: number;
    autoWrapSides: boolean;
    mirrorLimbsFromRight: boolean;
    cleanCollar: boolean;
    respectBodyColor: boolean;
    bodyColor: string;
    backRegions?: AnatomicalRegions | null;
    blockyR6Fit?: boolean;
    skinCutout?: boolean;
    skinTolerance?: number;
    polish2D?: boolean;
    clothesOnlyFront?: HTMLImageElement | null;
    clothesOnlyBack?: HTMLImageElement | null;
    rightSideImg?: HTMLImageElement | null;
    leftSideImg?: HTMLImageElement | null;
    clothesOnlyRight?: HTMLImageElement | null;
    clothesOnlyLeft?: HTMLImageElement | null;
    rightSideTorsoRect?: NormRect | null;
    leftSideTorsoRect?: NormRect | null;
    rightSideLimbRect?: NormRect | null;
    leftSideLimbRect?: NormRect | null;
    useRealSideViews?: boolean;
  }
): { canvas: HTMLCanvasElement; dominantColor: string; accentColor: string } {
  // If a real 3D model separated Clothing vs Body materials AND skinCutout is ON,
  // project directly from the pure Clothing-Only render (100% exact transparent skin, zero gray halos!)
  const usePureClothesPass = Boolean(
    (options.skinCutout ?? true) && options.clothesOnlyFront
  );
  const effectiveFrontImg = usePureClothesPass
    ? options.clothesOnlyFront!
    : frontImg;
  const effectiveBackImg = usePureClothesPass
    ? options.clothesOnlyBack || null
    : backImg;
  const effectiveRightImg = usePureClothesPass
    ? options.clothesOnlyRight || options.rightSideImg || null
    : options.rightSideImg || null;
  const effectiveLeftImg = usePureClothesPass
    ? options.clothesOnlyLeft || options.leftSideImg || null
    : options.leftSideImg || null;

  const frontClean = prepareCleanedSource(
    effectiveFrontImg,
    usePureClothesPass ? false : options.removeBg,
    options.bgTolerance
  );
  const backClean = effectiveBackImg
    ? prepareCleanedSource(
        effectiveBackImg,
        usePureClothesPass ? false : options.removeBg,
        options.bgTolerance
      )
    : null;
  const rightSideClean =
    (options.useRealSideViews ?? true) && effectiveRightImg
      ? prepareCleanedSource(
          effectiveRightImg,
          usePureClothesPass && options.clothesOnlyRight ? false : options.removeBg,
          options.bgTolerance
        )
      : null;
  const leftSideClean =
    (options.useRealSideViews ?? true) && effectiveLeftImg
      ? prepareCleanedSource(
          effectiveLeftImg,
          usePureClothesPass && options.clothesOnlyLeft ? false : options.removeBg,
          options.bgTolerance
        )
      : null;

  const sampleRegionPalette = (src: HTMLCanvasElement, rect: NormRect) => {
    const sx = Math.max(0, Math.floor(rect.x * src.width));
    const sy = Math.max(0, Math.floor(rect.y * src.height));
    const sw = Math.max(4, Math.floor(rect.w * src.width));
    const sh = Math.max(4, Math.floor(rect.h * src.height));
    const data = src
      .getContext('2d')!
      .getImageData(
        sx,
        sy,
        Math.min(sw, src.width - sx),
        Math.min(sh, src.height - sy)
      ).data;
    let rSum = 0,
      gSum = 0,
      bSum = 0,
      count = 0;
    let bestSat = -1,
      accR = 14,
      accG = 165,
      accB = 233;
    for (let i = 0; i < data.length; i += 12) {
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
    return {
      dom:
        count > 0
          ? rgbToHex(rSum / count, gSum / count, bSum / count)
          : '#1e293b',
      acc: bestSat > 25 ? rgbToHex(accR, accG, accB) : '#38bdf8',
    };
  };

  const torsoPalette = sampleRegionPalette(frontClean, regions.torso);
  const out = createBlankCanvas();
  const ctx = out.getContext('2d')!;

  const useBlockyR6 = options.blockyR6Fit ?? true;
  // When using pure Clothing-Only 3D pass, skin is ALREADY transparent alpha=0 — no chroma key needed!
  const useSkinCutout = usePureClothesPass ? false : (options.skinCutout ?? true);
  const fillOpaqueBehind = !(options.skinCutout ?? true);
  const usePolish2D = options.polish2D ?? true;
  const skinTol = options.skinTolerance ?? 40;
  const baseFill = options.respectBodyColor ? options.bodyColor : torsoPalette.dom;

  /**
   * Extract a transparent-background crop (rotated if T-Pose arm), then unwrap cleanly into a cubic R6 face!
   */
  const extractAndUnwrapR6 = (
    src: HTMLCanvasElement,
    norm: NormRect,
    destW: number,
    destH: number,
    opts?: {
      rotateDeg?: number;
      flipX?: boolean;
      trimVertical?: boolean;
      forceSkinCutout?: boolean;
    }
  ): HTMLCanvasElement => {
    const tmp = document.createElement('canvas');
    tmp.width = destW;
    tmp.height = destH;
    const tctx = tmp.getContext('2d')!;

    const sx = Math.max(0, norm.x * src.width);
    const sy = Math.max(0, norm.y * src.height);
    const sw = Math.max(2, Math.min(src.width - sx, norm.w * src.width));
    const sh = Math.max(2, Math.min(src.height - sy, norm.h * src.height));

    tctx.save();
    tctx.translate(destW / 2, destH / 2);
    if (opts?.flipX) tctx.scale(-1, 1);
    const deg = opts?.rotateDeg ?? 0;
    if (deg !== 0) {
      tctx.rotate((deg * Math.PI) / 180);
      if (Math.abs(deg) === 90) {
        tctx.drawImage(src, sx, sy, sw, sh, -destH / 2, -destW / 2, destH, destW);
      } else {
        tctx.drawImage(src, sx, sy, sw, sh, -destW / 2, -destH / 2, destW, destH);
      }
    } else {
      tctx.drawImage(src, sx, sy, sw, sh, -destW / 2, -destH / 2, destW, destH);
    }
    tctx.restore();

    const unwrapped = unwrapToBlockyR6(tmp, {
      trimVertical: usePureClothesPass ? false : (opts?.trimVertical ?? true),
      blockyStrength: useBlockyR6 ? 1 : 0,
      skinCutout: opts?.forceSkinCutout ?? useSkinCutout,
      bodyColor: options.bodyColor,
      skinTolerance: skinTol,
      polish2D: usePolish2D,
    });

    // Only fill opaque body color behind if skinCutout is OFF (e.g. full furry/anthro body suit)
    if (fillOpaqueBehind) {
      const solid = document.createElement('canvas');
      solid.width = destW;
      solid.height = destH;
      const sctx = solid.getContext('2d')!;
      sctx.fillStyle = baseFill;
      sctx.fillRect(0, 0, destW, destH);
      sctx.drawImage(unwrapped, 0, 0);
      return solid;
    }
    return unwrapped;
  };

  const flipCanvasX = (src: HTMLCanvasElement): HTMLCanvasElement => {
    const c = document.createElement('canvas');
    c.width = src.width;
    c.height = src.height;
    const cctx = c.getContext('2d')!;
    cctx.translate(c.width, 0);
    cctx.scale(-1, 1);
    cctx.drawImage(src, 0, 0);
    return c;
  };

  const blitToFace = (
    crop: HTMLCanvasElement,
    faceId: string,
    yStartOffset = 0
  ) => {
    const f = UV_FACE_MAP[faceId];
    if (!f) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(f.x, f.y + yStartOffset, f.w, f.h - yStartOffset);
    ctx.clip();
    ctx.drawImage(
      crop,
      0,
      0,
      crop.width,
      crop.height,
      f.x,
      f.y + yStartOffset,
      f.w,
      f.h - yStartOffset
    );
    ctx.restore();
  };

  const torsoYOff = garment === 'pants' ? 90 : 0;
  const torsoH = 128 - torsoYOff;

  // --- 1. PROJECT CUBIC R6 TORSO (FRONT + BACK + REAL OR WRAPPED SIDES!) ---
  const frontTorsoCrop = extractAndUnwrapR6(frontClean, regions.torso, 128, torsoH, {
    trimVertical: garment === 'shirt',
  });
  blitToFace(frontTorsoCrop, 'torso_front', torsoYOff);

  let backTorsoCrop: HTMLCanvasElement;
  if (backClean) {
    const backTorsoRect: NormRect = options.backRegions?.torso ?? {
      x: Math.max(0, 1 - regions.torso.x - regions.torso.w),
      y: regions.torso.y,
      w: regions.torso.w,
      h: regions.torso.h,
    };
    backTorsoCrop = extractAndUnwrapR6(backClean, backTorsoRect, 128, torsoH, {
      trimVertical: garment === 'shirt',
    });
    blitToFace(backTorsoCrop, 'torso_back', torsoYOff);
  } else {
    backTorsoCrop = flipCanvasX(frontTorsoCrop);
    if (options.autoWrapSides) {
      blitToFace(backTorsoCrop, 'torso_back', torsoYOff);
    }
  }

  // Real Lateral Right (DER / torso_r) and Lateral Left (IZQ / torso_l) projection!
  if (rightSideClean) {
    const rSideRect =
      options.rightSideTorsoRect ||
      autoDetectSideRegion(options.rightSideImg || effectiveRightImg!, regions.torso, options.bgTolerance);
    const rSideCrop = extractAndUnwrapR6(rightSideClean, rSideRect, 64, torsoH, {
      trimVertical: false,
      forceSkinCutout: usePureClothesPass && Boolean(options.clothesOnlyRight) ? false : (options.skinCutout ?? true),
    });
    blitToFace(rSideCrop, 'torso_r', torsoYOff);
  } else if (options.autoWrapSides) {
    const rSide = buildSeamlessSideCanvas(
      frontTorsoCrop,
      backTorsoCrop,
      'left',
      'right',
      64,
      torsoH
    );
    blitToFace(rSide, 'torso_r', torsoYOff);
  }

  if (leftSideClean) {
    const lSideRect =
      options.leftSideTorsoRect ||
      autoDetectSideRegion(options.leftSideImg || effectiveLeftImg!, regions.torso, options.bgTolerance);
    const lSideCrop = extractAndUnwrapR6(leftSideClean, lSideRect, 64, torsoH, {
      trimVertical: false,
      forceSkinCutout: usePureClothesPass && Boolean(options.clothesOnlyLeft) ? false : (options.skinCutout ?? true),
    });
    blitToFace(lSideCrop, 'torso_l', torsoYOff);
  } else if (options.autoWrapSides) {
    const lSide = buildSeamlessSideCanvas(
      frontTorsoCrop,
      backTorsoCrop,
      'right',
      'left',
      64,
      torsoH
    );
    blitToFace(lSide, 'torso_l', torsoYOff);
  }

  if (options.autoWrapSides) {
    if (garment === 'shirt') {
      const topCap = buildSeamlessCapCanvas(frontTorsoCrop, backTorsoCrop, 'top', 128, 64);
      blitToFace(topCap, 'torso_up', 0);
    }
    const botCap = buildSeamlessCapCanvas(frontTorsoCrop, backTorsoCrop, 'bottom', 128, 64);
    blitToFace(botCap, 'torso_down', 0);
  }

  // --- 2. PROJECT CUBIC R6 LIMBS (T-POSE ±90° ROTATION + REAL OUTER LEG SIDES!) ---
  const isTPoseShirt = garment === 'shirt' && pose === 't-pose';
  const rightFrontRot = isTPoseShirt ? -90 : 0;
  const leftFrontRot = isTPoseShirt ? 90 : 0;

  const rFrontCrop = extractAndUnwrapR6(frontClean, regions.rightLimb, 64, 128, {
    rotateDeg: rightFrontRot,
    trimVertical: true,
  });

  const lFrontCrop = options.mirrorLimbsFromRight
    ? flipCanvasX(rFrontCrop)
    : extractAndUnwrapR6(frontClean, regions.leftLimb, 64, 128, {
        rotateDeg: leftFrontRot,
        trimVertical: true,
      });

  let rBackCrop: HTMLCanvasElement;
  let lBackCrop: HTMLCanvasElement;
  if (backClean) {
    const backRightLimbRect: NormRect = options.backRegions?.rightLimb ?? {
      x: Math.max(0, 1 - regions.rightLimb.x - regions.rightLimb.w),
      y: regions.rightLimb.y,
      w: regions.rightLimb.w,
      h: regions.rightLimb.h,
    };
    const backLeftLimbRect: NormRect = options.backRegions?.leftLimb ?? {
      x: Math.max(0, 1 - regions.leftLimb.x - regions.leftLimb.w),
      y: regions.leftLimb.y,
      w: regions.leftLimb.w,
      h: regions.leftLimb.h,
    };
    rBackCrop = extractAndUnwrapR6(backClean, backRightLimbRect, 64, 128, {
      rotateDeg: isTPoseShirt ? 90 : 0,
      trimVertical: true,
    });
    lBackCrop = options.mirrorLimbsFromRight
      ? flipCanvasX(rBackCrop)
      : extractAndUnwrapR6(backClean, backLeftLimbRect, 64, 128, {
          rotateDeg: isTPoseShirt ? -90 : 0,
          trimVertical: true,
        });
  } else {
    rBackCrop = flipCanvasX(rFrontCrop);
    lBackCrop = flipCanvasX(lFrontCrop);
  }

  // Blit Right Limb faces (use real Lateral Right for outer right leg on Pants!)
  blitToFace(rFrontCrop, 'right_front');
  blitToFace(rBackCrop, 'right_back');
  if (garment === 'pants' && rightSideClean) {
    const rLegSideRect =
      options.rightSideLimbRect ||
      autoDetectSideRegion(options.rightSideImg || effectiveRightImg!, regions.rightLimb, options.bgTolerance);
    const rOuterLeg = extractAndUnwrapR6(rightSideClean, rLegSideRect, 64, 128, {
      trimVertical: false,
      forceSkinCutout: usePureClothesPass && Boolean(options.clothesOnlyRight) ? false : (options.skinCutout ?? true),
    });
    blitToFace(rOuterLeg, 'right_r');
  } else if (options.autoWrapSides) {
    blitToFace(
      buildSeamlessSideCanvas(rFrontCrop, rBackCrop, 'left', 'right', 64, 128),
      'right_r'
    );
  }
  if (options.autoWrapSides) {
    blitToFace(
      buildSeamlessSideCanvas(rFrontCrop, rBackCrop, 'right', 'left', 64, 128),
      'right_l'
    );
    blitToFace(buildSeamlessCapCanvas(rFrontCrop, rBackCrop, 'top', 64, 64), 'right_up');
    blitToFace(buildSeamlessCapCanvas(rFrontCrop, rBackCrop, 'bottom', 64, 64), 'right_down');
  }

  // Blit Left Limb faces (use real Lateral Left for outer left leg on Pants!)
  blitToFace(lFrontCrop, 'left_front');
  blitToFace(lBackCrop, 'left_back');
  if (garment === 'pants' && leftSideClean) {
    const lLegSideRect =
      options.leftSideLimbRect ||
      autoDetectSideRegion(options.leftSideImg || effectiveLeftImg!, regions.leftLimb, options.bgTolerance);
    const lOuterLeg = extractAndUnwrapR6(leftSideClean, lLegSideRect, 64, 128, {
      trimVertical: false,
      forceSkinCutout: usePureClothesPass && Boolean(options.clothesOnlyLeft) ? false : (options.skinCutout ?? true),
    });
    blitToFace(lOuterLeg, 'left_l');
  } else if (options.autoWrapSides) {
    blitToFace(
      buildSeamlessSideCanvas(lFrontCrop, lBackCrop, 'right', 'left', 64, 128),
      'left_l'
    );
  }
  if (options.autoWrapSides) {
    blitToFace(
      buildSeamlessSideCanvas(lFrontCrop, lBackCrop, 'left', 'right', 64, 128),
      'left_r'
    );
    blitToFace(buildSeamlessCapCanvas(lFrontCrop, lBackCrop, 'top', 64, 64), 'left_up');
    blitToFace(buildSeamlessCapCanvas(lFrontCrop, lBackCrop, 'bottom', 64, 64), 'left_down');
  }

  // Optional clean collar cut for shirts
  if (garment === 'shirt' && options.cleanCollar) {
    const tf = UV_FACE_MAP.torso_front;
    const tu = UV_FACE_MAP.torso_up;
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.ellipse(tf.x + 64, tf.y, 22, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(tu.x + 64, tu.y + 36, 20, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Strict 18-face UV mask (zero dead-space bleed)
  const finalCanvas = createBlankCanvas();
  const fctx = finalCanvas.getContext('2d')!;
  for (const f of UV_FACES) {
    fctx.drawImage(out, f.x, f.y, f.w, f.h, f.x, f.y, f.w, f.h);
  }

  return {
    canvas: finalCanvas,
    dominantColor: torsoPalette.dom,
    accentColor: torsoPalette.acc,
  };
}

export type BodyTextureTransferMode = 'off' | 'full' | 'shading_only';

/**
 * Seamlessly fills any outer transparent gaps around a curvy 3D body silhouette inside a square R6 UV face,
 * keeping 100% of real interior body texture (color, fur markings, shading, wrinkles) untouched and
 * extending clean interior edge colors (inset 2px to skip dark cartoon outlines!) smoothly to the borders.
 */
function fillSeamlessBodyFace(
  srcCanvas: HTMLCanvasElement,
  fallbackHex: string
): HTMLCanvasElement {
  const W = srcCanvas.width;
  const H = srcCanvas.height;
  const out = document.createElement('canvas');
  out.width = W;
  out.height = H;
  const ctx = out.getContext('2d')!;
  const srcData = srcCanvas.getContext('2d')!.getImageData(0, 0, W, H).data;
  const outImg = ctx.createImageData(W, H);
  const dst = outImg.data;
  const fb = hexToRgb(fallbackHex);

  const rowHasPixels = new Uint8Array(H);
  const rowLeft = new Int32Array(H);
  const rowRight = new Int32Array(H);

  // Pass 1: Copy real body pixels & extend horizontally from a clean 2px-inset interior sample per row
  for (let y = 0; y < H; y++) {
    let minX = -1;
    let maxX = -1;
    for (let x = 0; x < W; x++) {
      if (srcData[(y * W + x) * 4 + 3] > 140) {
        if (minX === -1) minX = x;
        maxX = x;
      }
    }
    if (minX === -1 || maxX - minX < 3) continue;
    rowHasPixels[y] = 1;
    rowLeft[y] = minX;
    rowRight[y] = maxX;

    // Sample clean interior color 2..5px inward from left & right edges (avoids dark 1px silhouette outlines!)
    const sampleInset = (edgeX: number, dir: 1 | -1): [number, number, number] => {
      let r = 0,
        g = 0,
        b = 0,
        cnt = 0;
      for (let k = 2; k <= 6; k++) {
        const sx = Math.max(minX, Math.min(maxX, edgeX + dir * k));
        const si = (y * W + sx) * 4;
        if (srcData[si + 3] > 160) {
          // Skip pitch-black outline pixels if brighter interior pixels exist
          const lum = srcData[si] + srcData[si + 1] + srcData[si + 2];
          if (lum < 42 && cnt > 0) continue;
          r += srcData[si];
          g += srcData[si + 1];
          b += srcData[si + 2];
          cnt++;
        }
      }
      if (cnt === 0) return [fb.r, fb.g, fb.b];
      return [r / cnt, g / cnt, b / cnt];
    };

    const leftEdgeCol = sampleInset(minX, 1);
    const rightEdgeCol = sampleInset(maxX, -1);

    for (let x = 0; x < W; x++) {
      const di = (y * W + x) * 4;
      const a = srcData[di + 3];
      if (x >= minX + 1 && x <= maxX - 1 && a > 180) {
        dst[di] = srcData[di];
        dst[di + 1] = srcData[di + 1];
        dst[di + 2] = srcData[di + 2];
        dst[di + 3] = 255;
      } else if (x <= minX + 1) {
        const t = Math.min(1, (minX + 1 - x) / Math.max(8, W * 0.25));
        // Gentle blend toward clean edge color (and subtly toward fallback at far corners)
        const mix = t * 0.18;
        dst[di] = Math.round(leftEdgeCol[0] * (1 - mix) + fb.r * mix);
        dst[di + 1] = Math.round(leftEdgeCol[1] * (1 - mix) + fb.g * mix);
        dst[di + 2] = Math.round(leftEdgeCol[2] * (1 - mix) + fb.b * mix);
        dst[di + 3] = 255;
      } else if (x >= maxX - 1) {
        const t = Math.min(1, (x - (maxX - 1)) / Math.max(8, W * 0.25));
        const mix = t * 0.18;
        dst[di] = Math.round(rightEdgeCol[0] * (1 - mix) + fb.r * mix);
        dst[di + 1] = Math.round(rightEdgeCol[1] * (1 - mix) + fb.g * mix);
        dst[di + 2] = Math.round(rightEdgeCol[2] * (1 - mix) + fb.b * mix);
        dst[di + 3] = 255;
      } else {
        // Interior hole (e.g., tiny gap): interpolate from nearest left/right valid pixels
        dst[di] = Math.round((leftEdgeCol[0] + rightEdgeCol[0]) * 0.5);
        dst[di + 1] = Math.round((leftEdgeCol[1] + rightEdgeCol[1]) * 0.5);
        dst[di + 2] = Math.round((leftEdgeCol[2] + rightEdgeCol[2]) * 0.5);
        dst[di + 3] = 255;
      }
    }
  }

  // Pass 2: Fill any empty top/bottom rows vertically from the nearest valid body row
  for (let y = 0; y < H; y++) {
    if (rowHasPixels[y]) continue;
    let srcY = -1;
    for (let d = 1; d < H; d++) {
      if (y - d >= 0 && rowHasPixels[y - d]) {
        srcY = y - d;
        break;
      }
      if (y + d < H && rowHasPixels[y + d]) {
        srcY = y + d;
        break;
      }
    }
    for (let x = 0; x < W; x++) {
      const di = (y * W + x) * 4;
      if (srcY >= 0) {
        const si = (srcY * W + x) * 4;
        dst[di] = dst[si];
        dst[di + 1] = dst[si + 1];
        dst[di + 2] = dst[si + 2];
        dst[di + 3] = 255;
      } else {
        dst[di] = fb.r;
        dst[di + 1] = fb.g;
        dst[di + 2] = fb.b;
        dst[di + 3] = 255;
      }
    }
  }

  ctx.putImageData(outImg, 0, 0);
  return out;
}

/**
 * Meticulously projects the 3D character's REAL Body Texture (skin/fur color, markings, natural shading,
 * folds & wrinkles) from all 4 orthographic views onto ALL 18 faces of the 585x559 Roblox UV template!
 * - mode 'full': Complete opaque 3D body layer placed cleanly underneath the clothing layer.
 * - mode 'shading_only': Extracts ONLY shadows/highlights & wrinkles onto a transparent overlay so any Roblox skin tone shows through.
 */
export function project3DBodyTextureToRobloxUV(
  bodyFrontImg: HTMLImageElement,
  bodyBackImg: HTMLImageElement | null,
  garment: GarmentType,
  pose: CharacterPoseMode,
  regions: AnatomicalRegions,
  options: {
    bodyColor: string;
    bodyMode: 'full' | 'shading_only';
    detailStrength?: number; // 0..1 wrinkle & shading preservation boost (default 0.55)
    backRegions?: AnatomicalRegions | null;
    bodyRightImg?: HTMLImageElement | null;
    bodyLeftImg?: HTMLImageElement | null;
    rightSideTorsoRect?: NormRect | null;
    leftSideTorsoRect?: NormRect | null;
    rightSideLimbRect?: NormRect | null;
    leftSideLimbRect?: NormRect | null;
    removeBg?: boolean;
    bgTolerance?: number;
    blockyR6Fit?: boolean;
  }
): HTMLCanvasElement {
  const removeBg = options.removeBg ?? false;
  const bgTol = options.bgTolerance ?? 22;
  const detailBoost = options.detailStrength ?? 0.55;
  const useBlocky = options.blockyR6Fit ?? true;

  const frontClean = prepareCleanedSource(bodyFrontImg, removeBg, bgTol);
  const backClean = bodyBackImg ? prepareCleanedSource(bodyBackImg, removeBg, bgTol) : null;
  const rightClean = options.bodyRightImg
    ? prepareCleanedSource(options.bodyRightImg, removeBg, bgTol)
    : null;
  const leftClean = options.bodyLeftImg
    ? prepareCleanedSource(options.bodyLeftImg, removeBg, bgTol)
    : null;

  const out = createBlankCanvas();
  const ctx = out.getContext('2d')!;

  const extractBodyFace = (
    src: HTMLCanvasElement,
    norm: NormRect,
    destW: number,
    destH: number,
    opts?: { rotateDeg?: number; flipX?: boolean }
  ): HTMLCanvasElement => {
    const tmp = document.createElement('canvas');
    tmp.width = destW;
    tmp.height = destH;
    const tctx = tmp.getContext('2d')!;

    const sx = Math.max(0, norm.x * src.width);
    const sy = Math.max(0, norm.y * src.height);
    const sw = Math.max(2, Math.min(src.width - sx, norm.w * src.width));
    const sh = Math.max(2, Math.min(src.height - sy, norm.h * src.height));

    tctx.save();
    tctx.translate(destW / 2, destH / 2);
    if (opts?.flipX) tctx.scale(-1, 1);
    const deg = opts?.rotateDeg ?? 0;
    if (deg !== 0) {
      tctx.rotate((deg * Math.PI) / 180);
      if (Math.abs(deg) === 90) {
        tctx.drawImage(src, sx, sy, sw, sh, -destH / 2, -destW / 2, destH, destW);
      } else {
        tctx.drawImage(src, sx, sy, sw, sh, -destW / 2, -destH / 2, destW, destH);
      }
    } else {
      tctx.drawImage(src, sx, sy, sw, sh, -destW / 2, -destH / 2, destW, destH);
    }
    tctx.restore();

    // Uniform proportional fit (zero warping) + wrinkle crispness
    const fitted = unwrapToBlockyR6(tmp, {
      trimVertical: false,
      blockyStrength: useBlocky ? 0.85 : 0,
      skinCutout: false,
      bodyColor: options.bodyColor,
      polish2D: false,
    });

    // Seamlessly fill outer transparent margins so the R6 body cube is 100% covered edge-to-edge!
    return fillSeamlessBodyFace(fitted, options.bodyColor);
  };

  const flipX = (src: HTMLCanvasElement): HTMLCanvasElement => {
    const c = document.createElement('canvas');
    c.width = src.width;
    c.height = src.height;
    const cctx = c.getContext('2d')!;
    cctx.translate(c.width, 0);
    cctx.scale(-1, 1);
    cctx.drawImage(src, 0, 0);
    return c;
  };

  const blit = (crop: HTMLCanvasElement, faceId: string, yStartOffset = 0) => {
    const f = UV_FACE_MAP[faceId];
    if (!f) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(f.x, f.y + yStartOffset, f.w, f.h - yStartOffset);
    ctx.clip();
    ctx.drawImage(
      crop,
      0,
      0,
      crop.width,
      crop.height,
      f.x,
      f.y + yStartOffset,
      f.w,
      f.h - yStartOffset
    );
    ctx.restore();
  };

  const torsoYOff = garment === 'pants' ? 90 : 0;
  const torsoH = 128 - torsoYOff;

  // 1. Torso 4-View Body Texture
  const frontTorso = extractBodyFace(frontClean, regions.torso, 128, torsoH);
  blit(frontTorso, 'torso_front', torsoYOff);

  const backTorsoRect: NormRect = options.backRegions?.torso ?? {
    x: Math.max(0, 1 - regions.torso.x - regions.torso.w),
    y: regions.torso.y,
    w: regions.torso.w,
    h: regions.torso.h,
  };
  const backTorso = backClean
    ? extractBodyFace(backClean, backTorsoRect, 128, torsoH)
    : flipX(frontTorso);
  blit(backTorso, 'torso_back', torsoYOff);

  if (rightClean && options.bodyRightImg) {
    const rRect =
      options.rightSideTorsoRect ||
      autoDetectSideRegion(options.bodyRightImg, regions.torso, bgTol);
    blit(extractBodyFace(rightClean, rRect, 64, torsoH), 'torso_r', torsoYOff);
  } else {
    blit(
      buildSeamlessSideCanvas(frontTorso, backTorso, 'left', 'right', 64, torsoH),
      'torso_r',
      torsoYOff
    );
  }

  if (leftClean && options.bodyLeftImg) {
    const lRect =
      options.leftSideTorsoRect ||
      autoDetectSideRegion(options.bodyLeftImg, regions.torso, bgTol);
    blit(extractBodyFace(leftClean, lRect, 64, torsoH), 'torso_l', torsoYOff);
  } else {
    blit(
      buildSeamlessSideCanvas(frontTorso, backTorso, 'right', 'left', 64, torsoH),
      'torso_l',
      torsoYOff
    );
  }

  // Clean body caps on Torso UP/DOWN
  if (garment === 'shirt') {
    const tu = buildSeamlessCapCanvas(frontTorso, backTorso, 'top', 128, 64);
    blit(fillSeamlessBodyFace(tu, options.bodyColor), 'torso_up', 0);
  }
  const td = buildSeamlessCapCanvas(frontTorso, backTorso, 'bottom', 128, 64);
  blit(fillSeamlessBodyFace(td, options.bodyColor), 'torso_down', 0);

  // 2. Limbs (Arms for Shirt / Legs for Pants)
  const isTPoseShirt = garment === 'shirt' && pose === 't-pose';
  const rFront = extractBodyFace(frontClean, regions.rightLimb, 64, 128, {
    rotateDeg: isTPoseShirt ? -90 : 0,
  });
  const lFront = extractBodyFace(frontClean, regions.leftLimb, 64, 128, {
    rotateDeg: isTPoseShirt ? 90 : 0,
  });

  const backRLimbRect: NormRect = options.backRegions?.rightLimb ?? {
    x: Math.max(0, 1 - regions.rightLimb.x - regions.rightLimb.w),
    y: regions.rightLimb.y,
    w: regions.rightLimb.w,
    h: regions.rightLimb.h,
  };
  const backLLimbRect: NormRect = options.backRegions?.leftLimb ?? {
    x: Math.max(0, 1 - regions.leftLimb.x - regions.leftLimb.w),
    y: regions.leftLimb.y,
    w: regions.leftLimb.w,
    h: regions.leftLimb.h,
  };
  const rBack = backClean
    ? extractBodyFace(backClean, backRLimbRect, 64, 128, {
        rotateDeg: isTPoseShirt ? 90 : 0,
      })
    : flipX(rFront);
  const lBack = backClean
    ? extractBodyFace(backClean, backLLimbRect, 64, 128, {
        rotateDeg: isTPoseShirt ? -90 : 0,
      })
    : flipX(lFront);

  blit(rFront, 'right_front');
  blit(rBack, 'right_back');
  if (garment === 'pants' && rightClean && options.bodyRightImg) {
    const rLegRect =
      options.rightSideLimbRect ||
      autoDetectSideRegion(options.bodyRightImg, regions.rightLimb, bgTol);
    blit(extractBodyFace(rightClean, rLegRect, 64, 128), 'right_r');
  } else {
    blit(buildSeamlessSideCanvas(rFront, rBack, 'left', 'right', 64, 128), 'right_r');
  }
  blit(buildSeamlessSideCanvas(rFront, rBack, 'right', 'left', 64, 128), 'right_l');
  blit(fillSeamlessBodyFace(buildSeamlessCapCanvas(rFront, rBack, 'top', 64, 64), options.bodyColor), 'right_up');
  blit(fillSeamlessBodyFace(buildSeamlessCapCanvas(rFront, rBack, 'bottom', 64, 64), options.bodyColor), 'right_down');

  blit(lFront, 'left_front');
  blit(lBack, 'left_back');
  if (garment === 'pants' && leftClean && options.bodyLeftImg) {
    const lLegRect =
      options.leftSideLimbRect ||
      autoDetectSideRegion(options.bodyLeftImg, regions.leftLimb, bgTol);
    blit(extractBodyFace(leftClean, lLegRect, 64, 128), 'left_l');
  } else {
    blit(buildSeamlessSideCanvas(lFront, lBack, 'right', 'left', 64, 128), 'left_l');
  }
  blit(buildSeamlessSideCanvas(lFront, lBack, 'left', 'right', 64, 128), 'left_r');
  blit(fillSeamlessBodyFace(buildSeamlessCapCanvas(lFront, lBack, 'top', 64, 64), options.bodyColor), 'left_up');
  blit(fillSeamlessBodyFace(buildSeamlessCapCanvas(lFront, lBack, 'bottom', 64, 64), options.bodyColor), 'left_down');

  // 3. Luminance Wrinkle & Shading Micro-Detail Preservation Pass + Optional Shading-Only Extraction
  const finalCanvas = createBlankCanvas();
  const fctx = finalCanvas.getContext('2d')!;
  for (const f of UV_FACES) {
    fctx.drawImage(out, f.x, f.y, f.w, f.h, f.x, f.y, f.w, f.h);
  }

  const w = TEMPLATE_WIDTH;
  const h = TEMPLATE_HEIGHT;
  const img = fctx.getImageData(0, 0, w, h);
  const src = new Uint8ClampedArray(img.data);
  const dst = img.data;

  // Luminance-preserving unsharp detail boost so wrinkles, creases, fur tufts & subtle shading stay razor sharp!
  if (detailBoost > 0.02) {
    const amt = Math.min(0.85, detailBoost * 0.72);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = (y * w + x) * 4;
        if (src[i + 3] < 120) continue;
        const lumC = 0.299 * src[i] + 0.587 * src[i + 1] + 0.114 * src[i + 2];
        const lumN =
          (0.299 * src[((y - 1) * w + x) * 4] +
            0.587 * src[((y - 1) * w + x) * 4 + 1] +
            0.114 * src[((y - 1) * w + x) * 4 + 2] +
            0.299 * src[((y + 1) * w + x) * 4] +
            0.587 * src[((y + 1) * w + x) * 4 + 1] +
            0.114 * src[((y + 1) * w + x) * 4 + 2] +
            0.299 * src[(y * w + x - 1) * 4] +
            0.587 * src[(y * w + x - 1) * 4 + 1] +
            0.114 * src[(y * w + x - 1) * 4 + 2] +
            0.299 * src[(y * w + x + 1) * 4] +
            0.587 * src[(y * w + x + 1) * 4 + 1] +
            0.114 * src[(y * w + x + 1) * 4 + 2]) *
          0.25;
        const delta = (lumC - lumN) * amt;
        dst[i] = Math.max(0, Math.min(255, Math.round(src[i] + delta)));
        dst[i + 1] = Math.max(0, Math.min(255, Math.round(src[i + 1] + delta)));
        dst[i + 2] = Math.max(0, Math.min(255, Math.round(src[i + 2] + delta)));
      }
    }
  }

  // If 'shading_only', convert into a transparent shadow/highlight + wrinkle overlay (base skin color removed!)
  if (options.bodyMode === 'shading_only') {
    const baseRgb = hexToRgb(options.bodyColor);
    const baseLum = Math.max(24, 0.299 * baseRgb.r + 0.587 * baseRgb.g + 0.114 * baseRgb.b);
    for (let i = 0; i < dst.length; i += 4) {
      if (dst[i + 3] < 80) {
        dst[i + 3] = 0;
        continue;
      }
      const lum = 0.299 * dst[i] + 0.587 * dst[i + 1] + 0.114 * dst[i + 2];
      const diff = lum - baseLum;
      if (Math.abs(diff) < 6) {
        dst[i + 3] = 0;
      } else if (diff < 0) {
        // Dark shadow / wrinkle crease in warm neutral dark tone
        const alpha = Math.min(185, Math.round(Math.abs(diff) * 2.15));
        dst[i] = 28;
        dst[i + 1] = 20;
        dst[i + 2] = 18;
        dst[i + 3] = alpha;
      } else {
        // Soft body highlight
        const alpha = Math.min(115, Math.round(diff * 1.45));
        dst[i] = 255;
        dst[i + 1] = 246;
        dst[i + 2] = 238;
        dst[i + 3] = alpha;
      }
    }
  }

  fctx.putImageData(img, 0, 0);
  return finalCanvas;
}

/**
 * Slices an AI-redrawn Flat Orthographic Roblox R6 Blocky Outfit sheet (T-block silhouette:
 * center square Torso, left/right blocky Arms, bottom two blocky Legs) with pixel-perfect alignment
 * into BOTH a usable 585x559 Roblox Shirt AND a usable 585x559 Roblox Pants template!
 */
export function projectOrthographicR6SheetToUV(
  sheetImg: HTMLImageElement,
  options: {
    bodyColor: string;
    skinCutout: boolean;
    polish2D: boolean;
  }
): {
  shirtCanvas: HTMLCanvasElement;
  pantsCanvas: HTMLCanvasElement;
  dominantColor: string;
  accentColor: string;
} {
  // Detect foreground T-block bounding box cleanly
  const clean = prepareCleanedSource(sheetImg, true, 32);
  const w = clean.width;
  const h = clean.height;
  const data = clean.getContext('2d')!.getImageData(0, 0, w, h).data;
  let minX = w,
    minY = h,
    maxX = 0,
    maxY = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 60) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  const bx = maxX > minX ? minX / w : 0.04;
  const by = maxY > minY ? minY / h : 0.04;
  const bw = maxX > minX ? (maxX - minX) / w : 0.92;
  const bh = maxY > minY ? (maxY - minY) / h : 0.92;

  const sub = (rx: number, ry: number, rw: number, rh: number): NormRect => ({
    x: Math.max(0, Math.min(0.96, bx + rx * bw)),
    y: Math.max(0, Math.min(0.96, by + ry * bh)),
    w: Math.max(0.04, Math.min(1, rw * bw)),
    h: Math.max(0.04, Math.min(1, rh * bh)),
  });

  // Orthographic R6 T-block proportions: width = 4 studs (1 arm + 2 torso + 1 arm), height = 4 studs (2 torso + 2 legs)
  const shirtRegions: AnatomicalRegions = {
    torso: sub(0.255, 0.01, 0.49, 0.49),
    rightLimb: sub(0.01, 0.01, 0.245, 0.49),
    leftLimb: sub(0.745, 0.01, 0.245, 0.49),
  };

  const pantsRegions: AnatomicalRegions = {
    torso: sub(0.255, 0.36, 0.49, 0.16),
    rightLimb: sub(0.255, 0.50, 0.245, 0.49),
    leftLimb: sub(0.50, 0.50, 0.245, 0.49),
  };

  const shirtRes = adaptDualView3DToRobloxUV(
    sheetImg,
    null,
    'shirt',
    'vertical-arms',
    shirtRegions,
    {
      removeBg: true,
      bgTolerance: 30,
      autoWrapSides: true,
      mirrorLimbsFromRight: false,
      cleanCollar: false,
      respectBodyColor: true,
      bodyColor: options.bodyColor,
      blockyR6Fit: true,
      skinCutout: options.skinCutout,
      polish2D: options.polish2D,
    }
  );

  const pantsRes = adaptDualView3DToRobloxUV(
    sheetImg,
    null,
    'pants',
    'vertical-arms',
    pantsRegions,
    {
      removeBg: true,
      bgTolerance: 30,
      autoWrapSides: true,
      mirrorLimbsFromRight: false,
      cleanCollar: false,
      respectBodyColor: true,
      bodyColor: options.bodyColor,
      blockyR6Fit: true,
      skinCutout: options.skinCutout,
      polish2D: options.polish2D,
    }
  );

  return {
    shirtCanvas: shirtRes.canvas,
    pantsCanvas: pantsRes.canvas,
    dominantColor: shirtRes.dominantColor,
    accentColor: shirtRes.accentColor,
  };
}

/**
 * Direct Multimodal AI R6 Blocky Outfit Illustration (Google Gemini Nano Banana 3 / OpenAI GPT-Image)
 * Asks the AI to redraw the 3D character's outfit cleanly onto a flat orthographic Roblox R6 blocky layout
 * (square Torso + 2 blocky Arms + 2 blocky Legs, no head, solid chroma background) — then our engine
 * slices it cleanly into pixel-exact 585x559 Roblox Shirt & Pants templates!
 */
export async function generateRobloxTextureImageWithAI(
  config: AIProviderConfig,
  garment: GarmentType,
  extraPrompt: string,
  bodyColor: string,
  frontDataUrl: string,
  backDataUrl?: string | null
): Promise<string> {
  const promptText = `Redraw and adapt ONLY the outfit from the reference character image(s) into a crisp, professional 2D Roblox R6 Blocky Classic Clothing orthographic front diagram (T-shaped blocky layout with NO head and NO perspective, centered on a solid flat pure #b4b4b4 gray background):
- Center square Torso block (width 2 units, height 2 units, occupying x=25%..75%, y=4%..50%)
- Right blocky Arm touching left of Torso (width 1 unit, height 2 units, occupying x=2%..25%, y=4%..50%)
- Left blocky Arm touching right of Torso (width 1 unit, height 2 units, occupying x=75%..98%, y=4%..50%)
- Right blocky Leg below left half of Torso (width 1 unit, height 2 units, occupying x=25%..50%, y=50%..96%)
- Left blocky Leg below right half of Torso (width 1 unit, height 2 units, occupying x=50%..75%, y=50%..96%)
Adapt every single clothing detail cleanly edge-to-edge onto those sharp rectangular R6 blocks: collar, bow, vest/corset, lace, badges, straps, sleeves/gloves, cuffs, skirt/shorts, garters, thigh-high stockings, and shoes. Fill exposed skin zones smoothly with solid color ${bodyColor} (with clean Roblox 2D stylized contour shading), crisp clean lines, vibrant 2D game texture aesthetic, Roblox Marketplace compliant. Focus especially on ${
    garment === 'shirt' ? 'upper body & arms' : 'waist & legs'
  }. ${extraPrompt}`.trim();

  if (config.provider === 'gemini') {
    if (!config.apiKey.trim()) {
      throw new Error('Ingresa tu API Key de Google Gemini para redibujar el traje en estilo R6.');
    }
    const imgModel = config.imageModel.trim() || 'gemini-nano-banana-3';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      imgModel
    )}:generateContent?key=${encodeURIComponent(config.apiKey.trim())}`;

    const parts: any[] = [{ text: promptText }];
    const pushImg = (dUrl: string) => {
      if (!dUrl.includes('base64,')) return;
      const [meta, b64] = dUrl.split('base64,');
      const mime = meta.match(/data:([^;]+);/)?.[1] || 'image/png';
      parts.push({ inline_data: { mime_type: mime, data: b64 } });
    };
    pushImg(frontDataUrl);
    if (backDataUrl) pushImg(backDataUrl);

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: { responseModalities: ['IMAGE', 'TEXT'] },
      }),
    });

    if (!res.ok) {
      const errTxt = await res.text();
      throw new Error(`Error Gemini Imagen (${res.status}): ${errTxt.slice(0, 180)}`);
    }

    const data = await res.json();
    const respParts = data?.candidates?.[0]?.content?.parts || [];
    for (const part of respParts) {
      const inline = part.inlineData || part.inline_data;
      if (inline?.data) {
        const mime = inline.mimeType || inline.mime_type || 'image/png';
        return `data:${mime};base64,${inline.data}`;
      }
    }
    throw new Error(
      `El modelo "${imgModel}" no devolvió una imagen. Prueba con "gemini-nano-banana-3", "gemini-nano-banana-2.1" o "gemini-3.1-flash-image".`
    );
  }

  if (config.provider === 'openai') {
    if (!config.apiKey.trim()) {
      throw new Error('Ingresa tu API Key de OpenAI para redibujar el traje en estilo R6.');
    }
    const model = config.imageModel.trim() || 'gpt-image-1';
    const res = await fetch('https://api.openai.com/v1/images/generations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey.trim()}`,
      },
      body: JSON.stringify({
        model,
        prompt: promptText,
        size: '1024x1024',
        response_format: 'b64_json',
      }),
    });
    if (!res.ok) {
      const errTxt = await res.text();
      const tip =
        res.status === 429
          ? ' — Tip: Tu cuenta OpenAI no tiene créditos activos. Usa "IA Local" (100% gratis) para adaptar a R6 Cúbico o cambia a Google Gemini (capa gratuita).'
          : '';
      throw new Error(`Error OpenAI Imagen (${res.status}): ${errTxt.slice(0, 140)}${tip}`);
    }
    const data = await res.json();
    const b64 = data?.data?.[0]?.b64_json;
    if (b64) return `data:image/png;base64,${b64}`;
    if (data?.data?.[0]?.url) return data.data[0].url;
    throw new Error('OpenAI no devolvió ninguna imagen.');
  }

  throw new Error(
    'El redibujo directo por imagen IA está disponible con Google Gemini (Nano Banana 3) u OpenAI. Con IA Local usa "Adaptar Set R6 Cúbico" (100% gratis y al instante).'
  );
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

  if (/(denim|mezclilla|jean|vaquero)/.test(p)) plan.fabric = 'denim';
  else if (/(cuadro|tartan|escoces|plaid|franela)/.test(p)) plan.fabric = 'plaid';
  else if (/(raya|beisbol|futbol|deportiv|stripe|jersey)/.test(p)) plan.fabric = 'stripes';
  else if (/(camuflaj|militar|camo|ejercito)/.test(p)) plan.fabric = 'camo';
  else if (/(carbon|cyber|techwear|futurist|armadura|robot)/.test(p)) plan.fabric = 'carbon';
  else if (/(ajedrez|checker|cuadricul|skate)/.test(p)) plan.fabric = 'checker';
  else if (/(degradad|gradient|arcoiris|ombre)/.test(p)) plan.fabric = 'gradient';
  else if (!isDetailsOnly) plan.fabric = 'cotton';

  if (/(hoodie|sudadera|buzo|capucha)/.test(p)) plan.shading = 'hoodie';
  else if (/(chaqueta|chamarra|jacket|varsity|abrigo|armadura|chaleco)/.test(p)) plan.shading = 'jacket';
  else if (/(cargo|tactic|holgad)/.test(p)) plan.shading = 'cargo';
  else if (/(jean|denim|pantalon)/.test(p) || garment === 'pants') plan.shading = 'denim';
  else if (!isDetailsOnly) plan.shading = 'tshirt';

  if (/(hoodie|sudadera|capucha|cordon)/.test(p)) plan.stamps!.push('hoodie_cords');
  if (/(canguro|bolsillo frontal|hoodie|sudadera)/.test(p) && garment === 'shirt') {
    plan.stamps!.push('kangaroo_pocket');
  }
  if (/(cremallera|cierre|zipper|chaqueta|techwear)/.test(p)) plan.stamps!.push('zipper');
  if (/(polo|cuello|boton|camisa formal|chaleco)/.test(p)) plan.stamps!.push('polo_collar');
  if (/(varsity|universitari|colegial)/.test(p)) {
    plan.stamps!.push('varsity_stripes');
  } else if (/(puno|elastico|hoodie|sudadera|chaqueta|streetwear)/.test(p) && garment === 'shirt') {
    plan.stamps!.push('cuffs_hem');
  }
  if (/(cinturon|hebilla|belt|pantalon|jean|cargo)/.test(p) && garment === 'pants') {
    plan.stamps!.push('belt_buckle');
  }
  if (/(jean|denim|bolsillos)/.test(p) && garment === 'pants') plan.stamps!.push('jeans_pockets');
  if (/(cargo|tactic|correa)/.test(p) && garment === 'pants') plan.stamps!.push('cargo_pockets');
  if (/(zapatilla|tenis|zapato|bota|sneaker)/.test(p)) plan.stamps!.push('sneakers');

  if (/(manga corta|verano|camiseta|playera|polo|futbol)/.test(p) && garment === 'shirt') {
    plan.cutouts!.push('sleeves_short');
  }
  if (/(sin mangas|tank|musculosa|chaleco)/.test(p) && garment === 'shirt') {
    plan.cutouts!.push('sleeves_none');
  }
  if (/(crop|corto|ombligo|abdomen)/.test(p) && garment === 'shirt') {
    plan.cutouts!.push('crop_top');
  }
  if (/(cuello en v|cuello v|escote v)/.test(p)) {
    plan.cutouts!.push('neck_v');
  } else if (!isDetailsOnly && garment === 'shirt') {
    plan.cutouts!.push('neck_crew');
  }
  if (/(short|bermuda|pantalon corto)/.test(p) && garment === 'pants') plan.cutouts!.push('shorts');
  if (/(roto|rasgado|ripped|rodilla)/.test(p) && garment === 'pants') plan.cutouts!.push('ripped_knees');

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

  if (/(vintage|desgast|grunge|viejo|usado|urbano)/.test(p)) plan.fx!.push('grunge');
  if (/(contorno|borde|outline)/.test(p)) plan.fx!.push('outline');
  if (/(sombra|profundidad|3d)/.test(p)) plan.fx!.push('shadow');
  if (/(neon|cyber|streetwear|franja|racing)/.test(p)) plan.stripesAccent = true;

  const quoteMatch = prompt.match(/["'«]([^"'»]{1,18})["'»]/);
  if (quoteMatch) plan.frontText = quoteMatch[1].toUpperCase();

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
  if (plan.stamps?.length) summaryParts.push(`${plan.stamps.length} estampa(s)`);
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
  "explanation": "Explicación breve en español de qué diseño o detalles aplicarás.",
  "plan": {
    "mode": "create" | "add-details",
    "primaryColor": "#rrggbb",
    "secondaryColor": "#rrggbb",
    "bodyColor": "#rrggbb (opcional: color corporal detectado en la referencia)",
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
      "torso": {"x":0.34,"y":0.32,"w":0.32,"h":0.25},
      "rightLimb": {"x":0.06,"y":0.33,"w":0.28,"h":0.08},
      "leftLimb": {"x":0.66,"y":0.33,"w":0.28,"h":0.08}
    },
    "backAnatomyCalibration": {
      "torso": {"x":0.34,"y":0.32,"w":0.32,"h":0.25},
      "rightLimb": {"x":0.66,"y":0.33,"w":0.28,"h":0.08},
      "leftLimb": {"x":0.06,"y":0.33,"w":0.28,"h":0.08}
    },
    "outfitBlueprint": {
      "upperStyle": "vest_corset"|"crop_top"|"hoodie"|"jacket"|"dress_shirt"|"tshirt"|"sweater",
      "neckline": "collar_bow"|"sweetheart"|"v_neck"|"crew"|"collared"|"strapless",
      "sleeveStyle": "long_gloves"|"long_sleeve"|"short_sleeve"|"off_shoulder"|"sleeveless",
      "bottomStyle": "shorts_stockings"|"skirt_socks"|"jeans"|"cargo_pants"|"shorts",
      "primaryFabric": "#rrggbb",
      "secondaryFabric": "#rrggbb",
      "trimColor": "#rrggbb",
      "accentColor": "#rrggbb",
      "shoeColor": "#rrggbb",
      "cropHeight": 0.82,
      "gloveStartY": 0.30,
      "stockingStartY": 0.30,
      "accessories": {
        "bowTie": true,
        "collarTrim": true,
        "chestBadge": true,
        "laceTrim": true,
        "frontButtonsOrLace": true,
        "waistBelt": false,
        "thighGarters": false,
        "bootsOrShoes": true
      }
    }
  }
}
Omite campos que no necesites. Si recibes imágenes de un modelo 3D (1ª = Frente, 2ª = Espalda si existe), identifica qué tipo de ropa usa y cómo es: devuelve "bodyColor", "outfitBlueprint" (tipo de prenda superior/inferior, cuello, mangas/guantes, colores de tela/bordes/zapatos y accesorios), "anatomyCalibration" (Frente) y "backAnatomyCalibration" (Espalda).`;

function extractJsonBlock(text: string): any {
  const cleaned = text.replace(/```json/gi, '').replace(/```/g, '').trim();
  const first = cleaned.indexOf('{');
  const last = cleaned.lastIndexOf('}');
  if (first === -1 || last === -1) throw new Error('La IA no devolvió JSON válido.');
  return JSON.parse(cleaned.slice(first, last + 1));
}

/**
 * Calls whichever AI provider the user selected (Local, Gemini, OpenAI, Claude, OpenRouter, DeepSeek, Groq, Ollama, Custom).
 */
export async function askClothingAI(
  config: AIProviderConfig,
  prompt: string,
  garment: GarmentType,
  currentPrimary: string,
  currentSecondary: string,
  imageDataUrls?: string[]
): Promise<AIResponseResult> {
  if (config.provider === 'local') {
    return runLocalClothingAI(prompt, garment, currentPrimary, currentSecondary);
  }

  const meta = AI_PROVIDERS.find((p) => p.id === config.provider);
  const images = (imageDataUrls || []).filter((u) => u && u.includes('base64,'));
  const userText = `Prenda actual: ${
    garment === 'shirt' ? 'Camisa (Shirt 585x559)' : 'Pantalón (Pants 585x559)'
  }. Color principal: ${currentPrimary}, secundario: ${currentSecondary}.\nSolicitud: ${prompt}`;

  if (config.provider === 'gemini') {
    if (!config.apiKey.trim()) {
      throw new Error('Ingresa tu API Key de Google Gemini en el selector superior.');
    }
    const model = config.model.trim() || 'gemini-3.5-flash-lite';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(config.apiKey.trim())}`;

    const parts: any[] = [{ text: `${SYSTEM_PROMPT_JSON}\n\n${userText}` }];
    for (const imgUrl of images) {
      const [header, b64] = imgUrl.split('base64,');
      const mime = header.match(/data:([^;]+);/)?.[1] || 'image/png';
      parts.push({ inline_data: { mime_type: mime, data: b64 } });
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

  if (config.provider === 'claude') {
    if (!config.apiKey.trim()) {
      throw new Error('Ingresa tu API Key de Anthropic Claude en el selector superior.');
    }
    const model = config.model.trim() || 'claude-3-5-sonnet-latest';
    const content: any[] = [];
    for (const imgUrl of images) {
      const [header, b64] = imgUrl.split('base64,');
      const mime = header.match(/data:([^;]+);/)?.[1] || 'image/png';
      content.push({
        type: 'image',
        source: { type: 'base64', media_type: mime, data: b64 },
      });
    }
    content.push({ type: 'text', text: userText });

    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': config.apiKey.trim(),
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({
        model,
        max_tokens: 1024,
        system: SYSTEM_PROMPT_JSON,
        messages: [{ role: 'user', content }],
      }),
    });
    if (!res.ok) {
      const errTxt = await res.text();
      throw new Error(`Error Claude (${res.status}): ${errTxt.slice(0, 180)}`);
    }
    const data = await res.json();
    const rawText = data?.content?.[0]?.text || '';
    const parsed = extractJsonBlock(rawText);
    return {
      explanation: parsed.explanation || 'Plan generado con Claude.',
      plan: parsed.plan || { mode: 'add-details' },
      providerUsed: `Anthropic Claude (${model})`,
    };
  }

  // OpenAI, OpenRouter, DeepSeek, Groq, Ollama, Custom (OpenAI-compatible /chat/completions)
  const endpointBase = (
    config.baseUrl.trim() ||
    meta?.defaultBaseUrl ||
    'https://api.openai.com/v1'
  ).replace(/\/+$/, '');
  const model = config.model.trim() || meta?.defaultModel || 'gpt-4o-mini';

  if (meta?.needsKey && !config.apiKey.trim()) {
    throw new Error(`Ingresa tu API Key de ${meta.shortLabel} en el selector superior.`);
  }

  const allowVision = Boolean(meta?.supportsVision && images.length > 0 && config.provider !== 'ollama');
  const userContent: any = allowVision
    ? [
        { type: 'text', text: userText },
        ...images.map((url) => ({ type: 'image_url', image_url: { url } })),
      ]
    : userText;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (config.apiKey.trim()) {
    headers.Authorization = `Bearer ${config.apiKey.trim()}`;
  }
  if (config.provider === 'openrouter') {
    headers['HTTP-Referer'] = 'https://github.com/Silvssss/blox-atelier';
    headers['X-Title'] = 'BloxAtelier Studio';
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
    const tip =
      res.status === 429
        ? ' — Tip: Esta cuenta no tiene créditos activos. Usa "IA Local" (100% gratis) para adaptar a R6 Cúbico al instante, o Google Gemini (capa gratuita).'
        : '';
    throw new Error(`Error ${meta?.shortLabel || 'API'} (${res.status}): ${errTxt.slice(0, 140)}${tip}`);
  }

  const data = await res.json();
  const rawText = data?.choices?.[0]?.message?.content || '';
  const parsed = extractJsonBlock(rawText);
  return {
    explanation: parsed.explanation || `Plan generado con ${model}.`,
    plan: parsed.plan || { mode: 'add-details' },
    providerUsed: `${meta?.shortLabel || config.provider} (${model})`,
  };
}
