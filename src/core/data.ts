import { EyePower, FrameCondition, FrameSize, FrameStyle } from './validation';

export const PLATFORM_COMMISSION_RATE = 0.1; // Small 10% commission on every successful deal

export type ShippingMethod = 'optometrist_pickup' | 'insured_courier';

export const SHIPPING_OPTIONS: Record<ShippingMethod, { label: string; costInr: number; detail: string }> = {
  optometrist_pickup: {
    label: 'Local Optometrist Pickup',
    costInr: 0,
    detail: 'Meet at a local optical shop to inspect fit & power together.',
  },
  insured_courier: {
    label: 'Hard-Case Insured Courier',
    costInr: 99,
    detail: 'Padded eyewear box with tracking estimate (sample fee).',
  },
};

export type MatchTolerance = 'strict' | 'standard' | 'flexible';

export const TOLERANCE_PRESETS: Record<
  MatchTolerance,
  { label: string; maxSph: number; maxCyl: number; maxAxis: number; maxPd: number; detail: string }
> = {
  strict: {
    label: 'Strict',
    maxSph: 0,
    maxCyl: 0.25,
    maxAxis: 5,
    maxPd: 1.0,
    detail: 'Exact SPH, ±0.25 CYL, ±5° AXIS, ±1.0mm PD (closest optical tolerance).',
  },
  standard: {
    label: 'Standard',
    maxSph: 0.25,
    maxCyl: 0.25,
    maxAxis: 10,
    maxPd: 1.5,
    detail: '±0.25 SPH/CYL, ±10° AXIS, ±1.5mm PD — still requires optometrist confirmation.',
  },
  flexible: {
    label: 'Flexible',
    maxSph: 0.5,
    maxCyl: 0.5,
    maxAxis: 15,
    maxPd: 2.5,
    detail: '±0.50 SPH/CYL, ±15° AXIS, ±2.5mm PD — wider search; strongly consider lens replacement.',
  },
};

export const CANCEL_REASONS = [
  'Changed my mind before verification',
  'Power mismatch found at optometrist check',
  'Frame fit or condition did not match listing',
  'Could not agree on pickup/shipping timing',
  'Listing no longer available',
] as const;

export const DISPUTE_REASONS = [
  'Prescription power differs significantly from listing',
  'Undisclosed scratches, cracks, or hinge damage',
  'Item not received or wrong pair sent',
  'Pricing or handover disagreement',
] as const;

export type RxCategory = 'Single Vision' | 'Progressive / ADD' | 'Frame Only';
export type RxStrengthBand = 'Frame Only' | 'Mild (0 to ±2.00)' | 'Moderate (±2.25 to ±4.00)' | 'Strong (±4.25+)';

export interface PublicRxSummary {
  rxCategory: RxCategory;
  rxStrengthBand: RxStrengthBand;
  hasAstigmatism: boolean;
  hasAdd: boolean;
}

export function derivePublicRxSummary(input: {
  condition: FrameCondition;
  rightEye: EyePower;
  leftEye: EyePower;
  addPower: number | null;
}): PublicRxSummary {
  if (input.condition === 'Frame Only') {
    return {
      rxCategory: 'Frame Only',
      rxStrengthBand: 'Frame Only',
      hasAstigmatism: false,
      hasAdd: false,
    };
  }
  const hasAdd = input.addPower !== null && input.addPower > 0;
  const maxSph = Math.max(Math.abs(input.rightEye.sph), Math.abs(input.leftEye.sph));
  const rxStrengthBand: RxStrengthBand =
    maxSph <= 2 ? 'Mild (0 to ±2.00)' : maxSph <= 4 ? 'Moderate (±2.25 to ±4.00)' : 'Strong (±4.25+)';
  return {
    rxCategory: hasAdd ? 'Progressive / ADD' : 'Single Vision',
    rxStrengthBand,
    hasAstigmatism: input.rightEye.cyl !== 0 || input.leftEye.cyl !== 0,
    hasAdd,
  };
}

export interface GlassesListing {
  id: string;
  createdAt: string;
  title: string;
  brand?: string;
  sellerAlias: string;
  city: string;
  rightEye: EyePower;
  leftEye: EyePower;
  pdMm: number | null;
  addPower: number | null;
  condition: FrameCondition;
  frameSize: FrameSize;
  frameStyle: FrameStyle;
  retailPriceInr: number;
  askingPriceInr: number;
  photoDataUrl: string | null;
  notes: string;
  sold: boolean;
  ownerId?: string;
  isCloud?: boolean;
  rxLocked?: boolean;
  rxCategory?: RxCategory;
  rxStrengthBand?: RxStrengthBand;
  hasAstigmatism?: boolean;
  hasAdd?: boolean;
}

export interface BuyerAlert {
  id: string;
  label: string;
  rightEye: EyePower;
  leftEye: EyePower;
  pdMm: number | null;
  preferredSize: FrameSize | 'Any';
  maxBudgetInr: number;
  ownerId?: string;
  isCloud?: boolean;
}

export interface OptometristPartner {
  id: string;
  name: string;
  city: string;
  area: string;
  services: string[];
}

export interface RxGlossaryEntry {
  term: string;
  fullName: string;
  plainMeaning: string;
  typicalRange: string;
}

export const RX_GLOSSARY: RxGlossaryEntry[] = [
  {
    term: 'SPH',
    fullName: 'Sphere (Power)',
    plainMeaning: 'Main lens strength correcting nearsightedness (−) or farsightedness (+).',
    typicalRange: '−6.00 to +4.00',
  },
  {
    term: 'CYL',
    fullName: 'Cylinder (Astigmatism)',
    plainMeaning: 'Extra curvature needed if your cornea is slightly oval-shaped. May be 0.00.',
    typicalRange: '−2.50 to 0.00',
  },
  {
    term: 'AXIS',
    fullName: 'Astigmatism Angle',
    plainMeaning: 'Degree orientation (0°–180°) where CYL power sits. Ignored when CYL is 0.00.',
    typicalRange: '0° to 180°',
  },
  {
    term: 'PD',
    fullName: 'Pupillary Distance',
    plainMeaning: 'Distance in millimeters between the centers of both pupils for optical alignment.',
    typicalRange: '56 to 68 mm (adult)',
  },
  {
    term: 'ADD',
    fullName: 'Reading Addition',
    plainMeaning: 'Extra magnifying power for bifocal/progressive near-vision lenses (optional).',
    typicalRange: '+0.75 to +3.00',
  },
];

// Non-affiliated city checklist guide only — no partner clinics, pricing, or hours claimed.
export const OPTOMETRIST_PARTNERS: OptometristPartner[] = [
  {
    id: 'guide-blr',
    name: 'Any Licensed Optometrist (Non-Affiliated Guide)',
    city: 'Bengaluru',
    area: 'No partner clinics onboarded — visit any local optical store with a lensometer and confirm fees/hours directly',
    services: ['Lensometer Power Check', 'PD Measurement', 'Ultrasonic Cleaning', 'Frame Adjustment'],
  },
  {
    id: 'guide-pune',
    name: 'Any Licensed Optometrist (Non-Affiliated Guide)',
    city: 'Pune',
    area: 'No partner clinics onboarded — ask for a printed lensometer reading and confirm fees/hours directly',
    services: ['Lensometer Power Check', 'New Lens Fitting', 'Nose Pad Replacement'],
  },
  {
    id: 'guide-del',
    name: 'Any Licensed Optometrist (Non-Affiliated Guide)',
    city: 'New Delhi',
    area: 'No partner clinics onboarded — verify R/L power & axis before payment; confirm fees/hours directly',
    services: ['Lensometer Power Check', 'PD Measurement', 'Hinge Tightening', 'New Lens Fitting'],
  },
  {
    id: 'guide-hyd',
    name: 'Any Licensed Optometrist (Non-Affiliated Guide)',
    city: 'Hyderabad',
    area: 'No partner clinics onboarded — confirm PD & frame temple fit in person; confirm fees/hours directly',
    services: ['Lensometer Power Check', 'Ultrasonic Cleaning', 'Frame Adjustment'],
  },
  {
    id: 'guide-mum',
    name: 'Any Licensed Optometrist (Non-Affiliated Guide)',
    city: 'Mumbai',
    area: 'No partner clinics onboarded — compare lenses against your written Rx; confirm fees/hours directly',
    services: ['Lensometer Power Check', 'PD Measurement', 'New Lens Fitting', 'Sanitization'],
  },
  {
    id: 'guide-jpr',
    name: 'Any Licensed Optometrist (Non-Affiliated Guide)',
    city: 'Jaipur',
    area: 'No partner clinics onboarded — check hinges, coatings & sanitization; confirm fees/hours directly',
    services: ['Lensometer Power Check', 'Ultrasonic Cleaning', 'Nose Pad Replacement'],
  },
];

export const SAMPLE_LISTINGS: GlassesListing[] = [
  {
    id: 'LS-101',
    createdAt: '2026-12-20T09:00:00.000Z',
    title: 'Matte Black Everyday Frame',
    sellerAlias: 'aarav_blr',
    city: 'Bengaluru',
    rightEye: { sph: -1.25, cyl: -0.5, axis: 180 },
    leftEye: { sph: -1.25, cyl: -0.25, axis: 170 },
    pdMm: 63,
    addPower: null,
    condition: 'Like New',
    frameSize: 'Medium',
    frameStyle: 'Rectangle',
    retailPriceInr: 3000,
    askingPriceInr: 950,
    photoDataUrl: null,
    notes: 'Worn 7 months before annual power update. Original hard case & microfiber cloth included.',
    sold: false,
  },
  {
    id: 'LS-102',
    createdAt: '2026-12-22T10:30:00.000Z',
    title: 'Tortoise Round Lightweight Acetate',
    sellerAlias: 'neha_pune',
    city: 'Pune',
    rightEye: { sph: -1.5, cyl: -0.5, axis: 180 },
    leftEye: { sph: -1.25, cyl: -0.25, axis: 175 },
    pdMm: 62,
    addPower: null,
    condition: 'Like New',
    frameSize: 'Medium',
    frameStyle: 'Round',
    retailPriceInr: 3400,
    askingPriceInr: 1200,
    photoDataUrl: null,
    notes: 'Anti-glare blue-cut lenses with zero scratches. Comfortable spring hinges.',
    sold: false,
  },
  {
    id: 'LS-103',
    createdAt: '2026-12-23T14:00:00.000Z',
    title: 'Gunmetal Titanium Full-Rim',
    sellerAlias: 'rohan_del',
    city: 'New Delhi',
    rightEye: { sph: -2.0, cyl: -0.75, axis: 90 },
    leftEye: { sph: -1.75, cyl: -0.5, axis: 85 },
    pdMm: 65,
    addPower: null,
    condition: 'Gently Used',
    frameSize: 'Large',
    frameStyle: 'Wayfarer',
    retailPriceInr: 4200,
    askingPriceInr: 1350,
    photoDataUrl: null,
    notes: 'Ultra-light titanium frame; minor wear on inner temple lettering only.',
    sold: false,
  },
  {
    id: 'LS-104',
    createdAt: '2026-12-24T08:15:00.000Z',
    title: 'Classic Rimless Flex-Hinge Frame',
    sellerAlias: 'meera_hyd',
    city: 'Hyderabad',
    rightEye: { sph: -0.75, cyl: 0, axis: 0 },
    leftEye: { sph: -0.75, cyl: 0, axis: 0 },
    pdMm: 60,
    addPower: null,
    condition: 'Frame Only',
    frameSize: 'Small',
    frameStyle: 'Rimless',
    retailPriceInr: 2800,
    askingPriceInr: 700,
    photoDataUrl: null,
    notes: 'Ideal for fitting your own fresh prescription lenses at a local optician.',
    sold: false,
  },
  {
    id: 'LS-105',
    createdAt: '2026-12-24T17:45:00.000Z',
    title: 'Crystal Slate Cat-Eye Acetate',
    sellerAlias: 'diya_mum',
    city: 'Mumbai',
    rightEye: { sph: -1.25, cyl: -0.25, axis: 175 },
    leftEye: { sph: -1.25, cyl: -0.25, axis: 170 },
    pdMm: 61,
    addPower: null,
    condition: 'Like New',
    frameSize: 'Small',
    frameStyle: 'Cat-Eye',
    retailPriceInr: 3200,
    askingPriceInr: 1100,
    photoDataUrl: null,
    notes: 'Switched to contacts; frame sanitized and packed in original box.',
    sold: false,
  },
  {
    id: 'LS-106',
    createdAt: '2026-12-25T07:20:00.000Z',
    title: 'Brushed Bronze Aviator Frame',
    sellerAlias: 'kabir_jpr',
    city: 'Jaipur',
    rightEye: { sph: -1.5, cyl: 0, axis: 0 },
    leftEye: { sph: -1.5, cyl: 0, axis: 0 },
    pdMm: 64,
    addPower: 1.0,
    condition: 'Good',
    frameSize: 'Large',
    frameStyle: 'Aviator',
    retailPriceInr: 3600,
    askingPriceInr: 850,
    photoDataUrl: null,
    notes: 'Includes +1.00 reading ADD. Great value as either close-match or reusable metal frame.',
    sold: false,
  },
];

export const SAMPLE_ALERTS: BuyerAlert[] = [
  {
    id: 'ALT-201',
    label: 'Daily Work Pair (Demo Alert)',
    rightEye: { sph: -1.25, cyl: -0.5, axis: 180 },
    leftEye: { sph: -1.25, cyl: -0.25, axis: 170 },
    pdMm: 63,
    preferredSize: 'Medium',
    maxBudgetInr: 1500,
  },
];
