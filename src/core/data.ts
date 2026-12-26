import { EyePower, FrameCondition, FrameSize, FrameStyle } from './validation';

export const PLATFORM_COMMISSION_RATE = 0.1; // Small 10% commission on every successful deal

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
  sold: boolean;
}

export interface BuyerAlert {
  id: string;
  label: string;
  rightEye: EyePower;
  leftEye: EyePower;
  pdMm: number | null;
  preferredSize: FrameSize | 'Any';
  maxBudgetInr: number;
}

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
