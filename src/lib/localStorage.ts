import { type BatchQueueItem } from '../components/BatchQueuePanel';
import { type FetchInputMode } from '../components/UrlFetcherForm';
import { buildDownloadTargets, type VideoPreviewData } from './downloader';
import { buildThumbnailOptions, type EnrichedVideoInfo } from './mediaExtractor';
import { type SavedVideoRecord } from './savedVideos';
import { BLUEPRINT_CONSTRAINTS, buildSavedVideoPayload } from './savedVideoValidation';
import { type VideoDecisionAnalysis } from './videoDecisions';
import { buildCanonicalYouTubeUrl, isSafeHttpUrl, YOUTUBE_VIDEO_ID_REGEX } from './youtube';

export const LOCAL_STORAGE_KEYS = {
  SAVED_VIDEOS: 'clipvault:saved_videos:v1',
  RECENT_ACTIVITY: 'clipvault:recent_activity:v1',
  WORKSPACE: 'clipvault:workspace:v1',
  VIDEO_PREFS: 'clipvault:video_prefs:v1',
} as const;

export const MAX_LOCAL_SAVED_VIDEOS = 100;
export const MAX_LOCAL_RECENT_ACTIVITY = 40;
export const MAX_VIDEO_PREF_ENTRIES = 50;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface RecentActivityRecord {
  videoId: string;
  canonicalUrl: string;
  title: string;
  channelName: string;
  thumbnailUrl: string;
  lastAction: string;
  updatedAtMs: number;
}

export interface PersistedWorkspaceState {
  inputMode: FetchInputMode;
  url: string;
  batchText: string;
  videoData: EnrichedVideoInfo | null;
  batchTitle: string;
  batchItems: BatchQueueItem[];
  batchNotice: string | null;
  analysisData: VideoDecisionAnalysis | null;
}

export type WorkbenchTabKey =
  | 'video'
  | 'audio'
  | 'subtitles'
  | 'thumbnails'
  | 'mirrors'
  | 'ai-summary'
  | 'viral-shorts'
  | 'compressor';

export interface VideoWorkbenchPref {
  activeTab: WorkbenchTabKey;
  clipStartInput: string;
  clipEndInput: string;
  selectedLang: string;
}

function getBrowserStorage(customStorage?: StorageLike): StorageLike | null {
  if (customStorage) return customStorage;
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return null;
}

function safeReadJson<T>(key: string, storage?: StorageLike): T | null {
  const target = getBrowserStorage(storage);
  if (!target) return null;
  try {
    const raw = target.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function safeWriteJson(key: string, value: unknown, storage?: StorageLike): void {
  const target = getBrowserStorage(storage);
  if (!target) return;
  try {
    target.setItem(key, JSON.stringify(value));
  } catch {
    // Quota or private-browsing restriction; fail gracefully without crashing
  }
}

function sanitizeSavedVideoRecord(raw: unknown): SavedVideoRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const videoId = typeof obj.videoId === 'string' ? obj.videoId.trim() : '';
  if (!YOUTUBE_VIDEO_ID_REGEX.test(videoId)) return null;

  const ownerIdRaw = typeof obj.ownerId === 'string' ? obj.ownerId.trim() : 'local_device';
  const ownerId =
    ownerIdRaw && BLUEPRINT_CONSTRAINTS.ID_PATTERN.test(ownerIdRaw)
      ? ownerIdRaw.slice(0, BLUEPRINT_CONSTRAINTS.UID_MAX)
      : 'local_device';

  const title =
    (typeof obj.title === 'string' ? obj.title.trim() : '').slice(
      0,
      BLUEPRINT_CONSTRAINTS.TITLE_MAX
    ) || 'Untitled YouTube Video';

  const channelName =
    (typeof obj.channelName === 'string' ? obj.channelName.trim() : '').slice(
      0,
      BLUEPRINT_CONSTRAINTS.CHANNEL_MAX
    ) || 'YouTube Channel';

  const rawThumb = typeof obj.thumbnailUrl === 'string' ? obj.thumbnailUrl.trim() : '';
  const thumbnailUrl = BLUEPRINT_CONSTRAINTS.THUMBNAIL_PATTERN.test(rawThumb)
    ? rawThumb
    : `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;

  const createdAtMs =
    typeof obj.createdAtMs === 'number' && Number.isFinite(obj.createdAtMs) && obj.createdAtMs > 0
      ? obj.createdAtMs
      : Date.now();

  return {
    videoId,
    ownerId,
    canonicalUrl: buildCanonicalYouTubeUrl(videoId),
    title,
    channelName,
    thumbnailUrl,
    createdAtMs,
  };
}

export function loadLocalSavedVideos(storage?: StorageLike): SavedVideoRecord[] {
  const parsed = safeReadJson<unknown>(LOCAL_STORAGE_KEYS.SAVED_VIDEOS, storage);
  if (!Array.isArray(parsed)) return [];

  const deduped = new Map<string, SavedVideoRecord>();
  for (const item of parsed) {
    const clean = sanitizeSavedVideoRecord(item);
    if (clean && !deduped.has(clean.videoId)) {
      deduped.set(clean.videoId, clean);
    }
  }

  return Array.from(deduped.values())
    .sort((a, b) => b.createdAtMs - a.createdAtMs)
    .slice(0, MAX_LOCAL_SAVED_VIDEOS);
}

export function saveLocalSavedVideos(
  items: SavedVideoRecord[],
  storage?: StorageLike
): SavedVideoRecord[] {
  const deduped = new Map<string, SavedVideoRecord>();
  for (const item of items) {
    const clean = sanitizeSavedVideoRecord(item);
    if (clean && !deduped.has(clean.videoId)) {
      deduped.set(clean.videoId, clean);
    }
  }
  const normalized = Array.from(deduped.values())
    .sort((a, b) => b.createdAtMs - a.createdAtMs)
    .slice(0, MAX_LOCAL_SAVED_VIDEOS);

  safeWriteJson(LOCAL_STORAGE_KEYS.SAVED_VIDEOS, normalized, storage);
  return normalized;
}

export function upsertLocalSavedVideo(
  video: Pick<VideoPreviewData, 'videoId' | 'title' | 'channelName' | 'links'>,
  ownerId = 'local_device',
  storage?: StorageLike
): SavedVideoRecord[] {
  const safeUid =
    ownerId && BLUEPRINT_CONSTRAINTS.ID_PATTERN.test(ownerId) ? ownerId : 'local_device';
  const payload = buildSavedVideoPayload(video, safeUid);
  const existing = loadLocalSavedVideos(storage);
  const previous = existing.find((item) => item.videoId === payload.videoId);

  const record: SavedVideoRecord = {
    ...payload,
    createdAtMs: previous?.createdAtMs ?? Date.now(),
  };

  const next = [record, ...existing.filter((item) => item.videoId !== payload.videoId)];
  return saveLocalSavedVideos(next, storage);
}

export function bulkUpsertLocalSavedVideos(
  videos: Array<Pick<VideoPreviewData, 'videoId' | 'title' | 'channelName' | 'links'>>,
  ownerId = 'local_device',
  storage?: StorageLike
): { items: SavedVideoRecord[]; addedCount: number } {
  const safeUid =
    ownerId && BLUEPRINT_CONSTRAINTS.ID_PATTERN.test(ownerId) ? ownerId : 'local_device';
  const existing = loadLocalSavedVideos(storage);
  const existingMap = new Map(existing.map((item) => [item.videoId, item]));
  let addedCount = 0;
  const now = Date.now();

  videos.forEach((video, idx) => {
    if (!YOUTUBE_VIDEO_ID_REGEX.test(video.videoId)) return;
    const payload = buildSavedVideoPayload(video, safeUid);
    const prev = existingMap.get(payload.videoId);
    if (!prev) {
      addedCount += 1;
    }
    existingMap.set(payload.videoId, {
      ...payload,
      createdAtMs: prev?.createdAtMs ?? now + (videos.length - idx),
    });
  });

  const items = saveLocalSavedVideos(Array.from(existingMap.values()), storage);
  return { items, addedCount };
}

export function removeLocalSavedVideo(
  videoId: string,
  storage?: StorageLike
): SavedVideoRecord[] {
  const existing = loadLocalSavedVideos(storage);
  const next = existing.filter((item) => item.videoId !== videoId);
  return saveLocalSavedVideos(next, storage);
}

export function clearLocalSavedVideos(storage?: StorageLike): SavedVideoRecord[] {
  safeWriteJson(LOCAL_STORAGE_KEYS.SAVED_VIDEOS, [], storage);
  return [];
}

export function mergeSavedVideosWithCloud(
  localItems: SavedVideoRecord[],
  cloudItems: SavedVideoRecord[],
  storage?: StorageLike
): SavedVideoRecord[] {
  const combined = new Map<string, SavedVideoRecord>();
  for (const item of [...cloudItems, ...localItems]) {
    const clean = sanitizeSavedVideoRecord(item);
    if (!clean) continue;
    const existing = combined.get(clean.videoId);
    if (!existing || clean.createdAtMs > existing.createdAtMs) {
      combined.set(clean.videoId, clean);
    }
  }
  return saveLocalSavedVideos(Array.from(combined.values()), storage);
}

function sanitizeRecentActivityRecord(raw: unknown): RecentActivityRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const videoId = typeof obj.videoId === 'string' ? obj.videoId.trim() : '';
  if (!YOUTUBE_VIDEO_ID_REGEX.test(videoId)) return null;

  const title =
    (typeof obj.title === 'string' ? obj.title.trim() : '').slice(
      0,
      BLUEPRINT_CONSTRAINTS.TITLE_MAX
    ) || 'Untitled YouTube Video';

  const channelName =
    (typeof obj.channelName === 'string' ? obj.channelName.trim() : '').slice(
      0,
      BLUEPRINT_CONSTRAINTS.CHANNEL_MAX
    ) || 'YouTube Channel';

  const rawThumb = typeof obj.thumbnailUrl === 'string' ? obj.thumbnailUrl.trim() : '';
  const thumbnailUrl = BLUEPRINT_CONSTRAINTS.THUMBNAIL_PATTERN.test(rawThumb)
    ? rawThumb
    : `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;

  const lastAction =
    (typeof obj.lastAction === 'string' ? obj.lastAction.trim() : '').slice(0, 80) ||
    'Fetched video';

  const updatedAtMs =
    typeof obj.updatedAtMs === 'number' && Number.isFinite(obj.updatedAtMs) && obj.updatedAtMs > 0
      ? obj.updatedAtMs
      : Date.now();

  return {
    videoId,
    canonicalUrl: buildCanonicalYouTubeUrl(videoId),
    title,
    channelName,
    thumbnailUrl,
    lastAction,
    updatedAtMs,
  };
}

export function loadLocalRecentActivity(storage?: StorageLike): RecentActivityRecord[] {
  const parsed = safeReadJson<unknown>(LOCAL_STORAGE_KEYS.RECENT_ACTIVITY, storage);
  if (!Array.isArray(parsed)) return [];

  const deduped = new Map<string, RecentActivityRecord>();
  for (const item of parsed) {
    const clean = sanitizeRecentActivityRecord(item);
    if (clean && !deduped.has(clean.videoId)) {
      deduped.set(clean.videoId, clean);
    }
  }

  return Array.from(deduped.values())
    .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
    .slice(0, MAX_LOCAL_RECENT_ACTIVITY);
}

export function recordLocalActivity(
  video: Pick<VideoPreviewData, 'videoId' | 'title' | 'channelName' | 'links'>,
  actionLabel: string,
  storage?: StorageLike
): RecentActivityRecord[] {
  if (!YOUTUBE_VIDEO_ID_REGEX.test(video.videoId)) {
    return loadLocalRecentActivity(storage);
  }
  const existing = loadLocalRecentActivity(storage);
  const rawThumb = video.links.thumbnailPreviewUrl;
  const thumbnailUrl = BLUEPRINT_CONSTRAINTS.THUMBNAIL_PATTERN.test(rawThumb)
    ? rawThumb
    : `https://img.youtube.com/vi/${video.videoId}/hqdefault.jpg`;

  const entry: RecentActivityRecord = {
    videoId: video.videoId,
    canonicalUrl: buildCanonicalYouTubeUrl(video.videoId),
    title: video.title.trim().slice(0, BLUEPRINT_CONSTRAINTS.TITLE_MAX) || 'Untitled YouTube Video',
    channelName:
      video.channelName.trim().slice(0, BLUEPRINT_CONSTRAINTS.CHANNEL_MAX) || 'YouTube Channel',
    thumbnailUrl,
    lastAction: actionLabel.trim().slice(0, 80) || 'Fetched video',
    updatedAtMs: Date.now(),
  };

  const next = [entry, ...existing.filter((item) => item.videoId !== video.videoId)].slice(
    0,
    MAX_LOCAL_RECENT_ACTIVITY
  );
  safeWriteJson(LOCAL_STORAGE_KEYS.RECENT_ACTIVITY, next, storage);
  return next;
}

export function removeLocalRecentActivity(
  videoId: string,
  storage?: StorageLike
): RecentActivityRecord[] {
  const existing = loadLocalRecentActivity(storage);
  const next = existing.filter((item) => item.videoId !== videoId);
  safeWriteJson(LOCAL_STORAGE_KEYS.RECENT_ACTIVITY, next, storage);
  return next;
}

export function clearLocalRecentActivity(storage?: StorageLike): RecentActivityRecord[] {
  safeWriteJson(LOCAL_STORAGE_KEYS.RECENT_ACTIVITY, [], storage);
  return [];
}

const DEFAULT_WORKSPACE_STATE: PersistedWorkspaceState = {
  inputMode: 'single',
  url: '',
  batchText: '',
  videoData: null,
  batchTitle: 'Batch Download Queue',
  batchItems: [],
  batchNotice: null,
  analysisData: null,
};

export function loadLocalWorkspace(storage?: StorageLike): PersistedWorkspaceState {
  const parsed = safeReadJson<Record<string, unknown>>(LOCAL_STORAGE_KEYS.WORKSPACE, storage);
  if (!parsed || typeof parsed !== 'object') {
    return { ...DEFAULT_WORKSPACE_STATE };
  }

  const inputMode: FetchInputMode = parsed.inputMode === 'batch' ? 'batch' : 'single';
  const url = typeof parsed.url === 'string' ? parsed.url.slice(0, 2048) : '';
  const batchText = typeof parsed.batchText === 'string' ? parsed.batchText.slice(0, 20_000) : '';
  const batchTitle =
    typeof parsed.batchTitle === 'string' && parsed.batchTitle.trim()
      ? parsed.batchTitle.trim().slice(0, 200)
      : 'Batch Download Queue';
  const batchNotice =
    typeof parsed.batchNotice === 'string' && parsed.batchNotice.trim()
      ? parsed.batchNotice.trim().slice(0, 300)
      : null;

  let videoData: EnrichedVideoInfo | null = null;
  if (parsed.videoData && typeof parsed.videoData === 'object' && !Array.isArray(parsed.videoData)) {
    const vd = parsed.videoData as EnrichedVideoInfo;
    if (
      typeof vd.videoId === 'string' &&
      YOUTUBE_VIDEO_ID_REGEX.test(vd.videoId) &&
      typeof vd.title === 'string' &&
      typeof vd.channelName === 'string' &&
      vd.links &&
      typeof vd.links === 'object' &&
      Array.isArray(vd.videoFormats) &&
      Array.isArray(vd.audioFormats) &&
      (vd.streamNotice === null || typeof vd.streamNotice === 'string')
    ) {
      videoData = {
        ...vd,
        canonicalUrl: buildCanonicalYouTubeUrl(vd.videoId),
        channelUrl: isSafeHttpUrl(vd.channelUrl) ? vd.channelUrl : null,
        links: buildDownloadTargets(vd.videoId),
        thumbnails: buildThumbnailOptions(vd.videoId),
      };
    }
  }

  const batchItems: BatchQueueItem[] = [];
  if (Array.isArray(parsed.batchItems)) {
    for (const rawItem of parsed.batchItems.slice(0, 25)) {
      if (rawItem && typeof rawItem === 'object') {
        const candidate = rawItem as BatchQueueItem;
        if (
          candidate.video &&
          typeof candidate.video.videoId === 'string' &&
          YOUTUBE_VIDEO_ID_REGEX.test(candidate.video.videoId) &&
          typeof candidate.video.title === 'string' &&
          typeof candidate.video.channelName === 'string' &&
          candidate.video.links &&
          typeof candidate.video.links === 'object'
        ) {
          batchItems.push({
            video: {
              ...candidate.video,
              canonicalUrl: buildCanonicalYouTubeUrl(candidate.video.videoId),
              channelUrl: isSafeHttpUrl(candidate.video.channelUrl)
                ? candidate.video.channelUrl
                : null,
              links: buildDownloadTargets(candidate.video.videoId),
            },
            selected: Boolean(candidate.selected),
            metaStatus: candidate.metaStatus === 'error' ? 'error' : 'ready',
          });
        }
      }
    }
  }

  let analysisData: VideoDecisionAnalysis | null = null;
  if (
    parsed.analysisData &&
    typeof parsed.analysisData === 'object' &&
    !Array.isArray(parsed.analysisData)
  ) {
    const ad = parsed.analysisData as VideoDecisionAnalysis;
    if (
      typeof ad.category?.label === 'string' &&
      typeof ad.category?.confidence === 'number' &&
      typeof ad.recommendedFormat?.label === 'string' &&
      typeof ad.recommendedFormat?.confidence === 'number' &&
      typeof ad.isAudioFriendly?.verdict === 'string' &&
      typeof ad.isAudioFriendly?.probability === 'number' &&
      typeof ad.referenceDepth?.topLabel === 'string' &&
      typeof ad.referenceDepth?.score === 'number'
    ) {
      analysisData = ad;
    }
  }

  return {
    inputMode,
    url,
    batchText,
    videoData,
    batchTitle,
    batchItems,
    batchNotice,
    analysisData,
  };
}

export function saveLocalWorkspace(
  state: PersistedWorkspaceState,
  storage?: StorageLike
): void {
  safeWriteJson(LOCAL_STORAGE_KEYS.WORKSPACE, state, storage);
}

const VALID_WORKBENCH_TABS = new Set<WorkbenchTabKey>([
  'video',
  'audio',
  'subtitles',
  'thumbnails',
  'mirrors',
  'ai-summary',
]);

export function loadVideoWorkbenchPref(
  videoId: string,
  storage?: StorageLike
): VideoWorkbenchPref | null {
  if (!YOUTUBE_VIDEO_ID_REGEX.test(videoId)) return null;
  const allPrefs = safeReadJson<Record<string, unknown>>(LOCAL_STORAGE_KEYS.VIDEO_PREFS, storage);
  if (!allPrefs || typeof allPrefs !== 'object') return null;

  const entry = allPrefs[videoId];
  if (!entry || typeof entry !== 'object') return null;
  const obj = entry as Record<string, unknown>;

  const rawTab = typeof obj.activeTab === 'string' ? (obj.activeTab as WorkbenchTabKey) : 'video';
  const activeTab: WorkbenchTabKey = VALID_WORKBENCH_TABS.has(rawTab) ? rawTab : 'video';
  const clipStartInput =
    typeof obj.clipStartInput === 'string' ? obj.clipStartInput.slice(0, 20) : '';
  const clipEndInput =
    typeof obj.clipEndInput === 'string' ? obj.clipEndInput.slice(0, 20) : '';
  const selectedLang =
    typeof obj.selectedLang === 'string' && obj.selectedLang.trim()
      ? obj.selectedLang.trim().slice(0, 20)
      : 'en';

  return {
    activeTab,
    clipStartInput,
    clipEndInput,
    selectedLang,
  };
}

export function saveVideoWorkbenchPref(
  videoId: string,
  pref: VideoWorkbenchPref,
  storage?: StorageLike
): void {
  if (!YOUTUBE_VIDEO_ID_REGEX.test(videoId)) return;
  const existing =
    safeReadJson<Record<string, VideoWorkbenchPref>>(LOCAL_STORAGE_KEYS.VIDEO_PREFS, storage) ?? {};

  const nextEntries = Object.entries(existing).filter(([id]) => id !== videoId);
  nextEntries.unshift([
    videoId,
    {
      activeTab: VALID_WORKBENCH_TABS.has(pref.activeTab) ? pref.activeTab : 'video',
      clipStartInput: pref.clipStartInput.slice(0, 20),
      clipEndInput: pref.clipEndInput.slice(0, 20),
      selectedLang: pref.selectedLang.slice(0, 20) || 'en',
    },
  ]);

  const bounded = Object.fromEntries(nextEntries.slice(0, MAX_VIDEO_PREF_ENTRIES));
  safeWriteJson(LOCAL_STORAGE_KEYS.VIDEO_PREFS, bounded, storage);
}

export const ESTIMATED_LOCAL_STORAGE_QUOTA_BYTES = 5 * 1024 * 1024; // ~5 MB standard browser localStorage quota

export type StorageCapacityStatus = 'healthy' | 'moderate' | 'near-limit';

export interface StorageCategoryBreakdown {
  id: 'bookmarks' | 'recent' | 'workspace' | 'prefs';
  label: string;
  bytes: number;
  sharePercent: number;
  detailLabel: string;
}

export interface LocalStorageUsageSnapshot {
  bookmarkCount: number;
  bookmarkLimit: number;
  bookmarkPercent: number;
  bookmarkRemaining: number;
  recentCount: number;
  recentLimit: number;
  totalBytes: number;
  quotaBytes: number;
  quotaPercent: number;
  averageBytesPerBookmark: number;
  status: StorageCapacityStatus;
  categories: StorageCategoryBreakdown[];
}

export function formatStorageBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function measureStorageEntryBytes(key: string, storage: StorageLike | null): number {
  if (!storage) return 0;
  try {
    const raw = storage.getItem(key);
    if (!raw || raw === '[]' || raw === '{}') return 0;
    // Browsers store localStorage keys and values as UTF-16 code units (2 bytes per char)
    return (key.length + raw.length) * 2;
  } catch {
    return 0;
  }
}

export function calculateLocalStorageUsage(
  storage?: StorageLike,
  bookmarkCountOverride?: number,
  recentCountOverride?: number
): LocalStorageUsageSnapshot {
  const target = getBrowserStorage(storage);

  const savedVideosBytes = measureStorageEntryBytes(LOCAL_STORAGE_KEYS.SAVED_VIDEOS, target);
  const recentActivityBytes = measureStorageEntryBytes(LOCAL_STORAGE_KEYS.RECENT_ACTIVITY, target);
  const workspaceBytes = measureStorageEntryBytes(LOCAL_STORAGE_KEYS.WORKSPACE, target);
  const videoPrefsBytes = measureStorageEntryBytes(LOCAL_STORAGE_KEYS.VIDEO_PREFS, target);

  const bookmarkCount =
    typeof bookmarkCountOverride === 'number'
      ? Math.max(0, Math.min(MAX_LOCAL_SAVED_VIDEOS, bookmarkCountOverride))
      : loadLocalSavedVideos(target ?? undefined).length;

  const recentCount =
    typeof recentCountOverride === 'number'
      ? Math.max(0, Math.min(MAX_LOCAL_RECENT_ACTIVITY, recentCountOverride))
      : loadLocalRecentActivity(target ?? undefined).length;

  const prefsObj = safeReadJson<Record<string, unknown>>(LOCAL_STORAGE_KEYS.VIDEO_PREFS, target ?? undefined);
  const prefCount =
    prefsObj && typeof prefsObj === 'object' ? Object.keys(prefsObj).length : 0;

  const totalBytes =
    savedVideosBytes + recentActivityBytes + workspaceBytes + videoPrefsBytes;
  const quotaBytes = ESTIMATED_LOCAL_STORAGE_QUOTA_BYTES;

  const bookmarkPercent = Math.min(
    100,
    Math.round((bookmarkCount / MAX_LOCAL_SAVED_VIDEOS) * 100)
  );
  const bookmarkRemaining = Math.max(0, MAX_LOCAL_SAVED_VIDEOS - bookmarkCount);
  const quotaPercent =
    totalBytes > 0
      ? Math.min(100, Math.round((totalBytes / quotaBytes) * 1000) / 10)
      : 0;

  const averageBytesPerBookmark =
    bookmarkCount > 0 && savedVideosBytes > 0
      ? Math.round(savedVideosBytes / bookmarkCount)
      : 480;

  const highestLoad = Math.max(bookmarkPercent, quotaPercent);
  const status: StorageCapacityStatus =
    highestLoad >= 85 ? 'near-limit' : highestLoad >= 60 ? 'moderate' : 'healthy';

  const toShare = (bytes: number): number =>
    totalBytes > 0 ? Math.round((bytes / totalBytes) * 100) : 0;

  const categories: StorageCategoryBreakdown[] = [
    {
      id: 'bookmarks',
      label: 'Saved Bookmarks',
      bytes: savedVideosBytes,
      sharePercent: toShare(savedVideosBytes),
      detailLabel: `${bookmarkCount} / ${MAX_LOCAL_SAVED_VIDEOS} slots`,
    },
    {
      id: 'recent',
      label: 'Recent Activity',
      bytes: recentActivityBytes,
      sharePercent: toShare(recentActivityBytes),
      detailLabel: `${recentCount} / ${MAX_LOCAL_RECENT_ACTIVITY} items`,
    },
    {
      id: 'workspace',
      label: 'Workspace Cache',
      bytes: workspaceBytes,
      sharePercent: toShare(workspaceBytes),
      detailLabel: workspaceBytes > 0 ? 'Active session' : 'Empty',
    },
    {
      id: 'prefs',
      label: 'Video Settings',
      bytes: videoPrefsBytes,
      sharePercent: toShare(videoPrefsBytes),
      detailLabel: `${prefCount} / ${MAX_VIDEO_PREF_ENTRIES} configs`,
    },
  ];

  return {
    bookmarkCount,
    bookmarkLimit: MAX_LOCAL_SAVED_VIDEOS,
    bookmarkPercent,
    bookmarkRemaining,
    recentCount,
    recentLimit: MAX_LOCAL_RECENT_ACTIVITY,
    totalBytes,
    quotaBytes,
    quotaPercent,
    averageBytesPerBookmark,
    status,
    categories,
  };
}
