import { describe, expect, it } from 'vitest';
import { SAMPLE_LISTINGS } from '../../src/core/data';
import {
  addDealMessage,
  addListing,
  advanceDealStatus,
  calculatePlatformCut,
  cancelDeal,
  createDeal,
  createDefaultState,
  dealsToCsv,
  deleteListing,
  findMatches,
  flagDealDispute,
  formatDealReceiptText,
  parseListingDeepLink,
  scorePrescriptionMatch,
  toggleDealChecklistItem,
  toggleListingSold,
  toggleWishlist,
  updateListing,
} from '../../src/core/state';
import { validateEyePower, validateOptionalPd, validateSafeImageDataUrl } from '../../src/core/validation';

describe('optical validation', () => {
  it('validates eye power ranges, PD, and image URLs', () => {
    expect(validateEyePower('R', { sph: -1.25, cyl: -0.5, axis: 180 }).ok).toBe(true);
    expect(validateEyePower('R', { sph: -25, cyl: 0, axis: 0 }).ok).toBe(false);
    expect(validateEyePower('L', { sph: -1, cyl: 0, axis: 200 }).ok).toBe(false);
    expect(validateOptionalPd(63).ok).toBe(true);
    expect(validateOptionalPd(30).ok).toBe(false);
    expect(validateSafeImageDataUrl(null)).toBe(true);
    expect(validateSafeImageDataUrl('javascript:alert(1)')).toBe(false);
    expect(validateSafeImageDataUrl('data:image/png;base64,iVBORw0KGgo=')).toBe(true);
  });
});

describe('matching, filtering, wishlist, and CRUD', () => {
  it('ranks exact match first, explains scores, applies tolerance presets, and warns on ADD mismatch', () => {
    const exact = scorePrescriptionMatch(
      { sph: -1.25, cyl: -0.5, axis: 180 },
      { sph: -1.25, cyl: -0.25, axis: 170 },
      63,
      SAMPLE_LISTINGS[0],
      null,
      'strict',
    );
    expect(exact.tier).toBe('Exact Match');
    expect(exact.score).toBe(100);
    expect(exact.deltaRightSph).toBe(0);
    expect(exact.explanation.length).toBeGreaterThanOrEqual(2);
    expect(exact.medicalWarning).toContain('not medical approval');

    // Slight SPH offset: Close Fit under strict, Exact Match under standard
    const offStrict = scorePrescriptionMatch(
      { sph: -1.25, cyl: -0.5, axis: 180 },
      { sph: -1.25, cyl: -0.25, axis: 175 },
      62,
      SAMPLE_LISTINGS[1],
      null,
      'strict',
    );
    const offStd = scorePrescriptionMatch(
      { sph: -1.25, cyl: -0.5, axis: 180 },
      { sph: -1.25, cyl: -0.25, axis: 175 },
      62,
      SAMPLE_LISTINGS[1],
      null,
      'standard',
    );
    expect(offStrict.tier).toBe('Close Fit');
    expect(offStd.tier).toBe('Exact Match');

    // ADD mismatch on LS-106 (+1.00 reading ADD)
    const addMismatch = scorePrescriptionMatch(
      { sph: -1.5, cyl: 0, axis: 0 },
      { sph: -1.5, cyl: 0, axis: 0 },
      64,
      SAMPLE_LISTINGS[5],
      null,
      'standard',
    );
    expect(addMismatch.deltaAdd).toBe(1);
    expect(addMismatch.explanation.some((l) => l.includes('Reading ADD mismatch'))).toBe(true);

    const byCity = findMatches(SAMPLE_LISTINGS, {
      rightEye: { sph: -1.25, cyl: -0.5, axis: 180 },
      leftEye: { sph: -1.25, cyl: -0.25, axis: 170 },
      pdMm: 63,
      preferredSize: 'Any',
      maxBudgetInr: 4000,
      city: 'Mumbai',
    });
    expect(byCity.length).toBe(1);
    expect(byCity[0].listing.city).toBe('Mumbai');

    const byFrame = findMatches(SAMPLE_LISTINGS, {
      rightEye: { sph: -1.25, cyl: -0.5, axis: 180 },
      leftEye: { sph: -1.25, cyl: -0.25, axis: 170 },
      pdMm: 63,
      preferredSize: 'Any',
      maxBudgetInr: 4000,
      frameOnlyMode: true,
      sortBy: 'best',
    });
    expect(byFrame[0].listing.askingPriceInr).toBeLessThanOrEqual(byFrame[1].listing.askingPriceInr);
  });

  it('supports brand, edit, wishlist, sold/relist, delete, and deep-link parsing', () => {
    expect(parseListingDeepLink('#listing=LS-101')).toBe('LS-101');
    expect(parseListingDeepLink('#bad')).toBeNull();

    let st = createDefaultState();
    st = toggleWishlist(st, 'LS-102');
    expect(st.wishlistIds).toContain('LS-102');

    const added = addListing(st, {
      title: 'Blue-Cut Work Glasses',
      brand: 'Lenskart Air',
      sellerAlias: 'dev_del',
      city: 'Delhi',
      rightEye: { sph: -1.25, cyl: -0.5, axis: 180 },
      leftEye: { sph: -1.25, cyl: -0.25, axis: 170 },
      pdMm: 63,
      addPower: null,
      condition: 'Like New',
      frameSize: 'Medium',
      frameStyle: 'Rectangle',
      retailPriceInr: 3000,
      askingPriceInr: 1000,
      photoDataUrl: null,
      notes: 'Includes box',
    });
    expect(added.error).toBeUndefined();
    expect(added.listing?.brand).toBe('Lenskart Air');
    expect(added.matchedAlerts.length).toBeGreaterThanOrEqual(1);
    const id = added.listing!.id;

    const brandHit = findMatches(added.state.listings, {
      rightEye: { sph: -1.25, cyl: -0.5, axis: 180 },
      leftEye: { sph: -1.25, cyl: -0.25, axis: 170 },
      pdMm: 63,
      preferredSize: 'Any',
      maxBudgetInr: 4000,
      search: 'lenskart',
    });
    expect(brandHit.some((m) => m.listing.id === id)).toBe(true);

    const updated = updateListing(added.state, id, {
      ...added.listing!,
      title: 'Blue-Cut Work Glasses v2',
      askingPriceInr: 900,
    });
    expect(updated.listing?.title).toBe('Blue-Cut Work Glasses v2');

    const toggled = toggleListingSold(updated.state, id);
    expect(toggled.listings.find((l) => l.id === id)?.sold).toBe(true);

    const deleted = deleteListing(toggled, id);
    expect(deleted.listings.some((l) => l.id === id)).toBe(false);
  });
});

describe('deals, dedup, reasons, disputes, receipts, and CSV safety', () => {
  it('blocks duplicate active deals, records cancel/dispute reasons, and escapes CSV formulas', () => {
    const base = createDefaultState();
    const res = createDeal(base, SAMPLE_LISTINGS[0], 'buyer_pune', 'Exact Match', 'insured_courier');
    expect(res.deal?.shippingCostInr).toBe(99);
    expect(res.deal?.totalBuyerPaysInr).toBe(1049);

    const dup = createDeal(res.state, SAMPLE_LISTINGS[0], 'buyer_pune', 'Exact Match', 'optometrist_pickup');
    expect(dup.error).toContain('already exists');

    let st = toggleDealChecklistItem(res.state, res.deal!.id, 'powerChecked');
    const msgRes = addDealMessage(st, res.deal!.id, 'buyer_pune', 'Can we verify at local optical shop?');
    expect(msgRes.error).toBeUndefined();
    st = msgRes.state;

    // 4 steps to completed (requested -> optometrist_check -> confirmed -> shipped_ready -> completed)
    for (let i = 0; i < 4; i += 1) st = advanceDealStatus(st, res.deal!.id, 'seller');
    const doneDeal = st.deals.find((d) => d.id === res.deal!.id)!;
    expect(doneDeal.status).toBe('completed');
    expect(doneDeal.timeline?.length).toBeGreaterThanOrEqual(5);

    const receipt = formatDealReceiptText(doneDeal, SAMPLE_LISTINGS[0]);
    expect(receipt).toContain('LENSSWAP INDIA — EXCHANGE RECORD');
    expect(receipt).toContain('Platform Fee');
    expect(receipt).toContain('NOT live yet');

    // Cancel & dispute reasons + CSV formula injection defense
    const d2 = createDeal(base, SAMPLE_LISTINGS[1], '=SUM(A1)', 'Close Fit', 'optometrist_pickup');
    const cancelled = cancelDeal(d2.state, d2.deal!.id, 'Power mismatch', '=SUM(A1)');
    expect(cancelled.deals.find((d) => d.id === d2.deal!.id)?.cancelReason).toBe('Power mismatch');
    const csv = dealsToCsv(cancelled.deals);
    expect(csv).toContain(`"'=SUM(A1)"`);

    const d3 = createDeal(base, SAMPLE_LISTINGS[2], 'rahul_m', 'Frame Reuse', 'optometrist_pickup');
    const blockedDispute = flagDealDispute(d3.state, d3.deal!.id, 'Too early', 'rahul_m');
    expect(blockedDispute.deals.find((d) => d.id === d3.deal!.id)?.status).toBe('requested');
    const activeD3 = advanceDealStatus(d3.state, d3.deal!.id, 'seller');
    const disputed = flagDealDispute(activeD3, d3.deal!.id, 'Scratched lens', 'rahul_m');
    expect(disputed.deals.find((d) => d.id === d3.deal!.id)?.status).toBe('disputed');
    expect(disputed.deals.find((d) => d.id === d3.deal!.id)?.disputeReason).toBe('Scratched lens');
  });

  it('computes 10% platform fee and seller net payout accurately', () => {
    const cut = calculatePlatformCut(1000);
    expect(cut.commissionInr).toBe(100);
    expect(cut.sellerPayoutInr).toBe(900);
  });
});
