import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  RulesTestEnvironment,
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  type Firestore,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const PROJECT_ID = 'demo-lensswap-india';
const RULES_PATH = resolve(process.cwd(), 'firestore.rules');

let testEnv: RulesTestEnvironment;

const SELLER_UID = 'uid-seller-a';
const BUYER_UID = 'uid-buyer-b';
const OTHER_UID = 'uid-other-c';
const LISTING_ID = 'LS-EMU-101';
const DEAL_ID = `DEAL-${LISTING_ID}-${BUYER_UID}`;

function authDb(uid: string): Firestore {
  return testEnv.authenticatedContext(uid).firestore() as unknown as Firestore;
}

function getUnauthDb(): Firestore {
  return testEnv.unauthenticatedContext().firestore() as unknown as Firestore;
}

function baseUser(uid: string, handle: string, displayName: string) {
  return {
    uid,
    displayName,
    handle,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function basePublicListing(ownerId = SELLER_UID, sellerAlias = 'seller_a') {
  return {
    id: LISTING_ID,
    ownerId,
    title: 'Titanium Round Frame',
    brand: 'Lenskart Air',
    sellerAlias,
    city: 'Pune',
    condition: 'Like New',
    frameSize: 'Medium',
    frameStyle: 'Round',
    rxCategory: 'Single Vision',
    rxStrengthBand: 'Mild (0 to ±2.00)',
    hasAstigmatism: true,
    hasAdd: false,
    retailPriceInr: 3000,
    askingPriceInr: 1000,
    photoDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
    notes: 'Clean hinges',
    sold: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function basePrivateRx(ownerId = SELLER_UID, listingId = LISTING_ID) {
  return {
    listingId,
    ownerId,
    rightEye: { sph: -1.5, cyl: -0.5, axis: 90 },
    leftEye: { sph: -1.5, cyl: -0.25, axis: 85 },
    pdMm: 62,
    addPower: null,
    updatedAt: serverTimestamp(),
  };
}

function baseDealPayload(eventId: string, buyerAlias = 'buyer_b', matchTier = 'Frame Reuse') {
  return {
    id: DEAL_ID,
    listingId: LISTING_ID,
    listingTitle: 'Titanium Round Frame',
    buyerId: BUYER_UID,
    sellerId: SELLER_UID,
    buyerAlias,
    sellerAlias: 'seller_a',
    buyerAnonymized: false,
    sellerAnonymized: false,
    lastEventId: eventId,
    city: 'Pune',
    salePriceInr: 1000,
    retailPriceInr: 3000,
    shippingMethod: 'optometrist_pickup',
    shippingCostInr: 0,
    totalBuyerPaysInr: 1000,
    platformCutInr: 100,
    sellerPayoutInr: 900,
    matchTier,
    status: 'requested',
    publicRxSummary: {
      condition: 'Like New',
      rxCategory: 'Single Vision',
      rxStrengthBand: 'Mild (0 to ±2.00)',
      hasAstigmatism: true,
      hasAdd: false,
    },
    checklist: {
      powerChecked: false,
      pdAligned: false,
      frameInspected: false,
      sanitized: false,
    },
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

async function seedListingAndProfiles() {
  const sellerDb = authDb(SELLER_UID);
  const buyerDb = authDb(BUYER_UID);
  const otherDb = authDb(OTHER_UID);

  const bSeller = writeBatch(sellerDb);
  bSeller.set(doc(sellerDb, 'users', SELLER_UID), baseUser(SELLER_UID, 'seller_a', 'Seller A'));
  bSeller.set(doc(sellerDb, 'handles', 'seller_a'), { uid: SELLER_UID, handle: 'seller_a', createdAt: serverTimestamp() });
  await assertSucceeds(bSeller.commit());

  const bBuyer = writeBatch(buyerDb);
  bBuyer.set(doc(buyerDb, 'users', BUYER_UID), baseUser(BUYER_UID, 'buyer_b', 'Buyer B'));
  bBuyer.set(doc(buyerDb, 'handles', 'buyer_b'), { uid: BUYER_UID, handle: 'buyer_b', createdAt: serverTimestamp() });
  await assertSucceeds(bBuyer.commit());

  const bOther = writeBatch(otherDb);
  bOther.set(doc(otherDb, 'users', OTHER_UID), baseUser(OTHER_UID, 'other_c', 'Other C'));
  bOther.set(doc(otherDb, 'handles', 'other_c'), { uid: OTHER_UID, handle: 'other_c', createdAt: serverTimestamp() });
  await assertSucceeds(bOther.commit());

  const batch = writeBatch(sellerDb);
  batch.set(doc(sellerDb, 'listings', LISTING_ID), basePublicListing());
  batch.set(doc(sellerDb, 'listings', LISTING_ID, 'private', 'rx'), basePrivateRx());
  await assertSucceeds(batch.commit());
}

async function createDealAtomic(buyerDb: Firestore, eventId = 'EVT-CREATE-1') {
  const batch = writeBatch(buyerDb);
  batch.set(doc(buyerDb, 'deals', DEAL_ID), baseDealPayload(eventId));
  batch.set(doc(buyerDb, 'deals', DEAL_ID, 'events', eventId), {
    id: eventId,
    dealId: DEAL_ID,
    actorId: BUYER_UID,
    actorRole: 'buyer',
    type: 'created',
    fromStatus: null,
    toStatus: 'requested',
    note: 'Requested local optometrist pickup.',
    createdAt: serverTimestamp(),
  });
  await assertSucceeds(batch.commit());
}

async function transitionDealAtomic(
  db: Firestore,
  actorId: string,
  actorRole: 'buyer' | 'seller',
  fromStatus: string,
  toStatus: string,
  eventId: string,
  extraPatch: Record<string, unknown> = {},
  type: 'status_changed' | 'checklist_updated' | 'cancelled' | 'disputed' | 'anonymized' = 'status_changed',
  note = `Moved to ${toStatus}`,
  includeRxSnapshot = false,
) {
  const batch = writeBatch(db);
  batch.update(doc(db, 'deals', DEAL_ID), {
    ...(type === 'checklist_updated' || type === 'anonymized' ? {} : { status: toStatus }),
    ...extraPatch,
    lastEventId: eventId,
    updatedAt: serverTimestamp(),
  });
  if (includeRxSnapshot) {
    batch.set(doc(db, 'deals', DEAL_ID, 'private', 'rxSnapshot'), {
      dealId: DEAL_ID,
      listingId: LISTING_ID,
      sellerId: SELLER_UID,
      rightEye: { sph: -1.5, cyl: -0.5, axis: 90 },
      leftEye: { sph: -1.5, cyl: -0.25, axis: 85 },
      pdMm: 62,
      addPower: null,
      capturedAt: serverTimestamp(),
    });
  }
  batch.set(doc(db, 'deals', DEAL_ID, 'events', eventId), {
    id: eventId,
    dealId: DEAL_ID,
    actorId,
    actorRole,
    type,
    fromStatus,
    toStatus,
    note,
    createdAt: serverTimestamp(),
  });
  await batch.commit();
}

describe('Firestore security rules & two-account E2E (emulator)', () => {
  beforeAll(async () => {
    const rules = readFileSync(RULES_PATH, 'utf8');
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: { rules },
    });
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();
  });

  afterAll(async () => {
    await testEnv.cleanup();
  });

  it('denies unauthenticated access across all collections', async () => {
    await seedListingAndProfiles();
    const unauthDb = getUnauthDb();
    await assertFails(getDoc(doc(unauthDb, 'users', SELLER_UID)));
    await assertFails(getDoc(doc(unauthDb, 'listings', LISTING_ID)));
    await assertFails(getDoc(doc(unauthDb, 'listings', LISTING_ID, 'private', 'rx')));
    await assertFails(getDocs(collection(unauthDb, 'listings')));
    await assertFails(getDoc(doc(unauthDb, 'wishlists', SELLER_UID)));
  });

  it('enforces public/private Rx split, alias binding, Rx summary consistency, and immutable snapshot', async () => {
    await seedListingAndProfiles();
    const sellerDb = authDb(SELLER_UID);
    const buyerDb = authDb(BUYER_UID);
    const otherDb = authDb(OTHER_UID);

    // Public listing readable by authenticated user, contains NO exact Rx fields
    const pubSnap = await assertSucceeds(getDoc(doc(otherDb, 'listings', LISTING_ID)));
    expect(pubSnap.data()?.rxStrengthBand).toBe('Mild (0 to ±2.00)');
    expect(pubSnap.data()?.rightEye).toBeUndefined();
    expect(pubSnap.data()?.pdMm).toBeUndefined();

    // Unrelated user CANNOT read or list private Rx
    await assertFails(getDoc(doc(otherDb, 'listings', LISTING_ID, 'private', 'rx')));
    await assertFails(getDocs(collection(otherDb, 'listings', LISTING_ID, 'private')));

    // Owner CAN update sold flag alone without touching Rx summary
    await assertSucceeds(updateDoc(doc(sellerDb, 'listings', LISTING_ID), { sold: true, updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(sellerDb, 'listings', LISTING_ID), { sold: false, updatedAt: serverTimestamp() }));

    // Spoofed sellerAlias on listing create -> DENIED
    const spoofBatch = writeBatch(sellerDb);
    spoofBatch.set(doc(sellerDb, 'listings', 'LS-SPOOF'), {
      ...basePublicListing(SELLER_UID, 'Deleted User'),
      id: 'LS-SPOOF',
    });
    spoofBatch.set(doc(sellerDb, 'listings', 'LS-SPOOF', 'private', 'rx'), basePrivateRx(SELLER_UID, 'LS-SPOOF'));
    await assertFails(spoofBatch.commit());

    // Mismatched public Rx summary vs private/rx (mild advertised, strong stored) -> DENIED
    const mismatchBatch = writeBatch(sellerDb);
    mismatchBatch.set(doc(sellerDb, 'listings', 'LS-MISMATCH'), {
      ...basePublicListing(),
      id: 'LS-MISMATCH',
      rxStrengthBand: 'Mild (0 to ±2.00)',
    });
    mismatchBatch.set(doc(sellerDb, 'listings', 'LS-MISMATCH', 'private', 'rx'), {
      ...basePrivateRx(SELLER_UID, 'LS-MISMATCH'),
      rightEye: { sph: -5.25, cyl: -0.5, axis: 90 },
    });
    await assertFails(mismatchBatch.commit());

    // Float axis & exact Rx leaked into public listing doc -> DENIED
    await assertFails(
      setDoc(doc(sellerDb, 'listings', LISTING_ID, 'private', 'rx'), {
        ...basePrivateRx(),
        rightEye: { sph: -1.5, cyl: -0.5, axis: 90.5 },
      }),
    );
    await assertFails(
      setDoc(doc(sellerDb, 'listings', 'LS-LEAK-RX'), {
        ...basePublicListing(),
        id: 'LS-LEAK-RX',
        rightEye: { sph: -1.5, cyl: -0.5, axis: 90 },
      }),
    );

    // Buyer creates deal with forged 'Exact Match' while Rx is locked -> DENIED
    const badTierBatch = writeBatch(buyerDb);
    badTierBatch.set(doc(buyerDb, 'deals', DEAL_ID), baseDealPayload('EVT-BAD-TIER', 'buyer_b', 'Exact Match'));
    badTierBatch.set(doc(buyerDb, 'deals', DEAL_ID, 'events', 'EVT-BAD-TIER'), {
      id: 'EVT-BAD-TIER',
      dealId: DEAL_ID,
      actorId: BUYER_UID,
      actorRole: 'buyer',
      type: 'created',
      fromStatus: null,
      toStatus: 'requested',
      note: 'Attempt forged matchTier',
      createdAt: serverTimestamp(),
    });
    await assertFails(badTierBatch.commit());

    // Standalone /private/rx update drifting away from public summary -> DENIED
    await assertFails(
      updateDoc(doc(sellerDb, 'listings', LISTING_ID, 'private', 'rx'), {
        rightEye: { sph: -8.0, cyl: -0.5, axis: 90 },
        updatedAt: serverTimestamp(),
      }),
    );

    // Valid buyer deal request -> private Rx remains locked while status == 'requested'
    await createDealAtomic(buyerDb);
    await assertFails(getDoc(doc(buyerDb, 'listings', LISTING_ID, 'private', 'rx')));

    // Seller accepting requested -> optometrist_check WITHOUT immutable rxSnapshot -> DENIED
    await assertFails(
      transitionDealAtomic(
        sellerDb,
        SELLER_UID,
        'seller',
        'requested',
        'optometrist_check',
        'EVT-OPT-NO-SNAP',
        {},
        'status_changed',
        'Missing snapshot attempt',
        false,
      ),
    );

    // Seller accepts to 'optometrist_check' WITH immutable rxSnapshot -> ALLOWED
    await assertSucceeds(
      transitionDealAtomic(
        sellerDb,
        SELLER_UID,
        'seller',
        'requested',
        'optometrist_check',
        'EVT-OPT-2',
        {},
        'status_changed',
        'Accepted for optometrist check',
        true,
      ),
    );
    // Live /listings/{id}/private/rx remains STRICTLY owner-only even after deal acceptance!
    await assertFails(getDoc(doc(buyerDb, 'listings', LISTING_ID, 'private', 'rx')));
    // Approved buyer reads ONLY the immutable /deals/{dealId}/private/rxSnapshot
    const snapRx = await assertSucceeds(getDoc(doc(buyerDb, 'deals', DEAL_ID, 'private', 'rxSnapshot')));
    expect(snapRx.data()?.rightEye.sph).toBe(-1.5);
    expect(snapRx.data()?.pdMm).toBe(62);

    // Immutable rxSnapshot cannot be modified or deleted by seller
    await assertFails(
      updateDoc(doc(sellerDb, 'deals', DEAL_ID, 'private', 'rxSnapshot'), { pdMm: 65 }),
    );
    await assertFails(deleteDoc(doc(sellerDb, 'deals', DEAL_ID, 'private', 'rxSnapshot')));

    // Unrelated user C is STILL denied private Rx and deal snapshot
    await assertFails(getDoc(doc(otherDb, 'listings', LISTING_ID, 'private', 'rx')));
    await assertFails(getDoc(doc(otherDb, 'deals', DEAL_ID, 'private', 'rxSnapshot')));
  });

  it('blocks event-ID replay attacks, event type spoofing, forged aliases, and standalone events', async () => {
    await seedListingAndProfiles();
    const sellerDb = authDb(SELLER_UID);
    const buyerDb = authDb(BUYER_UID);
    const otherDb = authDb(OTHER_UID);

    // Forged buyerAlias not matching profile handle -> DENIED
    const badAliasBatch = writeBatch(buyerDb);
    badAliasBatch.set(doc(buyerDb, 'deals', DEAL_ID), baseDealPayload('EVT-BAD-ALIAS', 'fake_alias'));
    badAliasBatch.set(doc(buyerDb, 'deals', DEAL_ID, 'events', 'EVT-BAD-ALIAS'), {
      id: 'EVT-BAD-ALIAS',
      dealId: DEAL_ID,
      actorId: BUYER_UID,
      actorRole: 'buyer',
      type: 'created',
      fromStatus: null,
      toStatus: 'requested',
      note: 'Attempt with wrong alias',
      createdAt: serverTimestamp(),
    });
    await assertFails(badAliasBatch.commit());

    // Standalone deal create without atomic event -> DENIED
    await assertFails(setDoc(doc(buyerDb, 'deals', DEAL_ID), baseDealPayload('EVT-MISSING')));

    await createDealAtomic(buyerDb, 'EVT-CREATE-1');

    // Seller creates E1 then E2 checklist updates, then attempts event-ID replay back to E1 -> DENIED!
    await assertSucceeds(
      transitionDealAtomic(
        sellerDb,
        SELLER_UID,
        'seller',
        'requested',
        'requested',
        'EVT-CHK-1',
        { checklist: { powerChecked: true, pdAligned: false, frameInspected: false, sanitized: false } },
        'checklist_updated',
      ),
    );
    await assertSucceeds(
      transitionDealAtomic(
        sellerDb,
        SELLER_UID,
        'seller',
        'requested',
        'requested',
        'EVT-CHK-2',
        { checklist: { powerChecked: true, pdAligned: true, frameInspected: false, sanitized: false } },
        'checklist_updated',
      ),
    );
    await assertFails(
      updateDoc(doc(sellerDb, 'deals', DEAL_ID), {
        checklist: { powerChecked: true, pdAligned: true, frameInspected: true, sanitized: false },
        lastEventId: 'EVT-CHK-1',
        updatedAt: serverTimestamp(),
      }),
    );

    // Event type spoofing: cancelling with type 'status_changed' -> DENIED!
    await assertFails(
      transitionDealAtomic(
        buyerDb,
        BUYER_UID,
        'buyer',
        'requested',
        'cancelled',
        'EVT-SPOOF-TYPE',
        { cancelReason: 'Changed mind' },
        'status_changed',
      ),
    );

    // Event type spoofing: anonymizing with type 'checklist_updated' -> DENIED!
    await assertFails(
      transitionDealAtomic(
        sellerDb,
        SELLER_UID,
        'seller',
        'requested',
        'requested',
        'EVT-SPOOF-ANON',
        { sellerAlias: 'Deleted User', sellerAnonymized: true },
        'checklist_updated',
      ),
    );

    // Standalone fabricated historical event -> DENIED
    await assertFails(
      setDoc(doc(buyerDb, 'deals', DEAL_ID, 'events', 'EVT-FORGED'), {
        id: 'EVT-FORGED',
        dealId: DEAL_ID,
        actorId: BUYER_UID,
        actorRole: 'buyer',
        type: 'status_changed',
        fromStatus: 'requested',
        toStatus: 'completed',
        note: 'Fake completion',
        createdAt: serverTimestamp(),
      }),
    );

    // Buyer cannot self-advance requested -> optometrist_check
    await assertFails(
      transitionDealAtomic(buyerDb, BUYER_UID, 'buyer', 'requested', 'optometrist_check', 'EVT-ILLEGAL-ADV'),
    );

    // Unrelated user C cannot read deal, events, or messages
    await assertFails(getDoc(doc(otherDb, 'deals', DEAL_ID)));
    await assertFails(getDocs(collection(otherDb, 'deals', DEAL_ID, 'events')));
    await assertFails(getDocs(collection(otherDb, 'deals', DEAL_ID, 'messages')));

    // Same-batch message + self-anonymization -> DENIED!
    const anonMsgBatch = writeBatch(buyerDb);
    anonMsgBatch.update(doc(buyerDb, 'deals', DEAL_ID), {
      buyerAlias: 'Deleted User',
      buyerAnonymized: true,
      lastEventId: 'EVT-ANON-WITH-MSG',
      updatedAt: serverTimestamp(),
    });
    anonMsgBatch.set(doc(buyerDb, 'deals', DEAL_ID, 'events', 'EVT-ANON-WITH-MSG'), {
      id: 'EVT-ANON-WITH-MSG',
      dealId: DEAL_ID,
      actorId: BUYER_UID,
      actorRole: 'buyer',
      type: 'anonymized',
      fromStatus: 'requested',
      toStatus: 'requested',
      note: 'Anonymizing with sneaked message',
      createdAt: serverTimestamp(),
    });
    anonMsgBatch.set(doc(buyerDb, 'deals', DEAL_ID, 'messages', 'MSG-SNEAK'), {
      id: 'MSG-SNEAK',
      senderId: BUYER_UID,
      senderAlias: 'buyer_b',
      text: 'Sneaked message during anonymization',
      createdAt: serverTimestamp(),
    });
    await assertFails(anonMsgBatch.commit());
  });

  it('runs full two-account lifecycle: messaging, checklist, append-only history, idempotent deletion & anonymization', async () => {
    await seedListingAndProfiles();
    const sellerDb = authDb(SELLER_UID);
    const buyerDb = authDb(BUYER_UID);

    await assertSucceeds(
      setDoc(doc(sellerDb, 'alerts', 'AL-1'), {
        id: 'AL-1',
        ownerId: SELLER_UID,
        label: 'My Alert',
        rightEye: { sph: -1.5, cyl: 0, axis: 0 },
        leftEye: { sph: -1.5, cyl: 0, axis: 0 },
        pdMm: 62,
        preferredSize: 'Medium',
        maxBudgetInr: 2000,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      setDoc(doc(sellerDb, 'wishlists', SELLER_UID), {
        uid: SELLER_UID,
        listingIds: [''],
        updatedAt: serverTimestamp(),
      }),
    );
    await assertSucceeds(
      setDoc(doc(sellerDb, 'wishlists', SELLER_UID), {
        uid: SELLER_UID,
        listingIds: [LISTING_ID],
        updatedAt: serverTimestamp(),
      }),
    );

    await createDealAtomic(buyerDb, 'EVT-1-CREATE');

    // Open-deal messaging works; alias spoofing fails
    await assertSucceeds(
      setDoc(doc(buyerDb, 'deals', DEAL_ID, 'messages', 'MSG-1'), {
        id: 'MSG-1',
        senderId: BUYER_UID,
        senderAlias: 'buyer_b',
        text: 'Can we meet Saturday at the optical shop?',
        createdAt: serverTimestamp(),
      }),
    );
    await assertFails(
      setDoc(doc(sellerDb, 'deals', DEAL_ID, 'messages', 'MSG-SPOOF'), {
        id: 'MSG-SPOOF',
        senderId: SELLER_UID,
        senderAlias: 'buyer_b',
        text: 'Spoofed alias message',
        createdAt: serverTimestamp(),
      }),
    );

    // Full seller/buyer lifecycle
    await assertSucceeds(
      transitionDealAtomic(sellerDb, SELLER_UID, 'seller', 'requested', 'optometrist_check', 'EVT-2-OPT', {}, 'status_changed', 'Accepted', true),
    );
    await assertSucceeds(
      transitionDealAtomic(
        sellerDb,
        SELLER_UID,
        'seller',
        'optometrist_check',
        'optometrist_check',
        'EVT-3-CHK',
        { checklist: { powerChecked: true, pdAligned: true, frameInspected: true, sanitized: true } },
        'checklist_updated',
        'Verified all 4 checklist items',
      ),
    );
    await assertSucceeds(
      transitionDealAtomic(sellerDb, SELLER_UID, 'seller', 'optometrist_check', 'confirmed', 'EVT-4-CONF'),
    );
    await assertSucceeds(
      transitionDealAtomic(sellerDb, SELLER_UID, 'seller', 'confirmed', 'shipped_ready', 'EVT-5-READY'),
    );
    await assertSucceeds(
      transitionDealAtomic(buyerDb, BUYER_UID, 'buyer', 'shipped_ready', 'completed', 'EVT-6-DONE'),
    );

    // Closed deal rejects new messages & immutable events/deals cannot be deleted or edited
    await assertFails(
      setDoc(doc(buyerDb, 'deals', DEAL_ID, 'messages', 'MSG-LATE'), {
        id: 'MSG-LATE',
        senderId: BUYER_UID,
        senderAlias: 'buyer_b',
        text: 'Should be rejected after completion',
        createdAt: serverTimestamp(),
      }),
    );
    await assertFails(deleteDoc(doc(sellerDb, 'deals', DEAL_ID)));
    await assertFails(deleteDoc(doc(sellerDb, 'deals', DEAL_ID, 'events', 'EVT-1-CREATE')));
    await assertFails(updateDoc(doc(sellerDb, 'deals', DEAL_ID, 'events', 'EVT-1-CREATE'), { note: 'tamper' }));
    await assertFails(deleteDoc(doc(buyerDb, 'deals', DEAL_ID, 'messages', 'MSG-1')));

    // Standalone private/rx delete on active non-Frame-Only listing -> DENIED
    await assertFails(deleteDoc(doc(sellerDb, 'listings', LISTING_ID, 'private', 'rx')));
    // Standalone public listing delete leaving orphaned private/rx -> DENIED
    await assertFails(deleteDoc(doc(sellerDb, 'listings', LISTING_ID)));
    // Switching listing to Frame Only without deleting private/rx -> DENIED
    await assertFails(
      updateDoc(doc(sellerDb, 'listings', LISTING_ID), {
        condition: 'Frame Only',
        rxCategory: 'Frame Only',
        rxStrengthBand: 'Frame Only',
        hasAstigmatism: false,
        hasAdd: false,
        updatedAt: serverTimestamp(),
      }),
    );

    // Atomic batch deleting private/rx AND listing together -> ALLOWED (no orphans!)
    const delBatch = writeBatch(sellerDb);
    delBatch.delete(doc(sellerDb, 'listings', LISTING_ID, 'private', 'rx'));
    delBatch.delete(doc(sellerDb, 'listings', LISTING_ID));
    await assertSucceeds(delBatch.commit());

    await assertSucceeds(deleteDoc(doc(sellerDb, 'alerts', 'AL-1')));
    await assertSucceeds(deleteDoc(doc(sellerDb, 'wishlists', SELLER_UID)));
    await assertSucceeds(deleteDoc(doc(sellerDb, 'users', SELLER_UID)));

    // Seller cannot anonymize Buyer's alias
    await assertFails(
      transitionDealAtomic(
        sellerDb,
        SELLER_UID,
        'seller',
        'completed',
        'completed',
        'EVT-7-BAD-ANON',
        { buyerAlias: 'Deleted User', buyerAnonymized: true },
        'anonymized',
      ),
    );

    // Seller anonymizes OWN alias on retained completed deal
    await assertSucceeds(
      transitionDealAtomic(
        sellerDb,
        SELLER_UID,
        'seller',
        'completed',
        'completed',
        'EVT-7-ANON',
        { sellerAlias: 'Deleted User', sellerAnonymized: true },
        'anonymized',
        'Participant anonymized display alias during account deletion.',
      ),
    );

    // Second anonymization attempt fails
    await assertFails(
      transitionDealAtomic(
        sellerDb,
        SELLER_UID,
        'seller',
        'completed',
        'completed',
        'EVT-8-ANON-AGAIN',
        { sellerAlias: 'Deleted User', sellerAnonymized: true },
        'anonymized',
      ),
    );

    // Buyer B STILL sees retained deal, immutable rxSnapshot, and full 7-event append-only history, with seller anonymized!
    const retainedDeal = await assertSucceeds(getDoc(doc(buyerDb, 'deals', DEAL_ID)));
    expect(retainedDeal.data()?.sellerAlias).toBe('Deleted User');
    expect(retainedDeal.data()?.sellerAnonymized).toBe(true);
    expect(retainedDeal.data()?.buyerAlias).toBe('buyer_b');
    const retainedSnap = await assertSucceeds(getDoc(doc(buyerDb, 'deals', DEAL_ID, 'private', 'rxSnapshot')));
    expect(retainedSnap.data()?.rightEye.sph).toBe(-1.5);
    const eventsSnap = await assertSucceeds(getDocs(collection(buyerDb, 'deals', DEAL_ID, 'events')));
    expect(eventsSnap.size).toBe(7);

    // Seller private Rx is deleted & denied; public listing is deleted
    await assertFails(getDoc(doc(buyerDb, 'listings', LISTING_ID, 'private', 'rx')));
    const deletedListing = await getDoc(doc(buyerDb, 'listings', LISTING_ID));
    expect(deletedListing.exists()).toBe(false);
  });

  it('enforces unique handles, strict wishlist regex, notification settings, onboarding, support tickets, admin audit logs, and pre-acceptance drift guard', async () => {
    await seedListingAndProfiles();
    const sellerDb = authDb(SELLER_UID);
    const buyerDb = authDb(BUYER_UID);
    const otherDb = authDb(OTHER_UID);
    const adminDb = testEnv
      .authenticatedContext('uid-admin', { email: 'adityaprasadguin@gmail.com', email_verified: true })
      .firestore() as unknown as Firestore;

    // 1. Handle uniqueness: impersonation via /users without handle doc, squatting, uppercase bypass, and duplicate -> DENIED
    await assertFails(setDoc(doc(buyerDb, 'handles', 'seller_a'), { uid: BUYER_UID, handle: 'seller_a', createdAt: serverTimestamp() }));
    await assertFails(setDoc(doc(buyerDb, 'handles', 'squatted_name'), { uid: BUYER_UID, handle: 'squatted_name', createdAt: serverTimestamp() }));
    await assertFails(setDoc(doc(buyerDb, 'users', BUYER_UID), baseUser(BUYER_UID, 'seller_a', 'Fake Seller')));
    await assertFails(setDoc(doc(buyerDb, 'users', BUYER_UID), baseUser(BUYER_UID, 'Seller_A', 'Case Bypass')));
    // Deleting reserved handle while user profile still points to it -> DENIED
    await assertFails(deleteDoc(doc(sellerDb, 'handles', 'seller_a')));

    // 2. Strict wishlist regex rejects whitespace-only & oversized IDs
    await assertFails(setDoc(doc(buyerDb, 'wishlists', BUYER_UID), { uid: BUYER_UID, listingIds: ['   '], updatedAt: serverTimestamp() }));
    await assertFails(setDoc(doc(buyerDb, 'wishlists', BUYER_UID), { uid: BUYER_UID, listingIds: ['a'.repeat(70)], updatedAt: serverTimestamp() }));

    // 3. Notification settings owner-only & disabled channels cannot be enabled
    await assertSucceeds(
      setDoc(doc(buyerDb, 'users', BUYER_UID, 'settings', 'notifications'), {
        uid: BUYER_UID,
        matchAlerts: true,
        dealRequests: true,
        dealStatusUpdates: true,
        paymentUpdates: false,
        shippingUpdates: false,
        emailOptIn: false,
        smsOptIn: false,
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      setDoc(doc(buyerDb, 'users', BUYER_UID, 'settings', 'notifications'), {
        uid: BUYER_UID,
        matchAlerts: true,
        dealRequests: true,
        dealStatusUpdates: true,
        paymentUpdates: true,
        shippingUpdates: false,
        emailOptIn: false,
        smsOptIn: false,
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(getDoc(doc(otherDb, 'users', BUYER_UID, 'settings', 'notifications')));

    // 4. Optometrist onboarding: owner creates pending_review; invalid phone rejected; non-admin cannot approve; admin cannot mutate user fields; approved app cannot be deleted
    await assertFails(
      setDoc(doc(sellerDb, 'optometristApplications', 'OPT-BAD'), {
        id: 'OPT-BAD',
        applicantId: SELLER_UID,
        clinicName: 'Test Opticals',
        city: 'Pune',
        address: 'MG Road, Pune',
        hours: '10 AM - 8 PM',
        lensometerFeeInr: 150,
        contactPhone: '        ',
        registrationNo: 'REG-123',
        status: 'pending_review',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
    await assertSucceeds(
      setDoc(doc(sellerDb, 'optometristApplications', 'OPT-1'), {
        id: 'OPT-1',
        applicantId: SELLER_UID,
        clinicName: 'Test Opticals',
        city: 'Pune',
        address: 'MG Road, Pune',
        hours: '10 AM - 8 PM',
        lensometerFeeInr: 150,
        contactPhone: '9876543210',
        registrationNo: 'REG-123',
        status: 'pending_review',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(updateDoc(doc(sellerDb, 'optometristApplications', 'OPT-1'), { status: 'approved', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(adminDb, 'optometristApplications', 'OPT-1'), { clinicName: 'Tampered', updatedAt: serverTimestamp() }));
    await assertFails(getDoc(doc(otherDb, 'optometristApplications', 'OPT-1')));
    await assertSucceeds(updateDoc(doc(adminDb, 'optometristApplications', 'OPT-1'), { status: 'approved', updatedAt: serverTimestamp() }));
    await assertFails(deleteDoc(doc(sellerDb, 'optometristApplications', 'OPT-1')));

    // 5. Support tickets & immutable admin audit logs
    await assertSucceeds(
      setDoc(doc(buyerDb, 'supportTickets', 'SUP-1'), {
        id: 'SUP-1',
        userId: BUYER_UID,
        category: 'privacy_dpdp',
        subject: 'Data inquiry',
        message: 'Testing DPDP support ticket creation.',
        status: 'open',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(getDoc(doc(otherDb, 'supportTickets', 'SUP-1')));
    await assertFails(updateDoc(doc(adminDb, 'supportTickets', 'SUP-1'), { message: 'Tampered', updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(adminDb, 'supportTickets', 'SUP-1'), { status: 'resolved', updatedAt: serverTimestamp() }));
    await assertFails(deleteDoc(doc(buyerDb, 'supportTickets', 'SUP-1')));
    await assertSucceeds(
      setDoc(doc(adminDb, 'adminAuditLogs', 'AUD-1'), {
        id: 'AUD-1',
        adminId: 'uid-admin',
        action: 'ticket_resolved',
        targetPath: 'supportTickets/SUP-1',
        note: 'Resolved test ticket',
        createdAt: serverTimestamp(),
      }),
    );
    await assertFails(getDoc(doc(buyerDb, 'adminAuditLogs', 'AUD-1')));
    await assertFails(updateDoc(doc(adminDb, 'adminAuditLogs', 'AUD-1'), { note: 'tamper' }));
    await assertFails(deleteDoc(doc(adminDb, 'adminAuditLogs', 'AUD-1')));

    // 6. Deal create referencing nonexistent listing -> clean DENIED (no eager-let crash)
    const missingDealBatch = writeBatch(buyerDb);
    missingDealBatch.set(doc(buyerDb, 'deals', `DEAL-NOPE-${BUYER_UID}`), {
      ...baseDealPayload('EVT-NOPE'),
      id: `DEAL-NOPE-${BUYER_UID}`,
      listingId: 'NOPE',
    });
    missingDealBatch.set(doc(buyerDb, 'deals', `DEAL-NOPE-${BUYER_UID}`, 'events', 'EVT-NOPE'), {
      id: 'EVT-NOPE',
      dealId: `DEAL-NOPE-${BUYER_UID}`,
      actorId: BUYER_UID,
      actorRole: 'buyer',
      type: 'created',
      fromStatus: null,
      toStatus: 'requested',
      note: 'Missing listing test',
      createdAt: serverTimestamp(),
    });
    await assertFails(missingDealBatch.commit());

    // 7. Pre-acceptance listing switch to Frame Only blocks accepting deal created against Mild Rx summary!
    await createDealAtomic(buyerDb, 'EVT-PRE-DRIFT');
    const flipBatch = writeBatch(sellerDb);
    flipBatch.update(doc(sellerDb, 'listings', LISTING_ID), {
      condition: 'Frame Only',
      rxCategory: 'Frame Only',
      rxStrengthBand: 'Frame Only',
      hasAstigmatism: false,
      hasAdd: false,
      updatedAt: serverTimestamp(),
    });
    flipBatch.delete(doc(sellerDb, 'listings', LISTING_ID, 'private', 'rx'));
    await assertSucceeds(flipBatch.commit());
    await assertFails(
      transitionDealAtomic(sellerDb, SELLER_UID, 'seller', 'requested', 'optometrist_check', 'EVT-ACCEPT-DRIFT'),
    );
  });
});
