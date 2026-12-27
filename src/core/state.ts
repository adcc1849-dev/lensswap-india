import {
  BuyerAlert,
  GlassesListing,
  PLATFORM_COMMISSION_RATE,
  SAMPLE_ALERTS,
  SAMPLE_LISTINGS,
  SHIPPING_OPTIONS,
  ShippingMethod,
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
  | 'cancelled';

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
  shippingMethod: ShippingMethod;
  shippingCostInr: number;
  totalBuyerPaysInr: number;
  platformCutInr: number;
  sellerPayoutInr: number;
  matchTier: string;
  status: DealStatus;
  checklist: OptometristChecklist;
  messages: DealMessage[];
  buyerId?: string;
  sellerId?: string;
  isCloud?: boolean;
}

export interface MatchResult {
  listing: GlassesListing;
  score: number;
  tier: 'Exact Match' | 'Close Fit' | 'Frame Reuse';
  deltaRightSph: number;
  deltaLeftSph: number;
  deltaRightCyl: number;
  deltaLeftCyl: number;
  deltaRightAxis: number;
  deltaLeftAxis: number;
  deltaPd: number | null;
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

export function createDefaultState(): AppState {
  const cut = calculatePlatformCut(950);
  return {
    version: 2,
    theme: 'dark',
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
        messages: [
          {
            id: 'MSG-1',
            senderAlias: 'aarav_blr',
            text: 'Hi! Frame comes with the original hard case. Happy to meet at Indiranagar Optical Care.',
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
): MatchResult {
  const drSph = Math.abs(queryRight.sph - listing.rightEye.sph);
  const dlSph = Math.abs(queryLeft.sph - listing.leftEye.sph);
  const drCyl = Math.abs(queryRight.cyl - listing.rightEye.cyl);
  const dlCyl = Math.abs(queryLeft.cyl - listing.leftEye.cyl);
  const drAxis =
    listing.rightEye.cyl === 0 && queryRight.cyl === 0
      ? 0
      : Math.min(Math.abs(queryRight.axis - listing.rightEye.axis), 180 - Math.abs(queryRight.axis - listing.rightEye.axis));
  const dlAxis =
    listing.leftEye.cyl === 0 && queryLeft.cyl === 0
      ? 0
      : Math.min(Math.abs(queryLeft.axis - listing.leftEye.axis), 180 - Math.abs(queryLeft.axis - listing.leftEye.axis));
  const deltaPd = queryPd !== null && listing.pdMm !== null ? Math.abs(queryPd - listing.pdMm) : null;

  const penalty = (drSph + dlSph) * 30 + (drCyl + dlCyl) * 28 + (drAxis + dlAxis) * 0.4 + (deltaPd !== null ? deltaPd * 4 : 0);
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
    deltaRightAxis: Math.round(drAxis),
    deltaLeftAxis: Math.round(dlAxis),
    deltaPd: deltaPd !== null ? Math.round(deltaPd * 10) / 10 : null,
    savingsPct,
  };
}

export interface MatchQuery {
  rightEye: EyePower;
  leftEye: EyePower;
  pdMm: number | null;
  preferredSize: FrameSize | 'Any';
  maxBudgetInr: number;
  search?: string;
  city?: string;
  condition?: string;
  frameStyle?: string;
  tierFilter?: string;
  frameOnlyMode?: boolean;
  onlyWishlisted?: boolean;
  wishlistIds?: string[];
  includeSold?: boolean;
  sortBy?: 'best' | 'price_asc' | 'savings_desc' | 'newest';
}

export function findMatches(listings: GlassesListing[], query: MatchQuery): MatchResult[] {
  const q = (query.search ?? '').trim().toLowerCase();
  const wish = new Set(query.wishlistIds ?? []);

  const results = listings
    .filter((l) => (query.includeSold ? true : !l.sold))
    .filter((l) => query.preferredSize === 'Any' || l.frameSize === query.preferredSize)
    .filter((l) => l.askingPriceInr <= query.maxBudgetInr)
    .filter((l) => !query.city || query.city === 'All' || l.city === query.city)
    .filter((l) => !query.condition || query.condition === 'All' || l.condition === query.condition)
    .filter((l) => !query.frameStyle || query.frameStyle === 'All' || l.frameStyle === query.frameStyle)
    .filter((l) => !query.onlyWishlisted || wish.has(l.id))
    .filter((l) => {
      if (!q) return true;
      const hay = `${l.title} ${l.city} ${l.sellerAlias} ${l.frameStyle} ${l.notes}`.toLowerCase();
      return hay.includes(q);
    })
    .map((l) => scorePrescriptionMatch(query.rightEye, query.leftEye, query.pdMm, l))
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
  const sellerAlias = sanitizeText(input.sellerAlias, 32).replace(/^@/, '');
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
  const buyer = sanitizeText(buyerAlias, 32).replace(/^@/, '');
  if (buyer.length < 2) return { state, error: 'Enter your buyer name/alias (at least 2 characters).' };
  const cut = calculatePlatformCut(listing.askingPriceInr);
  const shipCost = SHIPPING_OPTIONS[shippingMethod].costInr;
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
    shippingMethod,
    shippingCostInr: shipCost,
    totalBuyerPaysInr: listing.askingPriceInr + shipCost,
    platformCutInr: cut.commissionInr,
    sellerPayoutInr: cut.sellerPayoutInr,
    matchTier,
    status: 'requested',
    checklist: defaultChecklist(),
    messages: [
      {
        id: makeId('MSG'),
        senderAlias: buyer,
        text: `Requested ${listing.title} via ${SHIPPING_OPTIONS[shippingMethod].label}. Ready to coordinate optometrist verification.`,
        createdAt: new Date().toISOString(),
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
  const text = sanitizeText(rawText, 300);
  if (text.length < 2) return { state, error: 'Message must be at least 2 characters.' };
  const sender = sanitizeText(senderAlias, 32).replace(/^@/, '') || 'user';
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

export function formatDealReceiptText(deal: ExchangeDeal, listing?: GlassesListing): string {
  const lines = [
    '========================================',
    '  LENSSWAP INDIA — DEAL RECEIPT (DEMO)',
    '========================================',
    `Deal ID        : ${deal.id}`,
    `Created At     : ${deal.createdAt}`,
    `Status         : ${DEAL_LABELS[deal.status]}`,
    `Pair           : ${deal.listingTitle} (${deal.listingId})`,
    `Match Tier     : ${deal.matchTier}`,
    `Buyer          : @${deal.buyerAlias}`,
    `Seller         : @${deal.sellerAlias} (${deal.city})`,
  ];
  if (listing) {
    lines.push(
      `Right Eye (R)  : SPH ${formatDiopter(listing.rightEye.sph)} | CYL ${formatDiopter(listing.rightEye.cyl)} | AXIS ${listing.rightEye.axis}°`,
      `Left Eye (L)   : SPH ${formatDiopter(listing.leftEye.sph)} | CYL ${formatDiopter(listing.leftEye.cyl)} | AXIS ${listing.leftEye.axis}°`,
      `PD / ADD       : ${listing.pdMm ?? 'N/A'} mm / ${listing.addPower !== null ? formatDiopter(listing.addPower) : 'N/A'}`,
    );
  }
  lines.push(
    '----------------------------------------',
    `Item Price     : ${formatInr(deal.salePriceInr)} (Retail: ${formatInr(deal.retailPriceInr)})`,
    `Shipping       : ${SHIPPING_OPTIONS[deal.shippingMethod].label} (${formatInr(deal.shippingCostInr)})`,
    `Buyer Total    : ${formatInr(deal.totalBuyerPaysInr)}`,
    `Platform Cut   : ${formatInr(deal.platformCutInr)} (10%)`,
    `Seller Payout  : ${formatInr(deal.sellerPayoutInr)}`,
    '----------------------------------------',
    'Optometrist Verification Checklist:',
    `  [${deal.checklist.powerChecked ? 'x' : ' '}] Lensometer power checked`,
    `  [${deal.checklist.pdAligned ? 'x' : ' '}] PD optical alignment verified`,
    `  [${deal.checklist.frameInspected ? 'x' : ' '}] Frame hinges & screws inspected`,
    `  [${deal.checklist.sanitized ? 'x' : ' '}] Frame & nose pads sanitized`,
    '========================================',
    'NOTE: Local browser demo receipt only. Always verify lenses with a licensed optometrist.',
  );
  return lines.join('\n') + '\n';
}

function csvCell(val: string | number): string {
  const s = String(val).replace(/"/g, '""');
  return `"${s}"`;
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
