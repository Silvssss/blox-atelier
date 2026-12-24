import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  ImagePlus,
  Layers,
  Loader2,
  Pipette,
  Scan,
  Send,
  Settings2,
  Sparkles,
  UserCheck,
  Wand2,
} from 'lucide-react';
import { GarmentType } from '../types';
import {
  adaptDualView3DToRobloxUV,
  AI_PROVIDERS,
  AIClothingPlan,
  AIProviderConfig,
  AIProviderId,
  AIResponseResult,
  AnatomicalRegions,
  askClothingAI,
  autoDetectCharacterRegions,
  CharacterPoseMode,
  DEFAULT_AI_CONFIG,
  generateRobloxTextureImageWithAI,
  getPoseAnatomyRegions,
  sampleCharacterBodyColor,
  StylizedAnatomyOptions,
} from '../engine/aiClothingEngine';
import { rgbToHex } from '../engine/colorUtils';

interface AIAssistantPanelProps {
  garment: GarmentType;
  primaryColor: string;
  secondaryColor: string;
  skinColor: string;
  activeCompositeCanvas: HTMLCanvasElement;
  onSyncSkinColor: (hex: string) => void;
  onApplyAIPlan: (plan: AIClothingPlan) => void;
  onApplyAdaptedGarment: (
    targetGarment: GarmentType,
    canvas: HTMLCanvasElement,
    label: string,
    options: {
      addShading: boolean;
      anatomyOpts?: StylizedAnatomyOptions;
      dominantColor: string;
      accentColor: string;
      syncSkinColor?: string;
    }
  ) => void;
  onApplyFullOutfitAdaptation: (payload: {
    shirtCanvas: HTMLCanvasElement;
    pantsCanvas: HTMLCanvasElement;
    label: string;
    addShading: boolean;
    anatomyOpts?: StylizedAnatomyOptions;
    dominantColor: string;
    accentColor: string;
    syncSkinColor?: string;
  }) => void;
  onApplyAnatomyLayer: (opts: StylizedAnatomyOptions) => void;
  onApplyGeneratedTextureUrl: (dataUrl: string, label: string) => void;
  onNotify: (msg: string) => void;
}

type AISubTab = 'adapt' | 'chat' | 'anatomy';

const QUICK_PROMPTS_SHIRT = [
  'Hoodie negro cyberpunk con rayas neón cian, capucha y rayo',
  'Chaqueta varsity roja y blanca con cremallera y escudo',
  'Camiseta de fútbol azul y blanco con rayas y cuello en V',
  'Ponle detalles streetwear, bolsillo canguro y desgaste vintage',
];

const QUICK_PROMPTS_PANTS = [
  'Jeans azul denim rotos en rodillas con cinturón y zapatillas blancas',
  'Pantalón cargo táctico verde militar con bolsillos y botas negras',
  'Shorts deportivos negros con franjas naranjas y desgaste vintage',
  'Ponle bolsillos cargo, cinturón dorado y sombreado realista',
];

export const AIAssistantPanel: React.FC<AIAssistantPanelProps> = ({
  garment,
  primaryColor,
  secondaryColor,
  skinColor,
  activeCompositeCanvas,
  onSyncSkinColor,
  onApplyAIPlan,
  onApplyAdaptedGarment,
  onApplyFullOutfitAdaptation,
  onApplyAnatomyLayer,
  onApplyGeneratedTextureUrl,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<AISubTab>('adapt');
  const [showProviderSettings, setShowProviderSettings] = useState(false);

  // Persisted AI Provider Settings (stored locally on user's PC!)
  const [config, setConfig] = useState<AIProviderConfig>(() => {
    try {
      const raw = localStorage.getItem('bloxatelier_ai_config');
      if (raw) return { ...DEFAULT_AI_CONFIG, ...JSON.parse(raw) };
    } catch {
      // ignore
    }
    return DEFAULT_AI_CONFIG;
  });

  useEffect(() => {
    try {
      localStorage.setItem('bloxatelier_ai_config', JSON.stringify(config));
    } catch {
      // ignore
    }
  }, [config]);

  const activeProviderMeta =
    AI_PROVIDERS.find((p) => p.id === config.provider) ?? AI_PROVIDERS[0];

  // --- CHAT ASSISTANT STATE ---
  const [prompt, setPrompt] = useState('');
  const [sendCanvasVision, setSendCanvasVision] = useState(true);
  const [loadingAI, setLoadingAI] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<AIResponseResult | null>(null);

  // --- DUAL-VIEW ANTHROPOMORPHIC 3D ADAPTER STATE ---
  const frontInputRef = useRef<HTMLInputElement>(null);
  const backInputRef = useRef<HTMLInputElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);

  const [frontImg, setFrontImg] = useState<HTMLImageElement | null>(null);
  const [frontDataUrl, setFrontDataUrl] = useState<string | null>(null);
  const [frontName, setFrontName] = useState('');

  const [backImg, setBackImg] = useState<HTMLImageElement | null>(null);
  const [backDataUrl, setBackDataUrl] = useState<string | null>(null);
  const [backName, setBackName] = useState('');

  const [previewSide, setPreviewSide] = useState<'front' | 'back'>('front');
  const [poseMode, setPoseMode] = useState<CharacterPoseMode>('t-pose');
  const [regions, setRegions] = useState<AnatomicalRegions>(() =>
    getPoseAnatomyRegions('t-pose', garment)
  );
  const [removeBg, setRemoveBg] = useState(true);
  const [bgTolerance, setBgTolerance] = useState(34);
  const [autoWrapSides, setAutoWrapSides] = useState(true);
  const [mirrorLimbs, setMirrorLimbs] = useState(false);
  const [addAutoShading, setAddAutoShading] = useState(true);
  const [cleanCollar, setCleanCollar] = useState(false);
  const [pickingBodyColor, setPickingBodyColor] = useState(false);
  const [syncSkinToAvatar, setSyncSkinToAvatar] = useState(true);
  const [calibratingVision, setCalibratingVision] = useState(false);
  const [generatingImgAI, setGeneratingImgAI] = useState(false);
  const [extraImgPrompt, setExtraImgPrompt] = useState('');

  // --- STYLIZED BODY & ANATOMY OPTIONS ---
  const [anatomyOpts, setAnatomyOpts] = useState<StylizedAnatomyOptions>({
    enabled: true,
    bodyColor: skinColor,
    respectBodyTransparency: true,
    chestContour: true,
    abdomenDetail: true,
    navelDetail: true,
    collarbones: true,
    backContour: true,
    intensity: 0.72,
  });

  // Recalculate default anatomical boxes when switching Shirt <-> Pants or Pose
  useEffect(() => {
    if (frontImg) {
      const det = autoDetectCharacterRegions(frontImg, poseMode, garment, bgTolerance);
      setRegions(det.regions);
    } else {
      setRegions(getPoseAnatomyRegions(poseMode, garment));
    }
  }, [garment, poseMode]);

  // Draw annotated anatomical preview over Front or Back reference image
  useEffect(() => {
    const c = previewCanvasRef.current;
    const activeImg = previewSide === 'back' && backImg ? backImg : frontImg;
    if (!c || !activeImg) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;

    const cw = c.width;
    const ch = c.height;
    ctx.clearRect(0, 0, cw, ch);

    const scale = Math.min(cw / activeImg.width, ch / activeImg.height);
    const dw = activeImg.width * scale;
    const dh = activeImg.height * scale;
    const ox = (cw - dw) / 2;
    const oy = (ch - dh) / 2;

    ctx.drawImage(activeImg, ox, oy, dw, dh);

    const drawZone = (
      rect: { x: number; y: number; w: number; h: number },
      color: string,
      label: string
    ) => {
      const rNorm =
        previewSide === 'back'
          ? { x: Math.max(0, 1 - rect.x - rect.w), y: rect.y, w: rect.w, h: rect.h }
          : rect;
      const rx = ox + rNorm.x * dw;
      const ry = oy + rNorm.y * dh;
      const rw = rNorm.w * dw;
      const rh = rNorm.h * dh;
      ctx.fillStyle = color + '28';
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.strokeRect(rx, ry, rw, rh);

      ctx.fillStyle = '#0f1114cc';
      ctx.fillRect(rx, ry, Math.min(rw, 52), 13);
      ctx.fillStyle = color;
      ctx.font = '700 8.5px "JetBrains Mono", monospace';
      ctx.fillText(label, rx + 3, ry + 9.5);
    };

    drawZone(regions.torso, '#38bdf8', garment === 'shirt' ? 'TORSO' : 'CADERA');
    drawZone(regions.rightLimb, '#fbbf24', garment === 'shirt' ? 'B.DER' : 'P.DER');
    drawZone(regions.leftLimb, '#34d399', garment === 'shirt' ? 'B.IZQ' : 'P.IZQ');
  }, [frontImg, backImg, previewSide, regions, garment]);

  const handleSelectProvider = (id: AIProviderId) => {
    const meta = AI_PROVIDERS.find((p) => p.id === id) ?? AI_PROVIDERS[0];
    setConfig((prev) => ({
      ...prev,
      provider: id,
      model: meta.defaultModel,
      baseUrl: meta.defaultBaseUrl,
      imageModel:
        id === 'gemini'
          ? 'gemini-2.5-flash-image'
          : id === 'openai'
          ? 'gpt-image-1'
          : prev.imageModel,
    }));
    if (id !== 'local') {
      setShowProviderSettings(true);
    }
    setAiError(null);
  };

  const handleUploadView = (
    side: 'front' | 'back',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const img = new Image();
      img.onload = () => {
        if (side === 'front') {
          setFrontImg(img);
          setFrontDataUrl(dataUrl);
          setFrontName(file.name);
          setPreviewSide('front');
          const det = autoDetectCharacterRegions(img, poseMode, garment, bgTolerance);
          setPoseMode(det.detectedPose);
          setRegions(det.regions);
          const sampledBody = sampleCharacterBodyColor(img, det.regions.torso);
          setAnatomyOpts((prev) => ({ ...prev, bodyColor: sampledBody }));
          onNotify(
            `Vista Frontal cargada (pose ${det.detectedPose.toUpperCase()}, color corporal ${sampledBody.toUpperCase()})`
          );
        } else {
          setBackImg(img);
          setBackDataUrl(dataUrl);
          setBackName(file.name);
          setPreviewSide('back');
          onNotify(`Vista Trasera "${file.name}" cargada para espalda y parte atrás`);
        }
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handlePreviewClickEyedropper = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!pickingBodyColor) return;
    const c = previewCanvasRef.current;
    if (!c) return;
    const rect = c.getBoundingClientRect();
    const px = Math.floor(((e.clientX - rect.left) / rect.width) * c.width);
    const py = Math.floor(((e.clientY - rect.top) / rect.height) * c.height);
    const data = c.getContext('2d')!.getImageData(px, py, 1, 1).data;
    if (data[3] > 20) {
      const hex = rgbToHex(data[0], data[1], data[2]);
      setAnatomyOpts((prev) => ({ ...prev, bodyColor: hex }));
      if (syncSkinToAvatar) onSyncSkinColor(hex);
      setPickingBodyColor(false);
      onNotify(`Color corporal capturado: ${hex.toUpperCase()}`);
    }
  };

  const handleRunPrompt = async (customPrompt?: string) => {
    const text = (customPrompt ?? prompt).trim();
    if (!text) return;
    setLoadingAI(true);
    setAiError(null);
    try {
      const imgs: string[] = [];
      if (sendCanvasVision && config.provider !== 'local') {
        imgs.push(activeCompositeCanvas.toDataURL('image/png'));
      }
      if (frontDataUrl && config.provider !== 'local') {
        imgs.push(frontDataUrl);
      }
      const res = await askClothingAI(
        config,
        text,
        garment,
        primaryColor,
        secondaryColor,
        imgs
      );
      if (res.plan.bodyColor) {
        setAnatomyOpts((prev) => ({ ...prev, bodyColor: res.plan.bodyColor! }));
      }
      setLastResult(res);
    } catch (err: any) {
      setAiError(err?.message || 'Error al consultar la IA');
    } finally {
      setLoadingAI(false);
    }
  };

  const handleVisionCalibrate = async () => {
    if (!frontImg || !frontDataUrl) return;
    if (config.provider === 'local' || !activeProviderMeta.supportsVision) {
      const det = autoDetectCharacterRegions(frontImg, poseMode, garment, bgTolerance);
      setRegions(det.regions);
      const sampled = sampleCharacterBodyColor(frontImg, det.regions.torso);
      setAnatomyOpts((prev) => ({ ...prev, bodyColor: sampled }));
      if (syncSkinToAvatar) onSyncSkinColor(sampled);
      onNotify(`Zonas y color corporal (${sampled.toUpperCase()}) calibrados`);
      return;
    }

    setCalibratingVision(true);
    setAiError(null);
    try {
      const imgs = backDataUrl ? [frontDataUrl, backDataUrl] : [frontDataUrl];
      const res = await askClothingAI(
        config,
        `Analiza este modelo 3D antropomórfico (${
          backDataUrl ? 'vista frontal y trasera' : 'vista frontal'
        }, pose ${poseMode}). Devuelve en JSON: bodyColor (tono exacto de piel/pelaje), primaryColor, secondaryColor, y anatomyCalibration con cajas normalizadas (0..1) de torso y ${
          garment === 'shirt' ? 'brazos' : 'piernas'
        } en la vista frontal.`,
        garment,
        primaryColor,
        secondaryColor,
        imgs
      );
      if (res.plan.anatomyCalibration) {
        setRegions((prev) => ({
          torso: res.plan.anatomyCalibration?.torso ?? prev.torso,
          rightLimb: res.plan.anatomyCalibration?.rightLimb ?? prev.rightLimb,
          leftLimb: res.plan.anatomyCalibration?.leftLimb ?? prev.leftLimb,
        }));
      }
      if (res.plan.bodyColor) {
        setAnatomyOpts((prev) => ({ ...prev, bodyColor: res.plan.bodyColor! }));
        if (syncSkinToAvatar) onSyncSkinColor(res.plan.bodyColor);
      }
      setLastResult(res);
      onNotify(`${res.providerUsed} calibró zonas y color corporal`);
    } catch (err: any) {
      setAiError(err?.message || 'Error al calibrar con la IA');
    } finally {
      setCalibratingVision(false);
    }
  };

  const handleAdaptCurrentGarment = () => {
    if (!frontImg) return;
    const adapted = adaptDualView3DToRobloxUV(
      frontImg,
      backImg,
      garment,
      poseMode,
      regions,
      {
        removeBg,
        bgTolerance,
        autoWrapSides,
        mirrorLimbsFromRight: mirrorLimbs,
        cleanCollar,
        respectBodyColor: true,
        bodyColor: anatomyOpts.bodyColor,
      }
    );
    onApplyAdaptedGarment(
      garment,
      adapted.canvas,
      `3D→2D · ${frontName.replace(/\.[^.]+$/, '') || 'Modelo'}`,
      {
        addShading: addAutoShading,
        anatomyOpts: anatomyOpts.enabled ? anatomyOpts : undefined,
        dominantColor: adapted.dominantColor,
        accentColor: adapted.accentColor,
        syncSkinColor: syncSkinToAvatar ? anatomyOpts.bodyColor : undefined,
      }
    );
  };

  const handleAdaptFullOutfit = () => {
    if (!frontImg) return;
    const shirtRegions =
      garment === 'shirt'
        ? regions
        : autoDetectCharacterRegions(frontImg, poseMode, 'shirt', bgTolerance).regions;
    const pantsRegions =
      garment === 'pants'
        ? regions
        : autoDetectCharacterRegions(frontImg, poseMode, 'pants', bgTolerance).regions;

    const shirtAdapted = adaptDualView3DToRobloxUV(
      frontImg,
      backImg,
      'shirt',
      poseMode,
      shirtRegions,
      {
        removeBg,
        bgTolerance,
        autoWrapSides,
        mirrorLimbsFromRight: mirrorLimbs,
        cleanCollar,
        respectBodyColor: true,
        bodyColor: anatomyOpts.bodyColor,
      }
    );

    const pantsAdapted = adaptDualView3DToRobloxUV(
      frontImg,
      backImg,
      'pants',
      poseMode,
      pantsRegions,
      {
        removeBg,
        bgTolerance,
        autoWrapSides,
        mirrorLimbsFromRight: mirrorLimbs,
        cleanCollar: false,
        respectBodyColor: true,
        bodyColor: anatomyOpts.bodyColor,
      }
    );

    onApplyFullOutfitAdaptation({
      shirtCanvas: shirtAdapted.canvas,
      pantsCanvas: pantsAdapted.canvas,
      label: `3D→2D · ${frontName.replace(/\.[^.]+$/, '') || 'Modelo'}`,
      addShading: addAutoShading,
      anatomyOpts: anatomyOpts.enabled ? anatomyOpts : undefined,
      dominantColor: shirtAdapted.dominantColor,
      accentColor: shirtAdapted.accentColor,
      syncSkinColor: syncSkinToAvatar ? anatomyOpts.bodyColor : undefined,
    });
  };

  const handleGenerateImageDirectlyWithAI = async () => {
    if (!frontDataUrl) return;
    setGeneratingImgAI(true);
    setAiError(null);
    try {
      const imgUrl = await generateRobloxTextureImageWithAI(
        config,
        garment,
        extraImgPrompt,
        anatomyOpts.bodyColor,
        frontDataUrl,
        backDataUrl
      );
      onApplyGeneratedTextureUrl(imgUrl, `IA Imagen (${activeProviderMeta.shortLabel})`);
      if (syncSkinToAvatar) onSyncSkinColor(anatomyOpts.bodyColor);
    } catch (err: any) {
      setAiError(err?.message || 'Error al generar textura con IA');
    } finally {
      setGeneratingImgAI(false);
    }
  };

  const shiftTorso = (patch: Partial<AnatomicalRegions['torso']>) => {
    setRegions((prev) => {
      const nextTorso = { ...prev.torso, ...patch };
      const limbW = prev.rightLimb.w;
      const isTPose = garment === 'shirt' && poseMode === 't-pose';
      return {
        torso: nextTorso,
        rightLimb: {
          ...prev.rightLimb,
          x: Math.max(0, nextTorso.x - limbW),
          y: isTPose ? nextTorso.y + 0.01 : nextTorso.y,
          h: isTPose ? prev.rightLimb.h : nextTorso.h,
        },
        leftLimb: {
          ...prev.leftLimb,
          x: Math.min(1 - limbW, nextTorso.x + nextTorso.w),
          y: isTPose ? nextTorso.y + 0.01 : nextTorso.y,
          h: isTPose ? prev.leftLimb.h : nextTorso.h,
        },
      };
    });
  };

  const quickPrompts =
    garment === 'shirt' ? QUICK_PROMPTS_SHIRT : QUICK_PROMPTS_PANTS;

  return (
    <div className="ai-panel-wrap">
      <input
        ref={frontInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        style={{ display: 'none' }}
        onChange={(e) => handleUploadView('front', e)}
      />
      <input
        ref={backInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        style={{ display: 'none' }}
        onChange={(e) => handleUploadView('back', e)}
      />

      {/* ================= ALWAYS-VISIBLE AI PROVIDER PICKER BAR ================= */}
      <div className="ai-provider-card">
        <div className="section-title" style={{ marginBottom: 4 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <Bot size={12} className="accent-icon" />
            Elegir IA
          </span>
          <button
            className="icon-btn-sm"
            style={{ width: 22, height: 22 }}
            title="Configurar API Key y Modelo"
            onClick={() => setShowProviderSettings((v) => !v)}
          >
            {showProviderSettings ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
          </button>
        </div>

        <select
          className="select-input"
          value={config.provider}
          onChange={(e) => handleSelectProvider(e.target.value as AIProviderId)}
          aria-label="Seleccionar proveedor de IA"
        >
          {AI_PROVIDERS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>

        <div className="ai-provider-badges">
          <span className="ai-chip">
            {config.provider === 'local'
              ? 'Offline Gratis'
              : config.apiKey || !activeProviderMeta.needsKey
              ? 'Lista'
              : 'Falta API Key'}
          </span>
          {activeProviderMeta.supportsVision && (
            <span className="ai-chip">Visión 3D</span>
          )}
          {activeProviderMeta.supportsImageGen && (
            <span className="ai-chip">Imagen IA</span>
          )}
        </div>

        {/* Inline expandable API Key / Model drawer */}
        {showProviderSettings && (
          <div className="ai-inline-settings">
            <p className="action-card-sub">{activeProviderMeta.hint}</p>
            {config.provider !== 'local' && (
              <>
                <label className="slider-label">
                  <span>Modelo Texto / Visión</span>
                </label>
                <input
                  type="text"
                  className="text-input mono-input"
                  value={config.model}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, model: e.target.value }))
                  }
                />

                {activeProviderMeta.supportsImageGen && (
                  <>
                    <label className="slider-label">
                      <span>Modelo Generador de Imagen</span>
                    </label>
                    <input
                      type="text"
                      className="text-input mono-input"
                      value={config.imageModel}
                      placeholder="gemini-2.5-flash-image / gpt-image-1"
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          imageModel: e.target.value,
                        }))
                      }
                    />
                  </>
                )}

                {(config.provider === 'ollama' ||
                  config.provider === 'custom' ||
                  config.provider === 'openrouter' ||
                  config.provider === 'deepseek' ||
                  config.provider === 'groq') && (
                  <>
                    <label className="slider-label">
                      <span>URL Base API</span>
                    </label>
                    <input
                      type="text"
                      className="text-input mono-input"
                      value={config.baseUrl}
                      onChange={(e) =>
                        setConfig((prev) => ({ ...prev, baseUrl: e.target.value }))
                      }
                    />
                  </>
                )}

                {activeProviderMeta.needsKey && (
                  <>
                    <label className="slider-label">
                      <span>API Key (guardada solo en tu PC)</span>
                    </label>
                    <input
                      type="password"
                      className="text-input mono-input"
                      value={config.apiKey}
                      placeholder="Pega tu clave API aquí..."
                      onChange={(e) =>
                        setConfig((prev) => ({ ...prev, apiKey: e.target.value }))
                      }
                    />
                  </>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Mode Switcher: 3D->2D Adapter | Text Assistant | Stylized Body Features */}
      <div className="segmented-sm">
        <button
          className={subTab === 'adapt' ? 'active' : ''}
          onClick={() => setSubTab('adapt')}
        >
          <Scan size={11} /> 3D → 2D
        </button>
        <button
          className={subTab === 'chat' ? 'active' : ''}
          onClick={() => setSubTab('chat')}
        >
          <Bot size={11} /> Asistente
        </button>
        <button
          className={subTab === 'anatomy' ? 'active' : ''}
          onClick={() => setSubTab('anatomy')}
        >
          <UserCheck size={11} /> Cuerpo
        </button>
      </div>

      {aiError && <div className="ai-error-box">{aiError}</div>}

      {/* ================= TAB 1: DUAL-VIEW 3D ANTHROPOMORPHIC -> ROBLOX 2D ADAPTER ================= */}
      {subTab === 'adapt' && (
        <div className="section-block">
          <div className="section-title">
            <span>Modelo 3D → Ropa Roblox 585×559</span>
          </div>
          <p className="action-card-sub">
            Sube la vista frontal y trasera de tu modelo 3D (Pose T, Pose A o normal) para pasarlo a Camisa y Pantalón con color corporal y detalles.
          </p>

          {/* Dual Upload Buttons (Front + Back) */}
          <div className="pill-grid-2">
            <button
              className={`btn ${frontImg ? 'btn-amber' : 'btn-primary'}`}
              style={{ padding: '6px 7px', fontSize: 11 }}
              onClick={() => frontInputRef.current?.click()}
            >
              <ImagePlus size={13} />
              <span>{frontImg ? 'Frente ✓' : 'Subir Frente'}</span>
            </button>
            <button
              className={`btn ${backImg ? 'btn-amber' : 'btn-ghost'}`}
              style={{ padding: '6px 7px', fontSize: 11 }}
              onClick={() => backInputRef.current?.click()}
            >
              <ImagePlus size={13} />
              <span>{backImg ? 'Espalda ✓' : 'Subir Espalda'}</span>
            </button>
          </div>

          {frontImg && (
            <>
              {/* Toggle Preview between Front and Back */}
              {backImg && (
                <div className="segmented-sm">
                  <button
                    className={previewSide === 'front' ? 'active' : ''}
                    onClick={() => setPreviewSide('front')}
                  >
                    Ver Frente ({frontName.slice(0, 10)})
                  </button>
                  <button
                    className={previewSide === 'back' ? 'active' : ''}
                    onClick={() => setPreviewSide('back')}
                  >
                    Ver Espalda ({backName.slice(0, 10)})
                  </button>
                </div>
              )}

              {/* Annotated Preview Canvas (also supports Click-to-Pick Body Color!) */}
              <div
                className={`ai-ref-preview-box ${pickingBodyColor ? 'picking-active' : ''}`}
              >
                <canvas
                  ref={previewCanvasRef}
                  width={236}
                  height={208}
                  className="ai-ref-canvas"
                  onClick={handlePreviewClickEyedropper}
                  title={
                    pickingBodyColor
                      ? 'Haz clic sobre la piel/cuerpo del personaje para capturar su color'
                      : 'Vista de zonas anatómicas (Cian: Torso · Ámbar: Der · Verde: Izq)'
                  }
                />
              </div>

              {/* Pose Selector (T-Pose rotates horizontal arms ±90°!) */}
              <div className="segmented-sm">
                {(
                  [
                    ['t-pose', 'Pose T'],
                    ['a-pose', 'Pose A'],
                    ['vertical-arms', 'Normal'],
                    ['flat-garment', 'Plana'],
                  ] as Array<[CharacterPoseMode, string]>
                ).map(([id, label]) => (
                  <button
                    key={id}
                    className={poseMode === id ? 'active' : ''}
                    onClick={() => setPoseMode(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Body Color Sampler Row */}
              <div className="body-color-bar">
                <label
                  className="color-slot-preview"
                  style={{ backgroundColor: anatomyOpts.bodyColor, cursor: 'pointer' }}
                  title="Color corporal detectado"
                >
                  <input
                    type="color"
                    style={{ opacity: 0, width: '100%', height: '100%' }}
                    value={anatomyOpts.bodyColor}
                    onChange={(e) => {
                      const hex = e.target.value;
                      setAnatomyOpts((prev) => ({ ...prev, bodyColor: hex }));
                      if (syncSkinToAvatar) onSyncSkinColor(hex);
                    }}
                  />
                </label>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="action-card-title">Color del Cuerpo</div>
                  <div className="mono-mini">{anatomyOpts.bodyColor.toUpperCase()}</div>
                </div>
                <button
                  className={`icon-btn-sm ${pickingBodyColor ? 'active' : ''}`}
                  title="Hacer clic en la imagen para tomar el color de piel/cuerpo"
                  onClick={() => {
                    setPickingBodyColor((v) => !v);
                    onNotify('Haz clic sobre el cuerpo del modelo en la vista previa');
                  }}
                >
                  <Pipette size={13} />
                </button>
              </div>

              {/* Fine Zone Sliders */}
              <div className="slider-row">
                <div className="slider-label">
                  <span>Posición Vertical</span>
                  <strong>{Math.round(regions.torso.y * 100)}%</strong>
                </div>
                <input
                  type="range"
                  min={0.05}
                  max={0.75}
                  step={0.01}
                  value={regions.torso.y}
                  onChange={(e) => shiftTorso({ y: Number(e.target.value) })}
                />
              </div>

              <div className="slider-row">
                <div className="slider-label">
                  <span>Altura Zona</span>
                  <strong>{Math.round(regions.torso.h * 100)}%</strong>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={0.85}
                  step={0.01}
                  value={regions.torso.h}
                  onChange={(e) => shiftTorso({ h: Number(e.target.value) })}
                />
              </div>

              <div className="slider-row">
                <div className="slider-label">
                  <span>Ancho Torso</span>
                  <strong>{Math.round(regions.torso.w * 100)}%</strong>
                </div>
                <input
                  type="range"
                  min={0.14}
                  max={0.72}
                  step={0.01}
                  value={regions.torso.w}
                  onChange={(e) => {
                    const w = Number(e.target.value);
                    shiftTorso({ w, x: Math.max(0.05, 0.5 - w / 2) });
                  }}
                />
              </div>

              {garment === 'shirt' && poseMode === 't-pose' && (
                <div className="slider-row">
                  <div className="slider-label">
                    <span>Grosor Brazos (Pose T)</span>
                    <strong>{Math.round(regions.rightLimb.h * 100)}%</strong>
                  </div>
                  <input
                    type="range"
                    min={0.04}
                    max={0.22}
                    step={0.01}
                    value={regions.rightLimb.h}
                    onChange={(e) => {
                      const h = Number(e.target.value);
                      setRegions((prev) => ({
                        ...prev,
                        rightLimb: { ...prev.rightLimb, h },
                        leftLimb: { ...prev.leftLimb, h },
                      }));
                    }}
                  />
                </div>
              )}

              {/* Adaptation Toggles */}
              <label className="ai-check-row">
                <input
                  type="checkbox"
                  checked={syncSkinToAvatar}
                  onChange={(e) => setSyncSkinToAvatar(e.target.checked)}
                />
                <span>Sincronizar color del cuerpo al Avatar 3D</span>
              </label>
              <label className="ai-check-row">
                <input
                  type="checkbox"
                  checked={anatomyOpts.enabled}
                  onChange={(e) =>
                    setAnatomyOpts((prev) => ({ ...prev, enabled: e.target.checked }))
                  }
                />
                <span>Incluir rasgos corporales (pecho, abdomen, ombligo)</span>
              </label>
              <label className="ai-check-row">
                <input
                  type="checkbox"
                  checked={removeBg}
                  onChange={(e) => setRemoveBg(e.target.checked)}
                />
                <span>Quitar fondo gris/sólido automáticamente</span>
              </label>
              <label className="ai-check-row">
                <input
                  type="checkbox"
                  checked={autoWrapSides}
                  onChange={(e) => setAutoWrapSides(e.target.checked)}
                />
                <span>Envolver costados sin cortes</span>
              </label>
              <label className="ai-check-row">
                <input
                  type="checkbox"
                  checked={addAutoShading}
                  onChange={(e) => setAddAutoShading(e.target.checked)}
                />
                <span>Añadir sombreado textil Roblox</span>
              </label>
              <label className="ai-check-row">
                <input
                  type="checkbox"
                  checked={mirrorLimbs}
                  onChange={(e) => setMirrorLimbs(e.target.checked)}
                />
                <span>Espejar brazo/pierna izquierda desde derecha</span>
              </label>
              {garment === 'shirt' && (
                <label className="ai-check-row">
                  <input
                    type="checkbox"
                    checked={cleanCollar}
                    onChange={(e) => setCleanCollar(e.target.checked)}
                  />
                  <span>Recortar cuello transparente</span>
                </label>
              )}

              {/* Primary Adaptation Actions */}
              <button
                className="btn btn-primary"
                onClick={handleAdaptFullOutfit}
                title="Proyecta Camisa (con brazos rotados en Pose T) + Pantalón + Rasgos Corporales + Color de piel al mismo tiempo"
              >
                <Layers size={14} />
                <span>Adaptar Set Completo (Camisa + Pantalón)</span>
              </button>

              <div className="pill-grid-2">
                <button
                  className="btn btn-amber"
                  onClick={handleAdaptCurrentGarment}
                >
                  <Wand2 size={13} />
                  <span>Solo {garment === 'shirt' ? 'Camisa' : 'Pantalón'}</span>
                </button>
                <button
                  className="btn btn-ghost"
                  disabled={calibratingVision}
                  onClick={handleVisionCalibrate}
                >
                  {calibratingVision ? (
                    <Loader2 size={13} className="spin" />
                  ) : (
                    <Scan size={13} />
                  )}
                  <span>Calibrar IA</span>
                </button>
              </div>

              {/* Direct Image Generation via Gemini / OpenAI */}
              {activeProviderMeta.supportsImageGen && (
                <div className="ai-img-gen-box">
                  <span className="section-title">
                    <span>Redibujo Directo ({activeProviderMeta.shortLabel})</span>
                    <Sparkles size={11} className="accent-icon" />
                  </span>
                  <input
                    type="text"
                    className="text-input"
                    placeholder="Detalles extra (ej: conservar moño, placa y guantes)..."
                    value={extraImgPrompt}
                    onChange={(e) => setExtraImgPrompt(e.target.value)}
                  />
                  <button
                    className="btn btn-amber"
                    disabled={generatingImgAI}
                    onClick={handleGenerateImageDirectlyWithAI}
                  >
                    {generatingImgAI ? (
                      <Loader2 size={13} className="spin" />
                    ) : (
                      <Sparkles size={13} />
                    )}
                    <span>
                      {generatingImgAI
                        ? 'Generando textura con IA...'
                        : `Generar Textura con ${activeProviderMeta.shortLabel}`}
                    </span>
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* ================= TAB 2: TEXT AI ASSISTANT ================= */}
      {subTab === 'chat' && (
        <div className="section-block">
          <div className="section-title">
            <span>Asistente de Diseño ({activeProviderMeta.shortLabel})</span>
          </div>

          <textarea
            className="ai-prompt-box"
            rows={3}
            placeholder={
              garment === 'shirt'
                ? 'Ej: "Crea un chaleco negro elegante con moño y guantes largos" o "Ponle detalles streetwear y desgaste"...'
                : 'Ej: "Medias altas negras con borde gris y sombreado" o "Jeans rotos con zapatillas"...'
            }
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                handleRunPrompt();
              }
            }}
          />

          {config.provider !== 'local' && activeProviderMeta.supportsVision && (
            <label className="ai-check-row">
              <input
                type="checkbox"
                checked={sendCanvasVision}
                onChange={(e) => setSendCanvasVision(e.target.checked)}
              />
              <span>Enviar diseño actual {frontImg ? '+ modelo 3D' : ''} a la IA</span>
            </label>
          )}

          <button
            className="btn btn-primary"
            disabled={loadingAI || !prompt.trim()}
            onClick={() => handleRunPrompt()}
          >
            {loadingAI ? <Loader2 size={14} className="spin" /> : <Send size={13} />}
            <span>{loadingAI ? 'Consultando IA...' : 'Generar Plan con IA'}</span>
          </button>

          {lastResult && (
            <div className="ai-result-card">
              <div className="ai-result-header">
                <Sparkles size={13} className="accent-icon" />
                <span>{lastResult.providerUsed}</span>
              </div>
              <p className="issue-detail">{lastResult.explanation}</p>
              <div className="ai-plan-chips">
                {lastResult.plan.primaryColor && (
                  <span className="ai-chip">
                    <span
                      className="mini-dot"
                      style={{ backgroundColor: lastResult.plan.primaryColor }}
                    />
                    {lastResult.plan.primaryColor}
                  </span>
                )}
                {lastResult.plan.fabric && (
                  <span className="ai-chip">Tela: {lastResult.plan.fabric}</span>
                )}
                {lastResult.plan.shading && (
                  <span className="ai-chip">Sombra: {lastResult.plan.shading}</span>
                )}
                {lastResult.plan.stamps?.map((s) => (
                  <span key={s} className="ai-chip">
                    +{s.replace('_', ' ')}
                  </span>
                ))}
              </div>
              <button
                className="btn btn-amber"
                onClick={() => onApplyAIPlan(lastResult.plan)}
              >
                <Check size={14} />
                <span>Aplicar Cambios al Lienzo</span>
              </button>
            </div>
          )}

          <div className="section-title" style={{ marginTop: 4 }}>
            <span>Ideas Rápidas (1 Clic)</span>
          </div>
          <div className="ai-quick-list">
            {quickPrompts.map((qp) => (
              <button
                key={qp}
                className="action-card"
                onClick={() => {
                  setPrompt(qp);
                  handleRunPrompt(qp);
                }}
              >
                <span className="action-card-sub" style={{ color: '#cbd5e1' }}>
                  {qp}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ================= TAB 3: STYLIZED BODY FEATURES & SKIN COLOR HARMONIZER ================= */}
      {subTab === 'anatomy' && (
        <div className="section-block">
          <div className="section-title">
            <span>Rasgos Corporales Estilizados</span>
            <Settings2 size={12} />
          </div>
          <p className="action-card-sub">
            Genera una capa de sombreado corporal estilizado (contorno de pecho, abdomen, cintura, ombligo y clavículas) armonizada con el color exacto del cuerpo de tu personaje.
          </p>

          <div className="body-color-bar">
            <label
              className="color-slot-preview"
              style={{ backgroundColor: anatomyOpts.bodyColor, cursor: 'pointer' }}
            >
              <input
                type="color"
                style={{ opacity: 0, width: '100%', height: '100%' }}
                value={anatomyOpts.bodyColor}
                onChange={(e) => {
                  const hex = e.target.value;
                  setAnatomyOpts((prev) => ({ ...prev, bodyColor: hex }));
                  onSyncSkinColor(hex);
                }}
              />
            </label>
            <div style={{ flex: 1 }}>
              <div className="action-card-title">Tono del Cuerpo</div>
              <div className="mono-mini">{anatomyOpts.bodyColor.toUpperCase()}</div>
            </div>
            <button
              className="btn btn-ghost"
              style={{ padding: '4px 7px', fontSize: 10.5 }}
              onClick={() => {
                setAnatomyOpts((prev) => ({ ...prev, bodyColor: skinColor }));
                onNotify('Tono sincronizado con el Avatar 3D');
              }}
            >
              Usar Piel 3D
            </button>
          </div>

          <label className="ai-check-row">
            <input
              type="checkbox"
              checked={anatomyOpts.respectBodyTransparency}
              onChange={(e) =>
                setAnatomyOpts((prev) => ({
                  ...prev,
                  respectBodyTransparency: e.target.checked,
                }))
              }
            />
            <span>Respetar color del cuerpo (solo sombras sobre piel transparente)</span>
          </label>

          <label className="ai-check-row">
            <input
              type="checkbox"
              checked={anatomyOpts.chestContour}
              onChange={(e) =>
                setAnatomyOpts((prev) => ({ ...prev, chestContour: e.target.checked }))
              }
            />
            <span>Detalle y contorno de pecho / torso</span>
          </label>

          <label className="ai-check-row">
            <input
              type="checkbox"
              checked={anatomyOpts.abdomenDetail}
              onChange={(e) =>
                setAnatomyOpts((prev) => ({ ...prev, abdomenDetail: e.target.checked }))
              }
            />
            <span>Detalle de abdomen y cintura marcada</span>
          </label>

          <label className="ai-check-row">
            <input
              type="checkbox"
              checked={anatomyOpts.navelDetail}
              onChange={(e) =>
                setAnatomyOpts((prev) => ({ ...prev, navelDetail: e.target.checked }))
              }
            />
            <span>Detalle de ombligo</span>
          </label>

          <label className="ai-check-row">
            <input
              type="checkbox"
              checked={anatomyOpts.collarbones}
              onChange={(e) =>
                setAnatomyOpts((prev) => ({ ...prev, collarbones: e.target.checked }))
              }
            />
            <span>Clavículas y cuello</span>
          </label>

          <label className="ai-check-row">
            <input
              type="checkbox"
              checked={anatomyOpts.backContour}
              onChange={(e) =>
                setAnatomyOpts((prev) => ({ ...prev, backContour: e.target.checked }))
              }
            />
            <span>Contorno de espalda y omóplatos</span>
          </label>

          <div className="slider-row">
            <div className="slider-label">
              <span>Intensidad de Sombras</span>
              <strong>{Math.round(anatomyOpts.intensity * 100)}%</strong>
            </div>
            <input
              type="range"
              min={0.2}
              max={1}
              step={0.05}
              value={anatomyOpts.intensity}
              onChange={(e) =>
                setAnatomyOpts((prev) => ({
                  ...prev,
                  intensity: Number(e.target.value),
                }))
              }
            />
          </div>

          <button
            className="btn btn-primary"
            onClick={() => onApplyAnatomyLayer(anatomyOpts)}
          >
            <UserCheck size={14} />
            <span>Añadir Capa de Rasgos Corporales</span>
          </button>
        </div>
      )}
    </div>
  );
};
