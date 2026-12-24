import React, { useEffect, useRef, useState } from 'react';
import {
  ZoomIn,
  ZoomOut,
  Maximize2,
  Grid,
  Crosshair,
  FlipHorizontal,
  Link2,
  Lock,
  Unlock,
  AlertTriangle,
} from 'lucide-react';
import {
  BrushStyle,
  DecalItem,
  GarmentType,
  Layer,
  SeamMismatch,
  TextOverlayItem,
  ToolId,
  UVFace,
} from '../types';
import {
  drawTemplateOverlay,
  getFaceAtPoint,
  getFaceLabel,
  getLimbMirroredPointForFace,
  getTorsoMirroredPointForFace,
  TEMPLATE_HEIGHT,
  TEMPLATE_WIDTH,
  UV_FACE_MAP,
} from '../engine/robloxUV';
import {
  drawBrushSegment,
  floodFillLayer,
} from '../engine/layerEngine';
import { rgbToHex } from '../engine/colorUtils';

interface CanvasEditorProps {
  garment: GarmentType;
  compositedCanvas: HTMLCanvasElement;
  activeLayer: Layer | undefined;
  textureVersion: number;
  tool: ToolId;
  brushColor: string;
  secondaryColor: string;
  brushSize: number;
  brushOpacity: number;
  brushStyle: BrushStyle;
  fillWholeFace: boolean;
  lockToFace: boolean;
  mirrorTorso: boolean;
  syncLimbs: boolean;
  showTemplate: boolean;
  showR15Lines: boolean;
  showSeams: boolean;
  seamMismatches: SeamMismatch[];
  decals: DecalItem[];
  selectedDecalId: string | null;
  texts: TextOverlayItem[];
  selectedTextId: string | null;
  onSelectDecal: (id: string | null) => void;
  onUpdateDecal: (id: string, patch: Partial<DecalItem>) => void;
  onSelectText: (id: string | null) => void;
  onUpdateText: (id: string, patch: Partial<TextOverlayItem>) => void;
  onAddTextAt: (x: number, y: number, faceId: string | null) => void;
  onPickColor: (hex: string) => void;
  onBeginStroke: () => void;
  onCanvasMutated: () => void;
  onToggleLockToFace: () => void;
  onToggleMirrorTorso: () => void;
  onToggleSyncLimbs: () => void;
  onToggleTemplate: () => void;
  onToggleR15Lines: () => void;
  onToggleSeams: () => void;
}

export const CanvasEditor: React.FC<CanvasEditorProps> = ({
  garment,
  compositedCanvas,
  activeLayer,
  textureVersion,
  tool,
  brushColor,
  secondaryColor,
  brushSize,
  brushOpacity,
  brushStyle,
  fillWholeFace,
  lockToFace,
  mirrorTorso,
  syncLimbs,
  showTemplate,
  showR15Lines,
  showSeams,
  seamMismatches,
  decals,
  selectedDecalId,
  texts,
  selectedTextId,
  onSelectDecal,
  onUpdateDecal,
  onSelectText,
  onUpdateText,
  onAddTextAt,
  onPickColor,
  onBeginStroke,
  onCanvasMutated,
  onToggleLockToFace,
  onToggleMirrorTorso,
  onToggleSyncLimbs,
  onToggleTemplate,
  onToggleR15Lines,
  onToggleSeams,
}) => {
  const stageRef = useRef<HTMLDivElement>(null);
  const displayCanvasRef = useRef<HTMLCanvasElement>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null);
  const shapePreviewCanvasRef = useRef<HTMLCanvasElement>(null);

  const [zoom, setZoom] = useState(1.15);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [showPixelGrid, setShowPixelGrid] = useState(false);
  const [hoveredFace, setHoveredFace] = useState<UVFace | null>(null);
  const [cursorPos, setCursorPos] = useState<{ x: number; y: number } | null>(null);
  const [spacePressed, setSpacePressed] = useState(false);

  const interactionRef = useRef<{
    mode: 'none' | 'pan' | 'draw' | 'shape' | 'drag-decal' | 'resize-decal' | 'drag-text';
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    panStartX: number;
    panStartY: number;
    strokeClipFace: UVFace | null;
    itemOrigX: number;
    itemOrigY: number;
    itemOrigW: number;
    itemOrigH: number;
    activeItemId: string | null;
  }>({
    mode: 'none',
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    panStartX: 0,
    panStartY: 0,
    strokeClipFace: null,
    itemOrigX: 0,
    itemOrigY: 0,
    itemOrigW: 0,
    itemOrigH: 0,
    activeItemId: null,
  });

  // Auto-fit zoom on mount
  const fitToStage = () => {
    const el = stageRef.current;
    if (!el) return;
    const pad = 42;
    const scaleX = (el.clientWidth - pad) / TEMPLATE_WIDTH;
    const scaleY = (el.clientHeight - pad) / TEMPLATE_HEIGHT;
    const best = Math.max(0.6, Math.min(2.2, Math.min(scaleX, scaleY)));
    setZoom(Number(best.toFixed(2)));
    setPan({ x: 0, y: 0 });
  };

  useEffect(() => {
    fitToStage();
  }, []);

  // Spacebar panning support
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (
        e.code === 'Space' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        setSpacePressed(true);
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePressed(false);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  // Blit composited canvas into display canvas
  useEffect(() => {
    const c = displayCanvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, TEMPLATE_WIDTH, TEMPLATE_HEIGHT);
    ctx.drawImage(compositedCanvas, 0, 0);
  }, [compositedCanvas, textureVersion]);

  // Render UV Template Overlay + Seam Mismatches + Selected Decal/Text handles
  useEffect(() => {
    const c = overlayCanvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;

    if (showTemplate) {
      drawTemplateOverlay(ctx, garment, {
        showDeadSpaceShade: true,
        showLabels: true,
        showR15Lines,
        hoveredFaceId: hoveredFace?.id ?? null,
        lockedFaceId: lockToFace ? hoveredFace?.id ?? null : null,
      });
    } else {
      ctx.clearRect(0, 0, TEMPLATE_WIDTH, TEMPLATE_HEIGHT);
    }

    // Symmetry center axis indicator on torso front & back
    if (mirrorTorso) {
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
      ctx.lineWidth = 1.2;
      for (const id of ['torso_front', 'torso_back']) {
        const f = UV_FACE_MAP[id];
        ctx.beginPath();
        ctx.moveTo(f.x + f.w / 2, f.y);
        ctx.lineTo(f.x + f.w / 2, f.y + f.h);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Seam Mismatches highlight in bright crimson red
    if (showSeams && seamMismatches.length > 0) {
      ctx.save();
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 3;
      ctx.shadowColor = 'rgba(239, 68, 68, 0.85)';
      ctx.shadowBlur = 6;
      for (const m of seamMismatches) {
        ctx.beginPath();
        ctx.moveTo(m.x1, m.y1);
        ctx.lineTo(m.x2, m.y2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Pixel grid when zoomed in >= 3.5x or toggled
    if (showPixelGrid && zoom >= 2.2) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.lineWidth = 0.5;
      for (let x = 0; x <= TEMPLATE_WIDTH; x += 4) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, TEMPLATE_HEIGHT);
        ctx.stroke();
      }
      for (let y = 0; y <= TEMPLATE_HEIGHT; y += 4) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(TEMPLATE_WIDTH, y);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Selected Decal bounding box + corner resize handle
    if (selectedDecalId) {
      const d = decals.find((item) => item.id === selectedDecalId);
      if (d) {
        ctx.save();
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 3]);
        ctx.strokeRect(d.x, d.y, d.w, d.h);
        ctx.setLineDash([]);
        // Bottom-right resize handle
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(d.x + d.w - 5, d.y + d.h - 5, 10, 10);
        ctx.strokeStyle = '#0f172a';
        ctx.strokeRect(d.x + d.w - 5, d.y + d.h - 5, 10, 10);
        ctx.restore();
      }
    }

    // Selected Text anchor box
    if (selectedTextId) {
      const t = texts.find((item) => item.id === selectedTextId);
      if (t) {
        ctx.save();
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 3]);
        const estW = Math.max(36, t.text.length * t.fontSize * 0.62);
        const estH = t.fontSize * 1.2;
        ctx.strokeRect(t.x - estW / 2, t.y - estH / 2, estW, estH);
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.arc(t.x, t.y, 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }, [
    garment,
    showTemplate,
    showR15Lines,
    showSeams,
    seamMismatches,
    hoveredFace,
    lockToFace,
    mirrorTorso,
    showPixelGrid,
    zoom,
    decals,
    selectedDecalId,
    texts,
    selectedTextId,
  ]);

  // Convert client mouse position -> 585x559 canvas pixel coordinates
  const clientToCanvas = (clientX: number, clientY: number) => {
    const c = displayCanvasRef.current;
    if (!c) return { x: 0, y: 0 };
    const rect = c.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * TEMPLATE_WIDTH;
    const y = ((clientY - rect.top) / rect.height) * TEMPLATE_HEIGHT;
    return { x, y };
  };

  const drawSingleShape = (
    ctx: CanvasRenderingContext2D,
    shapeTool: ToolId,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    clipFace: UVFace | null
  ) => {
    ctx.save();
    if (clipFace) {
      ctx.beginPath();
      ctx.rect(clipFace.x, clipFace.y, clipFace.w, clipFace.h);
      ctx.clip();
    }
    ctx.globalAlpha = brushOpacity;
    ctx.strokeStyle = brushColor;
    ctx.fillStyle = brushColor;
    ctx.lineWidth = Math.max(1, brushSize);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (shapeTool === 'line') {
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    } else if (shapeTool === 'rect') {
      ctx.fillRect(
        Math.min(x0, x1),
        Math.min(y0, y1),
        Math.abs(x1 - x0),
        Math.abs(y1 - y0)
      );
    } else if (shapeTool === 'ellipse') {
      const cx = (x0 + x1) / 2;
      const cy = (y0 + y1) / 2;
      const rx = Math.abs(x1 - x0) / 2;
      const ry = Math.abs(y1 - y0) / 2;
      ctx.beginPath();
      ctx.ellipse(cx, cy, Math.max(0.5, rx), Math.max(0.5, ry), 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (shapeTool === 'gradient') {
      const targetFace = clipFace ?? getFaceAtPoint(x0, y0);
      const grad = ctx.createLinearGradient(x0, y0, x1, y1);
      grad.addColorStop(0, brushColor);
      grad.addColorStop(1, secondaryColor);
      ctx.fillStyle = grad;
      if (targetFace) {
        ctx.fillRect(targetFace.x, targetFace.y, targetFace.w, targetFace.h);
      } else {
        ctx.fillRect(0, 0, TEMPLATE_WIDTH, TEMPLATE_HEIGHT);
      }
    }
    ctx.restore();
  };

  const drawShapeToContext = (
    ctx: CanvasRenderingContext2D,
    shapeTool: ToolId,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    clipFace: UVFace | null
  ) => {
    drawSingleShape(ctx, shapeTool, x0, y0, x1, y1, clipFace);
    const refFace = clipFace ?? getFaceAtPoint(x0, y0) ?? getFaceAtPoint(x1, y1);
    if (!refFace) return;

    if (mirrorTorso && refFace.part === 'torso') {
      const m0 = getTorsoMirroredPointForFace(x0, y0, refFace);
      const m1 = getTorsoMirroredPointForFace(x1, y1, refFace);
      if (m0 && m1) {
        drawSingleShape(ctx, shapeTool, m0.x, m0.y, m1.x, m1.y, m0.face);
      }
    }
    if (syncLimbs && refFace.part !== 'torso') {
      const m0 = getLimbMirroredPointForFace(x0, y0, refFace);
      const m1 = getLimbMirroredPointForFace(x1, y1, refFace);
      if (m0 && m1) {
        drawSingleShape(ctx, shapeTool, m0.x, m0.y, m1.x, m1.y, m0.face);
      }
    }
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    const inter = interactionRef.current;
    // Right-click, Middle-click, or Spacebar -> smooth pan
    if (e.button === 2 || e.button === 1 || spacePressed) {
      e.preventDefault();
      inter.mode = 'pan';
      inter.startX = e.clientX;
      inter.startY = e.clientY;
      inter.panStartX = pan.x;
      inter.panStartY = pan.y;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }

    if (e.button !== 0) return;

    const pt = clientToCanvas(e.clientX, e.clientY);
    const face = getFaceAtPoint(pt.x, pt.y);

    // 1. Check Decal interaction when tool === 'decal'
    if (tool === 'decal') {
      // Check resize handle of selected decal first
      if (selectedDecalId) {
        const sel = decals.find((d) => d.id === selectedDecalId);
        if (
          sel &&
          pt.x >= sel.x + sel.w - 10 &&
          pt.x <= sel.x + sel.w + 10 &&
          pt.y >= sel.y + sel.h - 10 &&
          pt.y <= sel.y + sel.h + 10
        ) {
          inter.mode = 'resize-decal';
          inter.startX = pt.x;
          inter.startY = pt.y;
          inter.itemOrigW = sel.w;
          inter.itemOrigH = sel.h;
          inter.activeItemId = sel.id;
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          return;
        }
      }
      // Hit test decals from top to bottom
      for (let i = decals.length - 1; i >= 0; i--) {
        const d = decals[i];
        if (pt.x >= d.x && pt.x <= d.x + d.w && pt.y >= d.y && pt.y <= d.y + d.h) {
          onSelectDecal(d.id);
          inter.mode = 'drag-decal';
          inter.startX = pt.x;
          inter.startY = pt.y;
          inter.itemOrigX = d.x;
          inter.itemOrigY = d.y;
          inter.activeItemId = d.id;
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          return;
        }
      }
      onSelectDecal(null);
      return;
    }

    // 2. Check Text tool
    if (tool === 'text') {
      // Hit test existing texts
      for (let i = texts.length - 1; i >= 0; i--) {
        const t = texts[i];
        const halfW = Math.max(24, t.text.length * t.fontSize * 0.35);
        const halfH = Math.max(14, t.fontSize * 0.7);
        if (
          pt.x >= t.x - halfW &&
          pt.x <= t.x + halfW &&
          pt.y >= t.y - halfH &&
          pt.y <= t.y + halfH
        ) {
          onSelectText(t.id);
          inter.mode = 'drag-text';
          inter.startX = pt.x;
          inter.startY = pt.y;
          inter.itemOrigX = t.x;
          inter.itemOrigY = t.y;
          inter.activeItemId = t.id;
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          return;
        }
      }
      // Create new text right where user clicked
      onAddTextAt(Math.round(pt.x), Math.round(pt.y), face?.id ?? null);
      return;
    }

    // 3. Eyedropper
    if (tool === 'eyedropper') {
      const ctx = compositedCanvas.getContext('2d');
      if (ctx) {
        const px = Math.max(0, Math.min(TEMPLATE_WIDTH - 1, Math.floor(pt.x)));
        const py = Math.max(0, Math.min(TEMPLATE_HEIGHT - 1, Math.floor(pt.y)));
        const p = ctx.getImageData(px, py, 1, 1).data;
        if (p[3] > 0) {
          onPickColor(rgbToHex(p[0], p[1], p[2]));
        }
      }
      return;
    }

    // Raster layer required for drawing tools
    if (!activeLayer || activeLayer.locked) return;

    // 4. Flood Fill
    if (tool === 'fill') {
      onBeginStroke();
      floodFillLayer(activeLayer.canvas, pt.x, pt.y, brushColor, {
        fillWholeFace,
        syncLimbs,
        mirrorTorso,
      });
      onCanvasMutated();
      return;
    }

    // 5. Brush / Eraser
    if (tool === 'brush' || tool === 'eraser') {
      onBeginStroke();
      inter.mode = 'draw';
      inter.lastX = pt.x;
      inter.lastY = pt.y;
      inter.strokeClipFace = lockToFace ? face : null;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);

      drawBrushSegment(activeLayer.canvas, pt.x, pt.y, pt.x + 0.01, pt.y + 0.01, {
        color: brushColor,
        size: brushSize,
        opacity: brushOpacity,
        style: brushStyle,
        isEraser: tool === 'eraser',
        clipFace: inter.strokeClipFace,
        mirrorTorso,
        syncLimbs,
      });
      onCanvasMutated();
      return;
    }

    // 6. Shape / Gradient preview
    if (tool === 'line' || tool === 'rect' || tool === 'ellipse' || tool === 'gradient') {
      onBeginStroke();
      inter.mode = 'shape';
      inter.startX = pt.x;
      inter.startY = pt.y;
      inter.lastX = pt.x;
      inter.lastY = pt.y;
      inter.strokeClipFace = lockToFace ? face : null;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const pt = clientToCanvas(e.clientX, e.clientY);
    if (pt.x >= 0 && pt.x < TEMPLATE_WIDTH && pt.y >= 0 && pt.y < TEMPLATE_HEIGHT) {
      setCursorPos({ x: Math.floor(pt.x), y: Math.floor(pt.y) });
      setHoveredFace(getFaceAtPoint(pt.x, pt.y));
    } else {
      setCursorPos(null);
      setHoveredFace(null);
    }

    const inter = interactionRef.current;
    if (inter.mode === 'none') return;

    if (inter.mode === 'pan') {
      setPan({
        x: inter.panStartX + (e.clientX - inter.startX),
        y: inter.panStartY + (e.clientY - inter.startY),
      });
      return;
    }

    if (inter.mode === 'drag-decal' && inter.activeItemId) {
      onUpdateDecal(inter.activeItemId, {
        x: Math.round(inter.itemOrigX + (pt.x - inter.startX)),
        y: Math.round(inter.itemOrigY + (pt.y - inter.startY)),
      });
      return;
    }

    if (inter.mode === 'resize-decal' && inter.activeItemId) {
      const newW = Math.max(12, Math.round(inter.itemOrigW + (pt.x - inter.startX)));
      const aspect = inter.itemOrigH / Math.max(1, inter.itemOrigW);
      const newH = e.shiftKey
        ? Math.max(12, Math.round(newW * aspect))
        : Math.max(12, Math.round(inter.itemOrigH + (pt.y - inter.startY)));
      onUpdateDecal(inter.activeItemId, { w: newW, h: newH });
      return;
    }

    if (inter.mode === 'drag-text' && inter.activeItemId) {
      onUpdateText(inter.activeItemId, {
        x: Math.round(inter.itemOrigX + (pt.x - inter.startX)),
        y: Math.round(inter.itemOrigY + (pt.y - inter.startY)),
      });
      return;
    }

    if (inter.mode === 'draw' && activeLayer && !activeLayer.locked) {
      drawBrushSegment(activeLayer.canvas, inter.lastX, inter.lastY, pt.x, pt.y, {
        color: brushColor,
        size: brushSize,
        opacity: brushOpacity,
        style: brushStyle,
        isEraser: tool === 'eraser',
        clipFace: inter.strokeClipFace,
        mirrorTorso,
        syncLimbs,
      });
      inter.lastX = pt.x;
      inter.lastY = pt.y;
      onCanvasMutated();
      return;
    }

    if (inter.mode === 'shape') {
      inter.lastX = pt.x;
      inter.lastY = pt.y;
      const pCanvas = shapePreviewCanvasRef.current;
      if (pCanvas) {
        const pctx = pCanvas.getContext('2d')!;
        pctx.clearRect(0, 0, TEMPLATE_WIDTH, TEMPLATE_HEIGHT);
        drawShapeToContext(
          pctx,
          tool,
          inter.startX,
          inter.startY,
          pt.x,
          pt.y,
          inter.strokeClipFace
        );
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    const inter = interactionRef.current;
    if (inter.mode === 'shape' && activeLayer && !activeLayer.locked) {
      const ctx = activeLayer.canvas.getContext('2d')!;
      drawShapeToContext(
        ctx,
        tool,
        inter.startX,
        inter.startY,
        inter.lastX,
        inter.lastY,
        inter.strokeClipFace
      );
      const pCanvas = shapePreviewCanvasRef.current;
      if (pCanvas) {
        pCanvas.getContext('2d')!.clearRect(0, 0, TEMPLATE_WIDTH, TEMPLATE_HEIGHT);
      }
      onCanvasMutated();
    }

    inter.mode = 'none';
    inter.activeItemId = null;
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const stage = stageRef.current;
    const factor = e.deltaY < 0 ? 1.15 : 0.87;
    const nextZoom = Math.max(0.45, Math.min(12, Number((zoom * factor).toFixed(2))));
    if (stage && nextZoom !== zoom) {
      const rect = stage.getBoundingClientRect();
      // Zoom centered directly on the cursor position!
      const cursorFromCenterX = e.clientX - (rect.left + rect.width / 2);
      const cursorFromCenterY = e.clientY - (rect.top + rect.height / 2);
      const ratio = nextZoom / zoom;
      setPan((prev) => ({
        x: cursorFromCenterX - (cursorFromCenterX - prev.x) * ratio,
        y: cursorFromCenterY - (cursorFromCenterY - prev.y) * ratio,
      }));
    }
    setZoom(nextZoom);
  };

  return (
    <div className="canvas-workspace">
      {/* Top Canvas Utility Bar */}
      <div className="canvas-topbar">
        <div className="canvas-toggles">
          <button
            className={`toggle-chip ${lockToFace ? 'active' : ''}`}
            onClick={onToggleLockToFace}
            title="Bloquear pintura dentro de la cara UV donde inicias el trazo"
          >
            {lockToFace ? <Lock size={13} /> : <Unlock size={13} />}
            <span>Máscara UV</span>
          </button>
          <button
            className={`toggle-chip ${mirrorTorso ? 'active' : ''}`}
            onClick={onToggleMirrorTorso}
            title="Simetría horizontal automática en Torso Frente y Espalda"
          >
            <FlipHorizontal size={13} />
            <span>Espejo Torso</span>
          </button>
          <button
            className={`toggle-chip ${syncLimbs ? 'active' : ''}`}
            onClick={onToggleSyncLimbs}
            title="Pintar ambos brazos o piernas sincronizados en espejo anatómico"
          >
            <Link2 size={13} />
            <span>Sync {garment === 'shirt' ? 'Brazos' : 'Piernas'}</span>
          </button>
        </div>

        <div className="canvas-toggles">
          <button
            className={`toggle-chip ${showTemplate ? 'active' : ''}`}
            onClick={onToggleTemplate}
            title="Mostrar/ocultar guías y nombres de zonas UV"
          >
            <Crosshair size={13} />
            <span>Guía UV</span>
          </button>
          <button
            className={`toggle-chip ${showR15Lines ? 'active' : ''}`}
            onClick={onToggleR15Lines}
            title="Líneas punteadas de articulaciones R15 (cintura, codos, rodillas, muñecas)"
          >
            <span>R15</span>
          </button>
          <button
            className={`toggle-chip ${showSeams ? 'active-warn' : ''}`}
            onClick={onToggleSeams}
            title="Resaltar en rojo las costuras con cortes de color"
          >
            <AlertTriangle size={13} />
            <span>Costuras{seamMismatches.length > 0 ? ` (${seamMismatches.length})` : ''}</span>
          </button>
          <button
            className={`toggle-chip ${showPixelGrid ? 'active' : ''}`}
            onClick={() => setShowPixelGrid((v) => !v)}
            title="Mostrar cuadrícula de píxeles al hacer zoom"
          >
            <Grid size={13} />
          </button>
        </div>
      </div>

      {/* Interactive Zoomable & Pannable Stage */}
      <div
        ref={stageRef}
        className={`canvas-stage ${spacePressed ? 'cursor-grab' : `cursor-${tool}`}`}
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onWheel={handleWheel}
      >
        <div
          className="canvas-stack"
          style={{
            width: TEMPLATE_WIDTH,
            height: TEMPLATE_HEIGHT,
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          }}
        >
          <canvas
            ref={displayCanvasRef}
            width={TEMPLATE_WIDTH}
            height={TEMPLATE_HEIGHT}
            className="stack-canvas main-art-canvas"
          />
          <canvas
            ref={shapePreviewCanvasRef}
            width={TEMPLATE_WIDTH}
            height={TEMPLATE_HEIGHT}
            className="stack-canvas preview-shape-canvas"
          />
          <canvas
            ref={overlayCanvasRef}
            width={TEMPLATE_WIDTH}
            height={TEMPLATE_HEIGHT}
            className="stack-canvas uv-overlay-canvas"
          />
        </div>

        {/* Floating Zoom Pill */}
        <div
          className="floating-zoom-pill"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            className="icon-btn-sm"
            onClick={() => setZoom((z) => Math.max(0.45, Number((z * 0.85).toFixed(2))))}
            title="Alejar"
          >
            <ZoomOut size={13} />
          </button>
          <span className="zoom-readout">{Math.round(zoom * 100)}%</span>
          <button
            className="icon-btn-sm"
            onClick={() => setZoom((z) => Math.min(12, Number((z * 1.2).toFixed(2))))}
            title="Acercar"
          >
            <ZoomIn size={13} />
          </button>
          <button className="icon-btn-sm" onClick={fitToStage} title="Centrar y ajustar">
            <Maximize2 size={12} />
          </button>
        </div>
      </div>

      {/* Bottom Live Coordinate & UV Face Status Bar */}
      <div className="canvas-statusbar">
        <div className="status-left">
          <span className="status-badge">585 × 559 px</span>
          <span className="status-zone">
            {hoveredFace
              ? getFaceLabel(hoveredFace, garment)
              : cursorPos
              ? 'Zona muerta (Dead Space — invisible en Roblox)'
              : 'Mueve el cursor sobre la plantilla'}
          </span>
        </div>
        <div className="status-right">
          {cursorPos && (
            <span className="mono-coords">
              X:{cursorPos.x} Y:{cursorPos.y}
            </span>
          )}
          <span className="status-hint">Clic der: mover · Rueda: zoom al cursor · Ctrl+Z: deshacer</span>
        </div>
      </div>
    </div>
  );
};
