import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ZoomIn,
  ZoomOut,
  Maximize2,
  Grid,
  Crosshair,
  FlipHorizontal,
  FlipVertical,
  Link2,
  Lock,
  Unlock,
  AlertTriangle,
  Copy,
  Scissors,
  Clipboard,
  RotateCw,
  Trash2,
  Check,
  X,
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
  createBlankCanvas,
  drawBrushSegment,
  floodFillLayer,
} from '../engine/layerEngine';
import {
  applyBlurBrushSegment,
  applyCloneStampSegment,
  buildPolygonSelectionMask,
  buildRectSelectionMask,
  computeMagicWandMask,
  PixelSelectionMask,
} from '../engine/extraTools';
import { rgbToHex } from '../engine/colorUtils';

interface FloatingBuffer {
  canvas: HTMLCanvasElement;
  x: number;
  y: number;
  w: number;
  h: number;
  origW: number;
  origH: number;
  rotation: number; // radians
  flipX: boolean;
  flipY: boolean;
}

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
  wandTolerance: number;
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
  onNotify?: (msg: string) => void;
  onSelectionMaskChange?: (mask: Uint8Array | null) => void;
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
  wandTolerance,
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
  onNotify,
  onSelectionMaskChange,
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

  // Paint.NET Selection, Floating Transform, Clipboard & Clone Stamp State
  const [selection, setSelection] = useState<PixelSelectionMask | null>(null);
  const [lassoPoints, setLassoPoints] = useState<Array<{ x: number; y: number }>>([]);
  const [draftRect, setDraftRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [floating, setFloating] = useState<FloatingBuffer | null>(null);
  const clipboardRef = useRef<HTMLCanvasElement | null>(null);
  const [hasClipboard, setHasClipboard] = useState(false);

  // Clone Stamp anchor state
  const [cloneAnchor, setCloneAnchor] = useState<{ x: number; y: number } | null>(null);
  const cloneSnapshotRef = useRef<HTMLCanvasElement | null>(null);
  const cloneOffsetRef = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });

  const interactionRef = useRef<{
    mode:
      | 'none'
      | 'pan'
      | 'draw'
      | 'clone'
      | 'blur'
      | 'shape'
      | 'select-rect'
      | 'select-lasso'
      | 'move-float'
      | 'resize-float'
      | 'rotate-float'
      | 'drag-decal'
      | 'resize-decal'
      | 'drag-text';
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
    origRotation: number;
    resizeCorner: 'nw' | 'ne' | 'sw' | 'se';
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
    origRotation: 0,
    resizeCorner: 'se',
    activeItemId: null,
  });

  // Notify parent when pixel selection mask changes (so Paint.NET FX apply to selection only!)
  useEffect(() => {
    onSelectionMaskChange?.(selection?.mask ?? null);
  }, [selection, onSelectionMaskChange]);

  // Helper: Draw a FloatingBuffer onto any 2D context with rotation & flip
  const renderFloatingToCtx = useCallback(
    (ctx: CanvasRenderingContext2D, fb: FloatingBuffer) => {
      ctx.save();
      const cx = fb.x + fb.w / 2;
      const cy = fb.y + fb.h / 2;
      ctx.translate(cx, cy);
      if (fb.rotation !== 0) ctx.rotate(fb.rotation);
      ctx.scale(fb.flipX ? -1 : 1, fb.flipY ? -1 : 1);
      ctx.drawImage(fb.canvas, -fb.w / 2, -fb.h / 2, fb.w, fb.h);
      ctx.restore();
    },
    []
  );

  // Commit floating selection pixels onto the active layer
  const commitFloating = useCallback(
    (clearSelectionAfter = false) => {
      if (!floating) return;
      if (activeLayer && !activeLayer.locked) {
        const ctx = activeLayer.canvas.getContext('2d')!;
        renderFloatingToCtx(ctx, floating);
        onCanvasMutated();
      }
      setFloating(null);
      if (clearSelectionAfter) {
        setSelection(null);
      } else {
        setSelection(
          buildRectSelectionMask(floating.x, floating.y, floating.w, floating.h)
        );
      }
    },
    [floating, activeLayer, renderFloatingToCtx, onCanvasMutated]
  );

  // Lift pixels from the active layer into a movable FloatingBuffer
  const liftSelectionToFloating = useCallback(
    (sel: PixelSelectionMask, keepOriginal = false): FloatingBuffer | null => {
      if (!activeLayer || activeLayer.locked) return null;
      const { x, y, w, h } = sel.bounds;
      if (w < 1 || h < 1) return null;

      onBeginStroke();
      const srcCtx = activeLayer.canvas.getContext('2d')!;
      const fullImg = srcCtx.getImageData(0, 0, TEMPLATE_WIDTH, TEMPLATE_HEIGHT);
      const sd = fullImg.data;

      const patch = document.createElement('canvas');
      patch.width = w;
      patch.height = h;
      const pctx = patch.getContext('2d')!;
      const pImg = pctx.createImageData(w, h);
      const pd = pImg.data;

      let anyOpaque = false;
      for (let py = 0; py < h; py++) {
        for (let px = 0; px < w; px++) {
          const gx = x + px;
          const gy = y + py;
          const gp = gy * TEMPLATE_WIDTH + gx;
          if (!sel.mask[gp]) continue;
          const si = gp * 4;
          const di = (py * w + px) * 4;
          if (sd[si + 3] > 0) anyOpaque = true;
          pd[di] = sd[si];
          pd[di + 1] = sd[si + 1];
          pd[di + 2] = sd[si + 2];
          pd[di + 3] = sd[si + 3];
          if (!keepOriginal) {
            sd[si] = sd[si + 1] = sd[si + 2] = sd[si + 3] = 0;
          }
        }
      }

      if (!anyOpaque) return null;
      pctx.putImageData(pImg, 0, 0);
      if (!keepOriginal) {
        srcCtx.putImageData(fullImg, 0, 0);
        onCanvasMutated();
      }

      const fb: FloatingBuffer = {
        canvas: patch,
        x,
        y,
        w,
        h,
        origW: w,
        origH: h,
        rotation: 0,
        flipX: false,
        flipY: false,
      };
      setFloating(fb);
      return fb;
    },
    [activeLayer, onBeginStroke, onCanvasMutated]
  );

  // Copy / Cut / Paste / Delete / Flip / Rotate Actions (Paint.NET Style)
  const handleCopySelection = useCallback(() => {
    if (floating) {
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(floating.w));
      c.height = Math.max(1, Math.round(floating.h));
      const cctx = c.getContext('2d')!;
      cctx.save();
      cctx.translate(c.width / 2, c.height / 2);
      if (floating.rotation !== 0) cctx.rotate(floating.rotation);
      cctx.scale(floating.flipX ? -1 : 1, floating.flipY ? -1 : 1);
      cctx.drawImage(floating.canvas, -c.width / 2, -c.height / 2, c.width, c.height);
      cctx.restore();
      clipboardRef.current = c;
      setHasClipboard(true);
      onNotify?.('Selección copiada (Ctrl+V para pegar)');
      return;
    }
    if (!selection || !activeLayer) return;
    const { x, y, w, h } = selection.bounds;
    const src = activeLayer.canvas
      .getContext('2d')!
      .getImageData(0, 0, TEMPLATE_WIDTH, TEMPLATE_HEIGHT).data;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const cctx = c.getContext('2d')!;
    const out = cctx.createImageData(w, h);
    for (let py = 0; py < h; py++) {
      for (let px = 0; px < w; px++) {
        const gp = (y + py) * TEMPLATE_WIDTH + (x + px);
        if (!selection.mask[gp]) continue;
        const si = gp * 4;
        const di = (py * w + px) * 4;
        out.data[di] = src[si];
        out.data[di + 1] = src[si + 1];
        out.data[di + 2] = src[si + 2];
        out.data[di + 3] = src[si + 3];
      }
    }
    cctx.putImageData(out, 0, 0);
    clipboardRef.current = c;
    setHasClipboard(true);
    onNotify?.('Zona copiada (Ctrl+V para pegar)');
  }, [floating, selection, activeLayer, onNotify]);

  const handleDeleteSelection = useCallback(() => {
    if (floating) {
      setFloating(null);
      setSelection(null);
      onNotify?.('Selección eliminada');
      return;
    }
    if (!selection || !activeLayer || activeLayer.locked) return;
    onBeginStroke();
    const ctx = activeLayer.canvas.getContext('2d')!;
    const img = ctx.getImageData(0, 0, TEMPLATE_WIDTH, TEMPLATE_HEIGHT);
    const d = img.data;
    for (let p = 0; p < TEMPLATE_WIDTH * TEMPLATE_HEIGHT; p++) {
      if (selection.mask[p]) {
        const i = p * 4;
        d[i] = d[i + 1] = d[i + 2] = d[i + 3] = 0;
      }
    }
    ctx.putImageData(img, 0, 0);
    onCanvasMutated();
    onNotify?.('Píxeles seleccionados borrados');
  }, [floating, selection, activeLayer, onBeginStroke, onCanvasMutated, onNotify]);

  const handleCutSelection = useCallback(() => {
    handleCopySelection();
    handleDeleteSelection();
  }, [handleCopySelection, handleDeleteSelection]);

  const handlePasteClipboard = useCallback(() => {
    const clip = clipboardRef.current;
    if (!clip || !activeLayer || activeLayer.locked) return;
    if (floating) commitFloating(true);
    onBeginStroke();
    const copy = document.createElement('canvas');
    copy.width = clip.width;
    copy.height = clip.height;
    copy.getContext('2d')!.drawImage(clip, 0, 0);
    const startX = selection ? Math.min(TEMPLATE_WIDTH - copy.width, selection.bounds.x + 12) : Math.round((TEMPLATE_WIDTH - copy.width) / 2);
    const startY = selection ? Math.min(TEMPLATE_HEIGHT - copy.height, selection.bounds.y + 12) : Math.round((TEMPLATE_HEIGHT - copy.height) / 2);
    const fb: FloatingBuffer = {
      canvas: copy,
      x: Math.max(0, startX),
      y: Math.max(0, startY),
      w: copy.width,
      h: copy.height,
      origW: copy.width,
      origH: copy.height,
      rotation: 0,
      flipX: false,
      flipY: false,
    };
    setFloating(fb);
    setSelection(buildRectSelectionMask(fb.x, fb.y, fb.w, fb.h));
    onNotify?.('Pegado como selección móvil (arrastra para mover · Enter para aplicar)');
  }, [activeLayer, floating, commitFloating, onBeginStroke, selection, onNotify]);

  const handleTransformFloating = (action: 'flipH' | 'flipV' | 'rot90') => {
    let target = floating;
    if (!target && selection) {
      target = liftSelectionToFloating(selection, false);
    }
    if (!target) return;
    if (action === 'flipH') {
      setFloating({ ...target, flipX: !target.flipX });
    } else if (action === 'flipV') {
      setFloating({ ...target, flipY: !target.flipY });
    } else if (action === 'rot90') {
      setFloating({ ...target, rotation: target.rotation + Math.PI / 2 });
    }
  };

  // Commit floating selection automatically if user switches to a drawing tool or changes garment/layer
  useEffect(() => {
    const isSelTool =
      tool === 'select-rect' ||
      tool === 'select-lasso' ||
      tool === 'magic-wand' ||
      tool === 'move-selection';
    if (!isSelTool && floating) {
      commitFloating(false);
    }
  }, [tool]);

  useEffect(() => {
    setFloating(null);
    setSelection(null);
    setDraftRect(null);
    setLassoPoints([]);
  }, [garment, activeLayer?.id]);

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

  // Spacebar pan + Paint.NET Keyboard Shortcuts (Ctrl+C/X/V/D/A, Delete, Enter, Escape, Arrow nudge!)
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const tag = (document.activeElement as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.code === 'Space') {
        setSpacePressed(true);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c' && (selection || floating)) {
        e.preventDefault();
        handleCopySelection();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'x' && (selection || floating)) {
        e.preventDefault();
        handleCutSelection();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v' && clipboardRef.current) {
        e.preventDefault();
        handlePasteClipboard();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        if (floating) commitFloating(true);
        else setSelection(null);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        if (floating) commitFloating(false);
        const f = hoveredFace;
        if (f) {
          setSelection(buildRectSelectionMask(f.x, f.y, f.w, f.h));
        } else {
          setSelection(buildRectSelectionMask(0, 0, TEMPLATE_WIDTH, TEMPLATE_HEIGHT));
        }
        return;
      }
      if (e.key === 'Enter' && floating) {
        e.preventDefault();
        commitFloating(true);
        return;
      }
      if (e.key === 'Escape' && (floating || selection)) {
        e.preventDefault();
        if (floating) commitFloating(true);
        else setSelection(null);
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && (floating || selection)) {
        e.preventDefault();
        handleDeleteSelection();
        return;
      }
      // Arrow keys nudge floating selection 1px (or 5px with Shift) just like Paint.NET!
      if (
        floating &&
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)
      ) {
        e.preventDefault();
        const step = e.shiftKey ? 5 : 1;
        setFloating((prev) =>
          prev
            ? {
                ...prev,
                x:
                  prev.x +
                  (e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0),
                y:
                  prev.y +
                  (e.key === 'ArrowDown' ? step : e.key === 'ArrowUp' ? -step : 0),
              }
            : null
        );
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
  }, [
    selection,
    floating,
    hoveredFace,
    handleCopySelection,
    handleCutSelection,
    handlePasteClipboard,
    handleDeleteSelection,
    commitFloating,
  ]);

  // Blit composited canvas into display canvas
  useEffect(() => {
    const c = displayCanvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, TEMPLATE_WIDTH, TEMPLATE_HEIGHT);
    ctx.drawImage(compositedCanvas, 0, 0);
  }, [compositedCanvas, textureVersion]);

  // Render active floating transform preview onto shapePreviewCanvasRef
  useEffect(() => {
    const pCanvas = shapePreviewCanvasRef.current;
    if (!pCanvas) return;
    const pctx = pCanvas.getContext('2d')!;
    if (interactionRef.current.mode === 'shape') return;
    pctx.clearRect(0, 0, TEMPLATE_WIDTH, TEMPLATE_HEIGHT);
    if (floating) {
      renderFloatingToCtx(pctx, floating);
    }
  }, [floating, renderFloatingToCtx]);

  // Render UV Template Overlay + Paint.NET Selection Marching Ants + Transform Handles + Clone Crosshair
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

    // Pixel grid when zoomed in >= 2.2x or toggled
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

    // Draft Selection Rectangle while dragging
    if (draftRect) {
      ctx.save();
      ctx.fillStyle = 'rgba(14, 165, 233, 0.14)';
      ctx.fillRect(draftRect.x, draftRect.y, draftRect.w, draftRect.h);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(draftRect.x, draftRect.y, draftRect.w, draftRect.h);
      ctx.strokeStyle = '#0ea5e9';
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(draftRect.x, draftRect.y, draftRect.w, draftRect.h);
      ctx.restore();
    }

    // Draft Freehand Lasso Path while dragging
    if (lassoPoints.length > 1) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(lassoPoints[0].x, lassoPoints[0].y);
      for (let i = 1; i < lassoPoints.length; i++) {
        ctx.lineTo(lassoPoints[i].x, lassoPoints[i].y);
      }
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.strokeStyle = '#0ea5e9';
      ctx.setLineDash([4, 3]);
      ctx.stroke();
      ctx.restore();
    }

    // Active Selection Mask Outline (for Magic Wand / Lasso / Rect before lifting)
    if (selection && !floating) {
      const { x, y, w, h } = selection.bounds;
      ctx.save();
      // Subtle translucent cyan tint inside selected pixels
      ctx.fillStyle = 'rgba(14, 165, 233, 0.16)';
      const step = w * h > 30000 ? 2 : 1;
      for (let py = y; py < y + h; py += step) {
        for (let px = x; px < x + w; px += step) {
          if (selection.mask[py * TEMPLATE_WIDTH + px]) {
            ctx.fillRect(px, py, step, step);
          }
        }
      }
      // Crisp marching-ants style bounding frame
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.3;
      ctx.strokeRect(x, y, w, h);
      ctx.strokeStyle = '#0ea5e9';
      ctx.setLineDash([5, 3]);
      ctx.strokeRect(x, y, w, h);
      ctx.restore();
    }

    // Active Floating Transform Box + 4 Corner Resize Handles + Top Rotation Knob
    if (floating) {
      ctx.save();
      const cx = floating.x + floating.w / 2;
      const cy = floating.y + floating.h / 2;
      ctx.translate(cx, cy);
      if (floating.rotation !== 0) ctx.rotate(floating.rotation);

      const hw = floating.w / 2;
      const hh = floating.h / 2;

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-hw, -hh, floating.w, floating.h);
      ctx.strokeStyle = '#0ea5e9';
      ctx.setLineDash([5, 3]);
      ctx.strokeRect(-hw, -hh, floating.w, floating.h);
      ctx.setLineDash([]);

      // Rotation stem & knob above top-center
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(0, -hh);
      ctx.lineTo(0, -hh - 16);
      ctx.stroke();
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.arc(0, -hh - 18, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.stroke();

      // 4 corner resize handles
      const corners = [
        [-hw, -hh],
        [hw, -hh],
        [-hw, hh],
        [hw, hh],
      ];
      for (const [hx, hy] of corners) {
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(hx - 4, hy - 4, 8, 8);
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.1;
        ctx.strokeRect(hx - 4, hy - 4, 8, 8);
      }
      ctx.restore();
    }

    // Clone Stamp source crosshair indicator
    if (tool === 'clone' && cloneAnchor) {
      ctx.save();
      const sx =
        interactionRef.current.mode === 'clone' && cursorPos
          ? cursorPos.x + cloneOffsetRef.current.dx
          : cloneAnchor.x;
      const sy =
        interactionRef.current.mode === 'clone' && cursorPos
          ? cursorPos.y + cloneOffsetRef.current.dy
          : cloneAnchor.y;
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(4, brushSize / 2), 0, Math.PI * 2);
      ctx.moveTo(sx - 7, sy);
      ctx.lineTo(sx + 7, sy);
      ctx.moveTo(sx, sy - 7);
      ctx.lineTo(sx, sy + 7);
      ctx.stroke();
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
    draftRect,
    lassoPoints,
    selection,
    floating,
    tool,
    cloneAnchor,
    cursorPos,
    brushSize,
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

  // Hit test floating box handles (rotation knob, 4 corners, or interior)
  const hitTestFloating = (pt: { x: number; y: number }, fb: FloatingBuffer) => {
    const cx = fb.x + fb.w / 2;
    const cy = fb.y + fb.h / 2;
    const cos = Math.cos(-fb.rotation);
    const sin = Math.sin(-fb.rotation);
    const dx = pt.x - cx;
    const dy = pt.y - cy;
    const lx = dx * cos - dy * sin;
    const ly = dx * sin + dy * cos;
    const hw = fb.w / 2;
    const hh = fb.h / 2;

    if (Math.hypot(lx, ly - (-hh - 18)) <= 9) return 'rotate' as const;
    if (Math.hypot(lx - -hw, ly - -hh) <= 9) return 'nw' as const;
    if (Math.hypot(lx - hw, ly - -hh) <= 9) return 'ne' as const;
    if (Math.hypot(lx - -hw, ly - hh) <= 9) return 'sw' as const;
    if (Math.hypot(lx - hw, ly - hh) <= 9) return 'se' as const;
    if (lx >= -hw && lx <= hw && ly >= -hh && ly <= hh) return 'inside' as const;
    return null;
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

    // 0. If a Floating Transform is active, check its handles / interior FIRST!
    if (floating) {
      const hit = hitTestFloating(pt, floating);
      if (hit === 'rotate') {
        inter.mode = 'rotate-float';
        inter.startX = pt.x;
        inter.startY = pt.y;
        inter.origRotation = floating.rotation;
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        return;
      }
      if (hit === 'nw' || hit === 'ne' || hit === 'sw' || hit === 'se') {
        inter.mode = 'resize-float';
        inter.resizeCorner = hit;
        inter.startX = pt.x;
        inter.startY = pt.y;
        inter.itemOrigX = floating.x;
        inter.itemOrigY = floating.y;
        inter.itemOrigW = floating.w;
        inter.itemOrigH = floating.h;
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        return;
      }
      if (hit === 'inside') {
        inter.mode = 'move-float';
        inter.startX = pt.x;
        inter.startY = pt.y;
        inter.itemOrigX = floating.x;
        inter.itemOrigY = floating.y;
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        return;
      }
      // Clicked outside floating box -> commit cleanly!
      commitFloating(true);
    }

    // 1. Paint.NET Selection & Move Tools!
    if (
      tool === 'select-rect' ||
      tool === 'select-lasso' ||
      tool === 'magic-wand' ||
      tool === 'move-selection'
    ) {
      if (!activeLayer || activeLayer.locked) {
        onNotify?.('Desbloquea la capa activa para seleccionar o mover píxeles');
        return;
      }

      // Clicking inside an existing selection immediately lifts & moves it (Alt = duplicate)!
      if (
        selection &&
        pt.x >= selection.bounds.x &&
        pt.x <= selection.bounds.x + selection.bounds.w &&
        pt.y >= selection.bounds.y &&
        pt.y <= selection.bounds.y + selection.bounds.h &&
        (tool === 'move-selection' ||
          selection.mask[
            Math.max(0, Math.min(TEMPLATE_HEIGHT - 1, Math.floor(pt.y))) *
              TEMPLATE_WIDTH +
              Math.max(0, Math.min(TEMPLATE_WIDTH - 1, Math.floor(pt.x)))
          ] === 1)
      ) {
        const fb = liftSelectionToFloating(selection, e.altKey);
        if (fb) {
          inter.mode = 'move-float';
          inter.startX = pt.x;
          inter.startY = pt.y;
          inter.itemOrigX = fb.x;
          inter.itemOrigY = fb.y;
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          return;
        }
      }

      if (tool === 'move-selection') {
        // No selection yet: Paint.NET behavior -> auto-select all painted pixels on the active layer & lift!
        const allMask = buildRectSelectionMask(0, 0, TEMPLATE_WIDTH, TEMPLATE_HEIGHT);
        if (allMask) {
          // Compute tight opaque bounding box of active layer
          const d = activeLayer.canvas
            .getContext('2d')!
            .getImageData(0, 0, TEMPLATE_WIDTH, TEMPLATE_HEIGHT).data;
          let minX = TEMPLATE_WIDTH,
            minY = TEMPLATE_HEIGHT,
            maxX = -1,
            maxY = -1;
          for (let y = 0; y < TEMPLATE_HEIGHT; y++) {
            for (let x = 0; x < TEMPLATE_WIDTH; x++) {
              if (d[(y * TEMPLATE_WIDTH + x) * 4 + 3] > 8) {
                if (x < minX) minX = x;
                if (x > maxX) maxX = x;
                if (y < minY) minY = y;
                if (y > maxY) maxY = y;
              }
            }
          }
          if (maxX >= minX && maxY >= minY) {
            const tight = buildRectSelectionMask(
              minX,
              minY,
              maxX - minX + 1,
              maxY - minY + 1
            );
            if (tight) {
              setSelection(tight);
              const fb = liftSelectionToFloating(tight, e.altKey);
              if (fb) {
                inter.mode = 'move-float';
                inter.startX = pt.x;
                inter.startY = pt.y;
                inter.itemOrigX = fb.x;
                inter.itemOrigY = fb.y;
                (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
              }
            }
          }
        }
        return;
      }

      if (tool === 'magic-wand') {
        const mask = computeMagicWandMask(
          activeLayer.canvas,
          pt.x,
          pt.y,
          wandTolerance
        );
        setSelection(mask);
        if (mask) {
          onNotify?.(
            `Varita Mágica: zona ${mask.bounds.w}×${mask.bounds.h}px seleccionada (arrastra dentro para mover o pulsa Supr)`
          );
        }
        return;
      }

      if (tool === 'select-rect') {
        setSelection(null);
        inter.mode = 'select-rect';
        inter.startX = pt.x;
        inter.startY = pt.y;
        setDraftRect({ x: pt.x, y: pt.y, w: 0, h: 0 });
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        return;
      }

      if (tool === 'select-lasso') {
        setSelection(null);
        inter.mode = 'select-lasso';
        setLassoPoints([{ x: pt.x, y: pt.y }]);
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        return;
      }
    }

    // 2. Check Decal interaction when tool === 'decal'
    if (tool === 'decal') {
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

    // 3. Check Text tool
    if (tool === 'text') {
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
      onAddTextAt(Math.round(pt.x), Math.round(pt.y), face?.id ?? null);
      return;
    }

    // 4. Eyedropper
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

    // 5. Paint.NET Clone Stamp (Alt+Click sets source anchor; drag clones seamlessly!)
    if (tool === 'clone') {
      if (e.altKey || !cloneAnchor) {
        setCloneAnchor({ x: Math.round(pt.x), y: Math.round(pt.y) });
        onNotify?.(
          `Origen de Clonado fijado en (${Math.round(pt.x)}, ${Math.round(pt.y)}) · Ahora pinta para clonar textura`
        );
        return;
      }
      onBeginStroke();
      const snap = createBlankCanvas();
      snap.getContext('2d')!.drawImage(activeLayer.canvas, 0, 0);
      cloneSnapshotRef.current = snap;
      cloneOffsetRef.current = {
        dx: cloneAnchor.x - pt.x,
        dy: cloneAnchor.y - pt.y,
      };
      inter.mode = 'clone';
      inter.lastX = pt.x;
      inter.lastY = pt.y;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      applyCloneStampSegment(
        activeLayer.canvas,
        snap,
        cloneOffsetRef.current.dx,
        cloneOffsetRef.current.dy,
        pt.x,
        pt.y,
        pt.x + 0.01,
        pt.y + 0.01,
        brushSize,
        brushOpacity
      );
      onCanvasMutated();
      return;
    }

    // 6. Paint.NET Blur / Soften Brush
    if (tool === 'blur-brush') {
      onBeginStroke();
      inter.mode = 'blur';
      inter.lastX = pt.x;
      inter.lastY = pt.y;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      applyBlurBrushSegment(
        activeLayer.canvas,
        pt.x,
        pt.y,
        pt.x + 0.01,
        pt.y + 0.01,
        brushSize,
        brushOpacity
      );
      onCanvasMutated();
      return;
    }

    // 7. Flood Fill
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

    // 8. Brush / Eraser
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

    // 9. Shape / Gradient preview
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

    if (inter.mode === 'select-rect') {
      setDraftRect({
        x: Math.min(inter.startX, pt.x),
        y: Math.min(inter.startY, pt.y),
        w: Math.abs(pt.x - inter.startX),
        h: Math.abs(pt.y - inter.startY),
      });
      return;
    }

    if (inter.mode === 'select-lasso') {
      setLassoPoints((prev) => {
        const last = prev[prev.length - 1];
        if (last && Math.hypot(pt.x - last.x, pt.y - last.y) < 2.5) return prev;
        return [...prev, { x: pt.x, y: pt.y }];
      });
      return;
    }

    if (inter.mode === 'move-float' && floating) {
      setFloating({
        ...floating,
        x: Math.round(inter.itemOrigX + (pt.x - inter.startX)),
        y: Math.round(inter.itemOrigY + (pt.y - inter.startY)),
      });
      return;
    }

    if (inter.mode === 'resize-float' && floating) {
      const dx = pt.x - inter.startX;
      const dy = pt.y - inter.startY;
      let nx = inter.itemOrigX;
      let ny = inter.itemOrigY;
      let nw = inter.itemOrigW;
      let nh = inter.itemOrigH;

      if (inter.resizeCorner === 'se') {
        nw = Math.max(6, inter.itemOrigW + dx);
        nh = Math.max(6, inter.itemOrigH + dy);
      } else if (inter.resizeCorner === 'sw') {
        nw = Math.max(6, inter.itemOrigW - dx);
        nx = inter.itemOrigX + (inter.itemOrigW - nw);
        nh = Math.max(6, inter.itemOrigH + dy);
      } else if (inter.resizeCorner === 'ne') {
        nw = Math.max(6, inter.itemOrigW + dx);
        nh = Math.max(6, inter.itemOrigH - dy);
        ny = inter.itemOrigY + (inter.itemOrigH - nh);
      } else {
        nw = Math.max(6, inter.itemOrigW - dx);
        nx = inter.itemOrigX + (inter.itemOrigW - nw);
        nh = Math.max(6, inter.itemOrigH - dy);
        ny = inter.itemOrigY + (inter.itemOrigH - nh);
      }
      if (e.shiftKey) {
        const aspect = inter.itemOrigH / Math.max(1, inter.itemOrigW);
        nh = Math.max(6, nw * aspect);
      }
      setFloating({
        ...floating,
        x: Math.round(nx),
        y: Math.round(ny),
        w: Math.round(nw),
        h: Math.round(nh),
      });
      return;
    }

    if (inter.mode === 'rotate-float' && floating) {
      const cx = floating.x + floating.w / 2;
      const cy = floating.y + floating.h / 2;
      const angle = Math.atan2(pt.y - cy, pt.x - cx) + Math.PI / 2;
      const snapped = e.shiftKey
        ? Math.round(angle / (Math.PI / 12)) * (Math.PI / 12)
        : angle;
      setFloating({ ...floating, rotation: snapped });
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

    if (inter.mode === 'clone' && activeLayer && !activeLayer.locked && cloneSnapshotRef.current) {
      applyCloneStampSegment(
        activeLayer.canvas,
        cloneSnapshotRef.current,
        cloneOffsetRef.current.dx,
        cloneOffsetRef.current.dy,
        inter.lastX,
        inter.lastY,
        pt.x,
        pt.y,
        brushSize,
        brushOpacity
      );
      inter.lastX = pt.x;
      inter.lastY = pt.y;
      onCanvasMutated();
      return;
    }

    if (inter.mode === 'blur' && activeLayer && !activeLayer.locked) {
      applyBlurBrushSegment(
        activeLayer.canvas,
        inter.lastX,
        inter.lastY,
        pt.x,
        pt.y,
        brushSize,
        brushOpacity
      );
      inter.lastX = pt.x;
      inter.lastY = pt.y;
      onCanvasMutated();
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

    if (inter.mode === 'select-rect' && draftRect) {
      const mask = buildRectSelectionMask(
        draftRect.x,
        draftRect.y,
        draftRect.w,
        draftRect.h
      );
      setSelection(mask);
      setDraftRect(null);
      if (mask) {
        onNotify?.(
          `Zona seleccionada (${mask.bounds.w}×${mask.bounds.h}px) · Arrastra dentro para mover o usa Ctrl+C/V`
        );
      }
    } else if (inter.mode === 'select-lasso') {
      const mask = buildPolygonSelectionMask(lassoPoints);
      setSelection(mask);
      setLassoPoints([]);
      if (mask) {
        onNotify?.(
          `Lazo seleccionado (${mask.bounds.w}×${mask.bounds.h}px) · Arrastra dentro para mover`
        );
      }
    } else if (inter.mode === 'shape' && activeLayer && !activeLayer.locked) {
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

  const hasSelectionOrFloat = Boolean(selection || floating);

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

      {/* Paint.NET Contextual Selection Action Bar (appears automatically when a zone is selected!) */}
      {(hasSelectionOrFloat || hasClipboard || tool === 'clone') && (
        <div className="selection-action-bar">
          {tool === 'clone' && !hasSelectionOrFloat && (
            <span className="sel-bar-hint">
              <strong>Tampón Clonar:</strong> Alt+Clic fija el punto origen{' '}
              {cloneAnchor ? `(X:${cloneAnchor.x} Y:${cloneAnchor.y})` : '(sin origen aún)'} · Arrastra para clonar
            </span>
          )}
          {hasSelectionOrFloat && (
            <>
              <span className="sel-bar-badge">
                {floating
                  ? `Móvil ${Math.round(floating.w)}×${Math.round(floating.h)}px`
                  : selection
                  ? `Selección ${selection.bounds.w}×${selection.bounds.h}px`
                  : 'Selección'}
              </span>
              <button
                className="sel-bar-btn"
                onClick={handleCopySelection}
                title="Copiar selección (Ctrl+C)"
              >
                <Copy size={12} />
                <span>Copiar</span>
              </button>
              <button
                className="sel-bar-btn"
                onClick={handleCutSelection}
                title="Cortar selección (Ctrl+X)"
              >
                <Scissors size={12} />
                <span>Cortar</span>
              </button>
              <button
                className="sel-bar-btn"
                onClick={() => handleTransformFloating('flipH')}
                title="Voltear selección horizontalmente"
              >
                <FlipHorizontal size={12} />
              </button>
              <button
                className="sel-bar-btn"
                onClick={() => handleTransformFloating('flipV')}
                title="Voltear selección verticalmente"
              >
                <FlipVertical size={12} />
              </button>
              <button
                className="sel-bar-btn"
                onClick={() => handleTransformFloating('rot90')}
                title="Rotar selección 90°"
              >
                <RotateCw size={12} />
              </button>
              <button
                className="sel-bar-btn danger"
                onClick={handleDeleteSelection}
                title="Borrar píxeles seleccionados (Supr)"
              >
                <Trash2 size={12} />
              </button>
              {floating && (
                <button
                  className="sel-bar-btn primary"
                  onClick={() => commitFloating(true)}
                  title="Aplicar transformación en la capa (Enter)"
                >
                  <Check size={12} />
                  <span>Aplicar</span>
                </button>
              )}
              <button
                className="sel-bar-btn"
                onClick={() => {
                  if (floating) commitFloating(true);
                  else setSelection(null);
                }}
                title="Deseleccionar (Ctrl+D / Esc)"
              >
                <X size={12} />
              </button>
            </>
          )}
          {hasClipboard && (
            <button
              className="sel-bar-btn"
              onClick={handlePasteClipboard}
              title="Pegar del portapapeles como selección móvil (Ctrl+V)"
            >
              <Clipboard size={12} />
              <span>Pegar</span>
            </button>
          )}
        </div>
      )}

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
          <span className="status-hint">
            Clic der: mover vista · M/Q/W/V: seleccionar y mover · Ctrl+C/V: copiar/pegar
          </span>
        </div>
      </div>
    </div>
  );
};
