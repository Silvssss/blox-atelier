import { GarmentType, SeamMismatch, ValidationIssue, ValidationReport } from '../types';
import {
  getFaceLabel,
  getUVMask,
  SEAM_CHAINS,
  TEMPLATE_HEIGHT,
  TEMPLATE_WIDTH,
  UV_FACE_MAP,
  UV_FACES,
} from './robloxUV';

/**
 * Inspects the composited 585x559 garment canvas before uploading to Roblox Creator Hub.
 * Checks resolution, dead-space leaks, unpainted faces, semi-transparent halos, and seam continuity.
 */
export function validateGarmentCanvas(
  canvas: HTMLCanvasElement,
  garment: GarmentType
): ValidationReport {
  const issues: ValidationIssue[] = [];
  let score = 100;

  // 1. Resolution Check
  const sizeOk =
    canvas.width === TEMPLATE_WIDTH && canvas.height === TEMPLATE_HEIGHT;
  issues.push({
    id: 'size',
    level: sizeOk ? 'ok' : 'error',
    title: sizeOk
      ? 'Resolución exacta 585 × 559 px'
      : `Resolución incorrecta (${canvas.width}×${canvas.height})`,
    detail: sizeOk
      ? 'Cumple exactamente con el estándar oficial de ropa clásica de Roblox.'
      : 'Roblox requiere exactamente 585×559 px para evitar deformaciones.',
  });
  if (!sizeOk) score -= 40;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return {
      score: 0,
      ready: false,
      issues,
      deadSpacePixels: 0,
      emptyFaces: [],
      semiTransparentPixels: 0,
      seamMismatches: [],
    };
  }

  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = img.data;
  const mask = getUVMask(0);

  // 2. Dead space & Semi-transparent halo pixel count
  let deadSpacePixels = 0;
  let semiTransparentPixels = 0;
  let totalPaintedUV = 0;

  for (let i = 0; i < mask.length; i++) {
    const a = data[i * 4 + 3];
    if (mask[i]) {
      if (a > 10) totalPaintedUV++;
      if (a >= 18 && a <= 230) semiTransparentPixels++;
    } else if (a > 10) {
      deadSpacePixels++;
    }
  }

  if (deadSpacePixels > 0) {
    score -= Math.min(15, Math.ceil(deadSpacePixels / 250));
    issues.push({
      id: 'deadspace',
      level: 'warn',
      title: `${deadSpacePixels.toLocaleString()} px pintados en zona muerta`,
      detail:
        'Los píxeles fuera de los recuadros UV no aparecen en Roblox. Se limpian automáticamente al exportar.',
      fixAction: 'clean-deadspace',
    });
  } else {
    issues.push({
      id: 'deadspace',
      level: 'ok',
      title: 'Zona muerta limpia',
      detail: 'No hay pintura desperdiciada fuera de las caras UV.',
    });
  }

  // 3. Empty faces check
  const emptyFaces: string[] = [];
  const faceCoverage: Record<string, number> = {};

  for (const f of UV_FACES) {
    let filled = 0;
    const total = f.w * f.h;
    for (let y = f.y; y < f.y + f.h; y++) {
      for (let x = f.x; x < f.x + f.w; x++) {
        const a = data[(y * TEMPLATE_WIDTH + x) * 4 + 3];
        if (a > 20) filled++;
      }
    }
    const ratio = filled / total;
    faceCoverage[f.id] = ratio;
    if (ratio < 0.01) {
      emptyFaces.push(f.id);
    }
  }

  if (totalPaintedUV < 150) {
    score = Math.min(score, 20);
    issues.push({
      id: 'blank',
      level: 'error',
      title: 'Lienzo prácticamente vacío',
      detail: 'Pinta al menos el torso o carga una plantilla antes de subir.',
    });
  } else {
    // Check critical torso faces
    const frontPainted = faceCoverage.torso_front > 0.05;
    const backPainted = faceCoverage.torso_back > 0.05;
    if (frontPainted && !backPainted) {
      score -= 20;
      issues.push({
        id: 'missing-back',
        level: 'error',
        title: 'Falta pintar la espalda del torso',
        detail:
          'El frente tiene diseño pero la espalda está vacía (mostrará piel descubierta en el juego).',
      });
    } else if (emptyFaces.length > 0 && emptyFaces.length < 18) {
      const labels = emptyFaces
        .slice(0, 4)
        .map((id) => getFaceLabel(UV_FACE_MAP[id], garment))
        .join(', ');
      issues.push({
        id: 'empty-faces',
        level: 'warn',
        title: `${emptyFaces.length} cara(s) sin pintar (piel visible)`,
        detail: `Si es intencional (ej. manga corta o shorts), ignóralo. Vacías: ${labels}${
          emptyFaces.length > 4 ? '…' : ''
        }.`,
      });
    } else {
      issues.push({
        id: 'coverage',
        level: 'ok',
        title: 'Cobertura completa del torso y extremidades',
        detail: 'Todas las caras principales contienen textura.',
      });
    }
  }

  // 4. Semi-transparent warning
  if (totalPaintedUV > 0 && semiTransparentPixels / totalPaintedUV > 0.14) {
    score -= 8;
    issues.push({
      id: 'alpha',
      level: 'warn',
      title: 'Muchos píxeles semitransparentes',
      detail:
        'En Roblox, la pintura semitransparente se mezcla con el color de piel del avatar y puede verse lavada.',
    });
  }

  // 5. Seam Continuity Analyzer across horizontal UV chains
  const seamMismatches: SeamMismatch[] = [];
  for (const chain of SEAM_CHAINS) {
    for (let i = 0; i < chain.faces.length; i++) {
      const fromId = chain.faces[i];
      const toId = chain.faces[(i + 1) % chain.faces.length];
      const fA = UV_FACE_MAP[fromId];
      const fB = UV_FACE_MAP[toId];
      const h = Math.min(fA.h, fB.h);

      let mismatchCount = 0;
      let checkedRows = 0;

      for (let row = 4; row < h - 4; row++) {
        const idxA = ((fA.y + row) * TEMPLATE_WIDTH + (fA.x + fA.w - 1)) * 4;
        const idxB = ((fB.y + row) * TEMPLATE_WIDTH + fB.x) * 4;

        const aA = data[idxA + 3];
        const aB = data[idxB + 3];

        // Skip if both transparent
        if (aA < 25 && aB < 25) continue;
        checkedRows++;

        // One opaque, one transparent OR big RGB jump
        const alphaDiff = Math.abs(aA - aB);
        const rgbDiff =
          Math.abs(data[idxA] - data[idxB]) +
          Math.abs(data[idxA + 1] - data[idxB + 1]) +
          Math.abs(data[idxA + 2] - data[idxB + 2]);

        if (alphaDiff > 110 || rgbDiff > 135) {
          mismatchCount++;
        }
      }

      if (checkedRows > 10 && mismatchCount / checkedRows > 0.28) {
        const severity = Math.min(1, mismatchCount / checkedRows);
        seamMismatches.push({
          fromFaceId: fromId,
          toFaceId: toId,
          x1: fA.x + fA.w - 1,
          y1: fA.y,
          x2: fA.x + fA.w - 1,
          y2: fA.y + fA.h,
          severity,
          label: `${fA.shortLabel} → ${fB.shortLabel} (${chain.partName})`,
        });
      }
    }
  }

  if (seamMismatches.length > 0) {
    score -= Math.min(18, seamMismatches.length * 4);
    issues.push({
      id: 'seams',
      level: 'warn',
      title: `${seamMismatches.length} costura(s) con cortes visibles`,
      detail: `Activa "Ver Costuras" para resaltar en rojo los bordes que no coinciden (${seamMismatches
        .slice(0, 2)
        .map((s) => s.label)
        .join(', ')}).`,
    });
  } else if (totalPaintedUV > 150) {
    issues.push({
      id: 'seams',
      level: 'ok',
      title: 'Costuras alineadas sin cortes bruscos',
      detail: 'Los colores y franjas continúan correctamente entre caras vecinas.',
    });
  }

  score = Math.max(0, Math.min(100, Math.round(score)));
  const hasError = issues.some((i) => i.level === 'error');

  return {
    score,
    ready: !hasError && score >= 70,
    issues,
    deadSpacePixels,
    emptyFaces,
    semiTransparentPixels,
    seamMismatches,
  };
}
