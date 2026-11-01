import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  doc,
  setDoc,
  getDoc,
  getDocs,
  collection,
  writeBatch,
  deleteDoc,
} from 'firebase/firestore';
import {
  getFirebaseDb,
  getFirebaseAuth,
  GYM_TENANT_ID,
  isFirebaseConfigured,
} from './firebase';
import { Member, PaymentTransaction, GymSettings, GoogleAuthUser } from '../types';
import { readAvatarAsBase64DataUri } from '../utils/avatarStorage';

const SYNC_QUEUE_STORAGE_KEY = '@royal_gym_sync_queue_v1';
const LAST_SYNCED_STORAGE_KEY = '@royal_gym_last_synced_v1';

export interface PendingSyncQueue {
  memberIds: string[];
  paymentIds: string[];
  settingsDirty: boolean;
  deletedMemberIds?: string[];
  deletedPaymentIds?: string[];
}

const EMPTY_QUEUE: PendingSyncQueue = {
  memberIds: [],
  paymentIds: [],
  settingsDirty: false,
  deletedMemberIds: [],
  deletedPaymentIds: [],
};

export async function loadPendingSyncQueue(): Promise<PendingSyncQueue> {
  try {
    const raw = await AsyncStorage.getItem(SYNC_QUEUE_STORAGE_KEY);
    if (!raw) return EMPTY_QUEUE;
    const parsed = JSON.parse(raw);
    return {
      memberIds: Array.isArray(parsed.memberIds) ? parsed.memberIds : [],
      paymentIds: Array.isArray(parsed.paymentIds) ? parsed.paymentIds : [],
      settingsDirty: Boolean(parsed.settingsDirty),
      deletedMemberIds: Array.isArray(parsed.deletedMemberIds) ? parsed.deletedMemberIds : [],
      deletedPaymentIds: Array.isArray(parsed.deletedPaymentIds) ? parsed.deletedPaymentIds : [],
    };
  } catch {
    return EMPTY_QUEUE;
  }
}

export async function savePendingSyncQueue(queue: PendingSyncQueue): Promise<void> {
  try {
    await AsyncStorage.setItem(SYNC_QUEUE_STORAGE_KEY, JSON.stringify(queue));
  } catch {
    // Non-blocking
  }
}

export function getPendingSyncCount(queue: PendingSyncQueue): number {
  return (
    new Set(queue.memberIds).size +
    new Set(queue.paymentIds).size +
    new Set(queue.deletedMemberIds || []).size +
    new Set(queue.deletedPaymentIds || []).size +
    (queue.settingsDirty ? 1 : 0)
  );
}

export async function loadLastSyncedTimestamp(): Promise<string | undefined> {
  try {
    const val = await AsyncStorage.getItem(LAST_SYNCED_STORAGE_KEY);
    return val || undefined;
  } catch {
    return undefined;
  }
}

export async function saveLastSyncedTimestamp(iso: string): Promise<void> {
  try {
    await AsyncStorage.setItem(LAST_SYNCED_STORAGE_KEY, iso);
  } catch {
    // Non-blocking
  }
}

export interface SyncExecutionResult {
  success: boolean;
  syncedMembersCount: number;
  syncedPaymentsCount: number;
  updatedAvatarUrls: Record<string, string>;
  syncedAt: string;
  remainingQueue: PendingSyncQueue;
}

/**
 * 100% FREE SPARK-PLAN SYNC ENGINE (Zero Firebase Storage / Zero Credit Card Required):
 * - Guards execution: only syncs to Firestore when `isAuthenticated === true`.
 *   If false (Offline Mode), skips silently and preserves the local pending queue.
 * - Preserves already-synced batch progress if a mid-sync network drop occurs.
 * - Converts local compressed 400x400 JPEG avatars (~30 KB) into inline Base64 Data URIs
 *   (`data:image/jpeg;base64,...`) and stores them directly inside the member's Firestore
 *   document (`gyms/royal_gym/members/{memberId}`), alongside payment transactions.
 */
export async function performBackgroundSync(params: {
  queue: PendingSyncQueue;
  members: Member[];
  payments: PaymentTransaction[];
  settings: GymSettings;
  isAuthenticated?: boolean;
  googleUser?: GoogleAuthUser | null;
  forceAll?: boolean;
}): Promise<SyncExecutionResult> {
  const {
    queue,
    members,
    payments,
    settings,
    isAuthenticated = false,
    googleUser = null,
    forceAll = false,
  } = params;

  // Guard: Only execute Firestore sync if user is authenticated with Google
  if (!isAuthenticated) {
    return {
      success: false,
      syncedMembersCount: 0,
      syncedPaymentsCount: 0,
      updatedAvatarUrls: {},
      syncedAt: '',
      remainingQueue: queue,
    };
  }

  // Guard: If Firebase is not configured with valid production credentials,
  // do NOT clear the queue or fake a successful sync. Preserve all pending records!
  if (!isFirebaseConfigured()) {
    return {
      success: false,
      syncedMembersCount: 0,
      syncedPaymentsCount: 0,
      updatedAvatarUrls: {},
      syncedAt: '',
      remainingQueue: queue,
    };
  }

  const nowIso = new Date().toISOString();

  const targetMemberIds = forceAll
    ? members.map((m) => m.id)
    : Array.from(new Set(queue.memberIds));
  const targetPaymentIds = forceAll
    ? payments.map((p) => p.id)
    : Array.from(new Set(queue.paymentIds));

  const updatedAvatarUrls: Record<string, string> = {};
  const completedMemberIds = new Set<string>();
  const completedPaymentIds = new Set<string>();
  const completedDeletedMemberIds = new Set<string>();
  const completedDeletedPaymentIds = new Set<string>();

  const db = getFirebaseDb();
  let ownerUid: string | null = null;
  try {
    ownerUid = getFirebaseAuth().currentUser?.uid || null;
  } catch {
    ownerUid = null;
  }

  try {
    // 1. Sync gym tenant root first (establishes ownerId / syncedByEmail for tenant rules)
    if (queue.settingsDirty || forceAll) {
      const settingsDocRef = doc(db, 'gyms', GYM_TENANT_ID);
      await setDoc(
        settingsDocRef,
        JSON.parse(
          JSON.stringify({
            settings,
            connectedGoogleUser: googleUser || null,
            ownerId: ownerUid,
            syncedByEmail: googleUser?.email || null,
            updatedAt: nowIso,
          })
        ),
        { merge: true }
      );
    }

    // 2. Encode local 30KB avatar files to Base64 Data URIs and write member docs to Firestore
    const membersToSync = members.filter((m) => targetMemberIds.includes(m.id));
    const CHUNK_SIZE = 200;

    for (let i = 0; i < membersToSync.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      const slice = membersToSync.slice(i, i + CHUNK_SIZE);

      for (const member of slice) {
        let inlineBase64Avatar = member.cloudPhotoUrl;
        if (member.photoUri && !inlineBase64Avatar) {
          const encoded = await readAvatarAsBase64DataUri(member.photoUri);
          if (encoded) {
            inlineBase64Avatar = encoded;
            updatedAvatarUrls[member.id] = encoded;
          }
        } else if (!member.photoUri) {
          // User explicitly removed member photo
          inlineBase64Avatar = undefined;
        }

        const memberDocRef = doc(db, 'gyms', GYM_TENANT_ID, 'members', member.id);
        const sanitizedMember = JSON.parse(
          JSON.stringify({
            ...member,
            cloudPhotoUrl: inlineBase64Avatar || null,
            syncedByEmail: googleUser?.email || null,
            syncedAt: nowIso,
          })
        );
        batch.set(memberDocRef, sanitizedMember, { merge: true });
      }

      await batch.commit();
      for (const m of slice) {
        completedMemberIds.add(m.id);
      }
    }

    // 3. Batch-write dirty payment transactions to Firestore
    const paymentsToSync = payments.filter((p) => targetPaymentIds.includes(p.id));
    for (let i = 0; i < paymentsToSync.length; i += 400) {
      const batch = writeBatch(db);
      const slice = paymentsToSync.slice(i, i + 400);
      for (const txn of slice) {
        const txnDocRef = doc(db, 'gyms', GYM_TENANT_ID, 'payments', txn.id);
        const sanitizedTxn = JSON.parse(
          JSON.stringify({
            ...txn,
            syncedByEmail: googleUser?.email || null,
            syncedAt: nowIso,
          })
        );
        batch.set(txnDocRef, sanitizedTxn, { merge: true });
      }
      await batch.commit();
      for (const txn of slice) {
        completedPaymentIds.add(txn.id);
      }
    }

    // 4. Delete purged members & payments from Firestore
    const targetDeletedMemberIds = forceAll ? [] : (queue.deletedMemberIds || []);
    for (const memberId of targetDeletedMemberIds) {
      const memberDocRef = doc(db, 'gyms', GYM_TENANT_ID, 'members', memberId);
      await deleteDoc(memberDocRef).catch(() => {});
      completedDeletedMemberIds.add(memberId);
    }

    const targetDeletedPaymentIds = forceAll ? [] : (queue.deletedPaymentIds || []);
    for (const paymentId of targetDeletedPaymentIds) {
      const txnDocRef = doc(db, 'gyms', GYM_TENANT_ID, 'payments', paymentId);
      await deleteDoc(txnDocRef).catch(() => {});
      completedDeletedPaymentIds.add(paymentId);
    }

    const clearedQueue: PendingSyncQueue = {
      memberIds: [],
      paymentIds: [],
      settingsDirty: false,
      deletedMemberIds: [],
      deletedPaymentIds: [],
    };
    await saveLastSyncedTimestamp(nowIso);

    return {
      success: true,
      syncedMembersCount: completedMemberIds.size,
      syncedPaymentsCount: completedPaymentIds.size,
      updatedAvatarUrls,
      syncedAt: nowIso,
      remainingQueue: clearedQueue,
    };
  } catch (error) {
    console.error('Cloud Firestore sync failed, preserving unsynced items in queue:', error);
    // Retain only the items that did not complete before the network error
    const partialRemainingQueue: PendingSyncQueue = {
      memberIds: queue.memberIds.filter((id) => !completedMemberIds.has(id)),
      paymentIds: queue.paymentIds.filter((id) => !completedPaymentIds.has(id)),
      settingsDirty: queue.settingsDirty,
      deletedMemberIds: (queue.deletedMemberIds || []).filter(
        (id) => !completedDeletedMemberIds.has(id)
      ),
      deletedPaymentIds: (queue.deletedPaymentIds || []).filter(
        (id) => !completedDeletedPaymentIds.has(id)
      ),
    };
    return {
      success: false,
      syncedMembersCount: completedMemberIds.size,
      syncedPaymentsCount: completedPaymentIds.size,
      updatedAvatarUrls,
      syncedAt: '',
      remainingQueue: partialRemainingQueue,
    };
  }
}

/**
 * Pulls all members (including their inline Base64 `cloudPhotoUrl` avatars),
 * payments, and gym settings from Cloud Firestore for 1-tap cloud recovery on a new phone.
 */
export async function pullCloudBackupFromFirestore(): Promise<{
  members: Member[];
  payments: PaymentTransaction[];
  settings?: Partial<GymSettings>;
} | null> {
  if (!isFirebaseConfigured()) {
    return null;
  }

  const db = getFirebaseDb();
  const [membersSnap, paymentsSnap, gymSnap] = await Promise.all([
    getDocs(collection(db, 'gyms', GYM_TENANT_ID, 'members')),
    getDocs(collection(db, 'gyms', GYM_TENANT_ID, 'payments')),
    getDoc(doc(db, 'gyms', GYM_TENANT_ID)),
  ]);

  const cloudMembers: Member[] = [];
  membersSnap.forEach((docSnap) => {
    const data = docSnap.data() as Member;
    if (data && data.id) {
      cloudMembers.push({
        ...data,
        // Automatically restore inline Base64 avatar into photoUri if local file does not exist
        photoUri: data.photoUri || data.cloudPhotoUrl || undefined,
      });
    }
  });

  const cloudPayments: PaymentTransaction[] = [];
  paymentsSnap.forEach((docSnap) => {
    const data = docSnap.data() as PaymentTransaction;
    if (data && data.id) {
      cloudPayments.push(data);
    }
  });

  const gymData = gymSnap.exists()
    ? (gymSnap.data() as { settings?: Partial<GymSettings> })
    : undefined;

  return {
    members: cloudMembers,
    payments: cloudPayments,
    settings: gymData?.settings,
  };
}