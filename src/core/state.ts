import { BuyerAlert, GlassesListing, PLATFORM_COMMISSION_RATE, SAMPLE_ALERTS, SAMPLE_LISTINGS } from './data';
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

export type DealStatus = 'requested' | 'optometrist_check' | 'confirmed' | 'completed' | 'cancelled';

export const DEAL_FLOW: DealStatus[] = ['requested', 'optometrist_check', 'confirmed', 'completed'];

export const DEAL_LABELS: Record<DealStatus, string> = {
  requested: 'Requested',
  optometrist_check: 'Optometrist Check',
  confirmed: 'Confirmed',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

export interface ExchangeDeal {
  id: string;
  createdAt: string;
  listingId: string;
  listingTitle: string;
  buyerAlias: string;
  sellerAlias: string;
  city: string;
  salePriceInr: number;
  retailPriceInr: number;
  platformCutInr: number;
  sellerPayoutInr: number;
  matchTier: string;
  status: DealStatus;
}

export interface MatchResult {
  listing: GlassesListing;
  score: number;
  tier: 'Exact Match' | 'Close Fit' | 'Frame Reuse';
  deltaRightSph: number;
  deltaLeftSph: number;
  deltaRightCyl: number;
  deltaLeftCyl: number;
  deltaPd: number | null;
  savingsPct: number;
}

export interface AppState {
  version: 1;
  theme: 'dark' | 'light';
  listings: GlassesListing[];
  alerts: BuyerAlert[];
  deals: ExchangeDeal[];
}

export function createDefaultState(): AppState {
  return {
    version: 1,
    theme: 'dark',
    listings: [...SAMPLE_LISTINGS],
    alerts: [...SAMPLE_ALERTS],
    deals: [
      {
        id: 'DEAL-DEMO-1',
        createdAt: '2026-12-25T11:00:00.000Z',
        listingId: 'LS-101',
        listingTitle: 'Matte Black Everyday Frame',
        buyerAlias: 'kiran_mum',
        sellerAlias: 'aarav_blr',
        city: 'Bengaluru',
        salePriceInr: 950,
        retailPriceInr: 3000,
        platformCutInr: calculatePlatformCut(950).commissionInr,
        sellerPayoutInr: calculatePlatformCut(950).sellerPayoutInr,
        matchTier: 'Exact Match',
        status: 'optometrist_check',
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
): MatchResult {
  const drSph = Math.abs(queryRight.sph - listing.rightEye.sph);
  const dlSph = Math.abs(queryLeft.sph - listing.leftEye.sph);
  const drCyl = Math.abs(queryRight.cyl - listing.rightEye.cyl);
  const dlCyl = Math.abs(queryLeft.cyl - listing.leftEye.cyl);
  const drAxis = listing.rightEye.cyl === 0 && queryRight.cyl === 0 ? 0 : Math.min(Math.abs(queryRight.axis - listing.rightEye.axis), 180 - Math.abs(queryRight.axis - listing.rightEye.axis));
  const dlAxis = listing.leftEye.cyl === 0 && queryLeft.cyl === 0 ? 0 : Math.min(Math.abs(queryLeft.axis - listing.leftEye.axis), 180 - Math.abs(queryLeft.axis - listing.leftEye.axis));
  const deltaPd = queryPd !== null && listing.pdMm !== null ? Math.abs(queryPd - listing.pdMm) : null;

  const penalty =
    (drSph + dlSph) * 30 +
    (drCyl + dlCyl) * 28 +
    (drAxis + dlAxis) * 0.4 +
    (deltaPd !== null ? deltaPd * 4 : 0);

  const rawScore = Math.max(0, Math.min(100, Math.round(100 - penalty)));
  let tier: MatchResult['tier'] = 'Frame Reuse';
  if (
    listing.condition !== 'Frame Only' &&
    drSph === 0 &&
    dlSph === 0 &&
    drCyl <= 0.25 &&
    dlCyl <= 0.25 &&
    drAxis <= 10 &&
    dlAxis <= 10 &&
    (deltaPd === null || deltaPd <= 1.5)
  ) {
    tier = 'Exact Match';
  } else if (listing.condition !== 'Frame Only' && drSph <= 0.5 && dlSph <= 0.5 && drCyl <= 0.5 && dlCyl <= 0.5) {
    tier = 'Close Fit';
  }

  const savingsPct =
    listing.retailPriceInr > 0
      ? Math.max(0, Math.round(((listing.retailPriceInr - listing.askingPriceInr) / listing.retailPriceInr) * 100))
      : 0;

  return {
    listing,
    score: listing.condition === 'Frame Only' ? Math.min(rawScore, 60) : rawScore,
    tier,
    deltaRightSph: Math.round(drSph * 100) / 100,
    deltaLeftSph: Math.round(dlSph * 100) / 100,
    deltaRightCyl: Math.round(drCyl * 100) / 100,
    deltaLeftCyl: Math.round(dlCyl * 100) / 100,
    deltaPd: deltaPd !== null ? Math.round(deltaPd * 10) / 10 : null,
    savingsPct,
  };
}

export function findMatches(
  listings: GlassesListing[],
  query: {
    rightEye: EyePower;
    leftEye: EyePower;
    pdMm: number | null;
    preferredSize: FrameSize | 'Any';
    maxBudgetInr: number;
  },
): MatchResult[] {
  return listings
    .filter((l) => !l.sold)
    .filter((l) => query.preferredSize === 'Any' || l.frameSize === query.preferredSize)
    .filter((l) => l.askingPriceInr <= query.maxBudgetInr)
    .map((l) => scorePrescriptionMatch(query.rightEye, query.leftEye, query.pdMm, l))
    .sort((a, b) => {
      const rank = { 'Exact Match': 3, 'Close Fit': 2, 'Frame Reuse': 1 };
      return rank[b.tier] - rank[a.tier] || b.score - a.score || a.listing.askingPriceInr - b.listing.askingPriceInr;
    });
}

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
  }
  return `${prefix}-${Date.now().toString(36).slice(-5).toUpperCase()}`;
}

export function addListing(
  state: AppState,
  input: {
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
  },
): { state: AppState; listing?: GlassesListing; matchedAlerts: BuyerAlert[]; error?: string } {
  const title = sanitizeText(input.title, 60);
  const sellerAlias = sanitizeText(input.sellerAlias, 32).replace(/^@/, '');
  const city = sanitizeText(input.city, 40);
  if (title.length < 3) return { state, matchedAlerts: [], error: 'Listing title must be at least 3 characters.' };
  if (sellerAlias.length < 2) return { state, matchedAlerts: [], error: 'Seller handle/alias must be at least 2 characters.' };
  if (city.length < 2) return { state, matchedAlerts: [], error: 'Enter your city for local pickup/shipping.' };

  const rEye = validateEyePower('Right (R)', input.rightEye);
  if (!rEye.ok || !rEye.value) return { state, matchedAlerts: [], error: rEye.error };
  const lEye = validateEyePower('Left (L)', input.leftEye);
  if (!lEye.ok || !lEye.value) return { state, matchedAlerts: [], error: lEye.error };
  const pd = validateOptionalPd(input.pdMm);
  if (!pd.ok) return { state, matchedAlerts: [], error: pd.error };
  const addP = validateOptionalAdd(input.addPower);
  if (!addP.ok) return { state, matchedAlerts: [], error: addP.error };
  const retail = validatePriceInr('Original retail price', input.retailPriceInr);
  if (!retail.ok || retail.value === undefined) return { state, matchedAlerts: [], error: retail.error };
  const asking = validatePriceInr('Asking price', input.askingPriceInr);
  if (!asking.ok || asking.value === undefined) return { state, matchedAlerts: [], error: asking.error };
  if (asking.value > retail.value) {
    return { state, matchedAlerts: [], error: 'Asking price should not exceed original retail price.' };
  }
  if (!validateSafeImageDataUrl(input.photoDataUrl)) {
    return { state, matchedAlerts: [], error: 'Unsupported image format or file too large (max ~1.5 MB PNG/JPG/WebP).' };
  }

  const listing: GlassesListing = {
    id: makeId('LS'),
    createdAt: new Date().toISOString(),
    title,
    sellerAlias,
    city,
    rightEye: rEye.value,
    leftEye: lEye.value,
    pdMm: pd.value ?? null,
    addPower: addP.value ?? null,
    condition: input.condition,
    frameSize: input.frameSize,
    frameStyle: input.frameStyle,
    retailPriceInr: retail.value,
    askingPriceInr: asking.value,
    photoDataUrl: input.photoDataUrl,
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

export function createDeal(
  state: AppState,
  listing: GlassesListing,
  buyerAlias: string,
  matchTier: string,
): { state: AppState; deal?: ExchangeDeal; error?: string } {
  const buyer = sanitizeText(buyerAlias, 32).replace(/^@/, '');
  if (buyer.length < 2) return { state, error: 'Enter your buyer name/alias (at least 2 characters).' };
  const cut = calculatePlatformCut(listing.askingPriceInr);
  const deal: ExchangeDeal = {
    id: makeId('DEAL'),
    createdAt: new Date().toISOString(),
    listingId: listing.id,
    listingTitle: listing.title,
    buyerAlias: buyer,
    sellerAlias: listing.sellerAlias,
    city: listing.city,
    salePriceInr: listing.askingPriceInr,
    retailPriceInr: listing.retailPriceInr,
    platformCutInr: cut.commissionInr,
    sellerPayoutInr: cut.sellerPayoutInr,
    matchTier,
    status: 'requested',
  };
  return {
    state: { ...state, deals: [deal, ...state.deals].slice(0, 100) },
    deal,
  };
}

export function advanceDealStatus(state: AppState, dealId: string): AppState {
  const nextDeals = state.deals.map((d) => {
    if (d.id !== dealId || d.status === 'cancelled' || d.status === 'completed') return d;
    const idx = DEAL_FLOW.indexOf(d.status);
    const next = idx >= 0 && idx < DEAL_FLOW.length - 1 ? DEAL_FLOW[idx + 1] : d.status;
    return { ...d, status: next };
  });
  const completedIds = new Set(nextDeals.filter((d) => d.status === 'completed').map((d) => d.listingId));
  return {
    ...state,
    deals: nextDeals,
    listings: state.listings.map((l) => (completedIds.has(l.id) ? { ...l, sold: true } : l)),
  };
}

export function cancelDeal(state: AppState, dealId: string): AppState {
  return {
    ...state,
    deals: state.deals.map((d) => (d.id === dealId && d.status !== 'completed' ? { ...d, status: 'cancelled' } : d)),
  };
}
