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

export interface GlassesListing {
  id: string;
  createdAt: string;
  title: string;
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
  feeInr: number;
  services: string[];
  hours: string;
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

export const OPTOMETRIST_PARTNERS: OptometristPartner[] = [
  {
    id: 'opt-blr-1',
    name: 'Indiranagar Optical Care (Sample)',
    city: 'Bengaluru',
    area: '100 Feet Road, Indiranagar',
    feeInr: 150,
    services: ['Lensometer Power Check', 'PD Measurement', 'Ultrasonic Cleaning', 'Frame Adjustment'],
    hours: '10:30 AM – 8:30 PM',
  },
  {
    id: 'opt-pune-1',
    name: 'Deccan Vision Lab (Sample)',
    city: 'Pune',
    area: 'FC Road, Shivajinagar',
    feeInr: 120,
    services: ['Lensometer Power Check', 'New Lens Fitting', 'Nose Pad Replacement'],
    hours: '11:00 AM – 8:00 PM',
  },
  {
    id: 'opt-del-1',
    name: 'SouthEx Eye Studio (Sample)',
    city: 'New Delhi',
    area: 'South Extension Part II',
    feeInr: 200,
    services: ['Lensometer Power Check', 'PD Measurement', 'Hinge Tightening', 'New Lens Fitting'],
    hours: '10:00 AM – 8:30 PM',
  },
  {
    id: 'opt-hyd-1',
    name: 'Banjara ClearSight Clinic (Sample)',
    city: 'Hyderabad',
    area: 'Road No. 12, Banjara Hills',
    feeInr: 150,
    services: ['Lensometer Power Check', 'Ultrasonic Cleaning', 'Frame Adjustment'],
    hours: '10:30 AM – 8:00 PM',
  },
  {
    id: 'opt-mum-1',
    name: 'Bandra Lens & Frame Co. (Sample)',
    city: 'Mumbai',
    area: 'Linking Road, Bandra West',
    feeInr: 200,
    services: ['Lensometer Power Check', 'PD Measurement', 'New Lens Fitting', 'Sanitization'],
    hours: '11:00 AM – 9:00 PM',
  },
  {
    id: 'opt-jpr-1',
    name: 'Malviya Nagar Opticians (Sample)',
    city: 'Jaipur',
    area: 'Calgiri Marg, Malviya Nagar',
    feeInr: 100,
    services: ['Lensometer Power Check', 'Ultrasonic Cleaning', 'Nose Pad Replacement'],
    hours: '10:30 AM – 8:00 PM',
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
