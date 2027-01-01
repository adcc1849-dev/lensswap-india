import {
  BuyerAlert,
  GlassesListing,
  MatchTolerance,
  PLATFORM_COMMISSION_RATE,
  SAMPLE_ALERTS,
  SAMPLE_LISTINGS,
  SHIPPING_OPTIONS,
  ShippingMethod,
  TOLERANCE_PRESETS,
} from './data';
import {
  EyePower,
  FrameCondition,
  FrameSize,
  FrameStyle,
  sanitizeText,
  validateEyePower,
  validateOptionalAdd,
  validateOptionalPd,
  validatePriceInr,
  validateSafeImageDataUrl,
} from './validation';

export type DealStatus =
  | 'requested'
  | 'optometrist_check'
  | 'confirmed'
  | 'shipped_ready'
  | 'completed'
  | 'cancelled'
  | 'disputed';

export const DEAL_FLOW: DealStatus[] = [
  'requested',
  'optometrist_check',
  'confirmed',
  'shipped_ready',
  'completed',
];

export const DEAL_LABELS: Record<DealStatus, string> = {
  requested: 'Requested',
  optometrist_check: 'Optometrist Check',
  confirmed: 'Confirmed',
  shipped_ready: 'Ready / Shipped',
  completed: 'Completed',
  cancelled: 'Cancelled',
  disputed: 'Disputed (Manual Review)',
};

export interface OptometristChecklist {
  powerChecked: boolean;
  pdAligned: boolean;
  frameInspected: boolean;
  sanitized: boolean;
}

export interface DealMessage {
  id: string;
  senderAlias: string;
  text: string;
  createdAt: string;
  senderId?: string;
}

export interface DealTimelineEvent {
  id?: string;
  at: string;
  actor: string;
  actorId?: string;
  actorRole?: 'buyer' | 'seller';
  type?: 'created' | 'checklist_updated' | 'status_changed' | 'cancelled' | 'disputed' | 'anonymized';
  fromStatus?: DealStatus | null;
  toStatus?: DealStatus;
  note: string;
}

export interface ExchangeDeal {
  id: string;
  createdAt: string;
  listingId: string;
  listingTitle: string;
  buyerAlias: string;
  sellerAlias: string;
  buyerAnonymized?: boolean;
  sellerAnonymized?: boolean;
  lastEventId?: string;
  publicRxSummary?: {
    condition: FrameCondition;
    rxCategory: string;
    rxStrengthBand: string;
    hasAstigmatism: boolean;
    hasAdd: boolean;
  };
  city: string;
  salePriceInr: number;
  retailPriceInr: number;
  shippingMethod: ShippingMethod;
  shippingCostInr: number;
  totalBuyerPaysInr: number;
  platformCutInr: number;
  sellerPayoutInr: number;
  matchTier: string;
  status: DealStatus;
  checklist: OptometristChecklist;
  messages: DealMessage[];
  cancelReason?: string;
  disputeReason?: string;
  timeline?: DealTimelineEvent[];
  buyerId?: string;
  sellerId?: string;
  isCloud?: boolean;
}

export interface MatchResult {
  listing: GlassesListing;
  score: number;
  tier: 'Exact Match' | 'Close Fit' | 'Frame Reuse';
  toleranceUsed: MatchTolerance;
  deltaRightSph: number;
  deltaLeftSph: number;
  deltaRightCyl: number;
  deltaLeftCyl: number;
  deltaRightAxis: number;
  deltaLeftAxis: number;
  deltaPd: number | null;
  deltaAdd: number | null;
  missingMeasurements: string[];
  rxLocked?: boolean;
  explanation: string[];
  medicalWarning: string;
  savingsPct: number;
}

export interface AppState {
  version: 2;
  theme: 'dark' | 'light';
  activeHandle: string;
  wishlistIds: string[];
  listings: GlassesListing[];
  alerts: BuyerAlert[];
  deals: ExchangeDeal[];
}

export function defaultChecklist(): OptometristChecklist {
  return {
    powerChecked: false,
    pdAligned: false,
    frameInspected: false,
    sanitized: false,
  };
}

export function detectPreferredTheme(): 'dark' | 'light' {
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    try {
      return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  }
  return 'dark';
}

export function createDefaultState(): AppState {
  const cut = calculatePlatformCut(950);
  return {
    version: 2,
    theme: detectPreferredTheme(),
    activeHandle: 'ananya_ind',
    wishlistIds: ['LS-101'],
    listings: [...SAMPLE_LISTINGS],
    alerts: [...SAMPLE_ALERTS],
    deals: [
      {
        id: 'DEAL-DEMO-1',
        createdAt: '2026-12-25T11:00:00.000Z',
        listingId: 'LS-101',
        listingTitle: 'Matte Black Everyday Frame',
        buyerAlias: 'ananya_ind',
        sellerAlias: 'aarav_blr',
        city: 'Bengaluru',
        salePriceInr: 950,
        retailPriceInr: 3000,
        shippingMethod: 'optometrist_pickup',
        shippingCostInr: 0,
        totalBuyerPaysInr: 950,
        platformCutInr: cut.commissionInr,
        sellerPayoutInr: cut.sellerPayoutInr,
        matchTier: 'Exact Match',
        status: 'optometrist_check',
        checklist: {
          powerChecked: true,
          pdAligned: false,
          frameInspected: true,
          sanitized: false,
        },
        timeline: [
          { at: '2026-12-25T11:00:00.000Z', actor: 'ananya_ind', note: 'Requested exchange (demo deal)' },
          { at: '2026-12-25T11:10:00.000Z', actor: 'aarav_blr', note: 'Moved to Optometrist Check' },
        ],
        messages: [
          {
            id: 'MSG-1',
            senderAlias: 'aarav_blr',
            text: 'Demo message: Frame comes with the original hard case. Happy to meet at a local optical shop for verification.',
            createdAt: '2026-12-25T11:15:00.000Z',
          },
        ],
      },
    ],
  };
}

export function calculatePlatformCut(priceInr: number): { commissionInr: number; sellerPayoutInr: number } {
  const commissionInr = Math.round(priceInr * PLATFORM_COMMISSION_RATE);
  return {
    commissionInr,
    sellerPayoutInr: Math.max(0, Math.round(priceInr) - commissionInr),
  };
}

export function formatDiopter(value: number): string {
  const rounded = Math.round(value * 4) / 4;
  return `${rounded > 0 ? '+' : ''}${rounded.toFixed(2)}`;
}

export function formatInr(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

export function scorePrescriptionMatch(
  queryRight: EyePower,
  queryLeft: EyePower,
  queryPd: number | null,
  listing: GlassesListing,
  queryAdd: number | null = null,
  tolerance: MatchTolerance = 'standard',
): MatchResult {
  const savingsPct =
    listing.retailPriceInr > 0
      ? Math.max(0, Math.round(((listing.retailPriceInr - listing.askingPriceInr) / listing.retailPriceInr) * 100))
      : 0;
  const medicalWarning =
    'Informational comparison only — not medical approval or clinical suitability. Verify lenses, PD, and fit with a licensed optometrist before daily wear.';

  if (listing.rxLocked) {
    const summaryParts = [
      listing.rxCategory ? `Type: ${listing.rxCategory}` : null,
      listing.rxStrengthBand ? `Strength band: ${listing.rxStrengthBand}` : null,
      typeof listing.hasAstigmatism === 'boolean' ? `Astigmatism: ${listing.hasAstigmatism ? 'Yes' : 'No'}` : null,
      typeof listing.hasAdd === 'boolean' ? `Reading ADD: ${listing.hasAdd ? 'Yes' : 'No'}` : null,
    ].filter(Boolean);
    return {
      listing,
      score: 0,
      tier: 'Frame Reuse',
      toleranceUsed: tolerance,
      deltaRightSph: 0,
      deltaLeftSph: 0,
      deltaRightCyl: 0,
      deltaLeftCyl: 0,
      deltaRightAxis: 0,
      deltaLeftAxis: 0,
      deltaPd: null,
      deltaAdd: null,
      missingMeasurements: ['Exact R/L Rx (locked until seller accepts Optometrist Check)'],
      rxLocked: true,
      explanation: [
        summaryParts.length > 0
          ? `Coarse public summary — ${summaryParts.join(' · ')}.`
          : 'Exact prescription is hidden for seller privacy.',
        'Exact SPH/CYL/AXIS/PD/ADD comparison unlocks only after the seller moves your exchange request to Optometrist Check.',
      ],
      medicalWarning,
      savingsPct,
    };
  }

  if (listing.condition === 'Frame Only') {
    return {
      listing,
      score: 0,
      tier: 'Frame Reuse',
      toleranceUsed: tolerance,
      deltaRightSph: 0,
      deltaLeftSph: 0,
      deltaRightCyl: 0,
      deltaLeftCyl: 0,
      deltaRightAxis: 0,
      deltaLeftAxis: 0,
      deltaPd: null,
      deltaAdd: null,
      missingMeasurements: [],
      explanation: ['Frame Only listing: no prescription lenses included; listed for reusable frame fitting.'],
      medicalWarning,
      savingsPct,
    };
  }

  const preset = TOLERANCE_PRESETS[tolerance];
  const closeMaxSph = Math.max(0.5, preset.maxSph);
  const closeMaxCyl = Math.max(0.5, preset.maxCyl);
  const closeMaxAxis = Math.max(20, preset.maxAxis);
  const closeMaxPd = Math.max(3.0, preset.maxPd);
  const closeMaxAdd = 0.25;

  const drSph = Math.round(Math.abs(queryRight.sph - listing.rightEye.sph) * 100) / 100;
  const dlSph = Math.round(Math.abs(queryLeft.sph - listing.leftEye.sph) * 100) / 100;
  const drCyl = Math.round(Math.abs(queryRight.cyl - listing.rightEye.cyl) * 100) / 100;
  const dlCyl = Math.round(Math.abs(queryLeft.cyl - listing.leftEye.cyl) * 100) / 100;

  // In optics, axis is undefined/arbitrary when cylinder power is 0.00 on EITHER side.
  const rightAxisApplicable = queryRight.cyl !== 0 && listing.rightEye.cyl !== 0;
  const leftAxisApplicable = queryLeft.cyl !== 0 && listing.leftEye.cyl !== 0;
  const drAxis = rightAxisApplicable
    ? Math.round(Math.min(Math.abs(queryRight.axis - listing.rightEye.axis), 180 - Math.abs(queryRight.axis - listing.rightEye.axis)))
    : 0;
  const dlAxis = leftAxisApplicable
    ? Math.round(Math.min(Math.abs(queryLeft.axis - listing.leftEye.axis), 180 - Math.abs(queryLeft.axis - listing.leftEye.axis)))
    : 0;

  const missingMeasurements: string[] = [];
  if (queryPd === null) missingMeasurements.push('Your PD');
  if (listing.pdMm === null) missingMeasurements.push('Listing PD');

  const deltaPd =
    queryPd !== null && listing.pdMm !== null ? Math.round(Math.abs(queryPd - listing.pdMm) * 10) / 10 : null;

  const qAddNorm = queryAdd ?? 0;
  const lAddNorm = listing.addPower ?? 0;
  const deltaAdd =
    queryAdd === null && listing.addPower === null ? null : Math.round(Math.abs(qAddNorm - lAddNorm) * 100) / 100;

  // Heuristic display score ONLY — classification tier below is strictly rule-based and independent of score.
  const addPenalty = deltaAdd !== null && deltaAdd > 0 ? deltaAdd * 18 : 0;
  const penalty =
    (drSph + dlSph) * 30 +
    (drCyl + dlCyl) * 28 +
    (drAxis + dlAxis) * 0.4 +
    (deltaPd !== null ? deltaPd * 4 : 0) +
    addPenalty;
  const rawScore = Math.max(0, Math.min(100, Math.round(100 - penalty)));

  const explanation: string[] = [];
  explanation.push(
    `R eye ΔSPH ${drSph.toFixed(2)}, ΔCYL ${drCyl.toFixed(2)}, ΔAXIS ${rightAxisApplicable ? `${drAxis}°` : 'N/A (0 CYL)'} · L eye ΔSPH ${dlSph.toFixed(2)}, ΔCYL ${dlCyl.toFixed(2)}, ΔAXIS ${leftAxisApplicable ? `${dlAxis}°` : 'N/A (0 CYL)'}`,
  );
  if (!rightAxisApplicable && queryRight.cyl !== listing.rightEye.cyl) {
    explanation.push('Right eye: one side has 0.00 CYL (spherical), so axis comparison is not applicable; compare CYL difference instead.');
  }
  if (!leftAxisApplicable && queryLeft.cyl !== listing.leftEye.cyl) {
    explanation.push('Left eye: one side has 0.00 CYL (spherical), so axis comparison is not applicable; compare CYL difference instead.');
  }
  if (deltaPd !== null) {
    explanation.push(`PD difference: ${deltaPd.toFixed(1)} mm (${preset.label} limit ±${preset.maxPd.toFixed(1)} mm; Close Fit cap ±${closeMaxPd.toFixed(1)} mm).`);
  } else {
    explanation.push(`Missing measurement (${missingMeasurements.join(', ')}) — cannot classify as Exact Match until PD is measured on both sides.`);
  }
  if (deltaAdd !== null && deltaAdd > 0) {
    explanation.push(
      `Reading ADD mismatch: Δ${deltaAdd.toFixed(2)} D (listed ${listing.addPower !== null ? formatDiopter(listing.addPower) : 'none'} vs yours ${queryAdd !== null ? formatDiopter(queryAdd) : 'none'}; Close Fit cap ±${closeMaxAdd.toFixed(2)} D).`,
    );
  }

  const addExactOk = deltaAdd === null || deltaAdd === 0;
  const exactEligible =
    drSph <= preset.maxSph &&
    dlSph <= preset.maxSph &&
    drCyl <= preset.maxCyl &&
    dlCyl <= preset.maxCyl &&
    drAxis <= preset.maxAxis &&
    dlAxis <= preset.maxAxis &&
    deltaPd !== null &&
    deltaPd <= preset.maxPd &&
    addExactOk;

  const closeDisqualifiers: string[] = [];
  if (drSph > closeMaxSph) closeDisqualifiers.push(`R ΔSPH ${drSph.toFixed(2)} > ±${closeMaxSph.toFixed(2)}`);
  if (dlSph > closeMaxSph) closeDisqualifiers.push(`L ΔSPH ${dlSph.toFixed(2)} > ±${closeMaxSph.toFixed(2)}`);
  if (drCyl > closeMaxCyl) closeDisqualifiers.push(`R ΔCYL ${drCyl.toFixed(2)} > ±${closeMaxCyl.toFixed(2)}`);
  if (dlCyl > closeMaxCyl) closeDisqualifiers.push(`L ΔCYL ${dlCyl.toFixed(2)} > ±${closeMaxCyl.toFixed(2)}`);
  if (rightAxisApplicable && drAxis > closeMaxAxis) closeDisqualifiers.push(`R ΔAXIS ${drAxis}° > ±${closeMaxAxis}°`);
  if (leftAxisApplicable && dlAxis > closeMaxAxis) closeDisqualifiers.push(`L ΔAXIS ${dlAxis}° > ±${closeMaxAxis}°`);
  if (deltaPd !== null && deltaPd > closeMaxPd) closeDisqualifiers.push(`ΔPD ${deltaPd.toFixed(1)} mm > ±${closeMaxPd.toFixed(1)} mm`);
  if (deltaAdd !== null && deltaAdd > closeMaxAdd) closeDisqualifiers.push(`ΔADD ${deltaAdd.toFixed(2)} D > ±${closeMaxAdd.toFixed(2)} D`);

  let tier: MatchResult['tier'] = 'Frame Reuse';
  if (exactEligible) {
    tier = 'Exact Match';
    explanation.push(`Within ${preset.label} comparison limits (${preset.detail}) — informational only.`);
  } else if (closeDisqualifiers.length === 0) {
    tier = 'Close Fit';
    if (deltaPd === null) {
      explanation.push('Capped at Close Fit because PD is missing on one or both sides.');
    } else {
      explanation.push(`Within Close Fit caps, outside ${preset.label} exact limits — verify comfort or fit new lenses.`);
    }
  } else {
    explanation.push(`Outside Close Fit limits (${closeDisqualifiers.join('; ')}) — recommended for Frame Reuse (fit fresh lenses locally).`);
  }

  return {
    listing,
    score: rawScore,
    tier,
    toleranceUsed: tolerance,
    deltaRightSph: drSph,
    deltaLeftSph: dlSph,
    deltaRightCyl: drCyl,
    deltaLeftCyl: dlCyl,
    deltaRightAxis: drAxis,
    deltaLeftAxis: dlAxis,
    deltaPd,
    deltaAdd,
    missingMeasurements,
    explanation,
    medicalWarning,
    savingsPct,
  };
}

export interface MatchQuery {
  rightEye: EyePower;
  leftEye: EyePower;
  pdMm: number | null;
  addPower?: number | null;
  tolerance?: MatchTolerance;
  preferredSize: FrameSize | 'Any';
  maxBudgetInr: number;
  search?: string;
  city?: string;
  condition?: string;
  frameStyle?: string;
  tierFilter?: string;
  frameOnlyMode?: boolean;
  hideSamples?: boolean;
  onlyWishlisted?: boolean;
  wishlistIds?: string[];
  includeSold?: boolean;
  sortBy?: 'best' | 'price_asc' | 'savings_desc' | 'newest';
}

export function findMatches(listings: GlassesListing[], query: MatchQuery): MatchResult[] {
  const q = (query.search ?? '').trim().toLowerCase();
  const wish = new Set(query.wishlistIds ?? []);
  const tol = query.tolerance ?? 'standard';
  const qAdd = query.addPower ?? null;

  const results = listings
    .filter((l) => (query.includeSold ? true : !l.sold))
    .filter((l) => (query.hideSamples ? Boolean(l.isCloud) : true))
    .filter((l) => query.preferredSize === 'Any' || l.frameSize === query.preferredSize)
    .filter((l) => l.askingPriceInr <= query.maxBudgetInr)
    .filter((l) => !query.city || query.city === 'All' || l.city === query.city)
    .filter((l) => !query.condition || query.condition === 'All' || l.condition === query.condition)
    .filter((l) => !query.frameStyle || query.frameStyle === 'All' || l.frameStyle === query.frameStyle)
    .filter((l) => !query.onlyWishlisted || wish.has(l.id))
    .filter((l) => {
      if (!q) return true;
      const hay = `${l.title} ${l.brand ?? ''} ${l.city} ${l.sellerAlias} ${l.frameStyle} ${l.notes}`.toLowerCase();
      return hay.includes(q);
    })
    .map((l) => scorePrescriptionMatch(query.rightEye, query.leftEye, query.pdMm, l, qAdd, tol))
    .filter((m) => !query.tierFilter || query.tierFilter === 'All' || m.tier === query.tierFilter);

  const sortBy = query.frameOnlyMode ? (query.sortBy === 'best' ? 'price_asc' : query.sortBy) : query.sortBy;
  const rank = { 'Exact Match': 3, 'Close Fit': 2, 'Frame Reuse': 1 };

  return results.sort((a, b) => {
    switch (sortBy ?? 'best') {
      case 'price_asc':
        return a.listing.askingPriceInr - b.listing.askingPriceInr;
      case 'savings_desc':
        return b.savingsPct - a.savingsPct || a.listing.askingPriceInr - b.listing.askingPriceInr;
      case 'newest':
        return b.listing.createdAt.localeCompare(a.listing.createdAt);
      default:
        return rank[b.tier] - rank[a.tier] || b.score - a.score || a.listing.askingPriceInr - b.listing.askingPriceInr;
    }
  });
}

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
  }
  return `${prefix}-${Date.now().toString(36).slice(-5).toUpperCase()}`;
}

export interface ListingInput {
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
  notes?: string;
}

function validateListingInput(input: ListingInput): { ok: true; clean: ListingInput } | { ok: false; error: string } {
  const title = sanitizeText(input.title, 60);
  const brand = sanitizeText(input.brand ?? '', 40);
  const sellerAlias = sanitizeText(input.sellerAlias, 40).replace(/^@/, '');
  const city = sanitizeText(input.city, 40);
  const notes = sanitizeText(input.notes ?? '', 240);
  if (title.length < 3) return { ok: false, error: 'Listing title must be at least 3 characters.' };
  if (sellerAlias.length < 2) return { ok: false, error: 'Seller handle/alias must be at least 2 characters.' };
  if (city.length < 2) return { ok: false, error: 'Enter your city for local pickup/shipping.' };

  const rEye = validateEyePower('Right (R)', input.rightEye);
  if (!rEye.ok || !rEye.value) return { ok: false, error: rEye.error ?? 'Invalid right eye power.' };
  const lEye = validateEyePower('Left (L)', input.leftEye);
  if (!lEye.ok || !lEye.value) return { ok: false, error: lEye.error ?? 'Invalid left eye power.' };
  const pd = validateOptionalPd(input.pdMm);
  if (!pd.ok) return { ok: false, error: pd.error ?? 'Invalid PD.' };
  const addP = validateOptionalAdd(input.addPower);
  if (!addP.ok) return { ok: false, error: addP.error ?? 'Invalid ADD power.' };
  const retail = validatePriceInr('Original retail price', input.retailPriceInr);
  if (!retail.ok || retail.value === undefined) return { ok: false, error: retail.error ?? 'Invalid retail price.' };
  const asking = validatePriceInr('Asking price', input.askingPriceInr);
  if (!asking.ok || asking.value === undefined) return { ok: false, error: asking.error ?? 'Invalid asking price.' };
  if (asking.value > retail.value) return { ok: false, error: 'Asking price should not exceed original retail price.' };
  if (!validateSafeImageDataUrl(input.photoDataUrl)) {
    return { ok: false, error: 'Unsupported image format or file too large (max ~1.5 MB PNG/JPG/WebP).' };
  }
  return {
    ok: true,
    clean: {
      ...input,
      title,
      brand,
      sellerAlias,
      city,
      rightEye: rEye.value,
      leftEye: lEye.value,
      pdMm: pd.value ?? null,
      addPower: addP.value ?? null,
      retailPriceInr: retail.value,
      askingPriceInr: asking.value,
      notes,
    },
  };
}

export function addListing(
  state: AppState,
  input: ListingInput,
): { state: AppState; listing?: GlassesListing; matchedAlerts: BuyerAlert[]; error?: string } {
  const checked = validateListingInput(input);
  if (!checked.ok) return { state, matchedAlerts: [], error: checked.error };
  const c = checked.clean;
  const listing: GlassesListing = {
    id: makeId('LS'),
    createdAt: new Date().toISOString(),
    title: c.title,
    ...(c.brand ? { brand: c.brand } : {}),
    sellerAlias: c.sellerAlias,
    city: c.city,
    rightEye: c.rightEye,
    leftEye: c.leftEye,
    pdMm: c.pdMm,
    addPower: c.addPower,
    condition: c.condition,
    frameSize: c.frameSize,
    frameStyle: c.frameStyle,
    retailPriceInr: c.retailPriceInr,
    askingPriceInr: c.askingPriceInr,
    photoDataUrl: c.photoDataUrl,
    notes: c.notes ?? '',
    sold: false,
  };

  const matchedAlerts = state.alerts.filter((alert) => {
    if (alert.preferredSize !== 'Any' && alert.preferredSize !== listing.frameSize) return false;
    if (listing.askingPriceInr > alert.maxBudgetInr) return false;
    const m = scorePrescriptionMatch(alert.rightEye, alert.leftEye, alert.pdMm, listing);
    return m.tier === 'Exact Match' || m.tier === 'Close Fit';
  });

  return {
    state: { ...state, listings: [listing, ...state.listings].slice(0, 100) },
    listing,
    matchedAlerts,
  };
}

export function updateListing(
  state: AppState,
  listingId: string,
  input: ListingInput,
): { state: AppState; listing?: GlassesListing; error?: string } {
  const existing = state.listings.find((l) => l.id === listingId);
  if (!existing) return { state, error: 'Listing not found.' };
  const checked = validateListingInput(input);
  if (!checked.ok) return { state, error: checked.error };
  const c = checked.clean;
  const updated: GlassesListing = {
    ...existing,
    ...c,
    notes: c.notes ?? '',
  };
  return {
    state: {
      ...state,
      listings: state.listings.map((l) => (l.id === listingId ? updated : l)),
    },
    listing: updated,
  };
}

export function deleteListing(state: AppState, listingId: string): AppState {
  return {
    ...state,
    listings: state.listings.filter((l) => l.id !== listingId),
    wishlistIds: state.wishlistIds.filter((id) => id !== listingId),
  };
}

export function toggleListingSold(state: AppState, listingId: string): AppState {
  return {
    ...state,
    listings: state.listings.map((l) => (l.id === listingId ? { ...l, sold: !l.sold } : l)),
  };
}

export function toggleWishlist(state: AppState, listingId: string): AppState {
  const has = state.wishlistIds.includes(listingId);
  return {
    ...state,
    wishlistIds: has ? state.wishlistIds.filter((id) => id !== listingId) : [...state.wishlistIds, listingId],
  };
}

export function createDeal(
  state: AppState,
  listing: GlassesListing,
  buyerAlias: string,
  matchTier: string,
  shippingMethod: ShippingMethod = 'optometrist_pickup',
): { state: AppState; deal?: ExchangeDeal; error?: string } {
  const buyer = sanitizeText(buyerAlias, 40).replace(/^@/, '');
  if (buyer.length < 2) return { state, error: 'Enter your buyer name/alias (at least 2 characters).' };
  if (listing.sold) return { state, error: 'This listing is already marked sold.' };

  const duplicate = state.deals.find(
    (d) =>
      d.listingId === listing.id &&
      d.buyerAlias.toLowerCase() === buyer.toLowerCase() &&
      d.status !== 'cancelled' &&
      d.status !== 'completed',
  );
  if (duplicate) {
    return { state, error: `Active exchange request ${duplicate.id} already exists for this pair.` };
  }

  const cut = calculatePlatformCut(listing.askingPriceInr);
  const shipCost = SHIPPING_OPTIONS[shippingMethod].costInr;
  const nowIso = new Date().toISOString();
  const deal: ExchangeDeal = {
    id: makeId('DEAL'),
    createdAt: nowIso,
    listingId: listing.id,
    listingTitle: listing.title,
    buyerAlias: buyer,
    sellerAlias: listing.sellerAlias,
    city: listing.city,
    salePriceInr: listing.askingPriceInr,
    retailPriceInr: listing.retailPriceInr,
    shippingMethod,
    shippingCostInr: shipCost,
    totalBuyerPaysInr: listing.askingPriceInr + shipCost,
    platformCutInr: cut.commissionInr,
    sellerPayoutInr: cut.sellerPayoutInr,
    matchTier,
    status: 'requested',
    checklist: defaultChecklist(),
    timeline: [
      {
        at: nowIso,
        actor: buyer,
        note: `Requested via ${SHIPPING_OPTIONS[shippingMethod].label} (no live escrow/payment).`,
      },
    ],
    messages: [
      {
        id: makeId('MSG'),
        senderAlias: buyer,
        text: `Requested ${listing.title} via ${SHIPPING_OPTIONS[shippingMethod].label}. Ready to coordinate optometrist verification.`,
        createdAt: nowIso,
      },
    ],
  };
  return {
    state: { ...state, deals: [deal, ...state.deals].slice(0, 100) },
    deal,
  };
}

export function toggleDealChecklistItem(
  state: AppState,
  dealId: string,
  key: keyof OptometristChecklist,
): AppState {
  return {
    ...state,
    deals: state.deals.map((d) =>
      d.id === dealId ? { ...d, checklist: { ...d.checklist, [key]: !d.checklist[key] } } : d,
    ),
  };
}

export function addDealMessage(
  state: AppState,
  dealId: string,
  senderAlias: string,
  rawText: string,
): { state: AppState; error?: string } {
  const target = state.deals.find((d) => d.id === dealId);
  if (!target) return { state, error: 'Exchange not found.' };
  if (target.status === 'cancelled' || target.status === 'completed') {
    return { state, error: 'This exchange is closed — new messages are disabled.' };
  }
  const text = sanitizeText(rawText, 300);
  if (text.length < 2) return { state, error: 'Message must be at least 2 characters.' };
  const sender = sanitizeText(senderAlias, 40).replace(/^@/, '') || 'user';
  const msg: DealMessage = {
    id: makeId('MSG'),
    senderAlias: sender,
    text,
    createdAt: new Date().toISOString(),
  };
  return {
    state: {
      ...state,
      deals: state.deals.map((d) =>
        d.id === dealId ? { ...d, messages: [...d.messages, msg].slice(-80) } : d,
      ),
    },
  };
}

export function advanceDealStatus(state: AppState, dealId: string, actor?: string): AppState {
  const nowIso = new Date().toISOString();
  const nextDeals = state.deals.map((d) => {
    if (d.id !== dealId || d.status === 'cancelled' || d.status === 'completed' || d.status === 'disputed') return d;
    const idx = DEAL_FLOW.indexOf(d.status);
    const next = idx >= 0 && idx < DEAL_FLOW.length - 1 ? DEAL_FLOW[idx + 1] : d.status;
    if (next === d.status) return d;
    const timeline = [...(d.timeline ?? []), { at: nowIso, actor: actor || 'user', note: `Moved to ${DEAL_LABELS[next]}` }];
    return { ...d, status: next, timeline };
  });
  const completedIds = new Set(nextDeals.filter((d) => d.status === 'completed').map((d) => d.listingId));
  return {
    ...state,
    deals: nextDeals,
    listings: state.listings.map((l) => (completedIds.has(l.id) ? { ...l, sold: true } : l)),
  };
}

export function cancelDeal(state: AppState, dealId: string, reason = 'Cancelled by participant', actor = 'user'): AppState {
  const cleanReason = sanitizeText(reason, 160) || 'Cancelled by participant';
  const nowIso = new Date().toISOString();
  return {
    ...state,
    deals: state.deals.map((d) => {
      if (d.id !== dealId || d.status === 'completed' || d.status === 'cancelled' || d.status === 'disputed') return d;
      const timeline = [...(d.timeline ?? []), { at: nowIso, actor, note: `Cancelled: ${cleanReason}` }];
      return { ...d, status: 'cancelled', cancelReason: cleanReason, timeline };
    }),
  };
}

export function flagDealDispute(state: AppState, dealId: string, reason: string, actor = 'user'): AppState {
  const cleanReason = sanitizeText(reason, 200) || 'Issue reported — manual resolution required';
  const nowIso = new Date().toISOString();
  return {
    ...state,
    deals: state.deals.map((d) => {
      if (
        d.id !== dealId ||
        (d.status !== 'optometrist_check' && d.status !== 'confirmed' && d.status !== 'shipped_ready')
      ) {
        return d;
      }
      const timeline = [...(d.timeline ?? []), { at: nowIso, actor, note: `Disputed (no live escrow/refund): ${cleanReason}` }];
      return { ...d, status: 'disputed', disputeReason: cleanReason, timeline };
    }),
  };
}

export function formatDealReceiptText(deal: ExchangeDeal, listing?: GlassesListing): string {
  const lines = [
    '========================================',
    '  LENSSWAP INDIA — EXCHANGE RECORD',
    '========================================',
    `Deal ID        : ${deal.id}`,
    `Created At     : ${deal.createdAt}`,
    `Mode           : ${deal.isCloud ? 'Cloud Record (no live payment/escrow)' : 'Local Demo Record'}`,
    `Status         : ${DEAL_LABELS[deal.status]}`,
    `Pair           : ${deal.listingTitle} (${deal.listingId})`,
    `Match Tier     : ${deal.matchTier}`,
    `Buyer          : @${deal.buyerAlias}`,
    `Seller         : @${deal.sellerAlias} (${deal.city})`,
  ];
  if (deal.cancelReason) lines.push(`Cancel Reason  : ${deal.cancelReason}`);
  if (deal.disputeReason) lines.push(`Dispute Reason : ${deal.disputeReason}`);
  if (listing) {
    lines.push(
      `Right Eye (R)  : SPH ${formatDiopter(listing.rightEye.sph)} | CYL ${formatDiopter(listing.rightEye.cyl)} | AXIS ${listing.rightEye.axis}°`,
      `Left Eye (L)   : SPH ${formatDiopter(listing.leftEye.sph)} | CYL ${formatDiopter(listing.leftEye.cyl)} | AXIS ${listing.leftEye.axis}°`,
      `PD / ADD       : ${listing.pdMm ?? 'N/A'} mm / ${listing.addPower !== null ? formatDiopter(listing.addPower) : 'N/A'}`,
    );
  }
  lines.push(
    '----------------------------------------',
    `Gross Price    : ${formatInr(deal.salePriceInr)} (Retail: ${formatInr(deal.retailPriceInr)})`,
    `Platform Fee   : ${formatInr(deal.platformCutInr)} (10% planned commission)`,
    `Seller Net     : ${formatInr(deal.sellerPayoutInr)}`,
    `Shipping Est.  : ${SHIPPING_OPTIONS[deal.shippingMethod].label} (${formatInr(deal.shippingCostInr)})`,
    `Buyer Total    : ${formatInr(deal.totalBuyerPaysInr)}`,
    '----------------------------------------',
    'Optometrist Verification Checklist:',
    `  [${deal.checklist.powerChecked ? 'x' : ' '}] Lensometer power checked`,
    `  [${deal.checklist.pdAligned ? 'x' : ' '}] PD optical alignment verified`,
    `  [${deal.checklist.frameInspected ? 'x' : ' '}] Frame hinges & screws inspected`,
    `  [${deal.checklist.sanitized ? 'x' : ' '}] Frame & nose pads sanitized`,
    '========================================',
    'IMPORTANT: Payments, escrow, and automated refunds are NOT live yet.',
    'Always verify prescription lenses with a licensed optometrist before daily wear.',
  );
  return lines.join('\n') + '\n';
}

function csvCell(val: string | number): string {
  let s = String(val);
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  return `"${s.replace(/"/g, '""')}"`;
}

export function dealsToCsv(deals: ExchangeDeal[]): string {
  const header = [
    'deal_id',
    'created_at',
    'status',
    'listing_id',
    'listing_title',
    'buyer',
    'seller',
    'city',
    'sale_price_inr',
    'shipping_inr',
    'buyer_total_inr',
    'platform_cut_inr',
    'seller_payout_inr',
    'match_tier',
  ].join(',');
  const rows = deals.map((d) =>
    [
      d.id,
      d.createdAt,
      d.status,
      d.listingId,
      d.listingTitle,
      d.buyerAlias,
      d.sellerAlias,
      d.city,
      d.salePriceInr,
      d.shippingCostInr,
      d.totalBuyerPaysInr,
      d.platformCutInr,
      d.sellerPayoutInr,
      d.matchTier,
    ]
      .map(csvCell)
      .join(','),
  );
  return [header, ...rows].join('\n') + '\n';
}

export function parseListingDeepLink(hash: string): string | null {
  const match = /^#listing=([A-Za-z0-9_-]{3,32})$/.exec((hash || '').trim());
  return match ? match[1] : null;
}
