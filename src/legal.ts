import type { User } from 'firebase/auth';
import {
  DEFAULT_NOTIFICATION_PREFS,
  NotificationPrefs,
  OptometristApplicationRecord,
  SupportTicketRecord,
  saveNotificationPrefsCloud,
  submitOptometristApplicationCloud,
  submitSupportTicketCloud,
} from './firebase';

export type LegalSection = 'terms' | 'privacy' | 'dpdp' | 'refunds' | 'shipping' | 'medical' | 'faq' | 'support';

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  ...children: (Node | string | null | undefined)[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  for (const ch of children) {
    if (ch !== null && ch !== undefined) {
      node.append(typeof ch === 'string' ? document.createTextNode(ch) : ch);
    }
  }
  return node;
}

const LEGAL_TABS: { id: LegalSection; label: string }[] = [
  { id: 'terms', label: 'Terms' },
  { id: 'privacy', label: 'Privacy & DPDP' },
  { id: 'refunds', label: 'Refunds' },
  { id: 'shipping', label: 'Shipping' },
  { id: 'medical', label: 'Medical' },
  { id: 'faq', label: 'FAQ' },
  { id: 'support', label: 'Support' },
];

export function buildLegalSupportModal(opts: {
  activeSection: LegalSection;
  onSelectSection: (s: LegalSection) => void;
  onClose: () => void;
  cloudUser: User | null;
  myTickets: SupportTicketRecord[];
  onToast: (msg: string) => void;
  onError: (msg: string) => void;
  onRequestSignIn: () => void;
}): HTMLElement {
  const tabs = el('div', { class: 'nav-actions', role: 'tablist', style: 'margin-bottom:12px;' });
  for (const t of LEGAL_TABS) {
    const btn = el(
      'button',
      {
        type: 'button',
        role: 'tab',
        'aria-selected': opts.activeSection === t.id ? 'true' : 'false',
        class: opts.activeSection === t.id ? 'btn btn-primary btn-sm' : 'btn btn-sm',
        'data-testid': `legal-tab-${t.id}`,
      },
      t.label,
    );
    btn.addEventListener('click', () => opts.onSelectSection(t.id));
    tabs.append(btn);
  }

  const body = el('div', { class: 'explain-box', style: 'margin-bottom:12px;' });
  if (opts.activeSection === 'terms') {
    body.append(
      el('strong', { style: 'color:var(--text);' }, 'Terms of Service (Draft — Requires Legal Review)'),
      el(
        'ul',
        {},
        el('li', {}, 'LensSwap India is a peer-to-peer listing and coordination platform for pre-owned eyewear and frames.'),
        el('li', {}, 'Online payment collection, escrow, and payouts are NOT live yet. Do not assume payment protection or platform-backed guarantees.'),
        el('li', {}, 'Users must be 18+ and provide accurate frame condition and prescription information. Listings may be moderated or removed for policy violations.'),
        el('li', {}, 'Do not rely on match scores as a medical prescription or clinical approval.'),
      ),
    );
  } else if (opts.activeSection === 'privacy' || opts.activeSection === 'dpdp') {
    body.append(
      el('strong', { style: 'color:var(--text);' }, 'Privacy Policy & DPDP Act 2023 Compliance (Draft — Requires Legal Review)'),
      el(
        'ul',
        {},
        el('li', {}, 'Data minimization: Firestore user profiles store no email addresses, phone numbers, or home addresses. Seller exact Rx values live strictly in owner-only /listings/{id}/private/rx.'),
        el('li', {}, 'Purpose limitation: Exact Rx snapshots (/deals/{id}/private/rxSnapshot) are created only after a seller accepts Optometrist Check and are visible strictly to that deal’s participants.'),
        el('li', {}, 'Right to export & erasure: Export JSON/CSV or delete your account/data (profile, wishlist, alerts, listings, private Rx, notification prefs, reserved handle, and Firebase Auth account) from Privacy & Data. Retained two-party deals are anonymized ("Deleted User") strictly for counterparty dispute integrity.'),
        el('li', {}, 'Grievance Officer: [PENDING — Appoint and publish a real Grievance Officer name, email, and response SLA before public launch under DPDP Act 2023 / IT Rules.]'),
      ),
    );
  } else if (opts.activeSection === 'refunds') {
    body.append(
      el('strong', { style: 'color:var(--text);' }, 'Refund & Cancellation Policy (Draft — Requires Legal Review)'),
      el(
        'ul',
        {},
        el('li', {}, 'Online payments, escrow holds, and automated refunds are NOT operational. No money is collected by LensSwap India.'),
        el('li', {}, 'Either party may cancel an active exchange before handover by selecting a transparent reason.'),
        el('li', {}, 'Disputes flagged in the app route to manual review only — no automated refund is issued.'),
        el('li', {}, 'Note: Payment gateway integration and legally compliant escrow (RBI PA-Escrow / nodal account) are separate legal & technical milestones.'),
      ),
    );
  } else if (opts.activeSection === 'shipping') {
    body.append(
      el('strong', { style: 'color:var(--text);' }, 'Shipping Policy (Courier Integration Not Live)'),
      el(
        'ul',
        {},
        el('li', {}, 'Live Indian courier APIs (Shiprocket / Delhivery) are NOT connected yet. Label generation, pickup scheduling, and tracking numbers are currently unavailable.'),
        el('li', {}, 'The ₹99 insured courier figure displayed in the app is an unverified sample estimate only — confirm actual courier pricing and transit insurance directly before shipping.'),
        el('li', {}, 'Local optometrist pickup is recommended until live shipping and payment rails are approved.'),
      ),
    );
  } else if (opts.activeSection === 'medical') {
    body.append(
      el('strong', { style: 'color:var(--text);' }, 'Prescription & Medical Disclaimer'),
      el(
        'ul',
        {},
        el('li', {}, 'LensSwap India is NOT a medical device, optometry practice, or optical dispensing clinic.'),
        el('li', {}, 'Comparison scores and Exact Match / Close Fit / Frame Reuse labels are informational software rules only — never clinical suitability or medical approval.'),
        el('li', {}, 'Always verify lens power, cylinder, axis, pupillary distance (PD), coatings, and fit with a licensed optometrist using a lensometer before wearing pre-owned lenses.'),
      ),
    );
  } else if (opts.activeSection === 'faq') {
    body.append(
      el('strong', { style: 'color:var(--text);' }, 'Frequently Asked Questions'),
      el(
        'ul',
        {},
        el('li', {}, 'Is my exact prescription visible publicly? No. Public cloud listings show only coarse strength bands. Exact Rx stays owner-only and is snapshotted strictly when a seller accepts Optometrist Check.'),
        el('li', {}, 'Are online payments or escrow live? No. The 10% fee and seller net payout are transparent estimates only.'),
        el('li', {}, 'Do you have partner optometrist clinics? Not yet. Use the non-affiliated checklist at any licensed local optometrist.'),
        el('li', {}, 'How do I delete my account? Open Privacy & Data, confirm the checkbox, and delete your cloud records and Auth account (requires recent sign-in within 5 minutes).'),
      ),
    );
  } else {
    body.append(
      el('strong', { style: 'color:var(--text);' }, 'Customer Support & Grievance Ticket'),
      el('p', { style: 'font-size:0.8rem;color:var(--text-muted);margin:6px 0 10px;' }, 'Tickets are saved directly to Firestore /supportTickets (no automated email dispatch is connected yet).'),
    );
    if (!opts.cloudUser) {
      const signInBtn = el('button', { type: 'button', class: 'btn btn-primary btn-sm' }, 'Sign in with Google to submit a ticket');
      signInBtn.addEventListener('click', opts.onRequestSignIn);
      body.append(signInBtn);
    } else {
      const catSel = el(
        'select',
        { id: 'sup-cat', class: 'select', 'aria-label': 'Support category' },
        el('option', { value: 'general' }, 'General Question'),
        el('option', { value: 'deal_dispute' }, 'Deal / Dispute Help'),
        el('option', { value: 'privacy_dpdp' }, 'Privacy / DPDP Request'),
        el('option', { value: 'optometrist_partner' }, 'Optometrist Partnership'),
        el('option', { value: 'bug' }, 'Bug Report'),
      );
      const subjInp = el('input', { id: 'sup-subj', type: 'text', class: 'input', maxlength: '100', placeholder: 'Short subject (e.g., Issue with listing)' });
      const msgInp = el('textarea', { id: 'sup-msg', class: 'textarea', maxlength: '1000', placeholder: 'Describe your question or issue (do not include passwords or sensitive IDs)...' });
      const submitBtn = el('button', { type: 'submit', class: 'btn btn-primary btn-sm', 'data-testid': 'submit-support-btn' }, 'Submit Support Ticket');
      const form = el(
        'form',
        { style: 'display:flex;flex-direction:column;gap:8px;' },
        el('div', { class: 'field' }, el('label', { for: 'sup-cat' }, 'Category'), catSel),
        el('div', { class: 'field' }, el('label', { for: 'sup-subj' }, 'Subject'), subjInp),
        el('div', { class: 'field' }, el('label', { for: 'sup-msg' }, 'Message'), msgInp),
        submitBtn,
      );
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        if (subjInp.value.trim().length < 3 || msgInp.value.trim().length < 10) {
          opts.onToast('Enter a subject (3+ chars) and message (10+ chars).');
          return;
        }
        submitBtn.disabled = true;
        void submitSupportTicketCloud({
          category: catSel.value as SupportTicketRecord['category'],
          subject: subjInp.value,
          message: msgInp.value,
        })
          .then((id) => {
            subjInp.value = '';
            msgInp.value = '';
            opts.onToast(`Support ticket ${id} submitted.`);
          })
          .catch((err) => {
            opts.onError(err instanceof Error ? err.message : String(err));
          })
          .finally(() => {
            submitBtn.disabled = false;
          });
      });
      body.append(form);

      if (opts.myTickets.length > 0) {
        const list = el('div', { style: 'margin-top:12px;display:flex;flex-direction:column;gap:6px;' });
        list.append(el('strong', { style: 'font-size:0.8rem;' }, 'Your Submitted Tickets'));
        for (const t of opts.myTickets.slice(0, 5)) {
          list.append(
            el(
              'div',
              { class: 'listing-card', style: 'padding:8px;' },
              el('div', { class: 'listing-top' }, el('strong', { style: 'font-size:0.8rem;' }, t.subject), el('span', { class: 'badge badge-info' }, t.status)),
              el('div', { style: 'font-size:0.74rem;color:var(--text-muted);' }, `${t.id} · ${t.category}`),
            ),
          );
        }
        body.append(list);
      }
    }
  }

  const closeBtn = el('button', { type: 'button', class: 'btn btn-sm', 'aria-label': 'Close legal and support modal' }, 'Close');
  closeBtn.addEventListener('click', opts.onClose);

  const backdrop = el(
    'div',
    { class: 'modal-backdrop', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Legal, DPDP compliance, FAQ, and support' },
    el(
      'div',
      { class: 'modal' },
      el('div', { class: 'listing-top' }, el('h2', {}, 'Legal, Compliance & Support'), closeBtn),
      tabs,
      body,
      el('div', { class: 'warning-note', style: 'font-size:0.74rem;' }, 'Draft notices above require review by qualified Indian legal counsel before public commercial launch.'),
    ),
  );
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) opts.onClose();
  });
  return backdrop;
}

export function buildNotificationPrefsSection(opts: {
  cloudUser: User | null;
  prefs: NotificationPrefs;
  onLocalChange: (next: NotificationPrefs) => void;
  onToast: (msg: string) => void;
  onError: (msg: string) => void;
}): HTMLElement {
  const wrap = el('div', { class: 'explain-box', style: 'margin-bottom:12px;' });
  wrap.append(
    el('strong', { style: 'color:var(--text);' }, 'Notification Preferences'),
    el('div', { style: 'font-size:0.74rem;color:var(--text-muted);margin:4px 0 8px;' }, 'In-app/FCM push preferences saved to Firestore. Email & SMS providers are disabled pending paid service approval.'),
  );
  const current = opts.prefs ?? { ...DEFAULT_NOTIFICATION_PREFS };
  const items: { key: keyof NotificationPrefs; label: string; disabled?: boolean }[] = [
    { key: 'matchAlerts', label: 'Match alert notifications (in-app)' },
    { key: 'dealRequests', label: 'New exchange requests' },
    { key: 'dealStatusUpdates', label: 'Deal status & checklist updates' },
    { key: 'paymentUpdates', label: 'Payment updates (disabled — gateway not live)', disabled: true },
    { key: 'shippingUpdates', label: 'Shipping updates (disabled — courier not live)', disabled: true },
    { key: 'emailOptIn', label: 'Email notifications (disabled — requires approval)', disabled: true },
    { key: 'smsOptIn', label: 'SMS notifications (disabled — requires approval)', disabled: true },
  ];
  for (const item of items) {
    const cb = el('input', { type: 'checkbox', 'data-testid': `notif-${item.key}` });
    cb.checked = current[item.key];
    if (item.disabled || !opts.cloudUser) cb.disabled = true;
    cb.addEventListener('change', () => {
      if (!opts.cloudUser || item.disabled) return;
      const next: NotificationPrefs = { ...current, [item.key]: cb.checked };
      opts.onLocalChange(next);
      void saveNotificationPrefsCloud(opts.cloudUser.uid, next)
        .then(() => opts.onToast('Notification preferences saved.'))
        .catch((err) => opts.onError(err instanceof Error ? err.message : String(err)));
    });
    wrap.append(el('label', { class: 'check-row', style: 'margin-bottom:4px;' }, cb, el('span', {}, item.label)));
  }
  return wrap;
}

export function buildOptometristOnboardingPanel(opts: {
  cloudUser: User | null;
  apps: OptometristApplicationRecord[];
  onToast: (msg: string) => void;
  onError: (msg: string) => void;
  onRequestSignIn: () => void;
}): HTMLElement {
  const card = el('div', { class: 'card', style: 'margin-top:14px;' });
  card.append(
    el('h3', {}, 'Optometrist Partner Onboarding (Real Submissions Only)'),
    el('p', { class: 'card-subtitle' }, 'Licensed optical clinics can submit an application for manual review. Submitted clinics remain unverified until approved by moderation.'),
  );
  if (!opts.cloudUser) {
    const btn = el('button', { type: 'button', class: 'btn btn-primary btn-sm' }, 'Sign in with Google to apply');
    btn.addEventListener('click', opts.onRequestSignIn);
    card.append(btn);
    return card;
  }
  const clinicInp = el('input', { type: 'text', class: 'input', maxlength: '100', placeholder: 'Clinic name' });
  const cityInp = el('input', { type: 'text', class: 'input', maxlength: '50', placeholder: 'City' });
  const addrInp = el('input', { type: 'text', class: 'input', maxlength: '200', placeholder: 'Full street address' });
  const hoursInp = el('input', { type: 'text', class: 'input', maxlength: '80', placeholder: 'Opening hours (e.g., Mon-Sat 10 AM - 8 PM)' });
  const feeInp = el('input', { type: 'number', class: 'input', min: '0', max: '5000', placeholder: 'Lensometer check fee (₹)' });
  const phoneInp = el('input', { type: 'text', class: 'input', maxlength: '20', placeholder: 'Clinic contact phone' });
  const regInp = el('input', { type: 'text', class: 'input', maxlength: '60', placeholder: 'Optometry / shop registration no.' });
  const submitBtn = el('button', { type: 'submit', class: 'btn btn-primary btn-sm', 'data-testid': 'submit-opt-app-btn' }, 'Submit Clinic Application');
  const form = el(
    'form',
    { class: 'form-grid', style: 'margin-top:8px;' },
    el('div', { class: 'field' }, el('label', {}, 'Clinic Name'), clinicInp),
    el('div', { class: 'field' }, el('label', {}, 'City'), cityInp),
    el('div', { class: 'field full' }, el('label', {}, 'Address'), addrInp),
    el('div', { class: 'field' }, el('label', {}, 'Opening Hours'), hoursInp),
    el('div', { class: 'field' }, el('label', {}, 'Lensometer Fee (₹)'), feeInp),
    el('div', { class: 'field' }, el('label', {}, 'Contact Phone'), phoneInp),
    el('div', { class: 'field' }, el('label', {}, 'Registration No.'), regInp),
    el('div', { class: 'field full' }, submitBtn),
  );
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!clinicInp.value.trim() || !cityInp.value.trim() || !addrInp.value.trim() || phoneInp.value.trim().length < 8 || !regInp.value.trim()) {
      opts.onToast('Please complete all required clinic fields.');
      return;
    }
    submitBtn.disabled = true;
    void submitOptometristApplicationCloud({
      clinicName: clinicInp.value,
      city: cityInp.value,
      address: addrInp.value,
      hours: hoursInp.value || 'Confirm directly',
      lensometerFeeInr: Number(feeInp.value) || 0,
      contactPhone: phoneInp.value,
      registrationNo: regInp.value,
    })
      .then((id) => {
        clinicInp.value = '';
        cityInp.value = '';
        addrInp.value = '';
        hoursInp.value = '';
        feeInp.value = '';
        phoneInp.value = '';
        regInp.value = '';
        opts.onToast(`Clinic application ${id} submitted for review.`);
      })
      .catch((err) => opts.onError(err instanceof Error ? err.message : String(err)))
      .finally(() => {
        submitBtn.disabled = false;
      });
  });
  card.append(form);
  if (opts.apps.length > 0) {
    const list = el('div', { style: 'margin-top:10px;display:flex;flex-direction:column;gap:6px;' });
    for (const a of opts.apps.slice(0, 5)) {
      list.append(
        el(
          'div',
          { class: 'listing-card', style: 'padding:8px;' },
          el('div', { class: 'listing-top' }, el('strong', {}, `${a.clinicName} · ${a.city}`), el('span', { class: 'badge badge-info' }, a.status)),
          el('div', { style: 'font-size:0.75rem;color:var(--text-muted);' }, `${a.id} · Reg: ${a.registrationNo}`),
        ),
      );
    }
    card.append(list);
  }
  return card;
}
