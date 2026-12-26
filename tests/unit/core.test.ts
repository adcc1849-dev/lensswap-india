import { describe, expect, it } from 'vitest';
import { SAMPLE_LISTINGS } from '../../src/core/data';
import {
  addDealMessage,
  addListing,
  advanceDealStatus,
  calculatePlatformCut,
  createDeal,
  createDefaultState,
  dealsToCsv,
  deleteListing,
  findMatches,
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
  it('ranks exact match first and filters by city, wishlist, and frame-only sort', () => {
    const exact = scorePrescriptionMatch(
      { sph: -1.25, cyl: -0.5, axis: 180 },
      { sph: -1.25, cyl: -0.25, axis: 170 },
      63,
      SAMPLE_LISTINGS[0],
    );
    expect(exact.tier).toBe('Exact Match');
    expect(exact.score).toBe(100);
    expect(exact.deltaRightSph).toBe(0);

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

  it('supports edit, wishlist, sold/relist, delete, and deep-link parsing', () => {
    expect(parseListingDeepLink('#listing=LS-101')).toBe('LS-101');
    expect(parseListingDeepLink('#bad')).toBeNull();

    let st = createDefaultState();
    st = toggleWishlist(st, 'LS-102');
    expect(st.wishlistIds).toContain('LS-102');

    const added = addListing(st, {
      title: 'Blue-Cut Work Glasses',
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
    expect(added.matchedAlerts.length).toBeGreaterThanOrEqual(1);
    const id = added.listing!.id;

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

describe('deals, shipping, checklist, messages, receipts, and CSV', () => {
  it('computes shipping + 10% cut, toggles checklist, sends messages, and exports receipt/CSV', () => {
    const base = createDefaultState();
    const cut = calculatePlatformCut(1000);
    expect(cut.commissionInr).toBe(100);
    expect(cut.sellerPayoutInr).toBe(900);

    const res = createDeal(base, SAMPLE_LISTINGS[0], 'buyer_pune', 'Exact Match', 'insured_courier');
    expect(res.deal?.shippingCostInr).toBe(99);
    expect(res.deal?.totalBuyerPaysInr).toBe(1049);

    let st = toggleDealChecklistItem(res.state, res.deal!.id, 'powerChecked');
    const msgRes = addDealMessage(st, res.deal!.id, 'buyer_pune', 'Can we verify at Indiranagar shop?');
    expect(msgRes.error).toBeUndefined();
    st = msgRes.state;

    // 4 steps to completed (requested -> optometrist_check -> confirmed -> shipped_ready -> completed)
    for (let i = 0; i < 4; i += 1) st = advanceDealStatus(st, res.deal!.id);
    const doneDeal = st.deals.find((d) => d.id === res.deal!.id)!;
    expect(doneDeal.status).toBe('completed');
    expect(doneDeal.checklist.powerChecked).toBe(true);
    expect(doneDeal.messages.length).toBe(2);

    const receipt = formatDealReceiptText(doneDeal, SAMPLE_LISTINGS[0]);
    expect(receipt).toContain('LENSSWAP INDIA — DEAL RECEIPT');
    expect(receipt).toContain('Platform Cut');

    const csv = dealsToCsv(st.deals);
    expect(csv).toContain('deal_id,created_at,status');
    expect(csv).toContain(doneDeal.id);
  });
});
