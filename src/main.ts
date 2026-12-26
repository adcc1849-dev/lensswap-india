import './styles.css';
import {
  GlassesListing,
  OPTOMETRIST_PARTNERS,
  PLATFORM_COMMISSION_RATE,
  RX_GLOSSARY,
  SHIPPING_OPTIONS,
  ShippingMethod,
} from './core/data';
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
import { loadState, resetStorage, saveState, serializeState, validateImportedState } from './core/storage';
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

type ViewTab = 'match' | 'list' | 'deals' | 'alerts' | 'optometrists';

let state: AppState = loadState();
let activeTab: ViewTab = 'match';

// Matcher query & filter state
let queryRight: EyePower = { sph: -1.25, cyl: -0.5, axis: 180 };
let queryLeft: EyePower = { sph: -1.25, cyl: -0.25, axis: 170 };
let queryPd: number | null = 63;
let querySize: FrameSize | 'Any' = 'Any';
let queryMaxBudget = 4000;
let filterSearch = '';
let filterCity = 'All';
let filterCondition = 'All';
let filterStyle = 'All';
let filterTier = 'All';
let filterFrameOnly = false;
let filterWishlisted = false;
let filterSort: 'best' | 'price_asc' | 'savings_desc' | 'newest' = 'best';

// Listing create/edit form state
let editingListingId: string | null = null;
let lstTitle = '';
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

// Optometrist directory filter
let optCity = 'All';

// Modal states
let detailListingId: string | null = parseListingDeepLink(window.location.hash);
let detailShipping: ShippingMethod = 'optometrist_pickup';
let activeDealId: string | null = null;
let showRxGuide = false;
let showResetConfirm = false;
let dealChatDraft = '';

let toastMsg = '';
let toastTimer: number | null = null;

function applyTheme(): void {
  document.documentElement.setAttribute('data-theme', state.theme);
}

function persist(): void {
  saveState(state);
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
    const clean = sanitizeText(handleInp.value, 28).replace(/^@/, '') || 'ananya_ind';
    state = { ...state, activeHandle: clean };
    if (!editingListingId) lstSeller = clean;
    persist();
    showToast(`Workspace alias set to @${clean}`);
    render();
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

  return el(
    'article',
    { class: 'listing-card', 'data-testid': 'match-card' },
    visual,
    el(
      'div',
      { class: 'listing-top' },
      el('div', {}, el('strong', {}, l.title), el('div', { style: 'font-size:0.76rem;color:var(--text-muted);' }, `@${l.sellerAlias} · ${l.city} · ${l.frameStyle}`)),
      el('span', { class: tierBadgeCls }, `${m.tier} · ${m.score}%`),
    ),
    el(
      'div',
      { class: 'nav-actions' },
      el('span', { class: 'badge badge-accent' }, l.condition),
      el('span', { class: 'badge' }, `Frame: ${l.frameSize}`),
      l.pdMm !== null ? el('span', { class: 'badge' }, `PD ${l.pdMm}mm`) : null,
      m.savingsPct > 0 ? el('span', { class: 'badge badge-success' }, `Save ${m.savingsPct}%`) : null,
      l.sold ? el('span', { class: 'badge badge-danger' }, 'SOLD') : null,
    ),
    el(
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
      { style: 'display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;font-size:0.75rem;color:var(--text-muted);' },
      el('span', {}, `Retail ${formatInr(l.retailPriceInr)} · Cut ${formatInr(cut.commissionInr)}`),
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

  const searchInp = el('input', {
    id: 'dir-search-inp',
    type: 'search',
    class: 'input',
    value: filterSearch,
    placeholder: 'Search title, city, style...',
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
    preferredSize: querySize,
    maxBudgetInr: queryMaxBudget,
    search: filterSearch,
    city: filterCity,
    condition: filterCondition,
    frameStyle: filterStyle,
    tierFilter: filterTier,
    frameOnlyMode: filterFrameOnly,
    onlyWishlisted: filterWishlisted,
    wishlistIds: state.wishlistIds,
    sortBy: filterSort,
  });

  const grid = el('div', { class: 'listing-grid', 'data-testid': 'match-results' });
  if (matches.length === 0) {
    grid.append(el('div', { class: 'empty-state' }, 'No pairs match your filters. Try clearing filters or saving a buyer alert.'));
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
          el('div', { class: 'field' }, el('label', { for: 'query-size-select' }, 'Frame size'), sizeSel),
          el('div', { class: 'field full' }, el('label', { for: 'query-budget-input' }, 'Max budget (₹)'), budgetInp),
        ),
        runMatchBtn,
      ),
      el(
        'section',
        { class: 'card' },
        el(
          'div',
          { class: 'listing-top', style: 'margin-bottom:10px;align-items:flex-start;flex-wrap:wrap;' },
          el('div', { style: 'flex:1 1 200px;min-width:0;' }, el('h2', {}, `Matching Pairs (${matches.length})`), el('p', { class: 'card-subtitle', style: 'margin:0;' }, 'Inspect any pair to view per-eye deltas, shipping options, and request a deal.')),
          el('div', { class: 'nav-actions' }, frameToggle, wishToggle),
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
    uploadZone.append(el('span', { style: 'font-size:0.76rem;color:var(--text-muted);' }, 'PNG/JPG/WebP ≤ 1.5 MB (stays local in your browser)'));
  }
  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    if (file.size > 1_500_000 || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      formError = 'Please choose a PNG, JPEG, or WebP image under 1.5 MB.';
      render();
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      lstPhotoDataUrl = typeof reader.result === 'string' ? reader.result : null;
      formError = '';
      render();
    };
    reader.readAsDataURL(file);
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

  const form = el(
    'form',
    { novalidate: 'novalidate' },
    uploadZone,
    fileInput,
    removePhotoBtn,
    el(
      'div',
      { class: 'form-grid' },
      mkText('lst-title', 'Listing title', lstTitle, 'e.g., Slim Matte Acetate Frame', (v) => {
        lstTitle = v;
      }),
      mkText('lst-seller', 'Seller alias', lstSeller, 'e.g., priya_blr', (v) => {
        lstSeller = v;
      }),
      mkText('lst-city', 'City', lstCity, 'e.g., Bengaluru', (v) => {
        lstCity = v;
      }),
      el('div', { class: 'field' }, el('label', { for: 'lst-condition' }, 'Condition'), mkOptSel('lst-condition', CONDITIONS, lstCondition, (v) => (lstCondition = v as FrameCondition))),
      el('div', { class: 'field' }, el('label', { for: 'lst-size' }, 'Frame size'), mkOptSel('lst-size', FRAME_SIZES, lstSize, (v) => (lstSize = v as FrameSize))),
      el('div', { class: 'field' }, el('label', { for: 'lst-style' }, 'Frame style'), mkOptSel('lst-style', FRAME_STYLES, lstStyle, (v) => (lstStyle = v as FrameStyle))),
    ),
    buildEyePowerInputs('lst-r', 'Right Eye (R)', lstRight, (n) => {
      lstRight = n;
    }),
    buildEyePowerInputs('lst-l', 'Left Eye (L)', lstLeft, (n) => {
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
      el('div', { class: 'payout-row' }, el('span', {}, 'Buyer pays'), el('strong', {}, formatInr(lstAsking))),
      el('div', { class: 'payout-row' }, el('span', {}, `Platform cut (${Math.round(PLATFORM_COMMISSION_RATE * 100)}%)`), el('strong', {}, `- ${formatInr(cut.commissionInr)}`)),
      el('div', { class: 'payout-row', style: 'color:var(--success);font-weight:800;' }, el('span', {}, 'Your net payout'), el('span', {}, formatInr(cut.sellerPayoutInr))),
    ),
    el('button', { type: 'submit', class: 'btn btn-primary', style: 'width:100%;', 'data-testid': 'submit-listing-btn' }, editingListingId ? 'Save Listing Changes' : 'Publish Listing & Check Buyer Alerts'),
  );

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const payload = {
      title: lstTitle,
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
      const upd = updateListing(state, editingListingId, payload);
      if (upd.error) {
        formError = upd.error;
        render();
        return;
      }
      state = upd.state;
      persist();
      resetListingForm();
      activeTab = 'match';
      showToast('Listing updated.');
      render();
      return;
    }

    const res = addListing(state, payload);
    if (res.error || !res.listing) {
      formError = res.error ?? 'Could not add listing.';
      render();
      return;
    }
    state = res.state;
    persist();
    if (res.matchedAlerts.length > 0) {
      lastMatchBanner = `Someone needs this pair! Matched ${res.matchedAlerts.length} saved alert(s) including "${res.matchedAlerts[0].label}".`;
      showToast('MATCH FOUND — someone needs this pair!');
    } else {
      lastMatchBanner = '';
      showToast(`Listed "${res.listing.title}".`);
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

  const list = el('ul', { class: 'list', 'data-testid': 'deals-list' });
  if (state.deals.length === 0) {
    list.append(el('li', { class: 'empty-state' }, 'No deals started yet. Inspect any pair in Find Match to start one.'));
  } else {
    for (const d of state.deals) {
      const checkDone = Object.values(d.checklist).filter(Boolean).length;
      const openBtn = el('button', { type: 'button', class: 'btn btn-primary btn-sm', 'data-testid': `open-deal-${d.id}` }, `Workspace (${checkDone}/4 · ${d.messages.length} msg)`);
      openBtn.addEventListener('click', () => {
        activeDealId = d.id;
        dealChatDraft = '';
        render();
      });

      const actions = el('div', { class: 'nav-actions' }, openBtn);
      if (d.status !== 'completed' && d.status !== 'cancelled') {
        const adv = el('button', { type: 'button', class: 'btn btn-success btn-sm', 'data-testid': `advance-${d.id}` }, 'Advance Step');
        adv.addEventListener('click', () => {
          state = advanceDealStatus(state, d.id);
          persist();
          render();
        });
        const cancel = el('button', { type: 'button', class: 'btn btn-danger btn-sm' }, 'Cancel');
        cancel.addEventListener('click', () => {
          state = cancelDeal(state, d.id);
          persist();
          render();
        });
        actions.append(adv, cancel);
      }

      const idx = DEAL_FLOW.indexOf(d.status);
      const track = el('div', { class: 'nav-actions' });
      if (d.status !== 'cancelled') {
        DEAL_FLOW.forEach((step, i) => {
          track.append(el('span', { class: i < idx ? 'badge badge-success' : i === idx ? 'badge badge-accent' : 'badge' }, DEAL_LABELS[step]));
        });
      }

      list.append(
        el(
          'li',
          { class: 'listing-card', 'data-testid': 'deal-item' },
          el(
            'div',
            { class: 'listing-top' },
            el('div', {}, el('strong', {}, `${d.id} · ${d.listingTitle}`), el('div', { style: 'font-size:0.78rem;color:var(--text-muted);' }, `Buyer @${d.buyerAlias} ↔ Seller @${d.sellerAlias} · ${d.city}`)),
            el('span', { class: d.status === 'completed' ? 'badge badge-success' : d.status === 'cancelled' ? 'badge badge-danger' : 'badge badge-accent' }, DEAL_LABELS[d.status]),
          ),
          el(
            'div',
            { class: 'nav-actions' },
            el('span', { class: 'badge badge-info' }, d.matchTier),
            el('span', { class: 'badge' }, `Total ${formatInr(d.totalBuyerPaysInr)}`),
            el('span', { class: 'badge badge-accent' }, `Platform Cut ${formatInr(d.platformCutInr)}`),
            el('span', { class: 'badge badge-success' }, `Seller Payout ${formatInr(d.sellerPayoutInr)}`),
          ),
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
      { class: 'listing-top', style: 'margin-bottom:14px;' },
      el('div', {}, el('h2', {}, 'Deals & ₹ Platform Cut'), el('p', { class: 'card-subtitle', style: 'margin-bottom:0;' }, 'Coordinate optometrist checks, chat safely, print receipts, and export CSV/JSON.')),
      el('div', { class: 'nav-actions' }, jsonBtn, csvBtn, importLbl, importInp, resetBtn),
    ),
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
    state = {
      ...state,
      alerts: [
        {
          id: `ALT-${Date.now().toString(36).slice(-4).toUpperCase()}`,
          label: clean,
          rightEye: { ...queryRight },
          leftEye: { ...queryLeft },
          pdMm: queryPd,
          preferredSize: alertSize,
          maxBudgetInr: Math.max(100, Math.round(alertMaxBudget)),
        },
        ...state.alerts,
      ],
    };
    alertLabel = '';
    persist();
    showToast('Saved prescription match alert.');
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
      state = { ...state, alerts: state.alerts.filter((x) => x.id !== a.id) };
      persist();
      render();
    });

    list.append(
      el(
        'li',
        { class: 'listing-card' },
        el('div', { class: 'listing-top' }, el('strong', {}, a.label), el('div', { class: 'nav-actions' }, viewBtn, delBtn)),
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
        el('div', { style: 'font-size:0.78rem;color:var(--accent);font-weight:700;' }, `Check fee est. ${formatInr(o.feeInr)} · ${o.hours}`),
        el('div', { class: 'nav-actions' }, ...o.services.map((s) => el('span', { class: 'badge badge-info' }, s))),
      ),
    );
  }

  return el(
    'section',
    { class: 'card' },
    el(
      'div',
      { class: 'listing-top' },
      el('div', {}, el('h2', {}, 'Partner Optometrists (Sample Directory)'), el('p', { class: 'card-subtitle' }, 'Have any pre-owned prescription pair verified locally before daily wear.')),
      el('div', { class: 'nav-actions' }, citySel, copyChecklistBtn),
    ),
    grid,
  );
}

function buildListingDetailModal(listing: GlassesListing): HTMLElement {
  const m = scorePrescriptionMatch(queryRight, queryLeft, queryPd, listing);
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

  const dealBtn = el(
    'button',
    { type: 'button', class: 'btn btn-primary', style: 'width:100%;', 'data-testid': 'modal-request-deal-btn' },
    listing.sold ? 'Already Sold' : `Request Deal · ${formatInr(buyerTotal)}`,
  );
  if (listing.sold) dealBtn.disabled = true;
  dealBtn.addEventListener('click', () => {
    const res = createDeal(state, listing, state.activeHandle, m.tier, detailShipping);
    if (res.error || !res.deal) {
      showToast(res.error ?? 'Could not create deal.');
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
    state = toggleListingSold(state, listing.id);
    persist();
    showToast(listing.sold ? 'Relisted pair.' : 'Marked as sold.');
    render();
  });
  const delBtn = el('button', { type: 'button', class: 'btn btn-danger btn-sm' }, 'Delete');
  delBtn.addEventListener('click', () => {
    state = deleteListing(state, listing.id);
    persist();
    close();
    showToast('Listing removed.');
  });

  const backdrop = el(
    'div',
    { class: 'modal-backdrop', role: 'dialog', 'aria-modal': 'true', 'aria-label': listing.title },
    el(
      'div',
      { class: 'modal' },
      el('div', { class: 'listing-top' }, el('h2', {}, listing.title), closeBtn),
      el('p', { class: 'card-subtitle' }, `${listing.id} · @${listing.sellerAlias} · ${listing.city} · ${listing.frameStyle} · ${listing.frameSize}`),
      listing.photoDataUrl && validateSafeImageDataUrl(listing.photoDataUrl)
        ? el('div', { class: 'glasses-visual', style: 'height:170px;margin-bottom:12px;' }, el('img', { src: listing.photoDataUrl, alt: listing.title }))
        : el('div', { class: 'glasses-visual', style: 'margin-bottom:12px;' }, glassesIconSvg(40)),
      listing.notes ? el('p', { style: 'font-size:0.85rem;margin:0 0 10px;' }, listing.notes) : null,
      el('h3', {}, `Optical Match: ${m.tier} (${m.score}%)`),
      el(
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
      el('div', { style: 'font-size:0.78rem;color:var(--text-muted);margin-bottom:10px;' }, `PD: ${listing.pdMm ?? 'N/A'} mm (Δ${m.deltaPd ?? 'N/A'}) · ADD: ${listing.addPower !== null ? formatDiopter(listing.addPower) : 'None'}`),
      el('div', { class: 'field', style: 'margin-bottom:10px;' }, el('label', { for: 'detail-ship-sel' }, 'Handover / shipping option'), shipSel),
      el(
        'div',
        { class: 'payout-box' },
        el('div', { class: 'payout-row' }, el('span', {}, 'Item price'), el('strong', {}, formatInr(listing.askingPriceInr))),
        el('div', { class: 'payout-row' }, el('span', {}, shipOpt.label), el('strong', {}, formatInr(shipOpt.costInr))),
        el('div', { class: 'payout-row' }, el('span', {}, 'Platform cut (10%)'), el('strong', {}, formatInr(cut.commissionInr))),
        el('div', { class: 'payout-row', style: 'color:var(--success);font-weight:800;' }, el('span', {}, 'Seller net payout'), el('span', {}, formatInr(cut.sellerPayoutInr))),
      ),
      dealBtn,
      el('div', { class: 'nav-actions', style: 'margin-top:12px;justify-content:space-between;' }, shareBtn, el('div', { class: 'nav-actions' }, editBtn, soldBtn, delBtn)),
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
    render();
  };
  const closeBtn = el('button', { type: 'button', class: 'btn btn-sm', 'aria-label': 'Close deal workspace' }, 'Close');
  closeBtn.addEventListener('click', close);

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
    cb.addEventListener('change', () => {
      state = toggleDealChecklistItem(state, deal.id, key);
      persist();
      render();
    });
    checklistEl.append(el('label', { class: 'check-row' }, cb, el('span', {}, label)));
  }

  const chatBox = el('div', { class: 'chat-box', 'data-testid': 'deal-chat-box' });
  for (const m of deal.messages) {
    chatBox.append(
      el('div', { class: 'chat-msg' }, el('div', { class: 'chat-meta' }, `@${m.senderAlias}`), el('div', {}, m.text)),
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
    const res = addDealMessage(state, deal.id, state.activeHandle, msgInp.value);
    if (res.error) {
      showToast(res.error);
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

  const backdrop = el(
    'div',
    { class: 'modal-backdrop', role: 'dialog', 'aria-modal': 'true', 'aria-label': `Deal ${deal.id} workspace` },
    el(
      'div',
      { class: 'modal' },
      el('div', { class: 'listing-top' }, el('h2', {}, `${deal.id} · ${deal.listingTitle}`), closeBtn),
      el('p', { class: 'card-subtitle' }, `Buyer @${deal.buyerAlias} ↔ Seller @${deal.sellerAlias} · Status: ${DEAL_LABELS[deal.status]}`),
      el('h3', {}, 'Optometrist Verification Checklist'),
      checklistEl,
      el('h3', {}, 'Buyer–Seller Messages (Local Demo Thread)'),
      chatBox,
      sendForm,
      el('div', { class: 'nav-actions' }, receiptBtn, printBtn),
    ),
  );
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
      el('p', { class: 'card-subtitle' }, 'Copy values from your optometrist slip. Matching is informational only.'),
      entries,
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
    el('span', {}, 'Local demo marketplace (no backend/payments) · Verify prescription & PD with a licensed optometrist before daily wear.'),
    el('span', { class: 'badge badge-accent' }, '10% Platform Cut'),
  );

  const main = el('main', { id: 'main-content', tabindex: '-1' });
  main.append(buildKpiRow());
  if (activeTab === 'match') main.append(buildMatchView());
  else if (activeTab === 'list') main.append(buildListView());
  else if (activeTab === 'deals') main.append(buildDealsView());
  else if (activeTab === 'alerts') main.append(buildAlertsView());
  else main.append(buildOptometristsView());

  const footer = el(
    'footer',
    { class: 'footer' },
    'Original clean-room implementation inspired by ',
    el('a', { href: 'https://www.instagram.com/reel/DgXkjJYRvTI/', target: '_blank', rel: 'noopener noreferrer' }, '@uvichar_'),
    ' · MIT Licensed · Local browser storage only.',
  );

  root.append(el('div', { class: 'shell' }, notice, buildHeader(), main, footer));

  if (detailListingId) {
    const found = state.listings.find((l) => l.id === detailListingId);
    if (found) root.append(buildListingDetailModal(found));
    else detailListingId = null;
  }
  if (activeDealId) {
    const modal = buildDealWorkspaceModal(activeDealId);
    if (modal) root.append(modal);
  }
  if (showRxGuide) root.append(buildRxGuideModal());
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
  } else if (showRxGuide) {
    showRxGuide = false;
    render();
  } else if (activeDealId) {
    activeDealId = null;
    render();
  } else if (detailListingId) {
    detailListingId = null;
    if (window.location.hash.startsWith('#listing=')) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
    render();
  }
});

applyTheme();
render();
