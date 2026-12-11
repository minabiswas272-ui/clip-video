import { type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  type Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  isSafeScheduleDownloadUrl,
  isSafeScheduleSourceUrl,
  SCHEDULE_BLUEPRINT_CONSTRAINTS,
  sortScheduledQueue,
  type OffPeakPresetId,
  type ScheduledDownloadItem,
  type ScheduledJobPriority,
  type ScheduledJobStatus,
} from './downloadScheduler';
import { db, handleFirestoreError, OperationType } from './firebase';
import { syncUserProfile } from './savedVideos';

function buildFirestoreSchedulePayload(item: ScheduledDownloadItem, uid: string) {
  if (!SCHEDULE_BLUEPRINT_CONSTRAINTS.ID_PATTERN.test(item.id)) {
    throw new Error('Invalid scheduled job ID.');
  }
  if (!isSafeScheduleSourceUrl(item.sourceUrl) || !isSafeScheduleDownloadUrl(item.downloadUrl)) {
    throw new Error('Unsafe URL in scheduled download payload.');
  }

  return {
    id: item.id,
    ownerId: uid,
    title: item.title.trim().slice(0, SCHEDULE_BLUEPRINT_CONSTRAINTS.TITLE_MAX) || 'Scheduled Download',
    sourceUrl: item.sourceUrl.trim().slice(0, SCHEDULE_BLUEPRINT_CONSTRAINTS.SOURCE_URL_MAX),
    downloadUrl: item.downloadUrl.trim().slice(0, SCHEDULE_BLUEPRINT_CONSTRAINTS.DOWNLOAD_URL_MAX),
    formatLabel:
      item.formatLabel.trim().slice(0, SCHEDULE_BLUEPRINT_CONSTRAINTS.FORMAT_LABEL_MAX) || 'Original',
    platformName:
      item.platformName.trim().slice(0, SCHEDULE_BLUEPRINT_CONSTRAINTS.PLATFORM_NAME_MAX) || 'Web Link',
    estimatedSizeBytes: Math.max(
      0,
      Math.min(
        Math.round(item.estimatedSizeBytes || 0),
        SCHEDULE_BLUEPRINT_CONSTRAINTS.MAX_SIZE_BYTES
      )
    ),
    estimatedSizeLabel:
      item.estimatedSizeLabel.trim().slice(0, SCHEDULE_BLUEPRINT_CONSTRAINTS.SIZE_LABEL_MAX) || 'Size auto',
    scheduledForMs: Math.max(
      1_700_000_000_000,
      Math.min(Math.round(item.scheduledForMs), 4_102_444_800_000)
    ),
    offPeakPreset: item.offPeakPreset,
    status: item.status,
    priority: item.priority,
  };
}

export async function saveScheduledDownloadToCloud(
  user: User,
  item: ScheduledDownloadItem
): Promise<void> {
  await syncUserProfile(user);

  const payload = buildFirestoreSchedulePayload(item, user.uid);
  const path = `users/${user.uid}/scheduledDownloads/${payload.id}`;
  const docRef = doc(db, 'users', user.uid, 'scheduledDownloads', payload.id);

  let alreadyExists = false;
  let existingStatus: string | null = null;
  try {
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      alreadyExists = true;
      existingStatus = String(snap.data().status ?? '');
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (!alreadyExists) {
    try {
      await setDoc(docRef, {
        ...payload,
        status: 'scheduled',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
    return;
  }

  // Respect terminal state lock in Firestore rules
  if (existingStatus === 'completed' || existingStatus === 'canceled') {
    return;
  }

  try {
    await updateDoc(docRef, {
      scheduledForMs: payload.scheduledForMs,
      offPeakPreset: payload.offPeakPreset,
      priority: payload.priority,
      status: payload.status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateScheduledDownloadStatusInCloud(
  uid: string,
  jobId: string,
  status: ScheduledJobStatus
): Promise<void> {
  if (!SCHEDULE_BLUEPRINT_CONSTRAINTS.ID_PATTERN.test(jobId)) {
    throw new Error('Invalid scheduled job ID.');
  }
  const path = `users/${uid}/scheduledDownloads/${jobId}`;
  const docRef = doc(db, 'users', uid, 'scheduledDownloads', jobId);
  try {
    const snap = await getDoc(docRef);
    if (!snap.exists()) return;
    const currentStatus = String(snap.data().status ?? '');
    if (currentStatus === 'completed' || currentStatus === 'canceled') return;

    await updateDoc(docRef, {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteScheduledDownloadFromCloud(
  uid: string,
  jobId: string
): Promise<void> {
  if (!SCHEDULE_BLUEPRINT_CONSTRAINTS.ID_PATTERN.test(jobId)) {
    throw new Error('Invalid scheduled job ID.');
  }
  const path = `users/${uid}/scheduledDownloads/${jobId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'scheduledDownloads', jobId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeToScheduledDownloads(
  uid: string,
  onData: (items: ScheduledDownloadItem[]) => void,
  onError: (message: string) => void
): () => void {
  const path = `users/${uid}/scheduledDownloads`;
  const q = query(
    collection(db, 'users', uid, 'scheduledDownloads'),
    where('ownerId', '==', uid),
    limit(SCHEDULE_BLUEPRINT_CONSTRAINTS.MAX_QUEUE_ITEMS)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: ScheduledDownloadItem[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data();
        const createdTs = data.createdAt as Timestamp | undefined;
        const updatedTs = data.updatedAt as Timestamp | undefined;
        const createdAtMs =
          createdTs && typeof createdTs.toMillis === 'function'
            ? createdTs.toMillis()
            : Date.now();
        const updatedAtMs =
          updatedTs && typeof updatedTs.toMillis === 'function'
            ? updatedTs.toMillis()
            : createdAtMs;

        return {
          id: String(data.id ?? docSnap.id),
          ownerId: String(data.ownerId ?? uid),
          title: String(data.title ?? 'Scheduled Download'),
          sourceUrl: String(data.sourceUrl ?? ''),
          downloadUrl: String(data.downloadUrl ?? ''),
          formatLabel: String(data.formatLabel ?? 'Original'),
          platformName: String(data.platformName ?? 'Web Link'),
          estimatedSizeBytes:
            typeof data.estimatedSizeBytes === 'number' ? data.estimatedSizeBytes : 0,
          estimatedSizeLabel: String(data.estimatedSizeLabel ?? 'Size auto'),
          scheduledForMs:
            typeof data.scheduledForMs === 'number'
              ? data.scheduledForMs
              : Date.now() + 3600_000,
          offPeakPreset: (data.offPeakPreset as OffPeakPresetId) ?? 'overnight',
          status: (data.status as ScheduledJobStatus) ?? 'scheduled',
          priority: (data.priority as ScheduledJobPriority) ?? 'normal',
          createdAtMs,
          updatedAtMs,
        };
      });

      onData(sortScheduledQueue(items));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrappedError) {
        onError(
          wrappedError instanceof Error
            ? wrappedError.message
            : 'Unable to load scheduled downloads.'
        );
      }
    }
  );
}
