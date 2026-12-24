import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { CharacterPoseMode } from './aiClothingEngine';
import { rgbToHex } from './colorUtils';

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
  detectedPose: CharacterPoseMode;
  meshCount: number;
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
      // fall through to color property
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

/**
 * Loads a real 3D character model (.glb, .gltf, .obj, .fbx) locally in memory,
 * extracts mesh/material names & colors for clothing identification, and renders
 * 4 clean flat-lit transparent-background Orthographic views (Front, Back, Right, Left)
 * plus a 3/4 studio preview thumbnail!
 */
export async function scan3DModelFile(file: File): Promise<Scanned3DModelResult> {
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

  // Gather mesh & material metadata for clothing recognition + ensure double-sided visibility
  const meshNamesSet = new Set<string>();
  const materialColors: Array<{ name: string; hex: string }> = [];
  let meshCount = 0;

  root.traverse((obj) => {
    if (obj.name && obj.name.trim()) {
      meshNamesSet.add(obj.name.trim());
    }
    if ((obj as THREE.Mesh).isMesh) {
      meshCount++;
      const mesh = obj as THREE.Mesh;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const normalizedMats = mats.map((m) => {
        if (!m) {
          return new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.7 });
        }
        if (m.name && m.name.trim()) meshNamesSet.add(m.name.trim());
        const hex = sampleMaterialHex(m);
        if (hex) {
          materialColors.push({
            name: m.name || mesh.name || `Mesh_${meshCount}`,
            hex,
          });
        }
        const clone = m.clone();
        (clone as any).side = THREE.DoubleSide;
        return clone;
      });
      mesh.material = Array.isArray(mesh.material)
        ? normalizedMats
        : normalizedMats[0];
    }
  });

  if (meshCount === 0) {
    throw new Error('El archivo 3D no contiene mallas visibles.');
  }

  // Compute bounding box, normalize height to 2.0 units, and center at origin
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

  // Recompute normalized bounds to detect pose (T-Pose vs A-Pose vs Normal)
  const normBox = new THREE.Box3().setFromObject(root);
  const normSize = new THREE.Vector3();
  normBox.getSize(normSize);
  const aspect = normSize.x / Math.max(0.01, normSize.y);
  const detectedPose: CharacterPoseMode =
    aspect > 0.74 ? 't-pose' : aspect > 0.54 ? 'a-pose' : 'vertical-arms';

  // Offscreen WebGL Orthographic Studio Renderer (transparent background, even flat lighting!)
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
  scene.add(root);

  // Even 360° studio lighting so fabric colors stay accurate without dark shadows
  scene.add(new THREE.AmbientLight(0xffffff, 1.35));
  const frontLight = new THREE.DirectionalLight(0xffffff, 0.75);
  frontLight.position.set(2, 4, 6);
  const backLight = new THREE.DirectionalLight(0xffffff, 0.75);
  backLight.position.set(-2, 4, -6);
  const sideLightA = new THREE.DirectionalLight(0xf8fafc, 0.45);
  sideLightA.position.set(6, 1, 0);
  const sideLightB = new THREE.DirectionalLight(0xf8fafc, 0.45);
  sideLightB.position.set(-6, 1, 0);
  scene.add(frontLight, backLight, sideLightA, sideLightB);

  const halfH = Math.max(normSize.y * 0.56, normSize.x * 0.56 * (renderH / renderW), 1.08);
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

  // Clean up GPU resources immediately
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const m = obj as THREE.Mesh;
      m.geometry?.dispose();
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      mats.forEach((mat) => mat?.dispose?.());
    }
  });
  renderer.dispose();

  return {
    fileName: file.name,
    format: ext as 'glb' | 'gltf' | 'obj' | 'fbx',
    frontDataUrl,
    backDataUrl,
    rightDataUrl,
    leftDataUrl,
    previewDataUrl,
    meshNames: Array.from(meshNamesSet),
    materialColors,
    detectedPose,
    meshCount,
  };
}
