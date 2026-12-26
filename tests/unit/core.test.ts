import { describe, expect, it } from 'vitest';
import { SAMPLE_LISTINGS } from '../../src/core/data';
import {
  addListing,
  advanceDealStatus,
  calculatePlatformCut,
  createDeal,
  createDefaultState,
  findMatches,
  scorePrescriptionMatch,
} from '../../src/core/state';
import { validateEyePower, validateOptionalPd, validateSafeImageDataUrl } from '../../src/core/validation';

describe('optical validation', () => {
  it('validates eye power ranges and optional PD', () => {
    expect(validateEyePower('R', { sph: -1.25, cyl: -0.5, axis: 180 }).ok).toBe(true);
    expect(validateEyePower('R', { sph: -25, cyl: 0, axis: 0 }).ok).toBe(false);
    expect(validateEyePower('L', { sph: -1, cyl: 0, axis: 200 }).ok).toBe(false);
    expect(validateOptionalPd(63).ok).toBe(true);
    expect(validateOptionalPd(30).ok).toBe(false);
  });

  it('allows only safe image data URLs', () => {
    expect(validateSafeImageDataUrl(null)).toBe(true);
    expect(validateSafeImageDataUrl('javascript:alert(1)')).toBe(false);
    expect(validateSafeImageDataUrl('data:image/png;base64,iVBORw0KGgo=')).toBe(true);
  });
});

describe('matching, listing alerts, and platform cut', () => {
  it('ranks exact prescription match first', () => {
    const exact = scorePrescriptionMatch(
      { sph: -1.25, cyl: -0.5, axis: 180 },
      { sph: -1.25, cyl: -0.25, axis: 170 },
      63,
      SAMPLE_LISTINGS[0],
    );
    expect(exact.tier).toBe('Exact Match');
    expect(exact.score).toBe(100);

    const results = findMatches(SAMPLE_LISTINGS, {
      rightEye: { sph: -1.25, cyl: -0.5, axis: 180 },
      leftEye: { sph: -1.25, cyl: -0.25, axis: 170 },
      pdMm: 63,
      preferredSize: 'Any',
      maxBudgetInr: 2000,
    });
    expect(results[0].listing.id).toBe('LS-101');
  });

  it('triggers MATCH FOUND alert when matching listing is added and computes 10% cut', () => {
    const base = createDefaultState();
    const res = addListing(base, {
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
    });
    expect(res.error).toBeUndefined();
    expect(res.matchedAlerts.length).toBeGreaterThanOrEqual(1);

    const cut = calculatePlatformCut(1000);
    expect(cut.commissionInr).toBe(100);
    expect(cut.sellerPayoutInr).toBe(900);

    const dealRes = createDeal(res.state, res.listing!, 'buyer_pune', 'Exact Match');
    expect(dealRes.deal?.platformCutInr).toBe(100);
    const done = advanceDealStatus(advanceDealStatus(advanceDealStatus(dealRes.state, dealRes.deal!.id), dealRes.deal!.id), dealRes.deal!.id);
    expect(done.deals[0].status).toBe('completed');
    expect(done.listings.find((l) => l.id === res.listing!.id)?.sold).toBe(true);
  });
});
