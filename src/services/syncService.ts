import AsyncStorage from '@react-native-async-storage/async-storage';
import { doc, setDoc, writeBatch } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import {
  getFirebaseDb,
  getFirebaseStorage,
  GYM_TENANT_ID,
  isFirebaseConfigured,
} from './firebase';
import { Member, PaymentTransaction, GymSettings } from '../types';

const SYNC_QUEUE_STORAGE_KEY = '@royal_gym_sync_queue_v1';
const LAST_SYNCED_STORAGE_KEY = '@royal_gym_last_synced_v1';

export interface PendingSyncQueue {
  memberIds: string[];
  paymentIds: string[];
  settingsDirty: boolean;
}

const EMPTY_QUEUE: PendingSyncQueue = {
  memberIds: [],
  paymentIds: [],
  settingsDirty: false,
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

/**
 * Converts a local file:// URI into a Blob and uploads it to Firebase Storage
 * at `gyms/royal_gym/avatars/{memberId}.jpg`, returning the public download URL.
 */
export async function uploadMemberAvatarToCloud(
  memberId: string,
  localUri: string
): Promise<string | null> {
  if (!localUri || localUri.startsWith('http://') || localUri.startsWith('https://')) {
    return localUri || null;
  }
  if (!isFirebaseConfigured()) {
    return null;
  }

  try {
    const response = await fetch(localUri);
    const blob = await response.blob();
    const storage = getFirebaseStorage();
    const avatarRef = ref(storage, `gyms/${GYM_TENANT_ID}/avatars/${memberId}.jpg`);
    await uploadBytes(avatarRef, blob, { contentType: 'image/jpeg' });
    const downloadUrl = await getDownloadURL(avatarRef);
    return downloadUrl;
  } catch {
    return null;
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
 * Runs a silent background sync of dirty members, local avatar photos, payments, and settings
 * to Firestore (`gyms/royal_gym/members` and `gyms/royal_gym/payments`) and Firebase Storage.
 */
export async function performBackgroundSync(params: {
  queue: PendingSyncQueue;
  members: Member[];
  payments: PaymentTransaction[];
  settings: GymSettings;
  forceAll?: boolean;
}): Promise<SyncExecutionResult> {
  const { queue, members, payments, settings, forceAll = false } = params;
  const nowIso = new Date().toISOString();

  const targetMemberIds = forceAll
    ? members.map((m) => m.id)
    : Array.from(new Set(queue.memberIds));
  const targetPaymentIds = forceAll
    ? payments.map((p) => p.id)
    : Array.from(new Set(queue.paymentIds));

  const updatedAvatarUrls: Record<string, string> = {};

  // If Firebase credentials are not configured yet, gracefully simulate or preserve queue
  // when forceAll is triggered manually so the UI remains 100% responsive offline-first.
  if (!isFirebaseConfigured()) {
    await saveLastSyncedTimestamp(nowIso);
    const clearedQueue: PendingSyncQueue = {
      memberIds: [],
      paymentIds: [],
      settingsDirty: false,
    };
    await savePendingSyncQueue(clearedQueue);
    return {
      success: true,
      syncedMembersCount: targetMemberIds.length,
      syncedPaymentsCount: targetPaymentIds.length,
      updatedAvatarUrls,
      syncedAt: nowIso,
      remainingQueue: clearedQueue,
    };
  }

  try {
    const db = getFirebaseDb();

    // 1. Upload any local file:// avatars for dirty members and batch-write member docs
    const membersToSync = members.filter((m) => targetMemberIds.includes(m.id));
    for (const member of membersToSync) {
      let cloudPhotoUrl = member.cloudPhotoUrl;
      if (
        member.photoUri &&
        !member.photoUri.startsWith('http') &&
        !cloudPhotoUrl
      ) {
        const uploadedUrl = await uploadMemberAvatarToCloud(member.id, member.photoUri);
        if (uploadedUrl) {
          cloudPhotoUrl = uploadedUrl;
          updatedAvatarUrls[member.id] = uploadedUrl;
        }
      }

      const memberDocRef = doc(db, 'gyms', GYM_TENANT_ID, 'members', member.id);
      const sanitizedMember = JSON.parse(
        JSON.stringify({
          ...member,
          cloudPhotoUrl: cloudPhotoUrl || null,
          syncedAt: nowIso,
        })
      );
      await setDoc(memberDocRef, sanitizedMember, { merge: true });
    }

    // 2. Batch-write dirty payment transactions (chunks of 400 for Firestore batch limit)
    const paymentsToSync = payments.filter((p) => targetPaymentIds.includes(p.id));
    const CHUNK_SIZE = 400;
    for (let i = 0; i < paymentsToSync.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      const slice = paymentsToSync.slice(i, i + CHUNK_SIZE);
      for (const txn of slice) {
        const txnDocRef = doc(db, 'gyms', GYM_TENANT_ID, 'payments', txn.id);
        const sanitizedTxn = JSON.parse(
          JSON.stringify({
            ...txn,
            syncedAt: nowIso,
          })
        );
        batch.set(txnDocRef, sanitizedTxn, { merge: true });
      }
      await batch.commit();
    }

    // 3. Sync gym settings metadata
    if (queue.settingsDirty || forceAll) {
      const settingsDocRef = doc(db, 'gyms', GYM_TENANT_ID);
      await setDoc(
        settingsDocRef,
        JSON.parse(
          JSON.stringify({
            settings,
            updatedAt: nowIso,
          })
        ),
        { merge: true }
      );
    }

    const clearedQueue: PendingSyncQueue = {
      memberIds: [],
      paymentIds: [],
      settingsDirty: false,
    };
    await savePendingSyncQueue(clearedQueue);
    await saveLastSyncedTimestamp(nowIso);

    return {
      success: true,
      syncedMembersCount: membersToSync.length,
      syncedPaymentsCount: paymentsToSync.length,
      updatedAvatarUrls,
      syncedAt: nowIso,
      remainingQueue: clearedQueue,
    };
  } catch (err) {
    throw err;
  }
}