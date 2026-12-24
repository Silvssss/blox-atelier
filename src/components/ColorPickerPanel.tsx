import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FlipHorizontal2,
  Pipette,
  Plus,
  Trash2,
  Wand2,
  Palette,
} from 'lucide-react';
import {
  CURATED_PALETTES,
  getColorHarmonies,
  hexToRgb,
  rgbToHex,
} from '../engine/colorUtils';

interface ColorPickerPanelProps {
  primaryColor: string;
  secondaryColor: string;
  recentColors: string[];
  savedSwatches: string[];
  onChangePrimary: (hex: string) => void;
  onChangeSecondary: (hex: string) => void;
  onSwapColors: () => void;
  onSaveSwatch: (hex: string) => void;
  onRemoveSwatch: (hex: string) => void;
  onSelectEyedropper: () => void;
  hslHue: number;
  hslSat: number;
  hslLight: number;
  onChangeHslHue: (v: number) => void;
  onChangeHslSat: (v: number) => void;
  onChangeHslLight: (v: number) => void;
  onApplyHslRecolor: () => void;
}

function rgbToHsv(r: number, g: number, b: number) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : (d / max) * 100;
  const v = max * 100;
  return { h, s, v };
}

function hsvToRgb(h: number, s: number, v: number) {
  const sn = Math.max(0, Math.min(100, s)) / 100;
  const vn = Math.max(0, Math.min(100, v)) / 100;
  const hn = ((h % 360) + 360) % 360;
  const c = vn * sn;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = vn - c;
  let r1 = 0,
    g1 = 0,
    b1 = 0;
  if (hn < 60) [r1, g1, b1] = [c, x, 0];
  else if (hn < 120) [r1, g1, b1] = [x, c, 0];
  else if (hn < 180) [r1, g1, b1] = [0, c, x];
  else if (hn < 240) [r1, g1, b1] = [0, x, c];
  else if (hn < 300) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];
  return {
    r: Math.round((r1 + m) * 255),
    g: Math.round((g1 + m) * 255),
    b: Math.round((b1 + m) * 255),
  };
}

export const ColorPickerPanel: React.FC<ColorPickerPanelProps> = ({
  primaryColor,
  secondaryColor,
  recentColors,
  savedSwatches,
  onChangePrimary,
  onChangeSecondary,
  onSwapColors,
  onSaveSwatch,
  onRemoveSwatch,
  onSelectEyedropper,
  hslHue,
  hslSat,
  hslLight,
  onChangeHslHue,
  onChangeHslSat,
  onChangeHslLight,
  onApplyHslRecolor,
}) => {
  const [activeSlot, setActiveSlot] = useState<'primary' | 'secondary'>('primary');
  const activeHex = activeSlot === 'primary' ? primaryColor : secondaryColor;
  const setActiveHex = activeSlot === 'primary' ? onChangePrimary : onChangeSecondary;

  const rgb = useMemo(() => hexToRgb(activeHex), [activeHex]);
  const [hsv, setHsv] = useState(() => rgbToHsv(rgb.r, rgb.g, rgb.b));
  const [hexInput, setHexInput] = useState(activeHex.toUpperCase());

  const svCanvasRef = useRef<HTMLCanvasElement>(null);
  const draggingSvRef = useRef(false);

  // Sync external color changes into HSV & HEX input
  useEffect(() => {
    const parsed = hexToRgb(activeHex);
    const nextHsv = rgbToHsv(parsed.r, parsed.g, parsed.b);
    setHsv((prev) => ({
      // Keep previous hue when saturation or value hits 0 (black/white/gray)
      h: nextHsv.s < 1 || nextHsv.v < 1 ? prev.h : nextHsv.h,
      s: nextHsv.s,
      v: nextHsv.v,
    }));
    setHexInput(activeHex.toUpperCase());
  }, [activeHex]);

  // Draw 2D Saturation/Value square whenever Hue changes
  useEffect(() => {
    const canvas = svCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;

    const pure = hsvToRgb(hsv.h, 100, 100);
    ctx.fillStyle = `rgb(${pure.r},${pure.g},${pure.b})`;
    ctx.fillRect(0, 0, w, h);

    // White -> Transparent horizontal gradient
    const whiteGrad = ctx.createLinearGradient(0, 0, w, 0);
    whiteGrad.addColorStop(0, '#ffffff');
    whiteGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = whiteGrad;
    ctx.fillRect(0, 0, w, h);

    // Transparent -> Black vertical gradient
    const blackGrad = ctx.createLinearGradient(0, 0, 0, h);
    blackGrad.addColorStop(0, 'rgba(0,0,0,0)');
    blackGrad.addColorStop(1, '#000000');
    ctx.fillStyle = blackGrad;
    ctx.fillRect(0, 0, w, h);
  }, [hsv.h]);

  const pickSvFromEvent = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = svCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const y = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
    const s = (x / rect.width) * 100;
    const v = (1 - y / rect.height) * 100;
    const next = { h: hsv.h, s, v };
    setHsv(next);
    const nextRgb = hsvToRgb(next.h, next.s, next.v);
    setActiveHex(rgbToHex(nextRgb.r, nextRgb.g, nextRgb.b));
  };

  const handleHueChange = (newHue: number) => {
    const next = { ...hsv, h: newHue };
    setHsv(next);
    const nextRgb = hsvToRgb(next.h, next.s, next.v);
    setActiveHex(rgbToHex(nextRgb.r, nextRgb.g, nextRgb.b));
  };

  const handleRgbSlider = (channel: 'r' | 'g' | 'b', val: number) => {
    const next = { ...rgb, [channel]: val };
    setActiveHex(rgbToHex(next.r, next.g, next.b));
  };

  const commitHexInput = (raw: string) => {
    const cleaned = raw.trim().replace(/^#/, '');
    if (/^[0-9a-fA-F]{6}$/.test(cleaned) || /^[0-9a-fA-F]{3}$/.test(cleaned)) {
      const normalized =
        cleaned.length === 3
          ? cleaned
              .split('')
              .map((c) => c + c)
              .join('')
          : cleaned;
      setActiveHex(`#${normalized.toLowerCase()}`);
    } else {
      setHexInput(activeHex.toUpperCase());
    }
  };

  const harmonies = useMemo(() => getColorHarmonies(activeHex), [activeHex]);

  return (
    <div className="color-studio-panel">
      {/* Primary / Secondary Interactive Switcher */}
      <div className="section-block">
        <div className="section-title">
          <span>Selector de Color</span>
          <div style={{ display: 'flex', gap: 4 }}>
            <button
              className="icon-btn-sm"
              title="Cuentagotas en lienzo (I)"
              onClick={onSelectEyedropper}
            >
              <Pipette size={12} />
            </button>
            <button
              className="icon-btn-sm"
              title="Intercambiar principal y secundario"
              onClick={onSwapColors}
            >
              <FlipHorizontal2 size={12} />
            </button>
          </div>
        </div>

        <div className="color-dual-slots">
          <button
            className={`color-slot-card ${activeSlot === 'primary' ? 'active' : ''}`}
            onClick={() => setActiveSlot('primary')}
          >
            <span
              className="color-slot-preview"
              style={{ backgroundColor: primaryColor }}
            />
            <div className="color-slot-meta">
              <span className="action-card-title">Principal</span>
              <span className="mono-mini">{primaryColor.toUpperCase()}</span>
            </div>
          </button>
          <button
            className={`color-slot-card ${activeSlot === 'secondary' ? 'active' : ''}`}
            onClick={() => setActiveSlot('secondary')}
          >
            <span
              className="color-slot-preview"
              style={{ backgroundColor: secondaryColor }}
            />
            <div className="color-slot-meta">
              <span className="action-card-title">Secundario</span>
              <span className="mono-mini">{secondaryColor.toUpperCase()}</span>
            </div>
          </button>
        </div>

        {/* 2D HSV Color Square */}
        <div className="sv-picker-wrap">
          <canvas
            ref={svCanvasRef}
            width={240}
            height={148}
            className="sv-canvas"
            onPointerDown={(e) => {
              draggingSvRef.current = true;
              e.currentTarget.setPointerCapture(e.pointerId);
              pickSvFromEvent(e);
            }}
            onPointerMove={(e) => {
              if (!draggingSvRef.current) return;
              pickSvFromEvent(e);
            }}
            onPointerUp={(e) => {
              draggingSvRef.current = false;
              try {
                e.currentTarget.releasePointerCapture(e.pointerId);
              } catch {
                // ignore
              }
            }}
          />
          <div
            className="sv-reticle"
            style={{
              left: `${hsv.s}%`,
              top: `${100 - hsv.v}%`,
              backgroundColor: activeHex,
            }}
          />
        </div>

        {/* Rainbow Hue Slider */}
        <div className="hue-slider-wrap">
          <input
            type="range"
            min={0}
            max={359}
            value={Math.round(hsv.h)}
            className="hue-rainbow-range"
            aria-label="Matiz (Hue)"
            onChange={(e) => handleHueChange(Number(e.target.value))}
          />
        </div>

        {/* HEX + Save Swatch Row */}
        <div className="hex-row">
          <span className="mini-label" style={{ minWidth: 32 }}>HEX</span>
          <input
            type="text"
            className="text-input mono-input"
            value={hexInput}
            onChange={(e) => setHexInput(e.target.value)}
            onBlur={() => commitHexInput(hexInput)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitHexInput(hexInput);
            }}
          />
          <button
            className="btn btn-ghost"
            style={{ padding: '5px 8px' }}
            title="Guardar en Mis Colores"
            onClick={() => onSaveSwatch(activeHex)}
          >
            <Plus size={13} />
          </button>
        </div>

        {/* Fine RGB Sliders */}
        <div className="rgb-sliders-grid">
          {(
            [
              ['r', 'R', rgb.r, '#ef4444'],
              ['g', 'G', rgb.g, '#10b981'],
              ['b', 'B', rgb.b, '#38bdf8'],
            ] as Array<['r' | 'g' | 'b', string, number, string]>
          ).map(([ch, label, val, accent]) => (
            <div key={ch} className="rgb-row">
              <span className="rgb-tag" style={{ color: accent }}>
                {label}
              </span>
              <input
                type="range"
                min={0}
                max={255}
                value={val}
                style={{ accentColor: accent }}
                onChange={(e) => handleRgbSlider(ch, Number(e.target.value))}
              />
              <span className="rgb-val">{val}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Recent & Saved Custom Swatches */}
      <div className="section-block">
        <div className="section-title">
          <span>Mis Colores Guardados</span>
          <span className="layer-meta">{savedSwatches.length}</span>
        </div>
        <div className="palette-row">
          {savedSwatches.map((hex) => (
            <div key={hex} className="saved-swatch-item">
              <button
                className={`swatch-btn ${
                  activeHex.toLowerCase() === hex.toLowerCase() ? 'active' : ''
                }`}
                style={{ backgroundColor: hex }}
                title={`${hex} (clic para usar)`}
                onClick={() => setActiveHex(hex)}
              />
              <button
                className="swatch-remove-dot"
                title="Quitar color"
                onClick={() => onRemoveSwatch(hex)}
              >
                <Trash2 size={8} />
              </button>
            </div>
          ))}
        </div>

        {recentColors.length > 0 && (
          <>
            <span className="action-card-sub" style={{ marginTop: 4 }}>
              Usados recientemente
            </span>
            <div className="palette-row">
              {recentColors.map((hex, i) => (
                <button
                  key={`${hex}-${i}`}
                  className={`swatch-btn ${
                    activeHex.toLowerCase() === hex.toLowerCase() ? 'active' : ''
                  }`}
                  style={{ backgroundColor: hex }}
                  title={hex}
                  onClick={() => setActiveHex(hex)}
                />
              ))}
            </div>
          </>
        )}
      </div>

      {/* Color Harmonies & Curated Fashion Palettes */}
      <div className="section-block">
        <div className="section-title">
          <span>Armonías y Paletas Roblox</span>
          <Palette size={12} />
        </div>
        <span className="action-card-sub">Complementarios, Tríada y Escala</span>
        <div className="palette-row">
          {[...harmonies.complementary, ...harmonies.triadic.slice(1), ...harmonies.shades].map(
            (hex, idx) => (
              <button
                key={`${hex}-${idx}`}
                className={`swatch-btn ${
                  activeHex.toLowerCase() === hex.toLowerCase() ? 'active' : ''
                }`}
                style={{ backgroundColor: hex }}
                title={hex}
                onClick={() => setActiveHex(hex)}
              />
            )
          )}
        </div>

        {CURATED_PALETTES.map((pal) => (
          <div key={pal.name} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
            <span className="action-card-sub">{pal.name}</span>
            <div className="palette-row">
              {pal.colors.map((hex) => (
                <button
                  key={hex}
                  className={`swatch-btn ${
                    activeHex.toLowerCase() === hex.toLowerCase() ? 'active' : ''
                  }`}
                  style={{ backgroundColor: hex }}
                  title={hex}
                  onClick={() => setActiveHex(hex)}
                />
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Global HSL Layer Recolor */}
      <div className="section-block">
        <div className="section-title">
          <span>Recolorear Capa (Variantes HSL)</span>
        </div>
        <div className="slider-row">
          <div className="slider-label">
            <span>Tono (Hue)</span>
            <strong>{hslHue}°</strong>
          </div>
          <input
            type="range"
            min={-180}
            max={180}
            value={hslHue}
            onChange={(e) => onChangeHslHue(Number(e.target.value))}
          />
        </div>
        <div className="slider-row">
          <div className="slider-label">
            <span>Saturación</span>
            <strong>{hslSat}%</strong>
          </div>
          <input
            type="range"
            min={-60}
            max={60}
            value={hslSat}
            onChange={(e) => onChangeHslSat(Number(e.target.value))}
          />
        </div>
        <div className="slider-row">
          <div className="slider-label">
            <span>Brillo</span>
            <strong>{hslLight}%</strong>
          </div>
          <input
            type="range"
            min={-40}
            max={40}
            value={hslLight}
            onChange={(e) => onChangeHslLight(Number(e.target.value))}
          />
        </div>
        <button
          className="btn btn-amber"
          onClick={onApplyHslRecolor}
          disabled={hslHue === 0 && hslSat === 0 && hslLight === 0}
        >
          <Wand2 size={13} />
          <span>Aplicar Variante de Color</span>
        </button>
      </div>
    </div>
  );
};
