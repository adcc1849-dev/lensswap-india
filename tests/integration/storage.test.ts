import { beforeEach, describe, expect, it } from 'vitest';
import { addListing, createDefaultState } from '../../src/core/state';
import { loadState, saveState, serializeState, validateImportedState } from '../../src/core/storage';

describe('storage integration', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('persists new glasses listings across reloads', () => {
    const base = createDefaultState();
    const res = addListing(base, {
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
    saveState(res.state);
    const reloaded = loadState();
    expect(reloaded.listings.some((l) => l.title === 'Minimal Metal Round Frame')).toBe(true);
  });

  it('rejects malformed backup JSON safely', () => {
    expect(validateImportedState({ version: 9 })).toBeNull();
    expect(validateImportedState('bad')).toBeNull();
    const valid = JSON.parse(serializeState(createDefaultState()));
    expect(validateImportedState(valid)).not.toBeNull();
  });
});
