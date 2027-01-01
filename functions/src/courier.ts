/**
 * Indian courier provider adapter interface (Shiprocket / Delhivery compatible).
 *
 * Returns explicit UNAVAILABLE status when provider credentials are not configured.
 * Never fabricates live courier quotes, AWB numbers, labels, or tracking checkpoints.
 */

export type CourierProvider = 'shiprocket' | 'delhivery';

export interface ShipmentQuoteRequest {
  pickupPincode: string;
  deliveryPincode: string;
  weightKg: number;
  declaredValueInr: number;
  insured: boolean;
}

export interface CourierUnavailableResult {
  available: false;
  provider: CourierProvider | null;
  reason: string;
  fallbackEstimateInr: number;
  estimateDisclaimer: string;
}

const PINCODE_RE = /^[1-9][0-9]{5}$/;

export function validateShipmentRequest(req: ShipmentQuoteRequest): { ok: boolean; error?: string } {
  if (!PINCODE_RE.test(req.pickupPincode)) return { ok: false, error: 'Pickup pincode must be a valid 6-digit Indian pincode.' };
  if (!PINCODE_RE.test(req.deliveryPincode)) return { ok: false, error: 'Delivery pincode must be a valid 6-digit Indian pincode.' };
  if (!Number.isFinite(req.weightKg) || req.weightKg <= 0 || req.weightKg > 5) {
    return { ok: false, error: 'Eyewear parcel weight must be between 0.01 kg and 5 kg.' };
  }
  if (!Number.isFinite(req.declaredValueInr) || req.declaredValueInr < 100 || req.declaredValueInr > 100000) {
    return { ok: false, error: 'Declared value must be between ₹100 and ₹1,00,000.' };
  }
  return { ok: true };
}

export function getCourierQuoteStatus(
  req: ShipmentQuoteRequest,
  env: { SHIPROCKET_EMAIL?: string; SHIPROCKET_PASSWORD?: string; DELHIVERY_API_TOKEN?: string },
): CourierUnavailableResult {
  const valid = validateShipmentRequest(req);
  if (!valid.ok) {
    return {
      available: false,
      provider: null,
      reason: valid.error ?? 'Invalid shipment request.',
      fallbackEstimateInr: 99,
      estimateDisclaimer: '₹99 is an unverified sample estimate only — not a live courier rate.',
    };
  }
  const hasShiprocket = Boolean(env.SHIPROCKET_EMAIL && env.SHIPROCKET_PASSWORD);
  const hasDelhivery = Boolean(env.DELHIVERY_API_TOKEN);
  if (!hasShiprocket && !hasDelhivery) {
    return {
      available: false,
      provider: null,
      reason: 'Live courier API credentials are not configured. Label generation, pickup scheduling, and tracking are currently unavailable.',
      fallbackEstimateInr: 99,
      estimateDisclaimer: '₹99 is an unverified placeholder estimate only — validate against live Shiprocket/Delhivery rates after approval.',
    };
  }
  return {
    available: false,
    provider: hasShiprocket ? 'shiprocket' : 'delhivery',
    reason: 'Credentials detected, but live courier HTTP dispatch requires explicit approval and Blaze plan Cloud Functions deployment.',
    fallbackEstimateInr: 99,
    estimateDisclaimer: 'Live carrier pricing not yet queried.',
  };
}
