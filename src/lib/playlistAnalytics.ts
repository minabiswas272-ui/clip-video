import {
  type EnrichedVideoInfo,
  VIDEO_FORMAT_KEYS,
  type VideoFormatKey,
} from './mediaExtractor';
import { formatFileSize } from './youtube';

export interface PlaylistVideoMetric {
  videoId: string;
  title: string;
  channelName: string;
  canonicalUrl: string;
  thumbnailUrl: string;
  durationSeconds: number | null;
  highestResolution: VideoFormatKey | null;
  highestResolutionLabel: string;
  availableResolutions: VideoFormatKey[];
  formatSizes: Partial<Record<VideoFormatKey, number | null>>;
  audioSizeBytes: number | null;
  hasHighFrameRate: boolean;
  status: 'ok' | 'partial' | 'unavailable';
}

export interface ResolutionTierMeta {
  formatKey: VideoFormatKey;
  label: string;
  shortLabel: string;
  height: number;
  estimatedBitrateKbps: number;
}

export const RESOLUTION_TIERS: readonly ResolutionTierMeta[] = [
  { formatKey: 'mp4-2160', label: '4K Ultra HD (2160p)', shortLabel: '4K', height: 2160, estimatedBitrateKbps: 16000 },
  { formatKey: 'mp4-1440', label: '2K QHD (1440p)', shortLabel: '2K', height: 1440, estimatedBitrateKbps: 9000 },
  { formatKey: 'mp4-1080', label: '1080p Full HD', shortLabel: '1080p', height: 1080, estimatedBitrateKbps: 4500 },
  { formatKey: 'mp4-720', label: '720p HD', shortLabel: '720p', height: 720, estimatedBitrateKbps: 2400 },
  { formatKey: 'mp4-480', label: '480p SD', shortLabel: '480p', height: 480, estimatedBitrateKbps: 1100 },
  { formatKey: 'mp4-360', label: '360p Standard', shortLabel: '360p', height: 360, estimatedBitrateKbps: 650 },
] as const;

const RESOLUTION_RANK: Record<VideoFormatKey, number> = {
  'mp4-2160': 6,
  'mp4-1440': 5,
  'mp4-1080': 4,
  'mp4-720': 3,
  'mp4-480': 2,
  'mp4-360': 1,
};

const TIER_BY_KEY = new Map<VideoFormatKey, ResolutionTierMeta>(
  RESOLUTION_TIERS.map((tier) => [tier.formatKey, tier])
);

export interface ResolutionTierSummary {
  formatKey: VideoFormatKey;
  label: string;
  shortLabel: string;
  maxQualityCount: number;
  maxQualitySharePct: number;
  supportedCount: number;
  supportedSharePct: number;
  estimatedBulkBytes: number;
  estimatedBulkSizeLabel: string;
}

export interface DurationBucket {
  id: 'short' | 'medium' | 'long' | 'extended';
  label: string;
  rangeLabel: string;
  count: number;
  totalSeconds: number;
  sharePct: number;
}

export interface PlaybackSpeedEstimate {
  speed: number;
  label: string;
  seconds: number;
  formatted: string;
}

export interface ChannelBreakdownItem {
  name: string;
  count: number;
  totalDurationSeconds: number;
}

export interface PlaylistAnalyticsSummary {
  totalVideos: number;
  analyzedVideos: number;
  unavailableVideos: number;
  videosWithDuration: number;
  totalDurationSeconds: number;
  formattedTotalDuration: string;
  averageDurationSeconds: number;
  formattedAverageDuration: string;
  medianDurationSeconds: number;
  formattedMedianDuration: string;
  shortestVideo: { videoId: string; title: string; durationSeconds: number } | null;
  longestVideo: { videoId: string; title: string; durationSeconds: number } | null;
  playbackEstimates: PlaybackSpeedEstimate[];
  resolutionBreakdown: ResolutionTierSummary[];
  durationBuckets: DurationBucket[];
  dominantResolutionKey: VideoFormatKey | null;
  dominantResolutionLabel: string;
  hdOrHigherCount: number;
  hdOrHigherPct: number;
  uhdCount: number;
  highFrameRateCount: number;
  estimatedAudioBulkBytes: number;
  estimatedAudioBulkSizeLabel: string;
  uniqueChannels: ChannelBreakdownItem[];
}

export type PlaylistAnalyticsSort =
  | 'order'
  | 'duration-desc'
  | 'duration-asc'
  | 'resolution-desc';

export function getResolutionTierLabel(key: VideoFormatKey | null): string {
  if (!key) return 'Unknown';
  return TIER_BY_KEY.get(key)?.label ?? key;
}

export function getResolutionShortLabel(key: VideoFormatKey | null): string {
  if (!key) return 'N/A';
  return TIER_BY_KEY.get(key)?.shortLabel ?? key;
}

export function formatAggregateDuration(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) {
    return '0s';
  }
  const rounded = Math.round(totalSeconds);
  const days = Math.floor(rounded / 86400);
  const hours = Math.floor((rounded % 86400) / 3600);
  const minutes = Math.floor((rounded % 3600) / 60);
  const seconds = rounded % 60;

  if (days > 0) {
    return hours > 0 ? `${days}d ${hours}h ${minutes}m` : `${days}d ${minutes}m`;
  }
  if (hours > 0) {
    return `${hours}h ${String(minutes).padStart(2, '0')}m ${String(seconds).padStart(2, '0')}s`;
  }
  if (minutes > 0) {
    return `${minutes}m ${String(seconds).padStart(2, '0')}s`;
  }
  return `${seconds}s`;
}

export function formatVideoRuntime(durationSeconds: number | null): string {
  if (durationSeconds === null || !Number.isFinite(durationSeconds) || durationSeconds < 0) {
    return '—';
  }
  const rounded = Math.round(durationSeconds);
  const hours = Math.floor(rounded / 3600);
  const minutes = Math.floor((rounded % 3600) / 60);
  const seconds = rounded % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export function estimateBytesForFormat(
  video: PlaylistVideoMetric,
  formatKey: VideoFormatKey
): number {
  const directSize = video.formatSizes[formatKey];
  if (typeof directSize === 'number' && Number.isFinite(directSize) && directSize > 0) {
    return directSize;
  }

  // Fallback to duration + typical bitrate when YouTube omits contentLength
  if (video.durationSeconds && video.durationSeconds > 0) {
    const tier = TIER_BY_KEY.get(formatKey);
    if (tier) {
      return Math.round((video.durationSeconds * tier.estimatedBitrateKbps * 1000) / 8);
    }
  }
  return 0;
}

export function estimateAudioBytes(video: PlaylistVideoMetric): number {
  if (typeof video.audioSizeBytes === 'number' && video.audioSizeBytes > 0) {
    return video.audioSizeBytes;
  }
  if (video.durationSeconds && video.durationSeconds > 0) {
    // 192 kbps default MP3 estimate
    return Math.round((video.durationSeconds * 192 * 1000) / 8);
  }
  return 0;
}

export function extractMetricFromEnrichedVideo(info: EnrichedVideoInfo): PlaylistVideoMetric {
  const formatSizes: Partial<Record<VideoFormatKey, number | null>> = {};
  const availableSet = new Set<VideoFormatKey>();
  let hasHighFrameRate = false;

  for (const fmt of info.videoFormats) {
    if (!VIDEO_FORMAT_KEYS.includes(fmt.formatKey)) continue;
    // Count real direct/muxed streams when directStreamsAvailable is true;
    // otherwise record mirror fallback options conservatively.
    if (info.directStreamsAvailable && fmt.mode === 'mirror') continue;
    availableSet.add(fmt.formatKey);
    formatSizes[fmt.formatKey] = fmt.sizeBytes;
    if (fmt.fps && fmt.fps >= 50) {
      hasHighFrameRate = true;
    }
  }

  const availableResolutions = VIDEO_FORMAT_KEYS.filter((key) => availableSet.has(key));
  const highestResolution = availableResolutions.length > 0 ? availableResolutions[0] : null;

  const mp3Option =
    info.audioFormats.find((a) => a.formatKey === 'mp3-320') ??
    info.audioFormats.find((a) => a.formatKey === 'm4a-128') ??
    info.audioFormats[0] ??
    null;

  const status: PlaylistVideoMetric['status'] =
    info.durationSeconds !== null && highestResolution !== null
      ? 'ok'
      : info.durationSeconds !== null || highestResolution !== null
        ? 'partial'
        : 'unavailable';

  return {
    videoId: info.videoId,
    title: info.title,
    channelName: info.channelName,
    canonicalUrl: info.canonicalUrl,
    thumbnailUrl: info.links.thumbnailPreviewUrl,
    durationSeconds: info.durationSeconds,
    highestResolution,
    highestResolutionLabel: getResolutionTierLabel(highestResolution),
    availableResolutions,
    formatSizes,
    audioSizeBytes: mp3Option?.sizeBytes ?? null,
    hasHighFrameRate,
    status,
  };
}

export function computePlaylistAnalytics(
  videos: PlaylistVideoMetric[]
): PlaylistAnalyticsSummary {
  const totalVideos = videos.length;
  const analyzedVideos = videos.filter((v) => v.status !== 'unavailable').length;
  const unavailableVideos = totalVideos - analyzedVideos;

  const validDurations = videos
    .filter((v): v is PlaylistVideoMetric & { durationSeconds: number } =>
      typeof v.durationSeconds === 'number' && Number.isFinite(v.durationSeconds) && v.durationSeconds >= 0
    );

  const totalDurationSeconds = validDurations.reduce((sum, v) => sum + v.durationSeconds, 0);
  const averageDurationSeconds =
    validDurations.length > 0 ? Math.round(totalDurationSeconds / validDurations.length) : 0;

  let medianDurationSeconds = 0;
  if (validDurations.length > 0) {
    const sortedDur = validDurations.map((v) => v.durationSeconds).sort((a, b) => a - b);
    const mid = Math.floor(sortedDur.length / 2);
    medianDurationSeconds =
      sortedDur.length % 2 === 0
        ? Math.round((sortedDur[mid - 1] + sortedDur[mid]) / 2)
        : sortedDur[mid];
  }

  let shortestVideo: PlaylistAnalyticsSummary['shortestVideo'] = null;
  let longestVideo: PlaylistAnalyticsSummary['longestVideo'] = null;
  for (const v of validDurations) {
    if (!shortestVideo || v.durationSeconds < shortestVideo.durationSeconds) {
      shortestVideo = { videoId: v.videoId, title: v.title, durationSeconds: v.durationSeconds };
    }
    if (!longestVideo || v.durationSeconds > longestVideo.durationSeconds) {
      longestVideo = { videoId: v.videoId, title: v.title, durationSeconds: v.durationSeconds };
    }
  }

  const playbackSpeeds = [1, 1.25, 1.5, 2];
  const playbackEstimates: PlaybackSpeedEstimate[] = playbackSpeeds.map((speed) => {
    const seconds = totalDurationSeconds > 0 ? Math.round(totalDurationSeconds / speed) : 0;
    return {
      speed,
      label: `${speed}x`,
      seconds,
      formatted: formatAggregateDuration(seconds),
    };
  });

  // Resolution breakdown across all 6 tiers
  const resolutionDenom = videos.filter((v) => v.highestResolution !== null).length;
  const resolutionBreakdown: ResolutionTierSummary[] = RESOLUTION_TIERS.map((tier) => {
    let maxQualityCount = 0;
    let supportedCount = 0;
    let estimatedBulkBytes = 0;

    for (const v of videos) {
      if (v.highestResolution === tier.formatKey) {
        maxQualityCount += 1;
      }
      const supportsTier =
        v.availableResolutions.includes(tier.formatKey) ||
        (v.highestResolution !== null &&
          RESOLUTION_RANK[v.highestResolution] >= RESOLUTION_RANK[tier.formatKey]);

      if (supportsTier) {
        supportedCount += 1;
        estimatedBulkBytes += estimateBytesForFormat(v, tier.formatKey);
      } else if (v.highestResolution) {
        // For bulk download planning, videos capped lower than target tier fall back to their own max tier
        estimatedBulkBytes += estimateBytesForFormat(v, v.highestResolution);
      }
    }

    const maxQualitySharePct =
      resolutionDenom > 0 ? Math.round((maxQualityCount / resolutionDenom) * 100) : 0;
    const supportedSharePct =
      resolutionDenom > 0 ? Math.round((supportedCount / resolutionDenom) * 100) : 0;

    return {
      formatKey: tier.formatKey,
      label: tier.label,
      shortLabel: tier.shortLabel,
      maxQualityCount,
      maxQualitySharePct,
      supportedCount,
      supportedSharePct,
      estimatedBulkBytes,
      estimatedBulkSizeLabel:
        estimatedBulkBytes > 0 ? formatFileSize(estimatedBulkBytes) : '—',
    };
  });

  let dominantResolutionKey: VideoFormatKey | null = null;
  let dominantCount = 0;
  for (const tier of resolutionBreakdown) {
    if (tier.maxQualityCount > dominantCount) {
      dominantCount = tier.maxQualityCount;
      dominantResolutionKey = tier.formatKey;
    }
  }

  const hdOrHigherCount = videos.filter(
    (v) => v.highestResolution !== null && RESOLUTION_RANK[v.highestResolution] >= RESOLUTION_RANK['mp4-1080']
  ).length;
  const uhdCount = videos.filter(
    (v) => v.highestResolution !== null && RESOLUTION_RANK[v.highestResolution] >= RESOLUTION_RANK['mp4-1440']
  ).length;
  const hdOrHigherPct =
    resolutionDenom > 0 ? Math.round((hdOrHigherCount / resolutionDenom) * 100) : 0;
  const highFrameRateCount = videos.filter((v) => v.hasHighFrameRate).length;

  const estimatedAudioBulkBytes = videos.reduce((sum, v) => sum + estimateAudioBytes(v), 0);

  // Duration distribution buckets
  const buckets: DurationBucket[] = [
    { id: 'short', label: 'Short', rangeLabel: '< 4 min', count: 0, totalSeconds: 0, sharePct: 0 },
    { id: 'medium', label: 'Medium', rangeLabel: '4–20 min', count: 0, totalSeconds: 0, sharePct: 0 },
    { id: 'long', label: 'Long', rangeLabel: '20–60 min', count: 0, totalSeconds: 0, sharePct: 0 },
    { id: 'extended', label: 'Extended', rangeLabel: '60+ min', count: 0, totalSeconds: 0, sharePct: 0 },
  ];

  for (const v of validDurations) {
    const target =
      v.durationSeconds < 240
        ? buckets[0]
        : v.durationSeconds < 1200
          ? buckets[1]
          : v.durationSeconds < 3600
            ? buckets[2]
            : buckets[3];
    target.count += 1;
    target.totalSeconds += v.durationSeconds;
  }

  for (const b of buckets) {
    b.sharePct = validDurations.length > 0 ? Math.round((b.count / validDurations.length) * 100) : 0;
  }

  // Channel distribution
  const channelMap = new Map<string, ChannelBreakdownItem>();
  for (const v of videos) {
    const key = v.channelName.trim() || 'Unknown Channel';
    const existing = channelMap.get(key);
    if (existing) {
      existing.count += 1;
      existing.totalDurationSeconds += v.durationSeconds ?? 0;
    } else {
      channelMap.set(key, {
        name: key,
        count: 1,
        totalDurationSeconds: v.durationSeconds ?? 0,
      });
    }
  }
  const uniqueChannels = Array.from(channelMap.values()).sort(
    (a, b) => b.count - a.count || b.totalDurationSeconds - a.totalDurationSeconds
  );

  return {
    totalVideos,
    analyzedVideos,
    unavailableVideos,
    videosWithDuration: validDurations.length,
    totalDurationSeconds,
    formattedTotalDuration: formatAggregateDuration(totalDurationSeconds),
    averageDurationSeconds,
    formattedAverageDuration: formatAggregateDuration(averageDurationSeconds),
    medianDurationSeconds,
    formattedMedianDuration: formatAggregateDuration(medianDurationSeconds),
    shortestVideo,
    longestVideo,
    playbackEstimates,
    resolutionBreakdown,
    durationBuckets: buckets,
    dominantResolutionKey,
    dominantResolutionLabel: getResolutionTierLabel(dominantResolutionKey),
    hdOrHigherCount,
    hdOrHigherPct,
    uhdCount,
    highFrameRateCount,
    estimatedAudioBulkBytes,
    estimatedAudioBulkSizeLabel:
      estimatedAudioBulkBytes > 0 ? formatFileSize(estimatedAudioBulkBytes) : '—',
    uniqueChannels,
  };
}

export function filterVideosByResolutionTier(
  videos: PlaylistVideoMetric[],
  filter: 'all' | VideoFormatKey
): PlaylistVideoMetric[] {
  if (filter === 'all') return videos;
  return videos.filter(
    (v) =>
      v.availableResolutions.includes(filter) ||
      (v.highestResolution !== null && RESOLUTION_RANK[v.highestResolution] >= RESOLUTION_RANK[filter])
  );
}

export function sortPlaylistAnalyticsVideos(
  videos: PlaylistVideoMetric[],
  sortBy: PlaylistAnalyticsSort
): PlaylistVideoMetric[] {
  if (sortBy === 'order') return [...videos];
  const copy = [...videos];
  if (sortBy === 'duration-desc') {
    copy.sort((a, b) => (b.durationSeconds ?? -1) - (a.durationSeconds ?? -1));
  } else if (sortBy === 'duration-asc') {
    copy.sort((a, b) => {
      const da = a.durationSeconds ?? Number.POSITIVE_INFINITY;
      const db = b.durationSeconds ?? Number.POSITIVE_INFINITY;
      return da - db;
    });
  } else if (sortBy === 'resolution-desc') {
    copy.sort((a, b) => {
      const ra = a.highestResolution ? RESOLUTION_RANK[a.highestResolution] : 0;
      const rb = b.highestResolution ? RESOLUTION_RANK[b.highestResolution] : 0;
      return rb - ra || (b.durationSeconds ?? -1) - (a.durationSeconds ?? -1);
    });
  }
  return copy;
}

function escapeCsvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildPlaylistAnalyticsCsv(
  playlistTitle: string,
  videos: PlaylistVideoMetric[],
  targetFormat: VideoFormatKey = 'mp4-1080'
): string {
  const header = [
    'Index',
    'Playlist',
    'Video ID',
    'Title',
    'Channel',
    'Duration (sec)',
    'Duration',
    'Peak Resolution',
    'High FPS',
    `Estimated Size (${getResolutionShortLabel(targetFormat)})`,
    'URL',
  ];

  const rows = videos.map((v, idx) => {
    const estBytes = estimateBytesForFormat(
      v,
      v.availableResolutions.includes(targetFormat) ? targetFormat : (v.highestResolution ?? targetFormat)
    );
    return [
      String(idx + 1),
      playlistTitle,
      v.videoId,
      v.title,
      v.channelName,
      v.durationSeconds !== null ? String(Math.round(v.durationSeconds)) : '',
      formatVideoRuntime(v.durationSeconds),
      v.highestResolutionLabel,
      v.hasHighFrameRate ? '60fps' : 'Standard',
      estBytes > 0 ? formatFileSize(estBytes) : '',
      v.canonicalUrl,
    ].map(escapeCsvCell);
  });

  return [header.map(escapeCsvCell).join(','), ...rows.map((r) => r.join(','))].join('\n');
}
