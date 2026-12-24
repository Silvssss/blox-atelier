import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  Award,
  Camera,
  Eye,
  RotateCcw,
  Sun,
  User,
  Play,
  Sparkles,
} from 'lucide-react';
import {
  AnimationMode,
  LightingPreset,
  RigType,
  UVFace,
} from '../types';
import {
  TEMPLATE_HEIGHT,
  TEMPLATE_WIDTH,
  UV_FACE_MAP,
} from '../engine/robloxUV';
import { ROBLOX_SKIN_TONES } from '../engine/colorUtils';

interface Avatar3DPreviewProps {
  shirtCanvas: HTMLCanvasElement;
  pantsCanvas: HTMLCanvasElement;
  textureVersion: number;
  skinColor: string;
  onSkinColorChange: (hex: string) => void;
  onCaptureReady?: (captureFn: () => string) => void;
  onCaptureSnapshot: () => void;
  onExportPromoCard?: () => void;
}

interface SubFaceRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function sliceVertical(face: UVFace, yOffset: number, height: number): SubFaceRect {
  return { x: face.x, y: face.y + yOffset, w: face.w, h: height };
}

/**
 * Applies exact Roblox 585x559 UV coordinates to the 6 faces of a Three.js BoxGeometry.
 * Three.js BoxGeometry face order: 0:+X, 1:-X, 2:+Y, 3:-Y, 4:+Z, 5:-Z
 */
function createRobloxPartGeometry(
  width: number,
  height: number,
  depth: number,
  faces: [
    SubFaceRect, // +X
    SubFaceRect, // -X
    SubFaceRect, // +Y
    SubFaceRect, // -Y
    SubFaceRect, // +Z (FRONT)
    SubFaceRect  // -Z (BACK)
  ]
): THREE.BoxGeometry {
  const geom = new THREE.BoxGeometry(width, height, depth);
  const uv = geom.attributes.uv;

  for (let f = 0; f < 6; f++) {
    const r = faces[f];
    // Inset by 0.25px to prevent texture bleed from neighboring dead space
    const u0 = (r.x + 0.25) / TEMPLATE_WIDTH;
    const u1 = (r.x + r.w - 0.25) / TEMPLATE_WIDTH;
    const vTop = 1 - (r.y + 0.25) / TEMPLATE_HEIGHT;
    const vBot = 1 - (r.y + r.h - 0.25) / TEMPLATE_HEIGHT;

    const base = f * 4;
    uv.setXY(base + 0, u0, vTop);
    uv.setXY(base + 1, u1, vTop);
    uv.setXY(base + 2, u0, vBot);
    uv.setXY(base + 3, u1, vBot);
  }
  uv.needsUpdate = true;
  return geom;
}

/** Generate a clean classic Roblox friendly face texture for the head */
function createHeadFaceTexture(skinHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = skinHex;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle top shading
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, 'rgba(255,255,255,0.12)');
  grad.addColorStop(1, 'rgba(0,0,0,0.08)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Classic clean Roblox eyes & smile
  ctx.fillStyle = '#18181b';
  ctx.beginPath();
  ctx.ellipse(94, 108, 10, 15, 0, 0, Math.PI * 2);
  ctx.ellipse(162, 108, 10, 15, 0, 0, Math.PI * 2);
  ctx.fill();

  // Eye specular dots
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(98, 102, 3.2, 0, Math.PI * 2);
  ctx.arc(166, 102, 3.2, 0, Math.PI * 2);
  ctx.fill();

  // Smile
  ctx.strokeStyle = '#18181b';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(128, 134, 34, 0.2 * Math.PI, 0.8 * Math.PI);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export const Avatar3DPreview: React.FC<Avatar3DPreviewProps> = ({
  shirtCanvas,
  pantsCanvas,
  textureVersion,
  skinColor,
  onSkinColorChange,
  onCaptureReady,
  onCaptureSnapshot,
  onExportPromoCard,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const [rigType, setRigType] = useState<RigType>('R15');
  const [animMode, setAnimMode] = useState<AnimationMode>('idle');
  const [lighting, setLighting] = useState<LightingPreset>('studio');
  const [showWireframe, setShowWireframe] = useState(false);

  // Persistent refs for Three.js objects so we update textures without recreating WebGL context
  const stateRef = useRef<{
    renderer?: THREE.WebGLRenderer;
    scene?: THREE.Scene;
    camera?: THREE.PerspectiveCamera;
    avatarRoot?: THREE.Group;
    joints?: {
      head: THREE.Object3D;
      upperTorso: THREE.Object3D;
      rightShoulder: THREE.Object3D;
      rightElbow?: THREE.Object3D;
      leftShoulder: THREE.Object3D;
      leftElbow?: THREE.Object3D;
      rightHip: THREE.Object3D;
      rightKnee?: THREE.Object3D;
      leftHip: THREE.Object3D;
      leftKnee?: THREE.Object3D;
    };
    torsoComposeCanvas: HTMLCanvasElement;
    armsComposeCanvas: HTMLCanvasElement;
    legsComposeCanvas: HTMLCanvasElement;
    torsoTex?: THREE.CanvasTexture;
    armsTex?: THREE.CanvasTexture;
    legsTex?: THREE.CanvasTexture;
    headMat?: THREE.MeshStandardMaterial;
    headFaceMat?: THREE.MeshStandardMaterial;
    materials: THREE.MeshStandardMaterial[];
    lights?: {
      ambient: THREE.AmbientLight;
      key: THREE.DirectionalLight;
      rim: THREE.DirectionalLight;
      fill: THREE.DirectionalLight;
    };
    orbit: {
      yaw: number;
      pitch: number;
      distance: number;
      targetX: number;
      targetY: number;
      targetZ: number;
      dragging: boolean;
      dragMode: 'orbit' | 'pan';
      lastX: number;
      lastY: number;
    };
    animMode: AnimationMode;
    rigType: RigType;
    skinColor: string;
  }>({
    torsoComposeCanvas: Object.assign(document.createElement('canvas'), {
      width: TEMPLATE_WIDTH,
      height: TEMPLATE_HEIGHT,
    }),
    armsComposeCanvas: Object.assign(document.createElement('canvas'), {
      width: TEMPLATE_WIDTH,
      height: TEMPLATE_HEIGHT,
    }),
    legsComposeCanvas: Object.assign(document.createElement('canvas'), {
      width: TEMPLATE_WIDTH,
      height: TEMPLATE_HEIGHT,
    }),
    materials: [],
    orbit: {
      yaw: 0.34,
      pitch: 0.12,
      distance: 9.2,
      targetX: 0,
      targetY: 0.15,
      targetZ: 0,
      dragging: false,
      dragMode: 'orbit',
      lastX: 0,
      lastY: 0,
    },
    animMode: 'idle',
    rigType: 'R15',
    skinColor,
  });

  stateRef.current.animMode = animMode;
  stateRef.current.rigType = rigType;
  stateRef.current.skinColor = skinColor;

  // Helper to composite skin + pants + shirt into the 3D textures
  const syncTextures = () => {
    const st = stateRef.current;
    const fillAndDraw = (
      target: HTMLCanvasElement,
      ...sources: HTMLCanvasElement[]
    ) => {
      const ctx = target.getContext('2d')!;
      ctx.fillStyle = st.skinColor;
      ctx.fillRect(0, 0, TEMPLATE_WIDTH, TEMPLATE_HEIGHT);
      for (const src of sources) {
        ctx.drawImage(src, 0, 0);
      }
    };

    // On Torso: Skin -> Pants -> Shirt (exact Roblox rendering order)
    fillAndDraw(st.torsoComposeCanvas, pantsCanvas, shirtCanvas);
    // On Arms: Skin -> Shirt
    fillAndDraw(st.armsComposeCanvas, shirtCanvas);
    // On Legs: Skin -> Pants
    fillAndDraw(st.legsComposeCanvas, pantsCanvas);

    if (st.torsoTex) st.torsoTex.needsUpdate = true;
    if (st.armsTex) st.armsTex.needsUpdate = true;
    if (st.legsTex) st.legsTex.needsUpdate = true;

    if (st.headMat) {
      st.headMat.color.set(st.skinColor);
    }
    if (st.headFaceMat) {
      const oldMap = st.headFaceMat.map;
      st.headFaceMat.map = createHeadFaceTexture(st.skinColor);
      st.headFaceMat.needsUpdate = true;
      if (oldMap) oldMap.dispose();
    }
  };

  // Build R6 or R15 avatar mesh hierarchy
  const buildAvatarRig = (rig: RigType) => {
    const st = stateRef.current;
    if (!st.scene || !st.torsoTex || !st.armsTex || !st.legsTex) return;

    if (st.avatarRoot) {
      st.scene.remove(st.avatarRoot);
    }

    const root = new THREE.Group();
    const torsoMat = new THREE.MeshStandardMaterial({
      map: st.torsoTex,
      roughness: 0.72,
      metalness: 0.04,
      wireframe: showWireframe,
    });
    const armsMat = new THREE.MeshStandardMaterial({
      map: st.armsTex,
      roughness: 0.72,
      metalness: 0.04,
      wireframe: showWireframe,
    });
    const legsMat = new THREE.MeshStandardMaterial({
      map: st.legsTex,
      roughness: 0.72,
      metalness: 0.04,
      wireframe: showWireframe,
    });
    const headSideMat = new THREE.MeshStandardMaterial({
      color: st.skinColor,
      roughness: 0.55,
      metalness: 0.02,
      wireframe: showWireframe,
    });
    const headFaceMat = new THREE.MeshStandardMaterial({
      map: createHeadFaceTexture(st.skinColor),
      roughness: 0.55,
      metalness: 0.02,
      wireframe: showWireframe,
    });

    st.headMat = headSideMat;
    st.headFaceMat = headFaceMat;
    st.materials = [torsoMat, armsMat, legsMat, headSideMat, headFaceMat];

    // Head (Roblox rounded-feel block head)
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 1.56, 0);
    const headGeo = new THREE.BoxGeometry(1.16, 1.16, 1.16);
    const headMesh = new THREE.Mesh(headGeo, [
      headSideMat,
      headSideMat,
      headSideMat,
      headSideMat,
      headFaceMat, // +Z front face
      headSideMat,
    ]);
    headMesh.castShadow = true;
    headGroup.add(headMesh);

    const upperTorsoPivot = new THREE.Group();
    root.add(upperTorsoPivot);
    upperTorsoPivot.add(headGroup);

    const tf = UV_FACE_MAP.torso_front;
    const tb = UV_FACE_MAP.torso_back;
    const tl = UV_FACE_MAP.torso_l;
    const tr = UV_FACE_MAP.torso_r;
    const tu = UV_FACE_MAP.torso_up;
    const td = UV_FACE_MAP.torso_down;

    const rFront = UV_FACE_MAP.right_front;
    const rBack = UV_FACE_MAP.right_back;
    const rL = UV_FACE_MAP.right_l;
    const rR = UV_FACE_MAP.right_r;
    const rUp = UV_FACE_MAP.right_up;
    const rDown = UV_FACE_MAP.right_down;

    const lFront = UV_FACE_MAP.left_front;
    const lBack = UV_FACE_MAP.left_back;
    const lL = UV_FACE_MAP.left_l;
    const lR = UV_FACE_MAP.left_r;
    const lUp = UV_FACE_MAP.left_up;
    const lDown = UV_FACE_MAP.left_down;

    const rightShoulder = new THREE.Group();
    rightShoulder.position.set(-1.52, 0.96, 0);
    upperTorsoPivot.add(rightShoulder);

    const leftShoulder = new THREE.Group();
    leftShoulder.position.set(1.52, 0.96, 0);
    upperTorsoPivot.add(leftShoulder);

    const rightHip = new THREE.Group();
    rightHip.position.set(-0.51, -1.02, 0);
    root.add(rightHip);

    const leftHip = new THREE.Group();
    leftHip.position.set(0.51, -1.02, 0);
    root.add(leftHip);

    let rightElbow: THREE.Group | undefined;
    let leftElbow: THREE.Group | undefined;
    let rightKnee: THREE.Group | undefined;
    let leftKnee: THREE.Group | undefined;

    if (rig === 'R6') {
      // Single-piece R6 Torso
      const torsoGeo = createRobloxPartGeometry(2, 2, 1, [
        tl, // +X Avatar Left
        tr, // -X Avatar Right
        tu,
        td,
        tf,
        tb,
      ]);
      const torsoMesh = new THREE.Mesh(torsoGeo, torsoMat);
      torsoMesh.castShadow = true;
      upperTorsoPivot.add(torsoMesh);

      // R6 Arms
      const rArmGeo = createRobloxPartGeometry(1, 2, 1, [
        rL, // +X inner
        rR, // -X outer
        rUp,
        rDown,
        rFront,
        rBack,
      ]);
      const rArmMesh = new THREE.Mesh(rArmGeo, armsMat);
      rArmMesh.position.y = -0.96;
      rArmMesh.castShadow = true;
      rightShoulder.add(rArmMesh);

      const lArmGeo = createRobloxPartGeometry(1, 2, 1, [
        lL, // +X outer
        lR, // -X inner
        lUp,
        lDown,
        lFront,
        lBack,
      ]);
      const lArmMesh = new THREE.Mesh(lArmGeo, armsMat);
      lArmMesh.position.y = -0.96;
      lArmMesh.castShadow = true;
      leftShoulder.add(lArmMesh);

      // R6 Legs
      const rLegGeo = createRobloxPartGeometry(1, 2, 1, [
        rL,
        rR,
        rUp,
        rDown,
        rFront,
        rBack,
      ]);
      const rLegMesh = new THREE.Mesh(rLegGeo, legsMat);
      rLegMesh.position.y = -1.0;
      rLegMesh.castShadow = true;
      rightHip.add(rLegMesh);

      const lLegGeo = createRobloxPartGeometry(1, 2, 1, [
        lL,
        lR,
        lUp,
        lDown,
        lFront,
        lBack,
      ]);
      const lLegMesh = new THREE.Mesh(lLegGeo, legsMat);
      lLegMesh.position.y = -1.0;
      lLegMesh.castShadow = true;
      leftHip.add(lLegMesh);
    } else {
      // R15 Articulated Rig (Exact 96/32 torso split & 64/48/16 limb split!)
      const upperGeo = createRobloxPartGeometry(2.0, 1.48, 1.0, [
        sliceVertical(tl, 0, 96),
        sliceVertical(tr, 0, 96),
        tu,
        td,
        sliceVertical(tf, 0, 96),
        sliceVertical(tb, 0, 96),
      ]);
      const upperMesh = new THREE.Mesh(upperGeo, torsoMat);
      upperMesh.position.y = 0.25;
      upperMesh.castShadow = true;
      upperTorsoPivot.add(upperMesh);

      const lowerGeo = createRobloxPartGeometry(1.98, 0.49, 0.98, [
        sliceVertical(tl, 96, 32),
        sliceVertical(tr, 96, 32),
        tu,
        td,
        sliceVertical(tf, 96, 32),
        sliceVertical(tb, 96, 32),
      ]);
      const lowerMesh = new THREE.Mesh(lowerGeo, torsoMat);
      lowerMesh.position.y = -0.75;
      lowerMesh.castShadow = true;
      root.add(lowerMesh);

      const makeR15Limb = (
        isRight: boolean,
        mat: THREE.Material,
        parentPivot: THREE.Group
      ) => {
        const fL = isRight ? rL : lL;
        const fR = isRight ? rR : lR;
        const fU = isRight ? rUp : lUp;
        const fD = isRight ? rDown : lDown;
        const fF = isRight ? rFront : lFront;
        const fB = isRight ? rBack : lBack;

        // Upper limb (64px)
        const uGeo = createRobloxPartGeometry(0.99, 0.98, 0.99, [
          sliceVertical(fL, 0, 64),
          sliceVertical(fR, 0, 64),
          fU,
          fD,
          sliceVertical(fF, 0, 64),
          sliceVertical(fB, 0, 64),
        ]);
        const uMesh = new THREE.Mesh(uGeo, mat);
        uMesh.position.y = -0.49;
        uMesh.castShadow = true;
        parentPivot.add(uMesh);

        // Elbow / Knee joint pivot
        const midJoint = new THREE.Group();
        midJoint.position.set(0, -0.99, 0);
        parentPivot.add(midJoint);

        // Lower limb (48px)
        const mGeo = createRobloxPartGeometry(0.97, 0.74, 0.97, [
          sliceVertical(fL, 64, 48),
          sliceVertical(fR, 64, 48),
          fU,
          fD,
          sliceVertical(fF, 64, 48),
          sliceVertical(fB, 64, 48),
        ]);
        const mMesh = new THREE.Mesh(mGeo, mat);
        mMesh.position.y = -0.37;
        mMesh.castShadow = true;
        midJoint.add(mMesh);

        // Hand / Foot (16px)
        const bGeo = createRobloxPartGeometry(0.96, 0.25, 0.96, [
          sliceVertical(fL, 112, 16),
          sliceVertical(fR, 112, 16),
          fU,
          fD,
          sliceVertical(fF, 112, 16),
          sliceVertical(fB, 112, 16),
        ]);
        const bMesh = new THREE.Mesh(bGeo, mat);
        bMesh.position.y = -0.88;
        bMesh.castShadow = true;
        midJoint.add(bMesh);

        return midJoint;
      };

      rightElbow = makeR15Limb(true, armsMat, rightShoulder);
      leftElbow = makeR15Limb(false, armsMat, leftShoulder);
      rightKnee = makeR15Limb(true, legsMat, rightHip);
      leftKnee = makeR15Limb(false, legsMat, leftHip);
    }

    // Center vertically so avatar stands nicely on pedestal
    root.position.y = 0.55;
    st.scene.add(root);
    st.avatarRoot = root;
    st.joints = {
      head: headGroup,
      upperTorso: upperTorsoPivot,
      rightShoulder,
      rightElbow,
      leftShoulder,
      leftElbow,
      rightHip,
      rightKnee,
      leftHip,
      leftKnee,
    };
  };

  // Initialize Three.js WebGL scene once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const st = stateRef.current;
    const scene = new THREE.Scene();

    const width = container.clientWidth || 360;
    const height = container.clientHeight || 420;
    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 100);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Studio Lighting Rig
    const ambient = new THREE.AmbientLight('#ffffff', 0.85);
    const key = new THREE.DirectionalLight('#fff8ed', 1.35);
    key.position.set(4.5, 7, 5.5);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);

    const fill = new THREE.DirectionalLight('#bae6fd', 0.6);
    fill.position.set(-5, 3, 4);

    const rim = new THREE.DirectionalLight('#38bdf8', 0.75);
    rim.position.set(0, 4, -6);

    scene.add(ambient, key, fill, rim);

    // Sleek studio turntable pedestal disc
    const pedestalGeo = new THREE.CylinderGeometry(2.15, 2.3, 0.16, 48);
    const pedestalMat = new THREE.MeshStandardMaterial({
      color: '#1b2028',
      roughness: 0.45,
      metalness: 0.35,
    });
    const pedestal = new THREE.Mesh(pedestalGeo, pedestalMat);
    pedestal.position.y = -2.56;
    pedestal.receiveShadow = true;
    scene.add(pedestal);

    const ringGeo = new THREE.RingGeometry(2.1, 2.16, 48);
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#0ea5e9',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.45,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -2.475;
    scene.add(ring);

    // Create CanvasTextures
    const makeTex = (c: HTMLCanvasElement) => {
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.magFilter = THREE.NearestFilter;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.anisotropy = 4;
      return t;
    };

    st.torsoTex = makeTex(st.torsoComposeCanvas);
    st.armsTex = makeTex(st.armsComposeCanvas);
    st.legsTex = makeTex(st.legsComposeCanvas);

    st.scene = scene;
    st.camera = camera;
    st.renderer = renderer;
    st.lights = { ambient, key, fill, rim };

    syncTextures();
    buildAvatarRig(st.rigType);

    if (onCaptureReady) {
      onCaptureReady(() => {
        renderer.render(scene, camera);
        return renderer.domElement.toDataURL('image/png');
      });
    }

    // ResizeObserver for fluid split-panel resizing
    const ro = new ResizeObserver(() => {
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w > 0 && h > 0) {
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    ro.observe(container);

    // Pointer Orbit (Left Click) & Pan (Right/Middle Click) Controls
    const dom = renderer.domElement;
    const onContextMenu = (e: MouseEvent) => e.preventDefault();
    const onPointerDown = (e: PointerEvent) => {
      if (e.button === 2 || e.button === 1) {
        e.preventDefault();
        st.orbit.dragMode = 'pan';
      } else {
        st.orbit.dragMode = 'orbit';
      }
      st.orbit.dragging = true;
      st.orbit.lastX = e.clientX;
      st.orbit.lastY = e.clientY;
      dom.setPointerCapture(e.pointerId);
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!st.orbit.dragging) return;
      const dx = e.clientX - st.orbit.lastX;
      const dy = e.clientY - st.orbit.lastY;
      st.orbit.lastX = e.clientX;
      st.orbit.lastY = e.clientY;

      if (st.orbit.dragMode === 'pan') {
        // Pan perpendicular to current camera view direction
        const panScale = st.orbit.distance * 0.0018;
        const rightX = Math.cos(st.orbit.yaw);
        const rightZ = -Math.sin(st.orbit.yaw);
        st.orbit.targetX = Math.max(-3.5, Math.min(3.5, st.orbit.targetX - dx * panScale * rightX));
        st.orbit.targetZ = Math.max(-3.5, Math.min(3.5, st.orbit.targetZ - dx * panScale * rightZ));
        st.orbit.targetY = Math.max(-2.6, Math.min(3.0, st.orbit.targetY + dy * panScale));
      } else {
        st.orbit.yaw -= dx * 0.01;
        st.orbit.pitch = Math.max(-1.05, Math.min(1.05, st.orbit.pitch + dy * 0.008));
      }
    };
    const onPointerUp = (e: PointerEvent) => {
      st.orbit.dragging = false;
      try {
        dom.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const zoomStep = e.deltaY * 0.0045 * (st.orbit.distance / 7.5);
      st.orbit.distance = Math.max(2.0, Math.min(15.0, st.orbit.distance + zoomStep));
    };

    dom.addEventListener('contextmenu', onContextMenu);
    dom.addEventListener('pointerdown', onPointerDown);
    dom.addEventListener('pointermove', onPointerMove);
    dom.addEventListener('pointerup', onPointerUp);
    dom.addEventListener('wheel', onWheel, { passive: false });

    // Animation loop
    let rafId = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const t = clock.getElapsedTime();
      const j = st.joints;

      if (st.animMode === 'turntable' && !st.orbit.dragging) {
        st.orbit.yaw += 0.012;
      }

      if (j && st.avatarRoot) {
        // Reset
        j.rightShoulder.rotation.set(0, 0, 0);
        j.leftShoulder.rotation.set(0, 0, 0);
        j.rightHip.rotation.set(0, 0, 0);
        j.leftHip.rotation.set(0, 0, 0);
        j.upperTorso.rotation.set(0, 0, 0);
        j.head.rotation.set(0, 0, 0);
        if (j.rightElbow) j.rightElbow.rotation.set(0, 0, 0);
        if (j.leftElbow) j.leftElbow.rotation.set(0, 0, 0);
        if (j.rightKnee) j.rightKnee.rotation.set(0, 0, 0);
        if (j.leftKnee) j.leftKnee.rotation.set(0, 0, 0);

        if (st.animMode === 'idle' || st.animMode === 'turntable') {
          const breathe = Math.sin(t * 2.1);
          st.avatarRoot.position.y = 0.55 + breathe * 0.025;
          j.rightShoulder.rotation.z = -0.05 - breathe * 0.02;
          j.leftShoulder.rotation.z = 0.05 + breathe * 0.02;
          j.head.rotation.y = Math.sin(t * 0.9) * 0.08;
        } else if (st.animMode === 'walk') {
          const swing = Math.sin(t * 4.5);
          st.avatarRoot.position.y = 0.55 + Math.abs(Math.cos(t * 4.5)) * 0.07;
          j.rightShoulder.rotation.x = swing * 0.52;
          j.leftShoulder.rotation.x = -swing * 0.52;
          j.rightHip.rotation.x = -swing * 0.55;
          j.leftHip.rotation.x = swing * 0.55;
          j.upperTorso.rotation.y = swing * 0.07;
          if (j.rightElbow) j.rightElbow.rotation.x = Math.min(0, -swing * 0.35 - 0.12);
          if (j.leftElbow) j.leftElbow.rotation.x = Math.min(0, swing * 0.35 - 0.12);
          if (j.rightKnee) j.rightKnee.rotation.x = Math.max(0, swing * 0.45);
          if (j.leftKnee) j.leftKnee.rotation.x = Math.max(0, -swing * 0.45);
        } else if (st.animMode === 'run') {
          const swing = Math.sin(t * 8.2);
          st.avatarRoot.position.y = 0.58 + Math.abs(Math.cos(t * 8.2)) * 0.16;
          j.upperTorso.rotation.x = 0.16;
          j.rightShoulder.rotation.x = swing * 0.95;
          j.leftShoulder.rotation.x = -swing * 0.95;
          j.rightHip.rotation.x = -swing * 0.9;
          j.leftHip.rotation.x = swing * 0.9;
          if (j.rightElbow) j.rightElbow.rotation.x = -0.75;
          if (j.leftElbow) j.leftElbow.rotation.x = -0.75;
          if (j.rightKnee) j.rightKnee.rotation.x = Math.max(0, swing * 0.85 + 0.15);
          if (j.leftKnee) j.leftKnee.rotation.x = Math.max(0, -swing * 0.85 + 0.15);
        } else if (st.animMode === 'tpose') {
          st.avatarRoot.position.y = 0.55;
          j.rightShoulder.rotation.z = -Math.PI / 2.2;
          j.leftShoulder.rotation.z = Math.PI / 2.2;
        }
      }

      // Update camera from orbit + right-click pan target
      const { yaw, pitch, distance, targetX, targetY, targetZ } = st.orbit;
      camera.position.set(
        targetX + Math.sin(yaw) * Math.cos(pitch) * distance,
        targetY + Math.sin(pitch) * distance,
        targetZ + Math.cos(yaw) * Math.cos(pitch) * distance
      );
      camera.lookAt(targetX, targetY, targetZ);

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      dom.removeEventListener('contextmenu', onContextMenu);
      dom.removeEventListener('pointerdown', onPointerDown);
      dom.removeEventListener('pointermove', onPointerMove);
      dom.removeEventListener('pointerup', onPointerUp);
      dom.removeEventListener('wheel', onWheel);
      renderer.dispose();
    };
  }, []);

  // Sync live 2D canvas changes into 3D textures
  useEffect(() => {
    syncTextures();
  }, [textureVersion, skinColor]);

  // Rebuild rig when switching R6 / R15
  useEffect(() => {
    buildAvatarRig(rigType);
  }, [rigType]);

  // Update wireframe mode
  useEffect(() => {
    for (const m of stateRef.current.materials) {
      m.wireframe = showWireframe;
    }
  }, [showWireframe]);

  // Update lighting preset
  useEffect(() => {
    const l = stateRef.current.lights;
    if (!l) return;
    if (lighting === 'studio') {
      l.ambient.color.set('#ffffff');
      l.ambient.intensity = 0.85;
      l.key.color.set('#fff8ed');
      l.key.intensity = 1.35;
      l.fill.color.set('#bae6fd');
      l.fill.intensity = 0.6;
      l.rim.color.set('#38bdf8');
      l.rim.intensity = 0.75;
    } else if (lighting === 'daylight') {
      l.ambient.color.set('#e0f2fe');
      l.ambient.intensity = 1.05;
      l.key.color.set('#fffbeb');
      l.key.intensity = 1.6;
      l.fill.color.set('#e0f2fe');
      l.fill.intensity = 0.7;
      l.rim.color.set('#ffffff');
      l.rim.intensity = 0.45;
    } else {
      l.ambient.color.set('#1e293b');
      l.ambient.intensity = 0.65;
      l.key.color.set('#38bdf8');
      l.key.intensity = 1.6;
      l.fill.color.set('#f59e0b');
      l.fill.intensity = 1.1;
      l.rim.color.set('#22d3ee');
      l.rim.intensity = 1.5;
    }
  }, [lighting]);

  const setCameraPreset = (yaw: number, pitch = 0.12) => {
    stateRef.current.orbit.yaw = yaw;
    stateRef.current.orbit.pitch = pitch;
  };

  return (
    <div className="preview3d-container">
      <div className="panel-header">
        <div className="panel-title-group">
          <User size={15} className="accent-icon" />
          <span>Vista Previa 3D en Vivo</span>
          <span className="tag-pill">{rigType}</span>
        </div>
        <div className="preview3d-header-actions">
          {onExportPromoCard && (
            <button
              className="icon-btn-sm"
              title="Exportar Tarjeta Promo 1000×1000 (Tienda/Discord)"
              onClick={onExportPromoCard}
            >
              <Award size={14} />
            </button>
          )}
          <button
            className="icon-btn-sm"
            title="Capturar Miniatura 3D (PNG)"
            onClick={onCaptureSnapshot}
          >
            <Camera size={14} />
          </button>
          <button
            className={`icon-btn-sm ${showWireframe ? 'active' : ''}`}
            title="Mostrar Malla 3D (Wireframe)"
            onClick={() => setShowWireframe((v) => !v)}
          >
            <Eye size={14} />
          </button>
          <button
            className="icon-btn-sm"
            title="Centrar y Restablecer Cámara"
            onClick={() => {
              stateRef.current.orbit.distance = 9.2;
              stateRef.current.orbit.targetX = 0;
              stateRef.current.orbit.targetY = 0.15;
              stateRef.current.orbit.targetZ = 0;
              setCameraPreset(0.34, 0.12);
            }}
          >
            <RotateCcw size={14} />
          </button>
        </div>
      </div>

      {/* Interactive 3D Viewport */}
      <div className={`viewport3d-stage lighting-${lighting}`}>
        <div ref={mountRef} className="viewport3d-canvas" />
        {/* Floating Quick Camera Angles */}
        <div className="camera-angle-bar">
          <button onClick={() => setCameraPreset(0)}>Frente</button>
          <button onClick={() => setCameraPreset(Math.PI / 2)}>Izq</button>
          <button onClick={() => setCameraPreset(Math.PI)}>Espalda</button>
          <button onClick={() => setCameraPreset(-Math.PI / 2)}>Der</button>
        </div>
        <div className="viewport-hint">Clic izq: girar · Clic der: mover · Rueda: zoom</div>
      </div>

      {/* Controls below viewport */}
      <div className="preview3d-controls">
        <div className="control-row-compact">
          <span className="mini-label">Cuerpo</span>
          <div className="segmented-sm">
            <button
              className={rigType === 'R6' ? 'active' : ''}
              onClick={() => setRigType('R6')}
            >
              R6 Clásico
            </button>
            <button
              className={rigType === 'R15' ? 'active' : ''}
              onClick={() => setRigType('R15')}
            >
              R15 Articulado
            </button>
          </div>
        </div>

        <div className="control-row-compact">
          <span className="mini-label">
            <Play size={11} /> Pose
          </span>
          <div className="segmented-sm">
            {(
              [
                ['idle', 'Quieto'],
                ['walk', 'Caminar'],
                ['run', 'Correr'],
                ['tpose', 'Pose T'],
                ['turntable', '360°'],
              ] as Array<[AnimationMode, string]>
            ).map(([mode, label]) => (
              <button
                key={mode}
                className={animMode === mode ? 'active' : ''}
                onClick={() => setAnimMode(mode)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="control-row-compact">
          <span className="mini-label">
            <Sun size={11} /> Luz
          </span>
          <div className="segmented-sm">
            <button
              className={lighting === 'studio' ? 'active' : ''}
              onClick={() => setLighting('studio')}
            >
              Estudio
            </button>
            <button
              className={lighting === 'daylight' ? 'active' : ''}
              onClick={() => setLighting('daylight')}
            >
              Día
            </button>
            <button
              className={lighting === 'neon' ? 'active' : ''}
              onClick={() => setLighting('neon')}
            >
              <Sparkles size={10} /> Neón
            </button>
          </div>
        </div>

        <div className="control-row-compact">
          <span className="mini-label">Piel</span>
          <div className="skin-swatches">
            {ROBLOX_SKIN_TONES.map((tone) => (
              <button
                key={tone.hex}
                className={`skin-dot ${skinColor.toLowerCase() === tone.hex.toLowerCase() ? 'active' : ''}`}
                style={{ backgroundColor: tone.hex }}
                title={tone.name}
                onClick={() => onSkinColorChange(tone.hex)}
              />
            ))}
            <input
              type="color"
              className="skin-picker-input"
              value={skinColor}
              title="Color de piel personalizado"
              onChange={(e) => onSkinColorChange(e.target.value)}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
