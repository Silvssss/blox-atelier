import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { CharacterPoseMode } from './aiClothingEngine';
import { rgbToHex } from './colorUtils';

export type TextureMapChannel = 'albedo' | 'normal' | 'roughness' | 'alpha';
export type TextureLayerBlend = 'source-over' | 'multiply' | 'overlay' | 'screen';
export type MaterialRole = 'clothing' | 'body' | 'ignore';

export interface Model3DTextureLayer {
  id: string;
  name: string;
  dataUrl: string;
  targetMaterialId: string; // specific Model3DMaterialSlot.id or 'all'
  channel: TextureMapChannel;
  blendMode: TextureLayerBlend;
  opacity: number; // 0..1
  visible: boolean;
  flipY: boolean;
  flipX?: boolean;
  uvChannel?: 0 | 1;
}

export interface Model3DMaterialSlot {
  id: string;
  order: number;
  name: string;
  meshNames: string[];
  meshCount: number;
  hasEmbeddedTexture: boolean;
  hasUV1: boolean;
  baseColorHex: string;
  tintHex: string; // Blender Principled BSDF Base Color tint
  role: MaterialRole; // 'clothing' | 'body' | 'ignore'
  visible: boolean;
}

export interface Scanned3DModelResult {
  fileName: string;
  format: 'glb' | 'gltf' | 'obj' | 'fbx';
  frontDataUrl: string;
  backDataUrl: string;
  rightDataUrl: string;
  leftDataUrl: string;
  previewDataUrl: string;
  /** Separate Clothing-Only renders (Body & Ignore materials hidden!) for 100% clean R6 adaptation */
  clothesFrontDataUrl: string | null;
  clothesBackDataUrl: string | null;
  clothesRightDataUrl: string | null;
  clothesLeftDataUrl: string | null;
  /** Separate Body-Only render for exact skin/fur color sampling without clothes interference */
  bodyFrontDataUrl: string | null;
  meshNames: string[];
  materialColors: Array<{ name: string; hex: string; role: MaterialRole }>;
  materialSlots: Model3DMaterialSlot[];
  hasAnyEmbeddedTexture: boolean;
  detectedPose: CharacterPoseMode;
  meshCount: number;
}

interface InternalSlotRef {
  slot: Model3DMaterialSlot;
  meshes: THREE.Mesh[];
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

/**
 * SINGLETON reusable offscreen WebGLRenderer!
 * Prevents creating a new WebGL context on every texture edit — completely fixes the bug
 * where the main 3D Avatar Preview went blank/black after hitting Electron's WebGL context limit!
 */
let sharedOffscreenRenderer: THREE.WebGLRenderer | null = null;
const RENDER_W = 512;
const RENDER_H = 640;

function getSharedOffscreenRenderer(): THREE.WebGLRenderer {
  if (!sharedOffscreenRenderer) {
    sharedOffscreenRenderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
      powerPreference: 'default',
    });
    sharedOffscreenRenderer.setSize(RENDER_W, RENDER_H);
    sharedOffscreenRenderer.setPixelRatio(1);
    sharedOffscreenRenderer.setClearColor(0x000000, 0);
    sharedOffscreenRenderer.outputColorSpace = THREE.SRGBColorSpace;
  }
  return sharedOffscreenRenderer;
}

function classifyMaterialRole(slotName: string, meshNames: string[]): MaterialRole {
  const txt = `${slotName} ${meshNames.join(' ')}`.toLowerCase();
  if (/(eye|iris|pupil|cornea|lash|brow|teeth|tooth|tongue|mouth|tear|blush|hair|whisker|eyeball)/.test(txt)) {
    return 'ignore';
  }
  if (
    /(cloth|outfit|vest|corset|shirt|top|pant|jean|short|skirt|dress|glove|sleeve|sock|stocking|tights|shoe|boot|heel|hat|cap|bow|tie|collar|belt|badge|jacket|hoodie|coat|sweater|suit|armor|acc|garter|lace|ribbon|bikini|lingerie|bra|underwear|ropa|traje|camisa|guante|media|zapato|bota|sombrero)/.test(
      txt
    )
  ) {
    return 'clothing';
  }
  return 'body';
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
 * Renders Full Character views (4 sides + 3/4), plus separate Clothing-Only and Body-Only passes
 * using the singleton offscreen WebGLRenderer!
 */
function captureSessionViews(session: Loaded3DModelSession): Scanned3DModelResult {
  const renderer = getSharedOffscreenRenderer();
  const scene = new THREE.Scene();
  scene.add(session.root);

  // Even 360° flat studio lighting (no harsh dark side shadows that corrupt clothing colors)
  scene.add(new THREE.AmbientLight(0xffffff, 1.5));
  const frontLight = new THREE.DirectionalLight(0xffffff, 0.62);
  frontLight.position.set(2, 4, 6);
  const backLight = new THREE.DirectionalLight(0xffffff, 0.62);
  backLight.position.set(-2, 4, -6);
  const sideLightA = new THREE.DirectionalLight(0xf8fafc, 0.42);
  sideLightA.position.set(6, 1, 0);
  const sideLightB = new THREE.DirectionalLight(0xf8fafc, 0.42);
  sideLightB.position.set(-6, 1, 0);
  scene.add(frontLight, backLight, sideLightA, sideLightB);

  const halfH = Math.max(
    session.normSize.y * 0.56,
    session.normSize.x * 0.56 * (RENDER_H / RENDER_W),
    1.08
  );
  const halfW = halfH * (RENDER_W / RENDER_H);
  const cam = new THREE.OrthographicCamera(-halfW, halfW, halfH, -halfH, 0.1, 40);

  const captureFrom = (x: number, y: number, z: number): string => {
    cam.position.set(x, y, z);
    cam.lookAt(0, 0, 0);
    cam.updateProjectionMatrix();
    renderer.clear();
    renderer.render(scene, cam);
    return renderer.domElement.toDataURL('image/png');
  };

  const applyRoleVisibility = (mode: 'all' | 'clothing' | 'body') => {
    for (const ref of session.slotRefs) {
      const show =
        ref.slot.visible &&
        (mode === 'all'
          ? true
          : mode === 'clothing'
          ? ref.slot.role === 'clothing'
          : ref.slot.role === 'body');
      ref.materials.forEach((m) => {
        m.visible = show;
      });
    }
  };

  // Pass 1: Full visible 3D character (all visible slots)
  applyRoleVisibility('all');
  const frontDataUrl = captureFrom(0, 0, 8);
  const backDataUrl = captureFrom(0, 0, -8);
  const rightDataUrl = captureFrom(-8, 0, 0);
  const leftDataUrl = captureFrom(8, 0, 0);
  const previewDataUrl = captureFrom(3.8, 1.4, 7.2);

  // Pass 2: Clothing-Only pass (hides Body & Ignore materials for 100% pure clothing extraction!)
  const hasClothingSlot = session.slotRefs.some(
    (r) => r.slot.visible && r.slot.role === 'clothing'
  );
  const hasBodySlot = session.slotRefs.some(
    (r) => r.slot.visible && r.slot.role === 'body'
  );

  let clothesFrontDataUrl: string | null = null;
  let clothesBackDataUrl: string | null = null;
  let clothesRightDataUrl: string | null = null;
  let clothesLeftDataUrl: string | null = null;
  if (hasClothingSlot && hasBodySlot) {
    applyRoleVisibility('clothing');
    clothesFrontDataUrl = captureFrom(0, 0, 8);
    clothesBackDataUrl = captureFrom(0, 0, -8);
    clothesRightDataUrl = captureFrom(-8, 0, 0);
    clothesLeftDataUrl = captureFrom(8, 0, 0);
  }

  // Pass 3: Body-Only pass (hides Clothing so we sample the 100% exact skin/fur color!)
  let bodyFrontDataUrl: string | null = null;
  if (hasBodySlot && hasClothingSlot) {
    applyRoleVisibility('body');
    bodyFrontDataUrl = captureFrom(0, 0, 8);
  }

  // Restore user visibility
  applyRoleVisibility('all');
  scene.remove(session.root);

  const materialColors: Array<{ name: string; hex: string; role: MaterialRole }> = [];
  for (const ref of session.slotRefs) {
    const firstMat = ref.materials[0];
    const hex = (firstMat && sampleMaterialHex(firstMat)) || ref.slot.baseColorHex;
    materialColors.push({ name: ref.slot.name, hex, role: ref.slot.role });
  }

  return {
    fileName: session.fileName,
    format: session.format,
    frontDataUrl,
    backDataUrl,
    rightDataUrl,
    leftDataUrl,
    previewDataUrl,
    clothesFrontDataUrl,
    clothesBackDataUrl,
    clothesRightDataUrl,
    clothesLeftDataUrl,
    bodyFrontDataUrl,
    meshNames: session.meshNames,
    materialColors,
    materialSlots: session.slotRefs.map((r) => ({ ...r.slot })),
    hasAnyEmbeddedTexture: session.slotRefs.some((r) => r.slot.hasEmbeddedTexture),
    detectedPose: session.detectedPose,
    meshCount: session.meshCount,
  };
}

/**
 * Loads a 3D character model (.glb, .gltf, .obj, .fbx) into a persistent Blender-like session
 * with ordered Material Slots (Body / Clothing / Ignore), UV0/UV1 inspection, and live texture layering.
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
      const hasUV1 = Boolean(mesh.geometry?.attributes?.uv1);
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
          metalness: typeof anyM?.metalness === 'number' ? anyM.metalness : 0.06,
          transparent: Boolean(anyM?.transparent || anyM?.alphaMap),
          alphaTest: anyM?.alphaTest || 0,
          side: THREE.DoubleSide,
        });

        const slotKey = slotName.toLowerCase();
        let entry = slotMap.get(slotKey);
        if (!entry) {
          const baseHex = sampleMaterialHex(std) || '#cbd5e1';
          const order = slotMap.size;
          entry = {
            slot: {
              id: `slot_${order}_${idx}`,
              order,
              name: slotName,
              meshNames: [],
              meshCount: 0,
              hasEmbeddedTexture: Boolean(std.map),
              hasUV1,
              baseColorHex: baseHex,
              tintHex: '#ffffff',
              role: classifyMaterialRole(slotName, mesh.name ? [mesh.name] : []),
              visible: true,
            },
            meshes: [],
            materials: [],
            originalMaps: [],
            originalColors: [],
            generatedTextures: [],
          };
          slotMap.set(slotKey, entry);
        }
        entry.slot.meshCount++;
        if (mesh.name && !entry.slot.meshNames.includes(mesh.name)) {
          entry.slot.meshNames.push(mesh.name);
        }
        if (hasUV1) entry.slot.hasUV1 = true;
        if (std.map) entry.slot.hasEmbeddedTexture = true;
        entry.slot.role = classifyMaterialRole(entry.slot.name, entry.slot.meshNames);
        entry.meshes.push(mesh);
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

  // Sort slots cleanly like Blender: Body materials first, then Clothing, then Ignore
  const roleWeight: Record<MaterialRole, number> = { body: 0, clothing: 1, ignore: 2 };
  const slotRefs = Array.from(slotMap.values()).sort(
    (a, b) => roleWeight[a.slot.role] - roleWeight[b.slot.role] || a.slot.order - b.slot.order
  );
  slotRefs.forEach((r, idx) => {
    r.slot.order = idx;
  });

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
 * Updates Blender-style Material Slot properties (role: body/clothing/ignore, Base Color tint, visibility)
 * and composites stacked Texture Layers onto each material slot, then re-captures all orthographic passes!
 */
export async function applyMaterialSlotsAndTextures(
  session: Loaded3DModelSession,
  slotOverrides: Record<
    string,
    Partial<Pick<Model3DMaterialSlot, 'role' | 'visible' | 'tintHex'>>
  >,
  layers: Model3DTextureLayer[]
): Promise<Scanned3DModelResult> {
  // 1. Apply slot role / visibility / tint overrides first
  for (const ref of session.slotRefs) {
    const ov = slotOverrides[ref.slot.id];
    if (ov) {
      if (ov.role !== undefined) ref.slot.role = ov.role;
      if (ov.visible !== undefined) ref.slot.visible = ov.visible;
      if (ov.tintHex !== undefined) ref.slot.tintHex = ov.tintHex;
    }
  }

  // 2. Preload all visible texture images in parallel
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

  // 3. Composite per Material Slot (exact Blender Principled BSDF + Mix Color layer stack!)
  for (const ref of session.slotRefs) {
    ref.generatedTextures.forEach((t) => t.dispose());
    ref.generatedTextures = [];

    const slotLayers = visibleLayers.filter(
      (l) => l.targetMaterialId === ref.slot.id || l.targetMaterialId === 'all'
    );
    const albedoLayers = slotLayers.filter((l) => l.channel === 'albedo');
    const normalLayer = [...slotLayers].reverse().find((l) => l.channel === 'normal');
    const roughLayer = [...slotLayers].reverse().find((l) => l.channel === 'roughness');
    const alphaLayer = [...slotLayers].reverse().find((l) => l.channel === 'alpha');

    let compositedAlbedoTex: THREE.CanvasTexture | null = null;
    if (albedoLayers.length > 0) {
      const comp = document.createElement('canvas');
      comp.width = 1024;
      comp.height = 1024;
      const cctx = comp.getContext('2d')!;

      // Only draw original embedded map underneath if top albedo layer is semi-transparent or uses non-normal blend
      const firstAlbedo = albedoLayers[0];
      const origTex = ref.originalMaps[0];
      if (
        origTex &&
        (origTex as any).image &&
        (firstAlbedo.opacity < 0.99 || firstAlbedo.blendMode !== 'source-over')
      ) {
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
        if (layer.flipX) {
          cctx.translate(comp.width, 0);
          cctx.scale(-1, 1);
        }
        cctx.drawImage(img, 0, 0, comp.width, comp.height);
        cctx.restore();
      }

      const topAlbedo = albedoLayers[albedoLayers.length - 1];
      const tex = new THREE.CanvasTexture(comp);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.flipY = topAlbedo.flipY;
      tex.channel = topAlbedo.uvChannel ?? 0;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.needsUpdate = true;
      compositedAlbedoTex = tex;
      ref.generatedTextures.push(tex);
    }

    const makeChannelTex = (layer?: Model3DTextureLayer): THREE.Texture | null => {
      if (!layer) return null;
      const img = loadedImages.get(layer.id);
      if (!img) return null;
      const t = new THREE.Texture(img);
      t.flipY = layer.flipY;
      t.channel = layer.uvChannel ?? 0;
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.needsUpdate = true;
      ref.generatedTextures.push(t);
      return t;
    };

    const normalTex = makeChannelTex(normalLayer);
    const roughTex = makeChannelTex(roughLayer);
    const alphaTex = makeChannelTex(alphaLayer);
    const tintColor = new THREE.Color(ref.slot.tintHex || '#ffffff');

    ref.materials.forEach((mat, i) => {
      if (compositedAlbedoTex) {
        mat.map = compositedAlbedoTex;
        mat.color.copy(tintColor);
      } else {
        mat.map = ref.originalMaps[i];
        if (ref.slot.tintHex && ref.slot.tintHex.toLowerCase() !== '#ffffff') {
          mat.color.copy(tintColor);
        } else {
          mat.color.copy(ref.originalColors[i]);
        }
      }

      mat.normalMap = normalTex;
      mat.roughnessMap = roughTex;
      mat.alphaMap = alphaTex;
      if (alphaTex) {
        mat.transparent = true;
        mat.alphaTest = 0.25;
      }
      mat.visible = ref.slot.visible;
      mat.needsUpdate = true;
    });
  }

  return captureSessionViews(session);
}

/** Backward-compatible alias */
export async function applyTextureLayersTo3DModel(
  session: Loaded3DModelSession,
  layers: Model3DTextureLayer[]
): Promise<Scanned3DModelResult> {
  return applyMaterialSlotsAndTextures(session, {}, layers);
}

/**
 * Smartly matches an uploaded texture filename to the closest Material Slot & Map Channel!
 */
export function guessTextureLayerAssignment(
  fileName: string,
  slots: Model3DMaterialSlot[],
  format: 'glb' | 'gltf' | 'obj' | 'fbx',
  preferredSlotId?: string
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

  let targetMaterialId = preferredSlotId || (slots.length === 1 ? slots[0].id : 'all');
  if (!preferredSlotId && slots.length > 1) {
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

  // Note: Separate JPEG/PNG textures exported from Blender/Substance often expect flipY=false on GLB and flipY=true on OBJ/FBX;
  // user can toggle Flip Y on each slot/layer in 1 click!
  const flipY = format === 'obj' || format === 'fbx';

  return { targetMaterialId, channel, flipY };
}
