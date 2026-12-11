import { extractChaptersFromDescription, type VideoChapterMarker } from './chapters';
import { buildDownloadTargets, type VideoPreviewData } from './downloader';
import { type CaptionTrackInfo, extractCaptionTracksFromPlayerResponse } from './subtitles';
import {
  buildCanonicalYouTubeUrl,
  formatFileSize,
  sanitizeFilename,
  YOUTUBE_VIDEO_ID_REGEX,
} from './youtube';

export const VIDEO_FORMAT_KEYS = [
  'mp4-2160',
  'mp4-1440',
  'mp4-1080',
  'mp4-720',
  'mp4-480',
  'mp4-360',
] as const;

export const AUDIO_FORMAT_KEYS = [
  'mp3-320',
  'mp3-192',
  'mp3-128',
  'm4a-128',
  'webm-opus',
] as const;

export type VideoFormatKey = (typeof VIDEO_FORMAT_KEYS)[number];
export type AudioFormatKey = (typeof AUDIO_FORMAT_KEYS)[number];
export type DownloadFormatKey = VideoFormatKey | AudioFormatKey;
export type ThumbnailQualityKey = 'maxres' | 'sd' | 'hq';

export const DOWNLOAD_FORMAT_SET = new Set<string>([
  ...VIDEO_FORMAT_KEYS,
  ...AUDIO_FORMAT_KEYS,
]);

export interface RawPlayerStreamFormat {
  itag?: number;
  url?: string;
  mimeType?: string;
  bitrate?: number;
  width?: number;
  height?: number;
  fps?: number;
  qualityLabel?: string;
  contentLength?: string;
  approxDurationMs?: string;
}

export interface RawYouTubePlayerPayload {
  playabilityStatus?: {
    status?: string;
    reason?: string;
  };
  videoDetails?: {
    videoId?: string;
    title?: string;
    lengthSeconds?: string;
    channelId?: string;
    viewCount?: string;
    author?: string;
    shortDescription?: string;
  };
  microformat?: {
    playerMicroformatRenderer?: {
      description?: {
        simpleText?: string;
      };
    };
  };
  streamingData?: {
    formats?: RawPlayerStreamFormat[];
    adaptiveFormats?: RawPlayerStreamFormat[];
  };
}

export interface VideoFormatOption {
  formatKey: VideoFormatKey;
  qualityLabel: string;
  resolution: string;
  codecLabel: string;
  fps: number | null;
  sizeBytes: number | null;
  sizeLabel: string;
  container: 'mp4';
  mode: 'direct' | 'muxed' | 'mirror';
}

export interface AudioFormatOption {
  formatKey: AudioFormatKey;
  label: string;
  bitrateLabel: string;
  codecLabel: string;
  sizeBytes: number | null;
  sizeLabel: string;
  container: 'mp3' | 'm4a' | 'webm';
  mode: 'direct' | 'transcoded' | 'mirror';
}

export interface ThumbnailOption {
  quality: ThumbnailQualityKey;
  label: string;
  dimensions: string;
  downloadUrl: string;
  previewUrl: string;
}

export interface EnrichedVideoInfo extends VideoPreviewData {
  durationSeconds: number | null;
  viewCount: string | null;
  directStreamsAvailable: boolean;
  streamNotice: string | null;
  videoFormats: VideoFormatOption[];
  audioFormats: AudioFormatOption[];
  thumbnails: ThumbnailOption[];
  captionTracks: CaptionTrackInfo[];
  chapters?: VideoChapterMarker[];
}

export interface ResolvedStreamSelection {
  kind: 'direct-video' | 'muxed-video' | 'direct-audio' | 'transcoded-mp3';
  extension: 'mp4' | 'mp3' | 'm4a' | 'webm';
  mimeType: string;
  videoStreamUrl?: string;
  audioStreamUrl?: string;
  requiresAudioTranscode?: boolean;
  mp3BitrateKbps?: 320 | 192 | 128;
  contentLengthBytes?: number | null;
}

const HEIGHT_TO_KEY: Array<{ height: number; key: VideoFormatKey; badge: string }> = [
  { height: 2160, key: 'mp4-2160', badge: '2160p 4K' },
  { height: 1440, key: 'mp4-1440', badge: '1440p QHD' },
  { height: 1080, key: 'mp4-1080', badge: '1080p Full HD' },
  { height: 720, key: 'mp4-720', badge: '720p HD' },
  { height: 480, key: 'mp4-480', badge: '480p SD' },
  { height: 360, key: 'mp4-360', badge: '360p' },
];

export function isDownloadFormatKey(value: string): value is DownloadFormatKey {
  return DOWNLOAD_FORMAT_SET.has(value);
}

export function isThumbnailQualityKey(value: string): value is ThumbnailQualityKey {
  return value === 'maxres' || value === 'sd' || value === 'hq';
}

export function formatViewCount(rawViews: string | number | undefined | null): string | null {
  if (rawViews === undefined || rawViews === null || rawViews === '') {
    return null;
  }
  const num = typeof rawViews === 'number' ? rawViews : Number(String(rawViews).replace(/,/g, ''));
  if (!Number.isFinite(num) || num < 0) {
    return null;
  }
  if (num >= 1_000_000_000) {
    return `${(num / 1_000_000_000).toFixed(2).replace(/\.?0+$/, '')}B views`;
  }
  if (num >= 1_000_000) {
    return `${(num / 1_000_000).toFixed(1).replace(/\.0$/, '')}M views`;
  }
  if (num >= 1_000) {
    return `${(num / 1_000).toFixed(1).replace(/\.0$/, '')}K views`;
  }
  return `${Math.round(num)} views`;
}

export function parseTimeInputToSeconds(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }

  if (/^\d+$/.test(trimmed)) {
    const num = Number(trimmed);
    return Number.isFinite(num) && num >= 0 && num <= 86400 ? num : null;
  }

  const parts = trimmed.split(':');
  if (parts.length < 2 || parts.length > 3) {
    return null;
  }

  if (!parts.every((part) => /^\d{1,2}$/.test(part))) {
    return null;
  }

  const numbers = parts.map(Number);
  if (parts.length === 2) {
    const [mins, secs] = numbers;
    if (secs >= 60) return null;
    return mins * 60 + secs;
  }

  const [hours, mins, secs] = numbers;
  if (mins >= 60 || secs >= 60) return null;
  return hours * 3600 + mins * 60 + secs;
}

export function validateClipRange(
  startInput: string,
  endInput: string,
  maxDurationSeconds: number | null
): {
  valid: boolean;
  startSec: number | null;
  endSec: number | null;
  error: string | null;
} {
  const hasStart = startInput.trim().length > 0;
  const hasEnd = endInput.trim().length > 0;

  if (!hasStart && !hasEnd) {
    return { valid: true, startSec: null, endSec: null, error: null };
  }

  const startSec = hasStart ? parseTimeInputToSeconds(startInput) : 0;
  const endSec = hasEnd
    ? parseTimeInputToSeconds(endInput)
    : maxDurationSeconds ?? null;

  if (startSec === null) {
    return {
      valid: false,
      startSec: null,
      endSec: null,
      error: 'Start time must use SS, MM:SS, or HH:MM:SS format.',
    };
  }

  if (endSec === null) {
    return {
      valid: false,
      startSec: null,
      endSec: null,
      error: 'Provide an end time in SS, MM:SS, or HH:MM:SS format.',
    };
  }

  if (endSec <= startSec) {
    return {
      valid: false,
      startSec: null,
      endSec: null,
      error: 'End time must be greater than start time.',
    };
  }

  if (maxDurationSeconds !== null && endSec > maxDurationSeconds) {
    return {
      valid: false,
      startSec: null,
      endSec: null,
      error: 'End time cannot exceed the video duration.',
    };
  }

  if (endSec - startSec > 900) {
    return {
      valid: false,
      startSec: null,
      endSec: null,
      error: 'Trimmed clip exports support segments up to 15 minutes long.',
    };
  }

  return { valid: true, startSec, endSec, error: null };
}

export function buildApiDownloadUrl(
  videoId: string,
  format: DownloadFormatKey,
  startSec?: number | null,
  endSec?: number | null
): string {
  if (!YOUTUBE_VIDEO_ID_REGEX.test(videoId)) {
    throw new Error('Invalid YouTube video ID');
  }
  const params = new URLSearchParams({ id: videoId, format });
  if (typeof startSec === 'number' && Number.isFinite(startSec) && startSec >= 0) {
    params.set('start', String(Math.floor(startSec)));
  }
  if (typeof endSec === 'number' && Number.isFinite(endSec) && endSec > 0) {
    params.set('end', String(Math.floor(endSec)));
  }
  return `/api/download?${params.toString()}`;
}

export function buildApiThumbnailUrl(
  videoId: string,
  quality: ThumbnailQualityKey
): string {
  if (!YOUTUBE_VIDEO_ID_REGEX.test(videoId)) {
    throw new Error('Invalid YouTube video ID');
  }
  const params = new URLSearchParams({ id: videoId, quality });
  return `/api/thumbnail?${params.toString()}`;
}

export function buildThumbnailOptions(videoId: string): ThumbnailOption[] {
  return [
    {
      quality: 'maxres',
      label: 'HD Thumbnail (Max Resolution)',
      dimensions: '1280 × 720',
      downloadUrl: buildApiThumbnailUrl(videoId, 'maxres'),
      previewUrl: `https://img.youtube.com/vi/${videoId}/maxresdefault.jpg`,
    },
    {
      quality: 'sd',
      label: 'Standard Definition (SD)',
      dimensions: '640 × 480',
      downloadUrl: buildApiThumbnailUrl(videoId, 'sd'),
      previewUrl: `https://img.youtube.com/vi/${videoId}/sddefault.jpg`,
    },
    {
      quality: 'hq',
      label: 'High Quality (HQ)',
      dimensions: '480 × 360',
      downloadUrl: buildApiThumbnailUrl(videoId, 'hq'),
      previewUrl: `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`,
    },
  ];
}

export function buildContentDispositionHeader(title: string, extension: string): string {
  const filename = sanitizeFilename(title, extension);
  const asciiFallback = filename.replace(/[^\x20-\x7E]/g, '_') || `clipvault.${extension}`;
  const encoded = encodeURIComponent(filename);
  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encoded}`;
}

function parseBytes(raw: string | undefined): number | null {
  if (!raw) return null;
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function estimateBytes(bitrate: number | undefined, durationSeconds: number | null): number | null {
  if (!bitrate || !durationSeconds || durationSeconds <= 0) return null;
  return Math.round((bitrate * durationSeconds) / 8);
}

function codecDisplayName(mimeType: string | undefined): string {
  const mime = mimeType ?? '';
  if (mime.includes('avc1')) return 'H.264';
  if (mime.includes('vp9') || mime.includes('vp09')) return 'VP9';
  if (mime.includes('av01')) return 'AV1';
  if (mime.includes('mp4a')) return 'AAC';
  if (mime.includes('opus')) return 'Opus';
  return 'MP4';
}

function codecPriority(mimeType: string | undefined): number {
  const mime = mimeType ?? '';
  if (mime.includes('video/mp4') && mime.includes('avc1')) return 3;
  if (mime.includes('video/webm') && (mime.includes('vp9') || mime.includes('vp09'))) return 2;
  if (mime.includes('video/mp4') && mime.includes('av01')) return 1;
  return 0;
}

function pickBestAudioM4a(adaptive: RawPlayerStreamFormat[]): RawPlayerStreamFormat | null {
  const candidates = adaptive.filter(
    (f) => Boolean(f.url) && f.mimeType?.startsWith('audio/mp4')
  );
  candidates.sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0));
  return candidates[0] ?? null;
}

function pickBestAudioOpus(adaptive: RawPlayerStreamFormat[]): RawPlayerStreamFormat | null {
  const candidates = adaptive.filter(
    (f) => Boolean(f.url) && f.mimeType?.startsWith('audio/webm')
  );
  candidates.sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0));
  return candidates[0] ?? null;
}

function pickBestVideoStreamForHeight(
  adaptive: RawPlayerStreamFormat[],
  targetHeight: number
): RawPlayerStreamFormat | null {
  const candidates = adaptive.filter(
    (f) =>
      Boolean(f.url) &&
      f.mimeType?.startsWith('video/') &&
      (f.height === targetHeight ||
        (typeof f.qualityLabel === 'string' && f.qualityLabel.startsWith(`${targetHeight}p`)))
  );

  candidates.sort((a, b) => {
    const codecDiff = codecPriority(b.mimeType) - codecPriority(a.mimeType);
    if (codecDiff !== 0) return codecDiff;
    const fpsDiff = (b.fps ?? 0) - (a.fps ?? 0);
    if (fpsDiff !== 0) return fpsDiff;
    return (b.bitrate ?? 0) - (a.bitrate ?? 0);
  });

  return candidates[0] ?? null;
}

export function buildFallbackMirrorFormats(
  _videoId: string,
  durationSeconds: number | null
): { videoFormats: VideoFormatOption[]; audioFormats: AudioFormatOption[] } {
  const videoFormats: VideoFormatOption[] = [
    {
      formatKey: 'mp4-1080',
      qualityLabel: '1080p Full HD',
      resolution: '1920 × 1080',
      codecLabel: 'H.264 · AAC (Fast Mirror)',
      fps: 30,
      sizeBytes: estimateBytes(3_500_000, durationSeconds),
      sizeLabel: durationSeconds ? formatFileSize(estimateBytes(3_500_000, durationSeconds)) : 'Full HD (1080p)',
      container: 'mp4',
      mode: 'mirror',
    },
    {
      formatKey: 'mp4-720',
      qualityLabel: '720p HD',
      resolution: '1280 × 720',
      codecLabel: 'H.264 · AAC (Fast Mirror)',
      fps: 30,
      sizeBytes: estimateBytes(1_800_000, durationSeconds),
      sizeLabel: durationSeconds ? formatFileSize(estimateBytes(1_800_000, durationSeconds)) : 'HD (720p)',
      container: 'mp4',
      mode: 'mirror',
    },
    {
      formatKey: 'mp4-360',
      qualityLabel: '360p Standard',
      resolution: '640 × 360',
      codecLabel: 'H.264 · AAC (Fast Mirror)',
      fps: 30,
      sizeBytes: estimateBytes(650_000, durationSeconds),
      sizeLabel: durationSeconds ? formatFileSize(estimateBytes(650_000, durationSeconds)) : 'Standard (360p)',
      container: 'mp4',
      mode: 'mirror',
    },
  ];

  const audioFormats: AudioFormatOption[] = [
    {
      formatKey: 'mp3-320',
      label: '320 kbps MP3',
      bitrateLabel: '320 kbps',
      codecLabel: 'MP3 · Ultra High Quality (Fast Mirror)',
      sizeBytes: estimateBytes(320_000, durationSeconds),
      sizeLabel: durationSeconds ? formatFileSize(estimateBytes(320_000, durationSeconds)) : '320 kbps MP3',
      container: 'mp3',
      mode: 'mirror',
    },
    {
      formatKey: 'mp3-192',
      label: '192 kbps MP3',
      bitrateLabel: '192 kbps',
      codecLabel: 'MP3 · High Quality (Fast Mirror)',
      sizeBytes: estimateBytes(192_000, durationSeconds),
      sizeLabel: durationSeconds ? formatFileSize(estimateBytes(192_000, durationSeconds)) : '192 kbps MP3',
      container: 'mp3',
      mode: 'mirror',
    },
    {
      formatKey: 'm4a-128',
      label: 'Original M4A',
      bitrateLabel: '128 kbps',
      codecLabel: 'AAC M4A (Fast Mirror)',
      sizeBytes: estimateBytes(128_000, durationSeconds),
      sizeLabel: durationSeconds ? formatFileSize(estimateBytes(128_000, durationSeconds)) : '128 kbps M4A',
      container: 'm4a',
      mode: 'mirror',
    },
  ];

  return { videoFormats, audioFormats };
}

export function extractMediaInfoFromPlayerResponse(
  payload: RawYouTubePlayerPayload | null | undefined,
  videoId: string,
  fallbackMeta?: Partial<VideoPreviewData>
): EnrichedVideoInfo {
  const canonicalUrl = buildCanonicalYouTubeUrl(videoId);
  const links = buildDownloadTargets(videoId);
  const thumbnails = buildThumbnailOptions(videoId);

  const details = payload?.videoDetails;
  const title = details?.title?.trim() || fallbackMeta?.title || 'Untitled YouTube Video';
  const channelName = details?.author?.trim() || fallbackMeta?.channelName || 'YouTube Channel';
  const channelUrl =
    details?.channelId && /^[A-Za-z0-9_-]{10,48}$/.test(details.channelId)
      ? `https://www.youtube.com/channel/${details.channelId}`
      : fallbackMeta?.channelUrl ?? null;

  const parsedDuration = details?.lengthSeconds ? Number(details.lengthSeconds) : NaN;
  const durationSeconds =
    Number.isFinite(parsedDuration) && parsedDuration > 0 ? Math.floor(parsedDuration) : null;
  const viewCount = formatViewCount(details?.viewCount);

  const playable = payload?.playabilityStatus?.status === 'OK';
  const combinedFormats = (payload?.streamingData?.formats ?? []).filter((f) => Boolean(f.url));
  const adaptiveFormats = (payload?.streamingData?.adaptiveFormats ?? []).filter((f) => Boolean(f.url));

  const bestM4a = pickBestAudioM4a(adaptiveFormats);
  const bestOpus = pickBestAudioOpus(adaptiveFormats);
  const bestAudio = bestM4a ?? bestOpus;
  const combined360 =
    combinedFormats.find((f) => f.itag === 18) ??
    combinedFormats.find((f) => f.mimeType?.startsWith('video/mp4')) ??
    null;

  const captionTracks = extractCaptionTracksFromPlayerResponse(payload);
  const rawDescription =
    details?.shortDescription ??
    payload?.microformat?.playerMicroformatRenderer?.description?.simpleText ??
    '';
  const chapters = extractChaptersFromDescription(rawDescription, durationSeconds);

  if (!playable || (!bestAudio && !combined360)) {
    const reason = payload?.playabilityStatus?.reason?.trim();
    const fallback = buildFallbackMirrorFormats(videoId, durationSeconds);
    return {
      videoId,
      canonicalUrl,
      title,
      channelName,
      channelUrl,
      links,
      durationSeconds,
      viewCount,
      directStreamsAvailable: false,
      streamNotice:
        reason ||
        'Direct stream extraction is restricted by YouTube bot protection for this track. High-speed mirror download links are pre-configured below.',
      videoFormats: fallback.videoFormats,
      audioFormats: fallback.audioFormats,
      thumbnails,
      captionTracks,
      chapters,
    };
  }

  const audioSizeBytes =
    parseBytes(bestM4a?.contentLength) ??
    estimateBytes(bestM4a?.bitrate ?? bestAudio?.bitrate, durationSeconds);

  const videoFormats: VideoFormatOption[] = [];

  for (const tier of HEIGHT_TO_KEY) {
    if (tier.key === 'mp4-360' && combined360?.url) {
      const sizeBytes =
        parseBytes(combined360.contentLength) ??
        estimateBytes(combined360.bitrate ?? 550_000, durationSeconds);
      videoFormats.push({
        formatKey: 'mp4-360',
        qualityLabel: '360p',
        resolution: '640 × 360',
        codecLabel: 'H.264 · AAC',
        fps: combined360.fps ?? 30,
        sizeBytes,
        sizeLabel: formatFileSize(sizeBytes),
        container: 'mp4',
        mode: 'direct',
      });
      continue;
    }

    const adaptiveVideo = pickBestVideoStreamForHeight(adaptiveFormats, tier.height);
    if (!adaptiveVideo || !bestAudio) {
      continue;
    }

    const videoBytes =
      parseBytes(adaptiveVideo.contentLength) ??
      estimateBytes(adaptiveVideo.bitrate, durationSeconds);
    const totalBytes =
      videoBytes !== null && audioSizeBytes !== null
        ? videoBytes + audioSizeBytes
        : videoBytes;

    const dims =
      adaptiveVideo.width && adaptiveVideo.height
        ? `${adaptiveVideo.width} × ${adaptiveVideo.height}`
        : `${tier.height}p`;

    videoFormats.push({
      formatKey: tier.key,
      qualityLabel: tier.badge,
      resolution: dims,
      codecLabel: `${codecDisplayName(adaptiveVideo.mimeType)} · AAC`,
      fps: adaptiveVideo.fps ?? null,
      sizeBytes: totalBytes,
      sizeLabel: formatFileSize(totalBytes),
      container: 'mp4',
      mode: 'muxed',
    });
  }

  const audioFormats: AudioFormatOption[] = [];

  if (bestAudio) {
    const mp3HighBytes = estimateBytes(320_000, durationSeconds);
    audioFormats.push({
      formatKey: 'mp3-320',
      label: 'MP3 High Quality',
      bitrateLabel: '320 kbps',
      codecLabel: 'MP3',
      sizeBytes: mp3HighBytes,
      sizeLabel: formatFileSize(mp3HighBytes),
      container: 'mp3',
      mode: 'transcoded',
    });

    const mp3StdBytes = estimateBytes(192_000, durationSeconds);
    audioFormats.push({
      formatKey: 'mp3-192',
      label: 'MP3 Standard',
      bitrateLabel: '192 kbps',
      codecLabel: 'MP3',
      sizeBytes: mp3StdBytes,
      sizeLabel: formatFileSize(mp3StdBytes),
      container: 'mp3',
      mode: 'transcoded',
    });
  }

  if (bestM4a) {
    const m4aBytes =
      parseBytes(bestM4a.contentLength) ?? estimateBytes(bestM4a.bitrate, durationSeconds);
    audioFormats.push({
      formatKey: 'm4a-128',
      label: 'Original Audio (M4A)',
      bitrateLabel: `${Math.round((bestM4a.bitrate ?? 128_000) / 1000)} kbps`,
      codecLabel: 'AAC',
      sizeBytes: m4aBytes,
      sizeLabel: formatFileSize(m4aBytes),
      container: 'm4a',
      mode: 'direct',
    });
  }

  if (bestOpus) {
    const opusBytes =
      parseBytes(bestOpus.contentLength) ?? estimateBytes(bestOpus.bitrate, durationSeconds);
    audioFormats.push({
      formatKey: 'webm-opus',
      label: 'Opus Audio (WebM)',
      bitrateLabel: `${Math.round((bestOpus.bitrate ?? 160_000) / 1000)} kbps`,
      codecLabel: 'Opus',
      sizeBytes: opusBytes,
      sizeLabel: formatFileSize(opusBytes),
      container: 'webm',
      mode: 'direct',
    });
  }

  return {
    videoId,
    canonicalUrl,
    title,
    channelName,
    channelUrl,
    links,
    durationSeconds,
    viewCount,
    directStreamsAvailable: videoFormats.length > 0 || audioFormats.length > 0,
    streamNotice: null,
    videoFormats,
    audioFormats,
    thumbnails,
    captionTracks,
    chapters,
  };
}

export function selectStreamUrlsForDownload(
  payload: RawYouTubePlayerPayload | null | undefined,
  formatKey: DownloadFormatKey
): ResolvedStreamSelection | null {
  if (!payload || payload.playabilityStatus?.status !== 'OK') {
    return null;
  }

  const combinedFormats = (payload.streamingData?.formats ?? []).filter((f) => Boolean(f.url));
  const adaptiveFormats = (payload.streamingData?.adaptiveFormats ?? []).filter((f) => Boolean(f.url));

  const bestM4a = pickBestAudioM4a(adaptiveFormats);
  const bestOpus = pickBestAudioOpus(adaptiveFormats);
  const bestAudio = bestM4a ?? bestOpus;
  const combined360 =
    combinedFormats.find((f) => f.itag === 18) ??
    combinedFormats.find((f) => f.mimeType?.startsWith('video/mp4')) ??
    null;

  if (formatKey === 'm4a-128') {
    if (!bestM4a?.url) return null;
    return {
      kind: 'direct-audio',
      extension: 'm4a',
      mimeType: 'audio/mp4',
      audioStreamUrl: bestM4a.url,
      contentLengthBytes: parseBytes(bestM4a.contentLength),
    };
  }

  if (formatKey === 'webm-opus') {
    if (!bestOpus?.url) return null;
    return {
      kind: 'direct-audio',
      extension: 'webm',
      mimeType: 'audio/webm',
      audioStreamUrl: bestOpus.url,
      contentLengthBytes: parseBytes(bestOpus.contentLength),
    };
  }

  if (formatKey === 'mp3-320' || formatKey === 'mp3-192' || formatKey === 'mp3-128') {
    if (!bestAudio?.url) return null;
    const mp3BitrateKbps =
      formatKey === 'mp3-320' ? 320 : formatKey === 'mp3-192' ? 192 : 128;
    return {
      kind: 'transcoded-mp3',
      extension: 'mp3',
      mimeType: 'audio/mpeg',
      audioStreamUrl: bestAudio.url,
      mp3BitrateKbps,
    };
  }

  if (formatKey === 'mp4-360' && combined360?.url) {
    return {
      kind: 'direct-video',
      extension: 'mp4',
      mimeType: 'video/mp4',
      videoStreamUrl: combined360.url,
      contentLengthBytes: parseBytes(combined360.contentLength),
    };
  }

  const tier = HEIGHT_TO_KEY.find((entry) => entry.key === formatKey);
  if (!tier || !bestAudio?.url) {
    return null;
  }

  const adaptiveVideo = pickBestVideoStreamForHeight(adaptiveFormats, tier.height);
  if (!adaptiveVideo?.url) {
    return null;
  }

  return {
    kind: 'muxed-video',
    extension: 'mp4',
    mimeType: 'video/mp4',
    videoStreamUrl: adaptiveVideo.url,
    audioStreamUrl: bestAudio.url,
    requiresAudioTranscode: !bestAudio.mimeType?.startsWith('audio/mp4'),
  };
}
