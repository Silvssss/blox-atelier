import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Brush,
  Eraser,
  PaintBucket,
  Pipette,
  Minus,
  Square,
  Circle,
  Blend,
  Type,
  ImagePlus,
  Undo2,
  Redo2,
  Download,
  FolderOpen,
  Save,
  Layers as LayersIcon,
  ShieldCheck,
  Sparkles,
  Scissors,
  LayoutGrid,
  Shirt,
  Footprints,
  Plus,
  Copy,
  Trash2,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  ArrowUp,
  ArrowDown,
  CornerDownRight,
  Wand2,
  Palette,
  FlipHorizontal2,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  X,
  Sliders,
  Sticker,
  Package,
  Upload,
  Shield,
  Combine,
  Bot,
  Plug,
  Check,
  BoxSelect,
  Lasso,
  Move,
  Stamp,
  Droplet,
} from 'lucide-react';
import {
  BlendMode,
  BrushStyle,
  DecalItem,
  GarmentState,
  GarmentType,
  TextOverlayItem,
  ToolId,
} from './types';
import {
  clearDeadSpaceOnCanvas,
  cloneLayer,
  compositeGarment,
  createBlankCanvas,
  createLayer,
  fillPartGroup,
  mirrorLimbOnLayer,
  restoreLayersFromSnapshot,
  snapshotLayers,
} from './engine/layerEngine';
import {
  applyClothingStamp,
  applySmartCutout,
  CutoutStyle,
  FabricStyle,
  generateShadingLayer,
  renderFabricTexture,
  ShadingStyle,
  StampStyle,
} from './engine/proceduralGenerators';
import {
  applyAutoLevelsFx,
  applyBrightnessContrastFx,
  applyDropShadowFx,
  applyGaussianBlurFx,
  applyInvertColorsFx,
  applyOutlineFxToCanvas,
  applySharpenFx,
  applySmoothEdgesFx,
  applyVintageGrungeFx,
  buildPromoShowcaseCard,
  buildWatermarkedPreviewCanvas,
  BUILTIN_STICKERS,
  BuiltInSticker,
  flipLayerFacesHorizontally,
  mergeVisibleLayersToNew,
  stickerToDataUrl,
} from './engine/extraTools';
import { OUTFIT_PRESETS } from './engine/presets';
import { validateGarmentCanvas } from './engine/validator';
import {
  applyHslShiftToCanvas,
  removeSolidBackgroundFromImage,
} from './engine/colorUtils';
import {
  TEMPLATE_HEIGHT,
  TEMPLATE_WIDTH,
  UV_FACE_MAP,
  UV_FACES,
} from './engine/robloxUV';
import { CanvasEditor } from './components/CanvasEditor';
import { Avatar3DPreview } from './components/Avatar3DPreview';
import { ColorPickerPanel } from './components/ColorPickerPanel';
import { AIAssistantPanel } from './components/AIAssistantPanel';
import {
  AIClothingPlan,
  generateStylizedAnatomyLayer,
  StylizedAnatomyOptions,
} from './engine/aiClothingEngine';
import {
  DetectedOutfitBlueprint,
  synthesizeCleanR6Outfit,
} from './engine/outfitReconstructor';
import {
  exportBinaryPDN,
  exportCanvasPNG,
  exportDataUrlPNG,
  exportOutfitBundle,
  parseBloxProjectJSON,
  saveBloxProject,
  serializeProjectJSON,
} from './utils/fileIO';
import {
  buildPdnLayersForGarment,
  exportGarmentToPdnBytes,
  PdnExportSplitMode,
  uint8ArrayToBase64,
} from './engine/pdnExporter';

type LeftTab = 'color' | 'ai' | 'tool' | 'generator' | 'details' | 'stickers';
type RightTab = 'layers' | 'validator';

interface HistoryEntry {
  layersSnap: ReturnType<typeof snapshotLayers>;
  decals: DecalItem[];
  texts: TextOverlayItem[];
  activeLayerId: string;
}

const FONT_OPTIONS = [
  { label: 'Space Grotesk (Moderno)', value: '"Space Grotesk", sans-serif' },
  { label: 'Inter (Limpio)', value: '"Inter", sans-serif' },
  { label: 'JetBrains Mono (Tech)', value: '"JetBrains Mono", monospace' },
  { label: 'Impact (Deportivo)', value: 'Impact, "Arial Black", sans-serif' },
  { label: 'Georgia (Clásico)', value: 'Georgia, serif' },
];

const DEFAULT_SAVED_SWATCHES = [
  '#0ea5e9',
  '#f59e0b',
  '#ef4444',
  '#10b981',
  '#14161a',
  '#f8fafc',
  '#1e3a8a',
  '#881337',
];

export default function App() {
  const initialOutfit = useMemo(() => OUTFIT_PRESETS[0].build(), []);

  const [projectName, setProjectName] = useState('Cyber Streetwear 01');
  const [garment, setGarment] = useState<GarmentType>('shirt');
  const [shirtState, setShirtState] = useState<GarmentState>(initialOutfit.shirt);
  const [pantsState, setPantsState] = useState<GarmentState>(initialOutfit.pants);

  const shirtCompositeRef = useRef<HTMLCanvasElement>(createBlankCanvas());
  const pantsCompositeRef = useRef<HTMLCanvasElement>(createBlankCanvas());
  const capture3DRef = useRef<(() => string) | null>(null);
  const fileOpenInputRef = useRef<HTMLInputElement>(null);
  const decalInputRef = useRef<HTMLInputElement>(null);
  const templateImportInputRef = useRef<HTMLInputElement>(null);

  const [textureVersion, setTextureVersion] = useState(0);

  // Tool & Color State
  const [tool, setTool] = useState<ToolId>('brush');
  const [brushColor, setBrushColor] = useState('#0ea5e9');
  const [secondaryColor, setSecondaryColor] = useState('#f8fafc');
  const [recentColors, setRecentColors] = useState<string[]>([
    '#0ea5e9',
    '#f59e0b',
    '#1b2029',
    '#f8fafc',
    '#ef4444',
    '#10b981',
  ]);
  const [savedSwatches, setSavedSwatches] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('bloxatelier_swatches');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return DEFAULT_SAVED_SWATCHES;
  });

  const [brushSize, setBrushSize] = useState(8);
  const [brushOpacity, setBrushOpacity] = useState(1);
  const [brushStyle, setBrushStyle] = useState<BrushStyle>('round');
  const [fillWholeFace, setFillWholeFace] = useState(false);

  // Smart Guides & Symmetry
  const [lockToFace, setLockToFace] = useState(true);
  const [mirrorTorso, setMirrorTorso] = useState(false);
  const [syncLimbs, setSyncLimbs] = useState(true);
  const [showTemplate, setShowTemplate] = useState(true);
  const [showR15Lines, setShowR15Lines] = useState(true);
  const [showSeams, setShowSeams] = useState(false);

  // 3D Avatar Skin
  const [skinColor, setSkinColor] = useState('#e8b896');

  // Panels & Modals — default to Color tab so Color Picker Panel is front-and-center!
  const [leftTab, setLeftTab] = useState<LeftTab>('color');
  const [rightTab, setRightTab] = useState<RightTab>('layers');
  const [showPresetsModal, setShowPresetsModal] = useState(false);
  const [showMcpModal, setShowMcpModal] = useState(false);
  const [showPdnModal, setShowPdnModal] = useState(false);
  const [pdnExportMode, setPdnExportMode] = useState<PdnExportSplitMode>('body_parts_per_layer');
  const [pdnIncludeUvGuide, setPdnIncludeUvGuide] = useState(true);
  const [pdnUvGuideVisible, setPdnUvGuideVisible] = useState(false);
  const [pdnIncludeDeadSpaceMask, setPdnIncludeDeadSpaceMask] = useState(false);
  const [pdnSkipEmptyMeshes, setPdnSkipEmptyMeshes] = useState(true);
  const [pdnExportTarget, setPdnExportTarget] = useState<'current' | 'both'>('current');
  const [exportingPdn, setExportingPdn] = useState(false);
  const [mcpInfo, setMcpInfo] = useState<{
    running: boolean;
    port: number;
    url: string;
    scriptPath: string;
  } | null>(null);
  const [mcpCopied, setMcpCopied] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Selected Decal / Text
  const [selectedDecalId, setSelectedDecalId] = useState<string | null>(null);
  const [selectedTextId, setSelectedTextId] = useState<string | null>(null);

  // Generator controls
  const [shadingIntensity, setShadingIntensity] = useState(0.65);
  const [fabricTarget, setFabricTarget] = useState<'all' | 'torso' | 'limbs'>('all');
  const [hslHue, setHslHue] = useState(0);
  const [hslSat, setHslSat] = useState(0);
  const [hslLight, setHslLight] = useState(0);

  // Paint.NET Tools & Filters state
  const [wandTolerance, setWandTolerance] = useState(28);
  const [fxBrightness, setFxBrightness] = useState(0);
  const [fxContrast, setFxContrast] = useState(0);
  const [fxBlurRadius, setFxBlurRadius] = useState(2);
  const [fxSharpenAmt, setFxSharpenAmt] = useState(55);
  const selectionMaskRef = useRef<Uint8Array | null>(null);
  const [hasSelectionMask, setHasSelectionMask] = useState(false);

  // Undo / Redo Stacks per garment
  const historyRef = useRef<{
    shirt: { undo: HistoryEntry[]; redo: HistoryEntry[] };
    pants: { undo: HistoryEntry[]; redo: HistoryEntry[] };
  }>({
    shirt: { undo: [], redo: [] },
    pants: { undo: [], redo: [] },
  });
  const [historyTick, setHistoryTick] = useState(0);

  const currentGarmentState = garment === 'shirt' ? shirtState : pantsState;
  const setCurrentGarmentState = garment === 'shirt' ? setShirtState : setPantsState;

  const activeLayer = useMemo(
    () =>
      currentGarmentState.layers.find(
        (l) => l.id === currentGarmentState.activeLayerId
      ) ?? currentGarmentState.layers[currentGarmentState.layers.length - 1],
    [currentGarmentState]
  );

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const t = setTimeout(() => setToastMsg(null), 2800);
    return () => clearTimeout(t);
  }, [toastMsg]);

  // Persist custom swatches
  useEffect(() => {
    try {
      localStorage.setItem('bloxatelier_swatches', JSON.stringify(savedSwatches));
    } catch {
      // ignore
    }
  }, [savedSwatches]);

  const handleSetPrimaryColor = useCallback((hex: string) => {
    setBrushColor(hex);
    setRecentColors((prev) => {
      const lower = hex.toLowerCase();
      const filtered = prev.filter((c) => c.toLowerCase() !== lower);
      return [hex, ...filtered].slice(0, 14);
    });
  }, []);

  const recompositeRef = useRef<() => void>(() => {});

  // Re-composite canvases whenever state or raster contents mutate
  const recompositeAll = useCallback(() => {
    const triggerRedraw = () => {
      recompositeRef.current();
    };
    compositeGarment(
      shirtCompositeRef.current,
      shirtState.layers,
      shirtState.decals,
      shirtState.texts,
      { onDecalLoad: triggerRedraw }
    );
    compositeGarment(
      pantsCompositeRef.current,
      pantsState.layers,
      pantsState.decals,
      pantsState.texts,
      { onDecalLoad: triggerRedraw }
    );
    setTextureVersion((v) => v + 1);
  }, [shirtState, pantsState]);

  recompositeRef.current = recompositeAll;

  useEffect(() => {
    recompositeAll();
  }, [recompositeAll]);

  // Native Desktop Auto-Save (debounced 4s when running in Electron PC app)
  useEffect(() => {
    if (!window.desktopAPI?.isDesktop || !window.desktopAPI.writeAutosave) return;
    const timer = setTimeout(() => {
      try {
        const json = serializeProjectJSON(projectName, shirtState, pantsState);
        window.desktopAPI?.writeAutosave(json);
      } catch {
        // ignore autosave failures
      }
    }, 4000);
    return () => clearTimeout(timer);
  }, [projectName, shirtState, pantsState, textureVersion]);

  const activeCompositeCanvas =
    garment === 'shirt' ? shirtCompositeRef.current : pantsCompositeRef.current;

  // Live Roblox Upload Validation Report
  const validation = useMemo(
    () => validateGarmentCanvas(activeCompositeCanvas, garment),
    [activeCompositeCanvas, garment, textureVersion]
  );

  // History helpers
  const pushUndoSnapshot = useCallback(
    (targetGarment: GarmentType = garment) => {
      const st = targetGarment === 'shirt' ? shirtState : pantsState;
      const bucket = historyRef.current[targetGarment];
      bucket.undo.push({
        layersSnap: snapshotLayers(st.layers),
        decals: JSON.parse(JSON.stringify(st.decals)),
        texts: JSON.parse(JSON.stringify(st.texts)),
        activeLayerId: st.activeLayerId,
      });
      if (bucket.undo.length > 25) bucket.undo.shift();
      bucket.redo = [];
      setHistoryTick((t) => t + 1);
    },
    [garment, shirtState, pantsState]
  );

  const handleUndo = useCallback(() => {
    const bucket = historyRef.current[garment];
    if (bucket.undo.length === 0) return;
    const st = garment === 'shirt' ? shirtState : pantsState;
    bucket.redo.push({
      layersSnap: snapshotLayers(st.layers),
      decals: JSON.parse(JSON.stringify(st.decals)),
      texts: JSON.parse(JSON.stringify(st.texts)),
      activeLayerId: st.activeLayerId,
    });
    const prev = bucket.undo.pop()!;
    setCurrentGarmentState({
      layers: restoreLayersFromSnapshot(prev.layersSnap),
      decals: prev.decals,
      texts: prev.texts,
      activeLayerId: prev.activeLayerId,
    });
    setHistoryTick((t) => t + 1);
    showToast('Deshecho');
  }, [garment, shirtState, pantsState, setCurrentGarmentState, showToast]);

  const handleRedo = useCallback(() => {
    const bucket = historyRef.current[garment];
    if (bucket.redo.length === 0) return;
    const st = garment === 'shirt' ? shirtState : pantsState;
    bucket.undo.push({
      layersSnap: snapshotLayers(st.layers),
      decals: JSON.parse(JSON.stringify(st.decals)),
      texts: JSON.parse(JSON.stringify(st.texts)),
      activeLayerId: st.activeLayerId,
    });
    const next = bucket.redo.pop()!;
    setCurrentGarmentState({
      layers: restoreLayersFromSnapshot(next.layersSnap),
      decals: next.decals,
      texts: next.texts,
      activeLayerId: next.activeLayerId,
    });
    setHistoryTick((t) => t + 1);
    showToast('Rehecho');
  }, [garment, shirtState, pantsState, setCurrentGarmentState, showToast]);

  // Export & Project Actions
  const handleExportPNG = useCallback(async () => {
    const cleanCanvas = createBlankCanvas();
    compositeGarment(
      cleanCanvas,
      currentGarmentState.layers,
      currentGarmentState.decals,
      currentGarmentState.texts,
      { clearDeadSpace: true }
    );
    const suffix = garment === 'shirt' ? 'camisa' : 'pantalon';
    const safeName = `${projectName.replace(/[^a-zA-Z0-9_-]/g, '_') || 'roblox'}_${suffix}_585x559.png`;
    const result = await exportCanvasPNG(safeName, cleanCanvas);
    if (result !== 'canceled') {
      showToast(`PNG 585×559 listo para Roblox exportado: ${safeName}`);
    }
  }, [currentGarmentState, garment, projectName, showToast]);

  const handleExportWatermarkPNG = useCallback(async () => {
    const cleanCanvas = createBlankCanvas();
    compositeGarment(
      cleanCanvas,
      currentGarmentState.layers,
      currentGarmentState.decals,
      currentGarmentState.texts,
      { clearDeadSpace: true }
    );
    const wm = buildWatermarkedPreviewCanvas(
      cleanCanvas,
      `${projectName.toUpperCase()} · PREVIEW`
    );
    const suffix = garment === 'shirt' ? 'camisa' : 'pantalon';
    const safeName = `${projectName.replace(/[^a-zA-Z0-9_-]/g, '_') || 'roblox'}_${suffix}_PROTEGIDO.png`;
    const result = await exportCanvasPNG(safeName, wm);
    if (result !== 'canceled') {
      showToast('Preview protegido con marca de agua anti-robo exportado');
    }
  }, [currentGarmentState, garment, projectName, showToast]);

  const handleExport3DSnapshot = useCallback(async () => {
    if (!capture3DRef.current) return;
    const dataUrl = capture3DRef.current();
    const safeName = `${projectName.replace(/[^a-zA-Z0-9_-]/g, '_') || 'roblox'}_miniatura3D.png`;
    const res = await exportDataUrlPNG(safeName, dataUrl);
    if (res !== 'canceled') {
      showToast('Miniatura 3D guardada como PNG');
    }
  }, [projectName, showToast]);

  const handleExportPromoCard = useCallback(async () => {
    if (!capture3DRef.current) return;
    const raw3d = capture3DRef.current();
    const promoUrl = await buildPromoShowcaseCard(raw3d, projectName);
    const safeName = `${projectName.replace(/[^a-zA-Z0-9_-]/g, '_') || 'roblox'}_promo_1000x1000.png`;
    const res = await exportDataUrlPNG(safeName, promoUrl);
    if (res !== 'canceled') {
      showToast('Tarjeta Promo 1000×1000 guardada para tienda/Discord');
    }
  }, [projectName, showToast]);

  const handleExportBundle = useCallback(async () => {
    const safeBase = projectName.replace(/[^a-zA-Z0-9_-]/g, '_') || 'outfit';
    const cleanShirt = createBlankCanvas();
    compositeGarment(
      cleanShirt,
      shirtState.layers,
      shirtState.decals,
      shirtState.texts,
      { clearDeadSpace: true }
    );
    const cleanPants = createBlankCanvas();
    compositeGarment(
      cleanPants,
      pantsState.layers,
      pantsState.decals,
      pantsState.texts,
      { clearDeadSpace: true }
    );

    const files: Array<{ name: string; base64Data: string }> = [
      { name: `${safeBase}_camisa_585x559.png`, base64Data: cleanShirt.toDataURL('image/png') },
      { name: `${safeBase}_pantalon_585x559.png`, base64Data: cleanPants.toDataURL('image/png') },
    ];

    if (capture3DRef.current) {
      const snap = capture3DRef.current();
      const promo = await buildPromoShowcaseCard(snap, projectName);
      files.push({ name: `${safeBase}_miniatura_3d.png`, base64Data: snap });
      files.push({ name: `${safeBase}_promo_1000x1000.png`, base64Data: promo });
    }

    const res = await exportOutfitBundle(files);
    if (res.ok) {
      showToast(`Pack completo exportado (${res.label})`);
    }
  }, [projectName, shirtState, pantsState, showToast]);

  const pdnPreviewSummary = useMemo(() => {
    if (!showPdnModal) return [];
    const targetState = garment === 'shirt' ? shirtState : pantsState;
    return buildPdnLayersForGarment(
      garment,
      targetState.layers,
      targetState.decals,
      targetState.texts,
      {
        mode: pdnExportMode,
        includeUvGuideLayer: pdnIncludeUvGuide,
        uvGuideVisible: pdnUvGuideVisible,
        includeDeadSpaceMaskLayer: pdnIncludeDeadSpaceMask,
        skipEmptyMeshes: pdnSkipEmptyMeshes,
      }
    ).summary;
  }, [
    showPdnModal,
    garment,
    shirtState,
    pantsState,
    pdnExportMode,
    pdnIncludeUvGuide,
    pdnUvGuideVisible,
    pdnIncludeDeadSpaceMask,
    pdnSkipEmptyMeshes,
  ]);

  const handleExportPDN = useCallback(async () => {
    if (exportingPdn) return;
    setExportingPdn(true);
    try {
      const safeBase = projectName.replace(/[^a-zA-Z0-9_-]/g, '_') || 'roblox_ropa';
      const opts = {
        mode: pdnExportMode,
        includeUvGuideLayer: pdnIncludeUvGuide,
        uvGuideVisible: pdnUvGuideVisible,
        includeDeadSpaceMaskLayer: pdnIncludeDeadSpaceMask,
        skipEmptyMeshes: pdnSkipEmptyMeshes,
      };
      const modeTag =
        pdnExportMode === 'uv_faces_18'
          ? '18mallas'
          : pdnExportMode === 'body_parts_per_layer'
          ? 'mallas_capas'
          : pdnExportMode === 'body_parts_merged'
          ? 'mallas'
          : 'capas';

      if (pdnExportTarget === 'both') {
        const [shirtPdn, pantsPdn] = await Promise.all([
          exportGarmentToPdnBytes('shirt', shirtState.layers, shirtState.decals, shirtState.texts, opts),
          exportGarmentToPdnBytes('pants', pantsState.layers, pantsState.decals, pantsState.texts, opts),
        ]);
        const res = await exportOutfitBundle([
          {
            name: `${safeBase}_camisa_${modeTag}.pdn`,
            base64Data: uint8ArrayToBase64(shirtPdn.bytes),
            bytes: shirtPdn.bytes,
          },
          {
            name: `${safeBase}_pantalon_${modeTag}.pdn`,
            base64Data: uint8ArrayToBase64(pantsPdn.bytes),
            bytes: pantsPdn.bytes,
          },
        ]);
        if (res.ok) {
          setShowPdnModal(false);
          showToast(
            `Exportados 2 archivos .pdn (${shirtPdn.layerCount} + ${pantsPdn.layerCount} capas/mallas) listos para Paint.NET`
          );
        }
      } else {
        const targetState = garment === 'shirt' ? shirtState : pantsState;
        const result = await exportGarmentToPdnBytes(
          garment,
          targetState.layers,
          targetState.decals,
          targetState.texts,
          opts
        );
        const filename = `${safeBase}_${garment === 'shirt' ? 'camisa' : 'pantalon'}_${modeTag}.pdn`;
        const saved = await exportBinaryPDN(
          filename,
          result.bytes,
          uint8ArrayToBase64(result.bytes)
        );
        if (saved !== 'canceled') {
          setShowPdnModal(false);
          showToast(
            `Paint.NET .pdn exportado (${result.layerCount} capas/mallas · ${(result.bytes.length / 1024).toFixed(0)} KB)`
          );
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al exportar .pdn';
      showToast(msg);
    } finally {
      setExportingPdn(false);
    }
  }, [
    exportingPdn,
    projectName,
    pdnExportMode,
    pdnIncludeUvGuide,
    pdnUvGuideVisible,
    pdnIncludeDeadSpaceMask,
    pdnSkipEmptyMeshes,
    pdnExportTarget,
    garment,
    shirtState,
    pantsState,
    showToast,
  ]);

  const handleSaveProject = useCallback(async () => {
    const res = await saveBloxProject(projectName, shirtState, pantsState);
    if (res !== 'canceled') {
      showToast('Proyecto .blox guardado correctamente');
    }
  }, [projectName, shirtState, pantsState, showToast]);

  const handleOpenProject = useCallback(async () => {
    if (window.desktopAPI?.isDesktop) {
      const res = await window.desktopAPI.openProject();
      if (!res.ok || !res.content) return;
      try {
        const parsed = await parseBloxProjectJSON(res.content);
        setProjectName(parsed.name);
        setShirtState(parsed.shirt);
        setPantsState(parsed.pants);
        showToast(`Proyecto "${parsed.name}" abierto`);
      } catch {
        showToast('Error al leer el archivo .blox');
      }
    } else {
      fileOpenInputRef.current?.click();
    }
  }, [showToast]);

  const handleImportExistingTemplate = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        pushUndoSnapshot();
        const nl = createLayer(`Importado · ${file.name.replace(/\.[^.]+$/, '')}`);
        const ctx = nl.canvas.getContext('2d')!;
        ctx.drawImage(img, 0, 0, TEMPLATE_WIDTH, TEMPLATE_HEIGHT);
        setCurrentGarmentState((prev) => ({
          ...prev,
          layers: [...prev.layers, nl],
          activeLayerId: nl.id,
        }));
        showToast(`Plantilla "${file.name}" importada como capa editable`);
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleCleanDeadSpaceAll = useCallback(() => {
    pushUndoSnapshot();
    for (const l of currentGarmentState.layers) {
      if (!l.locked) clearDeadSpaceOnCanvas(l.canvas, 0);
    }
    recompositeAll();
    showToast('Zona muerta (Dead Space) limpiada');
  }, [currentGarmentState.layers, pushUndoSnapshot, recompositeAll, showToast]);

  const loadPreset = useCallback(
    (presetId: string) => {
      const found = OUTFIT_PRESETS.find((p) => p.id === presetId);
      if (!found) return;
      const built = found.build();
      setShirtState(built.shirt);
      setPantsState(built.pants);
      setProjectName(found.name);
      setSelectedDecalId(null);
      setSelectedTextId(null);
      historyRef.current = {
        shirt: { undo: [], redo: [] },
        pants: { undo: [], redo: [] },
      };
      setShowPresetsModal(false);
      showToast(`Plantilla "${found.name}" cargada`);
    },
    [showToast]
  );

  // Electron Native Menu Listeners + Keyboard Shortcuts
  useEffect(() => {
    let unsubMenu: (() => void) | undefined;
    if (window.desktopAPI?.onMenuAction) {
      unsubMenu = window.desktopAPI.onMenuAction((action) => {
        if (action === 'new-project') loadPreset('blank-canvas');
        else if (action === 'open-project') handleOpenProject();
        else if (action === 'save-project') handleSaveProject();
        else if (action === 'import-template') templateImportInputRef.current?.click();
        else if (action === 'export-png') handleExportPNG();
        else if (action === 'export-pdn') setShowPdnModal(true);
        else if (action === 'export-bundle') handleExportBundle();
        else if (action === 'export-watermark') handleExportWatermarkPNG();
        else if (action === 'export-3d') handleExport3DSnapshot();
        else if (action === 'export-promo') handleExportPromoCard();
        else if (action === 'undo') handleUndo();
        else if (action === 'redo') handleRedo();
        else if (action === 'clean-deadspace') handleCleanDeadSpaceAll();
      });
    }

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSaveProject();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setShowPdnModal(true);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        handleExportPNG();
        return;
      }

      const keyMap: Record<string, ToolId> = {
        b: 'brush',
        e: 'eraser',
        g: 'fill',
        i: 'eyedropper',
        m: 'select-rect',
        q: 'select-lasso',
        w: 'magic-wand',
        v: 'move-selection',
        s: 'clone',
        u: 'blur-brush',
        l: 'line',
        r: 'rect',
        o: 'ellipse',
        d: 'gradient',
        t: 'text',
        k: 'decal',
      };
      const mapped = keyMap[e.key.toLowerCase()];
      if (mapped && !e.ctrlKey && !e.metaKey) {
        setTool(mapped);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (unsubMenu) unsubMenu();
    };
  }, [
    handleUndo,
    handleRedo,
    handleSaveProject,
    handleOpenProject,
    handleExportPNG,
    handleExportBundle,
    handleExportWatermarkPNG,
    handleExport3DSnapshot,
    handleExportPromoCard,
    handleCleanDeadSpaceAll,
    loadPreset,
  ]);

  // Layer Management Handlers
  const addLayer = () => {
    pushUndoSnapshot();
    const nl = createLayer(`Capa ${currentGarmentState.layers.length + 1}`);
    setCurrentGarmentState((prev) => ({
      ...prev,
      layers: [...prev.layers, nl],
      activeLayerId: nl.id,
    }));
  };

  const duplicateActiveLayer = () => {
    if (!activeLayer) return;
    pushUndoSnapshot();
    const copy = cloneLayer(activeLayer);
    setCurrentGarmentState((prev) => ({
      ...prev,
      layers: [...prev.layers, copy],
      activeLayerId: copy.id,
    }));
  };

  const deleteLayer = (id: string) => {
    if (currentGarmentState.layers.length <= 1) {
      showToast('Debe existir al menos una capa');
      return;
    }
    pushUndoSnapshot();
    setCurrentGarmentState((prev) => {
      const next = prev.layers.filter((l) => l.id !== id);
      return {
        ...prev,
        layers: next,
        activeLayerId:
          prev.activeLayerId === id ? next[next.length - 1].id : prev.activeLayerId,
      };
    });
  };

  const moveLayer = (id: string, dir: 'up' | 'down') => {
    setCurrentGarmentState((prev) => {
      const idx = prev.layers.findIndex((l) => l.id === id);
      if (idx === -1) return prev;
      const target = dir === 'up' ? idx + 1 : idx - 1;
      if (target < 0 || target >= prev.layers.length) return prev;
      const copy = [...prev.layers];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return { ...prev, layers: copy };
    });
  };

  const updateLayerProp = (id: string, patch: Partial<typeof activeLayer>) => {
    setCurrentGarmentState((prev) => ({
      ...prev,
      layers: prev.layers.map((l) => (l.id === id ? { ...l, ...patch } : l)),
    }));
  };

  // Special Generators & FX Actions
  const handleAddShading = (style: ShadingStyle) => {
    pushUndoSnapshot();
    const shading = generateShadingLayer(style, shadingIntensity);
    setCurrentGarmentState((prev) => ({
      ...prev,
      layers: [...prev.layers, shading],
      activeLayerId: shading.id,
    }));
    showToast(`Sombreado (${style}) añadido en modo Multiplicar`);
  };

  const handleApplyFabric = (style: FabricStyle) => {
    if (!activeLayer || activeLayer.locked) {
      showToast('Desbloquea la capa activa para aplicar tela');
      return;
    }
    pushUndoSnapshot();
    renderFabricTexture(
      activeLayer.canvas,
      style,
      brushColor,
      secondaryColor,
      fabricTarget
    );
    recompositeAll();
    showToast(`Textura procedural "${style}" aplicada`);
  };

  const handleApplyStamp = (stamp: StampStyle) => {
    pushUndoSnapshot();
    const stampLayer = createLayer(`Detalle · ${stamp.replace('_', ' ')}`);
    applyClothingStamp(stampLayer.canvas, stamp, brushColor, secondaryColor);
    setCurrentGarmentState((prev) => ({
      ...prev,
      layers: [...prev.layers, stampLayer],
      activeLayerId: stampLayer.id,
    }));
    showToast('Estampa anatómica agregada en nueva capa');
  };

  const handleApplyCutout = (cutout: CutoutStyle) => {
    pushUndoSnapshot();
    applySmartCutout(currentGarmentState.layers, cutout, garment);
    recompositeAll();
    showToast('Recorte transparente aplicado limpiamente');
  };

  const handleMirrorLimb = (dir: 'right-to-left' | 'left-to-right') => {
    if (!activeLayer || activeLayer.locked) return;
    pushUndoSnapshot();
    mirrorLimbOnLayer(activeLayer.canvas, dir);
    recompositeAll();
    showToast(
      dir === 'right-to-left'
        ? 'Espejo aplicado: Derecha → Izquierda'
        : 'Espejo aplicado: Izquierda → Derecha'
    );
  };

  const handleQuickFillGroup = (group: 'all' | 'torso' | 'rightLimb' | 'leftLimb') => {
    if (!activeLayer || activeLayer.locked) return;
    pushUndoSnapshot();
    fillPartGroup(activeLayer.canvas, group, brushColor);
    recompositeAll();
  };

  const handleApplyHslRecolor = () => {
    if (!activeLayer || activeLayer.locked) return;
    if (hslHue === 0 && hslSat === 0 && hslLight === 0) return;
    pushUndoSnapshot();
    applyHslShiftToCanvas(activeLayer.canvas, hslHue, hslSat, hslLight);
    setHslHue(0);
    setHslSat(0);
    setHslLight(0);
    recompositeAll();
    showToast('Recolor HSL aplicado a la capa activa');
  };

  const handleAddBuiltInSticker = (sticker: BuiltInSticker) => {
    const tf = UV_FACE_MAP.torso_front;
    const dataUrl = stickerToDataUrl(sticker, brushColor, secondaryColor);
    const size = 64;
    const newDecal: DecalItem = {
      id: `sticker_${Date.now()}`,
      name: sticker.name,
      imageSrc: dataUrl,
      x: Math.round(tf.x + (tf.w - size) / 2),
      y: Math.round(tf.y + (tf.h - size) / 2),
      w: size,
      h: size,
      rotation: 0,
      flipX: false,
      opacity: 1,
      clipFaceId: 'torso_front',
    };
    pushUndoSnapshot();
    setCurrentGarmentState((prev) => ({
      ...prev,
      decals: [...prev.decals, newDecal],
    }));
    setSelectedDecalId(newDecal.id);
    setTool('decal');
    showToast(`Sticker "${sticker.name}" colocado en Torso (arrástralo para mover)`);
  };

  const handleLayerFx = (
    fx: 'outline' | 'grunge' | 'shadow' | 'invert' | 'flip' | 'merge'
  ) => {
    if (fx === 'merge') {
      pushUndoSnapshot();
      const merged = mergeVisibleLayersToNew(currentGarmentState.layers);
      setCurrentGarmentState((prev) => ({
        ...prev,
        layers: [merged],
        activeLayerId: merged.id,
      }));
      showToast('Capas visibles combinadas en una sola capa');
      return;
    }

    if (!activeLayer || activeLayer.locked) {
      showToast('Desbloquea la capa activa para aplicar el efecto');
      return;
    }
    pushUndoSnapshot();
    if (fx === 'outline') {
      applyOutlineFxToCanvas(activeLayer.canvas, secondaryColor, 2);
      showToast('Contorno automático aplicado con el color secundario');
    } else if (fx === 'grunge') {
      applyVintageGrungeFx(activeLayer.canvas, 0.42);
      showToast('Efecto desgaste Vintage/Grunge aplicado');
    } else if (fx === 'shadow') {
      applyDropShadowFx(activeLayer.canvas);
      showToast('Sombra paralela añadida a la capa');
    } else if (fx === 'invert') {
      applyInvertColorsFx(activeLayer.canvas);
      showToast('Colores de la capa invertidos');
    } else if (fx === 'flip') {
      flipLayerFacesHorizontally(activeLayer.canvas);
      showToast('Caras UV volteadas horizontalmente');
    }
    recompositeAll();
  };

  // Apply structured AI plan (fabric, colors, accents, stamps, cutouts, stickers, text, shading & FX)
  const handleApplyAIPlan = (plan: AIClothingPlan) => {
    pushUndoSnapshot();
    const c1 = plan.primaryColor || brushColor;
    const c2 = plan.secondaryColor || secondaryColor;
    handleSetPrimaryColor(c1);
    setSecondaryColor(c2);

    const newLayers =
      plan.mode === 'create' ? [] : [...currentGarmentState.layers];
    const newDecals =
      plan.mode === 'create' ? [] : [...currentGarmentState.decals];
    const newTexts =
      plan.mode === 'create' ? [] : [...currentGarmentState.texts];

    if (plan.mode === 'create' || plan.fabric) {
      const baseLayer = createLayer(
        `IA · Tela ${plan.fabric ? plan.fabric : 'Base'}`
      );
      renderFabricTexture(
        baseLayer.canvas,
        plan.fabric || 'cotton',
        c1,
        c2,
        plan.fabricTarget || 'all'
      );
      if (garment === 'pants') {
        const ctx = baseLayer.canvas.getContext('2d')!;
        const tu = UV_FACE_MAP.torso_up;
        ctx.clearRect(tu.x, tu.y, tu.w, tu.h);
        for (const id of ['torso_r', 'torso_front', 'torso_l', 'torso_back']) {
          const f = UV_FACE_MAP[id];
          ctx.clearRect(f.x, f.y, f.w, 90);
        }
      }
      newLayers.push(baseLayer);
    }

    if (plan.stripesAccent) {
      const accentLayer = createLayer('IA · Franjas de Acento');
      const actx = accentLayer.canvas.getContext('2d')!;
      if (garment === 'shirt') {
        for (const id of ['torso_r', 'torso_front', 'torso_l', 'torso_back']) {
          const f = UV_FACE_MAP[id];
          actx.fillStyle = c2;
          actx.fillRect(f.x, f.y + 48, f.w, 6);
          actx.fillStyle = '#f8fafc';
          actx.fillRect(f.x, f.y + 56, f.w, 2);
        }
        for (const id of ['right_r', 'left_l']) {
          const f = UV_FACE_MAP[id];
          actx.fillStyle = c2;
          actx.fillRect(f.x + 26, f.y, 5, f.h - 14);
        }
      } else {
        for (const id of ['right_r', 'left_l']) {
          const f = UV_FACE_MAP[id];
          actx.fillStyle = c2;
          actx.fillRect(f.x + 26, f.y, 6, f.h - 24);
        }
      }
      newLayers.push(accentLayer);
    }

    if (plan.stamps && plan.stamps.length > 0) {
      const detailsLayer = createLayer('IA · Detalles Anatómicos');
      for (const st of plan.stamps) {
        applyClothingStamp(detailsLayer.canvas, st, c2, '#f8fafc');
      }
      newLayers.push(detailsLayer);
    }

    if (plan.fx && plan.fx.length > 0 && newLayers.length > 0) {
      const top = newLayers[newLayers.length - 1];
      for (const fx of plan.fx) {
        if (fx === 'grunge') applyVintageGrungeFx(top.canvas, 0.38);
        else if (fx === 'outline') applyOutlineFxToCanvas(top.canvas, c2, 2);
        else if (fx === 'shadow') applyDropShadowFx(top.canvas);
      }
    }

    if (plan.cutouts && plan.cutouts.length > 0) {
      for (const cut of plan.cutouts) {
        applySmartCutout(newLayers, cut, garment);
      }
    }

    if (plan.shading) {
      newLayers.push(generateShadingLayer(plan.shading, shadingIntensity));
    }

    if (plan.stickerIds && plan.stickerIds.length > 0) {
      const tf = UV_FACE_MAP.torso_front;
      plan.stickerIds.forEach((sid, idx) => {
        const found = BUILTIN_STICKERS.find((s) => s.id === sid);
        if (!found) return;
        newDecals.push({
          id: `ai_sticker_${Date.now()}_${idx}`,
          name: `IA · ${found.name}`,
          imageSrc: stickerToDataUrl(found, c2, '#f8fafc'),
          x: tf.x + 34,
          y: tf.y + 34 + idx * 12,
          w: 60,
          h: 60,
          rotation: 0,
          flipX: false,
          opacity: 1,
          clipFaceId: 'torso_front',
        });
      });
    }

    if (plan.frontText) {
      const tf = UV_FACE_MAP.torso_front;
      newTexts.push({
        id: `ai_txt_f_${Date.now()}`,
        text: plan.frontText,
        x: tf.x + 64,
        y: tf.y + 44,
        fontSize: 18,
        fontFamily: '"Space Grotesk", sans-serif',
        color: '#f8fafc',
        strokeColor: c1,
        strokeWidth: 1.5,
        rotation: 0,
        bold: true,
        clipFaceId: 'torso_front',
      });
    }

    if (plan.backText) {
      const tb = UV_FACE_MAP.torso_back;
      newTexts.push({
        id: `ai_txt_b_${Date.now()}`,
        text: plan.backText,
        x: tb.x + 64,
        y: tb.y + 68,
        fontSize: 32,
        fontFamily: '"Space Grotesk", sans-serif',
        color: c2,
        strokeColor: '#0f172a',
        strokeWidth: 2,
        rotation: 0,
        bold: true,
        clipFaceId: 'torso_back',
      });
    }

    if (newLayers.length === 0) {
      newLayers.push(createLayer('Capa Base'));
    }

    setCurrentGarmentState({
      layers: newLayers,
      activeLayerId: newLayers[newLayers.length - 1].id,
      decals: newDecals,
      texts: newTexts,
    });
    showToast('Plan de IA aplicado en capas editables');
  };

  // Paint.NET Adjustments & Filters (automatically targets active selection if one exists!)
  const handleApplyPaintNetFx = (
    fx: 'bc' | 'blur' | 'sharpen' | 'autolevels' | 'smooth'
  ) => {
    if (!activeLayer || activeLayer.locked) {
      showToast('Desbloquea la capa activa para aplicar ajustes');
      return;
    }
    const mask = selectionMaskRef.current;
    const scopeLabel = mask ? 'zona seleccionada' : 'capa activa';
    if (fx === 'bc') {
      if (fxBrightness === 0 && fxContrast === 0) return;
      pushUndoSnapshot();
      applyBrightnessContrastFx(activeLayer.canvas, fxBrightness, fxContrast, mask);
      setFxBrightness(0);
      setFxContrast(0);
      recompositeAll();
      showToast(`Brillo/Contraste aplicado en ${scopeLabel}`);
    } else if (fx === 'blur') {
      pushUndoSnapshot();
      applyGaussianBlurFx(activeLayer.canvas, fxBlurRadius, mask);
      recompositeAll();
      showToast(`Desenfoque Gaussiano (${fxBlurRadius}px) aplicado en ${scopeLabel}`);
    } else if (fx === 'sharpen') {
      pushUndoSnapshot();
      applySharpenFx(activeLayer.canvas, fxSharpenAmt / 100, mask);
      recompositeAll();
      showToast(`Nitidez / Arrugas (${fxSharpenAmt}%) aplicada en ${scopeLabel}`);
    } else if (fx === 'autolevels') {
      pushUndoSnapshot();
      applyAutoLevelsFx(activeLayer.canvas, mask);
      recompositeAll();
      showToast(`Auto-Niveles aplicados en ${scopeLabel}`);
    } else if (fx === 'smooth') {
      pushUndoSnapshot();
      applySmoothEdgesFx(activeLayer.canvas, mask);
      recompositeAll();
      showToast(`Bordes suavizados en ${scopeLabel}`);
    }
  };

  // Apply adapted 3D model onto a single garment (Shirt or Pants), with optional separate 3D Body Texture + Wrinkles layer!
  const handleApplyAdaptedGarment = (
    targetGarment: GarmentType,
    adaptedCanvas: HTMLCanvasElement,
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
  ) => {
    pushUndoSnapshot(targetGarment);
    const setter = targetGarment === 'shirt' ? setShirtState : setPantsState;
    const newLayers = [];

    if (options.bodyCanvas) {
      const bodyLayer = createLayer(
        options.bodyLayerMode === 'shading_only'
          ? 'Sombreado y Arrugas 3D (Transp.)'
          : 'Cuerpo 3D · Textura y Arrugas'
      );
      bodyLayer.canvas.getContext('2d')!.drawImage(options.bodyCanvas, 0, 0);
      newLayers.push(bodyLayer);
    }

    const adaptedLayer = createLayer(label);
    adaptedLayer.canvas.getContext('2d')!.drawImage(adaptedCanvas, 0, 0);
    newLayers.push(adaptedLayer);

    if (options.anatomyOpts?.enabled) {
      newLayers.push(generateStylizedAnatomyLayer(targetGarment, options.anatomyOpts));
    }
    if (options.addShading) {
      newLayers.push(
        generateShadingLayer(targetGarment === 'shirt' ? 'jacket' : 'denim', 0.42)
      );
    }

    handleSetPrimaryColor(options.dominantColor);
    setSecondaryColor(options.accentColor);
    if (options.syncSkinColor) setSkinColor(options.syncSkinColor);

    setter({
      layers: newLayers,
      activeLayerId: adaptedLayer.id,
      decals: [],
      texts: [],
    });
    showToast(
      options.bodyCanvas
        ? `Cuerpo 3D + Ropa adaptados a ${targetGarment === 'shirt' ? 'Camisa' : 'Pantalón'} en capas separadas`
        : `Modelo 3D adaptado a ${targetGarment === 'shirt' ? 'Camisa' : 'Pantalón'} 585×559`
    );
  };

  // Apply BOTH Shirt + Pants simultaneously (with separate 3D Body Texture + Wrinkles layers underneath!)
  const handleApplyFullOutfitAdaptation = (payload: {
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
  }) => {
    pushUndoSnapshot('shirt');
    pushUndoSnapshot('pants');

    const shirtLayers = [];
    if (payload.shirtBodyCanvas) {
      const sBody = createLayer(
        payload.bodyLayerMode === 'shading_only'
          ? 'Sombreado y Arrugas 3D (Transp.)'
          : 'Cuerpo 3D · Textura y Arrugas'
      );
      sBody.canvas.getContext('2d')!.drawImage(payload.shirtBodyCanvas, 0, 0);
      shirtLayers.push(sBody);
    }
    const shirtBase = createLayer(`${payload.label} (Camisa)`);
    shirtBase.canvas.getContext('2d')!.drawImage(payload.shirtCanvas, 0, 0);
    shirtLayers.push(shirtBase);
    if (payload.anatomyOpts?.enabled) {
      shirtLayers.push(generateStylizedAnatomyLayer('shirt', payload.anatomyOpts));
    }
    if (payload.addShading) {
      shirtLayers.push(generateShadingLayer('jacket', 0.42));
    }

    const pantsLayers = [];
    if (payload.pantsBodyCanvas) {
      const pBody = createLayer(
        payload.bodyLayerMode === 'shading_only'
          ? 'Sombreado y Arrugas 3D (Transp.)'
          : 'Cuerpo 3D · Textura y Arrugas'
      );
      pBody.canvas.getContext('2d')!.drawImage(payload.pantsBodyCanvas, 0, 0);
      pantsLayers.push(pBody);
    }
    const pantsBase = createLayer(`${payload.label} (Pantalón)`);
    pantsBase.canvas.getContext('2d')!.drawImage(payload.pantsCanvas, 0, 0);
    pantsLayers.push(pantsBase);
    if (payload.addShading) {
      pantsLayers.push(generateShadingLayer('denim', 0.42));
    }

    handleSetPrimaryColor(payload.dominantColor);
    setSecondaryColor(payload.accentColor);
    if (payload.syncSkinColor) setSkinColor(payload.syncSkinColor);

    setShirtState({
      layers: shirtLayers,
      activeLayerId: shirtBase.id,
      decals: [],
      texts: [],
    });
    setPantsState({
      layers: pantsLayers,
      activeLayerId: pantsBase.id,
      decals: [],
      texts: [],
    });
    showToast(
      payload.shirtBodyCanvas
        ? 'Set completo (Cuerpo 3D + Arrugas + Ropa) adaptado en capas editables'
        : 'Set completo (Camisa + Pantalón + Rasgos) adaptado desde el modelo 3D'
    );
  };

  // Add standalone Stylized Body & Anatomy Shading layer
  const handleApplyAnatomyLayer = (opts: StylizedAnatomyOptions) => {
    pushUndoSnapshot();
    const layer = generateStylizedAnatomyLayer(garment, opts);
    setCurrentGarmentState((prev) => ({
      ...prev,
      layers: [...prev.layers, layer],
      activeLayerId: layer.id,
    }));
    showToast('Capa de rasgos corporales estilizados agregada');
  };

  // Import a direct AI-generated Roblox texture image URL into a new editable layer
  const handleApplyGeneratedTextureUrl = (dataUrl: string, label: string) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      pushUndoSnapshot();
      const nl = createLayer(label);
      const ctx = nl.canvas.getContext('2d')!;
      ctx.drawImage(img, 0, 0, TEMPLATE_WIDTH, TEMPLATE_HEIGHT);
      clearDeadSpaceOnCanvas(nl.canvas, 0);
      setCurrentGarmentState((prev) => ({
        ...prev,
        layers: [...prev.layers, nl],
        activeLayerId: nl.id,
      }));
      showToast(`Textura generada por ${label} aplicada en nueva capa`);
    };
    img.onerror = () => {
      showToast('No se pudo cargar la imagen generada por la IA');
    };
    img.src = dataUrl;
  };

  // Decal & Text Actions
  const handleUploadDecal = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const src = reader.result as string;
      const img = new Image();
      img.onload = () => {
        const tf = UV_FACE_MAP.torso_front;
        const maxDim = 92;
        const scale = Math.min(maxDim / img.width, maxDim / img.height, 1);
        const w = Math.max(24, Math.round(img.width * scale));
        const h = Math.max(24, Math.round(img.height * scale));
        const newDecal: DecalItem = {
          id: `decal_${Date.now()}`,
          name: file.name,
          imageSrc: src,
          x: Math.round(tf.x + (tf.w - w) / 2),
          y: Math.round(tf.y + (tf.h - h) / 2),
          w,
          h,
          rotation: 0,
          flipX: false,
          opacity: 1,
          clipFaceId: 'torso_front',
        };
        pushUndoSnapshot();
        setCurrentGarmentState((prev) => ({
          ...prev,
          decals: [...prev.decals, newDecal],
        }));
        setSelectedDecalId(newDecal.id);
        setTool('decal');
        setLeftTab('tool');
        showToast(`Calcomanía "${file.name}" añadida al torso`);
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleRemoveDecalBg = (decal: DecalItem) => {
    const img = new Image();
    img.onload = () => {
      const cleanedSrc = removeSolidBackgroundFromImage(img, 36);
      setCurrentGarmentState((prev) => ({
        ...prev,
        decals: prev.decals.map((d) =>
          d.id === decal.id ? { ...d, imageSrc: cleanedSrc } : d
        ),
      }));
      showToast('Fondo sólido removido de la calcomanía');
    };
    img.src = decal.imageSrc;
  };

  const handleAddTextAt = (x: number, y: number, faceId: string | null) => {
    pushUndoSnapshot();
    const nt: TextOverlayItem = {
      id: `txt_${Date.now()}`,
      text: 'ROBLOX',
      x,
      y,
      fontSize: 22,
      fontFamily: '"Space Grotesk", sans-serif',
      color: brushColor,
      strokeColor: '#0f172a',
      strokeWidth: 1.5,
      rotation: 0,
      bold: true,
      clipFaceId: faceId,
    };
    setCurrentGarmentState((prev) => ({
      ...prev,
      texts: [...prev.texts, nt],
    }));
    setSelectedTextId(nt.id);
    setLeftTab('tool');
  };

  const selectedDecal = currentGarmentState.decals.find(
    (d) => d.id === selectedDecalId
  );
  const selectedText = currentGarmentState.texts.find(
    (t) => t.id === selectedTextId
  );

  const canUndo = historyRef.current[garment].undo.length > 0 && historyTick >= 0;
  const canRedo = historyRef.current[garment].redo.length > 0 && historyTick >= 0;

  // ================= LIVE LOCAL MCP BRIDGE (Electron PC) =================
  const mcpStateRef = useRef({
    projectName,
    garment,
    shirtState,
    pantsState,
    brushColor,
    secondaryColor,
    skinColor,
    validation,
    handleApplyFullOutfitAdaptation,
    handleSetPrimaryColor,
    handleCleanDeadSpaceAll,
    pushUndoSnapshot,
    recompositeAll,
    showToast,
  });
  mcpStateRef.current = {
    projectName,
    garment,
    shirtState,
    pantsState,
    brushColor,
    secondaryColor,
    skinColor,
    validation,
    handleApplyFullOutfitAdaptation,
    handleSetPrimaryColor,
    handleCleanDeadSpaceAll,
    pushUndoSnapshot,
    recompositeAll,
    showToast,
  };

  useEffect(() => {
    let mounted = true;
    if (window.desktopAPI?.getMcpInfo) {
      window.desktopAPI
        .getMcpInfo()
        .then((info) => {
          if (mounted) setMcpInfo(info);
        })
        .catch(() => {
          // ignore
        });
    }

    if (!window.desktopAPI?.onMcpCommand || !window.desktopAPI?.sendMcpResult) {
      return () => {
        mounted = false;
      };
    }

    const unsub = window.desktopAPI.onMcpCommand(({ id, method, params }) => {
      const send = (payload: { ok: boolean; data?: unknown; error?: string }) => {
        window.desktopAPI?.sendMcpResult?.(id, payload);
      };

      try {
        const s = mcpStateRef.current;

        if (method === 'get_studio_state') {
          send({
            ok: true,
            data: {
              projectName: s.projectName,
              activeGarment: s.garment,
              colors: {
                primary: s.brushColor,
                secondary: s.secondaryColor,
                skinColor: s.skinColor,
              },
              shirtLayers: s.shirtState.layers.map((l) => ({
                id: l.id,
                name: l.name,
                visible: l.visible,
                opacity: l.opacity,
                blendMode: l.blendMode,
              })),
              pantsLayers: s.pantsState.layers.map((l) => ({
                id: l.id,
                name: l.name,
                visible: l.visible,
                opacity: l.opacity,
                blendMode: l.blendMode,
              })),
              validator: {
                score: s.validation.score,
                ready: s.validation.ready,
                deadSpacePixels: s.validation.deadSpacePixels,
                seamMismatchCount: s.validation.seamMismatches.length,
                issues: s.validation.issues.map((i) => ({
                  level: i.level,
                  title: i.title,
                })),
              },
              uvFaces: UV_FACES.map((f) => ({
                id: f.id,
                part: f.part,
                side: f.side,
                x: f.x,
                y: f.y,
                w: f.w,
                h: f.h,
              })),
            },
          });
          return;
        }

        if (method === 'capture_previews') {
          compositeGarment(
            shirtCompositeRef.current,
            s.shirtState.layers,
            s.shirtState.decals,
            s.shirtState.texts
          );
          compositeGarment(
            pantsCompositeRef.current,
            s.pantsState.layers,
            s.pantsState.decals,
            s.pantsState.texts
          );
          const includeShirt2D = params.includeShirt2D !== false;
          const includePants2D = params.includePants2D === true;
          const includeAvatar3D = params.includeAvatar3D !== false;
          const avatar3D =
            includeAvatar3D && capture3DRef.current
              ? capture3DRef.current()
              : null;
          send({
            ok: true,
            data: {
              projectName: s.projectName,
              garment: s.garment,
              skinColor: s.skinColor,
              validationScore: s.validation.score,
              shirt2D: includeShirt2D
                ? shirtCompositeRef.current.toDataURL('image/png')
                : null,
              pants2D: includePants2D
                ? pantsCompositeRef.current.toDataURL('image/png')
                : null,
              avatar3D,
            },
          });
          return;
        }

        if (method === 'apply_clean_r6_blueprint') {
          const accRaw = (params.accessories as Record<string, boolean>) || {};
          const bp: DetectedOutfitBlueprint = {
            upperStyle:
              (params.upperStyle as DetectedOutfitBlueprint['upperStyle']) ||
              'vest_corset',
            neckline:
              (params.neckline as DetectedOutfitBlueprint['neckline']) ||
              'collar_bow',
            sleeveStyle:
              (params.sleeveStyle as DetectedOutfitBlueprint['sleeveStyle']) ||
              'long_gloves',
            bottomStyle:
              (params.bottomStyle as DetectedOutfitBlueprint['bottomStyle']) ||
              'shorts_stockings',
            primaryFabric: String(params.primaryFabric || '#262930'),
            secondaryFabric: String(params.secondaryFabric || '#20242c'),
            trimColor: String(params.trimColor || '#f4f6f9'),
            accentColor: String(params.accentColor || '#dc2626'),
            shoeColor: String(params.shoeColor || '#191b20'),
            bodyColor: String(params.bodyColor || s.skinColor || '#c59d7e'),
            cropHeight:
              typeof params.cropHeight === 'number' ? params.cropHeight : 0.92,
            gloveStartY:
              typeof params.gloveStartY === 'number' ? params.gloveStartY : 0.42,
            stockingStartY:
              typeof params.stockingStartY === 'number'
                ? params.stockingStartY
                : 0.36,
            accessories: {
              bowTie: Boolean(accRaw.bowTie),
              collarTrim: Boolean(accRaw.collarTrim),
              chestBadge: Boolean(accRaw.chestBadge),
              laceTrim: Boolean(accRaw.laceTrim),
              frontButtonsOrLace: Boolean(accRaw.frontButtonsOrLace),
              waistBelt: Boolean(accRaw.waistBelt),
              thighGarters: Boolean(accRaw.thighGarters),
              bootsOrShoes: accRaw.bootsOrShoes !== false,
            },
            summary: String(params.summary || 'MCP R6 Outfit'),
          };
          const synth = synthesizeCleanR6Outfit(bp);
          s.handleApplyFullOutfitAdaptation({
            shirtCanvas: synth.shirtCanvas,
            pantsCanvas: synth.pantsCanvas,
            label: `MCP · ${bp.summary}`,
            addShading: false,
            anatomyOpts: params.includeBodyShading
              ? {
                  enabled: true,
                  bodyColor: bp.bodyColor,
                  respectBodyTransparency: true,
                  chestContour: true,
                  abdomenDetail: true,
                  navelDetail: true,
                  collarbones: true,
                  backContour: true,
                  intensity: 0.48,
                }
              : undefined,
            dominantColor: bp.primaryFabric,
            accentColor: bp.accentColor,
            syncSkinColor: bp.bodyColor,
          });
          s.showToast(`MCP aplicó outfit limpio R6: ${bp.summary}`);
          send({
            ok: true,
            data: {
              applied: true,
              summary: bp.summary,
              skinColor: bp.bodyColor,
            },
          });
          return;
        }

        if (method === 'draw_vector_layer') {
          const targetGarment: GarmentType =
            params.garment === 'pants'
              ? 'pants'
              : params.garment === 'shirt'
              ? 'shirt'
              : s.garment;
          const layerName = String(params.layerName || 'MCP Detalle');
          const replaceLayer = Boolean(params.replaceLayer);
          const commands = Array.isArray(params.commands)
            ? (params.commands as Array<Record<string, unknown>>)
            : [];

          s.pushUndoSnapshot(targetGarment);
          const setter = targetGarment === 'shirt' ? setShirtState : setPantsState;
          const stateObj = targetGarment === 'shirt' ? s.shirtState : s.pantsState;

          let targetLayer = replaceLayer
            ? stateObj.layers.find((l) => l.name === layerName)
            : undefined;
          let isNew = false;

          if (!targetLayer) {
            targetLayer = createLayer(layerName);
            isNew = true;
          } else {
            const c = targetLayer.canvas.getContext('2d')!;
            c.clearRect(0, 0, TEMPLATE_WIDTH, TEMPLATE_HEIGHT);
          }

          if (typeof params.opacity === 'number') {
            targetLayer.opacity = Math.max(0, Math.min(1, params.opacity));
          }
          if (typeof params.blendMode === 'string') {
            targetLayer.blendMode = params.blendMode as BlendMode;
          }

          const ctx = targetLayer.canvas.getContext('2d')!;
          for (const cmd of commands) {
            const op = String(cmd.op || '');
            ctx.save();
            if (typeof cmd.alpha === 'number') {
              ctx.globalAlpha = Math.max(0, Math.min(1, cmd.alpha));
            }
            if (typeof cmd.fill === 'string') ctx.fillStyle = cmd.fill;
            if (typeof cmd.stroke === 'string') ctx.strokeStyle = cmd.stroke;
            if (typeof cmd.lineWidth === 'number') ctx.lineWidth = cmd.lineWidth;

            const x = Number(cmd.x || 0);
            const y = Number(cmd.y || 0);
            const w = Number(cmd.w || 0);
            const h = Number(cmd.h || 0);

            if (op === 'rect') {
              if (cmd.fill) ctx.fillRect(x, y, w, h);
              if (cmd.stroke) ctx.strokeRect(x, y, w, h);
            } else if (op === 'roundRect') {
              const r = Math.max(0, Number(cmd.radius || 4));
              ctx.beginPath();
              ctx.roundRect(x, y, w, h, r);
              if (cmd.fill) ctx.fill();
              if (cmd.stroke) ctx.stroke();
            } else if (op === 'ellipse') {
              const rx = Math.max(1, Number(cmd.rx ?? w / 2));
              const ry = Math.max(1, Number(cmd.ry ?? h / 2));
              ctx.beginPath();
              ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
              if (cmd.fill) ctx.fill();
              if (cmd.stroke) ctx.stroke();
            } else if (op === 'polygon' && Array.isArray(cmd.points)) {
              const pts = cmd.points as Array<[number, number]>;
              if (pts.length >= 2) {
                ctx.beginPath();
                ctx.moveTo(Number(pts[0][0]), Number(pts[0][1]));
                for (let i = 1; i < pts.length; i++) {
                  ctx.lineTo(Number(pts[i][0]), Number(pts[i][1]));
                }
                ctx.closePath();
                if (cmd.fill) ctx.fill();
                if (cmd.stroke) ctx.stroke();
              }
            } else if (op === 'line') {
              ctx.beginPath();
              ctx.moveTo(x, y);
              ctx.lineTo(Number(cmd.x2 ?? x), Number(cmd.y2 ?? y));
              ctx.stroke();
            } else if (op === 'text' && typeof cmd.text === 'string') {
              const fs = Number(cmd.fontSize || 16);
              ctx.font = `${cmd.bold ? '700' : '500'} ${fs}px "Space Grotesk", sans-serif`;
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              if (cmd.stroke) ctx.strokeText(cmd.text, x, y);
              if (cmd.fill || !cmd.stroke) ctx.fillText(cmd.text, x, y);
            } else if (op === 'clearRect') {
              ctx.clearRect(x, y, w, h);
            } else if (op === 'cutoutEllipse') {
              ctx.globalCompositeOperation = 'destination-out';
              ctx.fillStyle = '#000000';
              ctx.beginPath();
              ctx.ellipse(
                x,
                y,
                Math.max(1, Number(cmd.rx ?? w / 2)),
                Math.max(1, Number(cmd.ry ?? h / 2)),
                0,
                0,
                Math.PI * 2
              );
              ctx.fill();
            } else if (op === 'lace') {
              const spacing = Math.max(3, Number(cmd.spacing || 6));
              const rad = spacing * 0.52;
              const dir = cmd.direction === 'up' ? -1 : 1;
              ctx.fillStyle = String(cmd.fill || '#f5f6f9');
              for (let lx = x + rad; lx < x + w; lx += spacing) {
                ctx.beginPath();
                ctx.arc(lx, y, rad, dir > 0 ? 0 : Math.PI, dir > 0 ? Math.PI : Math.PI * 2);
                ctx.fill();
              }
            }
            ctx.restore();
          }

          clearDeadSpaceOnCanvas(targetLayer.canvas, 0);

          const finalLayer = targetLayer;
          setter((prev) => ({
            ...prev,
            layers: isNew
              ? [...prev.layers, finalLayer]
              : prev.layers.map((l) => (l.id === finalLayer.id ? { ...finalLayer } : l)),
            activeLayerId: finalLayer.id,
          }));
          s.showToast(`MCP dibujó ${commands.length} trazos en "${layerName}"`);
          send({
            ok: true,
            data: {
              garment: targetGarment,
              layerId: finalLayer.id,
              layerName: finalLayer.name,
              commandsExecuted: commands.length,
            },
          });
          return;
        }

        if (method === 'set_studio_options') {
          if (params.garment === 'shirt' || params.garment === 'pants') {
            setGarment(params.garment);
          }
          if (typeof params.projectName === 'string' && params.projectName.trim()) {
            setProjectName(params.projectName.trim());
          }
          if (typeof params.skinColor === 'string') {
            setSkinColor(params.skinColor);
          }
          if (typeof params.primaryColor === 'string') {
            s.handleSetPrimaryColor(params.primaryColor);
          }
          if (typeof params.secondaryColor === 'string') {
            setSecondaryColor(params.secondaryColor);
          }
          if (params.cleanDeadSpace === true) {
            s.handleCleanDeadSpaceAll();
          }
          send({ ok: true, data: { updated: true } });
          return;
        }

        if (method === 'export_roblox_png') {
          const targetGarment: GarmentType =
            params.garment === 'pants'
              ? 'pants'
              : params.garment === 'shirt'
              ? 'shirt'
              : s.garment;
          const targetCanvas =
            targetGarment === 'shirt'
              ? shirtCompositeRef.current
              : pantsCompositeRef.current;
          const st = targetGarment === 'shirt' ? s.shirtState : s.pantsState;
          compositeGarment(targetCanvas, st.layers, st.decals, st.texts);
          const report = validateGarmentCanvas(targetCanvas, targetGarment);
          send({
            ok: true,
            data: {
              garment: targetGarment,
              validationScore: report.score,
              pngDataUrl: targetCanvas.toDataURL('image/png'),
            },
          });
          return;
        }

        send({ ok: false, error: `Comando MCP desconocido: ${method}` });
      } catch (err) {
        send({
          ok: false,
          error: String(err instanceof Error ? err.message : err),
        });
      }
    });

    return () => {
      mounted = false;
      unsub();
    };
  }, []);

  const mcpScriptDisplayPath =
    mcpInfo?.scriptPath ||
    'C:\\Program Files\\BloxAtelier Studio\\resources\\mcp\\blox-atelier-mcp.cjs';

  const mcpConfigJson = useMemo(
    () =>
      JSON.stringify(
        {
          mcpServers: {
            'blox-atelier': {
              command: 'node',
              args: [mcpScriptDisplayPath],
              env: {
                BLOX_ATELIER_MCP_URL: mcpInfo?.url || 'http://127.0.0.1:47821',
              },
            },
          },
        },
        null,
        2
      ),
    [mcpScriptDisplayPath, mcpInfo?.url]
  );

  const handleCopyMcpConfig = async () => {
    try {
      await navigator.clipboard.writeText(mcpConfigJson);
      setMcpCopied(true);
      showToast('Configuración MCP (JSON) copiada al portapapeles');
      setTimeout(() => setMcpCopied(false), 2200);
    } catch {
      showToast('Copia el bloque JSON manualmente con Ctrl+C');
    }
  };

  return (
    <div className="studio-shell">
      {/* Hidden file inputs */}
      <input
        ref={fileOpenInputRef}
        type="file"
        accept=".blox,.json"
        style={{ display: 'none' }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = async () => {
            try {
              const parsed = await parseBloxProjectJSON(reader.result as string);
              setProjectName(parsed.name);
              setShirtState(parsed.shirt);
              setPantsState(parsed.pants);
              showToast(`Proyecto "${parsed.name}" cargado`);
            } catch {
              showToast('Archivo .blox inválido');
            }
          };
          reader.readAsText(file);
          e.target.value = '';
        }}
      />
      <input
        ref={decalInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        style={{ display: 'none' }}
        onChange={handleUploadDecal}
      />
      <input
        ref={templateImportInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        style={{ display: 'none' }}
        onChange={handleImportExistingTemplate}
      />

      {/* ================= TOP STUDIO HEADER ================= */}
      <header className="studio-header">
        <div className="brand-cluster">
          <div className="brand-logo">BA</div>
          <div className="brand-title-wrap">
            <h1 className="brand-title">
              BloxAtelier Studio
              <span className="tag-pill">
                {window.desktopAPI?.isDesktop ? 'PC NATIVO' : 'PC'}
              </span>
            </h1>
            <span className="brand-sub">Estudio de Ropa 2D para Roblox</span>
          </div>
          <input
            type="text"
            className="project-name-input"
            value={projectName}
            onChange={(e) => setProjectName(e.target.value)}
            aria-label="Nombre del proyecto"
          />
        </div>

        {/* Garment Switcher: Shirt vs Pants in same Outfit */}
        <div className="garment-switcher" role="tablist">
          <button
            className={`garment-tab ${garment === 'shirt' ? 'active' : ''}`}
            onClick={() => {
              setGarment('shirt');
              setSelectedDecalId(null);
              setSelectedTextId(null);
            }}
          >
            <Shirt size={14} />
            <span>Camisa</span>
          </button>
          <button
            className={`garment-tab ${garment === 'pants' ? 'active' : ''}`}
            onClick={() => {
              setGarment('pants');
              setSelectedDecalId(null);
              setSelectedTextId(null);
            }}
          >
            <Footprints size={14} />
            <span>Pantalón</span>
          </button>
        </div>

        <div className="header-actions">
          <button
            className="btn btn-ghost"
            onClick={() => setShowPresetsModal(true)}
            title="Explorar plantillas editables completas"
          >
            <LayoutGrid size={14} />
            <span>Plantillas</span>
          </button>
          <button
            className="btn btn-ghost"
            onClick={() => setShowMcpModal(true)}
            title="Conectar Antigravity Desktop / Claude Desktop / Cursor mediante servidor MCP local"
          >
            <Plug size={14} className={mcpInfo?.running ? 'accent-icon' : ''} />
            <span>MCP</span>
            {mcpInfo?.running && <span className="mcp-dot live" />}
          </button>
          <button
            className="btn btn-ghost"
            onClick={() => templateImportInputRef.current?.click()}
            title="Importar plantilla Roblox PNG 585×559 existente como capa"
          >
            <Upload size={14} />
          </button>
          <button
            className="btn btn-ghost"
            disabled={!canUndo}
            onClick={handleUndo}
            title="Deshacer (Ctrl+Z)"
          >
            <Undo2 size={14} />
          </button>
          <button
            className="btn btn-ghost"
            disabled={!canRedo}
            onClick={handleRedo}
            title="Rehacer (Ctrl+Y)"
          >
            <Redo2 size={14} />
          </button>
          <button
            className="btn btn-ghost"
            onClick={handleOpenProject}
            title="Abrir proyecto (.blox)"
          >
            <FolderOpen size={14} />
          </button>
          <button
            className="btn btn-ghost"
            onClick={handleSaveProject}
            title="Guardar proyecto (.blox)"
          >
            <Save size={14} />
          </button>

          <button
            className={`score-pill ${
              validation.ready
                ? 'ok'
                : validation.score >= 50
                ? 'warn'
                : 'err'
            }`}
            onClick={() => setRightTab('validator')}
            title="Ver diagnóstico pre-subida de Roblox"
          >
            <ShieldCheck size={13} />
            <span>{validation.score}%</span>
          </button>

          <button
            className="btn btn-amber"
            onClick={handleExportBundle}
            title="Exportar Pack Completo (Camisa + Pantalón + Miniatura 3D + Promo 1000×1000)"
          >
            <Package size={14} />
            <span>Pack</span>
          </button>

          <button
            className="btn btn-pdn"
            onClick={() => setShowPdnModal(true)}
            title="Exportar a Paint.NET (.pdn) separado en varias mallas / capas editables (Ctrl+Shift+P)"
          >
            <LayersIcon size={14} />
            <span>.PDN</span>
          </button>

          <button className="btn btn-primary" onClick={handleExportPNG}>
            <Download size={14} />
            <span>Exportar PNG</span>
          </button>
        </div>
      </header>

      {/* ================= MAIN 3-COLUMN WORKSPACE ================= */}
      <main className="studio-body">
        {/* 1. LEFT TOOL RAIL (PAINT.NET + ROBLOX STUDIO TOOLS) */}
        <aside className="tool-rail" aria-label="Herramientas de dibujo" style={{ overflowY: 'auto' }}>
          {(
            [
              ['select-rect', BoxSelect, 'Selección Rectangular (M) · Arrastra dentro para mover'],
              ['select-lasso', Lasso, 'Lazo Libre (Q) · Selecciona cualquier detalle'],
              ['magic-wand', Wand2, 'Varita Mágica (W) · Selecciona por color'],
              ['move-selection', Move, 'Mover / Escalar / Rotar Selección (V)'],
              ['brush', Brush, 'Pincel (B)'],
              ['eraser', Eraser, 'Borrador (E)'],
              ['clone', Stamp, 'Tampón de Clonar (S) · Alt+Clic fija origen'],
              ['blur-brush', Droplet, 'Suavizar / Difuminar Bordes (U)'],
              ['fill', PaintBucket, 'Bote de Pintura (G)'],
              ['eyedropper', Pipette, 'Cuentagotas (I)'],
              ['line', Minus, 'Línea Recta (L)'],
              ['rect', Square, 'Rectángulo (R)'],
              ['ellipse', Circle, 'Elipse / Círculo (O)'],
              ['gradient', Blend, 'Degradado (D)'],
              ['text', Type, 'Texto Vectorial (T)'],
              ['decal', ImagePlus, 'Calcomanías / Logos (K)'],
            ] as Array<[ToolId, React.ElementType, string]>
          ).map(([id, Icon, label]) => (
            <button
              key={id}
              className={`tool-btn ${tool === id ? 'active' : ''}`}
              title={label}
              onClick={() => {
                setTool(id);
                if (id === 'text' || id === 'decal' || id === 'magic-wand' || id === 'clone') {
                  setLeftTab('tool');
                }
              }}
            >
              <Icon size={16} />
            </button>
          ))}

          <div className="tool-divider" />

          {/* Quick Color Wells — clicking opens dedicated Color Picker Panel */}
          <div
            className="color-well-stack"
            title="Abrir panel selector de color"
            onClick={() => setLeftTab('color')}
          >
            <div
              className="color-swatch-main"
              style={{ backgroundColor: brushColor }}
              title={`Color principal: ${brushColor}`}
            />
            <div
              className="color-swatch-sec"
              style={{ backgroundColor: secondaryColor }}
              title={`Color secundario: ${secondaryColor}`}
            />
          </div>
          <button
            className="icon-btn-sm"
            style={{ marginTop: 4 }}
            title="Intercambiar colores"
            onClick={() => {
              const tmp = brushColor;
              handleSetPrimaryColor(secondaryColor);
              setSecondaryColor(tmp);
            }}
          >
            <FlipHorizontal2 size={12} />
          </button>
        </aside>

        {/* 2. LEFT SPECIAL STUDIO DRAWER (6 TABS INCLUDING COLOR & AI STUDIO!) */}
        <aside className="left-drawer">
          <div className="drawer-tabs">
            <button
              className={`drawer-tab ${leftTab === 'color' ? 'active' : ''}`}
              onClick={() => setLeftTab('color')}
              title="Selector de Color Pro (HSV, HEX, RGB, Paletas)"
            >
              <Palette size={14} />
              <span>Color</span>
            </button>
            <button
              className={`drawer-tab ${leftTab === 'ai' ? 'active' : ''}`}
              onClick={() => setLeftTab('ai')}
              title="Estudio IA: crear ropa, detalles y adaptar modelo 3D antropomórfico"
            >
              <Bot size={14} />
              <span>IA</span>
            </button>
            <button
              className={`drawer-tab ${leftTab === 'tool' ? 'active' : ''}`}
              onClick={() => setLeftTab('tool')}
              title="Ajustes de pincel, texto y calcomanías"
            >
              <Sliders size={14} />
              <span>Pincel</span>
            </button>
            <button
              className={`drawer-tab ${leftTab === 'generator' ? 'active' : ''}`}
              onClick={() => setLeftTab('generator')}
              title="Telas procedurales y auto-sombreado"
            >
              <Sparkles size={14} />
              <span>Telas</span>
            </button>
            <button
              className={`drawer-tab ${leftTab === 'details' ? 'active' : ''}`}
              onClick={() => setLeftTab('details')}
              title="Estampas anatómicas y recortes transparentes"
            >
              <Scissors size={14} />
              <span>Detalles</span>
            </button>
            <button
              className={`drawer-tab ${leftTab === 'stickers' ? 'active' : ''}`}
              onClick={() => setLeftTab('stickers')}
              title="Stickers vectoriales, Efectos de Capa FX y protección"
            >
              <Sticker size={14} />
              <span>FX</span>
            </button>
          </div>

          <div className="drawer-scroll">
            {/* TAB 1: DEDICATED PRO HSV COLOR PICKER PANEL */}
            {leftTab === 'color' && (
              <ColorPickerPanel
                primaryColor={brushColor}
                secondaryColor={secondaryColor}
                recentColors={recentColors}
                savedSwatches={savedSwatches}
                onChangePrimary={handleSetPrimaryColor}
                onChangeSecondary={setSecondaryColor}
                onSwapColors={() => {
                  const tmp = brushColor;
                  handleSetPrimaryColor(secondaryColor);
                  setSecondaryColor(tmp);
                }}
                onSaveSwatch={(hex) => {
                  setSavedSwatches((prev) =>
                    prev.some((c) => c.toLowerCase() === hex.toLowerCase())
                      ? prev
                      : [...prev, hex]
                  );
                  showToast(`Color ${hex.toUpperCase()} guardado en Mis Colores`);
                }}
                onRemoveSwatch={(hex) =>
                  setSavedSwatches((prev) =>
                    prev.filter((c) => c.toLowerCase() !== hex.toLowerCase())
                  )
                }
                onSelectEyedropper={() => {
                  setTool('eyedropper');
                  showToast('Cuentagotas activo: haz clic sobre el lienzo');
                }}
                hslHue={hslHue}
                hslSat={hslSat}
                hslLight={hslLight}
                onChangeHslHue={setHslHue}
                onChangeHslSat={setHslSat}
                onChangeHslLight={setHslLight}
                onApplyHslRecolor={handleApplyHslRecolor}
              />
            )}

            {/* TAB 2: AI ASSISTANT & DUAL-VIEW ANTHROPOMORPHIC 3D ADAPTER */}
            {leftTab === 'ai' && (
              <AIAssistantPanel
                garment={garment}
                primaryColor={brushColor}
                secondaryColor={secondaryColor}
                skinColor={skinColor}
                activeCompositeCanvas={activeCompositeCanvas}
                onSyncSkinColor={setSkinColor}
                onApplyAIPlan={handleApplyAIPlan}
                onApplyAdaptedGarment={handleApplyAdaptedGarment}
                onApplyFullOutfitAdaptation={handleApplyFullOutfitAdaptation}
                onApplyAnatomyLayer={handleApplyAnatomyLayer}
                onApplyGeneratedTextureUrl={handleApplyGeneratedTextureUrl}
                onNotify={showToast}
              />
            )}

            {/* TAB 2: TOOL PROPERTIES, PAINT.NET SELECTION, TEXT & DECALS */}
            {leftTab === 'tool' && (
              <>
                {(tool === 'magic-wand' ||
                  tool === 'select-rect' ||
                  tool === 'select-lasso' ||
                  tool === 'move-selection') && (
                  <div className="section-block">
                    <div className="section-title">
                      <span>Edición y Selección (Paint.NET)</span>
                    </div>
                    <p className="action-card-sub" style={{ margin: 0 }}>
                      {tool === 'magic-wand'
                        ? 'Haz clic sobre un color para seleccionar toda esa zona. Arrastra dentro para mover o pulsa Supr para borrar.'
                        : tool === 'select-lasso'
                        ? 'Dibuja un contorno libre alrededor de cualquier detalle (moño, manga, arruga) y arrástralo para mover o escalar.'
                        : tool === 'move-selection'
                        ? 'Arrastra para mover los píxeles, usa las 4 esquinas para escalar (Shift proporcional) o la bolita naranja para rotar.'
                        : 'Arrastra un rectángulo para seleccionar. Arrastra dentro para mover, Alt+arrastrar para duplicar, Ctrl+C/X/V.'}
                    </p>
                    {tool === 'magic-wand' && (
                      <div className="slider-row">
                        <div className="slider-label">
                          <span>Tolerancia Varita Mágica</span>
                          <strong>{wandTolerance}%</strong>
                        </div>
                        <input
                          type="range"
                          min={4}
                          max={95}
                          step={2}
                          value={wandTolerance}
                          onChange={(e) => setWandTolerance(Number(e.target.value))}
                        />
                      </div>
                    )}
                  </div>
                )}

                {(tool === 'clone' || tool === 'blur-brush') && (
                  <div className="section-block">
                    <div className="section-title">
                      <span>
                        {tool === 'clone'
                          ? 'Tampón de Clonar (Paint.NET)'
                          : 'Pincel Suavizar / Difuminar'}
                      </span>
                    </div>
                    <p className="action-card-sub" style={{ margin: 0 }}>
                      {tool === 'clone'
                        ? 'Mantén Alt + Clic izquierdo sobre la textura/arruga que quieres copiar, y luego pinta donde quieras clonarla suavemente.'
                        : 'Pasa este pincel sobre costuras o bordes duros para difuminar y mezclar la textura sin perder color.'}
                    </p>
                  </div>
                )}

                {tool === 'decal' && (
                  <div className="section-block">
                    <div className="section-title">
                      <span>Calcomanías y Logos</span>
                    </div>
                    <button
                      className="btn btn-primary"
                      onClick={() => decalInputRef.current?.click()}
                    >
                      <ImagePlus size={14} />
                      <span>Importar Imagen / Logo PNG</span>
                    </button>

                    {selectedDecal ? (
                      <>
                        <div className="slider-row">
                          <div className="slider-label">
                            <span>Rotación</span>
                            <strong>{selectedDecal.rotation}°</strong>
                          </div>
                          <input
                            type="range"
                            min={-180}
                            max={180}
                            value={selectedDecal.rotation}
                            onChange={(e) =>
                              setCurrentGarmentState((prev) => ({
                                ...prev,
                                decals: prev.decals.map((d) =>
                                  d.id === selectedDecal.id
                                    ? { ...d, rotation: Number(e.target.value) }
                                    : d
                                ),
                              }))
                            }
                          />
                        </div>
                        <div className="slider-row">
                          <div className="slider-label">
                            <span>Opacidad</span>
                            <strong>{Math.round(selectedDecal.opacity * 100)}%</strong>
                          </div>
                          <input
                            type="range"
                            min={0.1}
                            max={1}
                            step={0.05}
                            value={selectedDecal.opacity}
                            onChange={(e) =>
                              setCurrentGarmentState((prev) => ({
                                ...prev,
                                decals: prev.decals.map((d) =>
                                  d.id === selectedDecal.id
                                    ? { ...d, opacity: Number(e.target.value) }
                                    : d
                                ),
                              }))
                            }
                          />
                        </div>
                        <label className="slider-label">
                          <span>Recortar a cara UV</span>
                        </label>
                        <select
                          className="select-input"
                          value={selectedDecal.clipFaceId ?? ''}
                          onChange={(e) =>
                            setCurrentGarmentState((prev) => ({
                              ...prev,
                              decals: prev.decals.map((d) =>
                                d.id === selectedDecal.id
                                  ? { ...d, clipFaceId: e.target.value || null }
                                  : d
                              ),
                            }))
                          }
                        >
                          <option value="">Libre (sin recorte)</option>
                          {UV_FACES.map((f) => (
                            <option key={f.id} value={f.id}>
                              {garment === 'shirt' ? f.shirtLabel : f.pantsLabel}
                            </option>
                          ))}
                        </select>

                        <div className="pill-grid-2">
                          <button
                            className="btn btn-amber"
                            onClick={() => handleRemoveDecalBg(selectedDecal)}
                            title="Elimina el fondo blanco o de color sólido automáticamente"
                          >
                            <Wand2 size={13} />
                            <span>Quitar Fondo</span>
                          </button>
                          <button
                            className="btn btn-ghost"
                            onClick={() =>
                              setCurrentGarmentState((prev) => ({
                                ...prev,
                                decals: prev.decals.map((d) =>
                                  d.id === selectedDecal.id
                                    ? { ...d, flipX: !d.flipX }
                                    : d
                                ),
                              }))
                            }
                          >
                            Voltear H
                          </button>
                        </div>
                        <button
                          className="btn btn-ghost"
                          style={{ color: '#f87171' }}
                          onClick={() => {
                            pushUndoSnapshot();
                            setCurrentGarmentState((prev) => ({
                              ...prev,
                              decals: prev.decals.filter(
                                (d) => d.id !== selectedDecal.id
                              ),
                            }));
                            setSelectedDecalId(null);
                          }}
                        >
                          <Trash2 size={13} />
                          <span>Eliminar Calcomanía</span>
                        </button>
                      </>
                    ) : (
                      <p className="action-card-sub">
                        Sube un logo o elige un sticker de la pestaña FX. Haz clic sobre él en el lienzo para moverlo o redimensionarlo desde su esquina.
                      </p>
                    )}
                  </div>
                )}

                {tool === 'text' && (
                  <div className="section-block">
                    <div className="section-title">
                      <span>Texto Vectorial</span>
                    </div>
                    {selectedText ? (
                      <>
                        <input
                          type="text"
                          className="text-input"
                          value={selectedText.text}
                          onChange={(e) =>
                            setCurrentGarmentState((prev) => ({
                              ...prev,
                              texts: prev.texts.map((t) =>
                                t.id === selectedText.id
                                  ? { ...t, text: e.target.value }
                                  : t
                              ),
                            }))
                          }
                        />
                        <select
                          className="select-input"
                          value={selectedText.fontFamily}
                          onChange={(e) =>
                            setCurrentGarmentState((prev) => ({
                              ...prev,
                              texts: prev.texts.map((t) =>
                                t.id === selectedText.id
                                  ? { ...t, fontFamily: e.target.value }
                                  : t
                              ),
                            }))
                          }
                        >
                          {FONT_OPTIONS.map((fo) => (
                            <option key={fo.value} value={fo.value}>
                              {fo.label}
                            </option>
                          ))}
                        </select>
                        <div className="slider-row">
                          <div className="slider-label">
                            <span>Tamaño</span>
                            <strong>{selectedText.fontSize} px</strong>
                          </div>
                          <input
                            type="range"
                            min={8}
                            max={72}
                            value={selectedText.fontSize}
                            onChange={(e) =>
                              setCurrentGarmentState((prev) => ({
                                ...prev,
                                texts: prev.texts.map((t) =>
                                  t.id === selectedText.id
                                    ? { ...t, fontSize: Number(e.target.value) }
                                    : t
                                ),
                              }))
                            }
                          />
                        </div>
                        <div className="slider-row">
                          <div className="slider-label">
                            <span>Contorno</span>
                            <strong>{selectedText.strokeWidth} px</strong>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={6}
                            step={0.5}
                            value={selectedText.strokeWidth}
                            onChange={(e) =>
                              setCurrentGarmentState((prev) => ({
                                ...prev,
                                texts: prev.texts.map((t) =>
                                  t.id === selectedText.id
                                    ? { ...t, strokeWidth: Number(e.target.value) }
                                    : t
                                ),
                              }))
                            }
                          />
                        </div>
                        <div className="slider-row">
                          <div className="slider-label">
                            <span>Rotación</span>
                            <strong>{selectedText.rotation}°</strong>
                          </div>
                          <input
                            type="range"
                            min={-90}
                            max={90}
                            value={selectedText.rotation}
                            onChange={(e) =>
                              setCurrentGarmentState((prev) => ({
                                ...prev,
                                texts: prev.texts.map((t) =>
                                  t.id === selectedText.id
                                    ? { ...t, rotation: Number(e.target.value) }
                                    : t
                                ),
                              }))
                            }
                          />
                        </div>
                        <div className="pill-grid-2">
                          <label className="action-card" style={{ alignItems: 'center' }}>
                            <span className="action-card-sub">Color Texto</span>
                            <input
                              type="color"
                              value={selectedText.color}
                              onChange={(e) =>
                                setCurrentGarmentState((prev) => ({
                                  ...prev,
                                  texts: prev.texts.map((t) =>
                                    t.id === selectedText.id
                                      ? { ...t, color: e.target.value }
                                      : t
                                  ),
                                }))
                              }
                            />
                          </label>
                          <label className="action-card" style={{ alignItems: 'center' }}>
                            <span className="action-card-sub">Color Borde</span>
                            <input
                              type="color"
                              value={selectedText.strokeColor}
                              onChange={(e) =>
                                setCurrentGarmentState((prev) => ({
                                  ...prev,
                                  texts: prev.texts.map((t) =>
                                    t.id === selectedText.id
                                      ? { ...t, strokeColor: e.target.value }
                                      : t
                                  ),
                                }))
                              }
                            />
                          </label>
                        </div>
                        <button
                          className="btn btn-ghost"
                          style={{ color: '#f87171' }}
                          onClick={() => {
                            pushUndoSnapshot();
                            setCurrentGarmentState((prev) => ({
                              ...prev,
                              texts: prev.texts.filter(
                                (t) => t.id !== selectedText.id
                              ),
                            }));
                            setSelectedTextId(null);
                          }}
                        >
                          <Trash2 size={13} />
                          <span>Eliminar Texto</span>
                        </button>
                      </>
                    ) : (
                      <p className="action-card-sub">
                        Haz clic en cualquier cara del lienzo para añadir texto editable, o haz clic en un texto existente para moverlo.
                      </p>
                    )}
                  </div>
                )}

                {tool !== 'text' && tool !== 'decal' && (
                  <div className="section-block">
                    <div className="section-title">
                      <span>Pincel y Trazo</span>
                    </div>

                    <div className="slider-row">
                      <div className="slider-label">
                        <span>Tamaño</span>
                        <strong>{brushSize} px</strong>
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={48}
                        value={brushSize}
                        onChange={(e) => setBrushSize(Number(e.target.value))}
                      />
                    </div>

                    <div className="slider-row">
                      <div className="slider-label">
                        <span>Opacidad</span>
                        <strong>{Math.round(brushOpacity * 100)}%</strong>
                      </div>
                      <input
                        type="range"
                        min={0.05}
                        max={1}
                        step={0.05}
                        value={brushOpacity}
                        onChange={(e) => setBrushOpacity(Number(e.target.value))}
                      />
                    </div>

                    {(tool === 'brush' || tool === 'eraser') && (
                      <div className="pill-grid-2">
                        {(
                          [
                            ['round', 'Redondo', 'Trazo suave'],
                            ['soft', 'Aerógrafo', 'Difuminado'],
                            ['pixel', 'Pixel Art', 'Píxeles exactos'],
                            ['stitch', 'Costura', 'Puntada textil'],
                          ] as Array<[BrushStyle, string, string]>
                        ).map(([id, title, sub]) => (
                          <button
                            key={id}
                            className={`action-card ${brushStyle === id ? 'active' : ''}`}
                            onClick={() => setBrushStyle(id)}
                          >
                            <span className="action-card-title">{title}</span>
                            <span className="action-card-sub">{sub}</span>
                          </button>
                        ))}
                      </div>
                    )}

                    {tool === 'fill' && (
                      <div className="pill-grid-2">
                        <button
                          className={`action-card ${!fillWholeFace ? 'active' : ''}`}
                          onClick={() => setFillWholeFace(false)}
                        >
                          <span className="action-card-title">Por Color</span>
                          <span className="action-card-sub">Rellena área similar</span>
                        </button>
                        <button
                          className={`action-card ${fillWholeFace ? 'active' : ''}`}
                          onClick={() => setFillWholeFace(true)}
                        >
                          <span className="action-card-title">Cara UV Completa</span>
                          <span className="action-card-sub">Cubre toda la zona</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <div className="section-block">
                  <div className="section-title">
                    <span>Importar Plantilla Existente</span>
                  </div>
                  <button
                    className="btn btn-ghost"
                    onClick={() => templateImportInputRef.current?.click()}
                  >
                    <Upload size={13} />
                    <span>Cargar PNG 585×559 como Capa</span>
                  </button>
                  <p className="action-card-sub">
                    Abre cualquier ropa 2D de Roblox que ya tengas en tu PC para editarla, agregar sombreado o probarla en 3D.
                  </p>
                </div>
              </>
            )}

            {/* TAB 3: PROCEDURAL FABRIC & AUTO-SHADING GENERATORS */}
            {leftTab === 'generator' && (
              <>
                <div className="section-block">
                  <div className="section-title">
                    <span>Auto-Sombreado y Pliegues</span>
                    <Sparkles size={12} />
                  </div>
                  <p className="action-card-sub">
                    Genera pliegues realistas en una capa Multiplicar recortada automáticamente a tu diseño.
                  </p>
                  <div className="slider-row">
                    <div className="slider-label">
                      <span>Intensidad</span>
                      <strong>{Math.round(shadingIntensity * 100)}%</strong>
                    </div>
                    <input
                      type="range"
                      min={0.25}
                      max={1}
                      step={0.05}
                      value={shadingIntensity}
                      onChange={(e) => setShadingIntensity(Number(e.target.value))}
                    />
                  </div>
                  <div className="pill-grid-2">
                    {(
                      [
                        ['hoodie', 'Hoodie', 'Pliegues profundos'],
                        ['tshirt', 'Camiseta', 'Caída suave'],
                        ['jacket', 'Chaqueta', 'Estructura rígida'],
                        ['denim', 'Jeans', 'Arrugas en rodilla'],
                        ['cargo', 'Cargo', 'Holgado táctico'],
                      ] as Array<[ShadingStyle, string, string]>
                    ).map(([id, title, sub]) => (
                      <button
                        key={id}
                        className="action-card"
                        onClick={() => handleAddShading(id)}
                      >
                        <span className="action-card-title">{title}</span>
                        <span className="action-card-sub">{sub}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="section-block">
                  <div className="section-title">
                    <span>Motor de Telas Procedurales</span>
                  </div>
                  <div className="segmented-sm">
                    <button
                      className={fabricTarget === 'all' ? 'active' : ''}
                      onClick={() => setFabricTarget('all')}
                    >
                      Todo
                    </button>
                    <button
                      className={fabricTarget === 'torso' ? 'active' : ''}
                      onClick={() => setFabricTarget('torso')}
                    >
                      Torso
                    </button>
                    <button
                      className={fabricTarget === 'limbs' ? 'active' : ''}
                      onClick={() => setFabricTarget('limbs')}
                    >
                      {garment === 'shirt' ? 'Brazos' : 'Piernas'}
                    </button>
                  </div>
                  <div className="pill-grid-2">
                    {(
                      [
                        ['cotton', 'Algodón', 'Tejido fino suave'],
                        ['denim', 'Mezclilla', 'Denim diagonal'],
                        ['plaid', 'Cuadros', 'Tartán 2 colores'],
                        ['stripes', 'Rayas', 'Pinstripes retro'],
                        ['camo', 'Camuflaje', 'Táctico orgánico'],
                        ['carbon', 'Carbono', 'Techwear oscuro'],
                        ['checker', 'Ajedrez', 'Streetwear'],
                        ['gradient', 'Degradado', 'Vertical 2 tonos'],
                      ] as Array<[FabricStyle, string, string]>
                    ).map(([id, title, sub]) => (
                      <button
                        key={id}
                        className="action-card"
                        onClick={() => handleApplyFabric(id)}
                      >
                        <span className="action-card-title">{title}</span>
                        <span className="action-card-sub">{sub}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="section-block">
                  <div className="section-title">
                    <span>Relleno Sólido Rápido</span>
                  </div>
                  <div className="pill-grid-2">
                    <button
                      className="btn btn-ghost"
                      onClick={() => handleQuickFillGroup('all')}
                    >
                      Rellenar Todo
                    </button>
                    <button
                      className="btn btn-ghost"
                      onClick={() => handleQuickFillGroup('torso')}
                    >
                      Solo Torso
                    </button>
                    <button
                      className="btn btn-ghost"
                      onClick={() => handleQuickFillGroup('rightLimb')}
                    >
                      {garment === 'shirt' ? 'Brazo Der.' : 'Pierna Der.'}
                    </button>
                    <button
                      className="btn btn-ghost"
                      onClick={() => handleQuickFillGroup('leftLimb')}
                    >
                      {garment === 'shirt' ? 'Brazo Izq.' : 'Pierna Izq.'}
                    </button>
                  </div>
                </div>
              </>
            )}

            {/* TAB 4: SMART STAMPS, SILHOUETTE CUTOUTS & LIMB MIRRORING */}
            {leftTab === 'details' && (
              <>
                <div className="section-block">
                  <div className="section-title">
                    <span>Estampas Anatómicas (1 Clic)</span>
                  </div>
                  <p className="action-card-sub">
                    Usa tu color principal y secundario del panel Color para añadir detalles exactos.
                  </p>
                  <div className="pill-grid-2">
                    {(
                      [
                        ['hoodie_cords', 'Capucha + Cordones', 'Espalda y pecho'],
                        ['kangaroo_pocket', 'Bolsillo Canguro', 'Frontal c/ costura'],
                        ['zipper', 'Cremallera', 'Cierre metálico'],
                        ['polo_collar', 'Cuello Polo', 'Solapas + botones'],
                        ['cuffs_hem', 'Puños Elásticos', 'Muñecas y cintura'],
                        ['varsity_stripes', 'Rayas Varsity', 'Bandas deportivas'],
                        ['belt_buckle', 'Cinturón + Hebilla', 'Cintura exacta'],
                        ['jeans_pockets', 'Bolsillos Jeans', 'Cadera y traseros'],
                        ['cargo_pockets', 'Bolsillos Cargo', 'Laterales + correas'],
                        ['sneakers', 'Zapatillas / Tenis', 'Pies y suelas 3D'],
                      ] as Array<[StampStyle, string, string]>
                    ).map(([id, title, sub]) => (
                      <button
                        key={id}
                        className="action-card"
                        onClick={() => handleApplyStamp(id)}
                      >
                        <span className="action-card-title">{title}</span>
                        <span className="action-card-sub">{sub}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="section-block">
                  <div className="section-title">
                    <span>Recortes de Silueta (Piel Transparente)</span>
                    <Scissors size={12} />
                  </div>
                  <div className="pill-grid-2">
                    {(
                      [
                        ['neck_crew', 'Cuello Redondo', 'Limpia escote'],
                        ['neck_v', 'Cuello en V', 'Escote en pico'],
                        ['sleeves_short', 'Manga Corta', 'Recorta brazos'],
                        ['sleeves_none', 'Sin Mangas', 'Estilo Tank Top'],
                        ['crop_top', 'Crop Top', 'Acorta cintura'],
                        ['shorts', 'Shorts / Bermudas', 'Recorta piernas'],
                        ['ripped_knees', 'Jeans Rotos', 'Cortes en rodillas'],
                      ] as Array<[CutoutStyle, string, string]>
                    ).map(([id, title, sub]) => (
                      <button
                        key={id}
                        className="action-card"
                        onClick={() => handleApplyCutout(id)}
                      >
                        <span className="action-card-title">{title}</span>
                        <span className="action-card-sub">{sub}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="section-block">
                  <div className="section-title">
                    <span>Espejo Anatómico de Extremidades</span>
                  </div>
                  <div className="pill-grid-2">
                    <button
                      className="btn btn-amber"
                      onClick={() => handleMirrorLimb('right-to-left')}
                    >
                      Der. → Izq.
                    </button>
                    <button
                      className="btn btn-amber"
                      onClick={() => handleMirrorLimb('left-to-right')}
                    >
                      Izq. → Der.
                    </button>
                  </div>
                </div>
              </>
            )}

            {/* TAB 5: PAINT.NET ADJUSTMENTS, LAYER FX, STICKERS & MARKETING */}
            {leftTab === 'stickers' && (
              <>
                <div className="section-block">
                  <div className="section-title">
                    <span>Ajustes y Filtros (Paint.NET)</span>
                    <span className="ai-chip">
                      {hasSelectionMask ? 'Solo Selección' : 'Capa Activa'}
                    </span>
                  </div>
                  <p className="action-card-sub" style={{ margin: 0 }}>
                    {hasSelectionMask
                      ? 'Aplicando únicamente dentro de la zona seleccionada.'
                      : 'Tip: selecciona una zona (M/Q/W) si quieres ajustar solo un detalle.'}
                  </p>

                  <div className="slider-row">
                    <div className="slider-label">
                      <span>Brillo</span>
                      <strong>
                        {fxBrightness > 0 ? `+${fxBrightness}` : fxBrightness}
                      </strong>
                    </div>
                    <input
                      type="range"
                      min={-100}
                      max={100}
                      value={fxBrightness}
                      onChange={(e) => setFxBrightness(Number(e.target.value))}
                    />
                  </div>

                  <div className="slider-row">
                    <div className="slider-label">
                      <span>Contraste</span>
                      <strong>
                        {fxContrast > 0 ? `+${fxContrast}` : fxContrast}
                      </strong>
                    </div>
                    <input
                      type="range"
                      min={-100}
                      max={100}
                      value={fxContrast}
                      onChange={(e) => setFxContrast(Number(e.target.value))}
                    />
                  </div>

                  <button
                    className="btn btn-primary"
                    disabled={fxBrightness === 0 && fxContrast === 0}
                    onClick={() => handleApplyPaintNetFx('bc')}
                  >
                    <span>Aplicar Brillo / Contraste</span>
                  </button>

                  <div className="slider-row" style={{ marginTop: 4 }}>
                    <div className="slider-label">
                      <span>Desenfoque Gaussiano</span>
                      <strong>{fxBlurRadius}px</strong>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={8}
                      value={fxBlurRadius}
                      onChange={(e) => setFxBlurRadius(Number(e.target.value))}
                    />
                  </div>

                  <div className="slider-row">
                    <div className="slider-label">
                      <span>Enfocar / Realzar Arrugas</span>
                      <strong>{fxSharpenAmt}%</strong>
                    </div>
                    <input
                      type="range"
                      min={15}
                      max={100}
                      step={5}
                      value={fxSharpenAmt}
                      onChange={(e) => setFxSharpenAmt(Number(e.target.value))}
                    />
                  </div>

                  <div className="pill-grid-2">
                    <button
                      className="btn btn-ghost"
                      onClick={() => handleApplyPaintNetFx('blur')}
                    >
                      Desenfocar
                    </button>
                    <button
                      className="btn btn-amber"
                      onClick={() => handleApplyPaintNetFx('sharpen')}
                    >
                      Enfocar
                    </button>
                    <button
                      className="btn btn-ghost"
                      onClick={() => handleApplyPaintNetFx('autolevels')}
                      title="Ajuste automático de niveles de luz y contraste"
                    >
                      Auto-Niveles
                    </button>
                    <button
                      className="btn btn-ghost"
                      onClick={() => handleApplyPaintNetFx('smooth')}
                      title="Suaviza bordes pixelados alrededor de la prenda"
                    >
                      Suavizar Bordes
                    </button>
                  </div>
                </div>

                <div className="section-block">
                  <div className="section-title">
                    <span>Stickers Vectoriales (1 Clic)</span>
                    <Sticker size={12} />
                  </div>
                  <p className="action-card-sub">
                    Toman tus colores Principal y Secundario automáticamente. Arrástralos en el lienzo.
                  </p>
                  <div className="sticker-grid">
                    {BUILTIN_STICKERS.map((st) => (
                      <button
                        key={st.id}
                        className="sticker-card"
                        onClick={() => handleAddBuiltInSticker(st)}
                      >
                        <img
                          src={stickerToDataUrl(st, brushColor, secondaryColor)}
                          alt={st.name}
                          className="sticker-thumb"
                        />
                        <span className="action-card-title">{st.name}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="section-block">
                  <div className="section-title">
                    <span>Efectos de Capa Pro (Layer FX)</span>
                  </div>
                  <div className="pill-grid-2">
                    <button
                      className="action-card"
                      onClick={() => handleLayerFx('outline')}
                    >
                      <span className="action-card-title">Contorno Auto</span>
                      <span className="action-card-sub">Borde 2px color 2</span>
                    </button>
                    <button
                      className="action-card"
                      onClick={() => handleLayerFx('grunge')}
                    >
                      <span className="action-card-title">Vintage Grunge</span>
                      <span className="action-card-sub">Desgaste urbano</span>
                    </button>
                    <button
                      className="action-card"
                      onClick={() => handleLayerFx('shadow')}
                    >
                      <span className="action-card-title">Sombra Paralela</span>
                      <span className="action-card-sub">Profundidad 3D</span>
                    </button>
                    <button
                      className="action-card"
                      onClick={() => handleLayerFx('invert')}
                    >
                      <span className="action-card-title">Invertir Color</span>
                      <span className="action-card-sub">Negativo rápido</span>
                    </button>
                    <button
                      className="action-card"
                      onClick={() => handleLayerFx('flip')}
                    >
                      <span className="action-card-title">Voltear Caras</span>
                      <span className="action-card-sub">Espejo horizontal</span>
                    </button>
                    <button
                      className="action-card"
                      onClick={() => handleLayerFx('merge')}
                    >
                      <span className="action-card-title">
                        <Combine size={11} style={{ marginRight: 3 }} />
                        Combinar Todo
                      </span>
                      <span className="action-card-sub">Aplana capas</span>
                    </button>
                  </div>
                </div>

                <div className="section-block">
                  <div className="section-title">
                    <span>Protección y Marketing</span>
                  </div>
                  <button
                    className="btn btn-ghost"
                    onClick={handleExportWatermarkPNG}
                  >
                    <Shield size={13} />
                    <span>Preview Anti-Robo (Marca de Agua)</span>
                  </button>
                  <button
                    className="btn btn-amber"
                    onClick={handleExportPromoCard}
                  >
                    <Sparkles size={13} />
                    <span>Tarjeta Promo 1000×1000 HD</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </aside>

        {/* 3. CENTER 2D ROBLOX UV CANVAS EDITOR */}
        <CanvasEditor
          garment={garment}
          compositedCanvas={activeCompositeCanvas}
          activeLayer={activeLayer}
          textureVersion={textureVersion}
          tool={tool}
          brushColor={brushColor}
          secondaryColor={secondaryColor}
          brushSize={brushSize}
          brushOpacity={brushOpacity}
          brushStyle={brushStyle}
          wandTolerance={wandTolerance}
          fillWholeFace={fillWholeFace}
          lockToFace={lockToFace}
          mirrorTorso={mirrorTorso}
          syncLimbs={syncLimbs}
          showTemplate={showTemplate}
          showR15Lines={showR15Lines}
          showSeams={showSeams}
          seamMismatches={validation.seamMismatches}
          decals={currentGarmentState.decals}
          selectedDecalId={selectedDecalId}
          texts={currentGarmentState.texts}
          selectedTextId={selectedTextId}
          onSelectDecal={(id) => {
            setSelectedDecalId(id);
            if (id) setSelectedTextId(null);
          }}
          onUpdateDecal={(id, patch) => {
            setCurrentGarmentState((prev) => ({
              ...prev,
              decals: prev.decals.map((d) =>
                d.id === id ? { ...d, ...patch } : d
              ),
            }));
          }}
          onSelectText={(id) => {
            setSelectedTextId(id);
            if (id) setSelectedDecalId(null);
          }}
          onUpdateText={(id, patch) => {
            setCurrentGarmentState((prev) => ({
              ...prev,
              texts: prev.texts.map((t) =>
                t.id === id ? { ...t, ...patch } : t
              ),
            }));
          }}
          onAddTextAt={handleAddTextAt}
          onPickColor={(hex) => {
            handleSetPrimaryColor(hex);
            showToast(`Color capturado: ${hex.toUpperCase()}`);
          }}
          onBeginStroke={() => pushUndoSnapshot()}
          onCanvasMutated={recompositeAll}
          onNotify={showToast}
          onSelectionMaskChange={(mask) => {
            selectionMaskRef.current = mask;
            setHasSelectionMask(Boolean(mask));
          }}
          onToggleLockToFace={() => setLockToFace((v) => !v)}
          onToggleMirrorTorso={() => setMirrorTorso((v) => !v)}
          onToggleSyncLimbs={() => setSyncLimbs((v) => !v)}
          onToggleTemplate={() => setShowTemplate((v) => !v)}
          onToggleR15Lines={() => setShowR15Lines((v) => !v)}
          onToggleSeams={() => setShowSeams((v) => !v)}
        />

        {/* 4. RIGHT SIDEBAR: LIVE 3D AVATAR + LAYERS / VALIDATOR */}
        <aside className="right-sidebar">
          <Avatar3DPreview
            shirtCanvas={shirtCompositeRef.current}
            pantsCanvas={pantsCompositeRef.current}
            textureVersion={textureVersion}
            skinColor={skinColor}
            onSkinColorChange={setSkinColor}
            onCaptureReady={(fn) => {
              capture3DRef.current = fn;
            }}
            onCaptureSnapshot={handleExport3DSnapshot}
            onExportPromoCard={handleExportPromoCard}
          />

          <div className="right-bottom-section">
            <div className="sub-tabs">
              <button
                className={`sub-tab ${rightTab === 'layers' ? 'active' : ''}`}
                onClick={() => setRightTab('layers')}
              >
                <LayersIcon size={13} />
                <span>Capas ({currentGarmentState.layers.length})</span>
              </button>
              <button
                className={`sub-tab ${rightTab === 'validator' ? 'active' : ''}`}
                onClick={() => setRightTab('validator')}
              >
                <ShieldCheck size={13} />
                <span>Validador ({validation.score}%)</span>
              </button>
            </div>

            {/* LAYERS PANEL */}
            {rightTab === 'layers' && (
              <>
                <div className="layers-toolbar">
                  <div className="layer-props-row">
                    <button
                      className="btn btn-primary"
                      style={{ padding: '4px 9px', fontSize: 11 }}
                      onClick={addLayer}
                    >
                      <Plus size={12} /> Nueva
                    </button>
                    <button
                      className="icon-btn-sm"
                      title="Duplicar capa activa"
                      onClick={duplicateActiveLayer}
                    >
                      <Copy size={12} />
                    </button>
                    {activeLayer && (
                      <>
                        <select
                          className="select-input"
                          style={{ padding: '3px 6px', fontSize: 11, flex: 1 }}
                          value={activeLayer.blendMode}
                          onChange={(e) =>
                            updateLayerProp(activeLayer.id, {
                              blendMode: e.target.value as BlendMode,
                            })
                          }
                        >
                          <option value="source-over">Normal</option>
                          <option value="multiply">Multiplicar</option>
                          <option value="screen">Trama (Screen)</option>
                          <option value="overlay">Superponer</option>
                          <option value="soft-light">Luz Suave</option>
                        </select>
                        <button
                          className={`icon-btn-sm ${
                            activeLayer.clipToBelow ? 'active' : ''
                          }`}
                          title="Máscara de recorte (solo pinta sobre las capas inferiores)"
                          onClick={() =>
                            updateLayerProp(activeLayer.id, {
                              clipToBelow: !activeLayer.clipToBelow,
                            })
                          }
                        >
                          <CornerDownRight size={12} />
                        </button>
                      </>
                    )}
                  </div>

                  {activeLayer && (
                    <div className="layer-props-row">
                      <span className="mini-label">Opacidad</span>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.02}
                        value={activeLayer.opacity}
                        onChange={(e) =>
                          updateLayerProp(activeLayer.id, {
                            opacity: Number(e.target.value),
                          })
                        }
                      />
                      <span className="layer-meta">
                        {Math.round(activeLayer.opacity * 100)}%
                      </span>
                    </div>
                  )}
                </div>

                <div className="layers-list">
                  {[...currentGarmentState.layers].reverse().map((layer) => {
                    const isActive = layer.id === activeLayer?.id;
                    return (
                      <div
                        key={layer.id}
                        className={`layer-item ${isActive ? 'active' : ''}`}
                        onClick={() =>
                          setCurrentGarmentState((prev) => ({
                            ...prev,
                            activeLayerId: layer.id,
                          }))
                        }
                      >
                        {layer.clipToBelow && (
                          <CornerDownRight size={11} className="accent-icon" />
                        )}
                        <button
                          className="icon-btn-sm"
                          style={{ width: 22, height: 22 }}
                          onClick={(e) => {
                            e.stopPropagation();
                            updateLayerProp(layer.id, {
                              visible: !layer.visible,
                            });
                          }}
                          title="Mostrar/ocultar"
                        >
                          {layer.visible ? <Eye size={12} /> : <EyeOff size={12} />}
                        </button>
                        <span className="layer-name">{layer.name}</span>
                        <span className="layer-meta">
                          {layer.blendMode === 'multiply'
                            ? 'MUL'
                            : layer.blendMode === 'overlay'
                            ? 'OVL'
                            : ''}
                        </span>
                        <div className="layer-actions">
                          <button
                            className="icon-btn-sm"
                            style={{ width: 20, height: 20 }}
                            title="Subir capa"
                            onClick={(e) => {
                              e.stopPropagation();
                              moveLayer(layer.id, 'up');
                            }}
                          >
                            <ArrowUp size={11} />
                          </button>
                          <button
                            className="icon-btn-sm"
                            style={{ width: 20, height: 20 }}
                            title="Bajar capa"
                            onClick={(e) => {
                              e.stopPropagation();
                              moveLayer(layer.id, 'down');
                            }}
                          >
                            <ArrowDown size={11} />
                          </button>
                          <button
                            className="icon-btn-sm"
                            style={{ width: 20, height: 20 }}
                            title="Bloquear capa"
                            onClick={(e) => {
                              e.stopPropagation();
                              updateLayerProp(layer.id, { locked: !layer.locked });
                            }}
                          >
                            {layer.locked ? <Lock size={11} /> : <Unlock size={11} />}
                          </button>
                          <button
                            className="icon-btn-sm"
                            style={{ width: 20, height: 20, color: '#f87171' }}
                            title="Eliminar capa"
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteLayer(layer.id);
                            }}
                          >
                            <Trash2 size={11} />
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  {(currentGarmentState.texts.length > 0 ||
                    currentGarmentState.decals.length > 0) && (
                    <div
                      style={{
                        marginTop: 8,
                        paddingTop: 8,
                        borderTop: '1px solid var(--border-subtle)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 4,
                      }}
                    >
                      <span className="section-title">Textos y Calcomanías</span>
                      {currentGarmentState.texts.map((t) => (
                        <div
                          key={t.id}
                          className={`layer-item ${
                            selectedTextId === t.id ? 'active' : ''
                          }`}
                          onClick={() => {
                            setSelectedTextId(t.id);
                            setSelectedDecalId(null);
                            setTool('text');
                            setLeftTab('tool');
                          }}
                        >
                          <Type size={12} style={{ color: '#fbbf24' }} />
                          <span className="layer-name">"{t.text}"</span>
                        </div>
                      ))}
                      {currentGarmentState.decals.map((d) => (
                        <div
                          key={d.id}
                          className={`layer-item ${
                            selectedDecalId === d.id ? 'active' : ''
                          }`}
                          onClick={() => {
                            setSelectedDecalId(d.id);
                            setSelectedTextId(null);
                            setTool('decal');
                            setLeftTab('tool');
                          }}
                        >
                          <ImagePlus size={12} className="accent-icon" />
                          <span className="layer-name">{d.name}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}

            {/* ROBLOX UPLOAD VALIDATOR PANEL */}
            {rightTab === 'validator' && (
              <div className="validator-scroll">
                <div className="validator-summary-card">
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13 }}>
                      {validation.ready
                        ? 'Listo para Roblox Creator Hub'
                        : 'Requiere ajustes antes de subir'}
                    </div>
                    <div className="action-card-sub">
                      Análisis automático de 585×559, alfa y costuras
                    </div>
                  </div>
                  <span
                    className="validator-score-num"
                    style={{
                      color: validation.ready
                        ? '#34d399'
                        : validation.score >= 50
                        ? '#fbbf24'
                        : '#f87171',
                    }}
                  >
                    {validation.score}%
                  </span>
                </div>

                {validation.issues.map((issue) => (
                  <div key={issue.id} className={`issue-card ${issue.level}`}>
                    <div
                      className="issue-title"
                      style={{ display: 'flex', alignItems: 'center', gap: 6 }}
                    >
                      {issue.level === 'ok' && (
                        <CheckCircle2 size={13} color="#34d399" />
                      )}
                      {issue.level === 'warn' && (
                        <AlertTriangle size={13} color="#fbbf24" />
                      )}
                      {issue.level === 'error' && (
                        <XCircle size={13} color="#f87171" />
                      )}
                      <span>{issue.title}</span>
                    </div>
                    <p className="issue-detail">{issue.detail}</p>
                    {issue.fixAction === 'clean-deadspace' && (
                      <button
                        className="btn btn-amber"
                        style={{ alignSelf: 'flex-start', marginTop: 4 }}
                        onClick={handleCleanDeadSpaceAll}
                      >
                        Limpiar Zona Muerta Ahora
                      </button>
                    )}
                  </div>
                ))}

                <div className="issue-card" style={{ marginTop: 4 }}>
                  <div className="issue-title">¿Cómo subirlo a Roblox?</div>
                  <p className="issue-detail">
                    1. Haz clic en <strong>Exportar PNG</strong> (genera 585×559 transparente).
                    <br />
                    2. Entra a <strong>create.roblox.com</strong> → Avatar Items → Classics.
                    <br />
                    3. Sube el PNG como{' '}
                    <strong>
                      {garment === 'shirt' ? 'Classic Shirt' : 'Classic Pants'}
                    </strong>
                    .
                  </p>
                </div>
              </div>
            )}
          </div>
        </aside>
      </main>

      {/* PRESETS GALLERY MODAL */}
      {showPresetsModal && (
        <div
          className="modal-backdrop"
          onClick={() => setShowPresetsModal(false)}
        >
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Galería de Plantillas Editables</h2>
              <button
                className="icon-btn-sm"
                onClick={() => setShowPresetsModal(false)}
              >
                <X size={15} />
              </button>
            </div>
            <div className="modal-content">
              <p className="action-card-sub" style={{ fontSize: 12 }}>
                Elige un outfit base completo (Camisa + Pantalón con capas editables y sombreado automático) o inicia un lienzo en blanco 585×559.
              </p>
              <div className="preset-grid">
                {OUTFIT_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    className="preset-card"
                    onClick={() => loadPreset(p.id)}
                  >
                    <span className="preset-tag">{p.category}</span>
                    <span className="preset-name">{p.name}</span>
                    <span className="preset-desc">{p.description}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MCP CONNECTION MODAL */}
      {showMcpModal && (
        <div
          className="modal-backdrop"
          onClick={() => setShowMcpModal(false)}
        >
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Plug size={16} className="accent-icon" />
                <h2>Conectar IA vía MCP (BloxAtelier Local Bridge)</h2>
              </div>
              <button
                className="icon-btn-sm"
                onClick={() => setShowMcpModal(false)}
              >
                <X size={15} />
              </button>
            </div>
            <div className="modal-content">
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  flexWrap: 'wrap',
                }}
              >
                <div
                  className={`mcp-status-pill ${
                    mcpInfo?.running ? 'live' : 'offline'
                  }`}
                >
                  <span
                    className={`mcp-dot ${mcpInfo?.running ? 'live' : ''}`}
                  />
                  <span>
                    {mcpInfo?.running
                      ? `Puente MCP Local Activo · ${mcpInfo.url}`
                      : 'Modo Navegador · Abre el .exe de PC para activar 127.0.0.1:47821'}
                  </span>
                </div>
                <button
                  className="btn btn-primary"
                  onClick={handleCopyMcpConfig}
                >
                  {mcpCopied ? <Check size={14} /> : <Copy size={14} />}
                  <span>
                    {mcpCopied ? 'Config Copiada ✓' : 'Copiar Config MCP (JSON)'}
                  </span>
                </button>
              </div>

              <p className="action-card-sub" style={{ fontSize: 12, margin: 0 }}>
                Conecta <strong>Antigravity Desktop</strong>,{' '}
                <strong>Claude Desktop</strong> o <strong>Cursor</strong> en tu
                PC directamente a esta ventana de BloxAtelier Studio para que la
                IA vea tus previews 2D/3D en vivo, cree outfits R6 limpios y
                dibuje detalles pixel a pixel sin errores.
              </p>

              <pre className="mcp-code-box">{mcpConfigJson}</pre>

              <div className="mcp-tools-grid">
                <div className="mcp-tool-pill">
                  <code>get_studio_state</code>
                  <span>Lee capas, colores, UV y puntaje del validador</span>
                </div>
                <div className="mcp-tool-pill">
                  <code>capture_previews</code>
                  <span>Envía capturas PNG del lienzo 2D y del Avatar 3D</span>
                </div>
                <div className="mcp-tool-pill">
                  <code>apply_clean_r6_blueprint</code>
                  <span>Sintetiza Camisa + Pantalón R6 limpios al instante</span>
                </div>
                <div className="mcp-tool-pill">
                  <code>draw_vector_layer</code>
                  <span>Pinta trazos, encaje, recortes y detalles por capa</span>
                </div>
                <div className="mcp-tool-pill">
                  <code>set_studio_options</code>
                  <span>Cambia prenda, tono de piel, colores y limpia zonas</span>
                </div>
                <div className="mcp-tool-pill">
                  <code>export_roblox_png</code>
                  <span>Exporta el PNG final 585×559 listo para Roblox</span>
                </div>
              </div>

              <ol className="mcp-steps-list">
                <li>
                  Mantén abierto <strong>BloxAtelier Studio (.exe)</strong> en
                  tu PC (el puente local arranca automáticamente en{' '}
                  <code>127.0.0.1:47821</code>).
                </li>
                <li>
                  Haz clic en <strong>Copiar Config MCP (JSON)</strong> y pégala
                  en la configuración de servidores MCP de Antigravity Desktop,
                  Claude Desktop o Cursor (requiere Node.js en tu PC).
                </li>
                <li>
                  Pídele a tu IA local: <em>"Usa BloxAtelier MCP para ver mi
                  camisa actual y perfeccionar el encaje y sombreado R6"</em>.
                </li>
              </ol>
            </div>
          </div>
        </div>
      )}

      {/* PAINT.NET (.PDN) MULTI-MESH EXPORT MODAL */}
      {showPdnModal && (
        <div
          className="modal-backdrop"
          onClick={() => !exportingPdn && setShowPdnModal(false)}
        >
          <div
            className="modal-box pdn-modal-box"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <LayersIcon size={16} className="accent-icon" />
                <h2>Exportar a Paint.NET (.pdn) en Varias Mallas</h2>
              </div>
              <button
                className="icon-btn-sm"
                onClick={() => !exportingPdn && setShowPdnModal(false)}
              >
                <X size={15} />
              </button>
            </div>

            <div className="modal-content">
              <p className="action-card-sub" style={{ fontSize: 12, margin: 0 }}>
                Genera un archivo <strong>.pdn nativo de Paint.NET</strong> (585×559 con compresión lossless) que conserva cada malla, capa, opacidad y modo de fusión listos para seguir editando en Paint.NET.
              </p>

              {/* Split Mode Cards */}
              <div className="pdn-mode-grid">
                <button
                  type="button"
                  className={`pdn-mode-card ${pdnExportMode === 'body_parts_per_layer' ? 'active' : ''}`}
                  onClick={() => setPdnExportMode('body_parts_per_layer')}
                >
                  <div className="pdn-mode-title">
                    <span>Mallas por Parte × Capa</span>
                    <span className="pdn-badge rec">Recomendado</span>
                  </div>
                  <p>
                    Divide cada capa (Cuerpo 3D, Ropa, Sombreado) en mallas separadas de <strong>Torso</strong>, <strong>Brazo/Pierna Der.</strong> e <strong>Izq.</strong>
                  </p>
                </button>

                <button
                  type="button"
                  className={`pdn-mode-card ${pdnExportMode === 'uv_faces_18' ? 'active' : ''}`}
                  onClick={() => setPdnExportMode('uv_faces_18')}
                >
                  <div className="pdn-mode-title">
                    <span>18 Mallas Individuales (Caras UV)</span>
                    <span className="pdn-badge">18 capas</span>
                  </div>
                  <p>
                    Cada cara del template Roblox (<strong>Frente, Espalda, Der, Izq, Arriba, Abajo</strong> de torso y extremidades) en su propia capa independiente.
                  </p>
                </button>

                <button
                  type="button"
                  className={`pdn-mode-card ${pdnExportMode === 'body_parts_merged' ? 'active' : ''}`}
                  onClick={() => setPdnExportMode('body_parts_merged')}
                >
                  <div className="pdn-mode-title">
                    <span>3 Mallas Combinadas</span>
                    <span className="pdn-badge">3 capas</span>
                  </div>
                  <p>
                    Combina la prenda limpia y la separa en 3 mallas principales: <strong>Torso</strong>, <strong>Extremidad Der.</strong> y <strong>Extremidad Izq.</strong>
                  </p>
                </button>

                <button
                  type="button"
                  className={`pdn-mode-card ${pdnExportMode === 'project_layers' ? 'active' : ''}`}
                  onClick={() => setPdnExportMode('project_layers')}
                >
                  <div className="pdn-mode-title">
                    <span>Capas del Proyecto (Originales)</span>
                    <span className="pdn-badge">{currentGarmentState.layers.length} capas</span>
                  </div>
                  <p>
                    Exporta exactamente tus capas actuales (Cuerpo 3D, Ropa 2D, Rasgos, Sombreado) sin dividir las partes UV.
                  </p>
                </button>
              </div>

              {/* Options + Target */}
              <div className="pdn-options-grid">
                <div className="pdn-options-col">
                  <label className="ai-check-row">
                    <input
                      type="checkbox"
                      checked={pdnIncludeUvGuide}
                      onChange={(e) => setPdnIncludeUvGuide(e.target.checked)}
                    />
                    <span>Incluir capa <strong>Malla UV Roblox 585×559 (Guía)</strong> arriba</span>
                  </label>
                  {pdnIncludeUvGuide && (
                    <label className="ai-check-row" style={{ paddingLeft: 18 }}>
                      <input
                        type="checkbox"
                        checked={pdnUvGuideVisible}
                        onChange={(e) => setPdnUvGuideVisible(e.target.checked)}
                      />
                      <span>Dejar la Malla UV visible al abrir en Paint.NET</span>
                    </label>
                  )}
                  <label className="ai-check-row">
                    <input
                      type="checkbox"
                      checked={pdnIncludeDeadSpaceMask}
                      onChange={(e) => setPdnIncludeDeadSpaceMask(e.target.checked)}
                    />
                    <span>Incluir capa <strong>Máscara de Zona Muerta</strong> (oculta por defecto)</span>
                  </label>
                  {pdnExportMode !== 'project_layers' && (
                    <label className="ai-check-row">
                      <input
                        type="checkbox"
                        checked={pdnSkipEmptyMeshes}
                        onChange={(e) => setPdnSkipEmptyMeshes(e.target.checked)}
                      />
                      <span>Omitir mallas completamente vacías / transparentes</span>
                    </label>
                  )}
                </div>

                <div className="pdn-target-col">
                  <div className="pdn-sub-label">¿Qué prendas exportar?</div>
                  <div className="segmented" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                    <button
                      type="button"
                      className={`seg-btn ${pdnExportTarget === 'current' ? 'active' : ''}`}
                      onClick={() => setPdnExportTarget('current')}
                    >
                      Solo {garment === 'shirt' ? 'Camisa' : 'Pantalón'} (.pdn)
                    </button>
                    <button
                      type="button"
                      className={`seg-btn ${pdnExportTarget === 'both' ? 'active' : ''}`}
                      onClick={() => setPdnExportTarget('both')}
                    >
                      Set Completo (2 .pdn)
                    </button>
                  </div>
                </div>
              </div>

              {/* Live Layer Preview List (top-to-bottom as shown in Paint.NET Layers panel) */}
              <div className="pdn-preview-box">
                <div className="pdn-preview-head">
                  <span>
                    Capas / Mallas dentro del .pdn ({garment === 'shirt' ? 'Camisa' : 'Pantalón'})
                  </span>
                  <strong>{pdnPreviewSummary.length} capas</strong>
                </div>
                <div className="pdn-preview-list">
                  {[...pdnPreviewSummary].reverse().map((item, idx) => (
                    <div key={`${item.name}-${idx}`} className="pdn-preview-row">
                      <span className={`pdn-tag ${item.tag}`}>{item.tag.toUpperCase()}</span>
                      <span className="pdn-layer-name">{item.name}</span>
                      <span className="pdn-layer-meta">
                        {item.blendMode} · {Math.round((item.opacity / 255) * 100)}%
                        {!item.visible ? ' · Oculta' : ''}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="pdn-modal-footer">
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={exportingPdn}
                  onClick={() => setShowPdnModal(false)}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={exportingPdn}
                  onClick={handleExportPDN}
                >
                  <Download size={14} />
                  <span>
                    {exportingPdn
                      ? 'Generando .pdn...'
                      : pdnExportTarget === 'both'
                      ? 'Exportar Camisa + Pantalón (.pdn)'
                      : `Exportar ${garment === 'shirt' ? 'Camisa' : 'Pantalón'} (.pdn)`}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TOAST FEEDBACK */}
      {toastMsg && (
        <div className="studio-toast" role="status">
          <Sparkles size={14} className="accent-icon" />
          <span>{toastMsg}</span>
        </div>
      )}
    </div>
  );
}
