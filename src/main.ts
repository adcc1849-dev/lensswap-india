import './styles.css';
import {
  CANCEL_REASONS,
  DISPUTE_REASONS,
  GlassesListing,
  MatchTolerance,
  OPTOMETRIST_PARTNERS,
  PLATFORM_COMMISSION_RATE,
  RX_GLOSSARY,
  SHIPPING_OPTIONS,
  ShippingMethod,
  TOLERANCE_PRESETS,
  derivePublicRxSummary,
} from './core/data';
import {
  LegalSection,
  buildLegalSupportModal,
  buildNotificationPrefsSection,
  buildOptometristOnboardingPanel,
} from './legal';
import { compressImageFile } from './core/image';
import {
  AppState,
  DEAL_FLOW,
  DEAL_LABELS,
  MatchResult,
  OptometristChecklist,
  addDealMessage,
  addListing,
  advanceDealStatus,
  calculatePlatformCut,
  cancelDeal,
  createDeal,
  dealsToCsv,
  deleteListing,
  findMatches,
  flagDealDispute,
  formatDealReceiptText,
  formatDiopter,
  formatInr,
  parseListingDeepLink,
  scorePrescriptionMatch,
  toggleDealChecklistItem,
  toggleListingSold,
  toggleWishlist,
  updateListing,
} from './core/state';
import {
  clearLocalData,
  loadState,
  resetStorage,
  saveState,
  serializeState,
  validateImportedState,
} from './core/storage';
import type { User } from 'firebase/auth';
import type { Unsubscribe } from 'firebase/firestore';
import {
  CONDITIONS,
  EyePower,
  FRAME_SIZES,
  FRAME_STYLES,
  FrameCondition,
  FrameSize,
  FrameStyle,
  sanitizeText,
  validateSafeImageDataUrl,
} from './core/validation';
import {
  ADMIN_EMAIL,
  AdminAuditLogRecord,
  DEFAULT_NOTIFICATION_PREFS,
  NotificationPrefs,
  OptometristApplicationRecord,
  SupportTicketRecord,
  createDealCloud,
  deleteAlertCloud,
  deleteAuthAccount,
  deleteListingCloud,
  deleteMyCloudData,
  ensureRecentAuth,
  ensureUserProfile,
  fetchDealRxSnapshot,
  fetchListingPrivateRx,
  makeCloudDealId,
  normalizeHandle,
  reviewOptometristApplicationAdmin,
  saveAlertCloud,
  saveListingCloud,
  saveWishlistCloud,
  sendDealMessageCloud,
  signInWithGoogle,
  signOutUser,
  subscribeAdminAuditLogs,
  subscribeAlerts,
  subscribeDealEvents,
  subscribeDealMessages,
  subscribeDeals,
  subscribeListings,
  subscribeNotificationPrefs,
  subscribeOptometristApps,
  subscribeSupportTickets,
  subscribeWishlist,
  updateDealCloud,
  updateListingSoldCloud,
  updateSupportTicketStatusAdmin,
  watchAuth,
} from './firebase';

type ViewTab = 'match' | 'list' | 'deals' | 'alerts' | 'optometrists' | 'admin';
type DealFilter = 'all' | 'buying' | 'selling' | 'active' | 'closed';

let state: AppState = loadState();
let localBaselineListings: GlassesListing[] = state.listings.filter((l) => !l.isCloud);
let cloudListings: GlassesListing[] = [];
const privateRxCache = new Map<string, { rightEye: GlassesListing['rightEye']; leftEye: GlassesListing['leftEye']; pdMm: number | null; addPower: number | null }>();
let cloudUser: User | null = null;
let cloudAuthError = '';
let cloudAuthStandaloneUrl: string | undefined;
let cloudSyncError = '';
let isOffline = typeof navigator !== 'undefined' ? !navigator.onLine : false;
let showLegalModal = false;
let legalSection: LegalSection = 'terms';
let notifPrefs: NotificationPrefs = { ...DEFAULT_NOTIFICATION_PREFS };
let optApps: OptometristApplicationRecord[] = [];
let supportTickets: SupportTicketRecord[] = [];
let adminAuditLogs: AdminAuditLogRecord[] = [];
let unsubCloud: Unsubscribe[] = [];
let unsubDealMessages: Unsubscribe | null = null;
let unsubDealEvents: Unsubscribe | null = null;
let subscribedDealId: string | null = null;
let activeTab: ViewTab = 'match';

// Matcher query & filter state
let queryRight: EyePower = { sph: -1.25, cyl: -0.5, axis: 180 };
let queryLeft: EyePower = { sph: -1.25, cyl: -0.25, axis: 170 };
let queryPd: number | null = 63;
let queryAdd: number | null = null;
let queryTolerance: MatchTolerance = 'standard';
let querySize: FrameSize | 'Any' = 'Any';
let queryMaxBudget = 4000;
let filterSearch = '';
let filterCity = 'All';
let filterCondition = 'All';
let filterStyle = 'All';
let filterTier = 'All';
let filterFrameOnly = false;
let filterHideSamples = false;
let filterWishlisted = false;
let filterSort: 'best' | 'price_asc' | 'savings_desc' | 'newest' = 'best';

// Listing create/edit form state
let editingListingId: string | null = null;
let lstTitle = '';
let lstBrand = '';
let lstSeller = state.activeHandle;
let lstCity = '';
let lstNotes = '';
let lstRight: EyePower = { sph: -1.25, cyl: -0.5, axis: 180 };
let lstLeft: EyePower = { sph: -1.25, cyl: -0.25, axis: 170 };
let lstPd: number | null = 63;
let lstAdd: number | null = null;
let lstCondition: FrameCondition = 'Like New';
let lstSize: FrameSize = 'Medium';
let lstStyle: FrameStyle = 'Rectangle';
let lstRetail = 3000;
let lstAsking = 950;
let lstPhotoDataUrl: string | null = null;
let formError = '';
let lastMatchBanner = '';

// Alert form state
let alertLabel = '';
let alertMaxBudget = 1500;
let alertSize: FrameSize | 'Any' = 'Medium';

// Deals filter & reason modals
let dealFilter: DealFilter = 'all';
let cancelDealModalId: string | null = null;
let cancelReasonChoice: string = CANCEL_REASONS[0];
let cancelCustomNote = '';
let disputeDealModalId: string | null = null;
let disputeReasonChoice: string = DISPUTE_REASONS[0];
let disputeCustomNote = '';

// Optometrist guide filter
let optCity = 'All';

// Modal states
let detailListingId: string | null = parseListingDeepLink(window.location.hash);
let detailShipping: ShippingMethod = 'optometrist_pickup';
let activeDealId: string | null = null;
let showRxGuide = false;
let showResetConfirm = false;
let showPrivacyModal = false;
let deleteConfirmChecked = false;
let isDeletingData = false;
let dealChatDraft = '';

let toastMsg = '';
let toastTimer: number | null = null;

function applyTheme(): void {
  document.documentElement.setAttribute('data-theme', state.theme);
}

function persist(): void {
  const localOnly: AppState = {
    ...state,
    listings: state.listings.filter((l) => !l.isCloud),
    alerts: state.alerts.filter((a) => !a.isCloud),
    deals: state.deals.filter((d) => !d.isCloud),
  };
  localBaselineListings = localOnly.listings;
  saveState(localOnly);
}

function mergeListings(): void {
  const cloudIds = new Set(cloudListings.map((l) => l.id));
  state = {
    ...state,
    listings: [...cloudListings, ...localBaselineListings.filter((l) => !cloudIds.has(l.id))],
  };
}

function clearCloudSubscriptions(): void {
  for (const u of unsubCloud) u();
  unsubCloud = [];
  unsubDealMessages?.();
  unsubDealMessages = null;
  unsubDealEvents?.();
  unsubDealEvents = null;
  subscribedDealId = null;
  cloudListings = [];
  privateRxCache.clear();
  notifPrefs = { ...DEFAULT_NOTIFICATION_PREFS };
  optApps = [];
  supportTickets = [];
  adminAuditLogs = [];
}

function hydrateAuthorizedPrivateRx(listings: GlassesListing[]): void {
  if (!cloudUser) return;
  const approvedDealByListing = new Map<string, string>();
  for (const d of state.deals) {
    if (
      d.isCloud &&
      d.buyerId === cloudUser.uid &&
      ['optometrist_check', 'confirmed', 'shipped_ready', 'completed', 'disputed'].includes(d.status)
    ) {
      approvedDealByListing.set(d.listingId, d.id);
    }
  }
  for (const l of listings) {
    if (!l.isCloud || l.condition === 'Frame Only' || privateRxCache.has(l.id)) continue;
    const approvedDealId = approvedDealByListing.get(l.id);
    const fetcher =
      l.ownerId === cloudUser.uid
        ? () => fetchListingPrivateRx(l.id)
        : approvedDealId
          ? () => fetchDealRxSnapshot(approvedDealId)
          : null;
    if (fetcher) {
      void fetcher().then((rx) => {
        if (!rx) return;
        privateRxCache.set(l.id, rx);
        cloudListings = cloudListings.map((item) =>
          item.id === l.id ? { ...item, ...rx, rxLocked: false } : item,
        );
        mergeListings();
        render();
      });
    }
  }
}

function attachDealMessagesSub(dealId: string | null): void {
  if (dealId === subscribedDealId) return;
  unsubDealMessages?.();
  unsubDealMessages = null;
  unsubDealEvents?.();
  unsubDealEvents = null;
  subscribedDealId = dealId;
  if (!dealId || !cloudUser) return;
  const deal = state.deals.find((d) => d.id === dealId);
  if (!deal?.isCloud) return;
  unsubDealMessages = subscribeDealMessages(
    dealId,
    (messages) => {
      state = {
        ...state,
        deals: state.deals.map((d) => (d.id === dealId ? { ...d, messages } : d)),
      };
      render();
    },
    (msg) => {
      cloudSyncError = msg;
      render();
    },
  );
  unsubDealEvents = subscribeDealEvents(
    dealId,
    (timeline) => {
      state = {
        ...state,
        deals: state.deals.map((d) => (d.id === dealId ? { ...d, timeline } : d)),
      };
      render();
    },
    (msg) => {
      cloudSyncError = msg;
      render();
    },
  );
}

async function handleCloudSignIn(): Promise<void> {
  cloudAuthError = '';
  cloudAuthStandaloneUrl = undefined;
  const res = await signInWithGoogle();
  if (res.error) {
    cloudAuthError = res.error;
    cloudAuthStandaloneUrl = res.standaloneUrl;
    render();
    return;
  }
  if (res.user) {
    showToast(`Signed in as ${res.user.displayName || 'Google user'} (Cloud Live).`);
  }
}

function startCloudSubscriptions(user: User): void {
  clearCloudSubscriptions();
  cloudSyncError = '';
  void ensureUserProfile(user, state.activeHandle)
    .then((handle) => {
      state = { ...state, activeHandle: handle };
      if (!editingListingId) lstSeller = handle;
      render();
    })
    .catch((err) => {
      cloudSyncError = err instanceof Error ? err.message : String(err);
      render();
    });

  const onErr = (msg: string): void => {
    cloudSyncError = msg;
    render();
  };

  unsubCloud.push(
    subscribeListings((items) => {
      cloudListings = items.map((item) => {
        const cached = privateRxCache.get(item.id);
        return cached ? { ...item, ...cached, rxLocked: false } : item;
      });
      mergeListings();
      hydrateAuthorizedPrivateRx(cloudListings);
      render();
    }, onErr),
    subscribeAlerts(
      user.uid,
      (cloudAlerts) => {
        const localAlerts = loadState().alerts.filter((a) => !a.isCloud);
        state = { ...state, alerts: [...cloudAlerts, ...localAlerts] };
        render();
      },
      onErr,
    ),
    subscribeDeals(
      user.uid,
      (cloudDeals) => {
        const existingMsgs = new Map(state.deals.map((d) => [d.id, d.messages]));
        const existingEvents = new Map(state.deals.map((d) => [d.id, d.timeline ?? []]));
        const localDeals = loadState().deals.filter((d) => !d.isCloud);
        state = {
          ...state,
          deals: [
            ...cloudDeals.map((d) => ({
              ...d,
              messages: existingMsgs.get(d.id) ?? [],
              timeline: existingEvents.get(d.id) ?? [],
            })),
            ...localDeals,
          ],
        };
        hydrateAuthorizedPrivateRx(cloudListings);
        if (activeDealId) attachDealMessagesSub(activeDealId);
        render();
      },
      onErr,
    ),
    subscribeWishlist(
      user.uid,
      (ids) => {
        const merged = Array.from(new Set([...ids, ...state.wishlistIds.filter((id) => !id.startsWith('LS-C'))]));
        state = { ...state, wishlistIds: ids.length > 0 ? ids : merged };
        render();
      },
      onErr,
    ),
    subscribeNotificationPrefs(
      user.uid,
      (prefs) => {
        notifPrefs = prefs;
        render();
      },
      onErr,
    ),
    subscribeOptometristApps(
      user.uid,
      user.email === ADMIN_EMAIL && user.emailVerified,
      (items) => {
        optApps = items;
        render();
      },
      onErr,
    ),
    subscribeSupportTickets(
      user.uid,
      user.email === ADMIN_EMAIL && user.emailVerified,
      (items) => {
        supportTickets = items;
        render();
      },
      onErr,
    ),
  );
  if (user.email === ADMIN_EMAIL && user.emailVerified) {
    unsubCloud.push(
      subscribeAdminAuditLogs((logs) => {
        adminAuditLogs = logs;
        render();
      }, onErr),
    );
  }
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  ...children: Array<Node | string | null | undefined>
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, v);
  }
  for (const c of children) {
    if (c === null || c === undefined) continue;
    node.append(typeof c === 'string' ? document.createTextNode(c) : c);
  }
  return node;
}

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
): SVGElementTagNameMap[K] {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, v);
  }
  return node;
}

function glassesIconSvg(size = 40, stroke = 'var(--accent)'): SVGElement {
  const svg = svgEl('svg', {
    viewBox: '0 0 120 44',
    width: String(size * 2.2),
    height: String(size),
    'aria-hidden': 'true',
  });
  svg.append(svgEl('circle', { cx: '34', cy: '22', r: '15', fill: 'none', stroke, 'stroke-width': '4' }));
  svg.append(svgEl('circle', { cx: '86', cy: '22', r: '15', fill: 'none', stroke, 'stroke-width': '4' }));
  svg.append(svgEl('path', { d: 'M49 22h22M19 20L6 16M101 20l13-4', stroke, 'stroke-width': '4', 'stroke-linecap': 'round' }));
  return svg;
}

function showToast(msg: string): void {
  toastMsg = msg;
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  renderToast();
  toastTimer = window.setTimeout(() => {
    toastMsg = '';
    renderToast();
  }, 3200);
}

function renderToast(): void {
  const existing = document.getElementById('live-toast');
  if (!toastMsg) {
    existing?.remove();
    return;
  }
  if (existing) {
    existing.textContent = toastMsg;
    return;
  }
  document.body.append(
    el('div', { id: 'live-toast', class: 'toast', role: 'status', 'aria-live': 'polite' }, toastMsg),
  );
}

function downloadFile(content: string, filename: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = el('a', { href: url, download: filename });
  a.click();
  URL.revokeObjectURL(url);
}

function resetListingForm(): void {
  editingListingId = null;
  lstTitle = '';
  lstBrand = '';
  lstSeller = state.activeHandle;
  lstCity = '';
  lstNotes = '';
  lstRight = { sph: -1.25, cyl: -0.5, axis: 180 };
  lstLeft = { sph: -1.25, cyl: -0.25, axis: 170 };
  lstPd = 63;
  lstAdd = null;
  lstCondition = 'Like New';
  lstSize = 'Medium';
  lstStyle = 'Rectangle';
  lstRetail = 3000;
  lstAsking = 950;
  lstPhotoDataUrl = null;
  formError = '';
}

function startEditingListing(listing: GlassesListing): void {
  editingListingId = listing.id;
  lstTitle = listing.title;
  lstBrand = listing.brand ?? '';
  lstSeller = listing.sellerAlias;
  lstCity = listing.city;
  lstNotes = listing.notes;
  lstRight = { ...listing.rightEye };
  lstLeft = { ...listing.leftEye };
  lstPd = listing.pdMm;
  lstAdd = listing.addPower;
  lstCondition = listing.condition;
  lstSize = listing.frameSize;
  lstStyle = listing.frameStyle;
  lstRetail = listing.retailPriceInr;
  lstAsking = listing.askingPriceInr;
  lstPhotoDataUrl = listing.photoDataUrl;
  detailListingId = null;
  activeTab = 'list';
  render();
}

function buildEyePowerInputs(
  prefix: string,
  title: string,
  eye: EyePower,
  onChange: (next: EyePower) => void,
): HTMLElement {
  const mkNum = (field: keyof EyePower, label: string, min: string, max: string, step: string): HTMLElement => {
    const id = `${prefix}-${field}`;
    const inp = el('input', {
      id,
      type: 'number',
      class: 'input',
      min,
      max,
      step,
      value: String(eye[field]),
      'data-testid': id,
    });
    inp.addEventListener('change', () => {
      const val = Number(inp.value);
      if (Number.isFinite(val)) onChange({ ...eye, [field]: val });
    });
    return el('div', { class: 'field' }, el('label', { for: id }, label), inp);
  };

  return el(
    'div',
    { class: 'eye-box' },
    el('div', { class: 'eye-box-title' }, title),
    el(
      'div',
      { class: 'grid-rx' },
      mkNum('sph', 'SPH', '-20', '20', '0.25'),
      mkNum('cyl', 'CYL', '-10', '10', '0.25'),
      mkNum('axis', 'AXIS', '0', '180', '1'),
    ),
  );
}

function buildHeader(): HTMLElement {
  const tabsNav = el('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Marketplace views' });
  const tabs: Array<{ id: ViewTab; label: string }> = [
    { id: 'match', label: 'Find Match' },
    { id: 'list', label: editingListingId ? 'Edit Pair' : 'List Glasses' },
    { id: 'deals', label: `Deals (${state.deals.length})` },
    { id: 'alerts', label: `Alerts (${state.alerts.length})` },
    { id: 'optometrists', label: 'Optometrists' },
    ...(cloudUser && cloudUser.email === ADMIN_EMAIL && cloudUser.emailVerified
      ? [{ id: 'admin' as ViewTab, label: 'Admin' }]
      : []),
  ];
  for (const t of tabs) {
    const btn = el(
      'button',
      {
        type: 'button',
        class: 'tab-btn',
        role: 'tab',
        'aria-selected': String(activeTab === t.id),
        'data-tab': t.id,
      },
      t.label,
    );
    btn.addEventListener('click', () => {
      activeTab = t.id;
      formError = '';
      render();
    });
    tabsNav.append(btn);
  }

  const handleInp = el('input', {
    id: 'workspace-handle-inp',
    type: 'text',
    class: 'handle-input',
    maxlength: '28',
    value: state.activeHandle,
    'aria-label': 'Local demo workspace alias',
    title: 'Your local browser demo alias (no password required)',
  });
  handleInp.addEventListener('change', () => {
    const clean = cloudUser
      ? normalizeHandle(handleInp.value)
      : sanitizeText(handleInp.value, 28).replace(/^@/, '') || 'ananya_ind';
    state = { ...state, activeHandle: clean };
    if (!editingListingId) lstSeller = clean;
    persist();
    if (cloudUser) {
      void ensureUserProfile(cloudUser, clean).catch((err) => {
        cloudSyncError = err instanceof Error ? err.message : String(err);
        render();
      });
    }
    showToast(`Workspace alias set to @${clean}`);
    render();
  });

  const authBtn = cloudUser
    ? el(
        'button',
        {
          type: 'button',
          class: 'btn btn-sm',
          'data-testid': 'google-signout-btn',
          'aria-label': 'Sign out of Google account',
        },
        'Sign out',
      )
    : el(
        'button',
        {
          type: 'button',
          class: 'btn btn-primary btn-sm',
          'data-testid': 'google-signin-btn',
          'aria-label': 'Sign in with Google for cloud sync',
        },
        'Sign in with Google',
      );
  authBtn.addEventListener('click', () => {
    if (cloudUser) {
      void signOutUser().then(() => showToast('Signed out. Viewing local preview.'));
    } else {
      void handleCloudSignIn();
    }
  });

  const themeBtn = el(
    'button',
    {
      type: 'button',
      class: 'btn btn-sm',
      'data-testid': 'theme-toggle',
      'aria-label': state.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme',
    },
    state.theme === 'dark' ? 'Light' : 'Dark',
  );
  themeBtn.addEventListener('click', () => {
    state = { ...state, theme: state.theme === 'dark' ? 'light' : 'dark' };
    applyTheme();
    persist();
    render();
  });

  return el(
    'header',
    { class: 'topbar' },
    el(
      'div',
      { class: 'brand' },
      el('div', { class: 'brand-mark', 'aria-hidden': 'true' }, glassesIconSvg(16, '#0a0a0c')),
      el('div', {}, el('h1', {}, 'LensSwap India'), el('p', {}, 'Peer-to-peer prescription eyeglasses exchange')),
    ),
    el(
      'div',
      { class: 'nav-actions' },
      tabsNav,
      el('label', { class: 'handle-pill', for: 'workspace-handle-inp' }, '@', handleInp),
      cloudUser ? el('span', { class: 'badge badge-success', 'data-testid': 'cloud-status-badge' }, 'Cloud Live') : null,
      authBtn,
      themeBtn,
    ),
  );
}

function buildHeroSteps(): HTMLElement {
  const mk = (num: string, title: string, desc: string): HTMLElement =>
    el('div', { class: 'hero-step' }, el('div', { class: 'step-num', 'aria-hidden': 'true' }, num), el('div', {}, el('strong', {}, title), el('span', {}, desc)));
  return el(
    'section',
    { class: 'hero-steps', 'aria-label': 'How LensSwap works' },
    mk('1', 'Enter Rx or Frame Needs', 'Match R/L SPH, CYL, AXIS, PD, or browse reusable frames.'),
    mk('2', 'List & Trigger Alerts', 'Upload a photo, price below retail, and notify matching buyers.'),
    mk('3', 'Optometrist Verify & Swap', 'Check lenses locally, coordinate handoff, transparent 10% cut.'),
  );
}

function buildKpiRow(): HTMLElement {
  const available = state.listings.filter((l) => !l.sold).length;
  const activeDeals = state.deals.filter((d) => d.status !== 'completed' && d.status !== 'cancelled').length;
  const totalSavings = state.deals
    .filter((d) => d.status !== 'cancelled')
    .reduce((acc, d) => acc + Math.max(0, d.retailPriceInr - d.salePriceInr), 0);
  const totalCut = state.deals
    .filter((d) => d.status !== 'cancelled')
    .reduce((acc, d) => acc + d.platformCutInr, 0);

  const card = (label: string, val: string, testId: string): HTMLElement =>
    el('div', { class: 'card' }, el('div', { class: 'kpi-label' }, label), el('div', { class: 'kpi-value', 'data-testid': testId }, val));

  return el(
    'section',
    { class: 'grid-kpi', 'aria-label': 'Marketplace summary metrics' },
    card('Available Pairs', String(available), 'kpi-available-pairs'),
    card('Active Deals', String(activeDeals), 'kpi-active-deals'),
    card('Buyer Savings', formatInr(totalSavings), 'kpi-buyer-savings'),
    card(`Platform Cut (${Math.round(PLATFORM_COMMISSION_RATE * 100)}%)`, formatInr(totalCut), 'kpi-platform-cut'),
  );
}

function buildMatchCard(m: MatchResult): HTMLElement {
  const l: GlassesListing = m.listing;
  const cut = calculatePlatformCut(l.askingPriceInr);
  const wishlisted = state.wishlistIds.includes(l.id);
  const tierBadgeCls =
    m.tier === 'Exact Match' ? 'badge badge-success' : m.tier === 'Close Fit' ? 'badge badge-accent' : 'badge badge-info';

  const visual = el('div', { class: 'glasses-visual' });
  if (l.photoDataUrl && validateSafeImageDataUrl(l.photoDataUrl)) {
    visual.append(el('img', { src: l.photoDataUrl, alt: `${l.title} eyeglasses preview` }));
  } else {
    visual.append(glassesIconSvg(32, m.tier === 'Exact Match' ? 'var(--success)' : 'var(--accent)'));
  }

  const wishBtn = el(
    'button',
    {
      type: 'button',
      class: `btn btn-sm${wishlisted ? ' btn-active' : ''}`,
      'aria-pressed': String(wishlisted),
      'aria-label': wishlisted ? `Remove ${l.title} from saved` : `Save ${l.title}`,
      'data-testid': `wish-${l.id}`,
    },
    wishlisted ? '★ Saved' : '☆ Save',
  );
  wishBtn.addEventListener('click', () => {
    state = toggleWishlist(state, l.id);
    persist();
    if (cloudUser) {
      void saveWishlistCloud(cloudUser.uid, state.wishlistIds).catch((err) => {
        cloudSyncError = err instanceof Error ? err.message : String(err);
        render();
      });
    }
    render();
  });

  const detailBtn = el(
    'button',
    { type: 'button', class: 'btn btn-primary btn-sm', 'data-testid': `detail-${l.id}` },
    `Inspect & Deal (${formatInr(l.askingPriceInr)})`,
  );
  detailBtn.addEventListener('click', () => {
    detailListingId = l.id;
    detailShipping = 'optometrist_pickup';
    window.history.replaceState(null, '', `#listing=${l.id}`);
    render();
  });

  const metaLine = [l.brand ? l.brand : null, `@${l.sellerAlias}`, l.city, l.frameStyle].filter(Boolean).join(' · ');

  return el(
    'article',
    { class: 'listing-card', 'data-testid': 'match-card' },
    visual,
    el(
      'div',
      { class: 'listing-top' },
      el('div', {}, el('strong', {}, l.title), el('div', { style: 'font-size:0.76rem;color:var(--text-muted);' }, metaLine)),
      el('span', { class: tierBadgeCls }, m.rxLocked ? 'Rx Private' : `${m.tier} · ${m.score}%`),
    ),
    el(
      'div',
      { class: 'nav-actions' },
      l.isCloud ? el('span', { class: 'badge badge-success' }, 'Cloud') : el('span', { class: 'badge' }, 'Demo Sample'),
      l.sold ? el('span', { class: 'badge badge-danger' }, 'SOLD') : el('span', { class: 'badge badge-info' }, 'Available'),
      el('span', { class: 'badge badge-accent' }, l.condition),
      el('span', { class: 'badge' }, `Frame: ${l.frameSize}`),
      !l.rxLocked && l.pdMm !== null ? el('span', { class: 'badge' }, `PD ${l.pdMm}mm`) : null,
      !l.rxLocked && l.addPower !== null ? el('span', { class: 'badge' }, `ADD ${formatDiopter(l.addPower)}`) : null,
      l.rxLocked && l.rxStrengthBand ? el('span', { class: 'badge' }, l.rxStrengthBand) : null,
      m.savingsPct > 0 ? el('span', { class: 'badge badge-success' }, `Save ${m.savingsPct}%`) : null,
    ),
    l.rxLocked
      ? el(
          'div',
          { class: 'explain-box' },
          el('strong', { style: 'color:var(--text);' }, 'Exact Rx protected: '),
          el('span', {}, `${l.rxCategory ?? 'Prescription'} · ${l.rxStrengthBand ?? 'Summary'}${l.hasAstigmatism ? ' · Astigmatism' : ''}${l.hasAdd ? ' · ADD' : ''} (unlocks after seller accepts Optometrist Check)`),
        )
      : el(
          'div',
          { class: 'rx-table' },
          el('span', { class: 'rx-head' }, 'Eye'),
          el('span', { class: 'rx-head' }, 'SPH'),
          el('span', { class: 'rx-head' }, 'CYL'),
          el('span', { class: 'rx-head' }, 'AXIS'),
          el('strong', {}, 'R'),
          el('span', {}, formatDiopter(l.rightEye.sph)),
          el('span', {}, formatDiopter(l.rightEye.cyl)),
          el('span', {}, `${l.rightEye.axis}°`),
          el('strong', {}, 'L'),
          el('span', {}, formatDiopter(l.leftEye.sph)),
          el('span', {}, formatDiopter(l.leftEye.cyl)),
          el('span', {}, `${l.leftEye.axis}°`),
        ),
    el(
      'div',
      { class: 'explain-box' },
      el('span', {}, m.explanation[0] ?? ''),
    ),
    el(
      'div',
      { style: 'display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;font-size:0.75rem;color:var(--text-muted);' },
      el('span', {}, `Retail ${formatInr(l.retailPriceInr)} · 10% fee ${formatInr(cut.commissionInr)} · Net ${formatInr(cut.sellerPayoutInr)}`),
      el('div', { class: 'nav-actions' }, wishBtn, detailBtn),
    ),
  );
}

function buildMatchView(): HTMLElement {
  const cities = ['All', ...Array.from(new Set(state.listings.map((l) => l.city))).sort()];

  const pdInp = el('input', {
    id: 'query-pd-input',
    type: 'number',
    class: 'input',
    min: '48',
    max: '78',
    step: '0.5',
    value: queryPd !== null ? String(queryPd) : '',
    placeholder: 'Optional (e.g. 63)',
  });
  pdInp.addEventListener('change', () => {
    queryPd = pdInp.value ? Number(pdInp.value) : null;
  });

  const sizeSel = el('select', { id: 'query-size-select', class: 'select', 'aria-label': 'Preferred frame size' });
  for (const s of ['Any', ...FRAME_SIZES]) {
    const opt = el('option', { value: s }, s);
    if (s === querySize) opt.selected = true;
    sizeSel.append(opt);
  }
  sizeSel.addEventListener('change', () => {
    querySize = sizeSel.value as FrameSize | 'Any';
    render();
  });

  const budgetInp = el('input', {
    id: 'query-budget-input',
    type: 'number',
    class: 'input',
    min: '100',
    max: '100000',
    value: String(queryMaxBudget),
  });
  budgetInp.addEventListener('change', () => {
    const v = Number(budgetInp.value);
    if (Number.isFinite(v)) queryMaxBudget = v;
  });

  const guideBtn = el('button', { type: 'button', class: 'btn btn-sm', 'data-testid': 'open-rx-guide' }, 'Rx Guide?');
  guideBtn.addEventListener('click', () => {
    showRxGuide = true;
    render();
  });

  const runMatchBtn = el('button', { type: 'button', class: 'btn btn-primary', style: 'width:100%;', 'data-testid': 'find-matches-btn' }, 'Match My Prescription');
  runMatchBtn.addEventListener('click', () => {
    render();
    showToast('Updated prescription match rankings.');
  });

  const frameToggle = el(
    'button',
    {
      type: 'button',
      class: `btn btn-sm${filterFrameOnly ? ' btn-active' : ''}`,
      'aria-pressed': String(filterFrameOnly),
      'data-testid': 'frame-only-toggle',
    },
    filterFrameOnly ? 'Frame-Reuse Priority ✓' : 'Frame-Reuse Mode',
  );
  frameToggle.addEventListener('click', () => {
    filterFrameOnly = !filterFrameOnly;
    render();
  });

  const wishToggle = el(
    'button',
    {
      type: 'button',
      class: `btn btn-sm${filterWishlisted ? ' btn-active' : ''}`,
      'aria-pressed': String(filterWishlisted),
      'data-testid': 'wishlist-filter-toggle',
    },
    `Saved (${state.wishlistIds.length})`,
  );
  wishToggle.addEventListener('click', () => {
    filterWishlisted = !filterWishlisted;
    render();
  });

  const hideSamplesToggle = el(
    'button',
    {
      type: 'button',
      class: `btn btn-sm${filterHideSamples ? ' btn-active' : ''}`,
      'aria-pressed': String(filterHideSamples),
      'data-testid': 'hide-samples-toggle',
    },
    filterHideSamples ? 'Cloud Only ✓' : 'Hide Demo',
  );
  hideSamplesToggle.addEventListener('click', () => {
    filterHideSamples = !filterHideSamples;
    render();
  });

  const qAddInp = el('input', {
    id: 'query-add-input',
    type: 'number',
    class: 'input',
    min: '0',
    max: '4',
    step: '0.25',
    value: queryAdd !== null ? String(queryAdd) : '',
    placeholder: 'Optional (e.g. 1.00)',
  });
  qAddInp.addEventListener('change', () => {
    queryAdd = qAddInp.value ? Number(qAddInp.value) : null;
    render();
  });

  const tolSel = el('select', { id: 'query-tolerance-sel', class: 'select', 'aria-label': 'Match tolerance preset', 'data-testid': 'query-tolerance-sel' });
  for (const key of ['strict', 'standard', 'flexible'] as MatchTolerance[]) {
    const opt = el('option', { value: key }, `${TOLERANCE_PRESETS[key].label} Tolerance`);
    if (key === queryTolerance) opt.selected = true;
    tolSel.append(opt);
  }
  tolSel.addEventListener('change', () => {
    queryTolerance = tolSel.value as MatchTolerance;
    render();
  });

  const searchInp = el('input', {
    id: 'dir-search-inp',
    type: 'search',
    class: 'input',
    value: filterSearch,
    placeholder: 'Search brand, title, city...',
    'aria-label': 'Search listings',
    'data-testid': 'dir-search-inp',
  });
  searchInp.addEventListener('input', () => {
    filterSearch = searchInp.value;
    render();
  });

  const mkSel = (
    id: string,
    label: string,
    allLabel: string,
    options: string[],
    val: string,
    onSet: (v: string) => void,
  ): HTMLElement => {
    const s = el('select', { id, class: 'select', 'aria-label': label });
    for (const o of options) {
      const opt = el('option', { value: o }, o === 'All' ? allLabel : o);
      if (o === val) opt.selected = true;
      s.append(opt);
    }
    s.addEventListener('change', () => {
      onSet(s.value);
      render();
    });
    return s;
  };

  const sortSel = el('select', { id: 'dir-sort-sel', class: 'select', 'aria-label': 'Sort listings' });
  for (const [k, lbl] of [
    ['best', 'Sort: Best Match'],
    ['price_asc', 'Sort: Lowest Price'],
    ['savings_desc', 'Sort: Highest Savings'],
    ['newest', 'Sort: Newest'],
  ] as const) {
    const opt = el('option', { value: k }, lbl);
    if (k === filterSort) opt.selected = true;
    sortSel.append(opt);
  }
  sortSel.addEventListener('change', () => {
    filterSort = sortSel.value as typeof filterSort;
    render();
  });

  const matches = findMatches(state.listings, {
    rightEye: queryRight,
    leftEye: queryLeft,
    pdMm: queryPd,
    addPower: queryAdd,
    tolerance: queryTolerance,
    preferredSize: querySize,
    maxBudgetInr: queryMaxBudget,
    search: filterSearch,
    city: filterCity,
    condition: filterCondition,
    frameStyle: filterStyle,
    tierFilter: filterTier,
    frameOnlyMode: filterFrameOnly,
    hideSamples: filterHideSamples,
    onlyWishlisted: filterWishlisted,
    wishlistIds: state.wishlistIds,
    sortBy: filterSort,
  });

  const grid = el('div', { class: 'listing-grid', 'data-testid': 'match-results' });
  if (matches.length === 0) {
    grid.append(
      el(
        'div',
        { class: 'empty-state' },
        filterHideSamples
          ? 'No Cloud listings published yet. Turn off "Cloud Only" to preview demo items or publish a pair in List Glasses.'
          : 'No pairs match your filters. Try relaxing tolerance, clearing filters, or saving a buyer alert.',
      ),
    );
  } else {
    for (const m of matches) grid.append(buildMatchCard(m));
  }

  return el(
    'div',
    {},
    buildHeroSteps(),
    el(
      'div',
      { class: 'grid-2-wide' },
      el(
        'section',
        { class: 'card' },
        el('div', { class: 'listing-top' }, el('h2', {}, 'Prescription Matcher'), guideBtn),
        el('p', { class: 'card-subtitle' }, 'Example values only — a full Rx includes PD and any ADD power.'),
        buildEyePowerInputs('q-r', 'Right Eye (R)', queryRight, (n) => {
          queryRight = n;
        }),
        buildEyePowerInputs('q-l', 'Left Eye (L)', queryLeft, (n) => {
          queryLeft = n;
        }),
        el(
          'div',
          { class: 'form-grid' },
          el('div', { class: 'field' }, el('label', { for: 'query-pd-input' }, 'PD (mm, optional)'), pdInp),
          el('div', { class: 'field' }, el('label', { for: 'query-add-input' }, 'ADD (optional)'), qAddInp),
          el('div', { class: 'field' }, el('label', { for: 'query-size-select' }, 'Frame size'), sizeSel),
          el('div', { class: 'field' }, el('label', { for: 'query-budget-input' }, 'Max budget (₹)'), budgetInp),
          el('div', { class: 'field full' }, el('label', { for: 'query-tolerance-sel' }, 'Match tolerance rule'), tolSel),
        ),
        el('p', { class: 'warning-note', style: 'margin:0 0 12px;' }, `${TOLERANCE_PRESETS[queryTolerance].detail} Match scores are informational only — not medical approval.`),
        runMatchBtn,
      ),
      el(
        'section',
        { class: 'card' },
        el(
          'div',
          { class: 'listing-top', style: 'margin-bottom:10px;align-items:flex-start;flex-wrap:wrap;' },
          el('div', { style: 'flex:1 1 200px;min-width:0;' }, el('h2', {}, `Matching Pairs (${matches.length})`), el('p', { class: 'card-subtitle', style: 'margin:0;' }, 'Inspect any pair for R/L optical deltas, 10% commission breakdown, and exchange options.')),
          el('div', { class: 'nav-actions' }, frameToggle, wishToggle, hideSamplesToggle),
        ),
        el(
          'div',
          { class: 'filter-bar' },
          searchInp,
          mkSel('dir-city-sel', 'Filter by city', 'All cities', cities, filterCity, (v) => {
            filterCity = v;
          }),
          mkSel('dir-cond-sel', 'Filter by condition', 'All conditions', ['All', ...CONDITIONS], filterCondition, (v) => {
            filterCondition = v;
          }),
          mkSel('dir-style-sel', 'Filter by style', 'All styles', ['All', ...FRAME_STYLES], filterStyle, (v) => {
            filterStyle = v;
          }),
          mkSel('dir-tier-sel', 'Filter by match tier', 'All tiers', ['All', 'Exact Match', 'Close Fit', 'Frame Reuse'], filterTier, (v) => {
            filterTier = v;
          }),
          sortSel,
        ),
        grid,
      ),
    ),
  );
}

function buildListView(): HTMLElement {
  const cut = calculatePlatformCut(lstAsking);
  const banner = lastMatchBanner
    ? el(
        'div',
        { class: 'match-banner', role: 'status', 'data-testid': 'match-found-banner' },
        el('div', {}, el('strong', {}, 'MATCH FOUND: '), lastMatchBanner),
        el('button', { type: 'button', class: 'btn btn-sm' }, 'Dismiss'),
      )
    : null;
  if (banner) {
    banner.querySelector('button')?.addEventListener('click', () => {
      lastMatchBanner = '';
      render();
    });
  }

  const errNode = formError ? el('div', { class: 'error-banner', role: 'alert' }, formError) : null;

  const fileInput = el('input', { id: 'photo-upload-input', type: 'file', accept: 'image/png,image/jpeg,image/webp', class: 'sr-only' });
  const uploadZone = el('label', { for: 'photo-upload-input', class: 'upload-zone' });
  if (lstPhotoDataUrl) {
    uploadZone.append(el('img', { src: lstPhotoDataUrl, alt: 'Uploaded glasses preview', class: 'upload-preview' }));
    uploadZone.append(el('span', { style: 'font-size:0.76rem;color:var(--text-muted);' }, 'Click to replace photo'));
  } else {
    uploadZone.append(glassesIconSvg(26, 'var(--accent)'));
    uploadZone.append(el('strong', {}, '+ UPLOAD A PIC'));
    uploadZone.append(el('span', { style: 'font-size:0.76rem;color:var(--text-muted);' }, 'PNG/JPG/WebP up to 10 MB — auto-compressed & EXIF stripped'));
  }
  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    void compressImageFile(file)
      .then((res) => {
        lstPhotoDataUrl = res.dataUrl;
        formError = '';
        showToast(`Photo ready (${res.originalKb} KB → ${res.compressedKb} KB, EXIF stripped).`);
        render();
      })
      .catch((err) => {
        formError = err instanceof Error ? err.message : 'Could not process image.';
        render();
      });
  });

  const removePhotoBtn = lstPhotoDataUrl
    ? el('button', { type: 'button', class: 'btn btn-danger btn-sm', style: 'margin-bottom:10px;' }, 'Remove Photo')
    : null;
  removePhotoBtn?.addEventListener('click', () => {
    lstPhotoDataUrl = null;
    render();
  });

  const mkText = (id: string, label: string, val: string, placeholder: string, onSet: (v: string) => void): HTMLElement => {
    const inp = el('input', { id, type: 'text', class: 'input', value: val, placeholder, maxlength: '60', 'data-testid': id });
    inp.addEventListener('input', () => onSet(inp.value));
    return el('div', { class: 'field' }, el('label', { for: id }, label), inp);
  };

  const notesInp = el('textarea', { id: 'lst-notes', class: 'textarea', maxlength: '240', placeholder: 'Include case, lens coating, scratch details, or handover note...' });
  notesInp.value = lstNotes;
  notesInp.addEventListener('input', () => {
    lstNotes = notesInp.value;
  });

  const mkOptSel = (id: string, opts: readonly string[], val: string, onSet: (v: string) => void): HTMLElement => {
    const s = el('select', { id, class: 'select', 'aria-label': id });
    for (const o of opts) {
      const opt = el('option', { value: o }, o);
      if (o === val) opt.selected = true;
      s.append(opt);
    }
    s.addEventListener('change', () => onSet(s.value));
    return s;
  };

  const retailInp = el('input', { id: 'lst-retail', type: 'number', class: 'input', min: '100', max: '100000', value: String(lstRetail) });
  retailInp.addEventListener('change', () => {
    lstRetail = Number(retailInp.value);
    render();
  });
  const askingInp = el('input', { id: 'lst-asking', type: 'number', class: 'input', min: '100', max: '100000', value: String(lstAsking) });
  askingInp.addEventListener('change', () => {
    lstAsking = Number(askingInp.value);
    render();
  });
  const pdInp = el('input', { id: 'lst-pd', type: 'number', class: 'input', min: '48', max: '78', step: '0.5', value: lstPd !== null ? String(lstPd) : '', placeholder: 'Optional' });
  pdInp.addEventListener('change', () => {
    lstPd = pdInp.value ? Number(pdInp.value) : null;
  });
  const addInp = el('input', { id: 'lst-add', type: 'number', class: 'input', min: '0', max: '4', step: '0.25', value: lstAdd !== null ? String(lstAdd) : '', placeholder: 'Optional' });
  addInp.addEventListener('change', () => {
    lstAdd = addInp.value ? Number(addInp.value) : null;
  });

  const cancelEditBtn = editingListingId
    ? el('button', { type: 'button', class: 'btn btn-sm' }, 'Cancel Edit')
    : null;
  cancelEditBtn?.addEventListener('click', () => {
    resetListingForm();
    render();
  });

  const editingExisting = editingListingId ? state.listings.find((l) => l.id === editingListingId) : undefined;
  const rxFieldsLocked = Boolean(cloudUser && editingExisting?.isCloud && editingExisting.rxLocked);
  const sellerInpLocked = el('input', {
    id: 'lst-seller',
    type: 'text',
    class: 'input',
    value: cloudUser && !editingListingId ? state.activeHandle : lstSeller,
    placeholder: 'e.g., priya_blr',
    'aria-label': 'Seller alias',
  });
  if (cloudUser) {
    sellerInpLocked.disabled = true;
    sellerInpLocked.setAttribute('readonly', 'readonly');
  } else {
    sellerInpLocked.addEventListener('input', () => {
      lstSeller = sellerInpLocked.value;
    });
  }
  const conditionSel = mkOptSel('lst-condition', CONDITIONS, lstCondition, (v) => (lstCondition = v as FrameCondition));
  if (rxFieldsLocked) {
    (conditionSel as HTMLSelectElement).disabled = true;
    pdInp.disabled = true;
    addInp.disabled = true;
  }

  const form = el(
    'form',
    { novalidate: 'novalidate' },
    uploadZone,
    fileInput,
    removePhotoBtn,
    rxFieldsLocked
      ? el('div', { class: 'warning-note', role: 'status', style: 'margin-bottom:10px;' }, 'Loading private prescription from Firestore — condition and Rx fields are temporarily locked until hydration finishes.')
      : null,
    el(
      'div',
      { class: 'form-grid' },
      mkText('lst-title', 'Listing title', lstTitle, 'e.g., Slim Matte Acetate Frame', (v) => {
        lstTitle = v;
      }),
      mkText('lst-brand', 'Brand (optional)', lstBrand, 'e.g., Lenskart, Ray-Ban, Titan', (v) => {
        lstBrand = v;
      }),
      el('div', { class: 'field' }, el('label', { for: 'lst-seller' }, cloudUser ? 'Seller alias (locked to profile)' : 'Seller alias'), sellerInpLocked),
      mkText('lst-city', 'City', lstCity, 'e.g., Bengaluru', (v) => {
        lstCity = v;
      }),
      el('div', { class: 'field' }, el('label', { for: 'lst-condition' }, 'Condition'), conditionSel),
      el('div', { class: 'field' }, el('label', { for: 'lst-size' }, 'Frame size'), mkOptSel('lst-size', FRAME_SIZES, lstSize, (v) => (lstSize = v as FrameSize))),
      el('div', { class: 'field' }, el('label', { for: 'lst-style' }, 'Frame style'), mkOptSel('lst-style', FRAME_STYLES, lstStyle, (v) => (lstStyle = v as FrameStyle))),
    ),
    rxFieldsLocked
      ? el('div', { class: 'explain-box', style: 'margin:8px 0;' }, 'Exact R/L SPH, CYL, AXIS fields are locked until private/rx finishes loading.')
      : buildEyePowerInputs('lst-r', 'Right Eye (R)', lstRight, (n) => {
          lstRight = n;
        }),
    rxFieldsLocked
      ? null
      : buildEyePowerInputs('lst-l', 'Left Eye (L)', lstLeft, (n) => {
          lstLeft = n;
        }),
    el(
      'div',
      { class: 'form-grid' },
      el('div', { class: 'field' }, el('label', { for: 'lst-pd' }, 'PD (mm, optional)'), pdInp),
      el('div', { class: 'field' }, el('label', { for: 'lst-add' }, 'ADD power (optional)'), addInp),
      el('div', { class: 'field' }, el('label', { for: 'lst-retail' }, 'Original retail (₹)'), retailInp),
      el('div', { class: 'field' }, el('label', { for: 'lst-asking' }, 'Asking price (₹)'), askingInp),
      el('div', { class: 'field full' }, el('label', { for: 'lst-notes' }, 'Condition & handover notes'), notesInp),
    ),
    el(
      'div',
      { class: 'payout-box' },
      el('div', { class: 'payout-row' }, el('span', {}, 'Gross item price'), el('strong', {}, formatInr(lstAsking))),
      el('div', { class: 'payout-row' }, el('span', {}, `Platform fee (${Math.round(PLATFORM_COMMISSION_RATE * 100)}%)`), el('strong', {}, `- ${formatInr(cut.commissionInr)}`)),
      el('div', { class: 'payout-row', style: 'color:var(--success);font-weight:800;' }, el('span', {}, 'Seller net payout'), el('span', {}, formatInr(cut.sellerPayoutInr))),
      el('div', { style: 'font-size:0.73rem;color:var(--text-muted);margin-top:4px;' }, 'Fee estimate only — online payments & escrow are not active yet.'),
    ),
    el('button', { type: 'submit', class: 'btn btn-primary', style: 'width:100%;', 'data-testid': 'submit-listing-btn' }, editingListingId ? 'Save Listing Changes' : 'Publish Listing & Check Buyer Alerts'),
  );

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const payload = {
      title: lstTitle,
      brand: lstBrand,
      sellerAlias: lstSeller,
      city: lstCity,
      rightEye: lstRight,
      leftEye: lstLeft,
      pdMm: lstPd,
      addPower: lstAdd,
      condition: lstCondition,
      frameSize: lstSize,
      frameStyle: lstStyle,
      retailPriceInr: lstRetail,
      askingPriceInr: lstAsking,
      photoDataUrl: lstPhotoDataUrl,
      notes: lstNotes,
    };
    if (editingListingId) {
      const existing = state.listings.find((l) => l.id === editingListingId);
      const upd = updateListing(state, editingListingId, payload);
      if (upd.error) {
        formError = upd.error;
        render();
        return;
      }
      const updatedListing = upd.state.listings.find((l) => l.id === editingListingId);
      if (cloudUser && existing?.isCloud && updatedListing) {
        if (updatedListing.photoDataUrl && updatedListing.photoDataUrl.length > 600_000) {
          formError = 'Photo is too large for cloud sync (max ~450 KB compressed image). Please remove or resize it.';
          render();
          return;
        }
        state = upd.state;
        void saveListingCloud({ ...updatedListing, ownerId: existing.ownerId ?? cloudUser.uid, isCloud: true }, false)
          .then(() => showToast('Cloud listing updated.'))
          .catch((err) => {
            cloudSyncError = err instanceof Error ? err.message : String(err);
            render();
          });
      } else {
        state = upd.state;
        persist();
        showToast('Listing updated.');
      }
      resetListingForm();
      activeTab = 'match';
      render();
      return;
    }

    const res = addListing(state, payload);
    if (res.error || !res.listing) {
      formError = res.error ?? 'Could not add listing.';
      render();
      return;
    }
    if (cloudUser) {
      if (res.listing.photoDataUrl && res.listing.photoDataUrl.length > 600_000) {
        formError = 'Photo is too large for cloud sync (max ~450 KB compressed image). Please remove or resize it.';
        render();
        return;
      }
      const cloudItem: GlassesListing = {
        ...res.listing,
        ownerId: cloudUser.uid,
        isCloud: true,
      };
      void saveListingCloud(cloudItem, true)
        .then(() => {
          showToast(`Published "${cloudItem.title}" to Cloud Live.`);
        })
        .catch((err) => {
          cloudSyncError = err instanceof Error ? err.message : String(err);
          render();
        });
    } else {
      state = res.state;
      persist();
    }
    if (res.matchedAlerts.length > 0) {
      lastMatchBanner = `Someone needs this pair! Matched ${res.matchedAlerts.length} saved alert(s) including "${res.matchedAlerts[0].label}".`;
      showToast('MATCH FOUND — someone needs this pair!');
    } else {
      lastMatchBanner = '';
      if (!cloudUser) showToast(`Listed "${res.listing.title}". Sign in with Google to publish cross-device.`);
    }
    resetListingForm();
    render();
  });

  return el(
    'section',
    { class: 'card', style: 'max-width:780px;margin:0 auto;' },
    el('div', { class: 'listing-top' }, el('h2', {}, editingListingId ? `EDIT LISTING (${editingListingId})` : 'LIST YOUR OLD GLASSES'), cancelEditBtn),
    el('p', { class: 'card-subtitle' }, 'Turn unused prescription pairs into savings for someone else — small 10% platform commission only on successful deals.'),
    banner,
    errNode,
    form,
  );
}

function buildDealsView(): HTMLElement {
  const jsonBtn = el('button', { type: 'button', class: 'btn btn-primary btn-sm' }, 'Export JSON');
  jsonBtn.addEventListener('click', () => {
    downloadFile(serializeState(state), 'lensswap-backup.json', 'application/json');
    showToast('Exported JSON backup.');
  });

  const csvBtn = el('button', { type: 'button', class: 'btn btn-sm', 'data-testid': 'export-csv-btn' }, 'Export CSV');
  csvBtn.addEventListener('click', () => {
    downloadFile(dealsToCsv(state.deals), 'lensswap-deals.csv', 'text/csv');
    showToast('Exported deals CSV.');
  });

  const resetBtn = el('button', { type: 'button', class: 'btn btn-danger btn-sm', 'data-testid': 'reset-demo-btn' }, 'Reset Demo');
  resetBtn.addEventListener('click', () => {
    showResetConfirm = true;
    render();
  });

  const importInp = el('input', { type: 'file', accept: 'application/json', class: 'sr-only', id: 'import-ls-file' });
  const importLbl = el('label', { for: 'import-ls-file', class: 'btn btn-sm', role: 'button', tabindex: '0' }, 'Import JSON');
  importInp.addEventListener('change', async () => {
    const file = importInp.files?.[0];
    if (!file) return;
    try {
      const valid = validateImportedState(JSON.parse(await file.text()) as unknown);
      if (!valid) {
        showToast('Invalid backup schema.');
        return;
      }
      state = valid;
      applyTheme();
      persist();
      showToast('Backup imported.');
      render();
    } catch {
      showToast('Failed to parse JSON backup.');
    }
  });

  const filterDeals = (d: (typeof state.deals)[number]): boolean => {
    const isBuyerRole = !d.isCloud || (cloudUser !== null && d.buyerId === cloudUser.uid);
    const isSellerRole = !d.isCloud || (cloudUser !== null && d.sellerId === cloudUser.uid);
    if (dealFilter === 'buying') return isBuyerRole;
    if (dealFilter === 'selling') return isSellerRole;
    if (dealFilter === 'active') {
      return d.status === 'requested' || d.status === 'optometrist_check' || d.status === 'confirmed' || d.status === 'shipped_ready';
    }
    if (dealFilter === 'closed') {
      return d.status === 'completed' || d.status === 'cancelled' || d.status === 'disputed';
    }
    return true;
  };

  const pillDefs: Array<[DealFilter, string]> = [
    ['all', `All (${state.deals.length})`],
    ['buying', 'Buying'],
    ['selling', 'Selling'],
    ['active', 'Active'],
    ['closed', 'Closed / Disputed'],
  ];
  const filterRow = el('div', { class: 'pill-row', role: 'group', 'aria-label': 'Filter exchanges' });
  for (const [key, lbl] of pillDefs) {
    const p = el(
      'button',
      {
        type: 'button',
        class: 'pill-btn',
        'aria-pressed': String(dealFilter === key),
        'data-testid': `deal-filter-${key}`,
      },
      lbl,
    );
    p.addEventListener('click', () => {
      dealFilter = key;
      render();
    });
    filterRow.append(p);
  }

  const visibleDeals = state.deals.filter(filterDeals);
  const list = el('ul', { class: 'list', 'data-testid': 'deals-list' });
  if (visibleDeals.length === 0) {
    list.append(
      el(
        'li',
        { class: 'empty-state' },
        state.deals.length === 0
          ? 'No exchanges started yet. Inspect any pair in Find Match to start one.'
          : 'No exchanges match this filter.',
      ),
    );
  } else {
    for (const d of visibleDeals) {
      const checkDone = Object.values(d.checklist).filter(Boolean).length;
      const openBtn = el('button', { type: 'button', class: 'btn btn-primary btn-sm', 'data-testid': `open-deal-${d.id}` }, `Workspace (${checkDone}/4 · ${d.messages.length} msg)`);
      openBtn.addEventListener('click', () => {
        activeDealId = d.id;
        dealChatDraft = '';
        attachDealMessagesSub(d.id);
        render();
      });

      const actions = el('div', { class: 'nav-actions' }, openBtn);
      if (d.status !== 'completed' && d.status !== 'cancelled' && d.status !== 'disputed') {
        const isCloud = Boolean(d.isCloud);
        const isSeller = !isCloud || (Boolean(cloudUser) && d.sellerId === cloudUser?.uid);
        const isBuyer = !isCloud || (Boolean(cloudUser) && d.buyerId === cloudUser?.uid);
        const canAdvance =
          !isCloud ||
          (isSeller && (d.status === 'requested' || d.status === 'optometrist_check' || d.status === 'confirmed')) ||
          (isBuyer && d.status === 'shipped_ready');
        const canCancel =
          !isCloud ||
          ((d.status === 'requested' || d.status === 'optometrist_check' || d.status === 'confirmed') && (isBuyer || isSeller)) ||
          (d.status === 'shipped_ready' && isSeller);
        const canDispute =
          (d.status === 'optometrist_check' || d.status === 'confirmed' || d.status === 'shipped_ready') &&
          (isBuyer || isSeller);

        if (canAdvance) {
          const advLabel = isCloud && d.status === 'shipped_ready' ? 'Confirm Receipt' : 'Advance Step';
          const adv = el('button', { type: 'button', class: 'btn btn-success btn-sm', 'data-testid': `advance-${d.id}` }, advLabel);
          adv.addEventListener('click', () => {
            if (d.status === 'optometrist_check' && checkDone < 4) {
              showToast('Reminder: finish all 4 optometrist verification checks before handover.');
            }
            const nextState = advanceDealStatus(state, d.id, state.activeHandle);
            const nextDeal = nextState.deals.find((x) => x.id === d.id);
            if (cloudUser && d.isCloud && nextDeal) {
              void updateDealCloud(d, { status: nextDeal.status }).catch((err) => {
                cloudSyncError = err instanceof Error ? err.message : String(err);
                render();
              });
            } else {
              state = nextState;
              persist();
              render();
            }
          });
          actions.append(adv);
        }
        if (canDispute) {
          const dispute = el('button', { type: 'button', class: 'btn btn-sm', 'data-testid': `dispute-${d.id}` }, 'Flag Issue');
          dispute.addEventListener('click', () => {
            disputeDealModalId = d.id;
            disputeReasonChoice = DISPUTE_REASONS[0];
            disputeCustomNote = '';
            render();
          });
          actions.append(dispute);
        }
        if (canCancel) {
          const cancel = el('button', { type: 'button', class: 'btn btn-danger btn-sm', 'data-testid': `cancel-${d.id}` }, 'Cancel');
          cancel.addEventListener('click', () => {
            cancelDealModalId = d.id;
            cancelReasonChoice = CANCEL_REASONS[0];
            cancelCustomNote = '';
            render();
          });
          actions.append(cancel);
        }
      }

      const idx = DEAL_FLOW.indexOf(d.status);
      const track = el('div', { class: 'nav-actions' });
      if (d.status !== 'cancelled' && d.status !== 'disputed') {
        DEAL_FLOW.forEach((step, i) => {
          track.append(el('span', { class: i < idx ? 'badge badge-success' : i === idx ? 'badge badge-accent' : 'badge' }, DEAL_LABELS[step]));
        });
      }

      const reasonNote = d.disputeReason
        ? el('div', { class: 'dispute-note' }, `Dispute flagged (manual review — no live escrow/refund): ${d.disputeReason}`)
        : d.cancelReason
          ? el('div', { class: 'warning-note' }, `Cancellation reason: ${d.cancelReason}`)
          : null;

      list.append(
        el(
          'li',
          { class: 'listing-card', 'data-testid': 'deal-item' },
          el(
            'div',
            { class: 'listing-top' },
            el('div', {}, el('strong', {}, `${d.id} · ${d.listingTitle}`), el('div', { style: 'font-size:0.78rem;color:var(--text-muted);' }, `Buyer @${d.buyerAlias} ↔ Seller @${d.sellerAlias} · ${d.city}`)),
            el('div', { class: 'nav-actions' }, d.isCloud ? el('span', { class: 'badge badge-success' }, 'Cloud') : el('span', { class: 'badge' }, 'Demo'), el('span', { class: d.status === 'completed' ? 'badge badge-success' : d.status === 'cancelled' || d.status === 'disputed' ? 'badge badge-danger' : 'badge badge-accent' }, DEAL_LABELS[d.status])),
          ),
          el(
            'div',
            { class: 'nav-actions' },
            el('span', { class: 'badge badge-info' }, d.matchTier),
            el('span', { class: 'badge' }, `Gross ${formatInr(d.salePriceInr)}`),
            el('span', { class: 'badge badge-accent' }, `10% Fee ${formatInr(d.platformCutInr)}`),
            el('span', { class: 'badge badge-success' }, `Seller Net ${formatInr(d.sellerPayoutInr)}`),
            el('span', { class: 'badge' }, `Ship ${formatInr(d.shippingCostInr)}`),
          ),
          reasonNote,
          track,
          actions,
        ),
      );
    }
  }

  return el(
    'section',
    { class: 'card' },
    el(
      'div',
      { class: 'listing-top', style: 'margin-bottom:10px;flex-wrap:wrap;' },
      el('div', {}, el('h2', {}, 'Exchanges & 10% Commission'), el('p', { class: 'card-subtitle', style: 'margin-bottom:0;' }, 'No live payments or escrow yet — fee & payout figures are transparent estimates settled directly after optometrist verification.')),
      el('div', { class: 'nav-actions' }, jsonBtn, csvBtn, importLbl, importInp, resetBtn),
    ),
    filterRow,
    list,
  );
}

function buildAlertsView(): HTMLElement {
  const lblInp = el('input', { id: 'alert-label-inp', type: 'text', class: 'input', value: alertLabel, placeholder: 'e.g., Backup Reading Pair', maxlength: '50' });
  lblInp.addEventListener('input', () => {
    alertLabel = lblInp.value;
  });
  const budInp = el('input', { id: 'alert-bud-inp', type: 'number', class: 'input', min: '100', max: '100000', value: String(alertMaxBudget) });
  budInp.addEventListener('change', () => {
    alertMaxBudget = Number(budInp.value) || 1500;
  });
  const szSel = el('select', { id: 'alert-sz-sel', class: 'select', 'aria-label': 'Alert frame size' });
  for (const s of ['Any', ...FRAME_SIZES]) {
    const opt = el('option', { value: s }, s);
    if (s === alertSize) opt.selected = true;
    szSel.append(opt);
  }
  szSel.addEventListener('change', () => {
    alertSize = szSel.value as FrameSize | 'Any';
  });

  const saveAlertBtn = el('button', { type: 'button', class: 'btn btn-primary', style: 'width:100%;' }, 'Save Alert Using Current Matcher Power');
  saveAlertBtn.addEventListener('click', () => {
    const clean = sanitizeText(alertLabel, 50) || `Alert (${formatDiopter(queryRight.sph)} / ${formatDiopter(queryLeft.sph)})`;
    const alertId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `ALT-${crypto.randomUUID().slice(0, 12).toUpperCase()}`
        : `ALT-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const newAlert = {
      id: alertId,
      label: clean,
      rightEye: { ...queryRight },
      leftEye: { ...queryLeft },
      pdMm: queryPd,
      preferredSize: alertSize,
      maxBudgetInr: Math.max(100, Math.round(alertMaxBudget)),
    };
    if (cloudUser) {
      void saveAlertCloud({ ...newAlert, ownerId: cloudUser.uid, isCloud: true })
        .then(() => showToast('Saved cloud prescription match alert.'))
        .catch((err) => {
          cloudSyncError = err instanceof Error ? err.message : String(err);
          render();
        });
    } else {
      state = { ...state, alerts: [newAlert, ...state.alerts] };
      persist();
      showToast('Saved prescription match alert.');
    }
    alertLabel = '';
    render();
  });

  const list = el('ul', { class: 'list' });
  for (const a of state.alerts) {
    const liveMatches = findMatches(state.listings, {
      rightEye: a.rightEye,
      leftEye: a.leftEye,
      pdMm: a.pdMm,
      preferredSize: a.preferredSize,
      maxBudgetInr: a.maxBudgetInr,
    }).filter((m) => m.tier === 'Exact Match' || m.tier === 'Close Fit');

    const viewBtn = el('button', { type: 'button', class: 'btn btn-primary btn-sm' }, `View Matches (${liveMatches.length})`);
    viewBtn.addEventListener('click', () => {
      queryRight = { ...a.rightEye };
      queryLeft = { ...a.leftEye };
      queryPd = a.pdMm;
      querySize = a.preferredSize;
      queryMaxBudget = a.maxBudgetInr;
      activeTab = 'match';
      render();
    });

    const delBtn = el('button', { type: 'button', class: 'btn btn-danger btn-sm' }, 'Remove');
    delBtn.addEventListener('click', () => {
      if (cloudUser && a.isCloud) {
        void deleteAlertCloud(a.id).catch((err) => {
          cloudSyncError = err instanceof Error ? err.message : String(err);
          render();
        });
      } else {
        state = { ...state, alerts: state.alerts.filter((x) => x.id !== a.id) };
        persist();
        render();
      }
    });

    list.append(
      el(
        'li',
        { class: 'listing-card' },
        el('div', { class: 'listing-top' }, el('strong', {}, a.label), el('div', { class: 'nav-actions' }, a.isCloud ? el('span', { class: 'badge badge-success' }, 'Cloud') : el('span', { class: 'badge' }, 'Sample'), viewBtn, delBtn)),
        el(
          'div',
          { class: 'nav-actions' },
          el('span', { class: 'badge badge-accent' }, `R: ${formatDiopter(a.rightEye.sph)} / ${formatDiopter(a.rightEye.cyl)}`),
          el('span', { class: 'badge badge-accent' }, `L: ${formatDiopter(a.leftEye.sph)} / ${formatDiopter(a.leftEye.cyl)}`),
          el('span', { class: 'badge' }, `Frame: ${a.preferredSize}`),
          el('span', { class: 'badge badge-success' }, `Max ${formatInr(a.maxBudgetInr)}`),
        ),
      ),
    );
  }

  return el(
    'div',
    { class: 'grid-2' },
    el(
      'section',
      { class: 'card' },
      el('h2', {}, 'Create Match Alert'),
      el('p', { class: 'card-subtitle' }, 'Get an instant "MATCH FOUND" banner when a matching pair is listed.'),
      el(
        'div',
        { class: 'form-grid' },
        el('div', { class: 'field full' }, el('label', { for: 'alert-label-inp' }, 'Alert name'), lblInp),
        el('div', { class: 'field' }, el('label', { for: 'alert-sz-sel' }, 'Frame size'), szSel),
        el('div', { class: 'field' }, el('label', { for: 'alert-bud-inp' }, 'Max budget (₹)'), budInp),
      ),
      saveAlertBtn,
    ),
    el(
      'section',
      { class: 'card' },
      el('h2', {}, `Saved Alerts (${state.alerts.length})`),
      el('p', { class: 'card-subtitle' }, 'Jump straight into live matching listings for any saved prescription.'),
      list,
    ),
  );
}

function buildOptometristsView(): HTMLElement {
  const cities = ['All', ...Array.from(new Set(OPTOMETRIST_PARTNERS.map((o) => o.city))).sort()];
  const citySel = el('select', { id: 'opt-city-sel', class: 'select', 'aria-label': 'Filter optometrists by city', style: 'max-width:220px;' });
  for (const c of cities) {
    const opt = el('option', { value: c }, c);
    if (c === optCity) opt.selected = true;
    citySel.append(opt);
  }
  citySel.addEventListener('change', () => {
    optCity = citySel.value;
    render();
  });

  const copyChecklistBtn = el('button', { type: 'button', class: 'btn btn-primary btn-sm' }, 'Copy Verification Checklist');
  copyChecklistBtn.addEventListener('click', async () => {
    const txt = [
      'LensSwap India — Optometrist Verification Checklist',
      '[ ] Lensometer R/L SPH, CYL, AXIS confirmed',
      '[ ] Pupillary distance (PD) aligned with buyer',
      '[ ] Frame hinges, screws & temple alignment inspected',
      '[ ] Frame & nose pads ultrasonically cleaned/sanitized',
    ].join('\n');
    try {
      await navigator.clipboard.writeText(txt);
      showToast('Copied verification checklist.');
    } catch {
      showToast('Clipboard unavailable in this browser.');
    }
  });

  const filtered = OPTOMETRIST_PARTNERS.filter((o) => optCity === 'All' || o.city === optCity);
  const grid = el('div', { class: 'grid-3', style: 'margin-top:14px;' });
  for (const o of filtered) {
    grid.append(
      el(
        'article',
        { class: 'listing-card', 'data-testid': 'optometrist-card' },
        el('strong', {}, o.name),
        el('div', { style: 'font-size:0.8rem;color:var(--text-muted);' }, `${o.area}, ${o.city}`),
        el('div', { class: 'nav-actions' }, ...o.services.map((s) => el('span', { class: 'badge badge-info' }, s))),
      ),
    );
  }

  return el(
    'div',
    {},
    el(
      'section',
      { class: 'card' },
      el(
        'div',
        { class: 'listing-top' },
        el('div', {}, el('h2', {}, 'Optometrist Verification Guide'), el('p', { class: 'card-subtitle' }, 'No affiliated partner clinics are onboarded yet — use this checklist at any licensed local optometrist before wearing pre-owned prescription lenses.')),
        el('div', { class: 'nav-actions' }, citySel, copyChecklistBtn),
      ),
      el('div', { class: 'warning-note', style: 'margin-top:8px;' }, 'LensSwap India does not publish clinic pricing or opening hours. Confirm verification fees, lensometer availability, and timings directly with your local optical store.'),
      grid,
    ),
    buildOptometristOnboardingPanel({
      cloudUser,
      apps: optApps,
      onToast: showToast,
      onError: (msg) => {
        cloudSyncError = msg;
        render();
      },
      onRequestSignIn: () => void handleCloudSignIn(),
    }),
  );
}

function buildAdminView(): HTMLElement {
  if (!cloudUser || cloudUser.email !== ADMIN_EMAIL || !cloudUser.emailVerified) {
    return el('section', { class: 'card' }, el('h2', {}, 'Restricted'), el('p', { class: 'card-subtitle' }, 'Admin moderation requires verified admin sign-in.'));
  }
  const appList = el('div', { style: 'display:flex;flex-direction:column;gap:8px;margin-bottom:14px;' });
  if (optApps.length === 0) {
    appList.append(el('p', { class: 'card-subtitle' }, 'No clinic onboarding applications yet.'));
  } else {
    for (const a of optApps) {
      const approveBtn = el('button', { type: 'button', class: 'btn btn-primary btn-sm' }, 'Approve');
      approveBtn.addEventListener('click', () => {
        void reviewOptometristApplicationAdmin(a, 'approved')
          .then(() => showToast(`Approved ${a.clinicName}.`))
          .catch((err) => {
            cloudSyncError = err instanceof Error ? err.message : String(err);
            render();
          });
      });
      const rejectBtn = el('button', { type: 'button', class: 'btn btn-danger btn-sm' }, 'Reject');
      rejectBtn.addEventListener('click', () => {
        void reviewOptometristApplicationAdmin(a, 'rejected')
          .then(() => showToast(`Rejected ${a.clinicName}.`))
          .catch((err) => {
            cloudSyncError = err instanceof Error ? err.message : String(err);
            render();
          });
      });
      appList.append(
        el(
          'div',
          { class: 'listing-card' },
          el('div', { class: 'listing-top' }, el('strong', {}, `${a.clinicName} · ${a.city}`), el('span', { class: 'badge badge-info' }, a.status)),
          el('div', { style: 'font-size:0.78rem;color:var(--text-muted);' }, `${a.address} · Reg: ${a.registrationNo} · Fee: ${formatInr(a.lensometerFeeInr)}`),
          a.status === 'pending_review' ? el('div', { class: 'nav-actions' }, approveBtn, rejectBtn) : null,
        ),
      );
    }
  }

  const ticketList = el('div', { style: 'display:flex;flex-direction:column;gap:8px;margin-bottom:14px;' });
  if (supportTickets.length === 0) {
    ticketList.append(el('p', { class: 'card-subtitle' }, 'No support tickets submitted yet.'));
  } else {
    for (const t of supportTickets) {
      const resolveBtn = el('button', { type: 'button', class: 'btn btn-primary btn-sm' }, 'Mark Resolved');
      resolveBtn.addEventListener('click', () => {
        void updateSupportTicketStatusAdmin(t, 'resolved')
          .then(() => showToast(`Resolved ticket ${t.id}.`))
          .catch((err) => {
            cloudSyncError = err instanceof Error ? err.message : String(err);
            render();
          });
      });
      ticketList.append(
        el(
          'div',
          { class: 'listing-card' },
          el('div', { class: 'listing-top' }, el('strong', {}, t.subject), el('span', { class: 'badge badge-info' }, t.status)),
          el('div', { style: 'font-size:0.78rem;color:var(--text-muted);' }, `${t.id} · ${t.category}`),
          el('p', { style: 'font-size:0.82rem;margin:4px 0;' }, t.message),
          t.status !== 'resolved' ? el('div', { class: 'nav-actions' }, resolveBtn) : null,
        ),
      );
    }
  }

  const auditList = el('div', { style: 'display:flex;flex-direction:column;gap:6px;' });
  if (adminAuditLogs.length === 0) {
    auditList.append(el('p', { class: 'card-subtitle' }, 'No admin audit events recorded yet.'));
  } else {
    for (const log of adminAuditLogs.slice(0, 20)) {
      auditList.append(
        el('div', { class: 'explain-box', style: 'font-size:0.76rem;' }, `${log.createdAt.slice(0, 16)} · ${log.action} · ${log.targetPath} — ${log.note}`),
      );
    }
  }

  return el(
    'section',
    { class: 'card' },
    el('h2', {}, 'Admin Moderation & Audit Log'),
    el('p', { class: 'card-subtitle' }, 'Protected by Firestore isAdmin() verified email rule. Every moderation action appends an immutable /adminAuditLogs entry.'),
    el('h3', {}, `Optometrist Onboarding Applications (${optApps.length})`),
    appList,
    el('h3', {}, `Support & Grievance Tickets (${supportTickets.length})`),
    ticketList,
    el('h3', {}, `Immutable Admin Audit Log (${adminAuditLogs.length})`),
    auditList,
  );
}

function buildListingDetailModal(listing: GlassesListing): HTMLElement {
  const m = scorePrescriptionMatch(queryRight, queryLeft, queryPd, listing, queryAdd, queryTolerance);
  const cut = calculatePlatformCut(listing.askingPriceInr);
  const shipOpt = SHIPPING_OPTIONS[detailShipping];
  const buyerTotal = listing.askingPriceInr + shipOpt.costInr;

  const close = (): void => {
    detailListingId = null;
    window.history.replaceState(null, '', '#');
    render();
  };

  const closeBtn = el('button', { type: 'button', class: 'btn btn-sm', 'aria-label': 'Close listing details' }, 'Close');
  closeBtn.addEventListener('click', close);

  const shareBtn = el('button', { type: 'button', class: 'btn btn-sm' }, 'Copy Share Link');
  shareBtn.addEventListener('click', async () => {
    const shareUrl = `${window.location.origin}${window.location.pathname}#listing=${listing.id}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast('Copied direct listing link.');
    } catch {
      showToast(`Link: #listing=${listing.id}`);
    }
  });

  const shipSel = el('select', { id: 'detail-ship-sel', class: 'select', 'aria-label': 'Handover method' });
  for (const key of Object.keys(SHIPPING_OPTIONS) as ShippingMethod[]) {
    const o = SHIPPING_OPTIONS[key];
    const opt = el('option', { value: key }, `${o.label} (${formatInr(o.costInr)})`);
    if (key === detailShipping) opt.selected = true;
    shipSel.append(opt);
  }
  shipSel.addEventListener('change', () => {
    detailShipping = shipSel.value as ShippingMethod;
    render();
  });

  const isCloudListing = Boolean(listing.isCloud);
  const isOwnerListing = !isCloudListing || (Boolean(cloudUser) && listing.ownerId === cloudUser?.uid);
  const canRequestCloudDeal = !isCloudListing || (Boolean(cloudUser) && listing.ownerId !== cloudUser?.uid);

  const detCloudId = isCloudListing && cloudUser ? makeCloudDealId(listing.id, cloudUser.uid) : null;
  const existingCloudDeal = detCloudId ? state.deals.find((d) => d.id === detCloudId) : undefined;

  const dealBtn = el(
    'button',
    { type: 'button', class: 'btn btn-primary', style: 'width:100%;', 'data-testid': 'modal-request-deal-btn' },
    existingCloudDeal
      ? `Open Existing Exchange (${DEAL_LABELS[existingCloudDeal.status]})`
      : listing.sold
        ? 'Already Sold'
        : isCloudListing && !cloudUser
          ? `Sign in to Request Deal · ${formatInr(buyerTotal)}`
          : isCloudListing && listing.ownerId === cloudUser?.uid
            ? 'Your Cloud Listing (Buyers can request)'
            : `Request Deal · ${formatInr(buyerTotal)}`,
  );
  if (!existingCloudDeal && (listing.sold || (isCloudListing && cloudUser && listing.ownerId === cloudUser.uid))) {
    dealBtn.disabled = true;
  }
  dealBtn.addEventListener('click', () => {
    if (existingCloudDeal) {
      detailListingId = null;
      activeDealId = existingCloudDeal.id;
      activeTab = 'deals';
      attachDealMessagesSub(existingCloudDeal.id);
      showToast(`Opening existing exchange ${existingCloudDeal.id} (${DEAL_LABELS[existingCloudDeal.status]}).`);
      render();
      return;
    }
    if (isCloudListing && !cloudUser) {
      void handleCloudSignIn();
      return;
    }
    if (!canRequestCloudDeal) return;
    const res = createDeal(state, listing, state.activeHandle, m.tier, detailShipping);
    if (res.error || !res.deal) {
      showToast(res.error ?? 'Could not create deal.');
      return;
    }
    if (isCloudListing && cloudUser && listing.ownerId && detCloudId) {
      const summary = derivePublicRxSummary({
        condition: listing.condition,
        rightEye: listing.rightEye,
        leftEye: listing.leftEye,
        addPower: listing.addPower,
      });
      const cloudDeal = {
        ...res.deal,
        id: detCloudId,
        buyerId: cloudUser.uid,
        sellerId: listing.ownerId,
        publicRxSummary: {
          condition: listing.condition,
          rxCategory: listing.rxCategory ?? summary.rxCategory,
          rxStrengthBand: listing.rxStrengthBand ?? summary.rxStrengthBand,
          hasAstigmatism: typeof listing.hasAstigmatism === 'boolean' ? listing.hasAstigmatism : summary.hasAstigmatism,
          hasAdd: typeof listing.hasAdd === 'boolean' ? listing.hasAdd : summary.hasAdd,
        },
        isCloud: true,
      };
      void createDealCloud(cloudDeal)
        .then(() => {
          detailListingId = null;
          activeDealId = cloudDeal.id;
          activeTab = 'deals';
          attachDealMessagesSub(cloudDeal.id);
          showToast(`Cloud deal ${cloudDeal.id} created.`);
          render();
        })
        .catch((err) => {
          cloudSyncError = err instanceof Error ? err.message : String(err);
          render();
        });
      return;
    }
    state = res.state;
    persist();
    detailListingId = null;
    activeDealId = res.deal.id;
    activeTab = 'deals';
    showToast(`Deal ${res.deal.id} opened.`);
    render();
  });

  const editBtn = el('button', { type: 'button', class: 'btn btn-sm', 'data-testid': 'modal-edit-listing' }, 'Edit');
  editBtn.addEventListener('click', () => startEditingListing(listing));
  const soldBtn = el('button', { type: 'button', class: 'btn btn-sm' }, listing.sold ? 'Relist Pair' : 'Mark Sold');
  soldBtn.addEventListener('click', () => {
    if (cloudUser && isCloudListing) {
      void updateListingSoldCloud(listing.id, !listing.sold)
        .then(() => showToast(listing.sold ? 'Relisted cloud pair.' : 'Marked cloud pair as sold.'))
        .catch((err) => {
          cloudSyncError = err instanceof Error ? err.message : String(err);
          render();
        });
    } else {
      state = toggleListingSold(state, listing.id);
      persist();
      showToast(listing.sold ? 'Relisted pair.' : 'Marked as sold.');
      render();
    }
  });
  const delBtn = el('button', { type: 'button', class: 'btn btn-danger btn-sm' }, 'Delete');
  delBtn.addEventListener('click', () => {
    const activeDealOnListing = state.deals.find(
      (d) => d.listingId === listing.id && d.status !== 'cancelled' && d.status !== 'completed',
    );
    if (activeDealOnListing) {
      showToast(`Cannot delete while active exchange ${activeDealOnListing.id} exists. Cancel or complete it first.`);
      return;
    }
    if (cloudUser && isCloudListing) {
      void deleteListingCloud(listing.id)
        .then(() => {
          close();
          showToast('Cloud listing removed.');
        })
        .catch((err) => {
          cloudSyncError = err instanceof Error ? err.message : String(err);
          render();
        });
    } else {
      state = deleteListing(state, listing.id);
      persist();
      close();
      showToast('Listing removed.');
    }
  });

  const ownerControls = isOwnerListing ? el('div', { class: 'nav-actions' }, editBtn, soldBtn, delBtn) : null;
  const explainList = el('ul', {}, ...m.explanation.map((line) => el('li', {}, line)));
  const detailMeta = [
    listing.id,
    listing.brand ? listing.brand : null,
    `@${listing.sellerAlias}`,
    listing.city,
    listing.frameStyle,
    listing.frameSize,
    listing.isCloud ? 'Cloud' : 'Demo Sample',
  ]
    .filter(Boolean)
    .join(' · ');

  const backdrop = el(
    'div',
    { class: 'modal-backdrop', role: 'dialog', 'aria-modal': 'true', 'aria-label': listing.title },
    el(
      'div',
      { class: 'modal' },
      el('div', { class: 'listing-top' }, el('h2', {}, listing.title), closeBtn),
      el('p', { class: 'card-subtitle' }, detailMeta),
      listing.photoDataUrl && validateSafeImageDataUrl(listing.photoDataUrl)
        ? el('div', { class: 'glasses-visual', style: 'height:170px;margin-bottom:12px;' }, el('img', { src: listing.photoDataUrl, alt: listing.title }))
        : el('div', { class: 'glasses-visual', style: 'margin-bottom:12px;' }, glassesIconSvg(40)),
      listing.notes ? el('p', { style: 'font-size:0.85rem;margin:0 0 10px;' }, listing.notes) : null,
      listing.rxLocked
        ? el('h3', {}, 'Exact Prescription Protected (Seller Privacy)')
        : el('h3', {}, `Optical Comparison: ${m.tier} (${m.score}% · ${TOLERANCE_PRESETS[m.toleranceUsed].label} Preset)`),
      listing.rxLocked
        ? el(
            'div',
            { class: 'explain-box', style: 'margin-bottom:10px;' },
            el('span', {}, `Public summary: ${listing.rxCategory ?? 'Prescription'} · ${listing.rxStrengthBand ?? 'Summary'}${listing.hasAstigmatism ? ' · Astigmatism' : ''}${listing.hasAdd ? ' · Reading ADD' : ''}. Exact R/L SPH, CYL, AXIS, PD, and ADD unlock only after the seller moves your exchange request to Optometrist Check.`),
          )
        : el(
            'div',
            { class: 'rx-table', style: 'margin-bottom:10px;' },
            el('span', { class: 'rx-head' }, 'Eye'),
            el('span', { class: 'rx-head' }, 'Listed SPH / CYL / AXIS'),
            el('span', { class: 'rx-head' }, 'ΔSPH / ΔCYL'),
            el('span', { class: 'rx-head' }, 'ΔAXIS'),
            el('strong', {}, 'R'),
            el('span', {}, `${formatDiopter(listing.rightEye.sph)} / ${formatDiopter(listing.rightEye.cyl)} / ${listing.rightEye.axis}°`),
            el('span', {}, `${m.deltaRightSph.toFixed(2)} / ${m.deltaRightCyl.toFixed(2)}`),
            el('span', {}, `${m.deltaRightAxis}°`),
            el('strong', {}, 'L'),
            el('span', {}, `${formatDiopter(listing.leftEye.sph)} / ${formatDiopter(listing.leftEye.cyl)} / ${listing.leftEye.axis}°`),
            el('span', {}, `${m.deltaLeftSph.toFixed(2)} / ${m.deltaLeftCyl.toFixed(2)}`),
            el('span', {}, `${m.deltaLeftAxis}°`),
          ),
      listing.rxLocked
        ? null
        : el(
            'div',
            { style: 'font-size:0.78rem;color:var(--text-muted);margin-bottom:8px;' },
            `PD: ${listing.pdMm ?? 'N/A'} mm (Δ${m.deltaPd ?? 'N/A'}) · ADD: ${listing.addPower !== null ? formatDiopter(listing.addPower) : 'None'}${m.deltaAdd !== null ? ` (Δ${m.deltaAdd.toFixed(2)} D)` : ''}`,
          ),
      el('div', { class: 'explain-box', style: 'margin-bottom:8px;' }, el('strong', { style: 'color:var(--text);' }, 'Why this score?'), explainList),
      el('div', { class: 'warning-note', style: 'margin-bottom:10px;' }, m.medicalWarning),
      el('div', { class: 'field', style: 'margin-bottom:10px;' }, el('label', { for: 'detail-ship-sel' }, 'Handover / shipping option (sample estimate)'), shipSel),
      el(
        'div',
        { class: 'payout-box' },
        el('div', { class: 'payout-row' }, el('span', {}, 'Gross item price'), el('strong', {}, formatInr(listing.askingPriceInr))),
        el('div', { class: 'payout-row' }, el('span', {}, 'Platform fee (10%)'), el('strong', {}, formatInr(cut.commissionInr))),
        el('div', { class: 'payout-row', style: 'color:var(--success);font-weight:800;' }, el('span', {}, 'Seller net payout'), el('span', {}, formatInr(cut.sellerPayoutInr))),
        el('div', { class: 'payout-row' }, el('span', {}, `${shipOpt.label} (est.)`), el('strong', {}, formatInr(shipOpt.costInr))),
        el('div', { style: 'font-size:0.73rem;color:var(--text-muted);margin-top:4px;' }, 'No live payments or escrow are active yet — settle directly after optometrist verification.'),
      ),
      dealBtn,
      el('div', { class: 'nav-actions', style: 'margin-top:12px;justify-content:space-between;' }, shareBtn, ownerControls),
    ),
  );
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });
  return backdrop;
}

function buildDealWorkspaceModal(dealId: string): HTMLElement | null {
  const deal = state.deals.find((d) => d.id === dealId);
  if (!deal) return null;
  const linkedListing = state.listings.find((l) => l.id === deal.listingId);

  const close = (): void => {
    activeDealId = null;
    attachDealMessagesSub(null);
    render();
  };
  const closeBtn = el('button', { type: 'button', class: 'btn btn-sm', 'aria-label': 'Close deal workspace' }, 'Close');
  closeBtn.addEventListener('click', close);

  const isCloudDeal = Boolean(deal.isCloud);
  const canEditChecklist =
    !isCloudDeal ||
    (Boolean(cloudUser) &&
      deal.sellerId === cloudUser?.uid &&
      (deal.status === 'requested' || deal.status === 'optometrist_check' || deal.status === 'confirmed'));

  const checklistEl = el('div', { class: 'checklist' });
  const items: Array<[keyof OptometristChecklist, string]> = [
    ['powerChecked', 'Lensometer power checked (R & L SPH/CYL/AXIS)'],
    ['pdAligned', 'Pupillary distance (PD) aligned for buyer'],
    ['frameInspected', 'Frame hinges, screws & temple fit inspected'],
    ['sanitized', 'Frame & nose pads sanitized before handover'],
  ];
  for (const [key, label] of items) {
    const cb = el('input', { type: 'checkbox', 'data-testid': `chk-${key}` });
    cb.checked = deal.checklist[key];
    if (!canEditChecklist) cb.disabled = true;
    cb.addEventListener('change', () => {
      if (!canEditChecklist) return;
      if (cloudUser && deal.isCloud) {
        const nextChecklist = { ...deal.checklist, [key]: !deal.checklist[key] };
        void updateDealCloud(deal, { checklist: nextChecklist }).catch((err) => {
          cloudSyncError = err instanceof Error ? err.message : String(err);
          render();
        });
      } else {
        state = toggleDealChecklistItem(state, deal.id, key);
        persist();
        render();
      }
    });
    checklistEl.append(el('label', { class: 'check-row' }, cb, el('span', {}, label)));
  }

  const chatBox = el('div', { class: 'chat-box', 'data-testid': 'deal-chat-box' });
  for (const m of deal.messages) {
    const isBuyerMsg = isCloudDeal && m.senderId && m.senderId === deal.buyerId;
    const isSellerMsg = isCloudDeal && m.senderId && m.senderId === deal.sellerId;
    const displayAlias =
      (isBuyerMsg && deal.buyerAnonymized) || (isSellerMsg && deal.sellerAnonymized)
        ? 'Deleted User'
        : `@${m.senderAlias}`;
    const roleTag = isSellerMsg ? ' (Seller)' : isBuyerMsg ? ' (Buyer)' : '';
    chatBox.append(
      el('div', { class: 'chat-msg' }, el('div', { class: 'chat-meta' }, `${displayAlias}${roleTag}`), el('div', {}, m.text)),
    );
  }

  const msgInp = el('input', { id: 'deal-msg-inp', type: 'text', class: 'input', maxlength: '300', placeholder: 'Coordinate pickup time or optometrist shop...', 'data-testid': 'deal-msg-inp' });
  msgInp.value = dealChatDraft;
  msgInp.addEventListener('input', () => {
    dealChatDraft = msgInp.value;
  });

  const sendForm = el('form', { style: 'display:flex;gap:8px;margin-bottom:12px;' }, msgInp, el('button', { type: 'submit', class: 'btn btn-primary btn-sm', 'data-testid': 'deal-msg-send' }, 'Send'));
  sendForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const senderAlias =
      isCloudDeal && cloudUser
        ? deal.buyerId === cloudUser.uid
          ? deal.buyerAlias
          : deal.sellerAlias
        : state.activeHandle;
    const res = addDealMessage(state, deal.id, senderAlias, msgInp.value);
    if (res.error) {
      showToast(res.error);
      return;
    }
    const updatedDeal = res.state.deals.find((d) => d.id === deal.id);
    const newest = updatedDeal?.messages[updatedDeal.messages.length - 1];
    if (cloudUser && deal.isCloud && newest) {
      dealChatDraft = '';
      void sendDealMessageCloud(deal.id, newest)
        .then(() => render())
        .catch((err) => {
          cloudSyncError = err instanceof Error ? err.message : String(err);
          render();
        });
      return;
    }
    state = res.state;
    dealChatDraft = '';
    persist();
    render();
  });

  const receiptBtn = el('button', { type: 'button', class: 'btn btn-sm', 'data-testid': 'download-receipt-btn' }, 'Download Receipt');
  receiptBtn.addEventListener('click', () => {
    downloadFile(formatDealReceiptText(deal, linkedListing), `${deal.id}-receipt.txt`, 'text/plain');
    showToast('Downloaded deal receipt.');
  });

  const printBtn = el('button', { type: 'button', class: 'btn btn-sm' }, 'Print');
  printBtn.addEventListener('click', () => window.print());

  const markSoldBtn =
    isCloudDeal &&
    cloudUser &&
    deal.sellerId === cloudUser.uid &&
    deal.status === 'completed' &&
    linkedListing &&
    !linkedListing.sold
      ? el('button', { type: 'button', class: 'btn btn-success btn-sm' }, 'Mark Listing Sold')
      : null;
  markSoldBtn?.addEventListener('click', () => {
    if (!linkedListing) return;
    void updateListingSoldCloud(linkedListing.id, true)
      .then(() => showToast('Marked listing as sold.'))
      .catch((err) => {
        cloudSyncError = err instanceof Error ? err.message : String(err);
        render();
      });
  });

  const chatOpen = deal.status !== 'completed' && deal.status !== 'cancelled';
  const reasonBanner = deal.disputeReason
    ? el('div', { class: 'dispute-note', style: 'margin-bottom:10px;' }, `Dispute flagged (manual review — no live escrow/refund): ${deal.disputeReason}`)
    : deal.cancelReason
      ? el('div', { class: 'warning-note', style: 'margin-bottom:10px;' }, `Cancellation reason: ${deal.cancelReason}`)
      : null;

  const timelineEl =
    deal.timeline && deal.timeline.length > 0
      ? el(
          'ul',
          { class: 'timeline-list', 'data-testid': 'deal-timeline' },
          ...deal.timeline.map((ev) =>
            el('li', { class: 'timeline-item' }, el('div', { class: 'timeline-meta' }, `${ev.at.slice(0, 16).replace('T', ' ')} · @${ev.actor}`), el('div', {}, ev.note)),
          ),
        )
      : null;

  const backdrop = el(
    'div',
    { class: 'modal-backdrop', role: 'dialog', 'aria-modal': 'true', 'aria-label': `Deal ${deal.id} workspace` },
    el(
      'div',
      { class: 'modal' },
      el('div', { class: 'listing-top' }, el('h2', {}, `${deal.id} · ${deal.listingTitle}`), closeBtn),
      el('p', { class: 'card-subtitle' }, `Buyer @${deal.buyerAlias} ↔ Seller @${deal.sellerAlias} · Status: ${DEAL_LABELS[deal.status]}`),
      reasonBanner,
      el('div', { class: 'warning-note', style: 'margin-bottom:10px;' }, 'Payments, escrow, and automated refunds are NOT live yet. Always verify lenses with a licensed optometrist.'),
      el('h3', {}, 'Optometrist Verification Checklist'),
      checklistEl,
      timelineEl ? el('h3', {}, 'Transaction History') : null,
      timelineEl,
      el('h3', {}, deal.isCloud ? 'Buyer–Seller Messages (Cloud Synced)' : 'Buyer–Seller Messages (Local Demo Thread)'),
      chatBox,
      chatOpen ? sendForm : el('p', { class: 'card-subtitle' }, 'This exchange is closed — new messages are disabled.'),
      el('div', { class: 'nav-actions' }, markSoldBtn, receiptBtn, printBtn),
    ),
  );
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });
  return backdrop;
}

function buildCancelDealModal(dealId: string): HTMLElement | null {
  const deal = state.deals.find((d) => d.id === dealId);
  if (!deal) return null;
  const close = (): void => {
    cancelDealModalId = null;
    render();
  };
  const sel = el('select', { id: 'cancel-reason-sel', class: 'select', 'aria-label': 'Cancellation reason' });
  for (const r of CANCEL_REASONS) {
    const opt = el('option', { value: r }, r);
    if (r === cancelReasonChoice) opt.selected = true;
    sel.append(opt);
  }
  sel.addEventListener('change', () => {
    cancelReasonChoice = sel.value;
  });
  const noteInp = el('input', { id: 'cancel-custom-inp', type: 'text', class: 'input', maxlength: '120', placeholder: 'Optional note (e.g., lens power off by 0.75D)...' });
  noteInp.value = cancelCustomNote;
  noteInp.addEventListener('input', () => {
    cancelCustomNote = noteInp.value;
  });
  const confirmBtn = el('button', { type: 'button', class: 'btn btn-danger', 'data-testid': 'confirm-cancel-deal-btn' }, 'Confirm Cancellation');
  confirmBtn.addEventListener('click', () => {
    const fullReason = sanitizeText(cancelCustomNote ? `${cancelReasonChoice} — ${cancelCustomNote}` : cancelReasonChoice, 160);
    if (cloudUser && deal.isCloud) {
      void updateDealCloud(deal, { status: 'cancelled', cancelReason: fullReason })
        .then(() => {
          showToast('Cloud exchange cancelled.');
          close();
        })
        .catch((err) => {
          cloudSyncError = err instanceof Error ? err.message : String(err);
          close();
        });
      return;
    }
    state = cancelDeal(state, deal.id, fullReason, state.activeHandle);
    persist();
    showToast('Exchange cancelled.');
    close();
  });
  const backdrop = el(
    'div',
    { class: 'modal-backdrop', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Cancel exchange' },
    el(
      'div',
      { class: 'modal' },
      el('h2', {}, `Cancel ${deal.id}?`),
      el('p', { class: 'card-subtitle' }, 'Select a reason to keep the transaction history transparent. No automated refunds apply because payments are not live.'),
      el('div', { class: 'field', style: 'margin-bottom:10px;' }, el('label', { for: 'cancel-reason-sel' }, 'Reason'), sel),
      el('div', { class: 'field', style: 'margin-bottom:12px;' }, el('label', { for: 'cancel-custom-inp' }, 'Additional note (optional)'), noteInp),
      el('div', { class: 'nav-actions' }, confirmBtn, el('button', { type: 'button', class: 'btn', 'data-testid': 'dismiss-cancel-modal' }, 'Keep Active')),
    ),
  );
  backdrop.querySelector('[data-testid="dismiss-cancel-modal"]')?.addEventListener('click', close);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });
  return backdrop;
}

function buildDisputeDealModal(dealId: string): HTMLElement | null {
  const deal = state.deals.find((d) => d.id === dealId);
  if (!deal) return null;
  const close = (): void => {
    disputeDealModalId = null;
    render();
  };
  const sel = el('select', { id: 'dispute-reason-sel', class: 'select', 'aria-label': 'Dispute reason' });
  for (const r of DISPUTE_REASONS) {
    const opt = el('option', { value: r }, r);
    if (r === disputeReasonChoice) opt.selected = true;
    sel.append(opt);
  }
  sel.addEventListener('change', () => {
    disputeReasonChoice = sel.value;
  });
  const noteInp = el('input', { id: 'dispute-custom-inp', type: 'text', class: 'input', maxlength: '140', placeholder: 'Describe issue for manual review...' });
  noteInp.value = disputeCustomNote;
  noteInp.addEventListener('input', () => {
    disputeCustomNote = noteInp.value;
  });
  const confirmBtn = el('button', { type: 'button', class: 'btn btn-danger', 'data-testid': 'confirm-dispute-deal-btn' }, 'Flag for Manual Review');
  confirmBtn.addEventListener('click', () => {
    const fullReason = sanitizeText(disputeCustomNote ? `${disputeReasonChoice} — ${disputeCustomNote}` : disputeReasonChoice, 200);
    if (cloudUser && deal.isCloud) {
      void updateDealCloud(deal, { status: 'disputed', disputeReason: fullReason })
        .then(() => {
          showToast('Exchange flagged as disputed (manual review).');
          close();
        })
        .catch((err) => {
          cloudSyncError = err instanceof Error ? err.message : String(err);
          close();
        });
      return;
    }
    state = flagDealDispute(state, deal.id, fullReason, state.activeHandle);
    persist();
    showToast('Exchange flagged as disputed (manual review).');
    close();
  });
  const backdrop = el(
    'div',
    { class: 'modal-backdrop', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Flag exchange issue' },
    el(
      'div',
      { class: 'modal' },
      el('h2', {}, `Flag Issue on ${deal.id}`),
      el('div', { class: 'dispute-note', style: 'margin-bottom:10px;' }, 'Important: LensSwap does NOT hold funds in escrow or issue automated refunds. Flagging records the issue for direct buyer–seller resolution.'),
      el('div', { class: 'field', style: 'margin-bottom:10px;' }, el('label', { for: 'dispute-reason-sel' }, 'Issue category'), sel),
      el('div', { class: 'field', style: 'margin-bottom:12px;' }, el('label', { for: 'dispute-custom-inp' }, 'Details (optional)'), noteInp),
      el('div', { class: 'nav-actions' }, confirmBtn, el('button', { type: 'button', class: 'btn', 'data-testid': 'dismiss-dispute-modal' }, 'Close')),
    ),
  );
  backdrop.querySelector('[data-testid="dismiss-dispute-modal"]')?.addEventListener('click', close);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });
  return backdrop;
}

function buildRxGuideModal(): HTMLElement {
  const close = (): void => {
    showRxGuide = false;
    render();
  };
  const closeBtn = el('button', { type: 'button', class: 'btn btn-sm', 'aria-label': 'Close prescription guide' }, 'Close');
  closeBtn.addEventListener('click', close);

  const entries = el('div', { class: 'list' });
  for (const g of RX_GLOSSARY) {
    entries.append(
      el(
        'div',
        { class: 'listing-card' },
        el('div', { class: 'listing-top' }, el('strong', {}, `${g.term} — ${g.fullName}`), el('span', { class: 'badge badge-accent' }, g.typicalRange)),
        el('div', { style: 'font-size:0.83rem;color:var(--text-muted);' }, g.plainMeaning),
      ),
    );
  }

  const backdrop = el(
    'div',
    { class: 'modal-backdrop', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Prescription reading guide' },
    el(
      'div',
      { class: 'modal' },
      el('div', { class: 'listing-top' }, el('h2', {}, 'How to Read Your Prescription'), closeBtn),
      el('p', { class: 'card-subtitle' }, 'Copy values from your optometrist slip. Matching is informational only — never medical approval.'),
      entries,
    ),
  );
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });
  return backdrop;
}

function buildPrivacyModal(): HTMLElement {
  const close = (): void => {
    showPrivacyModal = false;
    deleteConfirmChecked = false;
    render();
  };
  const closeBtn = el('button', { type: 'button', class: 'btn btn-sm', 'aria-label': 'Close privacy and data modal' }, 'Close');
  closeBtn.addEventListener('click', close);

  const exportJsonBtn = el('button', { type: 'button', class: 'btn btn-primary btn-sm' }, 'Export JSON');
  exportJsonBtn.addEventListener('click', () => {
    downloadFile(serializeState(state), `lensswap-india-export-${new Date().toISOString().slice(0, 10)}.json`, 'application/json');
    showToast('Exported JSON copy of your visible data.');
  });

  const exportCsvBtn = el('button', { type: 'button', class: 'btn btn-sm' }, 'Export CSV');
  exportCsvBtn.addEventListener('click', () => {
    downloadFile(dealsToCsv(state.deals), `lensswap-exchanges-${new Date().toISOString().slice(0, 10)}.csv`, 'text/csv');
    showToast('Exported exchange CSV.');
  });

  const confirmCb = el('input', { type: 'checkbox', id: 'delete-confirm-cb', 'data-testid': 'delete-confirm-cb' });
  confirmCb.checked = deleteConfirmChecked;
  confirmCb.addEventListener('change', () => {
    deleteConfirmChecked = confirmCb.checked;
    render();
  });

  const deleteAllBtn = el(
    'button',
    { type: 'button', class: 'btn btn-danger btn-sm', 'data-testid': 'delete-my-data-btn' },
    isDeletingData ? 'Deleting...' : cloudUser ? 'Delete My Cloud & Local Data' : 'Delete All Local Data',
  );
  if (!deleteConfirmChecked || isDeletingData) deleteAllBtn.disabled = true;
  deleteAllBtn.addEventListener('click', () => {
    if (!deleteConfirmChecked || isDeletingData) return;
    isDeletingData = true;
    render();
    const finishLocal = (msg: string): void => {
      state = clearLocalData();
      localBaselineListings = [];
      cloudListings = [];
      detailListingId = null;
      activeDealId = null;
      isDeletingData = false;
      deleteConfirmChecked = false;
      showPrivacyModal = false;
      showToast(msg);
      render();
    };
    if (cloudUser) {
      const targetUser = cloudUser;
      void ensureRecentAuth(targetUser)
        .then(() => deleteMyCloudData(targetUser.uid))
        .then((res) => {
          if (res.errors.length > 0) {
            isDeletingData = false;
            cloudSyncError = `Partial deletion completed (${res.deletedCount} deleted, ${res.anonymizedDeals} deals anonymized). Retry for: ${res.errors.join(' | ')}`;
            render();
            return;
          }
          clearCloudSubscriptions();
          void deleteAuthAccount(targetUser).then((authRes) => {
            if (!authRes.deleted) {
              void signOutUser();
              finishLocal(
                `Deleted ${res.deletedAlerts} alerts, ${res.deletedRxDocs} private Rx docs, ${res.deletedListings} listings, wishlist, handle & profile; anonymized ${res.anonymizedDeals}/${res.retainedAuditRecords} deals. Auth user deletion requires retry (${authRes.error ?? 're-auth needed'}).`,
              );
              return;
            }
            finishLocal(
              `Deleted ${res.deletedAlerts} alerts, ${res.deletedRxDocs} private Rx docs, ${res.deletedListings} listings, wishlist, handle, profile & Firebase Auth account; anonymized ${res.anonymizedDeals}/${res.retainedAuditRecords} retained deals.`,
            );
          });
        })
        .catch((err) => {
          isDeletingData = false;
          cloudSyncError = err instanceof Error ? err.message : String(err);
          render();
        });
    } else {
      finishLocal('Cleared all local browser data.');
    }
  });

  const backdrop = el(
    'div',
    { class: 'modal-backdrop', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Privacy, transparency, and data controls' },
    el(
      'div',
      { class: 'modal' },
      el('div', { class: 'listing-top' }, el('h2', {}, 'Privacy, Transparency & Your Data'), closeBtn),
      buildNotificationPrefsSection({
        cloudUser,
        prefs: notifPrefs,
        onLocalChange: (next) => {
          notifPrefs = next;
          render();
        },
        onToast: showToast,
        onError: (msg) => {
          cloudSyncError = msg;
          render();
        },
      }),
      el(
        'div',
        { class: 'explain-box', style: 'margin-bottom:10px;' },
        el('strong', { style: 'color:var(--text);' }, 'What is live vs simulated'),
        el(
          'ul',
          {},
          el('li', {}, 'Live when signed in: Firebase Auth (Google Sign-In) & Cloud Firestore database (lensswap-india-db).'),
          el('li', {}, 'NOT live: payment collection, escrow, automated refunds, courier API tracking, and affiliated optometrist bookings.'),
          el('li', {}, 'Demo records: listings marked "Demo Sample" and sample alerts are illustrative only.'),
          el('li', {}, 'Medical notice: Rx comparison is informational only — never clinical suitability or medical advice. Verify lenses with a licensed optometrist.'),
        ),
      ),
      el(
        'div',
        { class: 'explain-box', style: 'margin-bottom:12px;' },
        el('strong', { style: 'color:var(--text);' }, 'Privacy, retention & anonymization'),
        el(
          'ul',
          {},
          el('li', {}, 'Seller exact prescriptions live separately in /listings/{id}/private/rx — unreadable by unrelated users; unlocked and immutably snapshotted only after the seller approves Optometrist Check.'),
          el('li', {}, 'Public catalog listings contain only coarse strength bands and frame metadata (no SPH/CYL/AXIS/PD/ADD).'),
          el('li', {}, 'No email addresses, phone numbers, or home addresses are stored in Firestore profiles. Uploaded photos are canvas-compressed on-device (stripping EXIF metadata).'),
          el('li', {}, 'Account deletion (requires recent sign-in within 5 min) deletes profile, wishlist, alerts, private Rx docs, listings, and local data, then signs you out. Retained two-party deals are anonymized ("Deleted User") in Firestore; historical immutable message documents (prior pseudonymous handle masked as "Deleted User" in the UI) and accepted-deal immutable rxSnapshot records remain strictly for counterparty dispute integrity.'),
        ),
      ),
      el('div', { class: 'nav-actions', style: 'margin-bottom:14px;' }, exportJsonBtn, exportCsvBtn),
      el('h3', {}, 'Delete Your Data'),
      el('label', { class: 'check-row', style: 'margin-bottom:10px;' }, confirmCb, el('span', {}, 'I understand this deletes my profile, wishlist, alerts, listings, private Rx records, and local data, and anonymizes my alias on retained deals.')),
      deleteAllBtn,
    ),
  );
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });
  return backdrop;
}

function buildResetConfirmModal(): HTMLElement {
  const close = (): void => {
    showResetConfirm = false;
    render();
  };
  const confirmBtn = el('button', { type: 'button', class: 'btn btn-danger', 'data-testid': 'confirm-reset-btn' }, 'Yes, Reset Demo Data');
  confirmBtn.addEventListener('click', () => {
    state = resetStorage();
    showResetConfirm = false;
    detailListingId = null;
    activeDealId = null;
    applyTheme();
    showToast('Demo workspace reset to defaults.');
    render();
  });
  const cancelBtn = el('button', { type: 'button', class: 'btn' }, 'Cancel');
  cancelBtn.addEventListener('click', close);

  const backdrop = el(
    'div',
    { class: 'modal-backdrop', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Confirm reset' },
    el(
      'div',
      { class: 'modal' },
      el('h2', {}, 'Reset Demo Data?'),
      el('p', { class: 'card-subtitle' }, 'This clears local listings, deals, alerts, and saved items in this browser and restores sample data.'),
      el('div', { class: 'nav-actions' }, confirmBtn, cancelBtn),
    ),
  );
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });
  return backdrop;
}

function render(): void {
  const root = document.getElementById('app');
  if (!root) return;
  const activeEl = document.activeElement;
  const restoreSearchFocus = activeEl instanceof HTMLInputElement && activeEl.id === 'dir-search-inp';
  const selStart = restoreSearchFocus ? activeEl.selectionStart : null;
  const selEnd = restoreSearchFocus ? activeEl.selectionEnd : null;
  root.replaceChildren();

  const notice = el(
    'div',
    { class: 'notice-strip' },
    el(
      'span',
      {},
      cloudUser
        ? 'Cloud Live (Firebase Auth + Firestore · no live payments/escrow) · Verify Rx & PD with a licensed optometrist.'
        : 'Demo Preview · Sign in with Google for cloud sync · No live payments/escrow · Verify Rx & PD with a licensed optometrist.',
    ),
    el('span', { class: 'badge badge-accent' }, '10% Fee Estimate'),
  );

  let errorBanner: HTMLElement | null = null;
  if (cloudAuthError || cloudSyncError) {
    const dismissBtn = el('button', { type: 'button', class: 'btn btn-sm' }, 'Dismiss');
    dismissBtn.addEventListener('click', () => {
      cloudAuthError = '';
      cloudAuthStandaloneUrl = undefined;
      cloudSyncError = '';
      render();
    });
    const openLink = cloudAuthStandaloneUrl
      ? el(
          'a',
          {
            href: cloudAuthStandaloneUrl,
            target: '_blank',
            rel: 'noopener noreferrer',
            class: 'btn btn-primary btn-sm',
          },
          'Open in Browser to Sign In',
        )
      : null;
    errorBanner = el(
      'div',
      {
        class: 'notice-strip',
        role: 'alert',
        'data-testid': 'cloud-error-banner',
        style: 'border-color:var(--danger);background:rgba(239,68,68,0.12);color:var(--text);',
      },
      el('span', {}, cloudAuthError || cloudSyncError),
      el('div', { class: 'nav-actions' }, openLink, dismissBtn),
    );
  }

  const offlineBanner = isOffline
    ? el(
        'div',
        { class: 'notice-strip', role: 'status', 'data-testid': 'offline-banner' },
        el('span', {}, 'Offline mode: showing cached local view. Cloud sync and writes resume automatically when reconnected.'),
      )
    : null;

  const main = el('main', { id: 'main-content', tabindex: '-1' });
  main.append(buildKpiRow());
  if (activeTab === 'match') main.append(buildMatchView());
  else if (activeTab === 'list') main.append(buildListView());
  else if (activeTab === 'deals') main.append(buildDealsView());
  else if (activeTab === 'alerts') main.append(buildAlertsView());
  else if (activeTab === 'admin') main.append(buildAdminView());
  else main.append(buildOptometristsView());

  const privacyBtn = el(
    'button',
    { type: 'button', class: 'btn btn-sm', style: 'margin-left:8px;', 'data-testid': 'open-privacy-modal' },
    'Privacy & Data',
  );
  privacyBtn.addEventListener('click', () => {
    showPrivacyModal = true;
    deleteConfirmChecked = false;
    render();
  });

  const legalBtn = el(
    'button',
    { type: 'button', class: 'btn btn-sm', style: 'margin-left:6px;', 'data-testid': 'open-legal-modal' },
    'Legal & Support',
  );
  legalBtn.addEventListener('click', () => {
    showLegalModal = true;
    render();
  });

  const footer = el(
    'footer',
    { class: 'footer' },
    'Original clean-room implementation inspired by ',
    el('a', { href: 'https://www.instagram.com/reel/DgXkjJYRvTI/', target: '_blank', rel: 'noopener noreferrer' }, '@uvichar_'),
    cloudUser ? ' · MIT Licensed · Firebase Auth + Cloud Firestore.' : ' · MIT Licensed · Local preview + optional Google Sign-In.',
    privacyBtn,
    legalBtn,
  );

  root.append(el('div', { class: 'shell' }, notice, offlineBanner, errorBanner, buildHeader(), main, footer));

  if (detailListingId) {
    const found = state.listings.find((l) => l.id === detailListingId);
    if (found) root.append(buildListingDetailModal(found));
    else detailListingId = null;
  }
  if (activeDealId) {
    const modal = buildDealWorkspaceModal(activeDealId);
    if (modal) root.append(modal);
  }
  if (cancelDealModalId) {
    const modal = buildCancelDealModal(cancelDealModalId);
    if (modal) root.append(modal);
  }
  if (disputeDealModalId) {
    const modal = buildDisputeDealModal(disputeDealModalId);
    if (modal) root.append(modal);
  }
  if (showRxGuide) root.append(buildRxGuideModal());
  if (showPrivacyModal) root.append(buildPrivacyModal());
  if (showLegalModal) {
    root.append(
      buildLegalSupportModal({
        activeSection: legalSection,
        onSelectSection: (s) => {
          legalSection = s;
          render();
        },
        onClose: () => {
          showLegalModal = false;
          render();
        },
        cloudUser,
        myTickets: supportTickets.filter((t) => !cloudUser || t.userId === cloudUser.uid),
        onToast: showToast,
        onError: (msg) => {
          cloudSyncError = msg;
          render();
        },
        onRequestSignIn: () => void handleCloudSignIn(),
      }),
    );
  }
  if (showResetConfirm) root.append(buildResetConfirmModal());
  renderToast();

  if (restoreSearchFocus) {
    const nextSearch = document.getElementById('dir-search-inp');
    if (nextSearch instanceof HTMLInputElement) {
      nextSearch.focus();
      if (selStart !== null && selEnd !== null) {
        try {
          nextSearch.setSelectionRange(selStart, selEnd);
        } catch {
          // ignore unsupported selectionRange on search inputs in some browsers
        }
      }
    }
  }
}

window.addEventListener('online', () => {
  isOffline = false;
  render();
});
window.addEventListener('offline', () => {
  isOffline = true;
  render();
});

window.addEventListener('hashchange', () => {
  const targetId = parseListingDeepLink(window.location.hash);
  if (targetId && state.listings.some((l) => l.id === targetId)) {
    detailListingId = targetId;
    render();
  }
});

window.addEventListener('keydown', (e: KeyboardEvent) => {
  if (e.key !== 'Escape') return;
  if (showResetConfirm) {
    showResetConfirm = false;
    render();
  } else if (showLegalModal) {
    showLegalModal = false;
    render();
  } else if (showPrivacyModal) {
    showPrivacyModal = false;
    deleteConfirmChecked = false;
    render();
  } else if (disputeDealModalId) {
    disputeDealModalId = null;
    render();
  } else if (cancelDealModalId) {
    cancelDealModalId = null;
    render();
  } else if (showRxGuide) {
    showRxGuide = false;
    render();
  } else if (activeDealId) {
    activeDealId = null;
    attachDealMessagesSub(null);
    render();
  } else if (detailListingId) {
    detailListingId = null;
    if (window.location.hash.startsWith('#listing=')) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
    render();
  }
});

watchAuth((user) => {
  cloudUser = user;
  if (user) {
    startCloudSubscriptions(user);
  } else {
    clearCloudSubscriptions();
    const localState = loadState();
    localBaselineListings = localState.listings.filter((l) => !l.isCloud);
    state = localState;
  }
  render();
});

applyTheme();
render();
