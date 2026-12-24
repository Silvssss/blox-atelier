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
import { OUTFIT_PRESETS } from './engine/presets';
import { validateGarmentCanvas } from './engine/validator';
import {
  applyHslShiftToCanvas,
  CURATED_PALETTES,
  getColorHarmonies,
  removeSolidBackgroundFromImage,
} from './engine/colorUtils';
import { UV_FACE_MAP, UV_FACES } from './engine/robloxUV';
import { CanvasEditor } from './components/CanvasEditor';
import { Avatar3DPreview } from './components/Avatar3DPreview';
import {
  exportCanvasPNG,
  exportDataUrlPNG,
  parseBloxProjectJSON,
  saveBloxProject,
} from './utils/fileIO';

type LeftTab = 'tool' | 'generator' | 'details' | 'presets';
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

export default function App() {
  // Initial default outfit so the 3D avatar looks awesome immediately
  const initialOutfit = useMemo(() => OUTFIT_PRESETS[0].build(), []);

  const [projectName, setProjectName] = useState('Cyber Streetwear 01');
  const [garment, setGarment] = useState<GarmentType>('shirt');
  const [shirtState, setShirtState] = useState<GarmentState>(initialOutfit.shirt);
  const [pantsState, setPantsState] = useState<GarmentState>(initialOutfit.pants);

  // Composited 585x559 offscreen canvases for live 2D display, 3D preview & validation
  const shirtCompositeRef = useRef<HTMLCanvasElement>(createBlankCanvas());
  const pantsCompositeRef = useRef<HTMLCanvasElement>(createBlankCanvas());
  const capture3DRef = useRef<(() => string) | null>(null);
  const fileOpenInputRef = useRef<HTMLInputElement>(null);
  const decalInputRef = useRef<HTMLInputElement>(null);

  const [textureVersion, setTextureVersion] = useState(0);

  // Tool & Painting State
  const [tool, setTool] = useState<ToolId>('brush');
  const [brushColor, setBrushColor] = useState('#0ea5e9');
  const [secondaryColor, setSecondaryColor] = useState('#f8fafc');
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

  // Panel Tabs & Modals
  const [leftTab, setLeftTab] = useState<LeftTab>('tool');
  const [rightTab, setRightTab] = useState<RightTab>('layers');
  const [showPresetsModal, setShowPresetsModal] = useState(false);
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

  // Re-composite canvases whenever state or raster contents mutate
  const recompositeAll = useCallback(() => {
    compositeGarment(
      shirtCompositeRef.current,
      shirtState.layers,
      shirtState.decals,
      shirtState.texts,
      { onDecalLoad: () => setTextureVersion((v) => v + 1) }
    );
    compositeGarment(
      pantsCompositeRef.current,
      pantsState.layers,
      pantsState.decals,
      pantsState.texts,
      { onDecalLoad: () => setTextureVersion((v) => v + 1) }
    );
    setTextureVersion((v) => v + 1);
  }, [shirtState, pantsState]);

  useEffect(() => {
    recompositeAll();
  }, [recompositeAll]);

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

  const handleExport3DSnapshot = useCallback(async () => {
    if (!capture3DRef.current) return;
    const dataUrl = capture3DRef.current();
    const safeName = `${projectName.replace(/[^a-zA-Z0-9_-]/g, '_') || 'roblox'}_miniatura3D.png`;
    const res = await exportDataUrlPNG(safeName, dataUrl);
    if (res !== 'canceled') {
      showToast('Miniatura 3D guardada como PNG');
    }
  }, [projectName, showToast]);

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
        else if (action === 'export-png') handleExportPNG();
        else if (action === 'export-3d') handleExport3DSnapshot();
        else if (action === 'undo') handleUndo();
        else if (action === 'redo') handleRedo();
        else if (action === 'clean-deadspace') handleCleanDeadSpaceAll();
      });
    }

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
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
        l: 'line',
        r: 'rect',
        o: 'ellipse',
        d: 'gradient',
        t: 'text',
        v: 'decal',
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
    handleExport3DSnapshot,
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

  // Special Generators Actions
  const handleAddShading = (style: ShadingStyle) => {
    pushUndoSnapshot();
    const shading = generateShadingLayer(style, shadingIntensity);
    setCurrentGarmentState((prev) => ({
      ...prev,
      layers: [...prev.layers, shading],
      activeLayerId: shading.id,
    }));
    showToast(`Capa de sombreado (${style}) agregada en modo Multiplicar`);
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

  const harmonies = useMemo(() => getColorHarmonies(brushColor), [brushColor]);

  const canUndo = historyRef.current[garment].undo.length > 0 && historyTick >= 0;
  const canRedo = historyRef.current[garment].redo.length > 0 && historyTick >= 0;

  return (
    <div className="studio-shell">
      {/* Hidden file inputs for browser fallback & decals */}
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

      {/* ================= TOP STUDIO HEADER ================= */}
      <header className="studio-header">
        <div className="brand-cluster">
          <div className="brand-logo">BA</div>
          <div className="brand-title-wrap">
            <h1 className="brand-title">
              BloxAtelier Studio
              <span className="tag-pill">PC</span>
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
            <span>Camisa (Shirt)</span>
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
            <span>Pantalón (Pants)</span>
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
            <span>Roblox {validation.score}%</span>
          </button>

          <button className="btn btn-primary" onClick={handleExportPNG}>
            <Download size={14} />
            <span>Exportar PNG</span>
          </button>
        </div>
      </header>

      {/* ================= MAIN 3-COLUMN WORKSPACE ================= */}
      <main className="studio-body">
        {/* 1. LEFT TOOL RAIL */}
        <aside className="tool-rail" aria-label="Herramientas de dibujo">
          {(
            [
              ['brush', Brush, 'Pincel (B)'],
              ['eraser', Eraser, 'Borrador (E)'],
              ['fill', PaintBucket, 'Bote de Pintura (G)'],
              ['eyedropper', Pipette, 'Cuentagotas (I)'],
              ['line', Minus, 'Línea Recta (L)'],
              ['rect', Square, 'Rectángulo (R)'],
              ['ellipse', Circle, 'Elipse / Círculo (O)'],
              ['gradient', Blend, 'Degradado (D)'],
              ['text', Type, 'Texto Vectorial (T)'],
              ['decal', ImagePlus, 'Calcomanías / Logos (V)'],
            ] as Array<[ToolId, React.ElementType, string]>
          ).map(([id, Icon, label]) => (
            <button
              key={id}
              className={`tool-btn ${tool === id ? 'active' : ''}`}
              title={label}
              onClick={() => {
                setTool(id);
                setLeftTab('tool');
              }}
            >
              <Icon size={17} />
            </button>
          ))}

          <div className="tool-divider" />

          {/* Primary / Secondary Color Swatches */}
          <div className="color-well-stack" title="Color Principal / Secundario">
            <label
              className="color-swatch-main"
              style={{ backgroundColor: brushColor }}
              title="Color principal"
            >
              <input
                type="color"
                value={brushColor}
                onChange={(e) => setBrushColor(e.target.value)}
              />
            </label>
            <label
              className="color-swatch-sec"
              style={{ backgroundColor: secondaryColor }}
              title="Color secundario (degradados / estampas)"
            >
              <input
                type="color"
                value={secondaryColor}
                onChange={(e) => setSecondaryColor(e.target.value)}
              />
            </label>
          </div>
          <button
            className="icon-btn-sm"
            style={{ marginTop: 4 }}
            title="Intercambiar colores"
            onClick={() => {
              const tmp = brushColor;
              setBrushColor(secondaryColor);
              setSecondaryColor(tmp);
            }}
          >
            <FlipHorizontal2 size={12} />
          </button>
        </aside>

        {/* 2. LEFT SPECIAL STUDIO DRAWER */}
        <aside className="left-drawer">
          <div className="drawer-tabs">
            <button
              className={`drawer-tab ${leftTab === 'tool' ? 'active' : ''}`}
              onClick={() => setLeftTab('tool')}
            >
              <Sliders size={14} />
              <span>Ajustes</span>
            </button>
            <button
              className={`drawer-tab ${leftTab === 'generator' ? 'active' : ''}`}
              onClick={() => setLeftTab('generator')}
            >
              <Sparkles size={14} />
              <span>Telas</span>
            </button>
            <button
              className={`drawer-tab ${leftTab === 'details' ? 'active' : ''}`}
              onClick={() => setLeftTab('details')}
            >
              <Scissors size={14} />
              <span>Detalles</span>
            </button>
            <button
              className={`drawer-tab ${leftTab === 'presets' ? 'active' : ''}`}
              onClick={() => setLeftTab('presets')}
            >
              <LayoutGrid size={14} />
              <span>Outfits</span>
            </button>
          </div>

          <div className="drawer-scroll">
            {/* TAB 1: TOOL PROPERTIES, TEXT, DECALS, COLOR HARMONIES & HSL RECOLOR */}
            {leftTab === 'tool' && (
              <>
                {/* Decal Controls */}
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
                        Sube un logo o haz clic sobre una calcomanía en el lienzo para moverla o redimensionarla desde su esquina.
                      </p>
                    )}
                  </div>
                )}

                {/* Text Controls */}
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
                        Haz clic en cualquier cara del lienzo (por ejemplo Torso Frente o Espalda) para añadir texto editable, o haz clic en un texto existente para moverlo.
                      </p>
                    )}
                  </div>
                )}

                {/* Brush / Drawing Tool Settings */}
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

                {/* Color Harmony Studio */}
                <div className="section-block">
                  <div className="section-title">
                    <span>Armonías de Color</span>
                    <Palette size={12} />
                  </div>
                  <div className="slider-label">
                    <span>Complementarios y Tonos</span>
                  </div>
                  <div className="palette-row">
                    {[...harmonies.complementary, ...harmonies.shades].map(
                      (hex, idx) => (
                        <button
                          key={`${hex}-${idx}`}
                          className={`swatch-btn ${
                            brushColor.toLowerCase() === hex.toLowerCase()
                              ? 'active'
                              : ''
                          }`}
                          style={{ backgroundColor: hex }}
                          title={hex}
                          onClick={() => setBrushColor(hex)}
                        />
                      )
                    )}
                  </div>

                  {CURATED_PALETTES.slice(0, 3).map((pal) => (
                    <div key={pal.name} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <span className="action-card-sub">{pal.name}</span>
                      <div className="palette-row">
                        {pal.colors.map((hex) => (
                          <button
                            key={hex}
                            className={`swatch-btn ${
                              brushColor.toLowerCase() === hex.toLowerCase()
                                ? 'active'
                                : ''
                            }`}
                            style={{ backgroundColor: hex }}
                            title={hex}
                            onClick={() => setBrushColor(hex)}
                          />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Global HSL Quick Recolor */}
                <div className="section-block">
                  <div className="section-title">
                    <span>Recolorear Capa (Variantes HSL)</span>
                  </div>
                  <div className="slider-row">
                    <div className="slider-label">
                      <span>Tono (Hue)</span>
                      <strong>{hslHue}°</strong>
                    </div>
                    <input
                      type="range"
                      min={-180}
                      max={180}
                      value={hslHue}
                      onChange={(e) => setHslHue(Number(e.target.value))}
                    />
                  </div>
                  <div className="slider-row">
                    <div className="slider-label">
                      <span>Saturación</span>
                      <strong>{hslSat}%</strong>
                    </div>
                    <input
                      type="range"
                      min={-60}
                      max={60}
                      value={hslSat}
                      onChange={(e) => setHslSat(Number(e.target.value))}
                    />
                  </div>
                  <div className="slider-row">
                    <div className="slider-label">
                      <span>Brillo</span>
                      <strong>{hslLight}%</strong>
                    </div>
                    <input
                      type="range"
                      min={-40}
                      max={40}
                      value={hslLight}
                      onChange={(e) => setHslLight(Number(e.target.value))}
                    />
                  </div>
                  <button
                    className="btn btn-amber"
                    onClick={handleApplyHslRecolor}
                    disabled={hslHue === 0 && hslSat === 0 && hslLight === 0}
                  >
                    <Wand2 size={13} />
                    <span>Aplicar Variante de Color</span>
                  </button>
                </div>
              </>
            )}

            {/* TAB 2: PROCEDURAL FABRIC & AUTO-SHADING GENERATORS */}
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

            {/* TAB 3: SMART STAMPS, SILHOUETTE CUTOUTS & LIMB MIRRORING */}
            {leftTab === 'details' && (
              <>
                <div className="section-block">
                  <div className="section-title">
                    <span>Estampas Anatómicas (1 Clic)</span>
                  </div>
                  <p className="action-card-sub">
                    Usa tu color principal y secundario para añadir detalles exactos a la plantilla.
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
                        ['belt_buckle', 'Cinturón + Hebilla', 'Cintura completa'],
                        ['jeans_pockets', 'Bolsillos Jeans', 'Frente, atrás, remaches'],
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

            {/* TAB 4: STARTER OUTFITS */}
            {leftTab === 'presets' && (
              <div className="section-block">
                <div className="section-title">
                  <span>Outfits Completos Editables</span>
                </div>
                <p className="action-card-sub">
                  Cada plantilla incluye camisa y pantalón con capas separadas listas para personalizar.
                </p>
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
            setBrushColor(hex);
            showToast(`Color capturado: ${hex}`);
          }}
          onBeginStroke={() => pushUndoSnapshot()}
          onCanvasMutated={recompositeAll}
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
                  {/* Show top-to-bottom like Photoshop */}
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

                  {/* Vector Texts & Decals Quick List */}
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
                    3. Sube el PNG como <strong>{garment === 'shirt' ? 'Classic Shirt' : 'Classic Pants'}</strong>.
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
