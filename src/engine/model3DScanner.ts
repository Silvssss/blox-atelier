import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { CharacterPoseMode } from './aiClothingEngine';
import { rgbToHex } from './colorUtils';

export type TextureMapChannel = 'albedo' | 'normal' | 'roughness' | 'alpha';
export type TextureLayerBlend = 'source-over' | 'multiply' | 'overlay' | 'screen';

export interface Model3DMaterialSlot {
  id: string;
  name: string;
  meshCount: number;
  hasEmbeddedTexture: boolean;
  baseColorHex: string;
}

export interface Model3DTextureLayer {
  id: string;
  name: string;
  dataUrl: string;
  targetMaterialId: string; // 'all' or Model3DMaterialSlot.id
  channel: TextureMapChannel;
  blendMode: TextureLayerBlend;
  opacity: number; // 0..1
  visible: boolean;
  flipY: boolean; // false for standard GLB/GLTF UVs, true for OBJ/FBX or flipped textures
}

export interface Scanned3DModelResult {
  fileName: string;
  format: 'glb' | 'gltf' | 'obj' | 'fbx';
  frontDataUrl: string;
  backDataUrl: string;
  rightDataUrl: string;
  leftDataUrl: string;
  previewDataUrl: string;
  meshNames: string[];
  materialColors: Array<{ name: string; hex: string }>;
  materialSlots: Model3DMaterialSlot[];
  hasAnyEmbeddedTexture: boolean;
  detectedPose: CharacterPoseMode;
  meshCount: number;
}

interface InternalSlotRef {
  slot: Model3DMaterialSlot;
  materials: THREE.MeshStandardMaterial[];
  originalMaps: Array<THREE.Texture | null>;
  originalColors: THREE.Color[];
  generatedTextures: THREE.Texture[];
}

export interface Loaded3DModelSession {
  fileName: string;
  format: 'glb' | 'gltf' | 'obj' | 'fbx';
  root: THREE.Object3D;
  normSize: THREE.Vector3;
  detectedPose: CharacterPoseMode;
  meshCount: number;
  meshNames: string[];
  slotRefs: InternalSlotRef[];
  dispose: () => void;
}

function sampleMaterialHex(mat: THREE.Material): string | null {
  const anyMat = mat as any;
  if (anyMat.map && anyMat.map.image) {
    try {
      const img = anyMat.map.image;
      const c = document.createElement('canvas');
      c.width = 24;
      c.height = 24;
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, 24, 24);
        const d = ctx.getImageData(0, 0, 24, 24).data;
        let r = 0,
          g = 0,
          b = 0,
          cnt = 0;
        for (let i = 0; i < d.length; i += 4) {
          if (d[i + 3] < 120) continue;
          r += d[i];
          g += d[i + 1];
          b += d[i + 2];
          cnt++;
        }
        if (cnt > 0) return rgbToHex(r / cnt, g / cnt, b / cnt);
      }
    } catch {
      // fall through
    }
  }
  if (anyMat.color && typeof anyMat.color.r === 'number') {
    return rgbToHex(
      Math.round(anyMat.color.r * 255),
      Math.round(anyMat.color.g * 255),
      Math.round(anyMat.color.b * 255)
    );
  }
  return null;
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('No se pudo leer la imagen de textura.'));
    img.src = src;
  });
}

/**
 * Renders 4 clean flat-lit orthographic views + 3/4 preview from an active Loaded3DModelSession.
 */
function captureSessionViews(session: Loaded3DModelSession): Scanned3DModelResult {
  const renderW = 512;
  const renderH = 640;
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: true,
  });
  renderer.setSize(renderW, renderH);
  renderer.setPixelRatio(1);
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.add(session.root);

  // Even 360° studio lighting so textures & colors read cleanly without harsh dark shadows
  scene.add(new THREE.AmbientLight(0xffffff, 1.4));
  const frontLight = new THREE.DirectionalLight(0xffffff, 0.72);
  frontLight.position.set(2, 4, 6);
  const backLight = new THREE.DirectionalLight(0xffffff, 0.72);
  backLight.position.set(-2, 4, -6);
  const sideLightA = new THREE.DirectionalLight(0xf8fafc, 0.45);
  sideLightA.position.set(6, 1, 0);
  const sideLightB = new THREE.DirectionalLight(0xf8fafc, 0.45);
  sideLightB.position.set(-6, 1, 0);
  scene.add(frontLight, backLight, sideLightA, sideLightB);

  const halfH = Math.max(
    session.normSize.y * 0.56,
    session.normSize.x * 0.56 * (renderH / renderW),
    1.08
  );
  const halfW = halfH * (renderW / renderH);
  const cam = new THREE.OrthographicCamera(-halfW, halfW, halfH, -halfH, 0.1, 40);

  const captureFrom = (x: number, y: number, z: number): string => {
    cam.position.set(x, y, z);
    cam.lookAt(0, 0, 0);
    cam.updateProjectionMatrix();
    renderer.render(scene, cam);
    return renderer.domElement.toDataURL('image/png');
  };

  const frontDataUrl = captureFrom(0, 0, 8);
  const backDataUrl = captureFrom(0, 0, -8);
  const rightDataUrl = captureFrom(-8, 0, 0);
  const leftDataUrl = captureFrom(8, 0, 0);
  const previewDataUrl = captureFrom(3.8, 1.4, 7.2);

  scene.remove(session.root);
  renderer.dispose();

  const materialColors: Array<{ name: string; hex: string }> = [];
  for (const ref of session.slotRefs) {
    const firstMat = ref.materials[0];
    const hex = (firstMat && sampleMaterialHex(firstMat)) || ref.slot.baseColorHex;
    materialColors.push({ name: ref.slot.name, hex });
  }

  return {
    fileName: session.fileName,
    format: session.format,
    frontDataUrl,
    backDataUrl,
    rightDataUrl,
    leftDataUrl,
    previewDataUrl,
    meshNames: session.meshNames,
    materialColors,
    materialSlots: session.slotRefs.map((r) => r.slot),
    hasAnyEmbeddedTexture: session.slotRefs.some((r) => r.slot.hasEmbeddedTexture),
    detectedPose: session.detectedPose,
    meshCount: session.meshCount,
  };
}

/**
 * Loads a 3D character model (.glb, .gltf, .obj, .fbx) into a persistent session so users can
 * stack Blender-style texture layers onto specific material slots (or all meshes) and re-render live!
 */
export async function load3DModelSession(file: File): Promise<{
  session: Loaded3DModelSession;
  initialScan: Scanned3DModelResult;
}> {
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  if (!['glb', 'gltf', 'obj', 'fbx'].includes(ext)) {
    throw new Error(
      'Formato 3D no soportado. Usa archivos .glb, .gltf, .obj o .fbx.'
    );
  }

  let root: THREE.Object3D;
  const buffer = await file.arrayBuffer();

  if (ext === 'glb' || ext === 'gltf') {
    const loader = new GLTFLoader();
    root = await new Promise<THREE.Object3D>((resolve, reject) => {
      loader.parse(
        buffer,
        '',
        (gltf) => resolve(gltf.scene || gltf.scenes[0]),
        (err) => reject(err || new Error('No se pudo leer el archivo GLB/GLTF.'))
      );
    });
  } else if (ext === 'obj') {
    const text = new TextDecoder().decode(buffer);
    const loader = new OBJLoader();
    root = loader.parse(text);
  } else {
    const loader = new FBXLoader();
    root = loader.parse(buffer, '');
  }

  const meshNamesSet = new Set<string>();
  const slotMap = new Map<string, InternalSlotRef>();
  let meshCount = 0;

  root.traverse((obj) => {
    if (obj.name && obj.name.trim()) {
      meshNamesSet.add(obj.name.trim());
    }
    if ((obj as THREE.Mesh).isMesh) {
      meshCount++;
      const mesh = obj as THREE.Mesh;
      const rawMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];

      const stdMats = rawMats.map((rawMat, idx) => {
        const anyM = rawMat as any;
        const slotName =
          (rawMat?.name && rawMat.name.trim()) ||
          (mesh.name && mesh.name.trim()) ||
          `Material_${slotMap.size + 1}`;
        if (rawMat?.name && rawMat.name.trim()) meshNamesSet.add(rawMat.name.trim());

        const std = new THREE.MeshStandardMaterial({
          name: slotName,
          color: anyM?.color ? anyM.color.clone() : new THREE.Color('#cbd5e1'),
          map: anyM?.map || null,
          normalMap: anyM?.normalMap || null,
          roughnessMap: anyM?.roughnessMap || null,
          alphaMap: anyM?.alphaMap || null,
          roughness: typeof anyM?.roughness === 'number' ? anyM.roughness : 0.72,
          metalness: typeof anyM?.metalness === 'number' ? anyM.metalness : 0.08,
          transparent: Boolean(anyM?.transparent || anyM?.alphaMap),
          alphaTest: anyM?.alphaTest || 0,
          side: THREE.DoubleSide,
        });

        const slotKey = slotName.toLowerCase();
        let entry = slotMap.get(slotKey);
        if (!entry) {
          const baseHex = sampleMaterialHex(std) || '#cbd5e1';
          entry = {
            slot: {
              id: `slot_${slotMap.size}_${idx}`,
              name: slotName,
              meshCount: 0,
              hasEmbeddedTexture: Boolean(std.map),
              baseColorHex: baseHex,
            },
            materials: [],
            originalMaps: [],
            originalColors: [],
            generatedTextures: [],
          };
          slotMap.set(slotKey, entry);
        }
        entry.slot.meshCount++;
        if (std.map) entry.slot.hasEmbeddedTexture = true;
        entry.materials.push(std);
        entry.originalMaps.push(std.map || null);
        entry.originalColors.push(std.color.clone());
        return std;
      });

      mesh.material = Array.isArray(mesh.material) ? stdMats : stdMats[0];
    }
  });

  if (meshCount === 0) {
    throw new Error('El archivo 3D no contiene mallas visibles.');
  }

  // Normalize height to 2.0 units and center at origin
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const maxDim = Math.max(size.x, size.y, size.z, 0.001);
  const targetScale = 2.0 / Math.max(size.y, maxDim * 0.65);
  root.scale.multiplyScalar(targetScale);
  root.position.set(
    -center.x * targetScale,
    -center.y * targetScale,
    -center.z * targetScale
  );

  const normBox = new THREE.Box3().setFromObject(root);
  const normSize = new THREE.Vector3();
  normBox.getSize(normSize);
  const aspect = normSize.x / Math.max(0.01, normSize.y);
  const detectedPose: CharacterPoseMode =
    aspect > 0.74 ? 't-pose' : aspect > 0.54 ? 'a-pose' : 'vertical-arms';

  const slotRefs = Array.from(slotMap.values());

  const session: Loaded3DModelSession = {
    fileName: file.name,
    format: ext as 'glb' | 'gltf' | 'obj' | 'fbx',
    root,
    normSize,
    detectedPose,
    meshCount,
    meshNames: Array.from(meshNamesSet),
    slotRefs,
    dispose: () => {
      for (const ref of slotRefs) {
        ref.generatedTextures.forEach((t) => t.dispose());
        ref.generatedTextures = [];
      }
      root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry?.dispose();
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          mats.forEach((mat) => mat?.dispose?.());
        }
      });
    },
  };

  const initialScan = captureSessionViews(session);
  return { session, initialScan };
}

/**
 * Blender-style Layered Texture Compositor!
 * Composites stacked albedo layers (with blend modes, opacity, visibility, material slot targeting, and Flip-Y)
 * plus Normal / Roughness / Alpha maps directly onto the loaded 3D model, then re-captures clean orthographic views!
 */
export async function applyTextureLayersTo3DModel(
  session: Loaded3DModelSession,
  layers: Model3DTextureLayer[]
): Promise<Scanned3DModelResult> {
  // Preload all visible texture layer images in parallel
  const visibleLayers = layers.filter((l) => l.visible);
  const loadedImages = new Map<string, HTMLImageElement>();
  await Promise.all(
    visibleLayers.map(async (layer) => {
      try {
        const img = await loadHtmlImage(layer.dataUrl);
        loadedImages.set(layer.id, img);
      } catch {
        // skip unreadable layer
      }
    })
  );

  for (const ref of session.slotRefs) {
    // Clean up previous dynamically composited textures on this slot
    ref.generatedTextures.forEach((t) => t.dispose());
    ref.generatedTextures = [];

    const slotLayers = visibleLayers.filter(
      (l) => l.targetMaterialId === 'all' || l.targetMaterialId === ref.slot.id
    );
    const albedoLayers = slotLayers.filter((l) => l.channel === 'albedo');
    const normalLayer = [...slotLayers].reverse().find((l) => l.channel === 'normal');
    const roughLayer = [...slotLayers].reverse().find((l) => l.channel === 'roughness');
    const alphaLayer = [...slotLayers].reverse().find((l) => l.channel === 'alpha');

    // Composite stacked Albedo layers onto a crisp 1024x1024 canvas (bottom -> top, just like Blender Mix Color!)
    let compositedAlbedoTex: THREE.CanvasTexture | null = null;
    if (albedoLayers.length > 0) {
      const comp = document.createElement('canvas');
      comp.width = 1024;
      comp.height = 1024;
      const cctx = comp.getContext('2d')!;

      // Base under-layer: keep embedded original texture if present so transparent overlay layers work cleanly!
      const origTex = ref.originalMaps[0];
      if (origTex && (origTex as any).image) {
        try {
          cctx.drawImage((origTex as any).image, 0, 0, comp.width, comp.height);
        } catch {
          // ignore
        }
      }

      for (const layer of albedoLayers) {
        const img = loadedImages.get(layer.id);
        if (!img) continue;
        cctx.save();
        cctx.globalCompositeOperation = layer.blendMode;
        cctx.globalAlpha = Math.max(0, Math.min(1, layer.opacity));
        cctx.drawImage(img, 0, 0, comp.width, comp.height);
        cctx.restore();
      }

      const tex = new THREE.CanvasTexture(comp);
      tex.colorSpace = THREE.SRGBColorSpace;
      // Use top-most albedo layer's flipY preference (GLB defaults false, OBJ/FBX defaults true)
      tex.flipY = albedoLayers[albedoLayers.length - 1].flipY;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.needsUpdate = true;
      compositedAlbedoTex = tex;
      ref.generatedTextures.push(tex);
    }

    // Optional Normal / Roughness / Alpha maps
    const makeChannelTex = (layer?: Model3DTextureLayer): THREE.Texture | null => {
      if (!layer) return null;
      const img = loadedImages.get(layer.id);
      if (!img) return null;
      const t = new THREE.Texture(img);
      t.flipY = layer.flipY;
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.needsUpdate = true;
      ref.generatedTextures.push(t);
      return t;
    };

    const normalTex = makeChannelTex(normalLayer);
    const roughTex = makeChannelTex(roughLayer);
    const alphaTex = makeChannelTex(alphaLayer);

    ref.materials.forEach((mat, i) => {
      if (compositedAlbedoTex) {
        mat.map = compositedAlbedoTex;
        // Set material tint to white so uploaded albedo colors stay 100% true (never darkened by gray base!)
        mat.color.set('#ffffff');
      } else {
        mat.map = ref.originalMaps[i];
        mat.color.copy(ref.originalColors[i]);
      }

      mat.normalMap = normalTex;
      mat.roughnessMap = roughTex;
      mat.alphaMap = alphaTex;
      if (alphaTex) {
        mat.transparent = true;
        mat.alphaTest = 0.25;
      }
      mat.needsUpdate = true;
    });
  }

  return captureSessionViews(session);
}

/**
 * Smartly matches an uploaded texture filename (e.g. "corset_diffuse.png", "body_normal.png")
 * to the closest Material Slot & Map Channel automatically!
 */
export function guessTextureLayerAssignment(
  fileName: string,
  slots: Model3DMaterialSlot[],
  format: 'glb' | 'gltf' | 'obj' | 'fbx'
): {
  targetMaterialId: string;
  channel: TextureMapChannel;
  flipY: boolean;
} {
  const lower = fileName.toLowerCase();

  let channel: TextureMapChannel = 'albedo';
  if (/(normal|_nrm|_nor\b|bump)/.test(lower)) channel = 'normal';
  else if (/(rough|_rgh|gloss)/.test(lower)) channel = 'roughness';
  else if (/(alpha|opacity|mask|transp)/.test(lower)) channel = 'alpha';

  // Match filename tokens against 3D model material slot names
  let targetMaterialId = 'all';
  if (slots.length > 1) {
    const cleanFile = lower.replace(/\.[^.]+$/, '');
    let bestScore = 0;
    for (const s of slots) {
      const tokens = s.name
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((t) => t.length >= 3 && t !== 'material' && t !== 'mat');
      let score = 0;
      for (const tok of tokens) {
        if (cleanFile.includes(tok)) score += tok.length;
      }
      if (score > bestScore) {
        bestScore = score;
        targetMaterialId = s.id;
      }
    }
  }

  // Standard glTF/GLB UVs use flipY=false; OBJ/FBX typically use flipY=true
  const flipY = format === 'obj' || format === 'fbx';

  return { targetMaterialId, channel, flipY };
}
