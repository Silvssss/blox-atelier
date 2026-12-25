import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bot,
  Box,
  Check,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  ImagePlus,
  Layers,
  Loader2,
  Pipette,
  Plus,
  RefreshCw,
  Scan,
  Send,
  Settings2,
  Shirt,
  Sparkles,
  Trash2,
  UserCheck,
  Wand2,
} from 'lucide-react';
import { GarmentType } from '../types';
import {
  adaptDualView3DToRobloxUV,
  AI_PROVIDERS,
  AIClothingPlan,
  AIProviderConfig,
  AIProviderId,
  AIResponseResult,
  AnatomicalRegions,
  askClothingAI,
  autoDetectCharacterRegions,
  autoDetectSideRegion,
  BodyTextureTransferMode,
  CharacterPoseMode,
  DEFAULT_AI_CONFIG,
  fetchAvailableGeminiModels,
  generateRobloxTextureImageWithAI,
  getPoseAnatomyRegions,
  migrateSavedAIConfig,
  mirrorRegionsForBackView,
  NormRect,
  project3DBodyTextureToRobloxUV,
  projectOrthographicR6SheetToUV,
  sampleCharacterBodyColor,
  StylizedAnatomyOptions,
} from '../engine/aiClothingEngine';
import {
  applyMaterialSlotsAndTextures,
  guessTextureLayerAssignment,
  load3DModelSession,
  Loaded3DModelSession,
  MaterialRole,
  Model3DMaterialSlot,
  Model3DShadingMode,
  Model3DTextureLayer,
  Scanned3DModelResult,
  TextureLayerBlend,
  TextureMapChannel,
} from '../engine/model3DScanner';
import {
  analyzeOutfitBlueprint,
  BOTTOM_STYLE_LABELS,
  BottomGarmentStyle,
  buildBlueprintSummary,
  DetectedOutfitBlueprint,
  NECKLINE_LABELS,
  NecklineStyle,
  SLEEVE_LABELS,
  SleeveStyle,
  synthesizeCleanR6Outfit,
  UPPER_STYLE_LABELS,
  UpperGarmentStyle,
} from '../engine/outfitReconstructor';
import { rgbToHex } from '../engine/colorUtils';

type ZoneKey = 'torso' | 'rightLimb' | 'leftLimb';

interface AIAssistantPanelProps {
  garment: GarmentType;
  primaryColor: string;
  secondaryColor: string;
  skinColor: string;
  activeCompositeCanvas: HTMLCanvasElement;
  onSyncSkinColor: (hex: string) => void;
  onApplyAIPlan: (plan: AIClothingPlan) => void;
  onApplyAdaptedGarment: (
    targetGarment: GarmentType,
    canvas: HTMLCanvasElement,
    label: string,
    options: {
      addShading: boolean;
      anatomyOpts?: StylizedAnatomyOptions;
      dominantColor: string;
      accentColor: string;
      syncSkinColor?: string;
      bodyCanvas?: HTMLCanvasElement | null;
      bodyLayerMode?: 'full' | 'shading_only';
    }
  ) => void;
  onApplyFullOutfitAdaptation: (payload: {
    shirtCanvas: HTMLCanvasElement;
    pantsCanvas: HTMLCanvasElement;
    shirtBodyCanvas?: HTMLCanvasElement | null;
    pantsBodyCanvas?: HTMLCanvasElement | null;
    bodyLayerMode?: 'full' | 'shading_only';
    label: string;
    addShading: boolean;
    anatomyOpts?: StylizedAnatomyOptions;
    dominantColor: string;
    accentColor: string;
    syncSkinColor?: string;
  }) => void;
  onApplyAnatomyLayer: (opts: StylizedAnatomyOptions) => void;
  onApplyGeneratedTextureUrl: (dataUrl: string, label: string) => void;
  onNotify: (msg: string) => void;
}

type AISubTab = 'adapt' | 'chat' | 'anatomy';

const QUICK_PROMPTS_SHIRT = [
  'Hoodie negro cyberpunk con rayas neón cian, capucha y rayo',
  'Chaqueta varsity roja y blanca con cremallera y escudo',
  'Camiseta de fútbol azul y blanco con rayas y cuello en V',
  'Ponle detalles streetwear, bolsillo canguro y desgaste vintage',
];

const QUICK_PROMPTS_PANTS = [
  'Jeans azul denim rotos en rodillas con cinturón y zapatillas blancas',
  'Pantalón cargo táctico verde militar con bolsillos y botas negras',
  'Shorts deportivos negros con franjas naranjas y desgaste vintage',
  'Ponle bolsillos cargo, cinturón dorado y sombreado realista',
];

function getPreviewImageRect(
  cw: number,
  ch: number,
  img: HTMLImageElement
): { ox: number; oy: number; dw: number; dh: number } {
  const scale = Math.min(cw / img.width, ch / img.height);
  const dw = img.width * scale;
  const dh = img.height * scale;
  const ox = (cw - dw) / 2;
  const oy = (ch - dh) / 2;
  return { ox, oy, dw, dh };
}

export const AIAssistantPanel: React.FC<AIAssistantPanelProps> = ({
  garment,
  primaryColor,
  secondaryColor,
  skinColor,
  activeCompositeCanvas,
  onSyncSkinColor,
  onApplyAIPlan,
  onApplyAdaptedGarment,
  onApplyFullOutfitAdaptation,
  onApplyAnatomyLayer,
  onApplyGeneratedTextureUrl,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<AISubTab>('adapt');
  const [showProviderSettings, setShowProviderSettings] = useState(false);

  // Persisted AI Provider Settings (auto-migrates deprecated Gemini 2.5 IDs to 3.5/Nano Banana 3)
  const [config, setConfig] = useState<AIProviderConfig>(() => {
    try {
      const raw = localStorage.getItem('bloxatelier_ai_config');
      if (raw) return migrateSavedAIConfig(JSON.parse(raw));
    } catch {
      // ignore
    }
    return DEFAULT_AI_CONFIG;
  });

  const [liveGeminiModels, setLiveGeminiModels] = useState<string[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem('bloxatelier_ai_config', JSON.stringify(config));
    } catch {
      // ignore
    }
  }, [config]);

  const activeProviderMeta =
    AI_PROVIDERS.find((p) => p.id === config.provider) ?? AI_PROVIDERS[0];

  // --- CHAT ASSISTANT STATE ---
  const [prompt, setPrompt] = useState('');
  const [sendCanvasVision, setSendCanvasVision] = useState(true);
  const [loadingAI, setLoadingAI] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<AIResponseResult | null>(null);

  // --- 4-VIEW ANTHROPOMORPHIC & 3D MODEL (.GLB/.OBJ/.FBX) ADAPTER STATE ---
  const model3DInputRef = useRef<HTMLInputElement>(null);
  const modelTexInputRef = useRef<HTMLInputElement>(null);
  const modelSessionRef = useRef<Loaded3DModelSession | null>(null);
  const frontInputRef = useRef<HTMLInputElement>(null);
  const backInputRef = useRef<HTMLInputElement>(null);
  const rightSideInputRef = useRef<HTMLInputElement>(null);
  const leftSideInputRef = useRef<HTMLInputElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);

  const [scanning3D, setScanning3D] = useState(false);
  const [applying3DTextures, setApplying3DTextures] = useState(false);
  const [scanned3DInfo, setScanned3DInfo] = useState<Scanned3DModelResult | null>(null);
  const [selectedMaterialSlotId, setSelectedMaterialSlotId] = useState<string | null>(null);
  const [shadingMode3D, setShadingMode3D] = useState<Model3DShadingMode>('material_preview');
  const [slotOverrides, setSlotOverrides] = useState<
    Record<
      string,
      Partial<Pick<Model3DMaterialSlot, 'role' | 'visible' | 'tintHex' | 'doubleSided'>>
    >
  >({});
  const [modelTextureLayers, setModelTextureLayers] = useState<Model3DTextureLayer[]>([]);
  const [outfitBlueprint, setOutfitBlueprint] = useState<DetectedOutfitBlueprint | null>(null);

  useEffect(() => {
    return () => {
      modelSessionRef.current?.dispose();
      modelSessionRef.current = null;
    };
  }, []);

  const [frontImg, setFrontImg] = useState<HTMLImageElement | null>(null);
  const [frontDataUrl, setFrontDataUrl] = useState<string | null>(null);
  const [frontName, setFrontName] = useState('');

  const [backImg, setBackImg] = useState<HTMLImageElement | null>(null);
  const [backDataUrl, setBackDataUrl] = useState<string | null>(null);
  const [backName, setBackName] = useState('');

  const [rightImg, setRightImg] = useState<HTMLImageElement | null>(null);
  const [leftImg, setLeftImg] = useState<HTMLImageElement | null>(null);

  const [clothesFrontImg, setClothesFrontImg] = useState<HTMLImageElement | null>(null);
  const [clothesBackImg, setClothesBackImg] = useState<HTMLImageElement | null>(null);
  const [clothesRightImg, setClothesRightImg] = useState<HTMLImageElement | null>(null);
  const [clothesLeftImg, setClothesLeftImg] = useState<HTMLImageElement | null>(null);

  const [bodyFrontImg, setBodyFrontImg] = useState<HTMLImageElement | null>(null);
  const [bodyBackImg, setBodyBackImg] = useState<HTMLImageElement | null>(null);
  const [bodyRightImg, setBodyRightImg] = useState<HTMLImageElement | null>(null);
  const [bodyLeftImg, setBodyLeftImg] = useState<HTMLImageElement | null>(null);
  const [bodyTextureMode, setBodyTextureMode] = useState<BodyTextureTransferMode>('full');
  const [bodyDetailStrength, setBodyDetailStrength] = useState<number>(0.65);

  const [previewSide, setPreviewSide] = useState<'front' | 'back' | 'right' | 'left' | 'clothes'>('front');
  const [poseMode, setPoseMode] = useState<CharacterPoseMode>('t-pose');
  const [regions, setRegions] = useState<AnatomicalRegions>(() =>
    getPoseAnatomyRegions('t-pose', garment)
  );
  const [backRegions, setBackRegions] = useState<AnatomicalRegions>(() =>
    mirrorRegionsForBackView(getPoseAnatomyRegions('t-pose', garment))
  );
  const [rightSideTorsoRect, setRightSideTorsoRect] = useState<NormRect>({
    x: 0.34,
    y: 0.28,
    w: 0.32,
    h: 0.24,
  });
  const [leftSideTorsoRect, setLeftSideTorsoRect] = useState<NormRect>({
    x: 0.34,
    y: 0.28,
    w: 0.32,
    h: 0.24,
  });
  const [rightSideLimbRect, setRightSideLimbRect] = useState<NormRect>({
    x: 0.34,
    y: 0.52,
    w: 0.32,
    h: 0.42,
  });
  const [leftSideLimbRect, setLeftSideLimbRect] = useState<NormRect>({
    x: 0.34,
    y: 0.52,
    w: 0.32,
    h: 0.42,
  });
  const [selectedZone, setSelectedZone] = useState<ZoneKey>('torso');
  const [previewCursor, setPreviewCursor] = useState<string>('grab');
  const dragBoxRef = useRef<{
    mode: 'move' | 'resize';
    zone: ZoneKey;
    side: 'front' | 'back' | 'right' | 'left';
    startNx: number;
    startNy: number;
    origRect: NormRect;
  } | null>(null);

  const [blockyR6Fit, setBlockyR6Fit] = useState(true);
  const [useRealSideViews, setUseRealSideViews] = useState(true);
  const [skinCutout, setSkinCutout] = useState(true);
  const [skinTolerance, setSkinTolerance] = useState(40);
  const [polish2D, setPolish2D] = useState(true);
  const [removeBg, setRemoveBg] = useState(true);
  const [bgTolerance, setBgTolerance] = useState(22);
  const [autoWrapSides, setAutoWrapSides] = useState(true);
  const [mirrorLimbs, setMirrorLimbs] = useState(false);
  const [addAutoShading, setAddAutoShading] = useState(true);
  const [cleanCollar, setCleanCollar] = useState(false);
  const [pickingBodyColor, setPickingBodyColor] = useState(false);
  const [syncSkinToAvatar, setSyncSkinToAvatar] = useState(true);
  const [calibratingVision, setCalibratingVision] = useState(false);
  const [generatingImgAI, setGeneratingImgAI] = useState(false);
  const [extraImgPrompt, setExtraImgPrompt] = useState('');
  const [aiR6PreviewUrl, setAiR6PreviewUrl] = useState<string | null>(null);

  // --- STYLIZED BODY & ANATOMY OPTIONS ---
  const [anatomyOpts, setAnatomyOpts] = useState<StylizedAnatomyOptions>({
    enabled: true,
    bodyColor: skinColor,
    respectBodyTransparency: true,
    chestContour: true,
    abdomenDetail: true,
    navelDetail: true,
    collarbones: true,
    backContour: true,
    intensity: 0.72,
  });

  // Active regions for whichever view (Front, Back, Side Right, Side Left) is currently displayed
  const activeRegions: AnatomicalRegions =
    previewSide === 'back' && backImg
      ? backRegions
      : previewSide === 'right' && rightImg
      ? {
          torso: rightSideTorsoRect,
          rightLimb: rightSideLimbRect,
          leftLimb: rightSideLimbRect,
        }
      : previewSide === 'left' && leftImg
      ? {
          torso: leftSideTorsoRect,
          rightLimb: leftSideLimbRect,
          leftLimb: leftSideLimbRect,
        }
      : regions;

  const setActiveRegions = (
    updater: (prev: AnatomicalRegions) => AnatomicalRegions
  ) => {
    if (previewSide === 'back' && backImg) {
      setBackRegions(updater);
    } else if (previewSide === 'right' && rightImg) {
      const next = updater({
        torso: rightSideTorsoRect,
        rightLimb: rightSideLimbRect,
        leftLimb: rightSideLimbRect,
      });
      setRightSideTorsoRect(next.torso);
      setRightSideLimbRect(next.rightLimb);
    } else if (previewSide === 'left' && leftImg) {
      const next = updater({
        torso: leftSideTorsoRect,
        rightLimb: leftSideLimbRect,
        leftLimb: leftSideLimbRect,
      });
      setLeftSideTorsoRect(next.torso);
      setLeftSideLimbRect(next.leftLimb);
    } else {
      setRegions(updater);
    }
  };

  // Recalculate default anatomical boxes when switching Shirt <-> Pants or Pose
  useEffect(() => {
    const nextFront = frontImg
      ? autoDetectCharacterRegions(frontImg, poseMode, garment, bgTolerance, false).regions
      : getPoseAnatomyRegions(poseMode, garment);
    setRegions(nextFront);

    if (backImg) {
      const nextBack = autoDetectCharacterRegions(
        backImg,
        poseMode,
        garment,
        bgTolerance,
        true
      ).regions;
      setBackRegions(nextBack);
    } else {
      setBackRegions(mirrorRegionsForBackView(nextFront));
    }

    if (rightImg) {
      setRightSideTorsoRect(autoDetectSideRegion(rightImg, nextFront.torso, bgTolerance));
      setRightSideLimbRect(autoDetectSideRegion(rightImg, nextFront.rightLimb, bgTolerance));
    }
    if (leftImg) {
      setLeftSideTorsoRect(autoDetectSideRegion(leftImg, nextFront.torso, bgTolerance));
      setLeftSideLimbRect(autoDetectSideRegion(leftImg, nextFront.leftLimb, bgTolerance));
    }
  }, [garment, poseMode]);

  // Draw annotated interactive anatomical boxes over Front, Back, Lat. Der, Lat. Izq, or Solo Ropa
  useEffect(() => {
    const c = previewCanvasRef.current;
    const activeImg =
      previewSide === 'back' && backImg
        ? backImg
        : previewSide === 'right' && rightImg
        ? rightImg
        : previewSide === 'left' && leftImg
        ? leftImg
        : previewSide === 'clothes' && clothesFrontImg
        ? clothesFrontImg
        : frontImg;
    if (!c || !activeImg) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;

    const cw = c.width;
    const ch = c.height;
    ctx.clearRect(0, 0, cw, ch);

    const { ox, oy, dw, dh } = getPreviewImageRect(cw, ch, activeImg);
    ctx.drawImage(activeImg, ox, oy, dw, dh);

    const drawZone = (zone: ZoneKey, rect: NormRect, color: string, label: string) => {
      const rx = ox + rect.x * dw;
      const ry = oy + rect.y * dh;
      const rw = rect.w * dw;
      const rh = rect.h * dh;
      const isSelected = selectedZone === zone;

      ctx.fillStyle = color + (isSelected ? '38' : '22');
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeStyle = color;
      ctx.lineWidth = isSelected ? 2.4 : 1.6;
      ctx.strokeRect(rx, ry, rw, rh);

      // Label tag
      ctx.fillStyle = '#0f1114d9';
      ctx.fillRect(rx, ry, Math.min(rw, 58), 13);
      ctx.fillStyle = color;
      ctx.font = '700 8.5px "JetBrains Mono", monospace';
      ctx.fillText(label, rx + 3, ry + 9.5);

      // Visible bottom-right resize corner handle
      const hs = isSelected ? 8 : 6;
      ctx.fillStyle = color;
      ctx.fillRect(rx + rw - hs / 2, ry + rh - hs / 2, hs, hs);
      ctx.strokeStyle = '#0f1114';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(rx + rw - hs / 2, ry + rh - hs / 2, hs, hs);
    };

    if (previewSide === 'right' && rightImg) {
      drawZone('torso', rightSideTorsoRect, '#38bdf8', garment === 'shirt' ? 'LAT. DER' : 'CAD. DER');
      if (garment === 'pants') {
        drawZone('rightLimb', rightSideLimbRect, '#fbbf24', 'PIERNA D');
      }
    } else if (previewSide === 'left' && leftImg) {
      drawZone('torso', leftSideTorsoRect, '#38bdf8', garment === 'shirt' ? 'LAT. IZQ' : 'CAD. IZQ');
      if (garment === 'pants') {
        drawZone('leftLimb', leftSideLimbRect, '#34d399', 'PIERNA I');
      }
    } else {
      const shown = previewSide === 'back' && backImg ? backRegions : regions;
      drawZone('torso', shown.torso, '#38bdf8', garment === 'shirt' ? 'TORSO' : 'CADERA');
      drawZone('rightLimb', shown.rightLimb, '#fbbf24', garment === 'shirt' ? 'B.DER' : 'P.DER');
      drawZone('leftLimb', shown.leftLimb, '#34d399', garment === 'shirt' ? 'B.IZQ' : 'P.IZQ');
    }
  }, [
    frontImg,
    backImg,
    rightImg,
    leftImg,
    clothesFrontImg,
    previewSide,
    regions,
    backRegions,
    rightSideTorsoRect,
    leftSideTorsoRect,
    rightSideLimbRect,
    leftSideLimbRect,
    garment,
    selectedZone,
  ]);

  const handleSelectProvider = (id: AIProviderId) => {
    const meta = AI_PROVIDERS.find((p) => p.id === id) ?? AI_PROVIDERS[0];
    setConfig((prev) => ({
      ...prev,
      provider: id,
      model: meta.defaultModel,
      baseUrl: meta.defaultBaseUrl,
      imageModel: meta.defaultImageModel ?? prev.imageModel,
    }));
    if (id !== 'local') {
      setShowProviderSettings(true);
    }
    setAiError(null);
  };

  const handleDetectGeminiModels = async () => {
    if (!config.apiKey.trim()) {
      setAiError('Ingresa primero tu API Key de Google Gemini para detectar modelos disponibles.');
      return;
    }
    setLoadingModels(true);
    setAiError(null);
    try {
      const models = await fetchAvailableGeminiModels(config.apiKey);
      if (models.length === 0) {
        setAiError('No se encontraron modelos Gemini compatibles en esta API Key.');
      } else {
        setLiveGeminiModels(models);
        // Auto-select first modern flash model if current model isn't in live list
        if (!models.includes(config.model)) {
          const preferred =
            models.find((m) => m.includes('3.5-flash') || m.includes('3.8-flash') || m.includes('flash')) ||
            models[0];
          setConfig((prev) => ({ ...prev, model: preferred }));
        }
        onNotify(`Detectados ${models.length} modelos activos en tu cuenta Gemini`);
      }
    } catch (err: any) {
      setAiError(err?.message || 'Error al listar modelos de Gemini');
    } finally {
      setLoadingModels(false);
    }
  };

  const updateBlueprint = (patch: Partial<DetectedOutfitBlueprint>) => {
    setOutfitBlueprint((prev) => {
      if (!prev) return prev;
      const merged: DetectedOutfitBlueprint = {
        ...prev,
        ...patch,
        accessories: {
          ...prev.accessories,
          ...(patch.accessories || {}),
        },
      };
      merged.summary = buildBlueprintSummary(merged);
      return merged;
    });
  };

  const buildBodyLayerFor = (
    targetGarment: GarmentType,
    frontRegs: AnatomicalRegions,
    backRegs: AnatomicalRegions | null,
    rSideTorso: NormRect | null,
    lSideTorso: NormRect | null,
    rSideLimb: NormRect | null,
    lSideLimb: NormRect | null
  ): HTMLCanvasElement | undefined => {
    if (bodyTextureMode === 'off') return undefined;
    const srcFront = bodyFrontImg || frontImg;
    if (!srcFront) return undefined;
    const hasDedicatedBodyPass = Boolean(bodyFrontImg);
    return project3DBodyTextureToRobloxUV(
      srcFront,
      hasDedicatedBodyPass ? bodyBackImg : backImg,
      targetGarment,
      poseMode,
      frontRegs,
      {
        bodyColor: anatomyOpts.bodyColor,
        bodyMode: bodyTextureMode,
        detailStrength: bodyDetailStrength,
        backRegions: backRegs,
        bodyRightImg: useRealSideViews ? (hasDedicatedBodyPass ? bodyRightImg : rightImg) : null,
        bodyLeftImg: useRealSideViews ? (hasDedicatedBodyPass ? bodyLeftImg : leftImg) : null,
        rightSideTorsoRect: rSideTorso,
        leftSideTorsoRect: lSideTorso,
        rightSideLimbRect: rSideLimb,
        leftSideLimbRect: lSideLimb,
        removeBg: !hasDedicatedBodyPass && removeBg,
        bgTolerance,
        blockyR6Fit,
      }
    );
  };

  const handleSynthesizeCleanR6Outfit = () => {
    if (!outfitBlueprint) return;
    const bpToUse: DetectedOutfitBlueprint = {
      ...outfitBlueprint,
      bodyColor: anatomyOpts.bodyColor,
    };
    const { shirtCanvas, pantsCanvas } = synthesizeCleanR6Outfit(bpToUse);
    const labelBase =
      scanned3DInfo?.fileName.replace(/\.[^.]+$/, '') ||
      frontName.replace(/\.[^.]+$/, '') ||
      'Modelo 3D';

    let shirtBodyCanvas: HTMLCanvasElement | undefined;
    let pantsBodyCanvas: HTMLCanvasElement | undefined;
    if (frontImg && bodyTextureMode !== 'off') {
      const shirtRegs =
        garment === 'shirt'
          ? regions
          : autoDetectCharacterRegions(frontImg, poseMode, 'shirt', bgTolerance, false).regions;
      const pantsRegs =
        garment === 'pants'
          ? regions
          : autoDetectCharacterRegions(frontImg, poseMode, 'pants', bgTolerance, false).regions;
      const shirtBackRegs = backImg
        ? garment === 'shirt'
          ? backRegions
          : autoDetectCharacterRegions(backImg, poseMode, 'shirt', bgTolerance, true).regions
        : null;
      const pantsBackRegs = backImg
        ? garment === 'pants'
          ? backRegions
          : autoDetectCharacterRegions(backImg, poseMode, 'pants', bgTolerance, true).regions
        : null;
      shirtBodyCanvas = buildBodyLayerFor(
        'shirt',
        shirtRegs,
        shirtBackRegs,
        rightImg ? (garment === 'shirt' ? rightSideTorsoRect : autoDetectSideRegion(rightImg, shirtRegs.torso, bgTolerance)) : null,
        leftImg ? (garment === 'shirt' ? leftSideTorsoRect : autoDetectSideRegion(leftImg, shirtRegs.torso, bgTolerance)) : null,
        null,
        null
      );
      pantsBodyCanvas = buildBodyLayerFor(
        'pants',
        pantsRegs,
        pantsBackRegs,
        rightImg ? (garment === 'pants' ? rightSideTorsoRect : autoDetectSideRegion(rightImg, pantsRegs.torso, bgTolerance)) : null,
        leftImg ? (garment === 'pants' ? leftSideTorsoRect : autoDetectSideRegion(leftImg, pantsRegs.torso, bgTolerance)) : null,
        rightImg ? (garment === 'pants' ? rightSideLimbRect : autoDetectSideRegion(rightImg, pantsRegs.rightLimb, bgTolerance)) : null,
        leftImg ? (garment === 'pants' ? leftSideLimbRect : autoDetectSideRegion(leftImg, pantsRegs.leftLimb, bgTolerance)) : null
      );
    }

    onApplyFullOutfitAdaptation({
      shirtCanvas,
      pantsCanvas,
      shirtBodyCanvas,
      pantsBodyCanvas,
      bodyLayerMode: bodyTextureMode !== 'off' ? bodyTextureMode : undefined,
      label: `R6 Vector Limpio · ${labelBase}`,
      addShading: false, // Clean synthesizer already renders crisp tailored fabric shading!
      anatomyOpts: anatomyOpts.enabled ? anatomyOpts : undefined,
      dominantColor: bpToUse.primaryFabric,
      accentColor: bpToUse.accentColor,
      syncSkinColor: syncSkinToAvatar ? anatomyOpts.bodyColor : undefined,
    });
    onNotify(`Ropa R6 2D limpia creada: ${bpToUse.summary}`);
  };

  const applyScannedResultToStudio = async (
    scan: Scanned3DModelResult,
    resetBoxes: boolean
  ) => {
    const loadImage = (src: string) =>
      new Promise<HTMLImageElement>((resolve, reject) => {
        const im = new Image();
        im.onload = () => resolve(im);
        im.onerror = () =>
          reject(new Error('No se pudo renderizar la vista del modelo 3D.'));
        im.src = src;
      });

    const [
      fImg,
      bImg,
      rImg,
      lImg,
      cfImg,
      cbImg,
      crImg,
      clImg,
      bodyFImg,
      bodyBImg,
      bodyRImg,
      bodyLImg,
    ] = await Promise.all([
      loadImage(scan.frontDataUrl),
      loadImage(scan.backDataUrl),
      loadImage(scan.rightDataUrl),
      loadImage(scan.leftDataUrl),
      scan.clothesFrontDataUrl ? loadImage(scan.clothesFrontDataUrl) : Promise.resolve(null),
      scan.clothesBackDataUrl ? loadImage(scan.clothesBackDataUrl) : Promise.resolve(null),
      scan.clothesRightDataUrl ? loadImage(scan.clothesRightDataUrl) : Promise.resolve(null),
      scan.clothesLeftDataUrl ? loadImage(scan.clothesLeftDataUrl) : Promise.resolve(null),
      scan.bodyFrontDataUrl ? loadImage(scan.bodyFrontDataUrl) : Promise.resolve(null),
      scan.bodyBackDataUrl ? loadImage(scan.bodyBackDataUrl) : Promise.resolve(null),
      scan.bodyRightDataUrl ? loadImage(scan.bodyRightDataUrl) : Promise.resolve(null),
      scan.bodyLeftDataUrl ? loadImage(scan.bodyLeftDataUrl) : Promise.resolve(null),
    ]);

    setScanned3DInfo(scan);
    if (resetBoxes && scan.materialSlots.length > 0) {
      setSelectedMaterialSlotId(scan.materialSlots[0].id);
    }
    setFrontImg(fImg);
    setFrontDataUrl(scan.frontDataUrl);
    setFrontName(`${scan.fileName} (Frente)`);
    setBackImg(bImg);
    setBackDataUrl(scan.backDataUrl);
    setBackName(`${scan.fileName} (Espalda)`);
    setRightImg(rImg);
    setLeftImg(lImg);
    setClothesFrontImg(cfImg);
    setClothesBackImg(cbImg);
    setClothesRightImg(crImg);
    setClothesLeftImg(clImg);
    setBodyFrontImg(bodyFImg);
    setBodyBackImg(bodyBImg);
    setBodyRightImg(bodyRImg);
    setBodyLeftImg(bodyLImg);

    const bodyImg = bodyFImg;

    let frontRegs = regions;
    if (resetBoxes) {
      setPreviewSide('front');
      const detFront = autoDetectCharacterRegions(
        fImg,
        scan.detectedPose,
        garment,
        18,
        false
      );
      const detBack = autoDetectCharacterRegions(
        bImg,
        scan.detectedPose,
        garment,
        18,
        true
      );
      setPoseMode(detFront.detectedPose);
      setRegions(detFront.regions);
      setBackRegions(detBack.regions);
      setRightSideTorsoRect(autoDetectSideRegion(rImg, detFront.regions.torso, 18));
      setLeftSideTorsoRect(autoDetectSideRegion(lImg, detFront.regions.torso, 18));
      setRightSideLimbRect(autoDetectSideRegion(rImg, detFront.regions.rightLimb, 18));
      setLeftSideLimbRect(autoDetectSideRegion(lImg, detFront.regions.leftLimb, 18));
      frontRegs = detFront.regions;
    }

    // Sample exact body color from Body-Only render when available (zero clothes interference!)
    const sampledBody = sampleCharacterBodyColor(bodyImg || fImg, frontRegs.torso);
    setAnatomyOpts((prev) => ({ ...prev, bodyColor: sampledBody }));
    if (syncSkinToAvatar) onSyncSkinColor(sampledBody);

    const bp = analyzeOutfitBlueprint(
      fImg,
      frontRegs,
      scan.detectedPose,
      sampledBody,
      scan.meshNames
    );
    setOutfitBlueprint(bp);
    return bp;
  };

  const recomposite3DMaterialState = async (
    nextOverrides: Record<
      string,
      Partial<Pick<Model3DMaterialSlot, 'role' | 'visible' | 'tintHex' | 'doubleSided'>>
    >,
    nextLayers: Model3DTextureLayer[],
    nextShadingMode: Model3DShadingMode = shadingMode3D
  ) => {
    setSlotOverrides(nextOverrides);
    setModelTextureLayers(nextLayers);
    setShadingMode3D(nextShadingMode);
    const session = modelSessionRef.current;
    if (!session) return;
    setApplying3DTextures(true);
    setAiError(null);
    try {
      const updatedScan = await applyMaterialSlotsAndTextures(
        session,
        nextOverrides,
        nextLayers,
        nextShadingMode
      );
      await applyScannedResultToStudio(updatedScan, false);
    } catch (err: any) {
      setAiError(err?.message || 'Error al actualizar los materiales del modelo 3D');
    } finally {
      setApplying3DTextures(false);
    }
  };

  const handleUpdateMaterialSlot = (
    slotId: string,
    patch: Partial<Pick<Model3DMaterialSlot, 'role' | 'visible' | 'tintHex' | 'doubleSided'>>
  ) => {
    const nextOverrides = {
      ...slotOverrides,
      [slotId]: { ...(slotOverrides[slotId] || {}), ...patch },
    };
    void recomposite3DMaterialState(nextOverrides, modelTextureLayers, shadingMode3D);
  };

  const handleChange3DShadingMode = (mode: Model3DShadingMode) => {
    void recomposite3DMaterialState(slotOverrides, modelTextureLayers, mode);
  };

  const handleAdd3DTextureLayers = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;
    const session = modelSessionRef.current;
    if (!session || !scanned3DInfo) {
      setAiError('Primero sube un modelo 3D (.GLB / .OBJ / .FBX) para aplicarle capas de textura.');
      return;
    }

    const readDataUrl = (f: File) =>
      new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = () => reject(new Error(`No se pudo leer ${f.name}`));
        reader.readAsDataURL(f);
      });

    try {
      const preferredSlot =
        files.length === 1 && selectedMaterialSlotId ? selectedMaterialSlotId : undefined;
      const newLayers: Model3DTextureLayer[] = await Promise.all(
        files.map(async (f, idx) => {
          const dataUrl = await readDataUrl(f);
          const guess = guessTextureLayerAssignment(
            f.name,
            scanned3DInfo.materialSlots,
            scanned3DInfo.format,
            preferredSlot
          );
          return {
            id: `tex3d_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
            name: f.name,
            dataUrl,
            targetMaterialId: guess.targetMaterialId,
            channel: guess.channel,
            blendMode: 'source-over',
            opacity: 1,
            visible: true,
            flipY: guess.flipY,
            flipX: false,
            uvChannel: 0,
          };
        })
      );

      const combined = [...modelTextureLayers, ...newLayers];
      await recomposite3DMaterialState(slotOverrides, combined);
      onNotify(
        `${newLayers.length} textura(s) añadida(s) al material 3D · Si sale al revés activa "Flip Y"`
      );
    } catch (err: any) {
      setAiError(err?.message || 'Error al cargar la textura del modelo 3D');
    }
  };

  const handleUpdate3DTextureLayer = (
    layerId: string,
    patch: Partial<Model3DTextureLayer>
  ) => {
    const next = modelTextureLayers.map((l) =>
      l.id === layerId ? { ...l, ...patch } : l
    );
    void recomposite3DMaterialState(slotOverrides, next);
  };

  const handleMove3DTextureLayer = (layerId: string, dir: 'up' | 'down') => {
    const idx = modelTextureLayers.findIndex((l) => l.id === layerId);
    if (idx === -1) return;
    const target = dir === 'up' ? idx + 1 : idx - 1;
    if (target < 0 || target >= modelTextureLayers.length) return;
    const copy = [...modelTextureLayers];
    const [item] = copy.splice(idx, 1);
    copy.splice(target, 0, item);
    void recomposite3DMaterialState(slotOverrides, copy);
  };

  const handleDelete3DTextureLayer = (layerId: string) => {
    const next = modelTextureLayers.filter((l) => l.id !== layerId);
    void recomposite3DMaterialState(slotOverrides, next);
  };

  const handleUpload3DModel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setScanning3D(true);
    setAiError(null);
    try {
      modelSessionRef.current?.dispose();
      modelSessionRef.current = null;
      setModelTextureLayers([]);
      setSlotOverrides({});
      setShadingMode3D('material_preview');
      setRightImg(null);
      setLeftImg(null);
      setClothesFrontImg(null);
      setClothesBackImg(null);
      setClothesRightImg(null);
      setClothesLeftImg(null);
      setBodyFrontImg(null);
      setBodyBackImg(null);
      setBodyRightImg(null);
      setBodyLeftImg(null);

      const { session, initialScan } = await load3DModelSession(file);
      modelSessionRef.current = session;
      const bp = await applyScannedResultToStudio(initialScan, true);
      onNotify(
        initialScan.hasAnyEmbeddedTexture
          ? `Modelo 3D "${file.name}" cargado (${initialScan.materialSlots.length} materiales · 4 vistas) · ${bp.summary}`
          : `Modelo 3D "${file.name}" cargado (${initialScan.materialSlots.length} materiales · 4 vistas) · Selecciona cada material y añade su textura abajo`
      );
    } catch (err: any) {
      setAiError(err?.message || 'Error al cargar el modelo 3D (.glb/.obj/.fbx)');
    } finally {
      setScanning3D(false);
    }
  };

  const handleUploadView = (
    side: 'front' | 'back' | 'right' | 'left',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const img = new Image();
      img.onload = () => {
        if (side === 'front') {
          modelSessionRef.current?.dispose();
          modelSessionRef.current = null;
          setScanned3DInfo(null);
          setSelectedMaterialSlotId(null);
          setSlotOverrides({});
          setModelTextureLayers([]);
          setClothesFrontImg(null);
          setClothesBackImg(null);
          setClothesRightImg(null);
          setClothesLeftImg(null);
          setBodyFrontImg(null);
          setBodyBackImg(null);
          setBodyRightImg(null);
          setBodyLeftImg(null);
          setFrontImg(img);
          setFrontDataUrl(dataUrl);
          setFrontName(file.name);
          setPreviewSide('front');
          const det = autoDetectCharacterRegions(img, poseMode, garment, bgTolerance, false);
          setPoseMode(det.detectedPose);
          setRegions(det.regions);
          if (!backImg) {
            setBackRegions(mirrorRegionsForBackView(det.regions));
          }
          const sampledBody = sampleCharacterBodyColor(img, det.regions.torso);
          setAnatomyOpts((prev) => ({ ...prev, bodyColor: sampledBody }));
          if (syncSkinToAvatar) onSyncSkinColor(sampledBody);

          const bp = analyzeOutfitBlueprint(
            img,
            det.regions,
            det.detectedPose,
            sampledBody,
            []
          );
          setOutfitBlueprint(bp);
          onNotify(`Ropa identificada: ${bp.summary}`);
        } else if (side === 'back') {
          setBackImg(img);
          setBackDataUrl(dataUrl);
          setBackName(file.name);
          setPreviewSide('back');
          const backDet = autoDetectCharacterRegions(img, poseMode, garment, bgTolerance, true);
          setBackRegions(backDet.regions);
          onNotify(`Vista Trasera "${file.name}" cargada y calibrada (arrastra cajas con clic der.)`);
        } else if (side === 'right') {
          setRightImg(img);
          setClothesRightImg(null);
          setPreviewSide('right');
          setRightSideTorsoRect(autoDetectSideRegion(img, regions.torso, bgTolerance));
          setRightSideLimbRect(autoDetectSideRegion(img, regions.rightLimb, bgTolerance));
          onNotify(`Vista Lateral Derecha "${file.name}" cargada (se proyectará en DER)`);
        } else {
          setLeftImg(img);
          setClothesLeftImg(null);
          setPreviewSide('left');
          setLeftSideTorsoRect(autoDetectSideRegion(img, regions.torso, bgTolerance));
          setLeftSideLimbRect(autoDetectSideRegion(img, regions.leftLimb, bgTolerance));
          onNotify(`Vista Lateral Izquierda "${file.name}" cargada (se proyectará en IZQ)`);
        }
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // Hit-test preview canvas for resize handles & box interiors across all 4 views
  const hitTestPreview = (
    clientX: number,
    clientY: number
  ): {
    nx: number;
    ny: number;
    px: number;
    py: number;
    hit: { zone: ZoneKey; mode: 'move' | 'resize' } | null;
  } | null => {
    const c = previewCanvasRef.current;
    const activeImg =
      previewSide === 'back' && backImg
        ? backImg
        : previewSide === 'right' && rightImg
        ? rightImg
        : previewSide === 'left' && leftImg
        ? leftImg
        : previewSide === 'clothes' && clothesFrontImg
        ? clothesFrontImg
        : frontImg;
    if (!c || !activeImg) return null;

    const rect = c.getBoundingClientRect();
    const px = ((clientX - rect.left) / rect.width) * c.width;
    const py = ((clientY - rect.top) / rect.height) * c.height;
    const { ox, oy, dw, dh } = getPreviewImageRect(c.width, c.height, activeImg);
    const nx = (px - ox) / dw;
    const ny = (py - oy) / dh;

    let shown: AnatomicalRegions = regions;
    let order: ZoneKey[] = ['rightLimb', 'leftLimb', 'torso'];
    if (previewSide === 'back' && backImg) {
      shown = backRegions;
    } else if (previewSide === 'right' && rightImg) {
      shown = {
        torso: rightSideTorsoRect,
        rightLimb: rightSideLimbRect,
        leftLimb: rightSideLimbRect,
      };
      order = garment === 'pants' ? ['rightLimb', 'torso'] : ['torso'];
    } else if (previewSide === 'left' && leftImg) {
      shown = {
        torso: leftSideTorsoRect,
        rightLimb: leftSideLimbRect,
        leftLimb: leftSideLimbRect,
      };
      order = garment === 'pants' ? ['leftLimb', 'torso'] : ['torso'];
    }

    // 1. Check bottom-right corner handles first (11px hit radius)
    for (const z of order) {
      const r = shown[z];
      const hx = ox + (r.x + r.w) * dw;
      const hy = oy + (r.y + r.h) * dh;
      if (Math.hypot(px - hx, py - hy) <= 11) {
        return { nx, ny, px, py, hit: { zone: z, mode: 'resize' } };
      }
    }

    // 2. Check box interiors for moving
    for (const z of order) {
      const r = shown[z];
      const rx = ox + r.x * dw;
      const ry = oy + r.y * dh;
      const rw = r.w * dw;
      const rh = r.h * dh;
      if (px >= rx && px <= rx + rw && py >= ry && py <= ry + rh) {
        return { nx, ny, px, py, hit: { zone: z, mode: 'move' } };
      }
    }

    return { nx, ny, px, py, hit: null };
  };

  const handlePreviewPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = previewCanvasRef.current;
    if (!c) return;

    // Eyedropper mode (left click picks exact body/skin color)
    if (pickingBodyColor && e.button === 0) {
      const rect = c.getBoundingClientRect();
      const px = Math.floor(((e.clientX - rect.left) / rect.width) * c.width);
      const py = Math.floor(((e.clientY - rect.top) / rect.height) * c.height);
      const data = c.getContext('2d')!.getImageData(px, py, 1, 1).data;
      if (data[3] > 20) {
        const hex = rgbToHex(data[0], data[1], data[2]);
        setAnatomyOpts((prev) => ({ ...prev, bodyColor: hex }));
        if (syncSkinToAvatar) onSyncSkinColor(hex);
        setPickingBodyColor(false);
        onNotify(`Color corporal capturado: ${hex.toUpperCase()}`);
      }
      return;
    }

    // Allow BOTH Right-Click (e.button === 2) AND Left-Click (e.button === 0) to drag & resize boxes!
    if (e.button !== 0 && e.button !== 2) return;
    const res = hitTestPreview(e.clientX, e.clientY);
    if (!res?.hit) return;

    e.preventDefault();
    const activeSide: 'front' | 'back' | 'right' | 'left' =
      previewSide === 'back' && backImg
        ? 'back'
        : previewSide === 'right' && rightImg
        ? 'right'
        : previewSide === 'left' && leftImg
        ? 'left'
        : 'front';

    const orig =
      activeSide === 'back'
        ? backRegions[res.hit.zone]
        : activeSide === 'right'
        ? res.hit.zone === 'torso'
          ? rightSideTorsoRect
          : rightSideLimbRect
        : activeSide === 'left'
        ? res.hit.zone === 'torso'
          ? leftSideTorsoRect
          : leftSideLimbRect
        : regions[res.hit.zone];

    setSelectedZone(res.hit.zone);
    dragBoxRef.current = {
      mode: res.hit.mode,
      zone: res.hit.zone,
      side: activeSide,
      startNx: res.nx,
      startNy: res.ny,
      origRect: { ...orig },
    };
    setPreviewCursor(res.hit.mode === 'resize' ? 'nwse-resize' : 'grabbing');
    try {
      c.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic events
    }
  };

  const handlePreviewPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (pickingBodyColor) {
      setPreviewCursor('crosshair');
      return;
    }

    const drag = dragBoxRef.current;
    const res = hitTestPreview(e.clientX, e.clientY);
    if (!res) return;

    if (!drag) {
      if (res.hit?.mode === 'resize') setPreviewCursor('nwse-resize');
      else if (res.hit?.mode === 'move') setPreviewCursor('grab');
      else setPreviewCursor('default');
      return;
    }

    const dx = res.nx - drag.startNx;
    const dy = res.ny - drag.startNy;
    const orig = drag.origRect;

    const updatedRect: NormRect =
      drag.mode === 'move'
        ? {
            x: Math.max(0, Math.min(1 - orig.w, orig.x + dx)),
            y: Math.max(0, Math.min(1 - orig.h, orig.y + dy)),
            w: orig.w,
            h: orig.h,
          }
        : {
            x: orig.x,
            y: orig.y,
            w: Math.max(0.05, Math.min(1 - orig.x, orig.w + dx)),
            h: Math.max(0.04, Math.min(1 - orig.y, orig.h + dy)),
          };

    const applyUpdate = (prev: AnatomicalRegions): AnatomicalRegions => ({
      ...prev,
      [drag.zone]: updatedRect,
    });

    if (drag.side === 'back') {
      setBackRegions(applyUpdate);
    } else if (drag.side === 'right') {
      if (drag.zone === 'torso') setRightSideTorsoRect(updatedRect);
      else setRightSideLimbRect(updatedRect);
    } else if (drag.side === 'left') {
      if (drag.zone === 'torso') setLeftSideTorsoRect(updatedRect);
      else setLeftSideLimbRect(updatedRect);
    } else {
      setRegions(applyUpdate);
    }
  };

  const handlePreviewPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragBoxRef.current) return;
    dragBoxRef.current = null;
    setPreviewCursor('grab');
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleRunPrompt = async (customPrompt?: string) => {
    const text = (customPrompt ?? prompt).trim();
    if (!text) return;
    setLoadingAI(true);
    setAiError(null);
    try {
      const imgs: string[] = [];
      if (sendCanvasVision && config.provider !== 'local') {
        imgs.push(activeCompositeCanvas.toDataURL('image/png'));
      }
      if (frontDataUrl && config.provider !== 'local') {
        imgs.push(frontDataUrl);
      }
      if (backDataUrl && config.provider !== 'local') {
        imgs.push(backDataUrl);
      }
      const res = await askClothingAI(
        config,
        text,
        garment,
        primaryColor,
        secondaryColor,
        imgs
      );
      if (res.plan.bodyColor) {
        setAnatomyOpts((prev) => ({ ...prev, bodyColor: res.plan.bodyColor! }));
      }
      setLastResult(res);
    } catch (err: any) {
      setAiError(err?.message || 'Error al consultar la IA');
    } finally {
      setLoadingAI(false);
    }
  };

  const handleVisionCalibrate = async () => {
    if (!frontImg || !frontDataUrl) return;
    if (config.provider === 'local' || !activeProviderMeta.supportsVision) {
      const detFront = autoDetectCharacterRegions(frontImg, poseMode, garment, bgTolerance, false);
      setRegions(detFront.regions);
      if (backImg) {
        const detBack = autoDetectCharacterRegions(backImg, poseMode, garment, bgTolerance, true);
        setBackRegions(detBack.regions);
      } else {
        setBackRegions(mirrorRegionsForBackView(detFront.regions));
      }
      const sampled = sampleCharacterBodyColor(frontImg, detFront.regions.torso);
      setAnatomyOpts((prev) => ({ ...prev, bodyColor: sampled }));
      if (syncSkinToAvatar) onSyncSkinColor(sampled);

      const bp = analyzeOutfitBlueprint(
        frontImg,
        detFront.regions,
        poseMode,
        sampled,
        scanned3DInfo?.meshNames || []
      );
      setOutfitBlueprint(bp);
      onNotify(`Ropa identificada: ${bp.summary}`);
      return;
    }

    setCalibratingVision(true);
    setAiError(null);
    try {
      const imgs = backDataUrl ? [frontDataUrl, backDataUrl] : [frontDataUrl];
      const meshHint = scanned3DInfo?.meshNames?.length
        ? ` Mallas 3D detectadas: ${scanned3DInfo.meshNames.slice(0, 20).join(', ')}.`
        : '';
      const res = await askClothingAI(
        config,
        `Inspecciona cuidadosamente ${
          backDataUrl
            ? 'AMBAS vistas (1ª imagen = Frente, 2ª imagen = Espalda)'
            : 'esta vista frontal'
        } del modelo 3D (pose ${poseMode}).${meshHint} Identifica qué tipo de ropa usa y cómo es: devuelve en JSON "bodyColor", "outfitBlueprint" completo (upperStyle, neckline, sleeveStyle, bottomStyle, primaryFabric, secondaryFabric, trimColor, accentColor, shoeColor, cropHeight, gloveStartY, stockingStartY y accessories), "anatomyCalibration" (Frente)${
          backDataUrl ? ' y "backAnatomyCalibration" (Espalda)' : ''
        }.`,
        garment,
        primaryColor,
        secondaryColor,
        imgs
      );
      if (res.plan.anatomyCalibration) {
        const nextFront: AnatomicalRegions = {
          torso: res.plan.anatomyCalibration.torso ?? regions.torso,
          rightLimb: res.plan.anatomyCalibration.rightLimb ?? regions.rightLimb,
          leftLimb: res.plan.anatomyCalibration.leftLimb ?? regions.leftLimb,
        };
        setRegions(nextFront);
        if (res.plan.backAnatomyCalibration) {
          setBackRegions({
            torso: res.plan.backAnatomyCalibration.torso ?? backRegions.torso,
            rightLimb: res.plan.backAnatomyCalibration.rightLimb ?? backRegions.rightLimb,
            leftLimb: res.plan.backAnatomyCalibration.leftLimb ?? backRegions.leftLimb,
          });
        } else if (!backImg) {
          setBackRegions(mirrorRegionsForBackView(nextFront));
        }
      } else if (res.plan.backAnatomyCalibration) {
        setBackRegions((prev) => ({
          torso: res.plan.backAnatomyCalibration?.torso ?? prev.torso,
          rightLimb: res.plan.backAnatomyCalibration?.rightLimb ?? prev.rightLimb,
          leftLimb: res.plan.backAnatomyCalibration?.leftLimb ?? prev.leftLimb,
        }));
      }
      if (res.plan.bodyColor) {
        setAnatomyOpts((prev) => ({ ...prev, bodyColor: res.plan.bodyColor! }));
        if (syncSkinToAvatar) onSyncSkinColor(res.plan.bodyColor);
      }
      if (res.plan.outfitBlueprint) {
        const aiBp = res.plan.outfitBlueprint;
        setOutfitBlueprint((prev) => {
          const base =
            prev ||
            analyzeOutfitBlueprint(
              frontImg,
              regions,
              poseMode,
              res.plan.bodyColor || anatomyOpts.bodyColor,
              scanned3DInfo?.meshNames || []
            );
          const merged: DetectedOutfitBlueprint = {
            ...base,
            upperStyle: (aiBp.upperStyle as UpperGarmentStyle) || base.upperStyle,
            neckline: (aiBp.neckline as NecklineStyle) || base.neckline,
            sleeveStyle: (aiBp.sleeveStyle as SleeveStyle) || base.sleeveStyle,
            bottomStyle: (aiBp.bottomStyle as BottomGarmentStyle) || base.bottomStyle,
            primaryFabric: aiBp.primaryFabric || res.plan.primaryColor || base.primaryFabric,
            secondaryFabric: aiBp.secondaryFabric || res.plan.secondaryColor || base.secondaryFabric,
            trimColor: aiBp.trimColor || base.trimColor,
            accentColor: aiBp.accentColor || base.accentColor,
            shoeColor: aiBp.shoeColor || base.shoeColor,
            bodyColor: res.plan.bodyColor || base.bodyColor,
            cropHeight:
              typeof aiBp.cropHeight === 'number' ? aiBp.cropHeight : base.cropHeight,
            gloveStartY:
              typeof aiBp.gloveStartY === 'number' ? aiBp.gloveStartY : base.gloveStartY,
            stockingStartY:
              typeof aiBp.stockingStartY === 'number'
                ? aiBp.stockingStartY
                : base.stockingStartY,
            accessories: {
              ...base.accessories,
              ...(aiBp.accessories || {}),
            },
            summary: '',
          };
          merged.summary = buildBlueprintSummary(merged);
          return merged;
        });
      }
      setLastResult(res);
      onNotify(`${res.providerUsed} identificó el tipo de ropa y las zonas óptimas`);
    } catch (err: any) {
      setAiError(err?.message || 'Error al analizar el modelo con la IA');
    } finally {
      setCalibratingVision(false);
    }
  };

  const handleAdaptCurrentGarment = () => {
    if (!frontImg) return;
    const adapted = adaptDualView3DToRobloxUV(
      frontImg,
      backImg,
      garment,
      poseMode,
      regions,
      {
        removeBg,
        bgTolerance,
        autoWrapSides,
        mirrorLimbsFromRight: mirrorLimbs,
        cleanCollar,
        respectBodyColor: true,
        bodyColor: anatomyOpts.bodyColor,
        backRegions: backImg ? backRegions : null,
        blockyR6Fit,
        skinCutout,
        skinTolerance,
        polish2D,
        clothesOnlyFront: clothesFrontImg,
        clothesOnlyBack: clothesBackImg,
        rightSideImg: rightImg,
        leftSideImg: leftImg,
        clothesOnlyRight: clothesRightImg,
        clothesOnlyLeft: clothesLeftImg,
        rightSideTorsoRect: rightImg ? rightSideTorsoRect : null,
        leftSideTorsoRect: leftImg ? leftSideTorsoRect : null,
        rightSideLimbRect: rightImg ? rightSideLimbRect : null,
        leftSideLimbRect: leftImg ? leftSideLimbRect : null,
        useRealSideViews,
      }
    );
    const bodyCanvas = buildBodyLayerFor(
      garment,
      regions,
      backImg ? backRegions : null,
      rightImg ? rightSideTorsoRect : null,
      leftImg ? leftSideTorsoRect : null,
      rightImg ? rightSideLimbRect : null,
      leftImg ? leftSideLimbRect : null
    );
    onApplyAdaptedGarment(
      garment,
      adapted.canvas,
      `R6 2D · ${frontName.replace(/\.[^.]+$/, '') || 'Modelo'}`,
      {
        addShading: addAutoShading,
        anatomyOpts: anatomyOpts.enabled ? anatomyOpts : undefined,
        dominantColor: adapted.dominantColor,
        accentColor: adapted.accentColor,
        syncSkinColor: syncSkinToAvatar ? anatomyOpts.bodyColor : undefined,
        bodyCanvas,
        bodyLayerMode: bodyTextureMode !== 'off' ? bodyTextureMode : undefined,
      }
    );
  };

  const handleAdaptFullOutfit = () => {
    if (!frontImg) return;
    const shirtRegions =
      garment === 'shirt'
        ? regions
        : autoDetectCharacterRegions(frontImg, poseMode, 'shirt', bgTolerance, false).regions;
    const pantsRegions =
      garment === 'pants'
        ? regions
        : autoDetectCharacterRegions(frontImg, poseMode, 'pants', bgTolerance, false).regions;

    const shirtBackRegions = backImg
      ? garment === 'shirt'
        ? backRegions
        : autoDetectCharacterRegions(backImg, poseMode, 'shirt', bgTolerance, true).regions
      : null;
    const pantsBackRegions = backImg
      ? garment === 'pants'
        ? backRegions
        : autoDetectCharacterRegions(backImg, poseMode, 'pants', bgTolerance, true).regions
      : null;

    const shirtRightSideTorso = rightImg
      ? garment === 'shirt'
        ? rightSideTorsoRect
        : autoDetectSideRegion(rightImg, shirtRegions.torso, bgTolerance)
      : null;
    const shirtLeftSideTorso = leftImg
      ? garment === 'shirt'
        ? leftSideTorsoRect
        : autoDetectSideRegion(leftImg, shirtRegions.torso, bgTolerance)
      : null;

    const pantsRightSideTorso = rightImg
      ? garment === 'pants'
        ? rightSideTorsoRect
        : autoDetectSideRegion(rightImg, pantsRegions.torso, bgTolerance)
      : null;
    const pantsLeftSideTorso = leftImg
      ? garment === 'pants'
        ? leftSideTorsoRect
        : autoDetectSideRegion(leftImg, pantsRegions.torso, bgTolerance)
      : null;
    const pantsRightSideLimb = rightImg
      ? garment === 'pants'
        ? rightSideLimbRect
        : autoDetectSideRegion(rightImg, pantsRegions.rightLimb, bgTolerance)
      : null;
    const pantsLeftSideLimb = leftImg
      ? garment === 'pants'
        ? leftSideLimbRect
        : autoDetectSideRegion(leftImg, pantsRegions.leftLimb, bgTolerance)
      : null;

    const shirtAdapted = adaptDualView3DToRobloxUV(
      frontImg,
      backImg,
      'shirt',
      poseMode,
      shirtRegions,
      {
        removeBg,
        bgTolerance,
        autoWrapSides,
        mirrorLimbsFromRight: mirrorLimbs,
        cleanCollar,
        respectBodyColor: true,
        bodyColor: anatomyOpts.bodyColor,
        backRegions: shirtBackRegions,
        blockyR6Fit,
        skinCutout,
        skinTolerance,
        polish2D,
        clothesOnlyFront: clothesFrontImg,
        clothesOnlyBack: clothesBackImg,
        rightSideImg: rightImg,
        leftSideImg: leftImg,
        clothesOnlyRight: clothesRightImg,
        clothesOnlyLeft: clothesLeftImg,
        rightSideTorsoRect: shirtRightSideTorso,
        leftSideTorsoRect: shirtLeftSideTorso,
        useRealSideViews,
      }
    );

    const pantsAdapted = adaptDualView3DToRobloxUV(
      frontImg,
      backImg,
      'pants',
      poseMode,
      pantsRegions,
      {
        removeBg,
        bgTolerance,
        autoWrapSides,
        mirrorLimbsFromRight: mirrorLimbs,
        cleanCollar: false,
        respectBodyColor: true,
        bodyColor: anatomyOpts.bodyColor,
        backRegions: pantsBackRegions,
        blockyR6Fit,
        skinCutout,
        skinTolerance,
        polish2D,
        clothesOnlyFront: clothesFrontImg,
        clothesOnlyBack: clothesBackImg,
        rightSideImg: rightImg,
        leftSideImg: leftImg,
        clothesOnlyRight: clothesRightImg,
        clothesOnlyLeft: clothesLeftImg,
        rightSideTorsoRect: pantsRightSideTorso,
        leftSideTorsoRect: pantsLeftSideTorso,
        rightSideLimbRect: pantsRightSideLimb,
        leftSideLimbRect: pantsLeftSideLimb,
        useRealSideViews,
      }
    );

    const shirtBodyCanvas = buildBodyLayerFor(
      'shirt',
      shirtRegions,
      shirtBackRegions,
      shirtRightSideTorso,
      shirtLeftSideTorso,
      null,
      null
    );
    const pantsBodyCanvas = buildBodyLayerFor(
      'pants',
      pantsRegions,
      pantsBackRegions,
      pantsRightSideTorso,
      pantsLeftSideTorso,
      pantsRightSideLimb,
      pantsLeftSideLimb
    );

    onApplyFullOutfitAdaptation({
      shirtCanvas: shirtAdapted.canvas,
      pantsCanvas: pantsAdapted.canvas,
      shirtBodyCanvas,
      pantsBodyCanvas,
      bodyLayerMode: bodyTextureMode !== 'off' ? bodyTextureMode : undefined,
      label: `R6 2D · ${frontName.replace(/\.[^.]+$/, '') || 'Modelo'}`,
      addShading: addAutoShading,
      anatomyOpts: anatomyOpts.enabled ? anatomyOpts : undefined,
      dominantColor: shirtAdapted.dominantColor,
      accentColor: shirtAdapted.accentColor,
      syncSkinColor: syncSkinToAvatar ? anatomyOpts.bodyColor : undefined,
    });
  };

  const applyOrthographicR6Url = (imgUrl: string, label: string) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const projected = projectOrthographicR6SheetToUV(img, {
        bodyColor: anatomyOpts.bodyColor,
        skinCutout,
        polish2D,
      });
      onApplyFullOutfitAdaptation({
        shirtCanvas: projected.shirtCanvas,
        pantsCanvas: projected.pantsCanvas,
        label,
        addShading: addAutoShading,
        anatomyOpts: anatomyOpts.enabled ? anatomyOpts : undefined,
        dominantColor: projected.dominantColor,
        accentColor: projected.accentColor,
        syncSkinColor: syncSkinToAvatar ? anatomyOpts.bodyColor : undefined,
      });
      onNotify(`${label}: Redibujo R6 2D convertido a Camisa y Pantalón 585×559`);
    };
    img.onerror = () => {
      onApplyGeneratedTextureUrl(imgUrl, label);
    };
    img.src = imgUrl;
  };

  const handleGenerateImageDirectlyWithAI = async () => {
    if (!frontDataUrl) return;
    setGeneratingImgAI(true);
    setAiError(null);
    try {
      const imgUrl = await generateRobloxTextureImageWithAI(
        config,
        garment,
        extraImgPrompt,
        anatomyOpts.bodyColor,
        frontDataUrl,
        backDataUrl
      );
      setAiR6PreviewUrl(imgUrl);
      applyOrthographicR6Url(imgUrl, `Redibujo R6 IA (${activeProviderMeta.shortLabel})`);
    } catch (err: any) {
      setAiError(err?.message || 'Error al redibujar el traje en R6 con IA');
    } finally {
      setGeneratingImgAI(false);
    }
  };

  const updateSelectedZone = (patch: Partial<NormRect>) => {
    setActiveRegions((prev) => {
      const cur = prev[selectedZone];
      const next: NormRect = {
        x: Math.max(0, Math.min(0.95, patch.x ?? cur.x)),
        y: Math.max(0, Math.min(0.95, patch.y ?? cur.y)),
        w: Math.max(0.05, Math.min(1, patch.w ?? cur.w)),
        h: Math.max(0.04, Math.min(1, patch.h ?? cur.h)),
      };
      next.x = Math.min(next.x, 1 - next.w);
      next.y = Math.min(next.y, 1 - next.h);
      return {
        ...prev,
        [selectedZone]: next,
      };
    });
  };

  const activeZoneRect = activeRegions[selectedZone];
  const mergedModelPresets = Array.from(
    new Set([
      ...(activeProviderMeta.modelPresets || []),
      ...(config.provider === 'gemini' ? liveGeminiModels : []),
    ])
  );

  const quickPrompts =
    garment === 'shirt' ? QUICK_PROMPTS_SHIRT : QUICK_PROMPTS_PANTS;

  return (
    <div className="ai-panel-wrap">
      <input
        ref={model3DInputRef}
        type="file"
        accept=".glb,.gltf,.obj,.fbx"
        style={{ display: 'none' }}
        onChange={handleUpload3DModel}
      />
      <input
        ref={modelTexInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        multiple
        style={{ display: 'none' }}
        onChange={handleAdd3DTextureLayers}
      />
      <input
        ref={frontInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        style={{ display: 'none' }}
        onChange={(e) => handleUploadView('front', e)}
      />
      <input
        ref={backInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        style={{ display: 'none' }}
        onChange={(e) => handleUploadView('back', e)}
      />
      <input
        ref={rightSideInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        style={{ display: 'none' }}
        onChange={(e) => handleUploadView('right', e)}
      />
      <input
        ref={leftSideInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        style={{ display: 'none' }}
        onChange={(e) => handleUploadView('left', e)}
      />

      {/* ================= ALWAYS-VISIBLE AI PROVIDER PICKER BAR ================= */}
      <div className="ai-provider-card">
        <div className="section-title" style={{ marginBottom: 4 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <Bot size={12} className="accent-icon" />
            Elegir IA
          </span>
          <button
            className="icon-btn-sm"
            style={{ width: 22, height: 22 }}
            title="Configurar API Key y Modelo"
            onClick={() => setShowProviderSettings((v) => !v)}
          >
            {showProviderSettings ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
          </button>
        </div>

        <select
          className="select-input"
          value={config.provider}
          onChange={(e) => handleSelectProvider(e.target.value as AIProviderId)}
          aria-label="Seleccionar proveedor de IA"
        >
          {AI_PROVIDERS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>

        <div className="ai-provider-badges">
          <span className="ai-chip">
            {config.provider === 'local'
              ? 'Offline Gratis'
              : config.apiKey || !activeProviderMeta.needsKey
              ? 'Lista'
              : 'Falta API Key'}
          </span>
          {activeProviderMeta.supportsVision && (
            <span className="ai-chip">Visión 3D</span>
          )}
          {activeProviderMeta.supportsImageGen && (
            <span className="ai-chip">Imagen IA</span>
          )}
        </div>

        {/* Inline expandable API Key / Model drawer */}
        {showProviderSettings && (
          <div className="ai-inline-settings">
            <p className="action-card-sub">{activeProviderMeta.hint}</p>
            {config.provider !== 'local' && (
              <>
                <div className="slider-label">
                  <span>Modelo Texto / Visión</span>
                  {config.provider === 'gemini' && (
                    <button
                      type="button"
                      className="btn-link-mini"
                      disabled={loadingModels}
                      onClick={handleDetectGeminiModels}
                      title="Consultar en vivo qué modelos Gemini están activos en tu API Key"
                    >
                      {loadingModels ? (
                        <Loader2 size={10} className="spin" />
                      ) : (
                        <RefreshCw size={10} />
                      )}
                      <span>Detectar modelos</span>
                    </button>
                  )}
                </div>

                {mergedModelPresets.length > 0 && (
                  <select
                    className="select-input mono-input"
                    style={{ fontSize: 11 }}
                    value={
                      mergedModelPresets.includes(config.model) ? config.model : '__custom__'
                    }
                    onChange={(e) => {
                      if (e.target.value !== '__custom__') {
                        setConfig((prev) => ({ ...prev, model: e.target.value }));
                      }
                    }}
                  >
                    {mergedModelPresets.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                    <option value="__custom__">Personalizado (escribir abajo)...</option>
                  </select>
                )}

                <input
                  type="text"
                  className="text-input mono-input"
                  value={config.model}
                  placeholder={activeProviderMeta.defaultModel}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, model: e.target.value }))
                  }
                />

                {activeProviderMeta.supportsImageGen && (
                  <>
                    <label className="slider-label">
                      <span>Modelo Generador de Imagen</span>
                    </label>
                    {activeProviderMeta.imageModelPresets && (
                      <select
                        className="select-input mono-input"
                        style={{ fontSize: 11 }}
                        value={
                          activeProviderMeta.imageModelPresets.includes(config.imageModel)
                            ? config.imageModel
                            : '__custom__'
                        }
                        onChange={(e) => {
                          if (e.target.value !== '__custom__') {
                            setConfig((prev) => ({ ...prev, imageModel: e.target.value }));
                          }
                        }}
                      >
                        {activeProviderMeta.imageModelPresets.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                        <option value="__custom__">Personalizado (escribir abajo)...</option>
                      </select>
                    )}
                    <input
                      type="text"
                      className="text-input mono-input"
                      value={config.imageModel}
                      placeholder={
                        activeProviderMeta.defaultImageModel ||
                        'gemini-nano-banana-3 / gpt-image-1'
                      }
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          imageModel: e.target.value,
                        }))
                      }
                    />
                  </>
                )}

                {(config.provider === 'ollama' ||
                  config.provider === 'custom' ||
                  config.provider === 'openrouter' ||
                  config.provider === 'deepseek' ||
                  config.provider === 'groq') && (
                  <>
                    <label className="slider-label">
                      <span>URL Base API</span>
                    </label>
                    <input
                      type="text"
                      className="text-input mono-input"
                      value={config.baseUrl}
                      onChange={(e) =>
                        setConfig((prev) => ({ ...prev, baseUrl: e.target.value }))
                      }
                    />
                  </>
                )}

                {activeProviderMeta.needsKey && (
                  <>
                    <label className="slider-label">
                      <span>API Key (guardada solo en tu PC)</span>
                    </label>
                    <input
                      type="password"
                      className="text-input mono-input"
                      value={config.apiKey}
                      placeholder="Pega tu clave API aquí..."
                      onChange={(e) =>
                        setConfig((prev) => ({ ...prev, apiKey: e.target.value }))
                      }
                    />
                  </>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Mode Switcher: 3D->2D Adapter | Text Assistant | Stylized Body Features */}
      <div className="segmented-sm">
        <button
          className={subTab === 'adapt' ? 'active' : ''}
          onClick={() => setSubTab('adapt')}
        >
          <Scan size={11} /> 3D → 2D
        </button>
        <button
          className={subTab === 'chat' ? 'active' : ''}
          onClick={() => setSubTab('chat')}
        >
          <Bot size={11} /> Asistente
        </button>
        <button
          className={subTab === 'anatomy' ? 'active' : ''}
          onClick={() => setSubTab('anatomy')}
        >
          <UserCheck size={11} /> Cuerpo
        </button>
      </div>

      {aiError && <div className="ai-error-box">{aiError}</div>}

      {/* ================= TAB 1: 3D MODEL SCANNER + OUTFIT RECOGNIZER -> CLEAN ROBLOX R6 2D ================= */}
      {subTab === 'adapt' && (
        <div className="section-block">
          <div className="section-title">
            <span>Modelo 3D → Ropa R6 2D (585×559)</span>
          </div>
          <p className="action-card-sub">
            Sube un archivo de modelo 3D (<strong>.GLB, .GLTF, .OBJ, .FBX</strong>) o capturas de Frente/Espalda. BloxAtelier identifica la ropa y la recrea limpia para R6 sin texturas rotas.
          </p>

          {/* Real 3D Model File Upload Button (.glb/.gltf/.obj/.fbx) */}
          <button
            className={`btn ${scanned3DInfo ? 'btn-amber' : 'btn-primary'}`}
            disabled={scanning3D}
            onClick={() => model3DInputRef.current?.click()}
            title="Carga directamente un modelo 3D real para escanear frente, espalda, mallas y detectar su ropa automáticamente"
          >
            {scanning3D ? <Loader2 size={14} className="spin" /> : <Box size={14} />}
            <span>
              {scanning3D
                ? 'Escaneando modelo 3D...'
                : scanned3DInfo
                ? `3D: ${scanned3DInfo.fileName.slice(0, 18)} (${scanned3DInfo.meshCount} mallas)`
                : 'Subir Modelo 3D (.GLB / .OBJ / .FBX)'}
            </span>
          </button>

          {/* ================= BLENDER-STYLE MATERIAL PROPERTIES & TEXTURE LAYERS ================= */}
          {scanned3DInfo ? (
            <div className="model3d-tex-card">
              <div className="section-title" style={{ marginBottom: 2 }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <Layers size={12} className="accent-icon" />
                  Materiales 3D (Estilo Blender)
                </span>
                <span className="ai-chip">
                  {applying3DTextures
                    ? 'Renderizando...'
                    : `${scanned3DInfo.materialSlots.length} mat. · ${modelTextureLayers.length} tex`}
                </span>
              </div>

              {/* Blender Viewport Shading Switcher (Z -> Material Preview / Unlit / Solid) */}
              <div className="segmented-sm" title="Modo de sombreado 3D (igual al menú Z de Blender)">
                {(
                  [
                    ['material_preview', 'Material Preview'],
                    ['unlit', 'Color Puro'],
                    ['solid', 'Sólido'],
                  ] as Array<[Model3DShadingMode, string]>
                ).map(([mId, mLbl]) => (
                  <button
                    key={mId}
                    type="button"
                    className={shadingMode3D === mId ? 'active' : ''}
                    disabled={applying3DTextures}
                    onClick={() => handleChange3DShadingMode(mId)}
                  >
                    {mLbl}
                  </button>
                ))}
              </div>

              <p className="action-card-sub" style={{ margin: 0 }}>
                Selecciona cada material en orden (<strong>Cuerpo</strong> y <strong>Ropa</strong>), asígnale su textura o color base, y usa <strong>Color Puro</strong> para proyectar sin sombras 3D.
              </p>

              {/* Ordered Blender Material Slots List (1. Body, 2. Clothing, 3. Ignore) */}
              <div className="blender-slot-list">
                {scanned3DInfo.materialSlots.map((slot, idx) => {
                  const isActive =
                    (selectedMaterialSlotId || scanned3DInfo.materialSlots[0]?.id) ===
                    slot.id;
                  const slotTexCount = modelTextureLayers.filter(
                    (l) => l.targetMaterialId === slot.id || l.targetMaterialId === 'all'
                  ).length;
                  const roleLabel =
                    slot.role === 'body'
                      ? 'Cuerpo'
                      : slot.role === 'clothing'
                      ? 'Ropa'
                      : 'Oculto';
                  return (
                    <div
                      key={slot.id}
                      className={`blender-slot-row ${isActive ? 'active' : ''} ${
                        !slot.visible ? 'is-hidden' : ''
                      }`}
                      onClick={() => setSelectedMaterialSlotId(slot.id)}
                    >
                      <span className="blender-slot-idx">{idx + 1}</span>
                      <span
                        className="blender-slot-dot"
                        style={{
                          backgroundColor:
                            slot.tintHex && slot.tintHex !== '#ffffff'
                              ? slot.tintHex
                              : slot.baseColorHex,
                        }}
                      />
                      <span className="blender-slot-name" title={slot.name}>
                        {slot.name}
                      </span>
                      <span className={`blender-role-pill role-${slot.role}`}>
                        {roleLabel}
                      </span>
                      <span className="blender-tex-count">
                        {slotTexCount > 0 ? `${slotTexCount}t` : slot.hasEmbeddedTexture ? 'GLB' : '0t'}
                      </span>
                      <button
                        type="button"
                        className="icon-btn-xs"
                        title={slot.visible ? 'Ocultar material' : 'Mostrar material'}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleUpdateMaterialSlot(slot.id, { visible: !slot.visible });
                        }}
                      >
                        {slot.visible ? <Eye size={10} /> : <EyeOff size={10} />}
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Selected Material Shader Controls (Principled BSDF style) */}
              {(() => {
                const activeSlot =
                  scanned3DInfo.materialSlots.find(
                    (s) => s.id === selectedMaterialSlotId
                  ) || scanned3DInfo.materialSlots[0];
                if (!activeSlot) return null;

                const slotLayers = modelTextureLayers.filter(
                  (l) =>
                    l.targetMaterialId === activeSlot.id || l.targetMaterialId === 'all'
                );

                return (
                  <div className="blender-shader-box">
                    <div className="blender-shader-head">
                      <span className="blender-shader-title">
                        Shader: <strong>{activeSlot.name}</strong>
                      </span>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        <label
                          className="tex3d-flipy"
                          title="Doble cara (desactívalo si el modelo tiene contornos Solidify/anime para respetar Backface Culling)"
                        >
                          <input
                            type="checkbox"
                            checked={Boolean(activeSlot.doubleSided)}
                            onChange={(e) =>
                              handleUpdateMaterialSlot(activeSlot.id, {
                                doubleSided: e.target.checked,
                              })
                            }
                          />
                          <span>2 Caras</span>
                        </label>
                        <label
                          className="blender-tint-pick"
                          title="Color Base (Principled BSDF Tint)"
                        >
                          <input
                            type="color"
                            value={activeSlot.tintHex || '#ffffff'}
                            onChange={(e) =>
                              handleUpdateMaterialSlot(activeSlot.id, {
                                tintHex: e.target.value,
                              })
                            }
                          />
                          <span
                            className="blender-slot-dot"
                            style={{ backgroundColor: activeSlot.tintHex || '#ffffff' }}
                          />
                          <span>Color Base</span>
                        </label>
                      </div>
                    </div>

                    {/* Material Role Selector: Cuerpo | Ropa | Ignorar */}
                    <div className="segmented-sm">
                      {(
                        [
                          ['body', 'Cuerpo / Piel'],
                          ['clothing', 'Ropa'],
                          ['ignore', 'Ignorar'],
                        ] as Array<[MaterialRole, string]>
                      ).map(([rId, rLbl]) => (
                        <button
                          key={rId}
                          type="button"
                          className={activeSlot.role === rId ? 'active' : ''}
                          onClick={() =>
                            handleUpdateMaterialSlot(activeSlot.id, { role: rId })
                          }
                        >
                          {rLbl}
                        </button>
                      ))}
                    </div>

                    <button
                      className="btn btn-amber"
                      style={{ padding: '6px 8px', fontSize: 11 }}
                      disabled={applying3DTextures}
                      onClick={() => modelTexInputRef.current?.click()}
                      title={`Subir textura PNG/JPG para el material "${activeSlot.name}"`}
                    >
                      {applying3DTextures ? (
                        <Loader2 size={12} className="spin" />
                      ) : (
                        <Plus size={13} />
                      )}
                      <span>
                        Textura para "{activeSlot.name.slice(0, 14)}"
                      </span>
                    </button>

                    {/* Texture Layer Stack for Selected Material */}
                    {slotLayers.length > 0 && (
                      <div className="tex3d-layer-list">
                        {[...slotLayers].reverse().map((layer) => {
                          const realIdx = modelTextureLayers.findIndex(
                            (x) => x.id === layer.id
                          );
                          const isTop = realIdx === modelTextureLayers.length - 1;
                          const isBottom = realIdx === 0;
                          return (
                            <div
                              key={layer.id}
                              className={`tex3d-layer-item ${
                                !layer.visible ? 'is-hidden' : ''
                              }`}
                            >
                              <div className="tex3d-layer-top">
                                <img
                                  src={layer.dataUrl}
                                  alt={layer.name}
                                  className="tex3d-thumb"
                                />
                                <div className="tex3d-name" title={layer.name}>
                                  {layer.name}
                                </div>
                                <div className="tex3d-actions">
                                  <button
                                    type="button"
                                    className="icon-btn-xs"
                                    title={layer.visible ? 'Ocultar capa' : 'Mostrar capa'}
                                    onClick={() =>
                                      handleUpdate3DTextureLayer(layer.id, {
                                        visible: !layer.visible,
                                      })
                                    }
                                  >
                                    {layer.visible ? <Eye size={11} /> : <EyeOff size={11} />}
                                  </button>
                                  <button
                                    type="button"
                                    className="icon-btn-xs"
                                    disabled={isTop}
                                    title="Subir capa"
                                    onClick={() => handleMove3DTextureLayer(layer.id, 'up')}
                                  >
                                    <ArrowUp size={11} />
                                  </button>
                                  <button
                                    type="button"
                                    className="icon-btn-xs"
                                    disabled={isBottom}
                                    title="Bajar capa"
                                    onClick={() => handleMove3DTextureLayer(layer.id, 'down')}
                                  >
                                    <ArrowDown size={11} />
                                  </button>
                                  <button
                                    type="button"
                                    className="icon-btn-xs danger"
                                    title="Quitar capa"
                                    onClick={() => handleDelete3DTextureLayer(layer.id)}
                                  >
                                    <Trash2 size={11} />
                                  </button>
                                </div>
                              </div>

                              {/* Channel (Albedo/Normal/Roughness/Alpha) + Blend Mode */}
                              <div className="tex3d-row-2">
                                <select
                                  className="select-input tex3d-select"
                                  value={layer.channel}
                                  title="Canal de mapa de textura (Principled BSDF)"
                                  onChange={(e) =>
                                    handleUpdate3DTextureLayer(layer.id, {
                                      channel: e.target.value as TextureMapChannel,
                                    })
                                  }
                                >
                                  <option value="albedo">Color Base</option>
                                  <option value="normal">Normal / Relieve</option>
                                  <option value="roughness">Rugosidad</option>
                                  <option value="alpha">Alfa / Recorte</option>
                                </select>

                                <select
                                  className="select-input tex3d-select"
                                  value={layer.blendMode}
                                  disabled={layer.channel !== 'albedo'}
                                  title="Modo de mezcla (Mix Color)"
                                  onChange={(e) =>
                                    handleUpdate3DTextureLayer(layer.id, {
                                      blendMode: e.target.value as TextureLayerBlend,
                                    })
                                  }
                                >
                                  <option value="source-over">Normal</option>
                                  <option value="multiply">Multiplicar</option>
                                  <option value="overlay">Superponer</option>
                                  <option value="screen">Trama</option>
                                </select>
                              </div>

                              {/* Opacity + Flip-Y + Flip-X + UV0/UV1 */}
                              <div className="tex3d-bottom-row">
                                <div className="tex3d-opacity-wrap">
                                  <span>{Math.round(layer.opacity * 100)}%</span>
                                  <input
                                    type="range"
                                    min={0.05}
                                    max={1}
                                    step={0.05}
                                    value={layer.opacity}
                                    disabled={layer.channel !== 'albedo'}
                                    onChange={(e) =>
                                      handleUpdate3DTextureLayer(layer.id, {
                                        opacity: Number(e.target.value),
                                      })
                                    }
                                  />
                                </div>
                                <label
                                  className="tex3d-flipy"
                                  title="Voltea UV verticalmente (actívalo si el color del cuerpo/ropa sale al revés en GLB)"
                                >
                                  <input
                                    type="checkbox"
                                    checked={layer.flipY}
                                    onChange={(e) =>
                                      handleUpdate3DTextureLayer(layer.id, {
                                        flipY: e.target.checked,
                                      })
                                    }
                                  />
                                  <span>Flip Y</span>
                                </label>
                                <label
                                  className="tex3d-flipy"
                                  title="Voltea UV horizontalmente"
                                >
                                  <input
                                    type="checkbox"
                                    checked={Boolean(layer.flipX)}
                                    onChange={(e) =>
                                      handleUpdate3DTextureLayer(layer.id, {
                                        flipX: e.target.checked,
                                      })
                                    }
                                  />
                                  <span>X</span>
                                </label>
                                {activeSlot.hasUV1 && (
                                  <button
                                    type="button"
                                    className="bp-chip active"
                                    style={{ padding: '1px 4px', fontSize: 9 }}
                                    title="Alternar mapa UV0 / UV1 del modelo 3D"
                                    onClick={() =>
                                      handleUpdate3DTextureLayer(layer.id, {
                                        uvChannel: (layer.uvChannel ?? 0) === 0 ? 1 : 0,
                                      })
                                    }
                                  >
                                    UV{layer.uvChannel ?? 0}
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          ) : (
            <button
              className="btn btn-ghost"
              style={{ padding: '5px 8px', fontSize: 11, opacity: 0.72 }}
              onClick={() => {
                onNotify('Primero sube un archivo .GLB, .GLTF, .OBJ o .FBX para asignar materiales y texturas estilo Blender');
                model3DInputRef.current?.click();
              }}
              title="Sube primero un modelo 3D (.GLB/.OBJ/.FBX) para configurar sus materiales (Cuerpo/Ropa) y texturas estilo Blender"
            >
              <Layers size={12} />
              <span>+ Materiales y Texturas 3D (Estilo Blender)</span>
            </button>
          )}

          {/* 4-View Image Upload Buttons (Front + Back + Side Right + Side Left PNG/JPG) */}
          <div className="pill-grid-2">
            <button
              className={`btn ${frontImg && !scanned3DInfo ? 'btn-amber' : 'btn-ghost'}`}
              style={{ padding: '5px 7px', fontSize: 11 }}
              onClick={() => frontInputRef.current?.click()}
            >
              <ImagePlus size={12} />
              <span>{frontImg ? 'Frente ✓' : 'Imagen Frente'}</span>
            </button>
            <button
              className={`btn ${backImg && !scanned3DInfo ? 'btn-amber' : 'btn-ghost'}`}
              style={{ padding: '5px 7px', fontSize: 11 }}
              onClick={() => backInputRef.current?.click()}
            >
              <ImagePlus size={12} />
              <span>{backImg ? 'Espalda ✓' : 'Imagen Espalda'}</span>
            </button>
            <button
              className={`btn ${rightImg && !scanned3DInfo ? 'btn-amber' : 'btn-ghost'}`}
              style={{ padding: '5px 7px', fontSize: 11 }}
              onClick={() => rightSideInputRef.current?.click()}
              title="Subir vista lateral derecha del personaje (se proyectará en la cara DER y costado derecho)"
            >
              <ImagePlus size={12} />
              <span>{rightImg ? 'Lat. Der ✓' : 'Lateral Der'}</span>
            </button>
            <button
              className={`btn ${leftImg && !scanned3DInfo ? 'btn-amber' : 'btn-ghost'}`}
              style={{ padding: '5px 7px', fontSize: 11 }}
              onClick={() => leftSideInputRef.current?.click()}
              title="Subir vista lateral izquierda del personaje (se proyectará en la cara IZQ y costado izquierdo)"
            >
              <ImagePlus size={12} />
              <span>{leftImg ? 'Lat. Izq ✓' : 'Lateral Izq'}</span>
            </button>
          </div>

          {frontImg && (
            <>
              {/* Toggle Preview between Front, Back, Side Right, Side Left, and Pure Clothing-Only Pass */}
              {(backImg || rightImg || leftImg || clothesFrontImg) && (
                <div className="segmented-sm">
                  <button
                    className={previewSide === 'front' ? 'active' : ''}
                    onClick={() => setPreviewSide('front')}
                    title="Vista frontal (FRENTE)"
                  >
                    Frente
                  </button>
                  {backImg && (
                    <button
                      className={previewSide === 'back' ? 'active' : ''}
                      onClick={() => setPreviewSide('back')}
                      title="Vista trasera (ESPALDA)"
                    >
                      Espalda
                    </button>
                  )}
                  {rightImg && (
                    <button
                      className={previewSide === 'right' ? 'active' : ''}
                      onClick={() => setPreviewSide('right')}
                      title="Vista lateral derecha (se proyecta en DER)"
                    >
                      Der
                    </button>
                  )}
                  {leftImg && (
                    <button
                      className={previewSide === 'left' ? 'active' : ''}
                      onClick={() => setPreviewSide('left')}
                      title="Vista lateral izquierda (se proyecta en IZQ)"
                    >
                      Izq
                    </button>
                  )}
                  {clothesFrontImg && (
                    <button
                      className={previewSide === 'clothes' ? 'active' : ''}
                      onClick={() => setPreviewSide('clothes')}
                      title="Ver únicamente las mallas marcadas como Ropa (sin cuerpo/piel)"
                    >
                      Ropa
                    </button>
                  )}
                </div>
              )}

              {/* Interactive Annotated Preview Canvas (Right-Click / Left-Click Drag & Resize + Eyedropper) */}
              <div
                className={`ai-ref-preview-box ${pickingBodyColor ? 'picking-active' : ''}`}
              >
                <canvas
                  ref={previewCanvasRef}
                  width={244}
                  height={236}
                  className="ai-ref-canvas"
                  style={{ cursor: previewCursor, touchAction: 'none' }}
                  onContextMenu={(e) => e.preventDefault()}
                  onPointerDown={handlePreviewPointerDown}
                  onPointerMove={handlePreviewPointerMove}
                  onPointerUp={handlePreviewPointerUp}
                  onPointerCancel={handlePreviewPointerUp}
                  title={
                    pickingBodyColor
                      ? 'Haz clic izquierdo sobre el cuerpo para tomar su color'
                      : 'Clic derecho o izquierdo dentro de TORSO / B.DER / B.IZQ para mover · Arrastra la esquina cuadrada para cambiar tamaño'
                  }
                />
              </div>
              <div className="ai-drag-hint">
                Clic der. o izq. en las cajas para mover · Esquina ■ para tamaño
              </div>

              {/* Dual-View Automatic AI Clothing & Zone Identifier Button */}
              <button
                className="btn btn-amber"
                disabled={calibratingVision}
                onClick={handleVisionCalibrate}
                title="Analiza Frente y Espalda con la IA elegida (o escáner local) para identificar qué ropa usa el modelo y ajustar las zonas"
              >
                {calibratingVision ? (
                  <Loader2 size={13} className="spin" />
                ) : (
                  <Scan size={13} />
                )}
                <span>
                  {calibratingVision
                    ? 'Identificando ropa y zonas...'
                    : 'Identificar Ropa y Zonas (IA / Escáner)'}
                </span>
              </button>

              {/* ================= IDENTIFIED OUTFIT BLUEPRINT & CLEAN VECTOR R6 BUILDER ================= */}
              {outfitBlueprint && (
                <div className="outfit-blueprint-card">
                  <div className="section-title" style={{ marginBottom: 2 }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <Shirt size={12} className="accent-icon" />
                      Ropa Identificada (Vector R6 Limpio)
                    </span>
                  </div>
                  <p className="outfit-blueprint-summary">{outfitBlueprint.summary}</p>

                  {/* Quick Editable Clothing Type Selectors */}
                  <div className="blueprint-grid">
                    <label className="blueprint-field">
                      <span>Prenda superior</span>
                      <select
                        className="select-input"
                        style={{ fontSize: 11, padding: '4px 6px' }}
                        value={outfitBlueprint.upperStyle}
                        onChange={(e) =>
                          updateBlueprint({ upperStyle: e.target.value as UpperGarmentStyle })
                        }
                      >
                        {(Object.keys(UPPER_STYLE_LABELS) as UpperGarmentStyle[]).map((k) => (
                          <option key={k} value={k}>
                            {UPPER_STYLE_LABELS[k]}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="blueprint-field">
                      <span>Cuello / Escote</span>
                      <select
                        className="select-input"
                        style={{ fontSize: 11, padding: '4px 6px' }}
                        value={outfitBlueprint.neckline}
                        onChange={(e) =>
                          updateBlueprint({ neckline: e.target.value as NecklineStyle })
                        }
                      >
                        {(Object.keys(NECKLINE_LABELS) as NecklineStyle[]).map((k) => (
                          <option key={k} value={k}>
                            {NECKLINE_LABELS[k]}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="blueprint-field">
                      <span>Brazos / Mangas</span>
                      <select
                        className="select-input"
                        style={{ fontSize: 11, padding: '4px 6px' }}
                        value={outfitBlueprint.sleeveStyle}
                        onChange={(e) =>
                          updateBlueprint({ sleeveStyle: e.target.value as SleeveStyle })
                        }
                      >
                        {(Object.keys(SLEEVE_LABELS) as SleeveStyle[]).map((k) => (
                          <option key={k} value={k}>
                            {SLEEVE_LABELS[k]}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="blueprint-field">
                      <span>Prenda inferior</span>
                      <select
                        className="select-input"
                        style={{ fontSize: 11, padding: '4px 6px' }}
                        value={outfitBlueprint.bottomStyle}
                        onChange={(e) =>
                          updateBlueprint({ bottomStyle: e.target.value as BottomGarmentStyle })
                        }
                      >
                        {(Object.keys(BOTTOM_STYLE_LABELS) as BottomGarmentStyle[]).map((k) => (
                          <option key={k} value={k}>
                            {BOTTOM_STYLE_LABELS[k]}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  {/* Extracted Fabric / Trim / Accent / Shoe Colors */}
                  <div className="blueprint-colors-row">
                    {(
                      [
                        ['primaryFabric', 'Tela 1'],
                        ['secondaryFabric', 'Tela 2'],
                        ['trimColor', 'Borde'],
                        ['accentColor', 'Placa'],
                        ['shoeColor', 'Botas'],
                      ] as Array<
                        [
                          'primaryFabric' | 'secondaryFabric' | 'trimColor' | 'accentColor' | 'shoeColor',
                          string
                        ]
                      >
                    ).map(([key, lbl]) => (
                      <label key={key} className="blueprint-swatch" title={lbl}>
                        <input
                          type="color"
                          value={outfitBlueprint[key]}
                          onChange={(e) => updateBlueprint({ [key]: e.target.value })}
                        />
                        <span
                          className="blueprint-swatch-dot"
                          style={{ backgroundColor: outfitBlueprint[key] }}
                        />
                        <span className="blueprint-swatch-lbl">{lbl}</span>
                      </label>
                    ))}
                  </div>

                  {/* Toggleable Detected Accessories Chips */}
                  <div className="blueprint-chips">
                    {(
                      [
                        ['bowTie', 'Moño'],
                        ['collarTrim', 'Cuello'],
                        ['chestBadge', 'Placa'],
                        ['laceTrim', 'Encaje'],
                        ['frontButtonsOrLace', 'Botones'],
                        ['waistBelt', 'Cinturón'],
                        ['thighGarters', 'Ligas'],
                        ['bootsOrShoes', 'Botas'],
                      ] as Array<[keyof DetectedOutfitBlueprint['accessories'], string]>
                    ).map(([accKey, label]) => {
                      const active = outfitBlueprint.accessories[accKey];
                      return (
                        <button
                          key={accKey}
                          type="button"
                          className={`bp-chip ${active ? 'active' : ''}`}
                          onClick={() =>
                            updateBlueprint({
                              accessories: {
                                ...outfitBlueprint.accessories,
                                [accKey]: !active,
                              },
                            })
                          }
                        >
                          {active ? '✓ ' : '+ '}
                          {label}
                        </button>
                      );
                    })}
                  </div>

                  {/* Quick Height Controls for Gloves / Stockings / Top Crop */}
                  {(outfitBlueprint.upperStyle === 'vest_corset' ||
                    outfitBlueprint.upperStyle === 'crop_top') && (
                    <div className="slider-row">
                      <div className="slider-label">
                        <span>Largo Torso</span>
                        <strong>{Math.round(outfitBlueprint.cropHeight * 100)}%</strong>
                      </div>
                      <input
                        type="range"
                        min={0.58}
                        max={1}
                        step={0.02}
                        value={outfitBlueprint.cropHeight}
                        onChange={(e) =>
                          updateBlueprint({ cropHeight: Number(e.target.value) })
                        }
                      />
                    </div>
                  )}

                  {outfitBlueprint.sleeveStyle === 'long_gloves' && (
                    <div className="slider-row">
                      <div className="slider-label">
                        <span>Inicio Guantes</span>
                        <strong>{Math.round(outfitBlueprint.gloveStartY * 100)}%</strong>
                      </div>
                      <input
                        type="range"
                        min={0.16}
                        max={0.72}
                        step={0.02}
                        value={outfitBlueprint.gloveStartY}
                        onChange={(e) =>
                          updateBlueprint({ gloveStartY: Number(e.target.value) })
                        }
                      />
                    </div>
                  )}

                  {(outfitBlueprint.bottomStyle === 'shorts_stockings' ||
                    outfitBlueprint.bottomStyle === 'skirt_socks') && (
                    <div className="slider-row">
                      <div className="slider-label">
                        <span>Inicio Medias</span>
                        <strong>{Math.round(outfitBlueprint.stockingStartY * 100)}%</strong>
                      </div>
                      <input
                        type="range"
                        min={0.18}
                        max={0.72}
                        step={0.02}
                        value={outfitBlueprint.stockingStartY}
                        onChange={(e) =>
                          updateBlueprint({ stockingStartY: Number(e.target.value) })
                        }
                      />
                    </div>
                  )}

                  {/* HERO ACTION: CLEAN VECTOR 2D ROBLOX R6 SYNTHESIZER (ZERO BUGS / ZERO SMEARS!) */}
                  <button
                    className="btn btn-primary"
                    onClick={handleSynthesizeCleanR6Outfit}
                    title="Crea Camisa y Pantalón 585×559 totalmente limpios en 2D vectorial para R6 sin pixeles estirados ni bordes rotos"
                  >
                    <Sparkles size={14} />
                    <span>Crear Ropa R6 2D Limpia (Sin Bugs)</span>
                  </button>
                </div>
              )}

              {/* Pose Selector (T-Pose rotates horizontal arms ±90°!) */}
              <div className="segmented-sm">
                {(
                  [
                    ['t-pose', 'Pose T'],
                    ['a-pose', 'Pose A'],
                    ['vertical-arms', 'Normal'],
                    ['flat-garment', 'Plana'],
                  ] as Array<[CharacterPoseMode, string]>
                ).map(([id, label]) => (
                  <button
                    key={id}
                    className={poseMode === id ? 'active' : ''}
                    onClick={() => setPoseMode(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Body Color Sampler Row */}
              <div className="body-color-bar">
                <label
                  className="color-slot-preview"
                  style={{ backgroundColor: anatomyOpts.bodyColor, cursor: 'pointer' }}
                  title="Color corporal detectado"
                >
                  <input
                    type="color"
                    style={{ opacity: 0, width: '100%', height: '100%' }}
                    value={anatomyOpts.bodyColor}
                    onChange={(e) => {
                      const hex = e.target.value;
                      setAnatomyOpts((prev) => ({ ...prev, bodyColor: hex }));
                      if (syncSkinToAvatar) onSyncSkinColor(hex);
                    }}
                  />
                </label>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="action-card-title">Color del Cuerpo</div>
                  <div className="mono-mini">{anatomyOpts.bodyColor.toUpperCase()}</div>
                </div>
                <button
                  className={`icon-btn-sm ${pickingBodyColor ? 'active' : ''}`}
                  title="Hacer clic en la imagen para tomar el color de piel/cuerpo"
                  onClick={() => {
                    setPickingBodyColor((v) => !v);
                    onNotify('Haz clic sobre el cuerpo del modelo en la vista previa');
                  }}
                >
                  <Pipette size={13} />
                </button>
              </div>

              {/* Active Box Selector for Fine Sliders */}
              <div className="segmented-sm">
                <button
                  className={selectedZone === 'torso' ? 'active' : ''}
                  onClick={() => setSelectedZone('torso')}
                >
                  {garment === 'shirt' ? 'Torso' : 'Cadera'}
                </button>
                <button
                  className={selectedZone === 'rightLimb' ? 'active' : ''}
                  onClick={() => setSelectedZone('rightLimb')}
                >
                  {garment === 'shirt' ? 'B. Der' : 'P. Der'}
                </button>
                <button
                  className={selectedZone === 'leftLimb' ? 'active' : ''}
                  onClick={() => setSelectedZone('leftLimb')}
                >
                  {garment === 'shirt' ? 'B. Izq' : 'P. Izq'}
                </button>
              </div>

              {/* Fine Zone Sliders for the Selected Box */}
              <div className="slider-row">
                <div className="slider-label">
                  <span>Posición X / Y</span>
                  <strong>
                    {Math.round(activeZoneRect.x * 100)}% · {Math.round(activeZoneRect.y * 100)}%
                  </strong>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.92}
                  step={0.01}
                  value={activeZoneRect.y}
                  onChange={(e) => updateSelectedZone({ y: Number(e.target.value) })}
                />
              </div>

              <div className="slider-row">
                <div className="slider-label">
                  <span>Ancho de Caja</span>
                  <strong>{Math.round(activeZoneRect.w * 100)}%</strong>
                </div>
                <input
                  type="range"
                  min={0.05}
                  max={0.85}
                  step={0.01}
                  value={activeZoneRect.w}
                  onChange={(e) => updateSelectedZone({ w: Number(e.target.value) })}
                />
              </div>

              <div className="slider-row">
                <div className="slider-label">
                  <span>Alto de Caja</span>
                  <strong>{Math.round(activeZoneRect.h * 100)}%</strong>
                </div>
                <input
                  type="range"
                  min={0.04}
                  max={0.85}
                  step={0.01}
                  value={activeZoneRect.h}
                  onChange={(e) => updateSelectedZone({ h: Number(e.target.value) })}
                />
              </div>

              {/* 3D Body Texture, Color, Shading & Wrinkles Transfer (v1.9.0) */}
              <div className="ai-body-transfer-box" style={{
                marginTop: 8,
                marginBottom: 8,
                padding: '8px 9px',
                borderRadius: 8,
                background: 'rgba(14, 165, 233, 0.08)',
                border: '1px solid rgba(56, 189, 248, 0.25)',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11, fontWeight: 700, color: '#e2e8f0' }}>
                  <span>Textura del Cuerpo 3D (Color, Sombreado y Arrugas)</span>
                  {bodyFrontImg && (
                    <span style={{ fontSize: 10, color: '#38bdf8', fontWeight: 600 }}>4 vistas OK</span>
                  )}
                </div>
                <div className="segmented" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 4 }}>
                  <button
                    type="button"
                    className={`seg-btn ${bodyTextureMode === 'full' ? 'active' : ''}`}
                    style={{ fontSize: 10, padding: '4px 5px' }}
                    onClick={() => setBodyTextureMode('full')}
                    title="Copia minuciosamente el color, textura, sombreado y arrugas reales del cuerpo 3D en una capa separada debajo de la ropa"
                  >
                    Cuerpo Completo
                  </button>
                  <button
                    type="button"
                    className={`seg-btn ${bodyTextureMode === 'shading_only' ? 'active' : ''}`}
                    style={{ fontSize: 10, padding: '4px 5px' }}
                    onClick={() => setBodyTextureMode('shading_only')}
                    title="Extrae solo las sombras, relieves y arrugas reales sobre piel transparente para cualquier tono de avatar Roblox"
                  >
                    Solo Arrugas
                  </button>
                  <button
                    type="button"
                    className={`seg-btn ${bodyTextureMode === 'off' ? 'active' : ''}`}
                    style={{ fontSize: 10, padding: '4px 5px' }}
                    onClick={() => setBodyTextureMode('off')}
                    title="No copiar la textura del cuerpo 3D (solo la ropa)"
                  >
                    Sin Cuerpo
                  </button>
                </div>
                {bodyTextureMode !== 'off' && (
                  <>
                    <div className="slider-row" style={{ marginTop: 2 }}>
                      <div className="slider-label">
                        <span>Detalle de Arrugas y Sombreado</span>
                        <strong>{Math.round(bodyDetailStrength * 100)}%</strong>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={bodyDetailStrength}
                        onChange={(e) => setBodyDetailStrength(Number(e.target.value))}
                      />
                    </div>
                    <div style={{ fontSize: 10, color: '#94a3b8', lineHeight: 1.35 }}>
                      Se crea como capa independiente (<strong>Cuerpo 3D · Textura y Arrugas</strong>) debajo de la ropa para que puedas editar, mover o retocar ambas capas con las herramientas estilo Paint.NET.
                    </div>
                  </>
                )}
              </div>

              {/* R6 Cubic Usable Clothing Toggles */}
              <label className="ai-check-row">
                <input
                  type="checkbox"
                  checked={blockyR6Fit}
                  onChange={(e) => setBlockyR6Fit(e.target.checked)}
                />
                <span>Ajuste proporcional R6 (llenar ancho sin deformar silueta)</span>
              </label>
              {(rightImg || leftImg) && (
                <label className="ai-check-row">
                  <input
                    type="checkbox"
                    checked={useRealSideViews}
                    onChange={(e) => setUseRealSideViews(e.target.checked)}
                  />
                  <span>Proyectar laterales reales (Lat. Der / Lat. Izq en DER e IZQ)</span>
                </label>
              )}
              <label className="ai-check-row">
                <input
                  type="checkbox"
                  checked={skinCutout}
                  onChange={(e) => setSkinCutout(e.target.checked)}
                />
                <span>Piel transparente (ropa usable en cualquier avatar R6)</span>
              </label>
              {skinCutout && (
                <div className="slider-row">
                  <div className="slider-label">
                    <span>Recorte de Piel</span>
                    <strong>{skinTolerance}</strong>
                  </div>
                  <input
                    type="range"
                    min={18}
                    max={72}
                    step={2}
                    value={skinTolerance}
                    onChange={(e) => setSkinTolerance(Number(e.target.value))}
                  />
                </div>
              )}
              <label className="ai-check-row">
                <input
                  type="checkbox"
                  checked={polish2D}
                  onChange={(e) => setPolish2D(e.target.checked)}
                />
                <span>Acabado 2D Roblox nítido (realce de tela y detalles)</span>
              </label>
              <label className="ai-check-row">
                <input
                  type="checkbox"
                  checked={syncSkinToAvatar}
                  onChange={(e) => setSyncSkinToAvatar(e.target.checked)}
                />
                <span>Sincronizar color del cuerpo al Avatar 3D</span>
              </label>
              <label className="ai-check-row">
                <input
                  type="checkbox"
                  checked={anatomyOpts.enabled}
                  onChange={(e) =>
                    setAnatomyOpts((prev) => ({ ...prev, enabled: e.target.checked }))
                  }
                />
                <span>Incluir rasgos corporales (pecho, abdomen, ombligo)</span>
              </label>
              <label className="ai-check-row">
                <input
                  type="checkbox"
                  checked={removeBg}
                  onChange={(e) => setRemoveBg(e.target.checked)}
                />
                <span>Quitar fondo gris/sólido automáticamente</span>
              </label>
              <label className="ai-check-row">
                <input
                  type="checkbox"
                  checked={autoWrapSides}
                  onChange={(e) => setAutoWrapSides(e.target.checked)}
                />
                <span>Envolver 360° costados y hombros sin cortes</span>
              </label>
              <label className="ai-check-row">
                <input
                  type="checkbox"
                  checked={addAutoShading}
                  onChange={(e) => setAddAutoShading(e.target.checked)}
                />
                <span>Añadir sombreado textil Roblox</span>
              </label>
              <label className="ai-check-row">
                <input
                  type="checkbox"
                  checked={mirrorLimbs}
                  onChange={(e) => setMirrorLimbs(e.target.checked)}
                />
                <span>Espejar brazo/pierna izquierda desde derecha</span>
              </label>
              {garment === 'shirt' && (
                <label className="ai-check-row">
                  <input
                    type="checkbox"
                    checked={cleanCollar}
                    onChange={(e) => setCleanCollar(e.target.checked)}
                  />
                  <span>Recortar cuello transparente</span>
                </label>
              )}

              {/* Primary Adaptation Actions */}
              <button
                className="btn btn-primary"
                onClick={handleAdaptFullOutfit}
                title="Desenvuelve torso, brazos y piernas al 100% del bloque cúbico R6 y recorta piel para ropa usable (Camisa + Pantalón)"
              >
                <Layers size={14} />
                <span>Adaptar a Ropa R6 Cúbica (Set Completo)</span>
              </button>

              <button
                className="btn btn-ghost"
                onClick={handleAdaptCurrentGarment}
              >
                <Wand2 size={13} />
                <span>Adaptar Solo {garment === 'shirt' ? 'Camisa' : 'Pantalón'} R6</span>
              </button>

              {/* 2-Stage AI R6 Flat Blocky Redraw -> Pixel-Exact 585x559 Shirt + Pants */}
              {activeProviderMeta.supportsImageGen && (
                <div className="ai-img-gen-box">
                  <span className="section-title">
                    <span>Redibujo Estilo R6 2D ({activeProviderMeta.shortLabel})</span>
                    <Sparkles size={11} className="accent-icon" />
                  </span>
                  <p className="action-card-sub" style={{ margin: 0 }}>
                    La IA redibuja tu traje adaptado al cuerpo cúbico R6 plano y la app lo corta automáticamente a Camisa + Pantalón 585×559.
                  </p>
                  <input
                    type="text"
                    className="text-input"
                    placeholder="Detalles extra (ej: conservar moño, encaje, guantes y medias)..."
                    value={extraImgPrompt}
                    onChange={(e) => setExtraImgPrompt(e.target.value)}
                  />
                  <button
                    className="btn btn-amber"
                    disabled={generatingImgAI}
                    onClick={handleGenerateImageDirectlyWithAI}
                  >
                    {generatingImgAI ? (
                      <Loader2 size={13} className="spin" />
                    ) : (
                      <Sparkles size={13} />
                    )}
                    <span>
                      {generatingImgAI
                        ? 'Redibujando traje en R6 2D...'
                        : `Redibujar R6 2D con ${activeProviderMeta.shortLabel}`}
                    </span>
                  </button>
                  {aiR6PreviewUrl && (
                    <div className="ai-r6-preview-card">
                      <img
                        src={aiR6PreviewUrl}
                        alt="Redibujo R6 2D generado por IA"
                        className="ai-r6-preview-thumb"
                      />
                      <button
                        className="btn btn-ghost"
                        style={{ padding: '4px 6px', fontSize: 10.5 }}
                        onClick={() =>
                          applyOrthographicR6Url(
                            aiR6PreviewUrl,
                            `Redibujo R6 IA (${activeProviderMeta.shortLabel})`
                          )
                        }
                      >
                        Re-aplicar con ajustes R6 actuales
                      </button>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* ================= TAB 2: TEXT AI ASSISTANT ================= */}
      {subTab === 'chat' && (
        <div className="section-block">
          <div className="section-title">
            <span>Asistente de Diseño ({activeProviderMeta.shortLabel})</span>
          </div>

          <textarea
            className="ai-prompt-box"
            rows={3}
            placeholder={
              garment === 'shirt'
                ? 'Ej: "Crea un chaleco negro elegante con moño y guantes largos" o "Ponle detalles streetwear y desgaste"...'
                : 'Ej: "Medias altas negras con borde gris y sombreado" o "Jeans rotos con zapatillas"...'
            }
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                handleRunPrompt();
              }
            }}
          />

          {config.provider !== 'local' && activeProviderMeta.supportsVision && (
            <label className="ai-check-row">
              <input
                type="checkbox"
                checked={sendCanvasVision}
                onChange={(e) => setSendCanvasVision(e.target.checked)}
              />
              <span>Enviar diseño actual {frontImg ? '+ modelo 3D' : ''} a la IA</span>
            </label>
          )}

          <button
            className="btn btn-primary"
            disabled={loadingAI || !prompt.trim()}
            onClick={() => handleRunPrompt()}
          >
            {loadingAI ? <Loader2 size={14} className="spin" /> : <Send size={13} />}
            <span>{loadingAI ? 'Consultando IA...' : 'Generar Plan con IA'}</span>
          </button>

          {lastResult && (
            <div className="ai-result-card">
              <div className="ai-result-header">
                <Sparkles size={13} className="accent-icon" />
                <span>{lastResult.providerUsed}</span>
              </div>
              <p className="issue-detail">{lastResult.explanation}</p>
              <div className="ai-plan-chips">
                {lastResult.plan.primaryColor && (
                  <span className="ai-chip">
                    <span
                      className="mini-dot"
                      style={{ backgroundColor: lastResult.plan.primaryColor }}
                    />
                    {lastResult.plan.primaryColor}
                  </span>
                )}
                {lastResult.plan.fabric && (
                  <span className="ai-chip">Tela: {lastResult.plan.fabric}</span>
                )}
                {lastResult.plan.shading && (
                  <span className="ai-chip">Sombra: {lastResult.plan.shading}</span>
                )}
                {lastResult.plan.stamps?.map((s) => (
                  <span key={s} className="ai-chip">
                    +{s.replace('_', ' ')}
                  </span>
                ))}
              </div>
              <button
                className="btn btn-amber"
                onClick={() => onApplyAIPlan(lastResult.plan)}
              >
                <Check size={14} />
                <span>Aplicar Cambios al Lienzo</span>
              </button>
            </div>
          )}

          <div className="section-title" style={{ marginTop: 4 }}>
            <span>Ideas Rápidas (1 Clic)</span>
          </div>
          <div className="ai-quick-list">
            {quickPrompts.map((qp) => (
              <button
                key={qp}
                className="action-card"
                onClick={() => {
                  setPrompt(qp);
                  handleRunPrompt(qp);
                }}
              >
                <span className="action-card-sub" style={{ color: '#cbd5e1' }}>
                  {qp}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ================= TAB 3: STYLIZED BODY FEATURES & SKIN COLOR HARMONIZER ================= */}
      {subTab === 'anatomy' && (
        <div className="section-block">
          <div className="section-title">
            <span>Rasgos Corporales Estilizados</span>
            <Settings2 size={12} />
          </div>
          <p className="action-card-sub">
            Genera una capa de sombreado corporal estilizado (contorno de pecho, abdomen, cintura, ombligo y clavículas) armonizada con el color exacto del cuerpo de tu personaje.
          </p>

          <div className="body-color-bar">
            <label
              className="color-slot-preview"
              style={{ backgroundColor: anatomyOpts.bodyColor, cursor: 'pointer' }}
            >
              <input
                type="color"
                style={{ opacity: 0, width: '100%', height: '100%' }}
                value={anatomyOpts.bodyColor}
                onChange={(e) => {
                  const hex = e.target.value;
                  setAnatomyOpts((prev) => ({ ...prev, bodyColor: hex }));
                  onSyncSkinColor(hex);
                }}
              />
            </label>
            <div style={{ flex: 1 }}>
              <div className="action-card-title">Tono del Cuerpo</div>
              <div className="mono-mini">{anatomyOpts.bodyColor.toUpperCase()}</div>
            </div>
            <button
              className="btn btn-ghost"
              style={{ padding: '4px 7px', fontSize: 10.5 }}
              onClick={() => {
                setAnatomyOpts((prev) => ({ ...prev, bodyColor: skinColor }));
                onNotify('Tono sincronizado con el Avatar 3D');
              }}
            >
              Usar Piel 3D
            </button>
          </div>

          <label className="ai-check-row">
            <input
              type="checkbox"
              checked={anatomyOpts.respectBodyTransparency}
              onChange={(e) =>
                setAnatomyOpts((prev) => ({
                  ...prev,
                  respectBodyTransparency: e.target.checked,
                }))
              }
            />
            <span>Respetar color del cuerpo (solo sombras sobre piel transparente)</span>
          </label>

          <label className="ai-check-row">
            <input
              type="checkbox"
              checked={anatomyOpts.chestContour}
              onChange={(e) =>
                setAnatomyOpts((prev) => ({ ...prev, chestContour: e.target.checked }))
              }
            />
            <span>Detalle y contorno de pecho / torso</span>
          </label>

          <label className="ai-check-row">
            <input
              type="checkbox"
              checked={anatomyOpts.abdomenDetail}
              onChange={(e) =>
                setAnatomyOpts((prev) => ({ ...prev, abdomenDetail: e.target.checked }))
              }
            />
            <span>Detalle de abdomen y cintura marcada</span>
          </label>

          <label className="ai-check-row">
            <input
              type="checkbox"
              checked={anatomyOpts.navelDetail}
              onChange={(e) =>
                setAnatomyOpts((prev) => ({ ...prev, navelDetail: e.target.checked }))
              }
            />
            <span>Detalle de ombligo</span>
          </label>

          <label className="ai-check-row">
            <input
              type="checkbox"
              checked={anatomyOpts.collarbones}
              onChange={(e) =>
                setAnatomyOpts((prev) => ({ ...prev, collarbones: e.target.checked }))
              }
            />
            <span>Clavículas y cuello</span>
          </label>

          <label className="ai-check-row">
            <input
              type="checkbox"
              checked={anatomyOpts.backContour}
              onChange={(e) =>
                setAnatomyOpts((prev) => ({ ...prev, backContour: e.target.checked }))
              }
            />
            <span>Contorno de espalda y omóplatos</span>
          </label>

          <div className="slider-row">
            <div className="slider-label">
              <span>Intensidad de Sombras</span>
              <strong>{Math.round(anatomyOpts.intensity * 100)}%</strong>
            </div>
            <input
              type="range"
              min={0.2}
              max={1}
              step={0.05}
              value={anatomyOpts.intensity}
              onChange={(e) =>
                setAnatomyOpts((prev) => ({
                  ...prev,
                  intensity: Number(e.target.value),
                }))
              }
            />
          </div>

          <button
            className="btn btn-primary"
            onClick={() => onApplyAnatomyLayer(anatomyOpts)}
          >
            <UserCheck size={14} />
            <span>Añadir Capa de Rasgos Corporales</span>
          </button>
        </div>
      )}
    </div>
  );
};
