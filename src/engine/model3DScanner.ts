import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { CharacterPoseMode } from './aiClothingEngine';
import { rgbToHex } from './colorUtils';

export type TextureMapChannel = 'albedo' | 'normal' | 'roughness' | 'alpha';
export type TextureLayerBlend = 'source-over' | 'multiply' | 'overlay' | 'screen';
export type MaterialRole = 'clothing' | 'body' | 'ignore';
export type Model3DShadingMode = 'material_preview' | 'unlit' | 'solid';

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
  doubleSided: boolean;
}

export interface Scanned3DModelResult {
  fileName: string;
  format: 'glb' | 'gltf' | 'obj' | 'fbx';
  shadingMode: Model3DShadingMode;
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
  /** Separate 4-view Body-Only renders for copying exact 3D body texture, fur color, shading & wrinkles */
  bodyFrontDataUrl: string | null;
  bodyBackDataUrl: string | null;
  bodyRightDataUrl: string | null;
  bodyLeftDataUrl: string | null;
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
  isUnlitFlags: boolean[];
  originalMaps: Array<THREE.Texture | null>;
  originalEmissiveMaps: Array<THREE.Texture | null>;
  originalEmissives: THREE.Color[];
  originalEmissiveIntensities: number[];
  originalNormalMaps: Array<THREE.Texture | null>;
  originalRoughnessMaps: Array<THREE.Texture | null>;
  originalMetalnessMaps: Array<THREE.Texture | null>;
  originalAlphaMaps: Array<THREE.Texture | null>;
  originalColors: THREE.Color[];
  originalSides: THREE.Side[];
  generatedTextures: THREE.Texture[];
}

export interface Loaded3DModelSession {
  fileName: string;
  format: 'glb' | 'gltf' | 'obj' | 'fbx';
  shadingMode: Model3DShadingMode;
  root: THREE.Object3D;
  normSize: THREE.Vector3;
  detectedPose: CharacterPoseMode;
  meshCount: number;
  meshNames: string[];
  slotRefs: InternalSlotRef[];
  dispose: () => void;
}

/**
 * SINGLETON reusable offscreen WebGLRenderer + Blender-style Studio HDRI Environment (RoomEnvironment)!
 * 1) Prevents exhausting Electron's WebGL context limit (fixes black 3D Avatar viewport).
 * 2) Provides an automatic 360° Studio IBL environment just like Blender's "Material Preview" (Z -> 2),
 *    so metallic/PBR GLB materials show their true vibrant colors instead of turning black & white!
 */
let sharedOffscreenRenderer: THREE.WebGLRenderer | null = null;
let sharedStudioEnvTex: THREE.Texture | null = null;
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
    sharedOffscreenRenderer.toneMapping = THREE.NoToneMapping;
  }
  return sharedOffscreenRenderer;
}

function getSharedStudioEnv(renderer: THREE.WebGLRenderer): THREE.Texture {
  if (!sharedStudioEnvTex) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    sharedStudioEnvTex = pmrem.fromScene(roomEnv, 0.04).texture;
    roomEnv.dispose();
    pmrem.dispose();
  }
  return sharedStudioEnvTex;
}

function classifyMaterialRole(slotName: string, meshNames: string[]): MaterialRole {
  const txt = `${slotName} ${meshNames.join(' ')}`.toLowerCase();
  if (
    /(eye|iris|pupil|cornea|lash|brow|teeth|tooth|tongue|mouth|tear|blush|hair|whisker|eyeball|outline|lineart|silhouette|ink|stroke)/.test(
      txt
    )
  ) {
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
  const colorTex = anyMat.map || anyMat.emissiveMap;
  if (colorTex && colorTex.image) {
    try {
      const img = colorTex.image;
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
 * using the singleton offscreen WebGLRenderer + Blender Material Preview Studio Environment!
 */
function captureSessionViews(session: Loaded3DModelSession): Scanned3DModelResult {
  const renderer = getSharedOffscreenRenderer();
  const scene = new THREE.Scene();

  // Enable Blender-style Material Preview Studio HDRI IBL!
  if (session.shadingMode === 'material_preview') {
    scene.environment = getSharedStudioEnv(renderer);
    scene.environmentIntensity = 0.85;
  } else {
    scene.environment = null;
  }

  scene.add(session.root);

  // Even 360° studio lighting (soft clay shading in solid, vibrant true colors in material_preview)
  scene.add(
    new THREE.AmbientLight(
      0xffffff,
      session.shadingMode === 'solid' ? 0.72 : 1.05
    )
  );
  const frontLight = new THREE.DirectionalLight(
    0xffffff,
    session.shadingMode === 'solid' ? 0.95 : 0.55
  );
  frontLight.position.set(2, 4, 6);
  const backLight = new THREE.DirectionalLight(
    0xffffff,
    session.shadingMode === 'solid' ? 0.65 : 0.55
  );
  backLight.position.set(-2, 4, -6);
  const sideLightA = new THREE.DirectionalLight(0xf8fafc, 0.36);
  sideLightA.position.set(6, 1, 0);
  const sideLightB = new THREE.DirectionalLight(0xf8fafc, 0.36);
  sideLightB.position.set(-6, 1, 0);
  scene.add(frontLight, backLight, sideLightA, sideLightB);

  // Temporary material swap for Unlit (Pure Flat Texture Color) or Solid (Blender Clay) modes,
  // and also for KHR_materials_unlit meshes in Material Preview so toon/Sketchfab colors are 100% faithful!
  const swappedMeshes: Array<{
    mesh: THREE.Mesh;
    originalMaterial: THREE.Material | THREE.Material[];
    tempMaterials: THREE.Material[];
  }> = [];

  const buildTempRenderMaterial = (
    std: THREE.MeshStandardMaterial,
    isUnlitMesh: boolean,
    mode: Model3DShadingMode
  ): THREE.Material | null => {
    if (mode === 'solid') {
      return new THREE.MeshStandardMaterial({
        color: new THREE.Color('#b8c0cc'),
        roughness: 0.72,
        metalness: 0.05,
        side: std.side,
        visible: std.visible,
      });
    }
    if (mode === 'unlit' || isUnlitMesh) {
      // Exact pure color texture without directional shadows or metallic darkening!
      const colorMap = std.map || std.emissiveMap || null;
      const baseCol =
        !std.map && std.emissiveMap && std.color.r + std.color.g + std.color.b < 0.05
          ? std.emissive.clone()
          : std.color.clone();
      return new THREE.MeshBasicMaterial({
        color: baseCol,
        map: colorMap,
        alphaMap: std.alphaMap,
        transparent: std.transparent,
        alphaTest: std.alphaTest,
        vertexColors: std.vertexColors,
        side: std.side,
        visible: std.visible,
      });
    }
    return null;
  };

  // Map each MeshStandardMaterial -> its active render material so visibility toggles sync cleanly
  const activeRenderMatMap = new Map<THREE.MeshStandardMaterial, THREE.Material>();

  const visitedMeshes = new Set<THREE.Mesh>();
  for (const ref of session.slotRefs) {
    ref.meshes.forEach((mesh) => {
      if (visitedMeshes.has(mesh)) return;
      visitedMeshes.add(mesh);
      const orig = mesh.material;
      const origArr = Array.isArray(orig) ? orig : [orig];
      let needsSwap = false;
      const tempArr: THREE.Material[] = [];
      const createdTemps: THREE.Material[] = [];

      origArr.forEach((m) => {
        const std = m as THREE.MeshStandardMaterial;
        // Look up isUnlit flag across slots
        let isUnlitMesh = false;
        for (const r of session.slotRefs) {
          const idx = r.materials.indexOf(std);
          if (idx !== -1) {
            isUnlitMesh = r.isUnlitFlags[idx];
            break;
          }
        }
        const temp = buildTempRenderMaterial(std, isUnlitMesh, session.shadingMode);
        if (temp) {
          needsSwap = true;
          tempArr.push(temp);
          createdTemps.push(temp);
          activeRenderMatMap.set(std, temp);
        } else {
          tempArr.push(std);
          activeRenderMatMap.set(std, std);
        }
      });

      if (needsSwap) {
        swappedMeshes.push({
          mesh,
          originalMaterial: orig,
          tempMaterials: createdTemps,
        });
        mesh.material = Array.isArray(orig) ? tempArr : tempArr[0];
      }
    });
  }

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
        const active = activeRenderMatMap.get(m);
        if (active) active.visible = show;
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

  // Pass 3: Full 4-View Body-Only pass (hides Clothing so we copy exact skin/fur texture, shading & wrinkles!)
  let bodyFrontDataUrl: string | null = null;
  let bodyBackDataUrl: string | null = null;
  let bodyRightDataUrl: string | null = null;
  let bodyLeftDataUrl: string | null = null;
  if (hasBodySlot && hasClothingSlot) {
    applyRoleVisibility('body');
    bodyFrontDataUrl = captureFrom(0, 0, 8);
    bodyBackDataUrl = captureFrom(0, 0, -8);
    bodyRightDataUrl = captureFrom(-8, 0, 0);
    bodyLeftDataUrl = captureFrom(8, 0, 0);
  }

  // Restore original materials & user visibility and dispose temporary override materials
  applyRoleVisibility('all');
  for (const sw of swappedMeshes) {
    sw.mesh.material = sw.originalMaterial;
    sw.tempMaterials.forEach((tm) => tm.dispose());
  }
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
    shadingMode: session.shadingMode,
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
    bodyBackDataUrl,
    bodyRightDataUrl,
    bodyLeftDataUrl,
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
 * with ordered Material Slots (Body / Clothing / Ignore), full glTF PBR + Material Preview IBL,
 * preserved Backface Culling (for cartoon outlines), UV0/UV1 inspection, and live texture layering.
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

        const isUnlit = Boolean(anyM?.isMeshBasicMaterial);
        const origMap: THREE.Texture | null = anyM?.map || null;
        const origEmissiveMap: THREE.Texture | null = anyM?.emissiveMap || null;
        if (origMap) origMap.colorSpace = THREE.SRGBColorSpace;
        if (origEmissiveMap) origEmissiveMap.colorSpace = THREE.SRGBColorSpace;

        const origMetalnessMap: THREE.Texture | null = anyM?.metalnessMap || null;
        const origRoughnessMap: THREE.Texture | null = anyM?.roughnessMap || null;
        const origNormalMap: THREE.Texture | null = anyM?.normalMap || null;
        const origAlphaMap: THREE.Texture | null = anyM?.alphaMap || null;
        const origAoMap: THREE.Texture | null = anyM?.aoMap || null;

        // CRITICAL GLTF 2.0 FIX:
        // GLTFLoader sets metalness=1.0 when a metallicRoughnessTexture exists, relying on metalnessMap!
        // Preserving metalnessMap fixes materials turning black/grayscale.
        // If metalnessMap is absent but an exporter left metalness >= 0.85, clamp it to avoid black chrome.
        let safeMetalness =
          typeof anyM?.metalness === 'number' ? anyM.metalness : 0.05;
        if (!origMetalnessMap && safeMetalness >= 0.85) {
          safeMetalness = 0.12;
        }
        const safeRoughness =
          typeof anyM?.roughness === 'number' ? anyM.roughness : 0.72;

        // CRITICAL BLENDER SOLIDIFY OUTLINE FIX:
        // Respect glTF Backface Culling (FrontSide / BackSide / DoubleSide) instead of blindly
        // forcing DoubleSide — otherwise Blender cartoon outline shells render solid black over the face/body!
        const preservedSide: THREE.Side =
          ext === 'glb' || ext === 'gltf'
            ? typeof anyM?.side === 'number'
              ? (anyM.side as THREE.Side)
              : THREE.FrontSide
            : THREE.DoubleSide;

        const std = new THREE.MeshStandardMaterial({
          name: slotName,
          color: anyM?.color ? anyM.color.clone() : new THREE.Color('#ffffff'),
          map: origMap,
          emissive: anyM?.emissive ? anyM.emissive.clone() : new THREE.Color(0x000000),
          emissiveMap: origEmissiveMap,
          emissiveIntensity:
            typeof anyM?.emissiveIntensity === 'number' ? anyM.emissiveIntensity : 1.0,
          normalMap: origNormalMap,
          roughnessMap: origRoughnessMap,
          metalnessMap: origMetalnessMap,
          aoMap: origAoMap,
          alphaMap: origAlphaMap,
          roughness: isUnlit ? 1.0 : safeRoughness,
          metalness: isUnlit ? 0.0 : safeMetalness,
          vertexColors: Boolean(anyM?.vertexColors && mesh.geometry?.attributes?.color),
          transparent: Boolean(anyM?.transparent || origAlphaMap),
          alphaTest: typeof anyM?.alphaTest === 'number' ? anyM.alphaTest : 0,
          side: preservedSide,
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
              hasEmbeddedTexture: Boolean(std.map || std.emissiveMap),
              hasUV1,
              baseColorHex: baseHex,
              tintHex: '#ffffff',
              role: classifyMaterialRole(slotName, mesh.name ? [mesh.name] : []),
              visible: true,
              doubleSided: preservedSide === THREE.DoubleSide,
            },
            meshes: [],
            materials: [],
            isUnlitFlags: [],
            originalMaps: [],
            originalEmissiveMaps: [],
            originalEmissives: [],
            originalEmissiveIntensities: [],
            originalNormalMaps: [],
            originalRoughnessMaps: [],
            originalMetalnessMaps: [],
            originalAlphaMaps: [],
            originalColors: [],
            originalSides: [],
            generatedTextures: [],
          };
          slotMap.set(slotKey, entry);
        }
        entry.slot.meshCount++;
        if (mesh.name && !entry.slot.meshNames.includes(mesh.name)) {
          entry.slot.meshNames.push(mesh.name);
        }
        if (hasUV1) entry.slot.hasUV1 = true;
        if (std.map || std.emissiveMap) entry.slot.hasEmbeddedTexture = true;
        entry.slot.role = classifyMaterialRole(entry.slot.name, entry.slot.meshNames);
        entry.meshes.push(mesh);
        entry.materials.push(std);
        entry.isUnlitFlags.push(isUnlit);
        entry.originalMaps.push(origMap);
        entry.originalEmissiveMaps.push(origEmissiveMap);
        entry.originalEmissives.push(std.emissive.clone());
        entry.originalEmissiveIntensities.push(std.emissiveIntensity);
        entry.originalNormalMaps.push(origNormalMap);
        entry.originalRoughnessMaps.push(origRoughnessMap);
        entry.originalMetalnessMaps.push(origMetalnessMap);
        entry.originalAlphaMaps.push(origAlphaMap);
        entry.originalColors.push(std.color.clone());
        entry.originalSides.push(preservedSide);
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
    shadingMode: 'material_preview',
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
 * Updates Blender-style Material Slot properties (role: body/clothing/ignore, Base Color tint, visibility, doubleSided)
 * and Shading Mode (Material Preview / Unlit / Solid), composites stacked Texture Layers onto each material slot,
 * and re-captures all orthographic passes!
 */
export async function applyMaterialSlotsAndTextures(
  session: Loaded3DModelSession,
  slotOverrides: Record<
    string,
    Partial<Pick<Model3DMaterialSlot, 'role' | 'visible' | 'tintHex' | 'doubleSided'>>
  >,
  layers: Model3DTextureLayer[],
  shadingMode?: Model3DShadingMode
): Promise<Scanned3DModelResult> {
  if (shadingMode) {
    session.shadingMode = shadingMode;
  }

  // 1. Apply slot role / visibility / tint / doubleSided overrides first
  for (const ref of session.slotRefs) {
    const ov = slotOverrides[ref.slot.id];
    if (ov) {
      if (ov.role !== undefined) ref.slot.role = ov.role;
      if (ov.visible !== undefined) ref.slot.visible = ov.visible;
      if (ov.tintHex !== undefined) ref.slot.tintHex = ov.tintHex;
      if (ov.doubleSided !== undefined) ref.slot.doubleSided = ov.doubleSided;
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

  // 3. Composite per Material Slot (preserving embedded GLB PBR maps!)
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

      const firstAlbedo = albedoLayers[0];
      const origTex = ref.originalMaps[0] || ref.originalEmissiveMaps[0];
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
        mat.emissiveMap = null;
        mat.emissive.setHex(0x000000);
      } else {
        mat.map = ref.originalMaps[i];
        mat.emissiveMap = ref.originalEmissiveMaps[i];
        mat.emissive.copy(ref.originalEmissives[i]);
        mat.emissiveIntensity = ref.originalEmissiveIntensities[i];
        if (ref.slot.tintHex && ref.slot.tintHex.toLowerCase() !== '#ffffff') {
          mat.color.copy(tintColor);
        } else {
          mat.color.copy(ref.originalColors[i]);
        }
      }

      // Preserve original GLB PBR maps if the user didn't override that specific channel!
      mat.normalMap = normalTex || ref.originalNormalMaps[i];
      mat.roughnessMap = roughTex || ref.originalRoughnessMaps[i];
      mat.metalnessMap = ref.originalMetalnessMaps[i];
      mat.alphaMap = alphaTex || ref.originalAlphaMaps[i];
      if (alphaTex) {
        mat.transparent = true;
        mat.alphaTest = 0.25;
      }
      mat.side = ref.slot.doubleSided ? THREE.DoubleSide : ref.originalSides[i];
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
