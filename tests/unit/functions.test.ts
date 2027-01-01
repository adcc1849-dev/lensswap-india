import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { getCourierQuoteStatus, validateShipmentRequest } from '../../functions/src/courier';
import { computeSafePrivateMatch } from '../../functions/src/matching';
import {
  buildRazorpayOrderPayload,
  calculateCommissionPaise,
  processIdempotentWebhookEvent,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
} from '../../functions/src/payments';

describe('server-side private Rx matching (functions/src/matching)', () => {
  it('computes accurate match deltas without leaking raw seller prescription fields', () => {
    const res = computeSafePrivateMatch(
      {
        rightEye: { sph: -2.0, cyl: -0.5, axis: 90 },
        leftEye: { sph: -2.0, cyl: -0.5, axis: 90 },
        pdMm: 62,
        addPower: null,
        tolerance: 'strict',
      },
      {
        listingId: 'LS-PRIV-1',
        condition: 'Like New',
        rightEye: { sph: -2.0, cyl: -0.5, axis: 90 },
        leftEye: { sph: -2.0, cyl: -0.5, axis: 90 },
        pdMm: 62,
        addPower: null,
      },
    );
    expect(res.tier).toBe('Exact Match');
    expect(res.score).toBe(100);
    // Privacy invariant: raw seller Rx values MUST NOT exist on the response object
    expect('rightEye' in res).toBe(false);
    expect('leftEye' in res).toBe(false);
    expect('pdMm' in res).toBe(false);
    expect('addPower' in res).toBe(false);
  });

  it('rejects Close Fit on 5mm PD mismatch, 90deg axis mismatch, and +1.00 ADD mismatch', () => {
    const base = {
      listingId: 'LS-PRIV-2',
      condition: 'Like New',
      rightEye: { sph: -2.0, cyl: -0.5, axis: 90 },
      leftEye: { sph: -2.0, cyl: -0.5, axis: 90 },
      pdMm: 62,
      addPower: null as number | null,
    };
    const pd = computeSafePrivateMatch(
      { rightEye: base.rightEye, leftEye: base.leftEye, pdMm: 57, addPower: null, tolerance: 'flexible' },
      base,
    );
    expect(pd.tier).toBe('Frame Reuse');

    const axis = computeSafePrivateMatch(
      { rightEye: { sph: -2.0, cyl: -0.5, axis: 0 }, leftEye: { sph: -2.0, cyl: -0.5, axis: 0 }, pdMm: 62, addPower: null, tolerance: 'flexible' },
      base,
    );
    expect(axis.tier).toBe('Frame Reuse');

    const add = computeSafePrivateMatch(
      { rightEye: base.rightEye, leftEye: base.leftEye, pdMm: 62, addPower: 1.0, tolerance: 'flexible' },
      { ...base, addPower: 2.0 },
    );
    expect(add.tier).toBe('Frame Reuse');
  });
});

describe('payment verification, 10% commission & webhook idempotency (functions/src/payments)', () => {
  it('calculates exact integer paise commission and seller net payout', () => {
    const b = calculateCommissionPaise(955, 99);
    expect(b.grossItemPaise).toBe(95500);
    expect(b.shippingPaise).toBe(9900);
    expect(b.buyerTotalPaise).toBe(105400);
    expect(b.platformFeePaise).toBe(9550);
    expect(b.sellerNetPayoutPaise).toBe(85950);
    expect(b.platformFeePaise + b.sellerNetPayoutPaise).toBe(b.grossItemPaise);

    const payload = buildRazorpayOrderPayload({
      dealId: 'DEAL-LS-1-BUYER',
      salePriceInr: 1000,
      shippingCostInr: 0,
      buyerUid: 'buyer_1',
    });
    expect(payload.escrowClaimAllowed).toBe(false);
    expect(payload.idempotencyKey).toBe('pay_order_DEAL-LS-1-BUYER');
    expect(payload.order.amount).toBe(100000);
  });

  it('verifies Razorpay payment & webhook HMAC-SHA256 signatures and rejects tampered signatures', () => {
    const secret = 'test_secret_not_real';
    const orderId = 'order_Test123';
    const paymentId = 'pay_Test456';
    const validPaySig = createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');

    expect(verifyRazorpayPaymentSignature({ orderId, paymentId, signature: validPaySig, keySecret: secret })).toBe(true);
    expect(verifyRazorpayPaymentSignature({ orderId, paymentId, signature: 'bad' + validPaySig.slice(3), keySecret: secret })).toBe(false);

    const rawBody = JSON.stringify({ event_id: 'ev_1', event: 'payment.captured' });
    const validWhSig = createHmac('sha256', secret).update(rawBody).digest('hex');
    expect(verifyRazorpayWebhookSignature({ rawBody, signatureHeader: validWhSig, webhookSecret: secret })).toBe(true);
    expect(verifyRazorpayWebhookSignature({ rawBody: rawBody + ' ', signatureHeader: validWhSig, webhookSecret: secret })).toBe(false);
  });

  it('rejects duplicate webhook events and illegal payment transitions', () => {
    const seen = new Set(['ev_dup']);
    const dup = processIdempotentWebhookEvent(seen, 'ev_dup', 'created', 'captured');
    expect(dup.accepted).toBe(false);
    expect(dup.reason).toContain('Duplicate');

    const bad = processIdempotentWebhookEvent(seen, 'ev_new', 'refunded', 'captured');
    expect(bad.accepted).toBe(false);
    expect(bad.reason).toContain('Illegal');

    const ok = processIdempotentWebhookEvent(seen, 'ev_ok', 'created', 'captured');
    expect(ok.accepted).toBe(true);
    expect(ok.nextState).toBe('captured');
  });
});

describe('courier adapter interface (functions/src/courier)', () => {
  it('validates Indian pincodes and returns explicit UNAVAILABLE when credentials are absent', () => {
    expect(validateShipmentRequest({ pickupPincode: '560001', deliveryPincode: '411001', weightKg: 0.25, declaredValueInr: 1200, insured: true }).ok).toBe(true);
    expect(validateShipmentRequest({ pickupPincode: '000123', deliveryPincode: '411001', weightKg: 0.25, declaredValueInr: 1200, insured: true }).ok).toBe(false);

    const quote = getCourierQuoteStatus(
      { pickupPincode: '560001', deliveryPincode: '411001', weightKg: 0.25, declaredValueInr: 1200, insured: true },
      {},
    );
    expect(quote.available).toBe(false);
    expect(quote.provider).toBeNull();
    expect(quote.reason).toContain('unavailable');
    expect(quote.estimateDisclaimer).toContain('₹99');
  });
});
