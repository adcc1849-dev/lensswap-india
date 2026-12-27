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

  it('enforces Close Fit disqualifiers independently of score across strict, standard, and flexible presets', () => {
    const base = {
      ...SAMPLE_LISTINGS[0],
      condition: 'Like New' as const,
      rightEye: { sph: -2.0, cyl: -0.5, axis: 90 },
      leftEye: { sph: -2.0, cyl: -0.5, axis: 90 },
      pdMm: 62,
      addPower: null as number | null,
    };

    for (const preset of ['strict', 'standard', 'flexible'] as const) {
      // 1. 5 mm PD mismatch -> Frame Reuse even when SPH/CYL/AXIS are identical (score 80)
      const pdFail = scorePrescriptionMatch(base.rightEye, base.leftEye, 57, base, null, preset);
      expect(pdFail.score).toBe(80);
      expect(pdFail.tier).toBe('Frame Reuse');
      expect(pdFail.explanation.some((l) => l.includes('ΔPD 5.0 mm'))).toBe(true);

      // 2. 90° axis mismatch -> Frame Reuse
      const axisFail = scorePrescriptionMatch(
        { sph: -2.0, cyl: -0.5, axis: 0 },
        { sph: -2.0, cyl: -0.5, axis: 0 },
        62,
        base,
        null,
        preset,
      );
      expect(axisFail.tier).toBe('Frame Reuse');
      expect(axisFail.deltaRightAxis).toBe(90);
      expect(axisFail.explanation.some((l) => l.includes('ΔAXIS 90°'))).toBe(true);

      // 3. +1.00 D ADD mismatch -> Frame Reuse even when score is high (82)
      const addFail = scorePrescriptionMatch(
        base.rightEye,
        base.leftEye,
        62,
        { ...base, addPower: 2.0 },
        1.0,
        preset,
      );
      expect(addFail.score).toBe(82);
      expect(addFail.tier).toBe('Frame Reuse');
      expect(addFail.explanation.some((l) => l.includes('ΔADD 1.00 D'))).toBe(true);

      // 4. One-sided CYL = 0: axis comparison not applicable (delta axis = 0, no axis penalty)
      const oneSided = scorePrescriptionMatch(
        { sph: -2.0, cyl: 0, axis: 0 },
        { sph: -2.0, cyl: 0, axis: 0 },
        62,
        base,
        null,
        preset,
      );
      expect(oneSided.deltaRightAxis).toBe(0);
      expect(oneSided.deltaLeftAxis).toBe(0);
      expect(oneSided.explanation.some((l) => l.includes('0.00 CYL (spherical)'))).toBe(true);
      expect(oneSided.tier).toBe(preset === 'flexible' ? 'Exact Match' : 'Close Fit');

      // 5. Missing PD explicitly flagged and capped below Exact Match
      const missingPd = scorePrescriptionMatch(base.rightEye, base.leftEye, null, base, null, preset);
      expect(missingPd.missingMeasurements).toContain('Your PD');
      expect(missingPd.tier).toBe('Close Fit');
      expect(missingPd.medicalWarning).toContain('clinical suitability');
    }

    // Locked private Rx listing returns safe summary without fabricated match score
    const locked = scorePrescriptionMatch(
      base.rightEye,
      base.leftEye,
      62,
      { ...base, rxLocked: true, rxCategory: 'Single Vision', rxStrengthBand: 'Mild (0 to ±2.00)', hasAstigmatism: true, hasAdd: false },
      null,
      'strict',
    );
    expect(locked.rxLocked).toBe(true);
    expect(locked.score).toBe(0);
    expect(locked.tier).toBe('Frame Reuse');
    expect(locked.explanation.some((l) => l.includes('Optometrist Check'))).toBe(true);
  });

  it('blocks local messages on cancelled and completed deals', () => {
    const base = createDefaultState();
    const created = createDeal(base, SAMPLE_LISTINGS[0], 'buyer_a', 'Exact Match');
    const id = created.deal!.id;

    const cancelled = cancelDeal(created.state, id, 'Changed mind', 'buyer_a');
    const msgAfterCancel = addDealMessage(cancelled, id, 'buyer_a', 'Still there?');
    expect(msgAfterCancel.error).toContain('closed');
    expect(msgAfterCancel.state.deals.find((d) => d.id === id)?.messages.length).toBe(1);

    let done = created.state;
    for (let i = 0; i < 4; i += 1) done = advanceDealStatus(done, id, 'seller');
    expect(done.deals.find((d) => d.id === id)?.status).toBe('completed');
    const msgAfterDone = addDealMessage(done, id, 'buyer_a', 'Ping after completion');
    expect(msgAfterDone.error).toContain('closed');
    expect(msgAfterDone.state.deals.find((d) => d.id === id)?.messages.length).toBe(1);
  });
});
