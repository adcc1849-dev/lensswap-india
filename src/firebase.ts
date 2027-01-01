import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  User,
  deleteUser,
  getAuth,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  Timestamp,
  Unsubscribe,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { BuyerAlert, GlassesListing, derivePublicRxSummary } from './core/data';
import {
  DEAL_LABELS,
  DealMessage,
  DealStatus,
  DealTimelineEvent,
  ExchangeDeal,
  OptometristChecklist,
} from './core/state';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: { providerId?: string | null; email?: string | null }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const u = auth.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: u?.uid ?? null,
      email: u?.email ?? null,
      emailVerified: u?.emailVerified ?? null,
      isAnonymous: u?.isAnonymous ?? null,
      tenantId: u?.tenantId ?? null,
      providerInfo:
        u?.providerData?.map((p) => ({ providerId: p.providerId, email: p.email })) ?? [],
    },
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function normalizeHandle(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_.-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  return cleaned.length >= 2 ? cleaned : 'lensswap_user';
}

function makeDocId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;
  }
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

function makeEventId(): string {
  return makeDocId('EVT');
}

export interface SignInResult {
  user: User | null;
  error?: string;
  standaloneUrl?: string;
}

export async function signInWithGoogle(): Promise<SignInResult> {
  const standaloneUrl = new URL(window.location.href);
  if (standaloneUrl.hostname === '127.0.0.1') {
    standaloneUrl.hostname = 'localhost';
    window.location.replace(standaloneUrl.toString());
    return { user: null };
  }

  try {
    const provider = new GoogleAuthProvider();
    const cred = await signInWithPopup(auth, provider);
    return { user: cred.user };
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : '';
    const msg = err instanceof Error ? err.message : String(err);
    const popupFallback =
      window.self !== window.top ||
      code === 'auth/popup-blocked' ||
      code === 'auth/popup-closed-by-user' ||
      code === 'auth/cancelled-popup-request' ||
      code === 'auth/unauthorized-domain';
    return {
      user: null,
      error: msg,
      standaloneUrl: popupFallback ? standaloneUrl.toString() : undefined,
    };
  }
}

export async function ensureRecentAuth(user: User, maxAgeMs = 5 * 60 * 1000): Promise<void> {
  const lastSignInRaw = user.metadata?.lastSignInTime;
  const lastSignInMs = lastSignInRaw ? Date.parse(lastSignInRaw) : NaN;
  if (Number.isFinite(lastSignInMs) && Date.now() - lastSignInMs <= maxAgeMs) {
    return;
  }
  const provider = new GoogleAuthProvider();
  await reauthenticateWithPopup(user, provider);
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export function watchAuth(cb: (user: User | null) => void): Unsubscribe {
  return onAuthStateChanged(auth, cb);
}

function toIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

export const ADMIN_EMAIL = 'adityaprasadguin@gmail.com';

export async function deleteAuthAccount(user: User): Promise<{ deleted: boolean; error?: string }> {
  try {
    await ensureRecentAuth(user);
    await deleteUser(user);
    return { deleted: true };
  } catch (err) {
    return { deleted: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function ensureUserProfile(user: User, preferredHandle?: string): Promise<string> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const reserveHandle = async (candidateRaw: string, previousHandle?: string): Promise<string> => {
    const base = normalizeHandle(candidateRaw);
    const tryIds = [base, normalizeHandle(`${base}_${user.uid.slice(0, 5)}`)];
    for (const candidate of tryIds) {
      const hRef = doc(db, 'handles', candidate);
      const hSnap = await getDoc(hRef);
      if (hSnap.exists() && hSnap.data().uid !== user.uid) continue;
      if (hSnap.exists() && hSnap.data().uid === user.uid) return candidate;
      const now = serverTimestamp();
      const batch = writeBatch(db);
      batch.set(hRef, { uid: user.uid, handle: candidate, createdAt: now });
      if (previousHandle && previousHandle !== candidate) {
        batch.delete(doc(db, 'handles', previousHandle));
      }
      if (previousHandle) {
        const cleanDisplay = (user.displayName || '').trim().slice(0, 80) || candidate;
        batch.update(ref, { displayName: cleanDisplay, handle: candidate, updatedAt: now });
      } else {
        const baseName = (user.displayName || '').trim().slice(0, 80) || 'LensSwap Member';
        batch.set(ref, { uid: user.uid, displayName: baseName, handle: candidate, createdAt: now, updatedAt: now });
      }
      await batch.commit();
      return candidate;
    }
    throw new Error('Could not reserve a unique handle. Please choose a different alias.');
  };

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      const currentHandle = typeof data.handle === 'string' ? normalizeHandle(data.handle) : '';
      if (preferredHandle && normalizeHandle(preferredHandle) !== currentHandle) {
        return await reserveHandle(preferredHandle, currentHandle || undefined);
      }
      if (currentHandle) {
        const hSnap = await getDoc(doc(db, 'handles', currentHandle));
        if (!hSnap.exists()) {
          const now = serverTimestamp();
          const backfillBatch = writeBatch(db);
          backfillBatch.set(doc(db, 'handles', currentHandle), {
            uid: user.uid,
            handle: currentHandle,
            createdAt: now,
          });
          backfillBatch.update(ref, { handle: currentHandle, updatedAt: now });
          await backfillBatch.commit();
        }
        return currentHandle;
      }
    }
    const baseName = (user.displayName || '').trim().slice(0, 80) || 'LensSwap Member';
    return await reserveHandle(preferredHandle || baseName);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export interface PrivateRxData {
  rightEye: GlassesListing['rightEye'];
  leftEye: GlassesListing['leftEye'];
  pdMm: number | null;
  addPower: number | null;
}

export async function fetchListingPrivateRx(listingId: string): Promise<PrivateRxData | null> {
  const ref = doc(db, 'listings', listingId, 'private', 'rx');
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    const x = snap.data();
    return {
      rightEye: x.rightEye,
      leftEye: x.leftEye,
      pdMm: typeof x.pdMm === 'number' ? x.pdMm : null,
      addPower: typeof x.addPower === 'number' ? x.addPower : null,
    };
  } catch {
    return null;
  }
}

export async function fetchDealRxSnapshot(dealId: string): Promise<PrivateRxData | null> {
  const ref = doc(db, 'deals', dealId, 'private', 'rxSnapshot');
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    const x = snap.data();
    return {
      rightEye: x.rightEye,
      leftEye: x.leftEye,
      pdMm: typeof x.pdMm === 'number' ? x.pdMm : null,
      addPower: typeof x.addPower === 'number' ? x.addPower : null,
    };
  } catch {
    return null;
  }
}

export function subscribeListings(
  onData: (listings: GlassesListing[]) => void,
  onError: (msg: string) => void,
): Unsubscribe {
  return onSnapshot(
    collection(db, 'listings'),
    (snap) => {
      const items: GlassesListing[] = snap.docs.map((d) => {
        const x = d.data();
        return {
          id: String(x.id ?? d.id),
          ownerId: typeof x.ownerId === 'string' ? x.ownerId : undefined,
          isCloud: true,
          rxLocked: x.condition !== 'Frame Only',
          rxCategory: x.rxCategory,
          rxStrengthBand: x.rxStrengthBand,
          hasAstigmatism: Boolean(x.hasAstigmatism),
          hasAdd: Boolean(x.hasAdd),
          createdAt: toIso(x.createdAt),
          title: String(x.title ?? ''),
          ...(typeof x.brand === 'string' && x.brand.trim() ? { brand: x.brand } : {}),
          sellerAlias: String(x.sellerAlias ?? ''),
          city: String(x.city ?? ''),
          // Public listing docs never store exact Rx; placeholders are ignored while rxLocked is true.
          rightEye: { sph: 0, cyl: 0, axis: 0 },
          leftEye: { sph: 0, cyl: 0, axis: 0 },
          pdMm: null,
          addPower: null,
          condition: x.condition,
          frameSize: x.frameSize,
          frameStyle: x.frameStyle,
          retailPriceInr: Math.round(Number(x.retailPriceInr ?? 0)),
          askingPriceInr: Math.round(Number(x.askingPriceInr ?? 0)),
          photoDataUrl: typeof x.photoDataUrl === 'string' ? x.photoDataUrl : null,
          notes: String(x.notes ?? ''),
          sold: Boolean(x.sold),
        };
      });
      items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'listings');
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped.message : String(wrapped));
      }
    },
  );
}

export async function saveListingCloud(listing: GlassesListing, isNew: boolean): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required to save a cloud listing.');
  const path = `listings/${listing.id}`;
  const publicRef = doc(db, 'listings', listing.id);
  const rxRef = doc(db, 'listings', listing.id, 'private', 'rx');
  const photo =
    listing.photoDataUrl && listing.photoDataUrl.length <= 600_000 ? listing.photoDataUrl : null;
  const now = serverTimestamp();
  const retailInt = Math.round(listing.retailPriceInr);
  const askingInt = Math.round(listing.askingPriceInr);
  const brandClean = (listing.brand ?? '').trim().slice(0, 40);
  const summary = derivePublicRxSummary({
    condition: listing.condition,
    rightEye: listing.rightEye,
    leftEye: listing.leftEye,
    addPower: listing.addPower,
  });

  const publicPayload = {
    id: listing.id,
    ownerId: listing.ownerId ?? user.uid,
    title: listing.title.slice(0, 80),
    ...(brandClean ? { brand: brandClean } : {}),
    sellerAlias: listing.sellerAlias.slice(0, 40),
    city: listing.city.slice(0, 50),
    condition: listing.condition,
    frameSize: listing.frameSize,
    frameStyle: listing.frameStyle,
    rxCategory: summary.rxCategory,
    rxStrengthBand: summary.rxStrengthBand,
    hasAstigmatism: summary.hasAstigmatism,
    hasAdd: summary.hasAdd,
    retailPriceInr: retailInt,
    askingPriceInr: askingInt,
    photoDataUrl: photo,
    notes: listing.notes.slice(0, 240),
    sold: listing.sold,
    updatedAt: now,
  };

  const rxPayload = {
    listingId: listing.id,
    ownerId: listing.ownerId ?? user.uid,
    rightEye: {
      sph: listing.rightEye.sph,
      cyl: listing.rightEye.cyl,
      axis: Math.round(listing.rightEye.axis),
    },
    leftEye: {
      sph: listing.leftEye.sph,
      cyl: listing.leftEye.cyl,
      axis: Math.round(listing.leftEye.axis),
    },
    pdMm: listing.pdMm,
    addPower: listing.addPower,
    updatedAt: now,
  };

  try {
    const batch = writeBatch(db);
    if (isNew) {
      batch.set(publicRef, { ...publicPayload, sold: false, createdAt: now });
      if (listing.condition !== 'Frame Only') {
        batch.set(rxRef, rxPayload);
      }
    } else {
      const updatePayload: Record<string, unknown> = {
        title: publicPayload.title,
        brand: brandClean ? brandClean : deleteField(),
        city: publicPayload.city,
        frameSize: publicPayload.frameSize,
        frameStyle: publicPayload.frameStyle,
        retailPriceInr: publicPayload.retailPriceInr,
        askingPriceInr: publicPayload.askingPriceInr,
        photoDataUrl: publicPayload.photoDataUrl,
        notes: publicPayload.notes,
        sold: publicPayload.sold,
        updatedAt: now,
      };
      if (!listing.rxLocked) {
        updatePayload.condition = publicPayload.condition;
        updatePayload.rxCategory = publicPayload.rxCategory;
        updatePayload.rxStrengthBand = publicPayload.rxStrengthBand;
        updatePayload.hasAstigmatism = publicPayload.hasAstigmatism;
        updatePayload.hasAdd = publicPayload.hasAdd;
        if (listing.condition === 'Frame Only') {
          batch.delete(rxRef);
        } else {
          batch.set(rxRef, rxPayload);
        }
      }
      batch.update(publicRef, updatePayload);
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateListingSoldCloud(listingId: string, sold: boolean): Promise<void> {
  const path = `listings/${listingId}`;
  try {
    await updateDoc(doc(db, 'listings', listingId), {
      sold,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteListingCloud(listingId: string): Promise<void> {
  const path = `listings/${listingId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'listings', listingId, 'private', 'rx'));
    batch.delete(doc(db, 'listings', listingId));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function subscribeAlerts(
  uid: string,
  onData: (alerts: BuyerAlert[]) => void,
  onError: (msg: string) => void,
): Unsubscribe {
  const q = query(collection(db, 'alerts'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const items: BuyerAlert[] = snap.docs.map((d) => {
        const x = d.data();
        return {
          id: String(x.id ?? d.id),
          ownerId: typeof x.ownerId === 'string' ? x.ownerId : undefined,
          isCloud: true,
          label: String(x.label ?? ''),
          rightEye: x.rightEye,
          leftEye: x.leftEye,
          pdMm: typeof x.pdMm === 'number' ? x.pdMm : null,
          preferredSize: x.preferredSize,
          maxBudgetInr: Number(x.maxBudgetInr ?? 0),
        };
      });
      onData(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'alerts');
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped.message : String(wrapped));
      }
    },
  );
}

export async function saveAlertCloud(alert: BuyerAlert): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required to save a cloud alert.');
  const path = `alerts/${alert.id}`;
  const now = serverTimestamp();
  try {
    await setDoc(doc(db, 'alerts', alert.id), {
      id: alert.id,
      ownerId: user.uid,
      label: alert.label.slice(0, 60),
      rightEye: { ...alert.rightEye, axis: Math.round(alert.rightEye.axis) },
      leftEye: { ...alert.leftEye, axis: Math.round(alert.leftEye.axis) },
      pdMm: alert.pdMm,
      preferredSize: alert.preferredSize,
      maxBudgetInr: Math.round(alert.maxBudgetInr),
      createdAt: now,
      updatedAt: now,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteAlertCloud(alertId: string): Promise<void> {
  const path = `alerts/${alertId}`;
  try {
    await deleteDoc(doc(db, 'alerts', alertId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function subscribeDeals(
  uid: string,
  onData: (deals: ExchangeDeal[]) => void,
  onError: (msg: string) => void,
): Unsubscribe {
  const byId = new Map<string, ExchangeDeal>();
  const mapDoc = (d: { id: string; data: () => Record<string, unknown> }): ExchangeDeal => {
    const x = d.data();
    return {
      id: String(x.id ?? d.id),
      createdAt: toIso(x.createdAt),
      listingId: String(x.listingId ?? ''),
      listingTitle: String(x.listingTitle ?? ''),
      buyerId: typeof x.buyerId === 'string' ? x.buyerId : undefined,
      sellerId: typeof x.sellerId === 'string' ? x.sellerId : undefined,
      buyerAlias: String(x.buyerAlias ?? ''),
      sellerAlias: String(x.sellerAlias ?? ''),
      buyerAnonymized: Boolean(x.buyerAnonymized),
      sellerAnonymized: Boolean(x.sellerAnonymized),
      lastEventId: typeof x.lastEventId === 'string' ? x.lastEventId : undefined,
      city: String(x.city ?? ''),
      salePriceInr: Number(x.salePriceInr ?? 0),
      retailPriceInr: Number(x.retailPriceInr ?? 0),
      shippingMethod: x.shippingMethod as ExchangeDeal['shippingMethod'],
      shippingCostInr: Number(x.shippingCostInr ?? 0),
      totalBuyerPaysInr: Number(x.totalBuyerPaysInr ?? 0),
      platformCutInr: Number(x.platformCutInr ?? 0),
      sellerPayoutInr: Number(x.sellerPayoutInr ?? 0),
      matchTier: String(x.matchTier ?? 'Frame Reuse'),
      status: x.status as DealStatus,
      checklist: x.checklist as OptometristChecklist,
      ...(typeof x.cancelReason === 'string' && x.cancelReason.trim() ? { cancelReason: x.cancelReason } : {}),
      ...(typeof x.disputeReason === 'string' && x.disputeReason.trim() ? { disputeReason: x.disputeReason } : {}),
      timeline: [],
      messages: [],
      isCloud: true,
    };
  };
  const emit = (): void => {
    const merged = Array.from(byId.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    onData(merged);
  };
  const handleSnap = (role: 'buyer' | 'seller') => (snap: { docs: { id: string; data: () => Record<string, unknown> }[] }) => {
    for (const [id, deal] of Array.from(byId.entries())) {
      if ((role === 'buyer' && deal.buyerId === uid) || (role === 'seller' && deal.sellerId === uid)) {
        if (!snap.docs.some((d) => d.id === id)) byId.delete(id);
      }
    }
    for (const d of snap.docs) byId.set(d.id, mapDoc(d));
    emit();
  };
  const onErr = (err: unknown): void => {
    try {
      handleFirestoreError(err, OperationType.LIST, 'deals');
    } catch (wrapped) {
      onError(wrapped instanceof Error ? wrapped.message : String(wrapped));
    }
  };
  const u1 = onSnapshot(query(collection(db, 'deals'), where('buyerId', '==', uid)), handleSnap('buyer'), onErr);
  const u2 = onSnapshot(query(collection(db, 'deals'), where('sellerId', '==', uid)), handleSnap('seller'), onErr);
  return () => {
    u1();
    u2();
  };
}

export function makeCloudDealId(listingId: string, buyerUid: string): string {
  return `DEAL-${listingId}-${buyerUid}`;
}

export async function createDealCloud(deal: ExchangeDeal): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required to create a cloud deal.');
  if (!deal.sellerId) throw new Error('Seller account missing on this listing.');
  const path = `deals/${deal.id}`;
  const eventId = makeEventId();
  const now = serverTimestamp();
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'deals', deal.id), {
      id: deal.id,
      listingId: deal.listingId,
      listingTitle: deal.listingTitle.slice(0, 80),
      buyerId: user.uid,
      sellerId: deal.sellerId,
      buyerAlias: deal.buyerAlias.slice(0, 40),
      sellerAlias: deal.sellerAlias.slice(0, 40),
      buyerAnonymized: false,
      sellerAnonymized: false,
      lastEventId: eventId,
      city: deal.city.slice(0, 50),
      salePriceInr: Math.round(deal.salePriceInr),
      retailPriceInr: Math.round(deal.retailPriceInr),
      shippingMethod: deal.shippingMethod,
      shippingCostInr: Math.round(deal.shippingCostInr),
      totalBuyerPaysInr: Math.round(deal.totalBuyerPaysInr),
      platformCutInr: Math.round(deal.platformCutInr),
      sellerPayoutInr: Math.round(deal.sellerPayoutInr),
      matchTier: 'Frame Reuse',
      status: 'requested',
      checklist: deal.checklist,
      publicRxSummary: deal.publicRxSummary,
      createdAt: now,
      updatedAt: now,
    });
    batch.set(doc(db, 'deals', deal.id, 'events', eventId), {
      id: eventId,
      dealId: deal.id,
      actorId: user.uid,
      actorRole: 'buyer',
      type: 'created',
      fromStatus: null,
      toStatus: 'requested',
      note: `Exchange requested via ${deal.shippingMethod === 'insured_courier' ? 'Insured Courier' : 'Local Optometrist Pickup'} (no live escrow/payment).`,
      createdAt: now,
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateDealCloud(
  deal: ExchangeDeal,
  patch: {
    status?: DealStatus;
    checklist?: OptometristChecklist;
    cancelReason?: string;
    disputeReason?: string;
    note?: string;
  },
): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required to update a cloud deal.');
  const path = `deals/${deal.id}`;
  const eventId = makeEventId();
  const actorRole: 'buyer' | 'seller' = deal.buyerId === user.uid ? 'buyer' : 'seller';
  const nextStatus = patch.status ?? deal.status;
  const eventType =
    patch.status === 'cancelled'
      ? 'cancelled'
      : patch.status === 'disputed'
        ? 'disputed'
        : patch.checklist !== undefined && patch.status === undefined
          ? 'checklist_updated'
          : 'status_changed';
  const defaultNote =
    eventType === 'cancelled'
      ? `Cancelled: ${(patch.cancelReason ?? 'Cancelled by participant').trim().slice(0, 160)}`
      : eventType === 'disputed'
        ? `Disputed (no live escrow/refund): ${(patch.disputeReason ?? 'Issue flagged').trim().slice(0, 170)}`
        : eventType === 'checklist_updated'
          ? 'Updated optometrist verification checklist.'
          : `Moved to ${DEAL_LABELS[nextStatus]}.`;

  const now = serverTimestamp();
  const cleaned: Record<string, unknown> = { lastEventId: eventId, updatedAt: now };
  if (patch.status !== undefined) cleaned.status = patch.status;
  if (patch.checklist !== undefined) cleaned.checklist = patch.checklist;
  if (patch.cancelReason) cleaned.cancelReason = patch.cancelReason.trim().slice(0, 160);
  if (patch.disputeReason) cleaned.disputeReason = patch.disputeReason.trim().slice(0, 200);

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'deals', deal.id), cleaned);
    if (actorRole === 'seller' && deal.status === 'requested' && nextStatus === 'optometrist_check') {
      const listingSnap = await getDoc(doc(db, 'listings', deal.listingId));
      if (listingSnap.exists() && listingSnap.data().condition !== 'Frame Only') {
        const rxSnap = await getDoc(doc(db, 'listings', deal.listingId, 'private', 'rx'));
        if (rxSnap.exists()) {
          const rx = rxSnap.data();
          batch.set(doc(db, 'deals', deal.id, 'private', 'rxSnapshot'), {
            dealId: deal.id,
            listingId: deal.listingId,
            sellerId: user.uid,
            rightEye: rx.rightEye,
            leftEye: rx.leftEye,
            pdMm: typeof rx.pdMm === 'number' ? rx.pdMm : null,
            addPower: typeof rx.addPower === 'number' ? rx.addPower : null,
            capturedAt: now,
          });
        }
      }
    }
    batch.set(doc(db, 'deals', deal.id, 'events', eventId), {
      id: eventId,
      dealId: deal.id,
      actorId: user.uid,
      actorRole,
      type: eventType,
      fromStatus: deal.status,
      toStatus: nextStatus,
      note: (patch.note ?? defaultNote).trim().slice(0, 220),
      createdAt: now,
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export function subscribeDealEvents(
  dealId: string,
  onData: (events: DealTimelineEvent[]) => void,
  onError: (msg: string) => void,
): Unsubscribe {
  const path = `deals/${dealId}/events`;
  return onSnapshot(
    collection(db, 'deals', dealId, 'events'),
    (snap) => {
      const events: DealTimelineEvent[] = snap.docs.map((d) => {
        const x = d.data();
        return {
          id: String(x.id ?? d.id),
          at: toIso(x.createdAt),
          actor: String(x.actorRole ?? 'participant'),
          actorId: typeof x.actorId === 'string' ? x.actorId : undefined,
          actorRole: x.actorRole === 'buyer' || x.actorRole === 'seller' ? x.actorRole : undefined,
          type: x.type,
          fromStatus: x.fromStatus ?? null,
          toStatus: x.toStatus,
          note: String(x.note ?? ''),
        };
      });
      events.sort((a, b) => a.at.localeCompare(b.at));
      onData(events);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped.message : String(wrapped));
      }
    },
  );
}

export function subscribeDealMessages(
  dealId: string,
  onData: (messages: DealMessage[]) => void,
  onError: (msg: string) => void,
): Unsubscribe {
  const path = `deals/${dealId}/messages`;
  return onSnapshot(
    collection(db, 'deals', dealId, 'messages'),
    (snap) => {
      const msgs: DealMessage[] = snap.docs.map((d) => {
        const x = d.data();
        return {
          id: String(x.id ?? d.id),
          senderId: typeof x.senderId === 'string' ? x.senderId : undefined,
          senderAlias: String(x.senderAlias ?? ''),
          text: String(x.text ?? ''),
          createdAt: toIso(x.createdAt),
        };
      });
      msgs.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      onData(msgs);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped.message : String(wrapped));
      }
    },
  );
}

export async function sendDealMessageCloud(
  dealId: string,
  message: DealMessage,
): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required to send a deal message.');
  const path = `deals/${dealId}/messages/${message.id}`;
  try {
    await setDoc(doc(db, 'deals', dealId, 'messages', message.id), {
      id: message.id,
      senderId: user.uid,
      senderAlias: message.senderAlias.slice(0, 40),
      text: message.text.slice(0, 300),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export function subscribeWishlist(
  uid: string,
  onData: (ids: string[]) => void,
  onError: (msg: string) => void,
): Unsubscribe {
  const path = `wishlists/${uid}`;
  return onSnapshot(
    doc(db, 'wishlists', uid),
    (snap) => {
      if (!snap.exists()) {
        onData([]);
        return;
      }
      const x = snap.data();
      const ids = Array.isArray(x.listingIds) ? x.listingIds.map(String).filter(Boolean).slice(0, 100) : [];
      onData(ids);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped.message : String(wrapped));
      }
    },
  );
}

export async function saveWishlistCloud(uid: string, listingIds: string[]): Promise<void> {
  const path = `wishlists/${uid}`;
  const unique = Array.from(new Set(listingIds.map((x) => x.trim()).filter((x) => x.length > 0 && x.length <= 64))).slice(0, 100);
  try {
    await setDoc(doc(db, 'wishlists', uid), {
      uid,
      listingIds: unique,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export interface DeletionSummary {
  deletedAlerts: number;
  deletedRxDocs: number;
  deletedListings: number;
  anonymizedDeals: number;
  skippedAlreadyAnonymized: number;
  deletedWishlist: boolean;
  deletedProfile: boolean;
  deletedCount: number;
  retainedAuditRecords: number;
  errors: string[];
}

export async function deleteMyCloudData(uid: string): Promise<DeletionSummary> {
  const summary: DeletionSummary = {
    deletedAlerts: 0,
    deletedRxDocs: 0,
    deletedListings: 0,
    anonymizedDeals: 0,
    skippedAlreadyAnonymized: 0,
    deletedWishlist: false,
    deletedProfile: false,
    deletedCount: 0,
    retainedAuditRecords: 0,
    errors: [],
  };

  // 1. Delete owner-private buyer alerts (contain Rx preferences).
  try {
    const alertSnap = await getDocs(query(collection(db, 'alerts'), where('ownerId', '==', uid)));
    for (const d of alertSnap.docs) {
      try {
        await deleteDoc(doc(db, 'alerts', d.id));
        summary.deletedAlerts += 1;
        summary.deletedCount += 1;
      } catch (err) {
        summary.errors.push(`alerts/${d.id}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  } catch (err) {
    summary.errors.push(`alerts query: ${err instanceof Error ? err.message : String(err)}`);
  }

  // 2. Atomically delete private Rx subdoc and public listing together (no orphaned docs).
  try {
    const listSnap = await getDocs(query(collection(db, 'listings'), where('ownerId', '==', uid)));
    for (const d of listSnap.docs) {
      try {
        const hasRxDoc = d.data().condition !== 'Frame Only';
        const batch = writeBatch(db);
        if (hasRxDoc) {
          batch.delete(doc(db, 'listings', d.id, 'private', 'rx'));
        }
        batch.delete(doc(db, 'listings', d.id));
        await batch.commit();
        if (hasRxDoc) {
          summary.deletedRxDocs += 1;
          summary.deletedCount += 1;
        }
        summary.deletedListings += 1;
        summary.deletedCount += 1;
      } catch (err) {
        summary.errors.push(`listings/${d.id}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  } catch (err) {
    summary.errors.push(`listings query: ${err instanceof Error ? err.message : String(err)}`);
  }

  // 3. Anonymize retained two-party exchange deals (audit trail + counterparty protection).
  const dealDocs = new Map<string, Record<string, unknown>>();
  for (const field of ['buyerId', 'sellerId'] as const) {
    try {
      const snap = await getDocs(query(collection(db, 'deals'), where(field, '==', uid)));
      for (const d of snap.docs) dealDocs.set(d.id, d.data());
    } catch (err) {
      summary.errors.push(`deals (${field}) query: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  for (const [dealId, data] of dealDocs.entries()) {
    summary.retainedAuditRecords += 1;
    const isBuyer = data.buyerId === uid;
    const alreadyDone = isBuyer ? Boolean(data.buyerAnonymized) : Boolean(data.sellerAnonymized);
    if (alreadyDone) {
      summary.skippedAlreadyAnonymized += 1;
      continue;
    }
    const eventId = makeEventId();
    const now = serverTimestamp();
    const role: 'buyer' | 'seller' = isBuyer ? 'buyer' : 'seller';
    const status = String(data.status ?? 'requested');
    try {
      const batch = writeBatch(db);
      batch.update(
        doc(db, 'deals', dealId),
        isBuyer
          ? { buyerAlias: 'Deleted User', buyerAnonymized: true, lastEventId: eventId, updatedAt: now }
          : { sellerAlias: 'Deleted User', sellerAnonymized: true, lastEventId: eventId, updatedAt: now },
      );
      batch.set(doc(db, 'deals', dealId, 'events', eventId), {
        id: eventId,
        dealId,
        actorId: uid,
        actorRole: role,
        type: 'anonymized',
        fromStatus: status,
        toStatus: status,
        note: 'Participant anonymized display alias during account deletion.',
        createdAt: now,
      });
      await batch.commit();
      summary.anonymizedDeals += 1;
    } catch (err) {
      summary.errors.push(`deals/${dealId} anonymize: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // 4. Delete deletable pending optometrist applications and open support tickets.
  try {
    const appSnap = await getDocs(query(collection(db, 'optometristApplications'), where('applicantId', '==', uid)));
    for (const d of appSnap.docs) {
      if (d.data().status === 'pending_review') {
        try {
          await deleteDoc(doc(db, 'optometristApplications', d.id));
          summary.deletedCount += 1;
        } catch (err) {
          summary.errors.push(`optometristApplications/${d.id}: ${err instanceof Error ? err.message : String(err)}`);
        }
      } else {
        summary.retainedAuditRecords += 1;
      }
    }
  } catch (err) {
    summary.errors.push(`optometristApplications query: ${err instanceof Error ? err.message : String(err)}`);
  }

  try {
    const ticketSnap = await getDocs(query(collection(db, 'supportTickets'), where('userId', '==', uid)));
    for (const d of ticketSnap.docs) {
      if (d.data().status === 'open') {
        try {
          await deleteDoc(doc(db, 'supportTickets', d.id));
          summary.deletedCount += 1;
        } catch (err) {
          summary.errors.push(`supportTickets/${d.id}: ${err instanceof Error ? err.message : String(err)}`);
        }
      } else {
        summary.retainedAuditRecords += 1;
      }
    }
  } catch (err) {
    summary.errors.push(`supportTickets query: ${err instanceof Error ? err.message : String(err)}`);
  }

  // 5. Delete notification settings, wishlist, reserved handle & profile atomically.
  try {
    await deleteDoc(doc(db, 'users', uid, 'settings', 'notifications'));
    summary.deletedCount += 1;
  } catch (err) {
    summary.errors.push(`users/${uid}/settings/notifications: ${err instanceof Error ? err.message : String(err)}`);
  }

  let reservedHandle: string | null = null;
  let profileReadFailed = false;
  try {
    const profileSnap = await getDoc(doc(db, 'users', uid));
    if (profileSnap.exists() && typeof profileSnap.data().handle === 'string') {
      reservedHandle = normalizeHandle(profileSnap.data().handle);
    }
  } catch (err) {
    profileReadFailed = true;
    summary.errors.push(`users/${uid} read: ${err instanceof Error ? err.message : String(err)}`);
  }

  try {
    await deleteDoc(doc(db, 'wishlists', uid));
    summary.deletedWishlist = true;
    summary.deletedCount += 1;
  } catch (err) {
    summary.errors.push(`wishlists/${uid}: ${err instanceof Error ? err.message : String(err)}`);
  }

  if (!profileReadFailed) {
    try {
      const profileBatch = writeBatch(db);
      if (reservedHandle) {
        profileBatch.delete(doc(db, 'handles', reservedHandle));
      }
      profileBatch.delete(doc(db, 'users', uid));
      await profileBatch.commit();
      if (reservedHandle) summary.deletedCount += 1;
      summary.deletedProfile = true;
      summary.deletedCount += 1;
    } catch (err) {
      summary.errors.push(`users/${uid}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return summary;
}

export interface NotificationPrefs {
  matchAlerts: boolean;
  dealRequests: boolean;
  dealStatusUpdates: boolean;
  paymentUpdates: boolean;
  shippingUpdates: boolean;
  emailOptIn: boolean;
  smsOptIn: boolean;
}

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  matchAlerts: true,
  dealRequests: true,
  dealStatusUpdates: true,
  paymentUpdates: false,
  shippingUpdates: false,
  emailOptIn: false,
  smsOptIn: false,
};

export function subscribeNotificationPrefs(
  uid: string,
  onData: (prefs: NotificationPrefs) => void,
  onError: (msg: string) => void,
): Unsubscribe {
  return onSnapshot(
    doc(db, 'users', uid, 'settings', 'notifications'),
    (snap) => {
      if (!snap.exists()) {
        onData({ ...DEFAULT_NOTIFICATION_PREFS });
        return;
      }
      const x = snap.data();
      onData({
        matchAlerts: Boolean(x.matchAlerts),
        dealRequests: Boolean(x.dealRequests),
        dealStatusUpdates: Boolean(x.dealStatusUpdates),
        paymentUpdates: Boolean(x.paymentUpdates),
        shippingUpdates: Boolean(x.shippingUpdates),
        emailOptIn: Boolean(x.emailOptIn),
        smsOptIn: Boolean(x.smsOptIn),
      });
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, `users/${uid}/settings/notifications`);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped.message : String(wrapped));
      }
    },
  );
}

export async function saveNotificationPrefsCloud(uid: string, prefs: NotificationPrefs): Promise<void> {
  const path = `users/${uid}/settings/notifications`;
  try {
    await setDoc(doc(db, 'users', uid, 'settings', 'notifications'), {
      uid,
      ...prefs,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export interface OptometristApplicationRecord {
  id: string;
  applicantId: string;
  clinicName: string;
  city: string;
  address: string;
  hours: string;
  lensometerFeeInr: number;
  contactPhone: string;
  registrationNo: string;
  status: 'pending_review' | 'approved' | 'rejected';
  createdAt: string;
}

export async function submitOptometristApplicationCloud(
  input: Omit<OptometristApplicationRecord, 'id' | 'applicantId' | 'status' | 'createdAt'>,
): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required to submit clinic onboarding.');
  const id = makeDocId('OPT');
  const path = `optometristApplications/${id}`;
  const now = serverTimestamp();
  try {
    await setDoc(doc(db, 'optometristApplications', id), {
      id,
      applicantId: user.uid,
      clinicName: input.clinicName.trim().slice(0, 100),
      city: input.city.trim().slice(0, 50),
      address: input.address.trim().slice(0, 200),
      hours: input.hours.trim().slice(0, 80),
      lensometerFeeInr: Math.max(0, Math.min(5000, Math.round(input.lensometerFeeInr))),
      contactPhone: input.contactPhone.trim().slice(0, 20),
      registrationNo: input.registrationNo.trim().slice(0, 60),
      status: 'pending_review',
      createdAt: now,
      updatedAt: now,
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export function subscribeOptometristApps(
  uid: string,
  isAdminUser: boolean,
  onData: (apps: OptometristApplicationRecord[]) => void,
  onError: (msg: string) => void,
): Unsubscribe {
  const q = isAdminUser
    ? collection(db, 'optometristApplications')
    : query(collection(db, 'optometristApplications'), where('applicantId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const items: OptometristApplicationRecord[] = snap.docs.map((d) => {
        const x = d.data();
        return {
          id: String(x.id ?? d.id),
          applicantId: String(x.applicantId ?? ''),
          clinicName: String(x.clinicName ?? ''),
          city: String(x.city ?? ''),
          address: String(x.address ?? ''),
          hours: String(x.hours ?? ''),
          lensometerFeeInr: Number(x.lensometerFeeInr ?? 0),
          contactPhone: String(x.contactPhone ?? ''),
          registrationNo: String(x.registrationNo ?? ''),
          status: (x.status as OptometristApplicationRecord['status']) || 'pending_review',
          createdAt: toIso(x.createdAt),
        };
      });
      items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'optometristApplications');
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped.message : String(wrapped));
      }
    },
  );
}

export interface SupportTicketRecord {
  id: string;
  userId: string;
  category: 'general' | 'deal_dispute' | 'privacy_dpdp' | 'optometrist_partner' | 'bug';
  subject: string;
  message: string;
  status: 'open' | 'in_review' | 'resolved';
  createdAt: string;
}

export async function submitSupportTicketCloud(
  input: Omit<SupportTicketRecord, 'id' | 'userId' | 'status' | 'createdAt'>,
): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required to submit a support ticket.');
  const id = makeDocId('SUP');
  const path = `supportTickets/${id}`;
  const now = serverTimestamp();
  try {
    await setDoc(doc(db, 'supportTickets', id), {
      id,
      userId: user.uid,
      category: input.category,
      subject: input.subject.trim().slice(0, 100),
      message: input.message.trim().slice(0, 1000),
      status: 'open',
      createdAt: now,
      updatedAt: now,
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export function subscribeSupportTickets(
  uid: string,
  isAdminUser: boolean,
  onData: (tickets: SupportTicketRecord[]) => void,
  onError: (msg: string) => void,
): Unsubscribe {
  const q = isAdminUser
    ? collection(db, 'supportTickets')
    : query(collection(db, 'supportTickets'), where('userId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const items: SupportTicketRecord[] = snap.docs.map((d) => {
        const x = d.data();
        return {
          id: String(x.id ?? d.id),
          userId: String(x.userId ?? ''),
          category: (x.category as SupportTicketRecord['category']) || 'general',
          subject: String(x.subject ?? ''),
          message: String(x.message ?? ''),
          status: (x.status as SupportTicketRecord['status']) || 'open',
          createdAt: toIso(x.createdAt),
        };
      });
      items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'supportTickets');
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped.message : String(wrapped));
      }
    },
  );
}

export interface AdminAuditLogRecord {
  id: string;
  adminId: string;
  action: string;
  targetPath: string;
  note: string;
  createdAt: string;
}

export async function writeAdminAuditLogCloud(
  action: string,
  targetPath: string,
  note: string,
): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Admin sign in required.');
  const id = makeDocId('AUD');
  const path = `adminAuditLogs/${id}`;
  try {
    await setDoc(doc(db, 'adminAuditLogs', id), {
      id,
      adminId: user.uid,
      action: action.trim().slice(0, 60),
      targetPath: targetPath.trim().slice(0, 200),
      note: note.trim().slice(0, 300),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function reviewOptometristApplicationAdmin(
  app: OptometristApplicationRecord,
  status: 'approved' | 'rejected',
): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Admin sign in required.');
  const auditId = makeDocId('AUD');
  const now = serverTimestamp();
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'optometristApplications', app.id), {
      status,
      updatedAt: now,
    });
    batch.set(doc(db, 'adminAuditLogs', auditId), {
      id: auditId,
      adminId: user.uid,
      action: `optometrist_${status}`,
      targetPath: `optometristApplications/${app.id}`,
      note: `${status} ${app.clinicName} (${app.city})`.slice(0, 300),
      createdAt: now,
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `optometristApplications/${app.id}`);
  }
}

export async function updateSupportTicketStatusAdmin(
  ticket: SupportTicketRecord,
  status: SupportTicketRecord['status'],
): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Admin sign in required.');
  const auditId = makeDocId('AUD');
  const now = serverTimestamp();
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'supportTickets', ticket.id), {
      status,
      updatedAt: now,
    });
    batch.set(doc(db, 'adminAuditLogs', auditId), {
      id: auditId,
      adminId: user.uid,
      action: `ticket_${status}`,
      targetPath: `supportTickets/${ticket.id}`,
      note: `Marked ${ticket.subject} as ${status}`.slice(0, 300),
      createdAt: now,
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `supportTickets/${ticket.id}`);
  }
}

export function subscribeAdminAuditLogs(
  onData: (logs: AdminAuditLogRecord[]) => void,
  onError: (msg: string) => void,
): Unsubscribe {
  return onSnapshot(
    collection(db, 'adminAuditLogs'),
    (snap) => {
      const items: AdminAuditLogRecord[] = snap.docs.map((d) => {
        const x = d.data();
        return {
          id: String(x.id ?? d.id),
          adminId: String(x.adminId ?? ''),
          action: String(x.action ?? ''),
          targetPath: String(x.targetPath ?? ''),
          note: String(x.note ?? ''),
          createdAt: toIso(x.createdAt),
        };
      });
      items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'adminAuditLogs');
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped.message : String(wrapped));
      }
    },
  );
}

