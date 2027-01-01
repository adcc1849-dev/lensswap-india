/**
 * LensSwap India Cloud Functions v2 entrypoints (PENDING Blaze plan & user approval — NOT deployed).
 *
 * Every paid/live external action is strictly disabled by default behind environment flags:
 * - LIVE_PAYMENTS_ENABLED !== 'true' -> createPaymentOrder & razorpayWebhook reject live execution.
 * - Courier APIs return UNAVAILABLE until credentials & approval are configured.
 */

import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall, onRequest } from 'firebase-functions/v2/https';
import { BuyerRxQuery, computeSafePrivateMatch } from './matching.js';
import {
  buildRazorpayOrderPayload,
  processIdempotentWebhookEvent,
  verifyRazorpayWebhookSignature,
  type PaymentState,
} from './payments.js';

initializeApp();
const DATABASE_ID = 'lensswap-india-db';
const db = getFirestore(DATABASE_ID);

export const matchPrivateListings = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in required.');
  const query = request.data as BuyerRxQuery;
  if (!query?.rightEye || !query?.leftEye || !query?.tolerance) {
    throw new HttpsError('invalid-argument', 'Valid rightEye, leftEye, and tolerance are required.');
  }
  const snap = await db.collection('listings').where('sold', '==', false).limit(50).get();
  const results = [];
  for (const doc of snap.docs) {
    const listing = doc.data();
    if (listing.ownerId === request.auth.uid) continue;
    if (listing.condition === 'Frame Only') {
      results.push(
        computeSafePrivateMatch(query, {
          listingId: doc.id,
          condition: 'Frame Only',
          rightEye: { sph: 0, cyl: 0, axis: 0 },
          leftEye: { sph: 0, cyl: 0, axis: 0 },
          pdMm: null,
          addPower: null,
        }),
      );
      continue;
    }
    const rxSnap = await db.collection('listings').doc(doc.id).collection('private').doc('rx').get();
    if (!rxSnap.exists) continue;
    const rx = rxSnap.data()!;
    // Returns ONLY safe deltas/tier/explanation — never raw seller prescription values.
    results.push(
      computeSafePrivateMatch(query, {
        listingId: doc.id,
        condition: String(listing.condition),
        rightEye: rx.rightEye,
        leftEye: rx.leftEye,
        pdMm: typeof rx.pdMm === 'number' ? rx.pdMm : null,
        addPower: typeof rx.addPower === 'number' ? rx.addPower : null,
      }),
    );
  }
  return { results };
});

export const createPaymentOrder = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in required.');
  if (process.env.LIVE_PAYMENTS_ENABLED !== 'true' || !process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
    throw new HttpsError(
      'failed-precondition',
      'Live payments are disabled pending merchant credentials, legal escrow review, and explicit user approval.',
    );
  }
  const dealId = String(request.data?.dealId ?? '').trim();
  if (!dealId) throw new HttpsError('invalid-argument', 'dealId required.');
  const dealSnap = await db.collection('deals').doc(dealId).get();
  if (!dealSnap.exists) throw new HttpsError('not-found', 'Deal not found.');
  const deal = dealSnap.data()!;
  if (deal.buyerId !== request.auth.uid) {
    throw new HttpsError('permission-denied', 'Only the deal buyer can initiate payment.');
  }
  return buildRazorpayOrderPayload({
    dealId,
    salePriceInr: Number(deal.salePriceInr),
    shippingCostInr: Number(deal.shippingCostInr),
    buyerUid: request.auth.uid,
  });
});

export const razorpayWebhook = onRequest(async (req, res) => {
  if (process.env.LIVE_PAYMENTS_ENABLED !== 'true' || !process.env.RAZORPAY_WEBHOOK_SECRET) {
    res.status(503).json({ error: 'Live payment webhooks are disabled pending approval and credentials.' });
    return;
  }
  const sig = String(req.headers['x-razorpay-signature'] ?? '');
  const rawBody = typeof req.rawBody === 'string' ? req.rawBody : req.rawBody.toString('utf8');
  if (!verifyRazorpayWebhookSignature({ rawBody, signatureHeader: sig, webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET })) {
    res.status(401).json({ error: 'Invalid webhook signature.' });
    return;
  }
  const payload = JSON.parse(rawBody) as { event_id?: string; event?: string; payload?: { payment?: { entity?: { notes?: { dealId?: string } } } } };
  const eventId = String(payload.event_id ?? '');
  const dealId = String(payload.payload?.payment?.entity?.notes?.dealId ?? '');
  if (!eventId || !dealId) {
    res.status(400).json({ error: 'Missing event_id or dealId.' });
    return;
  }
  const evRef = db.collection('webhookEvents').doc(eventId);
  const evSnap = await evRef.get();
  const seen = new Set<string>(evSnap.exists ? [eventId] : []);
  const target: PaymentState = payload.event === 'payment.captured' ? 'captured' : 'authorized';
  const check = processIdempotentWebhookEvent(seen, eventId, 'created', target);
  if (!check.accepted) {
    res.status(200).json({ ignored: true, reason: check.reason });
    return;
  }
  await evRef.set({ eventId, dealId, event: payload.event, processedAt: FieldValue.serverTimestamp() });
  res.status(200).json({ ok: true, state: check.nextState });
});

export const deleteAccountComplete = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in required.');
  const uid = request.auth.uid;
  const userRef = db.collection('users').doc(uid);
  const profileSnap = await userRef.get();
  const handle = profileSnap.exists ? String(profileSnap.data()?.handle ?? '').toLowerCase() : '';

  const alerts = await db.collection('alerts').where('ownerId', '==', uid).get();
  for (const d of alerts.docs) await d.ref.delete();

  const listings = await db.collection('listings').where('ownerId', '==', uid).get();
  for (const d of listings.docs) {
    const batch = db.batch();
    if (d.data().condition !== 'Frame Only') batch.delete(d.ref.collection('private').doc('rx'));
    batch.delete(d.ref);
    await batch.commit();
  }

  await db.collection('wishlists').doc(uid).delete().catch(() => {});
  await userRef.collection('settings').doc('notifications').delete().catch(() => {});
  if (handle) await db.collection('handles').doc(handle).delete().catch(() => {});
  await userRef.delete().catch(() => {});
  await getAuth().deleteUser(uid);
  return { deleted: true, uid };
});
