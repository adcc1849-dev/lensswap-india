import { AppState, createDefaultState, defaultChecklist, detectPreferredTheme } from './state';
import { sanitizeText, validateSafeImageDataUrl } from './validation';

const STORAGE_KEY_V2 = 'lensswap_india_state_v2';
const STORAGE_KEY_V1 = 'lensswap_india_state_v1';

export function validateImportedState(raw: unknown): AppState | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if ((obj.version !== 1 && obj.version !== 2) || !Array.isArray(obj.listings) || !Array.isArray(obj.deals)) {
    return null;
  }

  const theme = obj.theme === 'light' ? 'light' : 'dark';
  const activeHandle = sanitizeText(String(obj.activeHandle ?? 'ananya_ind'), 32).replace(/^@/, '') || 'ananya_ind';
  const wishlistIds = Array.isArray(obj.wishlistIds)
    ? obj.wishlistIds.map((x) => sanitizeText(String(x), 32)).filter(Boolean).slice(0, 100)
    : [];

  const listings = obj.listings
    .slice(0, 100)
    .filter((l) => {
      if (!l || typeof l !== 'object') return false;
      const item = l as Record<string, unknown>;
      return (
        typeof item.id === 'string' &&
        typeof item.title === 'string' &&
        typeof item.askingPriceInr === 'number' &&
        validateSafeImageDataUrl(typeof item.photoDataUrl === 'string' ? item.photoDataUrl : null)
      );
    })
    .map((l) => {
      const item = l as Record<string, unknown>;
      const brandRaw = typeof item.brand === 'string' ? sanitizeText(item.brand, 40) : '';
      return {
        ...item,
        id: sanitizeText(String(item.id ?? ''), 64) || 'LS-IMPORT',
        title: sanitizeText(String(item.title ?? ''), 80) || 'Imported Frame',
        ...(brandRaw ? { brand: brandRaw } : { brand: undefined }),
        city: sanitizeText(String(item.city ?? ''), 50) || 'India',
        sellerAlias: sanitizeText(String(item.sellerAlias ?? ''), 40).replace(/^@/, '') || 'member',
        notes: sanitizeText(String(item.notes ?? ''), 240),
        sold: Boolean(item.sold),
      };
    }) as AppState['listings'];

  const deals = obj.deals
    .slice(0, 100)
    .filter((d) => d && typeof d === 'object' && typeof (d as Record<string, unknown>).id === 'string')
    .map((d) => {
      const item = d as Record<string, unknown>;
      const salePrice = Number(item.salePriceInr) || 0;
      const shipMethod = item.shippingMethod === 'insured_courier' ? 'insured_courier' : 'optometrist_pickup';
      const shipCost = shipMethod === 'insured_courier' ? 99 : 0;
      const rawChecklist = (item.checklist ?? {}) as Record<string, unknown>;
      const rawMsgs = Array.isArray(item.messages) ? item.messages : [];
      const rawTimeline = Array.isArray(item.timeline) ? item.timeline : [];
      const cancelReason =
        typeof item.cancelReason === 'string' && item.cancelReason.trim()
          ? sanitizeText(item.cancelReason, 160)
          : undefined;
      const disputeReason =
        typeof item.disputeReason === 'string' && item.disputeReason.trim()
          ? sanitizeText(item.disputeReason, 200)
          : undefined;
      return {
        ...item,
        shippingMethod: shipMethod,
        shippingCostInr: shipCost,
        totalBuyerPaysInr: Number(item.totalBuyerPaysInr) || salePrice + shipCost,
        ...(cancelReason ? { cancelReason } : {}),
        ...(disputeReason ? { disputeReason } : {}),
        timeline: rawTimeline
          .slice(-40)
          .filter((e) => e && typeof e === 'object')
          .map((e) => {
            const ev = e as Record<string, unknown>;
            return {
              at: sanitizeText(String(ev.at ?? new Date().toISOString()), 40),
              actor: sanitizeText(String(ev.actor ?? 'user'), 40),
              note: sanitizeText(String(ev.note ?? ''), 200),
            };
          }),
        checklist: {
          ...defaultChecklist(),
          powerChecked: Boolean(rawChecklist.powerChecked),
          pdAligned: Boolean(rawChecklist.pdAligned),
          frameInspected: Boolean(rawChecklist.frameInspected),
          sanitized: Boolean(rawChecklist.sanitized),
        },
        messages: rawMsgs
          .slice(-80)
          .filter((m) => m && typeof m === 'object')
          .map((m) => {
            const msg = m as Record<string, unknown>;
            return {
              id: sanitizeText(String(msg.id ?? 'MSG'), 32),
              senderAlias: sanitizeText(String(msg.senderAlias ?? 'user'), 40),
              text: sanitizeText(String(msg.text ?? ''), 300),
              createdAt: sanitizeText(String(msg.createdAt ?? new Date().toISOString()), 40),
            };
          }),
      };
    }) as AppState['deals'];

  return {
    version: 2,
    theme,
    activeHandle,
    wishlistIds,
    listings,
    alerts: Array.isArray(obj.alerts) ? (obj.alerts.slice(0, 50) as AppState['alerts']) : [],
    deals,
  };
}

export function loadState(): AppState {
  try {
    const rawV2 = window.localStorage.getItem(STORAGE_KEY_V2);
    if (rawV2) {
      return validateImportedState(JSON.parse(rawV2) as unknown) ?? createDefaultState();
    }
    // Seamless upgrade migration from v1 storage
    const rawV1 = window.localStorage.getItem(STORAGE_KEY_V1);
    if (rawV1) {
      return validateImportedState(JSON.parse(rawV1) as unknown) ?? createDefaultState();
    }
    return createDefaultState();
  } catch {
    return createDefaultState();
  }
}

export function saveState(state: AppState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY_V2, JSON.stringify(state));
  } catch {
    // Handle storage quota limits gracefully
  }
}

export function resetStorage(): AppState {
  try {
    window.localStorage.removeItem(STORAGE_KEY_V2);
    window.localStorage.removeItem(STORAGE_KEY_V1);
  } catch {
    // Ignore storage removal errors
  }
  const fresh = createDefaultState();
  saveState(fresh);
  return fresh;
}

export function clearLocalData(): AppState {
  try {
    window.localStorage.removeItem(STORAGE_KEY_V2);
    window.localStorage.removeItem(STORAGE_KEY_V1);
  } catch {
    // Ignore storage removal errors
  }
  const empty: AppState = {
    version: 2,
    theme: detectPreferredTheme(),
    activeHandle: 'member',
    wishlistIds: [],
    listings: [],
    alerts: [],
    deals: [],
  };
  saveState(empty);
  return empty;
}

export function serializeState(state: AppState): string {
  return JSON.stringify(state, null, 2);
}
