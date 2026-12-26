import './styles.css';
import { GlassesListing, PLATFORM_COMMISSION_RATE } from './core/data';
import {
  AppState,
  DEAL_FLOW,
  DEAL_LABELS,
  MatchResult,
  addListing,
  advanceDealStatus,
  calculatePlatformCut,
  cancelDeal,
  createDeal,
  findMatches,
  formatDiopter,
  formatInr,
} from './core/state';
import { loadState, saveState, serializeState, validateImportedState } from './core/storage';
import {
  CONDITIONS,
  EyePower,
  FRAME_SIZES,
  FRAME_STYLES,
  FrameCondition,
  FrameSize,
  FrameStyle,
  validateSafeImageDataUrl,
} from './core/validation';

type ViewTab = 'match' | 'list' | 'deals' | 'alerts';

let state: AppState = loadState();
let activeTab: ViewTab = 'match';

// Matcher query state (defaults to the Reel's example prescription)
let queryRight: EyePower = { sph: -1.25, cyl: -0.5, axis: 180 };
let queryLeft: EyePower = { sph: -1.25, cyl: -0.25, axis: 170 };
let queryPd: number | null = 63;
let querySize: FrameSize | 'Any' = 'Any';
let queryMaxBudget = 2500;
let buyerAliasInput = 'ananya_ind';

// Listing form state
let lstTitle = '';
let lstSeller = '';
let lstCity = '';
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

function glassesIconSvg(size = 44, stroke = 'var(--accent)'): SVGElement {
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
      if (Number.isFinite(val)) {
        onChange({ ...eye, [field]: val });
      }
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
    { id: 'list', label: 'List Glasses' },
    { id: 'deals', label: 'Deals & Cut' },
    { id: 'alerts', label: 'Alerts' },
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

  const themeBtn = el(
    'button',
    {
      type: 'button',
      class: 'btn btn-sm',
      'data-testid': 'theme-toggle',
      'aria-label': state.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme',
    },
    state.theme === 'dark' ? 'Light Mode' : 'Dark Mode',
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
    el('div', { class: 'nav-actions' }, tabsNav, themeBtn),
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
  const tierBadgeCls =
    m.tier === 'Exact Match' ? 'badge badge-success' : m.tier === 'Close Fit' ? 'badge badge-accent' : 'badge badge-info';

  const visual = el('div', { class: 'glasses-visual' });
  if (l.photoDataUrl && validateSafeImageDataUrl(l.photoDataUrl)) {
    visual.append(el('img', { src: l.photoDataUrl, alt: `${l.title} eyeglasses preview` }));
  } else {
    visual.append(glassesIconSvg(34, m.tier === 'Exact Match' ? 'var(--success)' : 'var(--accent)'));
  }

  const reqBtn = el(
    'button',
    { type: 'button', class: 'btn btn-primary btn-sm', 'data-testid': `request-deal-${l.id}` },
    `Request Deal (${formatInr(l.askingPriceInr)})`,
  );
  reqBtn.addEventListener('click', () => {
    const res = createDeal(state, l, buyerAliasInput, m.tier);
    if (res.error || !res.deal) {
      showToast(res.error ?? 'Could not create deal.');
      return;
    }
    state = res.state;
    persist();
    activeTab = 'deals';
    showToast(`Deal ${res.deal.id} created — verify prescription with an optometrist before wearing.`);
    render();
  });

  return el(
    'article',
    { class: 'listing-card', 'data-testid': 'match-card' },
    visual,
    el(
      'div',
      { class: 'listing-top' },
      el('div', {}, el('strong', {}, l.title), el('div', { style: 'font-size:0.78rem;color:var(--text-muted);' }, `@${l.sellerAlias} · ${l.city} · ${l.frameStyle}`)),
      el('span', { class: tierBadgeCls }, `${m.tier} · ${m.score}%`),
    ),
    el(
      'div',
      { class: 'nav-actions' },
      el('span', { class: 'badge badge-accent' }, l.condition),
      el('span', { class: 'badge' }, `Frame: ${l.frameSize}`),
      l.pdMm !== null ? el('span', { class: 'badge' }, `PD ${l.pdMm}mm`) : null,
      m.savingsPct > 0 ? el('span', { class: 'badge badge-success' }, `Save ${m.savingsPct}%`) : null,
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
      { style: 'display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;font-size:0.78rem;color:var(--text-muted);' },
      el('span', {}, `Retail ${formatInr(l.retailPriceInr)} · Cut ${formatInr(cut.commissionInr)}`),
      reqBtn,
    ),
  );
}

function buildMatchView(): HTMLElement {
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

  const aliasInp = el('input', {
    id: 'buyer-alias-input',
    type: 'text',
    class: 'input',
    maxlength: '32',
    value: buyerAliasInput,
    placeholder: 'Your buyer alias',
  });
  aliasInp.addEventListener('input', () => {
    buyerAliasInput = aliasInp.value;
  });

  const runMatchBtn = el('button', { type: 'button', class: 'btn btn-primary', style: 'width:100%;', 'data-testid': 'find-matches-btn' }, 'Match My Prescription');
  runMatchBtn.addEventListener('click', () => {
    render();
    showToast('Updated prescription match rankings.');
  });

  const matches = findMatches(state.listings, {
    rightEye: queryRight,
    leftEye: queryLeft,
    pdMm: queryPd,
    preferredSize: querySize,
    maxBudgetInr: queryMaxBudget,
  });

  const resultsBox = el('div', { class: 'list', 'data-testid': 'match-results' });
  if (matches.length === 0) {
    resultsBox.append(el('div', { class: 'empty-state' }, 'No pairs fit your budget and frame filter yet. Try widening frame size or saving a buyer alert.'));
  } else {
    for (const m of matches) resultsBox.append(buildMatchCard(m));
  }

  return el(
    'div',
    { class: 'grid-2' },
    el(
      'section',
      { class: 'card' },
      el('h2', {}, 'Find Your Prescription Match'),
      el('p', { class: 'card-subtitle' }, 'Example values only — a full prescription also includes PD and any ADD power.'),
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
        el('div', { class: 'field' }, el('label', { for: 'query-budget-input' }, 'Max budget (₹)'), budgetInp),
        el('div', { class: 'field' }, el('label', { for: 'buyer-alias-input' }, 'Buyer alias'), aliasInp),
      ),
      runMatchBtn,
    ),
    el(
      'section',
      { class: 'card' },
      el('h2', {}, `Matching Pairs (${matches.length})`),
      el('p', { class: 'card-subtitle' }, 'Ranked by prescription tolerance — or reuse a frame and swap lenses at your local optician.'),
      resultsBox,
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
        el('button', { type: 'button', class: 'btn btn-sm', onclick: '' }, 'Dismiss'),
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
    uploadZone.append(el('span', { style: 'font-size:0.78rem;color:var(--text-muted);' }, 'Click to replace photo'));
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

  const mkText = (id: string, label: string, val: string, placeholder: string, onSet: (v: string) => void): HTMLElement => {
    const inp = el('input', { id, type: 'text', class: 'input', value: val, placeholder, maxlength: '60', 'data-testid': id });
    inp.addEventListener('input', () => onSet(inp.value));
    return el('div', { class: 'field' }, el('label', { for: id }, label), inp);
  };

  const condSel = el('select', { id: 'lst-condition', class: 'select', 'aria-label': 'Condition' });
  for (const c of CONDITIONS) {
    const opt = el('option', { value: c }, c);
    if (c === lstCondition) opt.selected = true;
    condSel.append(opt);
  }
  condSel.addEventListener('change', () => {
    lstCondition = condSel.value as FrameCondition;
  });

  const sizeSel = el('select', { id: 'lst-size', class: 'select', 'aria-label': 'Frame size' });
  for (const s of FRAME_SIZES) {
    const opt = el('option', { value: s }, s);
    if (s === lstSize) opt.selected = true;
    sizeSel.append(opt);
  }
  sizeSel.addEventListener('change', () => {
    lstSize = sizeSel.value as FrameSize;
  });

  const styleSel = el('select', { id: 'lst-style', class: 'select', 'aria-label': 'Frame style' });
  for (const st of FRAME_STYLES) {
    const opt = el('option', { value: st }, st);
    if (st === lstStyle) opt.selected = true;
    styleSel.append(opt);
  }
  styleSel.addEventListener('change', () => {
    lstStyle = styleSel.value as FrameStyle;
  });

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

  const form = el(
    'form',
    { novalidate: 'novalidate' },
    uploadZone,
    fileInput,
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
      el('div', { class: 'field' }, el('label', { for: 'lst-condition' }, 'Condition'), condSel),
      el('div', { class: 'field' }, el('label', { for: 'lst-size' }, 'Frame size'), sizeSel),
      el('div', { class: 'field' }, el('label', { for: 'lst-style' }, 'Frame style'), styleSel),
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
    ),
    el(
      'div',
      { class: 'payout-box' },
      el('div', { class: 'payout-row' }, el('span', {}, 'Buyer pays'), el('strong', {}, formatInr(lstAsking))),
      el('div', { class: 'payout-row' }, el('span', {}, `Platform cut (${Math.round(PLATFORM_COMMISSION_RATE * 100)}%)`), el('strong', {}, `- ${formatInr(cut.commissionInr)}`)),
      el('div', { class: 'payout-row', style: 'color:var(--success);font-weight:800;' }, el('span', {}, 'Your net payout'), el('span', {}, formatInr(cut.sellerPayoutInr))),
    ),
    el('button', { type: 'submit', class: 'btn btn-primary', style: 'width:100%;', 'data-testid': 'submit-listing-btn' }, 'Publish Listing & Check Buyer Alerts'),
  );

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const res = addListing(state, {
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
    });
    if (res.error || !res.listing) {
      formError = res.error ?? 'Could not add listing.';
      render();
      return;
    }
    formError = '';
    state = res.state;
    persist();
    if (res.matchedAlerts.length > 0) {
      lastMatchBanner = `Someone needs this pair! Matched ${res.matchedAlerts.length} saved alert(s) including "${res.matchedAlerts[0].label}".`;
      showToast('MATCH FOUND — someone needs this pair!');
    } else {
      lastMatchBanner = '';
      showToast(`Listed "${res.listing.title}".`);
    }
    lstTitle = '';
    lstSeller = '';
    lstCity = '';
    lstPhotoDataUrl = null;
    render();
  });

  return el(
    'section',
    { class: 'card', style: 'max-width:760px;margin:0 auto;' },
    el('h2', {}, 'LIST YOUR OLD GLASSES'),
    el('p', { class: 'card-subtitle' }, 'Turn unused prescription pairs into savings for someone else — small 10% platform commission only on successful deals.'),
    banner,
    errNode,
    form,
  );
}

function buildDealsView(): HTMLElement {
  const exportBtn = el('button', { type: 'button', class: 'btn btn-primary btn-sm' }, 'Export JSON');
  exportBtn.addEventListener('click', () => {
    const blob = new Blob([serializeState(state)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = el('a', { href: url, download: 'lensswap-backup.json' });
    a.click();
    URL.revokeObjectURL(url);
    showToast('Backup exported.');
  });

  const importInp = el('input', { type: 'file', accept: 'application/json', class: 'sr-only', id: 'import-ls-file' });
  const importLbl = el('label', { for: 'import-ls-file', class: 'btn btn-sm', role: 'button', tabindex: '0' }, 'Import JSON');
  importInp.addEventListener('change', async () => {
    const file = importInp.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as unknown;
      const valid = validateImportedState(parsed);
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
    list.append(el('li', { class: 'empty-state' }, 'No deals started yet. Request a match from the Find Match tab.'));
  } else {
    for (const d of state.deals) {
      const actions = el('div', { class: 'nav-actions' });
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
          track.append(
            el('span', { class: i < idx ? 'badge badge-success' : i === idx ? 'badge badge-accent' : 'badge' }, DEAL_LABELS[step]),
          );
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
            el('span', { class: d.status === 'completed' ? 'badge badge-success' : 'badge badge-accent' }, DEAL_LABELS[d.status]),
          ),
          el(
            'div',
            { class: 'nav-actions' },
            el('span', { class: 'badge badge-info' }, d.matchTier),
            el('span', { class: 'badge' }, `Price ${formatInr(d.salePriceInr)}`),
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
      el('div', {}, el('h2', {}, 'Deals & ₹ Platform Cut'), el('p', { class: 'card-subtitle', style: 'margin-bottom:0;' }, 'Track exchanges through optometrist verification and see transparent 10% commission breakdown.')),
      el('div', { class: 'nav-actions' }, exportBtn, importLbl, importInp),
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
    const clean = alertLabel.trim() || `Saved Alert (${formatDiopter(queryRight.sph)} / ${formatDiopter(queryLeft.sph)})`;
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
        el('div', { class: 'listing-top' }, el('strong', {}, a.label), delBtn),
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
      el('p', { class: 'card-subtitle' }, 'Get an instant "MATCH FOUND" notification when a seller lists glasses matching your prescription.'),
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
      el('p', { class: 'card-subtitle' }, 'Checked automatically whenever a new listing is published.'),
      list,
    ),
  );
}

function render(): void {
  const root = document.getElementById('app');
  if (!root) return;
  root.replaceChildren();

  const notice = el(
    'div',
    { class: 'notice-strip' },
    el('span', {}, 'Sample demo marketplace · Always verify prescription & PD with a licensed optometrist before wearing pre-owned lenses.'),
    el('span', { class: 'badge badge-accent' }, '10% Platform Cut'),
  );

  const main = el('main', { id: 'main-content', tabindex: '-1' });
  main.append(buildKpiRow());
  if (activeTab === 'match') main.append(buildMatchView());
  else if (activeTab === 'list') main.append(buildListView());
  else if (activeTab === 'deals') main.append(buildDealsView());
  else main.append(buildAlertsView());

  const footer = el(
    'footer',
    { class: 'footer' },
    'Original clean-room implementation inspired by ',
    el('a', { href: 'https://www.instagram.com/reel/DgXkjJYRvTI/', target: '_blank', rel: 'noopener noreferrer' }, '@uvichar_'),
    ' · MIT Licensed · Local browser storage only.',
  );

  root.append(el('div', { class: 'shell' }, notice, buildHeader(), main, footer));
  renderToast();
}

applyTheme();
render();
