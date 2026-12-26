import { AppState, createDefaultState } from './state';
import { validateSafeImageDataUrl } from './validation';

const STORAGE_KEY = 'lensswap_india_state_v1';

export function validateImportedState(raw: unknown): AppState | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (obj.version !== 1 || !Array.isArray(obj.listings) || !Array.isArray(obj.deals)) return null;
  const theme = obj.theme === 'light' ? 'light' : 'dark';
  const listings = obj.listings.filter((l) => {
    if (!l || typeof l !== 'object') return false;
    const item = l as Record<string, unknown>;
    return (
      typeof item.id === 'string' &&
      typeof item.title === 'string' &&
      typeof item.askingPriceInr === 'number' &&
      validateSafeImageDataUrl(typeof item.photoDataUrl === 'string' ? item.photoDataUrl : null)
    );
  }) as AppState['listings'];

  return {
    version: 1,
    theme,
    listings,
    alerts: Array.isArray(obj.alerts) ? (obj.alerts as AppState['alerts']) : [],
    deals: obj.deals as AppState['deals'],
  };
}

export function loadState(): AppState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultState();
    const parsed = JSON.parse(raw) as unknown;
    return validateImportedState(parsed) ?? createDefaultState();
  } catch {
    return createDefaultState();
  }
}

export function saveState(state: AppState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Handle storage quota limits gracefully
  }
}

export function serializeState(state: AppState): string {
  return JSON.stringify(state, null, 2);
}
