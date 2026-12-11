import assert from 'node:assert/strict';
import test from 'node:test';
import { buildDownloadTargets, type VideoPreviewData } from './downloader.ts';
import {
  bulkUpsertLocalSavedVideos,
  calculateLocalStorageUsage,
  clearLocalRecentActivity,
  clearLocalSavedVideos,
  ESTIMATED_LOCAL_STORAGE_QUOTA_BYTES,
  formatStorageBytes,
  loadLocalRecentActivity,
  loadLocalSavedVideos,
  loadLocalWorkspace,
  loadVideoWorkbenchPref,
  MAX_LOCAL_SAVED_VIDEOS,
  mergeSavedVideosWithCloud,
  recordLocalActivity,
  removeLocalSavedVideo,
  saveLocalWorkspace,
  saveVideoWorkbenchPref,
  type StorageLike,
  upsertLocalSavedVideo,
} from './localStorage.ts';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem(key: string) {
      return map.has(key) ? (map.get(key) ?? null) : null;
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
    removeItem(key: string) {
      map.delete(key);
    },
  };
}

function makeSampleVideo(videoId: string, title: string): VideoPreviewData {
  return {
    videoId,
    canonicalUrl: `https://www.youtube.com/watch?v=${videoId}`,
    title,
    channelName: 'Sample Channel',
    channelUrl: null,
    links: buildDownloadTargets(videoId),
  };
}

test('upsertLocalSavedVideo and removeLocalSavedVideo persist bookmarks in localStorage', () => {
  const storage = createMemoryStorage();
  const video1 = makeSampleVideo('dQw4w9WgXcQ', 'First Video');
  const video2 = makeSampleVideo('9bZkp7q19f0', 'Second Video');

  const afterFirst = upsertLocalSavedVideo(video1, 'local_device', storage);
  assert.equal(afterFirst.length, 1);
  assert.equal(afterFirst[0].videoId, 'dQw4w9WgXcQ');

  const afterSecond = upsertLocalSavedVideo(video2, 'local_device', storage);
  assert.equal(afterSecond.length, 2);

  const reloaded = loadLocalSavedVideos(storage);
  assert.equal(reloaded.length, 2);

  const afterRemove = removeLocalSavedVideo('dQw4w9WgXcQ', storage);
  assert.equal(afterRemove.length, 1);
  assert.equal(afterRemove[0].videoId, '9bZkp7q19f0');

  const afterClear = clearLocalSavedVideos(storage);
  assert.equal(afterClear.length, 0);
});

test('bulkUpsertLocalSavedVideos deduplicates existing videos and reports added count', () => {
  const storage = createMemoryStorage();
  const video1 = makeSampleVideo('dQw4w9WgXcQ', 'First Video');
  const video2 = makeSampleVideo('9bZkp7q19f0', 'Second Video');

  upsertLocalSavedVideo(video1, 'local_device', storage);
  const { items, addedCount } = bulkUpsertLocalSavedVideos(
    [video1, video2],
    'local_device',
    storage
  );
  assert.equal(addedCount, 1);
  assert.equal(items.length, 2);
});

test('mergeSavedVideosWithCloud merges cloud and local bookmarks cleanly', () => {
  const storage = createMemoryStorage();
  const localItems = upsertLocalSavedVideo(
    makeSampleVideo('dQw4w9WgXcQ', 'Local Video'),
    'local_device',
    storage
  );

  const merged = mergeSavedVideosWithCloud(
    localItems,
    [
      {
        videoId: '9bZkp7q19f0',
        ownerId: 'user_123',
        canonicalUrl: 'https://www.youtube.com/watch?v=9bZkp7q19f0',
        title: 'Cloud Video',
        channelName: 'Cloud Channel',
        thumbnailUrl: 'https://img.youtube.com/vi/9bZkp7q19f0/hqdefault.jpg',
        createdAtMs: Date.now() + 1000,
      },
    ],
    storage
  );

  assert.equal(merged.length, 2);
  assert.equal(merged[0].videoId, '9bZkp7q19f0');
});

test('recordLocalActivity tracks recent downloads and fetches in localStorage', () => {
  const storage = createMemoryStorage();
  const video = makeSampleVideo('dQw4w9WgXcQ', 'Music Track');

  recordLocalActivity(video, 'Fetched video', storage);
  const updated = recordLocalActivity(video, 'MP3 320 kbps', storage);

  assert.equal(updated.length, 1);
  assert.equal(updated[0].lastAction, 'MP3 320 kbps');
  assert.equal(loadLocalRecentActivity(storage)[0].lastAction, 'MP3 320 kbps');

  clearLocalRecentActivity(storage);
  assert.equal(loadLocalRecentActivity(storage).length, 0);
});

test('saveLocalWorkspace and saveVideoWorkbenchPref round-trip workspace and per-video settings', () => {
  const storage = createMemoryStorage();

  saveLocalWorkspace(
    {
      inputMode: 'batch',
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      batchText: 'https://youtu.be/dQw4w9WgXcQ',
      videoData: null,
      batchTitle: 'My Playlist',
      batchItems: [],
      batchNotice: 'Saved locally',
      analysisData: null,
    },
    storage
  );

  const loadedWorkspace = loadLocalWorkspace(storage);
  assert.equal(loadedWorkspace.inputMode, 'batch');
  assert.equal(loadedWorkspace.batchTitle, 'My Playlist');

  saveVideoWorkbenchPref(
    'dQw4w9WgXcQ',
    {
      activeTab: 'subtitles',
      clipStartInput: '0:10',
      clipEndInput: '0:45',
      selectedLang: 'en',
    },
    storage
  );

  const pref = loadVideoWorkbenchPref('dQw4w9WgXcQ', storage);
  assert.deepEqual(pref, {
    activeTab: 'subtitles',
    clipStartInput: '0:10',
    clipEndInput: '0:45',
    selectedLang: 'en',
  });
});

test('calculateLocalStorageUsage measures byte breakdown, bookmark capacity, and status thresholds', () => {
  const storage = createMemoryStorage();

  const emptyUsage = calculateLocalStorageUsage(storage);
  assert.equal(emptyUsage.bookmarkCount, 0);
  assert.equal(emptyUsage.bookmarkLimit, MAX_LOCAL_SAVED_VIDEOS);
  assert.equal(emptyUsage.bookmarkPercent, 0);
  assert.equal(emptyUsage.bookmarkRemaining, MAX_LOCAL_SAVED_VIDEOS);
  assert.equal(emptyUsage.totalBytes, 0);
  assert.equal(emptyUsage.quotaBytes, ESTIMATED_LOCAL_STORAGE_QUOTA_BYTES);
  assert.equal(emptyUsage.status, 'healthy');
  assert.equal(emptyUsage.categories.length, 4);

  const video1 = makeSampleVideo('dQw4w9WgXcQ', 'First Saved Video');
  const video2 = makeSampleVideo('9bZkp7q19f0', 'Second Saved Video');
  upsertLocalSavedVideo(video1, 'local_device', storage);
  upsertLocalSavedVideo(video2, 'local_device', storage);
  recordLocalActivity(video1, 'Downloaded MP4', storage);
  saveVideoWorkbenchPref(
    'dQw4w9WgXcQ',
    { activeTab: 'audio', clipStartInput: '0:05', clipEndInput: '0:30', selectedLang: 'en' },
    storage
  );

  const populatedUsage = calculateLocalStorageUsage(storage);
  assert.equal(populatedUsage.bookmarkCount, 2);
  assert.equal(populatedUsage.bookmarkPercent, 2);
  assert.equal(populatedUsage.bookmarkRemaining, MAX_LOCAL_SAVED_VIDEOS - 2);
  assert.ok(populatedUsage.totalBytes > 500);
  assert.ok(populatedUsage.categories[0].bytes > 0);
  assert.ok(populatedUsage.categories[1].bytes > 0);
  assert.ok(populatedUsage.categories[3].bytes > 0);
  assert.equal(populatedUsage.status, 'healthy');

  const moderateUsage = calculateLocalStorageUsage(storage, 65, 10);
  assert.equal(moderateUsage.status, 'moderate');
  assert.equal(moderateUsage.bookmarkPercent, 65);

  const nearLimitUsage = calculateLocalStorageUsage(storage, 90, 10);
  assert.equal(nearLimitUsage.status, 'near-limit');
  assert.equal(nearLimitUsage.bookmarkRemaining, 10);
});

test('formatStorageBytes formats bytes, kilobytes, and megabytes cleanly', () => {
  assert.equal(formatStorageBytes(0), '0 B');
  assert.equal(formatStorageBytes(512), '512 B');
  assert.equal(formatStorageBytes(1536), '1.5 KB');
  assert.equal(formatStorageBytes(5 * 1024 * 1024), '5.00 MB');
});
