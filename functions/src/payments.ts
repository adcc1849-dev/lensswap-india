/**
 * Razorpay-compatible server-side payment verification, commission, and idempotency module.
 *
 * IMPORTANT LEGAL DISTINCTION:
 * Payment collection (standard gateway checkout) and legally compliant ESCROW are two different things.
 * Do NOT advertise escrow protection unless a licensed RBI Payment Aggregator Escrow / Nodal Bank
 * arrangement is executed and live merchant credentials are approved.
 * Live payments remain DISABLED unless LIVE_PAYMENTS_ENABLED === 'true' and RAZORPAY_* secrets are set.
 */

import { createHmac, timingSafeEqual } from 'node:crypto';

export const PLATFORM_COMMISSION_RATE = 0.1;

export type PaymentState =
  | 'created'
  | 'authorized'
  | 'captured'
  | 'hold_pending_verification'
  | 'release_eligible'
  | 'refund_initiated'
  | 'refunded'
  | 'failed';

export interface CommissionBreakdownPaise {
  grossItemPaise: number;
  shippingPaise: number;
  buyerTotalPaise: number;
  platformFeePaise: number;
  sellerNetPayoutPaise: number;
}

export function calculateCommissionPaise(salePriceInr: number, shippingCostInr: number): CommissionBreakdownPaise {
  if (!Number.isFinite(salePriceInr) || salePriceInr < 100 || salePriceInr > 100000) {
    throw new Error('Sale price must be between ₹100 and ₹1,00,000.');
  }
  if (!Number.isFinite(shippingCostInr) || shippingCostInr < 0 || shippingCostInr > 5000) {
    throw new Error('Invalid shipping cost.');
  }
  const grossItemPaise = Math.round(salePriceInr) * 100;
  const shippingPaise = Math.round(shippingCostInr) * 100;
  const platformFeePaise = Math.round(grossItemPaise * PLATFORM_COMMISSION_RATE);
  const sellerNetPayoutPaise = grossItemPaise - platformFeePaise;
  return {
    grossItemPaise,
    shippingPaise,
    buyerTotalPaise: grossItemPaise + shippingPaise,
    platformFeePaise,
    sellerNetPayoutPaise,
  };
}

export function buildRazorpayOrderPayload(input: {
  dealId: string;
  salePriceInr: number;
  shippingCostInr: number;
  buyerUid: string;
}) {
  const breakdown = calculateCommissionPaise(input.salePriceInr, input.shippingCostInr);
  const idempotencyKey = `pay_order_${input.dealId}`;
  return {
    idempotencyKey,
    escrowClaimAllowed: false,
    order: {
      amount: breakdown.buyerTotalPaise,
      currency: 'INR' as const,
      receipt: input.dealId.slice(0, 40),
      notes: {
        dealId: input.dealId,
        buyerUid: input.buyerUid,
        platformFeePaise: String(breakdown.platformFeePaise),
        sellerNetPayoutPaise: String(breakdown.sellerNetPayoutPaise),
      },
    },
    breakdown,
  };
}

function safeHexEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

export function verifyRazorpayPaymentSignature(params: {
  orderId: string;
  paymentId: string;
  signature: string;
  keySecret: string;
}): boolean {
  if (!params.orderId || !params.paymentId || !params.signature || !params.keySecret) return false;
  const expected = createHmac('sha256', params.keySecret)
    .update(`${params.orderId}|${params.paymentId}`)
    .digest('hex');
  return safeHexEqual(expected, params.signature);
}

export function verifyRazorpayWebhookSignature(params: {
  rawBody: string;
  signatureHeader: string;
  webhookSecret: string;
}): boolean {
  if (!params.rawBody || !params.signatureHeader || !params.webhookSecret) return false;
  const expected = createHmac('sha256', params.webhookSecret)
    .update(params.rawBody)
    .digest('hex');
  return safeHexEqual(expected, params.signatureHeader);
}

const ALLOWED_PAYMENT_TRANSITIONS: Record<PaymentState, PaymentState[]> = {
  created: ['authorized', 'captured', 'failed'],
  authorized: ['captured', 'refund_initiated', 'failed'],
  captured: ['hold_pending_verification', 'refund_initiated'],
  hold_pending_verification: ['release_eligible', 'refund_initiated'],
  release_eligible: ['refund_initiated'],
  refund_initiated: ['refunded', 'failed'],
  refunded: [],
  failed: [],
};

export function canTransitionPayment(from: PaymentState, to: PaymentState): boolean {
  return ALLOWED_PAYMENT_TRANSITIONS[from].includes(to);
}

export function processIdempotentWebhookEvent(
  processedEventIds: Set<string>,
  eventId: string,
  currentState: PaymentState,
  targetState: PaymentState,
): { accepted: boolean; reason?: string; nextState: PaymentState } {
  if (!eventId.trim()) {
    return { accepted: false, reason: 'Missing webhook event ID.', nextState: currentState };
  }
  if (processedEventIds.has(eventId)) {
    return { accepted: false, reason: 'Duplicate webhook event ignored.', nextState: currentState };
  }
  if (!canTransitionPayment(currentState, targetState)) {
    return {
      accepted: false,
      reason: `Illegal payment state transition: ${currentState} -> ${targetState}.`,
      nextState: currentState,
    };
  }
  return { accepted: true, nextState: targetState };
}
