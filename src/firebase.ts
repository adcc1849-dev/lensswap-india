import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  User,
  getAuth,
  onAuthStateChanged,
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
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { BuyerAlert, GlassesListing } from './core/data';
import { DealMessage, DealStatus, ExchangeDeal, OptometristChecklist } from './core/state';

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

export async function ensureUserProfile(user: User, preferredHandle?: string): Promise<string> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    const now = serverTimestamp();
    if (snap.exists()) {
      const data = snap.data();
      const handle = normalizeHandle(
        preferredHandle || (typeof data.handle === 'string' ? data.handle : user.displayName || 'member'),
      );
      if (preferredHandle && handle !== data.handle) {
        const cleanDisplay = (user.displayName || '').trim().slice(0, 80) || handle;
        await updateDoc(ref, {
          displayName: cleanDisplay,
          handle,
          updatedAt: now,
        });
      }
      return handle;
    }
    const baseName = (user.displayName || '').trim().slice(0, 80) || 'LensSwap Member';
    const handle = normalizeHandle(preferredHandle || baseName);
    await setDoc(ref, {
      uid: user.uid,
      displayName: baseName,
      handle,
      createdAt: now,
      updatedAt: now,
    });
    return handle;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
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
          createdAt: toIso(x.createdAt),
          title: String(x.title ?? ''),
          ...(typeof x.brand === 'string' && x.brand.trim() ? { brand: x.brand } : {}),
          sellerAlias: String(x.sellerAlias ?? ''),
          city: String(x.city ?? ''),
          rightEye: x.rightEye,
          leftEye: x.leftEye,
          pdMm: typeof x.pdMm === 'number' ? x.pdMm : null,
          addPower: typeof x.addPower === 'number' ? x.addPower : null,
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
  const ref = doc(db, 'listings', listing.id);
  const photo =
    listing.photoDataUrl && listing.photoDataUrl.length <= 600_000 ? listing.photoDataUrl : null;
  const now = serverTimestamp();
  const retailInt = Math.round(listing.retailPriceInr);
  const askingInt = Math.round(listing.askingPriceInr);
  const brandClean = (listing.brand ?? '').trim().slice(0, 40);
  const payload = {
    id: listing.id,
    ownerId: listing.ownerId ?? user.uid,
    title: listing.title.slice(0, 80),
    ...(brandClean ? { brand: brandClean } : {}),
    sellerAlias: listing.sellerAlias.slice(0, 40),
    city: listing.city.slice(0, 50),
    rightEye: listing.rightEye,
    leftEye: listing.leftEye,
    pdMm: listing.pdMm,
    addPower: listing.addPower,
    condition: listing.condition,
    frameSize: listing.frameSize,
    frameStyle: listing.frameStyle,
    retailPriceInr: retailInt,
    askingPriceInr: askingInt,
    photoDataUrl: photo,
    notes: listing.notes.slice(0, 240),
    sold: listing.sold,
    updatedAt: now,
  };
  try {
    if (isNew) {
      await setDoc(ref, { ...payload, sold: false, createdAt: now });
    } else {
      await updateDoc(ref, {
        title: payload.title,
        brand: brandClean ? brandClean : deleteField(),
        sellerAlias: payload.sellerAlias,
        city: payload.city,
        rightEye: payload.rightEye,
        leftEye: payload.leftEye,
        pdMm: payload.pdMm,
        addPower: payload.addPower,
        condition: payload.condition,
        frameSize: payload.frameSize,
        frameStyle: payload.frameStyle,
        retailPriceInr: payload.retailPriceInr,
        askingPriceInr: payload.askingPriceInr,
        photoDataUrl: payload.photoDataUrl,
        notes: payload.notes,
        sold: payload.sold,
        updatedAt: now,
      });
    }
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteListingCloud(listingId: string): Promise<void> {
  const path = `listings/${listingId}`;
  try {
    await deleteDoc(doc(db, 'listings', listingId));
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
          ownerId: String(x.ownerId ?? uid),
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
      rightEye: alert.rightEye,
      leftEye: alert.leftEye,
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
  const now = serverTimestamp();
  try {
    await setDoc(doc(db, 'deals', deal.id), {
      id: deal.id,
      listingId: deal.listingId,
      listingTitle: deal.listingTitle.slice(0, 80),
      buyerId: user.uid,
      sellerId: deal.sellerId,
      buyerAlias: deal.buyerAlias.slice(0, 40),
      sellerAlias: deal.sellerAlias.slice(0, 40),
      city: deal.city.slice(0, 50),
      salePriceInr: Math.round(deal.salePriceInr),
      retailPriceInr: Math.round(deal.retailPriceInr),
      shippingMethod: deal.shippingMethod,
      shippingCostInr: Math.round(deal.shippingCostInr),
      totalBuyerPaysInr: Math.round(deal.totalBuyerPaysInr),
      platformCutInr: Math.round(deal.platformCutInr),
      sellerPayoutInr: Math.round(deal.sellerPayoutInr),
      matchTier: deal.matchTier,
      status: 'requested',
      checklist: deal.checklist,
      createdAt: now,
      updatedAt: now,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateDealCloud(
  dealId: string,
  patch: {
    status?: DealStatus;
    checklist?: OptometristChecklist;
    cancelReason?: string;
    disputeReason?: string;
  },
): Promise<void> {
  const path = `deals/${dealId}`;
  const cleaned: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.status !== undefined) cleaned.status = patch.status;
  if (patch.checklist !== undefined) cleaned.checklist = patch.checklist;
  if (patch.cancelReason) cleaned.cancelReason = patch.cancelReason.trim().slice(0, 160);
  if (patch.disputeReason) cleaned.disputeReason = patch.disputeReason.trim().slice(0, 200);
  try {
    await updateDoc(doc(db, 'deals', dealId), cleaned);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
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

export async function deleteMyCloudData(uid: string): Promise<{ deletedCount: number }> {
  let deletedCount = 0;
  try {
    const alertSnap = await getDocs(query(collection(db, 'alerts'), where('ownerId', '==', uid)));
    for (const d of alertSnap.docs) {
      await deleteDoc(doc(db, 'alerts', d.id));
      deletedCount += 1;
    }
    const listSnap = await getDocs(query(collection(db, 'listings'), where('ownerId', '==', uid)));
    for (const d of listSnap.docs) {
      await deleteDoc(doc(db, 'listings', d.id));
      deletedCount += 1;
    }
    await deleteDoc(doc(db, 'wishlists', uid));
    deletedCount += 1;
    await deleteDoc(doc(db, 'users', uid));
    deletedCount += 1;
    return { deletedCount };
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}`);
  }
}
