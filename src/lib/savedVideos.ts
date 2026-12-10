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
import { type VideoPreviewData } from './downloader';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  BLUEPRINT_CONSTRAINTS,
  buildSavedVideoPayload,
  type SavedVideoWritePayload,
} from './savedVideoValidation';
import { YOUTUBE_VIDEO_ID_REGEX } from './youtube';

export { BLUEPRINT_CONSTRAINTS, buildSavedVideoPayload, type SavedVideoWritePayload };

export interface SavedVideoRecord {
  videoId: string;
  ownerId: string;
  canonicalUrl: string;
  title: string;
  channelName: string;
  thumbnailUrl: string;
  createdAtMs: number;
}

export async function syncUserProfile(user: User): Promise<void> {
  const uid = user.uid;
  const path = `users/${uid}`;
  const userRef = doc(db, 'users', uid);

  const email = (user.email ?? `${uid}@firebase.local`).trim().slice(0, BLUEPRINT_CONSTRAINTS.EMAIL_MAX);
  const displayName =
    (user.displayName ?? user.email?.split('@')[0] ?? 'ClipVault User')
      .trim()
      .slice(0, BLUEPRINT_CONSTRAINTS.DISPLAY_NAME_MAX) || 'ClipVault User';

  let existsSnap = false;
  try {
    const snap = await getDoc(userRef);
    existsSnap = snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (!existsSnap) {
    try {
      await setDoc(userRef, {
        uid,
        email,
        displayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  } else {
    try {
      await updateDoc(userRef, {
        email,
        displayName,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }
}

export async function saveVideoBookmark(user: User, video: VideoPreviewData): Promise<void> {
  await syncUserProfile(user);

  const payload = buildSavedVideoPayload(video, user.uid);
  const path = `users/${user.uid}/savedVideos/${payload.videoId}`;
  const docRef = doc(db, 'users', user.uid, 'savedVideos', payload.videoId);

  let alreadyExists = false;
  try {
    const existing = await getDoc(docRef);
    alreadyExists = existing.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (!alreadyExists) {
    try {
      await setDoc(docRef, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  } else {
    try {
      await updateDoc(docRef, {
        title: payload.title,
        channelName: payload.channelName,
        thumbnailUrl: payload.thumbnailUrl,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }
}

export async function removeVideoBookmark(uid: string, videoId: string): Promise<void> {
  if (!YOUTUBE_VIDEO_ID_REGEX.test(videoId)) {
    throw new Error('Invalid YouTube video ID.');
  }
  const path = `users/${uid}/savedVideos/${videoId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'savedVideos', videoId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeToSavedVideos(
  uid: string,
  onData: (items: SavedVideoRecord[]) => void,
  onError: (message: string) => void
): () => void {
  const path = `users/${uid}/savedVideos`;
  const q = query(
    collection(db, 'users', uid, 'savedVideos'),
    where('ownerId', '==', uid),
    limit(30)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: SavedVideoRecord[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data();
        const ts = data.createdAt as Timestamp | undefined;
        const createdAtMs = ts && typeof ts.toMillis === 'function' ? ts.toMillis() : Date.now();
        return {
          videoId: String(data.videoId ?? docSnap.id),
          ownerId: String(data.ownerId ?? uid),
          canonicalUrl: String(data.canonicalUrl ?? ''),
          title: String(data.title ?? 'Untitled YouTube Video'),
          channelName: String(data.channelName ?? 'YouTube Channel'),
          thumbnailUrl: String(data.thumbnailUrl ?? ''),
          createdAtMs,
        };
      });

      items.sort((a, b) => b.createdAtMs - a.createdAtMs);
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrappedError) {
        onError(
          wrappedError instanceof Error
            ? wrappedError.message
            : 'Unable to load saved videos.'
        );
      }
    }
  );
}
