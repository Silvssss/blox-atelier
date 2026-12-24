import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Check,
  ImagePlus,
  Loader2,
  Scan,
  Send,
  Settings2,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { GarmentType } from '../types';
import {
  adaptImageToRobloxUV,
  AIClothingPlan,
  AIProviderConfig,
  AIProviderId,
  AIResponseResult,
  AnatomicalRegions,
  askClothingAI,
  autoDetectCharacterRegions,
  DEFAULT_AI_CONFIG,
  getPresetAnatomyRegions,
  ReferencePresetMode,
} from '../engine/aiClothingEngine';

interface AIAssistantPanelProps {
  garment: GarmentType;
  primaryColor: string;
  secondaryColor: string;
  activeCompositeCanvas: HTMLCanvasElement;
  onApplyAIPlan: (plan: AIClothingPlan) => void;
  onApplyAdaptedCanvas: (
    canvas: HTMLCanvasElement,
    label: string,
    addShading: boolean,
    dominantColor: string,
    accentColor: string
  ) => void;
  onNotify: (msg: string) => void;
}

type AISubTab = 'chat' | 'adapt' | 'config';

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
  activeCompositeCanvas,
  onApplyAIPlan,
  onApplyAdaptedCanvas,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<AISubTab>('chat');

  // Persisted AI Provider Settings (stored only locally on user's PC!)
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

  // --- CHAT ASSISTANT STATE ---
  const [prompt, setPrompt] = useState('');
  const [sendCanvasVision, setSendCanvasVision] = useState(true);
  const [loadingAI, setLoadingAI] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<AIResponseResult | null>(null);

  // --- ANTHROPOMORPHIC 3D / IMAGE ADAPTER STATE ---
  const refInputRef = useRef<HTMLInputElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const [refImg, setRefImg] = useState<HTMLImageElement | null>(null);
  const [refFileName, setRefFileName] = useState('');
  const [refDataUrl, setRefDataUrl] = useState<string | null>(null);
  const [refMode, setRefMode] = useState<ReferencePresetMode>('full-3d');
  const [regions, setRegions] = useState<AnatomicalRegions>(() =>
    getPresetAnatomyRegions('full-3d', garment)
  );
  const [removeBg, setRemoveBg] = useState(true);
  const [bgTolerance, setBgTolerance] = useState(34);
  const [autoWrapSides, setAutoWrapSides] = useState(true);
  const [mirrorLimbs, setMirrorLimbs] = useState(false);
  const [addAutoShading, setAddAutoShading] = useState(true);
  const [cleanCollar, setCleanCollar] = useState(true);
  const [calibratingVision, setCalibratingVision] = useState(false);

  // Re-initialize default anatomical regions when switching Shirt <-> Pants or preset mode
  useEffect(() => {
    if (refImg) {
      setRegions(autoDetectCharacterRegions(refImg, refMode, garment, bgTolerance));
    } else {
      setRegions(getPresetAnatomyRegions(refMode, garment));
    }
  }, [garment, refMode]);

  // Render live annotated anatomical guide preview over the uploaded 3D character image
  useEffect(() => {
    const c = previewCanvasRef.current;
    if (!c || !refImg) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;

    const cw = c.width;
    const ch = c.height;
    ctx.clearRect(0, 0, cw, ch);

    // Fit image inside preview canvas maintaining aspect ratio
    const scale = Math.min(cw / refImg.width, ch / refImg.height);
    const dw = refImg.width * scale;
    const dh = refImg.height * scale;
    const ox = (cw - dw) / 2;
    const oy = (ch - dh) / 2;

    ctx.drawImage(refImg, ox, oy, dw, dh);

    const drawZone = (
      rect: { x: number; y: number; w: number; h: number },
      color: string,
      label: string
    ) => {
      const rx = ox + rect.x * dw;
      const ry = oy + rect.y * dh;
      const rw = rect.w * dw;
      const rh = rect.h * dh;
      ctx.fillStyle = color + '28';
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.strokeRect(rx, ry, rw, rh);

      ctx.fillStyle = '#0f1114cc';
      ctx.fillRect(rx, ry, Math.min(rw, 52), 14);
      ctx.fillStyle = color;
      ctx.font = '700 9px "JetBrains Mono", monospace';
      ctx.fillText(label, rx + 3, ry + 10);
    };

    drawZone(regions.torso, '#38bdf8', garment === 'shirt' ? 'TORSO' : 'CADERA');
    drawZone(
      regions.rightLimb,
      '#fbbf24',
      garment === 'shirt' ? 'B.DER' : 'P.DER'
    );
    drawZone(
      regions.leftLimb,
      '#34d399',
      garment === 'shirt' ? 'B.IZQ' : 'P.IZQ'
    );
  }, [refImg, regions, garment]);

  const handleRunPrompt = async (customPrompt?: string) => {
    const text = (customPrompt ?? prompt).trim();
    if (!text) return;
    setLoadingAI(true);
    setAiError(null);
    try {
      const visionImg =
        sendCanvasVision && config.provider !== 'local'
          ? activeCompositeCanvas.toDataURL('image/png')
          : null;
      const res = await askClothingAI(
        config,
        text,
        garment,
        primaryColor,
        secondaryColor,
        visionImg
      );
      setLastResult(res);
    } catch (err: any) {
      setAiError(err?.message || 'Error al consultar la IA');
    } finally {
      setLoadingAI(false);
    }
  };

  const handleUploadReferenceImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const img = new Image();
      img.onload = () => {
        setRefImg(img);
        setRefDataUrl(dataUrl);
        setRefFileName(file.name);
        setRegions(autoDetectCharacterRegions(img, refMode, garment, bgTolerance));
        onNotify(`Referencia "${file.name}" cargada y zonas detectadas`);
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleVisionCalibrate = async () => {
    if (!refDataUrl) return;
    if (config.provider === 'local') {
      if (refImg) {
        setRegions(autoDetectCharacterRegions(refImg, refMode, garment, bgTolerance));
        onNotify('Zonas anatómicas auto-calibradas localmente');
      }
      return;
    }
    setCalibratingVision(true);
    setAiError(null);
    try {
      const res = await askClothingAI(
        config,
        `Analiza esta imagen de modelo 3D/personaje antropomórfico y devuelve en anatomyCalibration las cajas normalizadas (0..1) exactas del torso y ${
          garment === 'shirt' ? 'brazos' : 'piernas'
        }, además de los colores dominantes y detalles recomendados para adaptarla a ropa de Roblox.`,
        garment,
        primaryColor,
        secondaryColor,
        refDataUrl
      );
      if (res.plan.anatomyCalibration) {
        setRegions((prev) => ({
          torso: res.plan.anatomyCalibration?.torso ?? prev.torso,
          rightLimb: res.plan.anatomyCalibration?.rightLimb ?? prev.rightLimb,
          leftLimb: res.plan.anatomyCalibration?.leftLimb ?? prev.leftLimb,
        }));
      }
      setLastResult(res);
      onNotify(`IA (${res.providerUsed}) calibró las zonas del modelo 3D`);
    } catch (err: any) {
      setAiError(err?.message || 'No se pudo calibrar con IA externa');
    } finally {
      setCalibratingVision(false);
    }
  };

  const handleExecuteAdaptation = () => {
    if (!refImg) return;
    const adapted = adaptImageToRobloxUV(refImg, garment, regions, {
      removeBg,
      bgTolerance,
      autoWrapSides,
      mirrorLimbsFromBest: mirrorLimbs,
      cleanCollar,
    });
    onApplyAdaptedCanvas(
      adapted.canvas,
      `Adaptado 3D · ${refFileName.replace(/\.[^.]+$/, '') || 'Referencia'}`,
      addAutoShading,
      adapted.dominantColor,
      adapted.accentColor
    );
  };

  const shiftTorso = (patch: Partial<AnatomicalRegions['torso']>) => {
    setRegions((prev) => {
      const nextTorso = { ...prev.torso, ...patch };
      // Keep right/left limbs aligned nicely beside torso automatically
      const limbW = prev.rightLimb.w;
      return {
        torso: nextTorso,
        rightLimb: {
          ...prev.rightLimb,
          x: Math.max(0, nextTorso.x - limbW),
          y: nextTorso.y,
          h: nextTorso.h,
        },
        leftLimb: {
          ...prev.leftLimb,
          x: Math.min(1 - limbW, nextTorso.x + nextTorso.w),
          y: nextTorso.y,
          h: nextTorso.h,
        },
      };
    });
  };

  const setLimbWidth = (w: number) => {
    setRegions((prev) => ({
      ...prev,
      rightLimb: { ...prev.rightLimb, w, x: Math.max(0, prev.torso.x - w) },
      leftLimb: {
        ...prev.leftLimb,
        w,
        x: Math.min(1 - w, prev.torso.x + prev.torso.w),
      },
    }));
  };

  const quickPrompts =
    garment === 'shirt' ? QUICK_PROMPTS_SHIRT : QUICK_PROMPTS_PANTS;

  return (
    <div className="ai-panel-wrap">
      <input
        ref={refInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        style={{ display: 'none' }}
        onChange={handleUploadReferenceImage}
      />

      {/* AI Sub-Tabs */}
      <div className="segmented-sm" style={{ marginBottom: 4 }}>
        <button
          className={subTab === 'chat' ? 'active' : ''}
          onClick={() => setSubTab('chat')}
        >
          <Bot size={11} /> Asistente
        </button>
        <button
          className={subTab === 'adapt' ? 'active' : ''}
          onClick={() => setSubTab('adapt')}
        >
          <Scan size={11} /> Adaptar 3D
        </button>
        <button
          className={subTab === 'config' ? 'active' : ''}
          onClick={() => setSubTab('config')}
        >
          <Settings2 size={11} /> Config IA
        </button>
      </div>

      {/* ================= SUB-TAB 1: AI DESIGN ASSISTANT ================= */}
      {subTab === 'chat' && (
        <div className="section-block">
          <div className="section-title">
            <span>Asistente Creativo IA</span>
            <span className="tag-pill">
              {config.provider === 'local' ? 'LOCAL' : config.provider.toUpperCase()}
            </span>
          </div>

          <textarea
            className="ai-prompt-box"
            rows={3}
            placeholder={
              garment === 'shirt'
                ? 'Ej: "Crea un hoodie negro cyberpunk con neón verde, cremallera y rayo" o "Ponle detalles vintage y bolsillo"...'
                : 'Ej: "Jeans azul rotos con cinturón dorado y zapatillas rojas"...'
            }
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                handleRunPrompt();
              }
            }}
          />

          {config.provider !== 'local' && (
            <label className="ai-check-row">
              <input
                type="checkbox"
                checked={sendCanvasVision}
                onChange={(e) => setSendCanvasVision(e.target.checked)}
              />
              <span>Enviar imagen de mi diseño actual a la IA</span>
            </label>
          )}

          <button
            className="btn btn-primary"
            disabled={loadingAI || !prompt.trim()}
            onClick={() => handleRunPrompt()}
          >
            {loadingAI ? <Loader2 size={14} className="spin" /> : <Send size={13} />}
            <span>{loadingAI ? 'Pensando...' : 'Generar Plan con IA'}</span>
          </button>

          {aiError && <div className="ai-error-box">{aiError}</div>}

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
                {lastResult.plan.stickerIds?.map((s) => (
                  <span key={s} className="ai-chip">
                    Sticker: {s}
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

          <div className="section-title" style={{ marginTop: 6 }}>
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

      {/* ================= SUB-TAB 2: ANTHROPOMORPHIC 3D -> ROBLOX ADAPTER ================= */}
      {subTab === 'adapt' && (
        <div className="section-block">
          <div className="section-title">
            <span>Adaptar Modelo 3D / Imagen → Roblox</span>
          </div>
          <p className="action-card-sub">
            Sube un render de personaje 3D antropomórfico, armadura, cosplay o prenda real y lo proyectaremos a las 18 caras UV `585×559`.
          </p>

          <button
            className="btn btn-primary"
            onClick={() => refInputRef.current?.click()}
          >
            <ImagePlus size={14} />
            <span>{refImg ? 'Cambiar Imagen de Referencia' : 'Subir Imagen / Modelo 3D'}</span>
          </button>

          {refImg && (
            <>
              <div className="ai-ref-preview-box">
                <canvas
                  ref={previewCanvasRef}
                  width={236}
                  height={210}
                  className="ai-ref-canvas"
                />
              </div>

              <div className="segmented-sm">
                <button
                  className={refMode === 'full-3d' ? 'active' : ''}
                  onClick={() => setRefMode('full-3d')}
                >
                  3D Completo
                </button>
                <button
                  className={refMode === 'upper-body' ? 'active' : ''}
                  onClick={() => setRefMode('upper-body')}
                >
                  Busto
                </button>
                <button
                  className={refMode === 'flat-garment' ? 'active' : ''}
                  onClick={() => setRefMode('flat-garment')}
                >
                  Prenda Plana
                </button>
              </div>

              {/* Fine anatomical calibration sliders */}
              <div className="slider-row">
                <div className="slider-label">
                  <span>Posición Vertical ({garment === 'shirt' ? 'Torso' : 'Cadera'})</span>
                  <strong>{Math.round(regions.torso.y * 100)}%</strong>
                </div>
                <input
                  type="range"
                  min={0.02}
                  max={0.75}
                  step={0.01}
                  value={regions.torso.y}
                  onChange={(e) => shiftTorso({ y: Number(e.target.value) })}
                />
              </div>

              <div className="slider-row">
                <div className="slider-label">
                  <span>Altura de Zona</span>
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
                  max={0.75}
                  step={0.01}
                  value={regions.torso.w}
                  onChange={(e) => {
                    const w = Number(e.target.value);
                    shiftTorso({ w, x: Math.max(0.05, 0.5 - w / 2) });
                  }}
                />
              </div>

              <div className="slider-row">
                <div className="slider-label">
                  <span>Ancho {garment === 'shirt' ? 'Mangas' : 'Piernas'}</span>
                  <strong>{Math.round(regions.rightLimb.w * 100)}%</strong>
                </div>
                <input
                  type="range"
                  min={0.08}
                  max={0.38}
                  step={0.01}
                  value={regions.rightLimb.w}
                  onChange={(e) => setLimbWidth(Number(e.target.value))}
                />
              </div>

              <label className="ai-check-row">
                <input
                  type="checkbox"
                  checked={removeBg}
                  onChange={(e) => setRemoveBg(e.target.checked)}
                />
                <span>Quitar fondo sólido automáticamente</span>
              </label>
              {removeBg && (
                <div className="slider-row">
                  <div className="slider-label">
                    <span>Tolerancia de fondo</span>
                    <strong>{bgTolerance}</strong>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={80}
                    value={bgTolerance}
                    onChange={(e) => setBgTolerance(Number(e.target.value))}
                  />
                </div>
              )}

              <label className="ai-check-row">
                <input
                  type="checkbox"
                  checked={autoWrapSides}
                  onChange={(e) => setAutoWrapSides(e.target.checked)}
                />
                <span>Envolver espalda y costados sin cortes</span>
              </label>
              <label className="ai-check-row">
                <input
                  type="checkbox"
                  checked={mirrorLimbs}
                  onChange={(e) => setMirrorLimbs(e.target.checked)}
                />
                <span>Espejar manga/pierna izquierda desde la derecha</span>
              </label>
              <label className="ai-check-row">
                <input
                  type="checkbox"
                  checked={addAutoShading}
                  onChange={(e) => setAddAutoShading(e.target.checked)}
                />
                <span>Añadir sombreado Roblox automático</span>
              </label>
              {garment === 'shirt' && (
                <label className="ai-check-row">
                  <input
                    type="checkbox"
                    checked={cleanCollar}
                    onChange={(e) => setCleanCollar(e.target.checked)}
                  />
                  <span>Recortar cuello limpio para piel del avatar</span>
                </label>
              )}

              <div className="pill-grid-2">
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
                  <span>Auto-Calibrar</span>
                </button>
                <button
                  className="btn btn-amber"
                  onClick={handleExecuteAdaptation}
                >
                  <Wand2 size={13} />
                  <span>Adaptar a Roblox</span>
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* ================= SUB-TAB 3: BRING YOUR OWN AI CONFIG ================= */}
      {subTab === 'config' && (
        <div className="section-block">
          <div className="section-title">
            <span>Conectar tu IA Preferida</span>
          </div>
          <p className="action-card-sub">
            Usa la IA local gratuita sin claves, o conecta tu propia API (Gemini, OpenAI, Ollama local o OpenRouter/Groq). Tus claves se guardan solo en tu PC.
          </p>

          <label className="slider-label">
            <span>Proveedor de IA</span>
          </label>
          <select
            className="select-input"
            value={config.provider}
            onChange={(e) => {
              const p = e.target.value as AIProviderId;
              const defaultModel =
                p === 'gemini'
                  ? 'gemini-2.5-flash'
                  : p === 'openai'
                  ? 'gpt-4o-mini'
                  : p === 'ollama'
                  ? 'llama3.2'
                  : config.model;
              const defaultBase =
                p === 'ollama'
                  ? 'http://localhost:11434/v1'
                  : p === 'custom'
                  ? 'https://openrouter.ai/api/v1'
                  : config.baseUrl;
              setConfig((prev) => ({
                ...prev,
                provider: p,
                model: defaultModel,
                baseUrl: defaultBase,
              }));
            }}
          >
            <option value="local">IA Local Integrada (Gratis · Offline)</option>
            <option value="gemini">Google Gemini (Texto + Visión 3D)</option>
            <option value="openai">OpenAI GPT-4o / 4o-mini (Texto + Visión)</option>
            <option value="ollama">Ollama Local (Gratis en tu PC)</option>
            <option value="custom">API Compatible OpenAI (DeepSeek / Groq / OpenRouter)</option>
          </select>

          {config.provider !== 'local' && (
            <>
              <label className="slider-label">
                <span>Modelo</span>
              </label>
              <input
                type="text"
                className="text-input mono-input"
                value={config.model}
                placeholder="gemini-2.5-flash / gpt-4o-mini / llama3.2"
                onChange={(e) =>
                  setConfig((prev) => ({ ...prev, model: e.target.value }))
                }
              />

              {(config.provider === 'ollama' || config.provider === 'custom') && (
                <>
                  <label className="slider-label">
                    <span>URL Base (API)</span>
                  </label>
                  <input
                    type="text"
                    className="text-input mono-input"
                    value={config.baseUrl}
                    placeholder="http://localhost:11434/v1"
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, baseUrl: e.target.value }))
                    }
                  />
                </>
              )}

              {config.provider !== 'ollama' && (
                <>
                  <label className="slider-label">
                    <span>API Key (guardada localmente en tu PC)</span>
                  </label>
                  <input
                    type="password"
                    className="text-input mono-input"
                    value={config.apiKey}
                    placeholder="Pega tu clave aquí..."
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, apiKey: e.target.value }))
                    }
                  />
                </>
              )}
            </>
          )}

          <div className="issue-card ok" style={{ marginTop: 4 }}>
            <div className="issue-title">
              Estado:{' '}
              {config.provider === 'local'
                ? 'IA Local lista (100% Offline)'
                : config.provider === 'ollama'
                ? `Ollama en ${config.baseUrl}`
                : config.apiKey
                ? `${config.provider.toUpperCase()} configurada`
                : 'Falta API Key'}
            </div>
            <p className="issue-detail">
              Puedes usar el Adaptador de Modelo 3D Antropomórfico en cualquier momento incluso en modo Local sin API Key.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
