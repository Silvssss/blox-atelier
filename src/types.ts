export type GarmentType = 'shirt' | 'pants';

export type BodyPartGroup = 'torso' | 'rightLimb' | 'leftLimb';

export type FaceSide = 'UP' | 'DOWN' | 'FRONT' | 'BACK' | 'L' | 'R';

export interface UVFace {
  id: string;
  part: BodyPartGroup;
  side: FaceSide;
  x: number;
  y: number;
  w: number;
  h: number;
  shirtLabel: string;
  pantsLabel: string;
  shortLabel: string;
  color: string;
}

export type ToolId =
  | 'brush'
  | 'eraser'
  | 'fill'
  | 'eyedropper'
  | 'select-rect'
  | 'select-lasso'
  | 'magic-wand'
  | 'move-selection'
  | 'clone'
  | 'blur-brush'
  | 'line'
  | 'rect'
  | 'ellipse'
  | 'gradient'
  | 'text'
  | 'decal';

export type BrushStyle = 'round' | 'soft' | 'pixel' | 'stitch';

export type BlendMode =
  | 'source-over'
  | 'multiply'
  | 'screen'
  | 'overlay'
  | 'soft-light';

export interface DecalItem {
  id: string;
  name: string;
  imageSrc: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number; // degrees
  flipX: boolean;
  opacity: number;
  clipFaceId: string | null; // null = anywhere in UV
}

export interface TextOverlayItem {
  id: string;
  text: string;
  x: number;
  y: number;
  fontSize: number;
  fontFamily: string;
  color: string;
  strokeColor: string;
  strokeWidth: number;
  rotation: number;
  bold: boolean;
  clipFaceId: string | null;
}

export interface Layer {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  opacity: number; // 0 to 1
  blendMode: BlendMode;
  clipToBelow: boolean;
  canvas: HTMLCanvasElement;
}

export interface SerializedLayer {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  opacity: number;
  blendMode: BlendMode;
  clipToBelow: boolean;
  dataUrl: string;
}

export interface GarmentState {
  layers: Layer[];
  activeLayerId: string;
  decals: DecalItem[];
  texts: TextOverlayItem[];
}

export interface ProjectFileData {
  version: number;
  name: string;
  createdAt: string;
  shirt: {
    layers: SerializedLayer[];
    decals: DecalItem[];
    texts: TextOverlayItem[];
  };
  pants: {
    layers: SerializedLayer[];
    decals: DecalItem[];
    texts: TextOverlayItem[];
  };
}

export type RigType = 'R6' | 'R15';
export type AnimationMode = 'idle' | 'walk' | 'run' | 'tpose' | 'turntable';
export type LightingPreset = 'studio' | 'daylight' | 'neon';

export interface SeamMismatch {
  fromFaceId: string;
  toFaceId: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  severity: number; // 0..1
  label: string;
}

export interface ValidationIssue {
  id: string;
  level: 'ok' | 'warn' | 'error';
  title: string;
  detail: string;
  fixAction?: 'clean-deadspace' | 'fill-empty';
}

export interface ValidationReport {
  score: number; // 0..100
  ready: boolean;
  issues: ValidationIssue[];
  deadSpacePixels: number;
  emptyFaces: string[];
  semiTransparentPixels: number;
  seamMismatches: SeamMismatch[];
}

export interface DesktopAPI {
  isDesktop: boolean;
  platform?: string;
  savePNG: (
    defaultName: string,
    base64Data: string
  ) => Promise<{ ok: boolean; canceled?: boolean; filePath?: string }>;
  savePDN?: (
    defaultName: string,
    base64Data: string
  ) => Promise<{ ok: boolean; canceled?: boolean; filePath?: string }>;
  saveBundle: (files: Array<{ name: string; base64Data: string }>) => Promise<{
    ok: boolean;
    canceled?: boolean;
    folderPath?: string;
    count?: number;
  }>;
  saveProject: (
    defaultName: string,
    jsonString: string
  ) => Promise<{ ok: boolean; canceled?: boolean; filePath?: string }>;
  openProject: () => Promise<{
    ok: boolean;
    canceled?: boolean;
    filePath?: string;
    content?: string;
  }>;
  writeAutosave: (jsonString: string) => Promise<{ ok: boolean }>;
  readAutosave: () => Promise<{ ok: boolean; content?: string }>;
  onMenuAction: (callback: (action: string) => void) => () => void;
  getMcpInfo?: () => Promise<{
    running: boolean;
    port: number;
    url: string;
    scriptPath: string;
  }>;
  onMcpCommand?: (
    callback: (payload: {
      id: string;
      method: string;
      params: Record<string, unknown>;
    }) => void
  ) => () => void;
  sendMcpResult?: (
    id: string,
    payload: { ok: boolean; data?: unknown; error?: string }
  ) => void;
}

declare global {
  interface Window {
    desktopAPI?: DesktopAPI;
  }
}
