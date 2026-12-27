export const CONDITIONS = ['Like New', 'Gently Used', 'Good', 'Frame Only'] as const;
export type FrameCondition = (typeof CONDITIONS)[number];

export const FRAME_SIZES = ['Small', 'Medium', 'Large'] as const;
export type FrameSize = (typeof FRAME_SIZES)[number];

export const FRAME_STYLES = ['Rectangle', 'Round', 'Wayfarer', 'Aviator', 'Cat-Eye', 'Rimless'] as const;
export type FrameStyle = (typeof FRAME_STYLES)[number];

export interface EyePower {
  sph: number;
  cyl: number;
  axis: number;
}

export interface ValidationResult<T> {
  ok: boolean;
  value?: T;
  error?: string;
}

export function sanitizeText(raw: string, maxLen = 80): string {
  return raw
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function validateEyePower(label: string, eye: EyePower): ValidationResult<EyePower> {
  if (!Number.isFinite(eye.sph) || eye.sph < -20 || eye.sph > 20) {
    return { ok: false, error: `${label} SPH must be between -20.00 and +20.00.` };
  }
  if (!Number.isFinite(eye.cyl) || eye.cyl < -10 || eye.cyl > 10) {
    return { ok: false, error: `${label} CYL must be between -10.00 and +10.00.` };
  }
  if (!Number.isFinite(eye.axis) || eye.axis < 0 || eye.axis > 180) {
    return { ok: false, error: `${label} AXIS must be between 0 and 180.` };
  }
  return {
    ok: true,
    value: {
      sph: Math.round(eye.sph * 4) / 4,
      cyl: Math.round(eye.cyl * 4) / 4,
      axis: Math.round(eye.axis),
    },
  };
}

export function validateOptionalPd(raw: number | null): ValidationResult<number | null> {
  if (raw === null || Number.isNaN(raw)) return { ok: true, value: null };
  if (!Number.isFinite(raw) || raw < 48 || raw > 78) {
    return { ok: false, error: 'PD (Pupillary Distance) must be between 48 and 78 mm.' };
  }
  return { ok: true, value: Math.round(raw * 2) / 2 };
}

export function validateOptionalAdd(raw: number | null): ValidationResult<number | null> {
  if (raw === null || Number.isNaN(raw)) return { ok: true, value: null };
  if (!Number.isFinite(raw) || raw < 0 || raw > 4) {
    return { ok: false, error: 'ADD power must be between 0.00 and +4.00.' };
  }
  return { ok: true, value: Math.round(raw * 4) / 4 };
}

export function validatePriceInr(label: string, val: number): ValidationResult<number> {
  if (!Number.isFinite(val) || val < 100 || val > 100000) {
    return { ok: false, error: `${label} must be between ₹100 and ₹1,00,000.` };
  }
  return { ok: true, value: Math.round(val) };
}

export function validateSafeImageDataUrl(raw: string | null): boolean {
  if (!raw) return true;
  if (raw.length > 2_000_000) return false;
  return /^data:image\/(?:png|jpeg|webp);base64,(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(
    raw,
  );
}
