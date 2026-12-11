import { formatFileSize } from './youtube';

export type ScheduledJobStatus =
  | 'scheduled'
  | 'paused'
  | 'downloading'
  | 'completed'
  | 'failed'
  | 'canceled';

export type ScheduledJobPriority = 'high' | 'normal' | 'low';

export type OffPeakPresetId =
  | 'overnight'
  | 'late-night'
  | 'early-morning'
  | 'in-1-hour'
  | 'custom';

export interface OffPeakWindowConfig {
  /** Start hour in 24h local time (0-23), e.g., 1 for 01:00 AM */
  startHour: number;
  /** End hour in 24h local time (0-23), e.g., 6 for 06:00 AM */
  endHour: number;
  /** Whether the queue automatically initiates downloads when due */
  autoRunEnabled: boolean;
  /** Maximum simultaneous scheduled downloads (1-3) */
  maxConcurrent: number;
  /** Delay between staggered batch scheduled jobs in seconds */
  staggerSeconds: number;
}

export interface ScheduledDownloadItem {
  id: string;
  ownerId: string;
  title: string;
  sourceUrl: string;
  downloadUrl: string;
  formatLabel: string;
  platformName: string;
  estimatedSizeBytes: number;
  estimatedSizeLabel: string;
  scheduledForMs: number;
  offPeakPreset: OffPeakPresetId;
  status: ScheduledJobStatus;
  priority: ScheduledJobPriority;
  createdAtMs: number;
  updatedAtMs: number;
  startedAtMs?: number;
  completedAtMs?: number;
  errorMessage?: string;
}

export interface ScheduleDraftItem {
  title: string;
  sourceUrl: string;
  downloadUrl: string;
  formatLabel: string;
  platformName: string;
  estimatedSizeLabel?: string;
  estimatedSizeBytes?: number;
}

export interface ScheduleQueueSummary {
  total: number;
  scheduled: number;
  paused: number;
  downloading: number;
  completed: number;
  failed: number;
  totalEstimatedBytes: number;
  pendingEstimatedBytes: number;
  nextRunMs: number | null;
}

export const SCHEDULE_BLUEPRINT_CONSTRAINTS = {
  ID_MAX: 64,
  ID_PATTERN: /^[a-zA-Z0-9_-]{8,64}$/,
  OWNER_ID_MAX: 128,
  OWNER_ID_PATTERN: /^[a-zA-Z0-9_-]{1,128}$/,
  TITLE_MAX: 240,
  SOURCE_URL_MAX: 1200,
  SOURCE_URL_PATTERN: /^https?:\/\/.{1,1192}$/,
  DOWNLOAD_URL_MAX: 1400,
  DOWNLOAD_URL_PATTERN: /^(\/api\/(download|universal-download|subtitles|thumbnail)\?.{1,1360}|https?:\/\/.{1,1392})$/,
  FORMAT_LABEL_MAX: 80,
  PLATFORM_NAME_MAX: 60,
  SIZE_LABEL_MAX: 40,
  ERROR_MESSAGE_MAX: 240,
  MAX_SIZE_BYTES: 100_000_000_000, // 100 GB cap
  MAX_QUEUE_ITEMS: 50,
} as const;

export const DEFAULT_OFF_PEAK_CONFIG: OffPeakWindowConfig = {
  startHour: 1,
  endHour: 6,
  autoRunEnabled: true,
  maxConcurrent: 1,
  staggerSeconds: 8,
};

export function clampOffPeakConfig(
  raw: Partial<OffPeakWindowConfig> | null | undefined
): OffPeakWindowConfig {
  const startHour =
    typeof raw?.startHour === 'number' && Number.isFinite(raw.startHour)
      ? Math.max(0, Math.min(23, Math.floor(raw.startHour)))
      : DEFAULT_OFF_PEAK_CONFIG.startHour;
  let endHour =
    typeof raw?.endHour === 'number' && Number.isFinite(raw.endHour)
      ? Math.max(0, Math.min(23, Math.floor(raw.endHour)))
      : DEFAULT_OFF_PEAK_CONFIG.endHour;
  if (endHour === startHour) {
    endHour = (startHour + 5) % 24;
  }
  const maxConcurrent =
    typeof raw?.maxConcurrent === 'number' && Number.isFinite(raw.maxConcurrent)
      ? Math.max(1, Math.min(3, Math.floor(raw.maxConcurrent)))
      : DEFAULT_OFF_PEAK_CONFIG.maxConcurrent;
  const staggerSeconds =
    typeof raw?.staggerSeconds === 'number' && Number.isFinite(raw.staggerSeconds)
      ? Math.max(2, Math.min(120, Math.floor(raw.staggerSeconds)))
      : DEFAULT_OFF_PEAK_CONFIG.staggerSeconds;

  return {
    startHour,
    endHour,
    autoRunEnabled:
      typeof raw?.autoRunEnabled === 'boolean'
        ? raw.autoRunEnabled
        : DEFAULT_OFF_PEAK_CONFIG.autoRunEnabled,
    maxConcurrent,
    staggerSeconds,
  };
}

export function formatHourLabel(hour: number): string {
  const normalized = ((Math.floor(hour) % 24) + 24) % 24;
  const period = normalized >= 12 ? 'PM' : 'AM';
  const hour12 = normalized % 12 === 0 ? 12 : normalized % 12;
  return `${String(hour12).padStart(2, '0')}:00 ${period}`;
}

export function isWithinOffPeakWindow(
  nowMs: number,
  config: OffPeakWindowConfig
): boolean {
  const date = new Date(nowMs);
  const currentHour = date.getHours();
  const { startHour, endHour } = clampOffPeakConfig(config);

  if (startHour < endHour) {
    // Same-day window, e.g. 01:00 -> 06:00
    return currentHour >= startHour && currentHour < endHour;
  }
  // Overnight wrap-around window, e.g. 23:00 -> 06:00
  return currentHour >= startHour || currentHour < endHour;
}

export function computeNextOffPeakStartMs(
  nowMs: number,
  config: OffPeakWindowConfig
): number {
  const safeConfig = clampOffPeakConfig(config);
  const candidate = new Date(nowMs);
  candidate.setMinutes(0, 0, 0);
  candidate.setHours(safeConfig.startHour);

  if (candidate.getTime() <= nowMs) {
    candidate.setDate(candidate.getDate() + 1);
  }
  return candidate.getTime();
}

export function computeNextOccurrenceOfHourMs(
  nowMs: number,
  targetHour: number,
  targetMinute = 0
): number {
  const safeHour = ((Math.floor(targetHour) % 24) + 24) % 24;
  const safeMin = Math.max(0, Math.min(59, Math.floor(targetMinute)));
  const candidate = new Date(nowMs);
  candidate.setHours(safeHour, safeMin, 0, 0);
  if (candidate.getTime() <= nowMs + 60_000) {
    candidate.setDate(candidate.getDate() + 1);
  }
  return candidate.getTime();
}

export function computePresetScheduleMs(
  preset: OffPeakPresetId,
  nowMs: number,
  config: OffPeakWindowConfig,
  customDateTimeLocal?: string
): number {
  switch (preset) {
    case 'overnight':
      return computeNextOffPeakStartMs(nowMs, config);
    case 'late-night':
      return computeNextOccurrenceOfHourMs(nowMs, 23, 0);
    case 'early-morning':
      return computeNextOccurrenceOfHourMs(nowMs, 3, 0);
    case 'in-1-hour':
      return nowMs + 60 * 60 * 1000;
    case 'custom': {
      if (customDateTimeLocal) {
        const parsed = Date.parse(customDateTimeLocal);
        if (Number.isFinite(parsed)) {
          return parsed;
        }
      }
      return computeNextOffPeakStartMs(nowMs, config);
    }
  }
}

export function toDateTimeLocalValue(epochMs: number): string {
  const d = new Date(epochMs);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

export function formatScheduledTimeLabel(targetMs: number, nowMs: number): string {
  const target = new Date(targetMs);
  const now = new Date(nowMs);

  const sameDay =
    target.getFullYear() === now.getFullYear() &&
    target.getMonth() === now.getMonth() &&
    target.getDate() === now.getDate();

  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  const isTomorrow =
    target.getFullYear() === tomorrow.getFullYear() &&
    target.getMonth() === tomorrow.getMonth() &&
    target.getDate() === tomorrow.getDate();

  const timeStr = target.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });

  if (sameDay) return `Today, ${timeStr}`;
  if (isTomorrow) return `Tomorrow, ${timeStr}`;
  const dateStr = target.toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
  });
  return `${dateStr}, ${timeStr}`;
}

export function formatCountdown(targetMs: number, nowMs: number): string {
  const diffMs = targetMs - nowMs;
  if (diffMs <= 0) {
    return 'Due now';
  }
  const totalSec = Math.ceil(diffMs / 1000);
  const days = Math.floor(totalSec / 86_400);
  const hours = Math.floor((totalSec % 86_400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;

  if (days > 0) {
    return `${days}d ${hours}h ${String(minutes).padStart(2, '0')}m`;
  }
  if (hours > 0) {
    return `${hours}h ${String(minutes).padStart(2, '0')}m ${String(seconds).padStart(2, '0')}s`;
  }
  if (minutes > 0) {
    return `${minutes}m ${String(seconds).padStart(2, '0')}s`;
  }
  return `${seconds}s`;
}

export function parseEstimatedSizeToBytes(sizeLabel?: string | null): number {
  if (!sizeLabel || typeof sizeLabel !== 'string') return 0;
  const match = sizeLabel.match(/([0-9]+(?:\.[0-9]+)?)\s*(TB|GB|MB|KB|B)\b/i);
  if (!match) return 0;
  const value = Number.parseFloat(match[1]);
  if (!Number.isFinite(value) || value <= 0) return 0;

  const unit = match[2].toUpperCase();
  const multipliers: Record<string, number> = {
    B: 1,
    KB: 1024,
    MB: 1024 ** 2,
    GB: 1024 ** 3,
    TB: 1024 ** 4,
  };
  const bytes = Math.round(value * (multipliers[unit] ?? 1));
  return Math.min(bytes, SCHEDULE_BLUEPRINT_CONSTRAINTS.MAX_SIZE_BYTES);
}

export function generateScheduleJobId(nowMs = Date.now()): string {
  const timePart = nowMs.toString(36);
  const randPart = Math.random().toString(36).slice(2, 10);
  return `sched_${timePart}_${randPart}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
}

export function isSafeScheduleSourceUrl(url: string): boolean {
  const trimmed = url.trim();
  if (
    trimmed.length < 8 ||
    trimmed.length > SCHEDULE_BLUEPRINT_CONSTRAINTS.SOURCE_URL_MAX
  ) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isSafeScheduleDownloadUrl(url: string): boolean {
  const trimmed = url.trim();
  if (
    trimmed.length < 8 ||
    trimmed.length > SCHEDULE_BLUEPRINT_CONSTRAINTS.DOWNLOAD_URL_MAX
  ) {
    return false;
  }
  if (trimmed.startsWith('/api/')) {
    return SCHEDULE_BLUEPRINT_CONSTRAINTS.DOWNLOAD_URL_PATTERN.test(trimmed);
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function createScheduledDownloadItem(params: {
  draft: ScheduleDraftItem;
  ownerId: string;
  scheduledForMs: number;
  offPeakPreset: OffPeakPresetId;
  priority?: ScheduledJobPriority;
  nowMs?: number;
  id?: string;
}): ScheduledDownloadItem {
  const nowMs = params.nowMs ?? Date.now();
  const id =
    params.id && SCHEDULE_BLUEPRINT_CONSTRAINTS.ID_PATTERN.test(params.id)
      ? params.id
      : generateScheduleJobId(nowMs);

  const ownerId =
    params.ownerId && SCHEDULE_BLUEPRINT_CONSTRAINTS.OWNER_ID_PATTERN.test(params.ownerId)
      ? params.ownerId
      : 'local_device';

  const sourceUrl = params.draft.sourceUrl.trim().slice(0, SCHEDULE_BLUEPRINT_CONSTRAINTS.SOURCE_URL_MAX);
  const downloadUrl = params.draft.downloadUrl.trim().slice(0, SCHEDULE_BLUEPRINT_CONSTRAINTS.DOWNLOAD_URL_MAX);

  if (!isSafeScheduleSourceUrl(sourceUrl)) {
    throw new Error('Source URL must be a valid http:// or https:// link.');
  }
  if (!isSafeScheduleDownloadUrl(downloadUrl)) {
    throw new Error('Download URL must be a valid ClipVault API or http(s) link.');
  }

  const title =
    params.draft.title.trim().slice(0, SCHEDULE_BLUEPRINT_CONSTRAINTS.TITLE_MAX) ||
    'Scheduled Download';
  const formatLabel =
    params.draft.formatLabel.trim().slice(0, SCHEDULE_BLUEPRINT_CONSTRAINTS.FORMAT_LABEL_MAX) ||
    'Original';
  const platformName =
    params.draft.platformName.trim().slice(0, SCHEDULE_BLUEPRINT_CONSTRAINTS.PLATFORM_NAME_MAX) ||
    'Web Link';

  const rawBytes =
    typeof params.draft.estimatedSizeBytes === 'number' &&
    Number.isFinite(params.draft.estimatedSizeBytes) &&
    params.draft.estimatedSizeBytes > 0
      ? Math.min(Math.round(params.draft.estimatedSizeBytes), SCHEDULE_BLUEPRINT_CONSTRAINTS.MAX_SIZE_BYTES)
      : parseEstimatedSizeToBytes(params.draft.estimatedSizeLabel);

  const estimatedSizeLabel = (
    params.draft.estimatedSizeLabel?.trim() ||
    (rawBytes > 0 ? formatFileSize(rawBytes) : 'Size auto')
  ).slice(0, SCHEDULE_BLUEPRINT_CONSTRAINTS.SIZE_LABEL_MAX);

  return {
    id,
    ownerId,
    title,
    sourceUrl,
    downloadUrl,
    formatLabel,
    platformName,
    estimatedSizeBytes: rawBytes,
    estimatedSizeLabel,
    scheduledForMs: Math.round(params.scheduledForMs),
    offPeakPreset: params.offPeakPreset,
    status: 'scheduled',
    priority: params.priority ?? 'normal',
    createdAtMs: nowMs,
    updatedAtMs: nowMs,
  };
}

const PRIORITY_WEIGHT: Record<ScheduledJobPriority, number> = {
  high: 0,
  normal: 1,
  low: 2,
};

const STATUS_SORT_WEIGHT: Record<ScheduledJobStatus, number> = {
  downloading: 0,
  scheduled: 1,
  paused: 2,
  failed: 3,
  completed: 4,
  canceled: 5,
};

export function sortScheduledQueue(
  items: ScheduledDownloadItem[]
): ScheduledDownloadItem[] {
  return [...items].sort((a, b) => {
    const statusDiff = STATUS_SORT_WEIGHT[a.status] - STATUS_SORT_WEIGHT[b.status];
    if (statusDiff !== 0) return statusDiff;

    if (a.status === 'scheduled' && b.status === 'scheduled') {
      if (a.scheduledForMs !== b.scheduledForMs) {
        return a.scheduledForMs - b.scheduledForMs;
      }
      const priorityDiff = PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority];
      if (priorityDiff !== 0) return priorityDiff;
    }

    return b.updatedAtMs - a.updatedAtMs;
  });
}

export function selectNextDueJobs(
  items: ScheduledDownloadItem[],
  nowMs: number,
  config: OffPeakWindowConfig
): ScheduledDownloadItem[] {
  const safeConfig = clampOffPeakConfig(config);
  if (!safeConfig.autoRunEnabled) {
    return [];
  }

  const activeCount = items.filter((item) => item.status === 'downloading').length;
  const availableSlots = safeConfig.maxConcurrent - activeCount;
  if (availableSlots <= 0) {
    return [];
  }

  const dueCandidates = items
    .filter((item) => item.status === 'scheduled' && item.scheduledForMs <= nowMs)
    .sort((a, b) => {
      const priorityDiff = PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority];
      if (priorityDiff !== 0) return priorityDiff;
      if (a.scheduledForMs !== b.scheduledForMs) {
        return a.scheduledForMs - b.scheduledForMs;
      }
      return a.createdAtMs - b.createdAtMs;
    });

  return dueCandidates.slice(0, availableSlots);
}

export function summarizeScheduleQueue(
  items: ScheduledDownloadItem[]
): ScheduleQueueSummary {
  let scheduled = 0;
  let paused = 0;
  let downloading = 0;
  let completed = 0;
  let failed = 0;
  let totalEstimatedBytes = 0;
  let pendingEstimatedBytes = 0;
  let nextRunMs: number | null = null;

  for (const item of items) {
    const size = Math.max(0, item.estimatedSizeBytes || 0);
    totalEstimatedBytes += size;

    switch (item.status) {
      case 'scheduled':
        scheduled += 1;
        pendingEstimatedBytes += size;
        if (nextRunMs === null || item.scheduledForMs < nextRunMs) {
          nextRunMs = item.scheduledForMs;
        }
        break;
      case 'paused':
        paused += 1;
        pendingEstimatedBytes += size;
        break;
      case 'downloading':
        downloading += 1;
        pendingEstimatedBytes += size;
        break;
      case 'completed':
        completed += 1;
        break;
      case 'failed':
        failed += 1;
        break;
      case 'canceled':
        break;
    }
  }

  return {
    total: items.length,
    scheduled,
    paused,
    downloading,
    completed,
    failed,
    totalEstimatedBytes,
    pendingEstimatedBytes,
    nextRunMs,
  };
}
