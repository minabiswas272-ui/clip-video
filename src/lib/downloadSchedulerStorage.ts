import {
  clampOffPeakConfig,
  DEFAULT_OFF_PEAK_CONFIG,
  isSafeScheduleDownloadUrl,
  isSafeScheduleSourceUrl,
  SCHEDULE_BLUEPRINT_CONSTRAINTS,
  sortScheduledQueue,
  type OffPeakPresetId,
  type OffPeakWindowConfig,
  type ScheduledDownloadItem,
  type ScheduledJobPriority,
  type ScheduledJobStatus,
} from './downloadScheduler';

const SCHEDULE_ITEMS_KEY = 'clipvault:scheduled_downloads:v1';
const OFF_PEAK_CONFIG_KEY = 'clipvault:off_peak_config:v1';

const VALID_STATUSES = new Set<ScheduledJobStatus>([
  'scheduled',
  'paused',
  'downloading',
  'completed',
  'failed',
  'canceled',
]);

const VALID_PRIORITIES = new Set<ScheduledJobPriority>(['high', 'normal', 'low']);

const VALID_PRESETS = new Set<OffPeakPresetId>([
  'overnight',
  'late-night',
  'early-morning',
  'in-1-hour',
  'custom',
]);

function canUseLocalStorage(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
  } catch {
    return false;
  }
}

function sanitizeLoadedItem(raw: unknown): ScheduledDownloadItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  const id = typeof obj.id === 'string' ? obj.id.trim() : '';
  const sourceUrl = typeof obj.sourceUrl === 'string' ? obj.sourceUrl.trim() : '';
  const downloadUrl = typeof obj.downloadUrl === 'string' ? obj.downloadUrl.trim() : '';
  if (
    !SCHEDULE_BLUEPRINT_CONSTRAINTS.ID_PATTERN.test(id) ||
    !isSafeScheduleSourceUrl(sourceUrl) ||
    !isSafeScheduleDownloadUrl(downloadUrl)
  ) {
    return null;
  }

  const status = VALID_STATUSES.has(obj.status as ScheduledJobStatus)
    ? (obj.status as ScheduledJobStatus)
    : 'scheduled';
  // Never resurrect a stuck 'downloading' job after full page reload; treat as paused so user isn't surprised
  const normalizedStatus: ScheduledJobStatus =
    status === 'downloading' ? 'paused' : status;

  const priority = VALID_PRIORITIES.has(obj.priority as ScheduledJobPriority)
    ? (obj.priority as ScheduledJobPriority)
    : 'normal';
  const offPeakPreset = VALID_PRESETS.has(obj.offPeakPreset as OffPeakPresetId)
    ? (obj.offPeakPreset as OffPeakPresetId)
    : 'overnight';

  const now = Date.now();
  const scheduledForMs =
    typeof obj.scheduledForMs === 'number' && Number.isFinite(obj.scheduledForMs)
      ? Math.round(obj.scheduledForMs)
      : now + 3600_000;
  const createdAtMs =
    typeof obj.createdAtMs === 'number' && Number.isFinite(obj.createdAtMs)
      ? Math.round(obj.createdAtMs)
      : now;
  const updatedAtMs =
    typeof obj.updatedAtMs === 'number' && Number.isFinite(obj.updatedAtMs)
      ? Math.round(obj.updatedAtMs)
      : createdAtMs;

  const estimatedSizeBytes =
    typeof obj.estimatedSizeBytes === 'number' &&
    Number.isFinite(obj.estimatedSizeBytes) &&
    obj.estimatedSizeBytes >= 0
      ? Math.min(Math.round(obj.estimatedSizeBytes), SCHEDULE_BLUEPRINT_CONSTRAINTS.MAX_SIZE_BYTES)
      : 0;

  return {
    id,
    ownerId:
      typeof obj.ownerId === 'string' &&
      SCHEDULE_BLUEPRINT_CONSTRAINTS.OWNER_ID_PATTERN.test(obj.ownerId)
        ? obj.ownerId
        : 'local_device',
    title:
      typeof obj.title === 'string' && obj.title.trim()
        ? obj.title.trim().slice(0, SCHEDULE_BLUEPRINT_CONSTRAINTS.TITLE_MAX)
        : 'Scheduled Download',
    sourceUrl,
    downloadUrl,
    formatLabel:
      typeof obj.formatLabel === 'string' && obj.formatLabel.trim()
        ? obj.formatLabel.trim().slice(0, SCHEDULE_BLUEPRINT_CONSTRAINTS.FORMAT_LABEL_MAX)
        : 'Original',
    platformName:
      typeof obj.platformName === 'string' && obj.platformName.trim()
        ? obj.platformName.trim().slice(0, SCHEDULE_BLUEPRINT_CONSTRAINTS.PLATFORM_NAME_MAX)
        : 'Web Link',
    estimatedSizeBytes,
    estimatedSizeLabel:
      typeof obj.estimatedSizeLabel === 'string' && obj.estimatedSizeLabel.trim()
        ? obj.estimatedSizeLabel.trim().slice(0, SCHEDULE_BLUEPRINT_CONSTRAINTS.SIZE_LABEL_MAX)
        : 'Size auto',
    scheduledForMs,
    offPeakPreset,
    status: normalizedStatus,
    priority,
    createdAtMs,
    updatedAtMs,
    startedAtMs:
      typeof obj.startedAtMs === 'number' && Number.isFinite(obj.startedAtMs)
        ? Math.round(obj.startedAtMs)
        : undefined,
    completedAtMs:
      typeof obj.completedAtMs === 'number' && Number.isFinite(obj.completedAtMs)
        ? Math.round(obj.completedAtMs)
        : undefined,
    errorMessage:
      typeof obj.errorMessage === 'string' && obj.errorMessage.trim()
        ? obj.errorMessage.trim().slice(0, SCHEDULE_BLUEPRINT_CONSTRAINTS.ERROR_MESSAGE_MAX)
        : undefined,
  };
}

export function loadLocalScheduledDownloads(): ScheduledDownloadItem[] {
  if (!canUseLocalStorage()) return [];
  try {
    const raw = window.localStorage.getItem(SCHEDULE_ITEMS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const clean = parsed
      .map(sanitizeLoadedItem)
      .filter((item): item is ScheduledDownloadItem => item !== null)
      .slice(0, SCHEDULE_BLUEPRINT_CONSTRAINTS.MAX_QUEUE_ITEMS);
    return sortScheduledQueue(clean);
  } catch {
    return [];
  }
}

export function saveLocalScheduledDownloads(
  items: ScheduledDownloadItem[]
): ScheduledDownloadItem[] {
  const sorted = sortScheduledQueue(items).slice(0, SCHEDULE_BLUEPRINT_CONSTRAINTS.MAX_QUEUE_ITEMS);
  if (canUseLocalStorage()) {
    try {
      window.localStorage.setItem(SCHEDULE_ITEMS_KEY, JSON.stringify(sorted));
    } catch {
      // Ignore quota errors cleanly
    }
  }
  return sorted;
}

export function loadOffPeakConfig(): OffPeakWindowConfig {
  if (!canUseLocalStorage()) return DEFAULT_OFF_PEAK_CONFIG;
  try {
    const raw = window.localStorage.getItem(OFF_PEAK_CONFIG_KEY);
    if (!raw) return DEFAULT_OFF_PEAK_CONFIG;
    const parsed = JSON.parse(raw) as Partial<OffPeakWindowConfig>;
    return clampOffPeakConfig(parsed);
  } catch {
    return DEFAULT_OFF_PEAK_CONFIG;
  }
}

export function saveOffPeakConfig(config: OffPeakWindowConfig): OffPeakWindowConfig {
  const safe = clampOffPeakConfig(config);
  if (canUseLocalStorage()) {
    try {
      window.localStorage.setItem(OFF_PEAK_CONFIG_KEY, JSON.stringify(safe));
    } catch {
      // Ignore storage quota errors
    }
  }
  return safe;
}

export function mergeScheduledDownloadsWithCloud(
  localItems: ScheduledDownloadItem[],
  cloudItems: ScheduledDownloadItem[]
): ScheduledDownloadItem[] {
  const byId = new Map<string, ScheduledDownloadItem>();
  for (const item of localItems) {
    byId.set(item.id, item);
  }
  for (const cloud of cloudItems) {
    const existing = byId.get(cloud.id);
    if (!existing || cloud.updatedAtMs >= existing.updatedAtMs) {
      byId.set(cloud.id, cloud);
    }
  }
  return saveLocalScheduledDownloads(Array.from(byId.values()));
}
