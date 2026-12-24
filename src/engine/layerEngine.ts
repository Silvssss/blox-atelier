import {
  BlendMode,
  BrushStyle,
  DecalItem,
  Layer,
  TextOverlayItem,
  UVFace,
} from '../types';
import {
  getFaceAtPoint,
  getLimbMirroredPoint,
  getLimbMirroredPointForFace,
  getNearestFace,
  getTorsoMirroredPoint,
  getTorsoMirroredPointForFace,
  getUVMask,
  LIMB_MIRROR_PAIRS,
  TEMPLATE_HEIGHT,
  TEMPLATE_WIDTH,
  UV_FACE_MAP,
  UV_FACES,
} from './robloxUV';
import { hexToRgb } from './colorUtils';

let layerSeq = 1;

export function createBlankCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = TEMPLATE_WIDTH;
  c.height = TEMPLATE_HEIGHT;
  return c;
}

export function createLayer(
  name: string,
  options?: Partial<Omit<Layer, 'id' | 'name' | 'canvas'>>
): Layer {
  return {
    id: `layer_${Date.now()}_${layerSeq++}`,
    name,
    visible: options?.visible ?? true,
    locked: options?.locked ?? false,
    opacity: options?.opacity ?? 1,
    blendMode: options?.blendMode ?? 'source-over',
    clipToBelow: options?.clipToBelow ?? false,
    canvas: createBlankCanvas(),
  };
}

export function cloneLayer(layer: Layer, newName?: string): Layer {
  const copy = createLayer(newName ?? `${layer.name} (Copia)`, {
    visible: layer.visible,
    locked: layer.locked,
    opacity: layer.opacity,
    blendMode: layer.blendMode,
    clipToBelow: layer.clipToBelow,
  });
  const ctx = copy.canvas.getContext('2d');
  if (ctx) ctx.drawImage(layer.canvas, 0, 0);
  return copy;
}

export function snapshotLayers(layers: Layer[]): Array<{
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  opacity: number;
  blendMode: BlendMode;
  clipToBelow: boolean;
  imageData: ImageData;
}> {
  return layers.map((l) => {
    const ctx = l.canvas.getContext('2d')!;
    return {
      id: l.id,
      name: l.name,
      visible: l.visible,
      locked: l.locked,
      opacity: l.opacity,
      blendMode: l.blendMode,
      clipToBelow: l.clipToBelow,
      imageData: ctx.getImageData(0, 0, TEMPLATE_WIDTH, TEMPLATE_HEIGHT),
    };
  });
}

export function restoreLayersFromSnapshot(
  snap: ReturnType<typeof snapshotLayers>
): Layer[] {
  return snap.map((s) => {
    const c = createBlankCanvas();
    const ctx = c.getContext('2d')!;
    ctx.putImageData(s.imageData, 0, 0);
    return {
      id: s.id,
      name: s.name,
      visible: s.visible,
      locked: s.locked,
      opacity: s.opacity,
      blendMode: s.blendMode,
      clipToBelow: s.clipToBelow,
      canvas: c,
    };
  });
}

// Cache loaded HTMLImageElements for decals
const decalImgCache = new Map<string, HTMLImageElement>();

export function getOrLoadDecalImage(
  src: string,
  onLoad?: () => void
): HTMLImageElement | null {
  const existing = decalImgCache.get(src);
  if (existing && existing.complete && existing.naturalWidth > 0) {
    return existing;
  }
  if (!existing) {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (onLoad) onLoad();
    };
    img.src = src;
    decalImgCache.set(src, img);
  }
  return null;
}

/**
 * Composite all visible layers, decals, and text overlays into a single 585x559 output canvas.
 */
export function compositeGarment(
  targetCanvas: HTMLCanvasElement,
  layers: Layer[],
  decals: DecalItem[],
  texts: TextOverlayItem[],
  options?: { clearDeadSpace?: boolean; onDecalLoad?: () => void }
) {
  const ctx = targetCanvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, TEMPLATE_WIDTH, TEMPLATE_HEIGHT);

  const tempCanvas = createBlankCanvas();
  const tempCtx = tempCanvas.getContext('2d')!;

  // Bottom-to-top rendering (layers[0] is bottom, layers[length-1] is top)
  for (let i = 0; i < layers.length; i++) {
    const layer = layers[i];
    if (!layer.visible || layer.opacity <= 0) continue;

    if (layer.clipToBelow && i > 0) {
      // Clip this layer strictly to the alpha of everything already rendered below
      tempCtx.clearRect(0, 0, TEMPLATE_WIDTH, TEMPLATE_HEIGHT);
      tempCtx.globalCompositeOperation = 'source-over';
      tempCtx.drawImage(targetCanvas, 0, 0);
      tempCtx.globalCompositeOperation = 'source-in';
      tempCtx.drawImage(layer.canvas, 0, 0);

      ctx.save();
      ctx.globalAlpha = layer.opacity;
      ctx.globalCompositeOperation = layer.blendMode;
      ctx.drawImage(tempCanvas, 0, 0);
      ctx.restore();
    } else {
      ctx.save();
      ctx.globalAlpha = layer.opacity;
      ctx.globalCompositeOperation = layer.blendMode;
      ctx.drawImage(layer.canvas, 0, 0);
      ctx.restore();
    }
  }

  // Render Decals (Images / Logos / Stickers)
  for (const d of decals) {
    const img = getOrLoadDecalImage(d.imageSrc, options?.onDecalLoad);
    if (!img) continue;
    ctx.save();
    if (d.clipFaceId && UV_FACE_MAP[d.clipFaceId]) {
      const f = UV_FACE_MAP[d.clipFaceId];
      ctx.beginPath();
      ctx.rect(f.x, f.y, f.w, f.h);
      ctx.clip();
    }
    ctx.globalAlpha = d.opacity;
    ctx.translate(d.x + d.w / 2, d.y + d.h / 2);
    ctx.rotate((d.rotation * Math.PI) / 180);
    ctx.scale(d.flipX ? -1 : 1, 1);
    ctx.drawImage(img, -d.w / 2, -d.h / 2, d.w, d.h);
    ctx.restore();
  }

  // Render Vector Text Overlays
  for (const t of texts) {
    if (!t.text.trim()) continue;
    ctx.save();
    if (t.clipFaceId && UV_FACE_MAP[t.clipFaceId]) {
      const f = UV_FACE_MAP[t.clipFaceId];
      ctx.beginPath();
      ctx.rect(f.x, f.y, f.w, f.h);
      ctx.clip();
    }
    ctx.translate(t.x, t.y);
    ctx.rotate((t.rotation * Math.PI) / 180);
    ctx.font = `${t.bold ? '800 ' : '600 '}${t.fontSize}px ${t.fontFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (t.strokeWidth > 0) {
      ctx.strokeStyle = t.strokeColor;
      ctx.lineWidth = t.strokeWidth * 2;
      ctx.lineJoin = 'round';
      ctx.strokeText(t.text, 0, 0);
    }
    ctx.fillStyle = t.color;
    ctx.fillText(t.text, 0, 0);
    ctx.restore();
  }

  if (options?.clearDeadSpace) {
    clearDeadSpaceOnCanvas(targetCanvas, 0);
  }
}

/**
 * Erase all pixels outside the 18 official Roblox UV faces.
 */
export function clearDeadSpaceOnCanvas(
  canvas: HTMLCanvasElement,
  bleedPx = 0
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const img = ctx.getImageData(0, 0, TEMPLATE_WIDTH, TEMPLATE_HEIGHT);
  const mask = getUVMask(bleedPx);
  const d = img.data;
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) {
      d[i * 4 + 3] = 0;
    }
  }
  ctx.putImageData(img, 0, 0);
}

/**
 * Draw a brush or eraser stroke segment with optional UV face clipping,
 * horizontal torso symmetry, and live Right<->Left limb synchronization.
 */
export function drawBrushSegment(
  canvas: HTMLCanvasElement,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  opts: {
    color: string;
    size: number;
    opacity: number;
    style: BrushStyle;
    isEraser: boolean;
    clipFace: UVFace | null;
    mirrorTorso: boolean;
    syncLimbs: boolean;
  }
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const paintStroke = (
    ax: number,
    ay: number,
    bx: number,
    by: number,
    clip: UVFace | null
  ) => {
    ctx.save();
    if (clip) {
      ctx.beginPath();
      ctx.rect(clip.x, clip.y, clip.w, clip.h);
      ctx.clip();
    }
    ctx.globalCompositeOperation = opts.isEraser
      ? 'destination-out'
      : 'source-over';
    ctx.globalAlpha = opts.opacity;

    if (opts.style === 'pixel') {
      // Bresenham pixel-crisp brush
      ctx.fillStyle = opts.color;
      const dist = Math.max(Math.abs(bx - ax), Math.abs(by - ay), 1);
      const r = Math.max(1, Math.round(opts.size));
      const half = Math.floor(r / 2);
      for (let i = 0; i <= dist; i++) {
        const px = Math.round(ax + ((bx - ax) * i) / dist) - half;
        const py = Math.round(ay + ((by - ay) * i) / dist) - half;
        ctx.fillRect(px, py, r, r);
      }
    } else if (opts.style === 'stitch') {
      // Realistic clothing stitch dashed line
      ctx.strokeStyle = opts.color;
      ctx.lineWidth = Math.max(1, opts.size * 0.45);
      ctx.lineCap = 'butt';
      ctx.setLineDash([Math.max(3, opts.size * 1.1), Math.max(2, opts.size * 0.7)]);
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
    } else if (opts.style === 'soft') {
      const dist = Math.hypot(bx - ax, by - ay);
      const step = Math.max(1, opts.size * 0.22);
      const steps = Math.max(1, Math.ceil(dist / step));
      const radius = Math.max(1, opts.size / 2);
      const { r, g, b } = hexToRgb(opts.color);
      for (let i = 0; i <= steps; i++) {
        const px = ax + ((bx - ax) * i) / steps;
        const py = ay + ((by - ay) * i) / steps;
        const grad = ctx.createRadialGradient(px, py, 0, px, py, radius);
        grad.addColorStop(0, `rgba(${r},${g},${b},1)`);
        grad.addColorStop(0.5, `rgba(${r},${g},${b},0.45)`);
        grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(px, py, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.strokeStyle = opts.color;
      ctx.lineWidth = opts.size;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
    }
    ctx.restore();
  };

  paintStroke(x0, y0, x1, y1, opts.clipFace);

  // Collect all UV faces touched by this segment (handles fast strokes & edge overshoots!)
  const touchedFaces: UVFace[] = [];
  if (opts.clipFace) {
    touchedFaces.push(opts.clipFace);
  } else {
    const minX = Math.min(x0, x1) - opts.size * 0.5;
    const maxX = Math.max(x0, x1) + opts.size * 0.5;
    const minY = Math.min(y0, y1) - opts.size * 0.5;
    const maxY = Math.max(y0, y1) + opts.size * 0.5;
    for (const f of UV_FACES) {
      if (maxX >= f.x && minX <= f.x + f.w && maxY >= f.y && minY <= f.y + f.h) {
        touchedFaces.push(f);
      }
    }
    if (touchedFaces.length === 0) {
      const near = getNearestFace((x0 + x1) / 2, (y0 + y1) / 2, Math.max(12, opts.size));
      if (near) touchedFaces.push(near);
    }
  }

  // Horizontal Torso Symmetry (always clips mirrored stroke to its corresponding torso face)
  if (opts.mirrorTorso) {
    for (const refFace of touchedFaces) {
      if (refFace.part !== 'torso') continue;
      const m0 = getTorsoMirroredPointForFace(x0, y0, refFace);
      const m1 = getTorsoMirroredPointForFace(x1, y1, refFace);
      if (m0 && m1) {
        paintStroke(m0.x, m0.y, m1.x, m1.y, m0.face);
      }
    }
  }

  // Live Right <-> Left Limb Sync (always clips mirrored stroke to its anatomical partner face)
  if (opts.syncLimbs) {
    for (const refFace of touchedFaces) {
      if (refFace.part === 'torso') continue;
      const m0 = getLimbMirroredPointForFace(x0, y0, refFace);
      const m1 = getLimbMirroredPointForFace(x1, y1, refFace);
      if (m0 && m1) {
        paintStroke(m0.x, m0.y, m1.x, m1.y, m0.face);
      }
    }
  }
}

/**
 * UV-zone-aware Flood Fill (Paint Bucket).
 * Never leaks into dead space if started inside a UV face!
 */
export function floodFillLayer(
  canvas: HTMLCanvasElement,
  startX: number,
  startY: number,
  fillHex: string,
  opts: {
    tolerance?: number;
    fillWholeFace?: boolean;
    syncLimbs?: boolean;
    mirrorTorso?: boolean;
  }
) {
  const sx = Math.floor(startX);
  const sy = Math.floor(startY);
  if (sx < 0 || sy < 0 || sx >= TEMPLATE_WIDTH || sy >= TEMPLATE_HEIGHT) return;

  const face = getFaceAtPoint(sx, sy);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const runFillAt = (fx: number, fy: number, boundFace: UVFace | null) => {
    if (opts.fillWholeFace && boundFace) {
      ctx.save();
      ctx.fillStyle = fillHex;
      ctx.fillRect(boundFace.x, boundFace.y, boundFace.w, boundFace.h);
      ctx.restore();
      return;
    }

    const minX = boundFace ? boundFace.x : 0;
    const minY = boundFace ? boundFace.y : 0;
    const maxX = boundFace ? boundFace.x + boundFace.w - 1 : TEMPLATE_WIDTH - 1;
    const maxY = boundFace ? boundFace.y + boundFace.h - 1 : TEMPLATE_HEIGHT - 1;

    const img = ctx.getImageData(0, 0, TEMPLATE_WIDTH, TEMPLATE_HEIGHT);
    const data = img.data;
    const startIdx = (fy * TEMPLATE_WIDTH + fx) * 4;
    const sr = data[startIdx];
    const sg = data[startIdx + 1];
    const sb = data[startIdx + 2];
    const sa = data[startIdx + 3];

    const fill = hexToRgb(fillHex);
    if (sr === fill.r && sg === fill.g && sb === fill.b && sa === 255) return;

    const tol = (opts.tolerance ?? 24) * 3;
    const visited = new Uint8Array(TEMPLATE_WIDTH * TEMPLATE_HEIGHT);
    const stack: number[] = [fy * TEMPLATE_WIDTH + fx];
    visited[fy * TEMPLATE_WIDTH + fx] = 1;

    while (stack.length > 0) {
      const idx = stack.pop()!;
      const p = idx * 4;
      data[p] = fill.r;
      data[p + 1] = fill.g;
      data[p + 2] = fill.b;
      data[p + 3] = 255;

      const x = idx % TEMPLATE_WIDTH;
      const y = (idx - x) / TEMPLATE_WIDTH;

      const neighbors = [
        [x - 1, y],
        [x + 1, y],
        [x, y - 1],
        [x, y + 1],
      ];

      for (const [nx, ny] of neighbors) {
        if (nx < minX || nx > maxX || ny < minY || ny > maxY) continue;
        const nIdx = ny * TEMPLATE_WIDTH + nx;
        if (visited[nIdx]) continue;
        const np = nIdx * 4;
        const diff =
          Math.abs(data[np] - sr) +
          Math.abs(data[np + 1] - sg) +
          Math.abs(data[np + 2] - sb) +
          Math.abs(data[np + 3] - sa);
        if (diff <= tol) {
          visited[nIdx] = 1;
          stack.push(nIdx);
        }
      }
    }

    ctx.putImageData(img, 0, 0);
  };

  runFillAt(sx, sy, face);

  if (opts.syncLimbs && face && face.part !== 'torso') {
    const m = getLimbMirroredPoint(sx, sy);
    if (m) runFillAt(Math.floor(m.x), Math.floor(m.y), m.face);
  }
  if (opts.mirrorTorso && face && face.part === 'torso') {
    const m = getTorsoMirroredPoint(sx, sy);
    if (m && m.face.id !== face.id) {
      runFillAt(Math.floor(m.x), Math.floor(m.y), m.face);
    }
  }
}

/**
 * Copy all pixels from one limb to the other (anatomically mirrored!) on a layer.
 */
export function mirrorLimbOnLayer(
  canvas: HTMLCanvasElement,
  direction: 'right-to-left' | 'left-to-right'
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const temp = createBlankCanvas();
  const tctx = temp.getContext('2d')!;
  tctx.drawImage(canvas, 0, 0);

  for (const [rId, lId] of LIMB_MIRROR_PAIRS) {
    const src = UV_FACE_MAP[direction === 'right-to-left' ? rId : lId];
    const dst = UV_FACE_MAP[direction === 'right-to-left' ? lId : rId];

    ctx.save();
    ctx.clearRect(dst.x, dst.y, dst.w, dst.h);
    ctx.translate(dst.x + dst.w, dst.y);
    ctx.scale(-1, 1);
    ctx.drawImage(temp, src.x, src.y, src.w, src.h, 0, 0, dst.w, dst.h);
    ctx.restore();
  }
}

/**
 * Fill an entire body part group ('torso', 'rightLimb', 'leftLimb', or 'all') with a solid color.
 */
export function fillPartGroup(
  canvas: HTMLCanvasElement,
  group: 'all' | 'torso' | 'rightLimb' | 'leftLimb',
  color: string
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.save();
  ctx.fillStyle = color;
  for (const f of UV_FACES) {
    if (group === 'all' || f.part === group) {
      ctx.fillRect(f.x, f.y, f.w, f.h);
    }
  }
  ctx.restore();
}
