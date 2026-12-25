import { GarmentState, Layer, ProjectFileData, SerializedLayer } from '../types';
import { createBlankCanvas } from '../engine/layerEngine';

function triggerBrowserDownload(filename: string, urlOrBlob: string | Blob) {
  const a = document.createElement('a');
  const url =
    typeof urlOrBlob === 'string'
      ? urlOrBlob
      : URL.createObjectURL(urlOrBlob);
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  if (typeof urlOrBlob !== 'string') {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export async function exportCanvasPNG(
  filename: string,
  canvas: HTMLCanvasElement
): Promise<string> {
  const dataUrl = canvas.toDataURL('image/png');
  if (window.desktopAPI?.isDesktop) {
    const res = await window.desktopAPI.savePNG(filename, dataUrl);
    if (res.canceled) return 'canceled';
    return res.filePath || filename;
  }
  triggerBrowserDownload(filename, dataUrl);
  return filename;
}

export async function exportDataUrlPNG(
  filename: string,
  dataUrl: string
): Promise<string> {
  if (window.desktopAPI?.isDesktop) {
    const res = await window.desktopAPI.savePNG(filename, dataUrl);
    if (res.canceled) return 'canceled';
    return res.filePath || filename;
  }
  triggerBrowserDownload(filename, dataUrl);
  return filename;
}

export async function exportBinaryPDN(
  filename: string,
  bytes: Uint8Array,
  base64Data: string
): Promise<string> {
  if (window.desktopAPI?.isDesktop && window.desktopAPI.savePDN) {
    const res = await window.desktopAPI.savePDN(filename, base64Data);
    if (res.canceled) return 'canceled';
    return res.filePath || filename;
  }
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: 'application/octet-stream' });
  triggerBrowserDownload(filename, blob);
  return filename;
}

export async function exportOutfitBundle(
  files: Array<{ name: string; base64Data: string; bytes?: Uint8Array }>
): Promise<{ ok: boolean; canceled?: boolean; label?: string }> {
  if (window.desktopAPI?.isDesktop && window.desktopAPI.saveBundle) {
    const res = await window.desktopAPI.saveBundle(
      files.map((f) => ({ name: f.name, base64Data: f.base64Data }))
    );
    if (res.canceled) return { ok: false, canceled: true };
    return { ok: true, label: res.folderPath || `${res.count} archivos` };
  }
  // Browser fallback: download each file cleanly
  for (const f of files) {
    if (f.bytes) {
      const copy = new Uint8Array(f.bytes.byteLength);
      copy.set(f.bytes);
      triggerBrowserDownload(f.name, new Blob([copy], { type: 'application/octet-stream' }));
    } else {
      triggerBrowserDownload(f.name, f.base64Data);
    }
  }
  return { ok: true, label: `${files.length} archivos` };
}

function serializeLayers(layers: Layer[]): SerializedLayer[] {
  return layers.map((l) => ({
    id: l.id,
    name: l.name,
    visible: l.visible,
    locked: l.locked,
    opacity: l.opacity,
    blendMode: l.blendMode,
    clipToBelow: l.clipToBelow,
    dataUrl: l.canvas.toDataURL('image/png'),
  }));
}

async function deserializeLayers(items: SerializedLayer[]): Promise<Layer[]> {
  return Promise.all(
    items.map(
      (item) =>
        new Promise<Layer>((resolve) => {
          const canvas = createBlankCanvas();
          const img = new Image();
          img.onload = () => {
            const ctx = canvas.getContext('2d');
            if (ctx) ctx.drawImage(img, 0, 0);
            resolve({
              id: item.id,
              name: item.name,
              visible: item.visible,
              locked: item.locked,
              opacity: item.opacity,
              blendMode: item.blendMode,
              clipToBelow: item.clipToBelow,
              canvas,
            });
          };
          img.onerror = () => {
            resolve({
              id: item.id,
              name: item.name,
              visible: item.visible,
              locked: item.locked,
              opacity: item.opacity,
              blendMode: item.blendMode,
              clipToBelow: item.clipToBelow,
              canvas,
            });
          };
          img.src = item.dataUrl;
        })
    )
  );
}

export function serializeProjectJSON(
  name: string,
  shirt: GarmentState,
  pants: GarmentState
): string {
  const payload: ProjectFileData = {
    version: 1,
    name,
    createdAt: new Date().toISOString(),
    shirt: {
      layers: serializeLayers(shirt.layers),
      decals: shirt.decals,
      texts: shirt.texts,
    },
    pants: {
      layers: serializeLayers(pants.layers),
      decals: pants.decals,
      texts: pants.texts,
    },
  };
  return JSON.stringify(payload, null, 2);
}

export async function saveBloxProject(
  name: string,
  shirt: GarmentState,
  pants: GarmentState
): Promise<string> {
  const json = serializeProjectJSON(name, shirt, pants);
  const safeName = `${name.replace(/[^a-zA-Z0-9_-]/g, '_') || 'outfit'}.blox`;

  if (window.desktopAPI?.isDesktop) {
    const res = await window.desktopAPI.saveProject(safeName, json);
    if (res.canceled) return 'canceled';
    return res.filePath || safeName;
  }

  const blob = new Blob([json], { type: 'application/json' });
  triggerBrowserDownload(safeName, blob);
  return safeName;
}

export async function parseBloxProjectJSON(
  jsonText: string
): Promise<{
  name: string;
  shirt: GarmentState;
  pants: GarmentState;
}> {
  const data = JSON.parse(jsonText) as ProjectFileData;
  const shirtLayers = await deserializeLayers(data.shirt.layers);
  const pantsLayers = await deserializeLayers(data.pants.layers);
  return {
    name: data.name || 'Proyecto Importado',
    shirt: {
      layers: shirtLayers,
      activeLayerId: shirtLayers[shirtLayers.length - 1]?.id ?? '',
      decals: data.shirt.decals || [],
      texts: data.shirt.texts || [],
    },
    pants: {
      layers: pantsLayers,
      activeLayerId: pantsLayers[pantsLayers.length - 1]?.id ?? '',
      decals: data.pants.decals || [],
      texts: data.pants.texts || [],
    },
  };
}
