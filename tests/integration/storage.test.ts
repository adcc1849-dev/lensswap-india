import { beforeEach, describe, expect, it } from 'vitest';
import { addListing, createDefaultState, toggleWishlist } from '../../src/core/state';
import { loadState, resetStorage, saveState, serializeState, validateImportedState } from '../../src/core/storage';

describe('storage integration & v1->v2 migration', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('persists listings, wishlist, and handles v1->v2 migration cleanly', () => {
    const base = createDefaultState();
    const withWish = toggleWishlist(base, 'LS-103');
    const added = addListing(withWish, {
      title: 'Minimal Metal Round Frame',
      sellerAlias: 'tara_mum',
      city: 'Mumbai',
      rightEye: { sph: -1.5, cyl: 0, axis: 0 },
      leftEye: { sph: -1.5, cyl: 0, axis: 0 },
      pdMm: 62,
      addPower: null,
      condition: 'Like New',
      frameSize: 'Medium',
      frameStyle: 'Round',
      retailPriceInr: 2800,
      askingPriceInr: 900,
      photoDataUrl: null,
    });
    saveState(added.state);
    const reloaded = loadState();
    expect(reloaded.version).toBe(2);
    expect(reloaded.wishlistIds).toContain('LS-103');
    expect(reloaded.listings.some((l) => l.title === 'Minimal Metal Round Frame')).toBe(true);

    // Simulate legacy v1 backup import
    const v1Raw = {
      version: 1,
      theme: 'dark',
      listings: [added.listing!],
      alerts: [],
      deals: [{ id: 'D-OLD', salePriceInr: 900, listingId: 'LS-1', listingTitle: 'Old Pair' }],
    };
    const migrated = validateImportedState(v1Raw);
    expect(migrated).not.toBeNull();
    expect(migrated?.version).toBe(2);
    expect(migrated?.deals[0].checklist.powerChecked).toBe(false);
    expect(Array.isArray(migrated?.deals[0].messages)).toBe(true);
  });

  it('rejects malformed backup JSON and resets cleanly', () => {
    expect(validateImportedState({ version: 9 })).toBeNull();
    expect(validateImportedState('bad')).toBeNull();
    const valid = JSON.parse(serializeState(createDefaultState()));
    expect(validateImportedState(valid)).not.toBeNull();

    const fresh = resetStorage();
    expect(fresh.version).toBe(2);
    expect(fresh.listings.length).toBeGreaterThanOrEqual(6);
  });

  it('sanitizes imported listing title, brand, city, sellerAlias, and notes', () => {
    const base = createDefaultState();
    const raw = {
      ...base,
      listings: [
        {
          ...base.listings[0],
          title: '<script>alert(1)</script>Frame',
          brand: '<b>Brand</b>',
          city: '<img>Pune',
          sellerAlias: '@<i>alice</i>',
          notes: '<svg onload=x>Clean',
        },
      ],
    };
    const sanitized = validateImportedState(raw);
    expect(sanitized).not.toBeNull();
    const l = sanitized!.listings[0];
    expect(l.title).not.toContain('<');
    expect(l.title).not.toContain('>');
    expect(l.brand).not.toContain('<');
    expect(l.city).not.toContain('<');
    expect(l.sellerAlias).not.toContain('<');
    expect(l.sellerAlias.startsWith('@')).toBe(false);
    expect(l.notes).not.toContain('<');
  });
});
